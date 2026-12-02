import { act, renderHook, waitFor } from '@testing-library/react-native';

/**
 * `useTrain.dispatch` — the write contract that used to live in doc comments.
 *
 * The hook exposed seven mutation callbacks, three of which took `(i, j, patch)`
 * and were therefore indistinguishable at the call site. Their doc comments said
 * `editSet` wrote locally and needed a later `commitActive`, `applySetPatch`
 * persisted atomically "(no stale close-over)", and `setSetKind` also re-derived
 * cluster groups. Choosing wrong silently failed to save a user's set.
 *
 * There is now one `dispatch`, and the only axis it varies on is `defer`. These
 * tests pin that, and pin the reason the old comment mentioned stale closures:
 * consecutive dispatches inside a single tick must compound, which they cannot
 * do while each callback computes its next state from a value captured in a
 * `useCallback([active, …])`.
 */

const mockUpdateSession = jest.fn().mockResolvedValue(undefined);
const mockStartSession = jest.fn().mockResolvedValue('sess-1');
const mockGetActiveSession = jest.fn().mockResolvedValue(null);
const mockNoop = jest.fn();

jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' } }) }));
jest.mock('@/i18n', () => ({ useLocale: () => 'en' }));
jest.mock('@/lib/analytics', () => ({ track: jest.fn() }));
jest.mock('@/lib/health-sync', () => ({
  exportDaily: jest.fn(),
  exportWorkout: jest.fn(),
}));
jest.mock('@/lib/sub-debug', () => ({
  trackSubs: (_label: string, unsubs: (() => void)[]) => () => unsubs.forEach((u) => u()),
}));
jest.mock('@/lib/ledger', () => ({
  subscribeExercises: () => mockNoop,
  subscribeTemplates: () => mockNoop,
  subscribeTemplateDrafts: () => mockNoop,
  subscribeRecentSessions: (
    _uid: string,
    _n: number,
    cb: (s: unknown[]) => void,
  ) => {
    cb([]);
    return mockNoop;
  },
  readActiveSession: async () => ({ session: await mockGetActiveSession(), fromCache: false }),
  startSession: (...a: unknown[]) => mockStartSession(...a),
  updateSession: (...a: unknown[]) => mockUpdateSession(...a),
  addExercise: jest.fn().mockResolvedValue('ex-1'),
  addTemplate: jest.fn(),
  deleteExercise: jest.fn(),
  deleteSession: jest.fn().mockResolvedValue(undefined),
  deleteTemplate: jest.fn(),
  editExercise: jest.fn(),
  mergeExercises: jest.fn(),
  markExercised: jest.fn().mockResolvedValue(undefined),
  setDailySleep: jest.fn(),
  setDailyWeight: jest.fn(),
  updateTemplate: jest.fn(),
}));

import { useTrain } from '@/hooks/useTrain';
import { deleteSession } from '@/lib/ledger';

beforeEach(() => {
  mockUpdateSession.mockClear();
  mockStartSession.mockClear();
  mockGetActiveSession.mockResolvedValue(null);
});

/** Mount the hook with one active session holding a single exercise. */
async function withActiveSession() {
  const hook = await renderHook(() => useTrain());
  await act(async () => {
    await hook.result.current.startWorkout();
  });
  await act(async () => {
    await hook.result.current.addExerciseToActive('Bench', 'weight-reps');
  });
  mockUpdateSession.mockClear();
  return hook;
}

describe('useTrain.dispatch — write policy', () => {
  it('persists immediately by default', async () => {
    const { result } = await withActiveSession();

    await act(async () => {
      await result.current.dispatch({
        type: 'patchSet',
        exerciseIndex: 0,
        setIndex: 0,
        patch: { reps: 8 },
      });
    });

    expect(mockUpdateSession).toHaveBeenCalledTimes(1);
    expect(result.current.active!.exercises[0].sets[0].reps).toBe(8);
  });

  it('defer: true updates state WITHOUT writing, and commitActive flushes it', async () => {
    const { result } = await withActiveSession();

    await act(async () => {
      await result.current.dispatch(
        { type: 'patchSet', exerciseIndex: 0, setIndex: 0, patch: { weight: 135 } },
        { defer: true },
      );
    });

    // State moved; Firestore did not.
    expect(result.current.active!.exercises[0].sets[0].weight).toBe(135);
    expect(mockUpdateSession).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.commitActive();
    });

    expect(mockUpdateSession).toHaveBeenCalledTimes(1);
    const [, , patch] = mockUpdateSession.mock.calls[0];
    expect(patch.exercises[0].sets[0].weight).toBe(135);
  });

  it('consecutive deferred dispatches COMPOUND — the stale-closure regression', async () => {
    const { result } = await withActiveSession();

    // Three edits with no re-render between them. Each old callback read a
    // session captured in its own `useCallback([active, …])`, so without the
    // ref the second and third would each compute from the first's input and
    // the last write would win, losing the other two fields.
    await act(async () => {
      const d = result.current.dispatch;
      await d({ type: 'patchSet', exerciseIndex: 0, setIndex: 0, patch: { weight: 135 } }, { defer: true });
      await d({ type: 'patchSet', exerciseIndex: 0, setIndex: 0, patch: { reps: 8 } }, { defer: true });
      await d({ type: 'patchSet', exerciseIndex: 0, setIndex: 0, patch: { rir: 2 } }, { defer: true });
    });

    const set = result.current.active!.exercises[0].sets[0];
    expect(set).toMatchObject({ weight: 135, reps: 8, rir: 2 });
  });

  it('a mixed deferred-then-immediate pair writes both fields in ONE call', async () => {
    const { result } = await withActiveSession();

    // The set-done tap does exactly this: accept the prescribed reps deferred,
    // then patch `done` immediately, and the single write carries both.
    await act(async () => {
      const d = result.current.dispatch;
      await d({ type: 'patchSet', exerciseIndex: 0, setIndex: 0, patch: { reps: 10 } }, { defer: true });
      await d({ type: 'patchSet', exerciseIndex: 0, setIndex: 0, patch: { done: true } });
    });

    expect(mockUpdateSession).toHaveBeenCalledTimes(1);
    const [, , patch] = mockUpdateSession.mock.calls[0];
    expect(patch.exercises[0].sets[0]).toMatchObject({ reps: 10, done: true });
  });

  it('discard clears the session BEFORE the delete round-trip, so a late commit writes nothing', async () => {
    // IGNIA-MOBILE-V: Discard has no confirmation, so the tap lands while a set
    // input still has focus. Its blur-commit ran while `deleteSession` was in
    // flight, found the session still in the ref, and wrote to the doc being
    // deleted — an upsert the rules reject. Hold the delete open and commit
    // during it.
    const { result } = await withActiveSession();
    let finishDelete!: () => void;
    jest.mocked(deleteSession).mockImplementationOnce(
      () => new Promise<void>((resolve) => (finishDelete = resolve)),
    );

    // The id is minted on the device at start (2026-10-04), not returned by
    // the create — so it is read off the session, not off the mock.
    const id = result.current.active!.id;
    let discard!: Promise<boolean>;
    await act(async () => {
      discard = result.current.discardWorkout();
      await result.current.dispatch({ type: 'addSet', exerciseIndex: 0 });
      await result.current.commitActive();
    });

    expect(result.current.active).toBeNull();
    expect(mockUpdateSession).not.toHaveBeenCalled();

    await act(async () => {
      finishDelete();
      await discard;
    });
    expect(deleteSession).toHaveBeenCalledWith('u1', id);
    expect(result.current.error).toBeNull();
  });

  it('a failed discard surfaces on the tab instead of rejecting unhandled', async () => {
    const { result } = await withActiveSession();
    jest.mocked(deleteSession).mockRejectedValueOnce(new Error('offline'));

    await act(async () => {
      await result.current.discardWorkout();
    });

    expect(result.current.active).toBeNull();
    expect(result.current.error?.message).toBe('offline');
  });

  // S25 r8 SHELL-6: a held discard leaves the screen at once; the doc is
  // deleted only when the receipt's Undo window ends.
  it('a held discard deletes at once, as a plain one does, and Undo puts the workout back (r9: a kept doc read as the live workout)', async () => {
    const { result } = await withActiveSession();
    const session = result.current.active!;
    jest.mocked(deleteSession).mockClear();

    await act(async () => {
      await result.current.discardWorkout({ hold: true });
    });
    expect(result.current.active).toBeNull();
    // Deleted now: a doc left in place while the toast showed came back on
    // screen as the active workout, under its own "discarded" toast.
    expect(deleteSession).toHaveBeenCalledWith('u1', session.id);

    await act(async () => {
      expect(result.current.undoDiscard()).toBe(true);
    });
    expect(result.current.active?.id).toBe(session.id);
    expect(result.current.active?.exercises).toEqual(session.exercises);

    // The toast leaving drops the copy; nothing is deleted a second time.
    jest.mocked(deleteSession).mockClear();
    await act(async () => {
      await result.current.discardWorkout({ hold: true });
      await result.current.commitDiscard();
    });
    expect(deleteSession).toHaveBeenCalledTimes(1);
    expect(result.current.undoDiscard()).toBe(false);
  });

  it('a held discard is deleted when a new workout starts', async () => {
    const { result } = await withActiveSession();
    const id = result.current.active!.id;
    jest.mocked(deleteSession).mockClear();
    await act(async () => {
      await result.current.discardWorkout({ hold: true });
    });
    await act(async () => {
      await result.current.startWorkout();
    });
    expect(deleteSession).toHaveBeenCalledWith('u1', id);
    expect(result.current.active?.id).not.toBe(id);
  });

  it('an out-of-range action changes nothing and writes nothing', async () => {
    const { result } = await withActiveSession();
    const before = result.current.active;

    await act(async () => {
      await result.current.dispatch({ type: 'addSet', exerciseIndex: 9 });
    });

    expect(result.current.active).toBe(before);
    expect(mockUpdateSession).not.toHaveBeenCalled();
  });

  it('dispatch keeps ONE identity across edits, so memoized rows do not churn', async () => {
    const { result } = await withActiveSession();
    const first = result.current.dispatch;

    await act(async () => {
      await result.current.dispatch({ type: 'addSet', exerciseIndex: 0 });
    });

    expect(result.current.dispatch).toBe(first);
  });
});

describe('useTrain.undoRemoval — the Undo on a removal (Train re-score)', () => {
  it('puts a removed set back where it was, and persists', async () => {
    const { result } = await withActiveSession();
    await act(async () => {
      await result.current.dispatch(
        { type: 'patchSet', exerciseIndex: 0, setIndex: 0, patch: { reps: 8 } },
        { defer: true },
      );
    });
    const removed = result.current.active!.exercises[0].sets[0];
    await act(async () => {
      await result.current.dispatch({ type: 'removeSet', exerciseIndex: 0, setIndex: 0 });
    });
    expect(result.current.active!.exercises[0].sets).toHaveLength(0);
    mockUpdateSession.mockClear();

    await act(async () => {
      result.current.undoRemoval({ kind: 'set', exerciseIndex: 0, exerciseId: result.current.active!.exercises[0].exerciseId, setIndex: 0, set: removed });
    });
    expect(result.current.active!.exercises[0].sets[0].reps).toBe(8);
    expect(mockUpdateSession).toHaveBeenCalledTimes(1);
  });

  it('puts a removed exercise back at its index', async () => {
    const { result } = await withActiveSession();
    const ex = result.current.active!.exercises[0];
    await act(async () => {
      await result.current.dispatch({ type: 'removeExercise', exerciseIndex: 0 });
    });
    expect(result.current.active!.exercises).toHaveLength(0);
    await act(async () => {
      result.current.undoRemoval({ kind: 'exercise', index: 0, exercise: ex });
    });
    expect(result.current.active!.exercises[0]).toEqual(ex);
  });

  it('writes nothing when the set has nowhere to go', async () => {
    const { result } = await withActiveSession();
    await act(async () => {
      result.current.undoRemoval({ kind: 'set', exerciseIndex: 0, exerciseId: 'gone', setIndex: 0, set: { kind: 'working' } });
    });
    expect(mockUpdateSession).not.toHaveBeenCalled();
  });
});

describe('useTrain.dispatch — domain rules reach the session', () => {
  it('addCluster appends activation + two minis in one numbered group', async () => {
    const { result } = await withActiveSession();

    await act(async () => {
      await result.current.dispatch({ type: 'addCluster', exerciseIndex: 0 });
    });

    await waitFor(() => expect(mockUpdateSession).toHaveBeenCalled());
    const sets = result.current.active!.exercises[0].sets;
    expect(sets.map((s) => s.kind)).toEqual(['working', 'activation', 'mini', 'mini']);
    expect([sets[1].group, sets[2].group, sets[3].group]).toEqual([1, 1, 1]);
  });

  it('setSetKind re-derives groups where patchSet deliberately does not', async () => {
    const { result } = await withActiveSession();

    await act(async () => {
      await result.current.dispatch({ type: 'addSet', exerciseIndex: 0 });
      await result.current.dispatch({ type: 'addSet', exerciseIndex: 0 });
    });
    // Three plain working sets, none grouped.
    expect(result.current.active!.exercises[0].sets.map((s) => s.group)).toEqual([
      undefined,
      undefined,
      undefined,
    ]);

    await act(async () => {
      await result.current.dispatch({
        type: 'setSetKind',
        exerciseIndex: 0,
        setIndex: 0,
        kind: 'activation',
      });
    });
    // Still ungrouped after it: the followers are `working`, not `mini`.
    expect(result.current.active!.exercises[0].sets[0].group).toBe(1);

    await act(async () => {
      await result.current.dispatch({
        type: 'setSetKind',
        exerciseIndex: 0,
        setIndex: 1,
        kind: 'mini',
      });
    });
    expect(result.current.active!.exercises[0].sets.map((s) => s.group)).toEqual([
      1,
      1,
      undefined,
    ]);
  });
});

/**
 * The cardio half of the same write contract — added after a REAL data loss.
 *
 * `persist` wrote `{ exercises }` and nothing else. A cardio block therefore
 * rendered, updated the summary line, survived a re-render, and never reached
 * Firestore. Nothing errored: it is not a rejected write, it is an omitted
 * field, so the app looked completely correct and the data was gone at the next
 * cold start.
 *
 * Found on 2026-08-24 on the LG G6 by Maestro flow 21, whose round-trip step
 * exists for exactly this, and confirmed by reading the session doc back out of
 * production Firestore (`cardio: null` against a block visible on screen).
 * Neither `tsc` nor 384 jest tests saw it.
 */
describe('dispatch persists cardio, not just exercises', () => {
  it('writes the cardio array when a block is added', async () => {
    const { result } = await withActiveSession();

    await act(async () => {
      await result.current.dispatch({ type: 'addCardio', modality: 'run' });
    });

    expect(mockUpdateSession).toHaveBeenCalled();
    const patch = mockUpdateSession.mock.calls.at(-1)![2];
    expect(patch.cardio).toEqual([{ modality: 'run', durationSec: 0, source: 'manual' }]);
  });

  it('carries a deferred edit through commitActive', async () => {
    const { result } = await withActiveSession();
    await act(async () => {
      await result.current.dispatch({ type: 'addCardio', modality: 'ride' });
    });
    mockUpdateSession.mockClear();

    await act(async () => {
      await result.current.dispatch(
        { type: 'patchCardio', blockIndex: 0, patch: { durationSec: 1920 } },
        { defer: true },
      );
    });
    expect(mockUpdateSession).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.commitActive();
    });
    const patch = mockUpdateSession.mock.calls.at(-1)![2];
    expect(patch.cardio[0].durationSec).toBe(1920);
  });

  // Absent stays absent: a strength-only session must not gain an empty array,
  // which would rewrite every existing session doc on its next set edit.
  it('omits the key entirely on a session that has no cardio', async () => {
    const { result } = await withActiveSession();

    await act(async () => {
      await result.current.dispatch({
        type: 'patchSet',
        exerciseIndex: 0,
        setIndex: 0,
        patch: { reps: 8 },
      });
    });

    const patch = mockUpdateSession.mock.calls.at(-1)![2];
    expect('cardio' in patch).toBe(false);
  });
});
