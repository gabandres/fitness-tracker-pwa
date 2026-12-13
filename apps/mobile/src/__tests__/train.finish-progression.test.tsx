/**
 * The finish sheet's "Next session" calls, and the one rule about them that
 * matters most: a template's load NEVER moves without the lifter's say-so.
 *
 * With "Auto-apply progression" off (the default — absent is off), Complete
 * asks once when any lift's box is ticked (train-ux F2) — "Update {template}"
 * writes the ticked moves AFTER the workout is recorded, "Keep original"
 * leaves the template untouched. The question is the SYSTEM action sheet
 * (S23-2/F2: no branded sheet on top of the native Finish sheet), and it also
 * carries the lifts added or removed mid-session (S23-10). With it on, Complete applies every
 * proposed move as the engine's, and there is nothing to answer. Either way the write goes
 * through the hook's `saveTemplate` with the template's `exercises` whole —
 * `loadLog` included, carrying the sentence the lifter read.
 */
import React from 'react';
import { ActionSheetIOS } from 'react-native';
import { fireEvent, renderWithProviders as render, waitFor } from '@/test-utils';
import type { WorkoutSession, WorkoutTemplate } from '@/lib/workout';

jest.mock('@/components/BottomSheet', () => {
  const actual = jest.requireActual('@/components/BottomSheet');
  return {
    ...actual,
    NATIVE_SHEETS: false,
    BottomSheet: (p: object) => actual.BottomSheet({ ...p, native: false }),
  };
});
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: null }) }));
jest.mock('@/lib/reviewPrompt', () => ({ recordPositiveMoment: jest.fn() }));
jest.mock('@/lib/haptics', () => ({ tap: jest.fn(), success: jest.fn(), warn: jest.fn(), warning: jest.fn() }));

import { TrainFinishSheet } from '@/components/train/FinishSheet';

/** The system action sheet the Finish question is asked with (S23-2). */
type AskOpts = { title?: string; message?: string; options: string[]; cancelButtonIndex?: number; destructiveButtonIndex?: number };
let asked: AskOpts | null = null;
let answer: (i: number) => void = () => {};
beforeEach(() => {
  asked = null;
  jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((o, cb) => {
    asked = o as AskOpts;
    answer = cb;
  });
});
afterEach(() => jest.restoreAllMocks());
/** Wait for the question, then tap the option at `i` (0 Update, 1 Keep original, 2 Cancel). */
async function choose(i: number) {
  await waitFor(() => expect(asked).not.toBeNull());
  answer(i);
}

const day = (n: number) => new Date(2026, 9, n);
const cluster = (w: number, act: number, group: number) => [
  { kind: 'activation' as const, group, weight: w, reps: act, rir: 0, done: true },
  { kind: 'mini' as const, group, weight: w, reps: 3, rir: 0, done: true },
  { kind: 'mini' as const, group, weight: w, reps: 2, rir: 0, done: true },
];

const template: WorkoutTemplate = {
  id: 't1',
  name: 'Push A',
  exercises: [
    {
      exerciseId: 'press',
      name: 'Press',
      targetLoad: 100,
      plannedSets: [
        { kind: 'activation', group: 1, weight: 100 },
        { kind: 'mini', group: 1 },
        { kind: 'mini', group: 1 },
      ],
    },
    {
      exerciseId: 'row',
      name: 'Row',
      targetLoad: 80,
      plannedSets: [
        { kind: 'activation', group: 1 },
        { kind: 'mini', group: 1 },
        { kind: 'mini', group: 1 },
      ],
    },
  ],
  createdAt: day(1),
  updatedAt: day(1),
};

// Press: every cluster at 12 → INCREASE to 105. Row: 10 reps → HOLD at 80,
// which is the template's load already, so there is nothing to move.
const session = {
  id: 'live',
  status: 'active',
  date: day(7),
  templateId: 't1',
  templateName: 'Push A',
  exercises: [
    { exerciseId: 'press', name: 'Press', logStyle: 'weight-reps', cues: [], targetLoad: 100, sets: cluster(100, 12, 1) },
    { exerciseId: 'row', name: 'Row', logStyle: 'weight-reps', cues: [], targetLoad: 80, sets: cluster(80, 10, 1) },
  ],
} as unknown as WorkoutSession;

const catalog = [
  { id: 'press', name: 'Press', category: 'compound', muscles: ['chest'], defaultCues: [], createdAt: day(1) },
  { id: 'row', name: 'Row', category: 'compound', muscles: ['back'], defaultCues: [], createdAt: day(1) },
] as never;

function makeTrain(autoApplyProgression?: boolean) {
  return {
    active: session,
    editingExisting: false,
    templates: [template],
    recentSessions: [] as WorkoutSession[],
    catalog,
    trainingPhase: 'cut' as const,
    autoApplyProgression,
    finishWorkout: jest.fn().mockResolvedValue(true),
    saveTemplate: jest.fn().mockResolvedValue(undefined),
  };
}

async function open(train: ReturnType<typeof makeTrain>) {
  const ui = await render(<TrainFinishSheet train={train} visible onClose={() => {}} />);
  await waitFor(() => expect(ui.getByTestId('finish-confirm')).toBeTruthy());
  return ui;
}

describe('finish sheet — the engine calls, read with this session as the newest', () => {
  // S25 round 2, Train-1: ONE line for next time, against today's weight, and
  // a labelled switch — no "· HOLD", no "Template 100 → 105", no counter.
  it('says next time\'s weight against today\'s, once, with a labelled switch for the template', async () => {
    const ui = await open(makeTrain());
    // S25 r5 TR-1: a lift the template can follow is ONE block — the name
    // with "next time", then the two numbers. No separate headline.
    expect(ui.queryByTestId('finish-call-press-headline')).toBeNull();
    // A change keeps its reason; the engine's vocabulary does not show.
    expect(ui.getByText('Every cluster at the top of the range (12; lowest 12). Next step 105\u00a0lb, +5%.')).toBeTruthy();
    expect(ui.queryByText(/INCREASE|HOLD/)).toBeNull();
    expect(ui.queryByText(/^Expected:/)).toBeNull();
    const toggle = ui.getByTestId('finish-toggle-press');
    // A choice between two named numbers (S25 r4 TR-4), not a switch.
    expect(toggle.props.accessibilityRole).toBe('radio');
    expect(toggle.props.accessibilityLabel).toBe('105\u00a0lb · move up, Push A');
    expect(ui.getByTestId('finish-keep-press').props.accessibilityLabel).toBe('100\u00a0lb · same as today, Push A');
    expect(ui.getByTestId('finish-change-press').props.children).toBe('Press next time');
    // The suggestion is the default, and its chip says so with a check as
    // well as its fill (A17).
    expect(toggle.props.accessibilityState).toMatchObject({ checked: true });
    expect(ui.getByTestId('finish-toggle-press-check', { includeHiddenElements: true })).toBeTruthy();
    expect(ui.queryByTestId('finish-keep-press-check', { includeHiddenElements: true })).toBeNull();
    // A hold says it is the same weight, and needs no reason.
    expect(ui.getByTestId('finish-call-row-headline').props.children).toBe('Next time: 80\u00a0lb (same as today)');
    expect(ui.queryByTestId('finish-call-row-reason')).toBeNull();
    // A hold at the template's own load moves nothing: no switch for it.
    expect(ui.queryByTestId('finish-toggle-row')).toBeNull();
  });
});

describe('a lift logged in part (S25 Train-2)', () => {
  it('says which sets the call read, and leaves its template box unticked', async () => {
    const train = makeTrain();
    const press = session.exercises[0];
    train.active = {
      ...session,
      exercises: [
        { ...press, sets: [...press.sets, { kind: 'activation', group: 2, weight: 100 }, { kind: 'mini', group: 2 }, { kind: 'mini', group: 2 }] },
        session.exercises[1],
      ],
    } as unknown as WorkoutSession;
    const ui = await open(train);
    // Why the template is the default here is said beside the choice (r5 TR-1).
    expect(ui.getByTestId('finish-call-press-partial')).toHaveTextContent(
      /^You did 3 of 6 sets, too few to change the template, so next time starts at 100\slb\. Pick 105\slb to start there instead\.$/,
    );
    expect(ui.getByTestId('finish-toggle-press').props.accessibilityState).toMatchObject({ checked: false });
    // A full lift says nothing of the kind.
    expect(ui.queryByTestId('finish-call-row-partial')).toBeNull();
    // Keeping is a named answer, picked (S25 r4 TR-4): no footnote to explain off.
    // Both chips name where next time starts (S25 r20 TRN-28b).
    expect(ui.getByTestId('finish-keep-press')).toHaveTextContent(/Start at 100\slb$/);
    expect(ui.getByTestId('finish-toggle-press')).toHaveTextContent(/Start at 105\slb$/);
    expect(ui.getByTestId('finish-keep-press').props.accessibilityState).toMatchObject({ checked: true });
    expect(ui.getByTestId('finish-keep-press-check', { includeHiddenElements: true })).toBeTruthy();
    // Moving it is still one tap, and the check moves with it.
    await fireEvent.press(ui.getByTestId('finish-toggle-press'));
    expect(ui.getByTestId('finish-toggle-press').props.accessibilityState).toMatchObject({ checked: true });
    expect(ui.getByTestId('finish-toggle-press-check', { includeHiddenElements: true })).toBeTruthy();
    expect(ui.queryByTestId('finish-keep-press-check', { includeHiddenElements: true })).toBeNull();
    expect(ui.getByTestId('finish-keep-press').props.accessibilityState).toMatchObject({ checked: false });
  });

  // S25 r17 TRN-1: after a heavier day than the template (a new best), the
  // preselected template chip read "100 lb · move down" with no reason. It
  // names the template, and the line under it says why it stays.
  it('a template below today\'s weight is named as the template, never "move down"', async () => {
    const train = makeTrain();
    train.active = {
      ...session,
      exercises: [
        {
          ...session.exercises[0],
          sets: [...cluster(105, 12, 1), { kind: 'activation', group: 2, weight: 105 }, { kind: 'mini', group: 2 }, { kind: 'mini', group: 2 }],
        },
        session.exercises[1],
      ],
    } as unknown as WorkoutSession;
    const ui = await open(train);
    // Both chips name where next time starts (S25 r20 TRN-28b).
    expect(ui.getByTestId('finish-keep-press')).toHaveTextContent(/Start at 100\slb$/);
    expect(ui.getByTestId('finish-toggle-press')).toHaveTextContent(/Start at 110\slb$/);
    expect(ui.getByTestId('finish-keep-press').props.accessibilityState).toMatchObject({ checked: true });
    // The default chip comes first (S25 r18 TRN-22).
    const radios = ui.getAllByRole('radio').map((r) => r.props.testID);
    expect(radios.indexOf('finish-keep-press')).toBeLessThan(radios.indexOf('finish-toggle-press'));
    expect(ui.queryByText(/move down/)).toBeNull();
    expect(ui.getByTestId('finish-call-press-partial')).toHaveTextContent(/too few to change the template, so next time starts at 100\slb\./);
    // UX r3 ignia-r-finish-U-OTHER-1: the engine's "every cluster at the top"
    // reason argued for the step up, over a default that starts lower.
    expect(ui.queryByTestId('finish-call-press-reason')).toBeNull();
  });

  // S25 r23 TRN-45: the card, editor and session already showed the step
  // ("105 lb · up from 100 lb", core `sessionStartLoad`). Keeping takes next
  // time BACK to 100, so "too few to change the template" said the opposite.
  it('a step the lifter already saw is said as going back, not as the template staying', async () => {
    const train = makeTrain();
    const before = {
      ...session,
      id: 'before',
      status: 'completed',
      date: day(3),
      exercises: [session.exercises[0]],
    } as unknown as WorkoutSession;
    train.recentSessions = [before];
    train.active = {
      ...session,
      exercises: [
        {
          ...session.exercises[0],
          targetLoad: 105,
          sets: [...cluster(105, 10, 1), { kind: 'activation', group: 2, weight: 105 }, { kind: 'mini', group: 2 }, { kind: 'mini', group: 2 }],
        },
        session.exercises[1],
      ],
    } as unknown as WorkoutSession;
    const ui = await open(train);
    expect(ui.getByTestId('finish-keep-press')).toHaveTextContent(/Start at 100\slb$/);
    expect(ui.getByTestId('finish-toggle-press')).toHaveTextContent(/Start at 105\slb$/);
    expect(ui.getByTestId('finish-call-press-partial')).toHaveTextContent(
      /^Only 3 of 6 sets done, so next time goes back to the template's 100\slb\.$/,
    );
    expect(ui.queryByText(/too few to change the template/)).toBeNull();
  });
});

describe('auto-apply OFF (the default): the template moves only on the tap', () => {
  it('Complete asks once, with the system action sheet; "Keep original" leaves the load where it is', async () => {
    const train = makeTrain(undefined);
    const ui = await open(train);
    expect(ui.queryByTestId('finish-auto-apply')).toBeNull();
    // No separate Apply button any more (train-ux F2): Complete asks.
    expect(ui.queryByTestId('finish-apply')).toBeNull();
    await fireEvent.press(ui.getByTestId('finish-confirm'));
    await waitFor(() => expect(asked?.title).toBe('Update Push A?'));
    expect(asked?.message).toBe('Press: 100\u00a0lb → 105\u00a0lb');
    expect(asked?.options).toEqual(['Update Push A', 'Keep original', 'Cancel']);
    expect(asked?.cancelButtonIndex).toBe(2);
    // Nothing is recorded while the question is open.
    expect(train.finishWorkout).not.toHaveBeenCalled();
    await choose(1);
    await waitFor(() => expect(train.finishWorkout).toHaveBeenCalledTimes(1));
    // S25 r19 TRN-28: the load stays, and the choice is recorded as the
    // lifter's, so the next session opens at 100 lb as well (core
    // `honourLifterLoad`). Without it the session opened at the call's 105.
    await waitFor(() => expect(train.saveTemplate).toHaveBeenCalledTimes(1));
    const press = (train.saveTemplate.mock.calls[0] as unknown as [WorkoutTemplate])[0].exercises[0];
    expect(press.targetLoad).toBe(100);
    expect(press.loadLog).toEqual([expect.objectContaining({ to: 100, by: 'user', reason: 'Kept when you finished' })]);
    expect(press.loadLog?.[0]).not.toHaveProperty('from');
  });

  it('"Update Push A" records the workout FIRST, then writes the template whole with the engine entry', async () => {
    const order: string[] = [];
    const train = makeTrain(false);
    train.finishWorkout.mockImplementation(async () => { order.push('finish'); return true; });
    train.saveTemplate.mockImplementation(async () => { order.push('save'); });
    const ui = await open(train);
    expect(train.saveTemplate).not.toHaveBeenCalled();
    await fireEvent.press(ui.getByTestId('finish-confirm'));
    await choose(0);
    await waitFor(() => expect(train.saveTemplate).toHaveBeenCalledTimes(1));
    expect(order).toEqual(['finish', 'save']);
    const [draft, id] = train.saveTemplate.mock.calls[0] as unknown as [WorkoutTemplate, string];
    expect(id).toBe('t1');
    expect((draft as { id?: string }).id).toBeUndefined();
    expect(draft.name).toBe('Push A');
    expect(draft.exercises).toHaveLength(2);
    const press = draft.exercises[0];
    expect(press.targetLoad).toBe(105);
    // The planned activation carried the old load explicitly; it moves too.
    expect(press.plannedSets[0].weight).toBe(105);
    expect(press.loadLog).toEqual([
      expect.objectContaining({
        from: 100,
        to: 105,
        by: 'engine',
        reason: 'Every cluster at the top of the range (12; lowest 12). Next step 105\u00a0lb, +5%.',
      }),
    ]);
    // The row that did not move is written back as it was.
    expect(draft.exercises[1]).toEqual(template.exercises[1]);
  });

  it('a failed finish writes nothing, even after "Update"', async () => {
    const train = makeTrain(false);
    train.finishWorkout.mockResolvedValue(false);
    const ui = await open(train);
    await fireEvent.press(ui.getByTestId('finish-confirm'));
    await choose(0);
    await waitFor(() => expect(ui.getByTestId('finish-save-error')).toBeTruthy());
    expect(train.saveTemplate).not.toHaveBeenCalled();
  });

  it('a lift switched off is not offered — with nothing ticked, Complete does not ask', async () => {
    const train = makeTrain(false);
    const ui = await open(train);
    await fireEvent.press(ui.getByTestId('finish-keep-press'));
    expect(ui.getByTestId('finish-toggle-press').props.accessibilityState).toMatchObject({ checked: false });
    await fireEvent.press(ui.getByTestId('finish-confirm'));
    await waitFor(() => expect(train.finishWorkout).toHaveBeenCalledTimes(1));
    expect(asked).toBeNull();
    // Kept, not moved (S25 r19 TRN-28): the load stays, the pick is logged.
    await waitFor(() => expect(train.saveTemplate).toHaveBeenCalledTimes(1));
    const press = (train.saveTemplate.mock.calls[0] as unknown as [WorkoutTemplate])[0].exercises[0];
    expect(press.targetLoad).toBe(100);
    expect(press.loadLog).toEqual([expect.objectContaining({ to: 100, by: 'user' })]);
  });
});

describe('auto-apply ON: Complete applies every proposed move as the engine', () => {
  it('says so, offers no button, and writes the template on finish', async () => {
    const train = makeTrain(true);
    const ui = await open(train);
    expect(ui.getByTestId('finish-auto-apply')).toBeTruthy();
    expect(ui.queryByTestId('finish-apply')).toBeNull();
    expect(train.saveTemplate).not.toHaveBeenCalled();

    await fireEvent.press(ui.getByTestId('finish-confirm'));
    await waitFor(() => expect(train.saveTemplate).toHaveBeenCalledTimes(1));
    expect(train.finishWorkout).toHaveBeenCalledTimes(1);
    const [draft, id] = train.saveTemplate.mock.calls[0];
    expect(id).toBe('t1');
    expect(draft.exercises[0].targetLoad).toBe(105);
    expect(draft.exercises[0].loadLog).toEqual([expect.objectContaining({ from: 100, to: 105, by: 'engine' })]);
  });

  it('a failed finish applies nothing', async () => {
    const train = makeTrain(true);
    train.finishWorkout.mockResolvedValue(false);
    const ui = await open(train);
    await fireEvent.press(ui.getByTestId('finish-confirm'));
    await waitFor(() => expect(ui.getByTestId('finish-save-error')).toBeTruthy());
    expect(train.saveTemplate).not.toHaveBeenCalled();
  });
});

describe('Program v2: the one automatic switch runs AFTER the progression write, with its loads', () => {
  it('auto-apply on: the template write lands first, then the switch gets the applied rows and this session', async () => {
    const order: string[] = [];
    let release!: () => void;
    const train = {
      ...makeTrain(true),
      saveTemplate: jest.fn(() => new Promise<void>((r) => { release = () => { order.push('save'); r(); }; })),
      maybeAutoSwitchProgram: jest.fn(async () => { order.push('switch'); return true; }),
    };
    const ui = await open(train);
    await fireEvent.press(ui.getByTestId('finish-confirm'));
    await waitFor(() => expect(train.saveTemplate).toHaveBeenCalledTimes(1));
    // The switch waits for the write.
    expect(train.maybeAutoSwitchProgram).not.toHaveBeenCalled();
    release();
    await waitFor(() => expect(train.maybeAutoSwitchProgram).toHaveBeenCalledTimes(1));
    expect(order).toEqual(['save', 'switch']);
    const [s, live] = train.maybeAutoSwitchProgram.mock.calls[0] as unknown as [WorkoutSession, WorkoutTemplate];
    expect(s.id).toBe('live');
    expect(live.exercises[0].targetLoad).toBe(105);
  });

  it('auto-apply off, "Keep original": the switch is asked with the template as it stands', async () => {
    const train = { ...makeTrain(false), maybeAutoSwitchProgram: jest.fn().mockResolvedValue(false) };
    const ui = await open(train);
    await fireEvent.press(ui.getByTestId('finish-confirm'));
    await choose(1);
    await waitFor(() => expect(train.maybeAutoSwitchProgram).toHaveBeenCalledTimes(1));
    // The only write is the kept call's log entry (S25 r19 TRN-28); the load stays.
    expect(train.saveTemplate).toHaveBeenCalledTimes(1);
    expect((train.maybeAutoSwitchProgram.mock.calls[0] as unknown as [WorkoutSession, WorkoutTemplate])[1].exercises[0].targetLoad).toBe(100);
  });
});

/**
 * S23-10 (owner, 2026-10-12): lifts added or removed mid-session are offered
 * for the template in the SAME question as the load moves. The template takes
 * them only on "Update", only after the workout is recorded, and auto-apply
 * never applies them.
 */
describe('S23-10: lifts added or removed mid-session', () => {
  const fly = {
    exerciseId: 'fly', name: 'Cable Fly', logStyle: 'weight-reps', cues: [],
    sets: [
      { kind: 'working', weight: 30, reps: 12, done: true },
      { kind: 'working', weight: 30, reps: 11, done: true },
    ],
  };
  const pressEx = session.exercises[0];
  const rowEx = session.exercises[1];
  // Press done, Row deleted from the workout, Cable Fly added after Press.
  const reshaped = { ...session, exercises: [pressEx, fly] } as unknown as WorkoutSession;
  const trainWith = (s: WorkoutSession, auto?: boolean) => ({ ...makeTrain(auto), active: s });

  it('ONE question lists the load move and the structure lines', async () => {
    const train = trainWith(reshaped, false);
    const ui = await open(train);
    await fireEvent.press(ui.getByTestId('finish-confirm'));
    await waitFor(() => expect(asked?.title).toBe('Update Push A?'));
    expect(asked?.message).toBe('Press: 100\u00a0lb → 105\u00a0lb\nAdd Cable Fly\nRemove Row');
    expect(asked?.options).toEqual(['Update Push A', 'Keep original', 'Cancel']);
    expect(train.finishWorkout).not.toHaveBeenCalled();
  });

  it('"Update" records first, then writes the template in the session\'s shape — the added lift after Press, its load on targetLoad only', async () => {
    const order: string[] = [];
    const train = trainWith(reshaped, false);
    train.finishWorkout.mockImplementation(async () => { order.push('finish'); return true; });
    train.saveTemplate.mockImplementation(async () => { order.push('save'); });
    const ui = await open(train);
    await fireEvent.press(ui.getByTestId('finish-confirm'));
    await choose(0);
    await waitFor(() => expect(train.saveTemplate).toHaveBeenCalledTimes(1));
    expect(order).toEqual(['finish', 'save']);
    const [draft] = train.saveTemplate.mock.calls[0] as unknown as [WorkoutTemplate, string];
    expect(draft.exercises.map((e) => e.exerciseId)).toEqual(['press', 'fly']);
    expect(draft.exercises[0].targetLoad).toBe(105);
    expect(draft.exercises[1]).toMatchObject({
      exerciseId: 'fly', name: 'Cable Fly', targetLoad: 30, lastModifiedBy: 'user',
      plannedSets: [{ kind: 'working', reps: 12 }, { kind: 'working', reps: 11 }],
    });
    expect(draft.exercises[1].plannedSets.some((p) => p.weight != null)).toBe(false);
  });

  it('"Keep original" finishes and leaves the template\'s shape and loads as they were', async () => {
    const train = trainWith(reshaped, false);
    const ui = await open(train);
    await fireEvent.press(ui.getByTestId('finish-confirm'));
    await choose(1);
    await waitFor(() => expect(train.finishWorkout).toHaveBeenCalledTimes(1));
    // One write: the kept Press call's log entry (S25 r19 TRN-28), nothing else.
    await waitFor(() => expect(train.saveTemplate).toHaveBeenCalledTimes(1));
    const [draft] = train.saveTemplate.mock.calls[0] as unknown as [WorkoutTemplate, string];
    expect(draft.exercises.map((e) => [e.exerciseId, e.targetLoad])).toEqual(template.exercises.map((e) => [e.exerciseId, e.targetLoad]));
    expect(draft.exercises[0].loadLog).toEqual([expect.objectContaining({ to: 100, by: 'user' })]);
  });

  it('Cancel neither finishes nor writes', async () => {
    const train = trainWith(reshaped, false);
    const ui = await open(train);
    await fireEvent.press(ui.getByTestId('finish-confirm'));
    await choose(2);
    expect(train.finishWorkout).not.toHaveBeenCalled();
    expect(train.saveTemplate).not.toHaveBeenCalled();
  });

  it('a failed finish writes no structure either', async () => {
    const train = trainWith(reshaped, false);
    train.finishWorkout.mockResolvedValue(false);
    const ui = await open(train);
    await fireEvent.press(ui.getByTestId('finish-confirm'));
    await choose(0);
    await waitFor(() => expect(ui.getByTestId('finish-save-error')).toBeTruthy());
    expect(train.saveTemplate).not.toHaveBeenCalled();
  });

  it('a program-version switch since the session started proposes no structure (review R2 P2-7)', async () => {
    // Started as v1; Settings switched the program to v2 mid-workout, which
    // swaps the template body under the same id. Its "differences" are the
    // other version's lifts — offering them would let Update undo the switch.
    const moved = { ...reshaped, templateVersion: 'v1' } as unknown as WorkoutSession;
    const train = { ...trainWith(moved, false), programVersion: 'v2' as const };
    const ui = await open(train);
    await fireEvent.press(ui.getByTestId('finish-confirm'));
    await waitFor(() => expect(asked?.message).toBe('Press: 100\u00a0lb → 105\u00a0lb'));
  });

  it('a labelled session ("v2.4") reads the switch off programVersion (2026-11-26)', async () => {
    const moved = { ...reshaped, templateVersion: 'v2.4', programVersion: 'v1' } as unknown as WorkoutSession;
    const train = { ...trainWith(moved, false), programVersion: 'v2' as const };
    const ui = await open(train);
    await fireEvent.press(ui.getByTestId('finish-confirm'));
    await waitFor(() => expect(asked?.message).toBe('Press: 100\u00a0lb → 105\u00a0lb'));
  });

  it('a labelled session ("v2.4") with no switch still proposes structure', async () => {
    const same = { ...reshaped, templateVersion: 'v2.4', programVersion: 'v2' } as unknown as WorkoutSession;
    const train = { ...trainWith(same, false), programVersion: 'v2' as const };
    const ui = await open(train);
    await fireEvent.press(ui.getByTestId('finish-confirm'));
    await waitFor(() => expect(asked?.message).toBe('Press: 100\u00a0lb → 105\u00a0lb\nAdd Cable Fly\nRemove Row'));
  });

  it('the same version as at the start still proposes structure', async () => {
    const same = { ...reshaped, templateVersion: 'v2' } as unknown as WorkoutSession;
    const train = { ...trainWith(same, false), programVersion: 'v2' as const };
    const ui = await open(train);
    await fireEvent.press(ui.getByTestId('finish-confirm'));
    await waitFor(() => expect(asked?.message).toBe('Press: 100\u00a0lb → 105\u00a0lb\nAdd Cable Fly\nRemove Row'));
  });

  it('with every load box off, structure alone still asks', async () => {
    const train = trainWith(reshaped, false);
    const ui = await open(train);
    await fireEvent.press(ui.getByTestId('finish-keep-press'));
    await fireEvent.press(ui.getByTestId('finish-confirm'));
    await waitFor(() => expect(asked?.message).toBe('Add Cable Fly\nRemove Row'));
    await choose(0);
    await waitFor(() => expect(train.saveTemplate).toHaveBeenCalledTimes(1));
    const [draft] = train.saveTemplate.mock.calls[0] as unknown as [WorkoutTemplate, string];
    // The unticked load move stays where it was; the structure lands.
    expect(draft.exercises.map((e) => [e.exerciseId, e.targetLoad])).toEqual([['press', 100], ['fly', 30]]);
  });

  it('unstarted is not removed: a template lift still in the workout with nothing logged asks nothing about it', async () => {
    const untouchedRow = { ...rowEx, sets: rowEx.sets.map((x) => ({ kind: x.kind, group: x.group, weight: 80, done: false })) };
    const train = trainWith({ ...session, exercises: [pressEx, untouchedRow] } as unknown as WorkoutSession, false);
    const ui = await open(train);
    // An unstarted myo-reps lift gets no call: read as it was, the engine
    // returned repeat-invalid with no reason and the sheet threw (2026-10-12).
    expect(ui.queryByTestId('finish-call-row')).toBeNull();
    await fireEvent.press(ui.getByTestId('finish-keep-press'));
    await fireEvent.press(ui.getByTestId('finish-confirm'));
    await waitFor(() => expect(train.finishWorkout).toHaveBeenCalledTimes(1));
    expect(asked).toBeNull();
    // The kept Press call is logged (S25 r19 TRN-28); the shape is not touched.
    await waitFor(() => expect(train.saveTemplate).toHaveBeenCalledTimes(1));
    const [draft] = train.saveTemplate.mock.calls[0] as unknown as [WorkoutTemplate, string];
    expect(draft.exercises.map((e) => e.exerciseId)).toEqual(template.exercises.map((e) => e.exerciseId));
  });

  it('auto-apply ON never applies structure: it asks about the structure only, and "Keep original" still lands the load moves', async () => {
    const train = trainWith(reshaped, true);
    const ui = await open(train);
    await fireEvent.press(ui.getByTestId('finish-confirm'));
    await waitFor(() => expect(asked?.message).toBe('Add Cable Fly\nRemove Row'));
    await choose(1);
    await waitFor(() => expect(train.saveTemplate).toHaveBeenCalledTimes(1));
    const [draft] = train.saveTemplate.mock.calls[0] as unknown as [WorkoutTemplate, string];
    expect(draft.exercises.map((e) => [e.exerciseId, e.targetLoad])).toEqual([['press', 105], ['row', 80]]);
  });

  it('auto-apply ON + "Update": one write with the load moves AND the structure', async () => {
    const train = trainWith(reshaped, true);
    const ui = await open(train);
    await fireEvent.press(ui.getByTestId('finish-confirm'));
    await choose(0);
    await waitFor(() => expect(train.saveTemplate).toHaveBeenCalledTimes(1));
    const [draft] = train.saveTemplate.mock.calls[0] as unknown as [WorkoutTemplate, string];
    expect(draft.exercises.map((e) => [e.exerciseId, e.targetLoad])).toEqual([['press', 105], ['fly', 30]]);
  });
});
