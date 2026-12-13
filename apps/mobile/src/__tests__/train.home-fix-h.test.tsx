import React from 'react';
import { fireEvent, renderWithProviders as render, waitFor, within } from '@/test-utils';
import type { WorkoutSession, WorkoutTemplate } from '@/lib/workout';

/**
 * Train home, final fix round (fix agent H, 2026-10-12) — the re-score's
 * `RESCORE-home-progression.md` N-findings this agent owns:
 *
 * - N1  the history row's menu preview names each lift again;
 * - N4/N5 the hero is one window, called "Last 7 days", and its top set is
 *       that window's, with the lift named;
 * - N6  the exercise library has a visible Done;
 * - N7  Next up and the template card wear the same tag;
 * - N8  a starter's content is in its row's label, not a button hint;
 * - N10/N11 template cards and the title row at accessibility sizes.
 */

const NOW = new Date();
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 24 * 60 * 60 * 1000);

const mockTrain = {
  loading: false,
  activePending: false,
  error: null as Error | null,
  errorKind: null as 'save' | 'load' | null,
  clearError: jest.fn(),
  catalog: [
    { id: 'e1', name: 'Bench', muscles: ['chest'], defaultCues: [], logStyle: 'weight-reps', createdAt: daysAgo(90) },
    { id: 'e2', name: 'Row', muscles: ['back'], defaultCues: [], logStyle: 'weight-reps', createdAt: daysAgo(90) },
  ],
  templates: [] as WorkoutTemplate[],
  drafts: [] as unknown[],
  pendingLoadTestFor: () => null,
  recentSessions: [] as WorkoutSession[],
  active: null as WorkoutSession | null,
  saving: false,
  editingExisting: false,
  startWorkout: jest.fn(),
  startFromTemplate: jest.fn(),
  startCardioWorkout: jest.fn(),
  saveTemplate: jest.fn(),
  cloneStarterTemplate: jest.fn(),
  deleteTemplate: jest.fn().mockResolvedValue(undefined),
  addLibraryExercise: jest.fn(),
  editCatalogExercise: jest.fn().mockResolvedValue(undefined),
  deleteSession: jest.fn().mockResolvedValue(undefined),
  reopenSession: jest.fn(),
};

jest.mock('@/components/BottomSheet', () => {
  const actual = jest.requireActual('@/components/BottomSheet');
  return {
    ...actual,
    NATIVE_SHEETS: false,
    BottomSheet: (p: object) => actual.BottomSheet({ ...p, native: false }),
  };
});
// Off iOS the menu renders its child alone; here the preview renders beside
// it, so what the long-press would show can be read.
jest.mock('@/components/ContextMenu', () => {
  const { View } = jest.requireActual('react-native');
  return {
    CONTEXT_MENUS: false,
    ContextMenu: ({ children, preview }: { children: React.ReactNode; preview?: React.ReactNode }) => (
      <>
        {children}
        {preview ? <View testID="ctx-preview">{preview}</View> : null}
      </>
    ),
  };
});
jest.mock('@/components/ConfirmSheet', () => ({ confirm: jest.fn() }));
jest.mock('@/lib/connectivity', () => ({ useIsOffline: () => false, isOffline: () => false }));
jest.mock('@/hooks/useTrain', () => ({ useTrain: () => mockTrain }));
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: null }) }));
jest.mock('@/lib/reviewPrompt', () => ({ recordPositiveMoment: jest.fn() }));

import TrainScreen from '@/app/(app)/train';
import { ExerciseLibrarySheet } from '@/components/train/ExerciseLibrarySheet';
import { StarterTemplatesSheet } from '@/components/train/StarterTemplatesSheet';

const flat = (style: unknown) => Object.assign({}, ...[style].flat(Infinity).filter(Boolean));

const straight = (n = 3) => Array.from({ length: n }, () => ({ kind: 'working' as const }));

const pushA = {
  id: 't1',
  name: 'Push A',
  exercises: [
    { exerciseId: 'e1', name: 'Bench', logStyle: 'weight-reps', plannedSets: straight() },
    { exerciseId: 'e2', name: 'Row', logStyle: 'weight-reps', plannedSets: straight() },
  ],
  createdAt: daysAgo(90),
  updatedAt: daysAgo(90),
} as unknown as WorkoutTemplate;

function done(id: string, d: number, exercises: { id: string; name: string; weight: number; reps?: number }[], templateId?: string): WorkoutSession {
  return {
    id,
    status: 'completed',
    date: daysAgo(d),
    createdAt: daysAgo(d),
    updatedAt: daysAgo(d),
    templateId,
    templateName: templateId ? 'Push A' : undefined,
    exercises: exercises.map((e) => ({
      exerciseId: e.id,
      name: e.name,
      logStyle: 'weight-reps',
      cues: [],
      sets: [1, 2, 3].map(() => ({ kind: 'working', weight: e.weight, reps: e.reps ?? 8, done: true })),
    })),
  } as WorkoutSession;
}

let spy: jest.SpyInstance | null = null;
// The RN jest preset reports fontScale 2 unless told otherwise.
const atFontScale = (fontScale: number) => {
  spy = jest.spyOn(jest.requireActual('react-native'), 'useWindowDimensions').mockReturnValue({ width: 390, height: 844, scale: 3, fontScale });
};

beforeEach(() => {
  jest.clearAllMocks();
  mockTrain.templates = [];
  mockTrain.drafts = [];
  mockTrain.recentSessions = [];
});
afterEach(() => {
  spy?.mockRestore();
  spy = null;
});

describe('hero (N4, N5)', () => {
  it('names its window "Last 7 days" and its top set is that window’s, with the lift', async () => {
    mockTrain.recentSessions = [
      done('s1', 2, [{ id: 'sq', name: 'Back Squat', weight: 185, reps: 5 }]),
      done('s2', 40, [{ id: 'dl', name: 'Deadlift', weight: 315, reps: 3 }]),
    ];
    const ui = await render(<TrainScreen />);
    expect(ui.getByText('Last 7 days')).toBeTruthy();
    expect(ui.queryByText('This week')).toBeNull();
    // With its reps, under a plain name (S25 r11 TRN-6).
    expect(ui.getByTestId('hero-top-set')).toHaveTextContent('Heaviest set · Back Squat  185 lb × 5');
  });

  it('a history row leads with what the workout was and how long, volume after (S25 r11 TRN-7)', async () => {
    mockTrain.recentSessions = [{ ...done('s1', 2, [{ id: 'sq', name: 'Back Squat', weight: 185, reps: 5 }], 't1'), durationMin: 58 }];
    const ui = await render(<TrainScreen />);
    expect(ui.getByTestId('session-s1-detail')).toHaveTextContent(/^1\sexercise · 3\ssets · 58\smin · Volume 2,775\slb$/);
  });

  it('a named row carries its date on the name\'s line, not a line of its own (UX r2 ignia-t-train-M-LEN-2-1)', async () => {
    mockTrain.recentSessions = [{ ...done('s1', 2, [{ id: 'sq', name: 'Back Squat', weight: 185, reps: 5 }], 't1'), templateName: 'Upper A', durationMin: 58 }];
    const ui = await render(<TrainScreen />);
    expect(ui.getByTestId('session-s1-title')).toHaveTextContent(/^Upper A · \w{3}, \w{3} \d+$/);
    expect(ui.getByTestId('session-s1-detail')).toHaveTextContent(/^1\sexercise/);
  });

  it('at accessibility sizes the stat chips drop the capsule ends that clipped their letters (UX r2 ignia-t-train-P-IOS-01-1)', async () => {
    mockTrain.recentSessions = [done('s1', 2, [{ id: 'sq', name: 'Back Squat', weight: 185, reps: 5 }])];
    const rn = require('react-native');
    const spy = jest.spyOn(rn, 'useWindowDimensions').mockReturnValue({ width: 390, height: 844, scale: 3, fontScale: 3.1 });
    try {
      const ui = await render(<TrainScreen />);
      expect(ui.getByTestId('hero-top-set')).toHaveStyle({ borderRadius: 8 });
    } finally {
      spy.mockRestore();
    }
  });

  it('an empty week says so in the same words, with no top set', async () => {
    mockTrain.recentSessions = [done('s2', 40, [{ id: 'dl', name: 'Deadlift', weight: 315 }])];
    const ui = await render(<TrainScreen />);
    expect(ui.getByText('No workouts in the last 7 days — start one below.')).toBeTruthy();
    expect(ui.queryByTestId('hero-top-set')).toBeNull();
  });
});

describe('the template preview opens at the session\'s load (S25 r7 TRN-1)', () => {
  const upperA = {
    ...pushA,
    exercises: [{
      exerciseId: 'e1', name: 'Bench', logStyle: 'weight-reps', setStructure: 'straight', targetLoad: 170,
      progression: { targetReps: 8, holdSessions: 2, incrementLb: 5 }, plannedSets: straight(),
    }],
  } as unknown as WorkoutTemplate;

  it('says 175 ↑ where the template says 170 — the load Start will seed — and no card toggle', async () => {
    mockTrain.templates = [upperA];
    mockTrain.recentSessions = [
      done('s1', 2, [{ id: 'e1', name: 'Bench', weight: 170 }], 't1'),
      done('s2', 4, [{ id: 'e1', name: 'Bench', weight: 170 }], 't1'),
    ];
    const ui = await render(<TrainScreen />);
    expect(ui.queryByTestId('next-session-t1')).toBeNull();
    await fireEvent.press(ui.getByTestId('edit-template-t1'));
    const row = await waitFor(() => ui.getByTestId('template-preview-row-0'));
    // In words, as the spoken label already said (S25 r8 TRN-4).
    expect(row).toHaveTextContent(/^Bench3 × 8 · 175\slb · up from the template's 170\slb$/);
    expect(row.props.accessibilityLabel.replace(/ /g, ' ')).toBe("Bench, 3 × 8 · 175 lb, up from the template's 170 lb");
  });

  it('keeps the template\'s load when the call holds it', async () => {
    mockTrain.templates = [upperA];
    mockTrain.recentSessions = [done('s1', 2, [{ id: 'e1', name: 'Bench', weight: 170 }], 't1')];
    const ui = await render(<TrainScreen />);
    await fireEvent.press(ui.getByTestId('edit-template-t1'));
    const row = await waitFor(() => ui.getByTestId('template-preview-row-0'));
    expect(row).toHaveTextContent('Bench3 × 8 · 170 lb');
    expect(row.props.accessibilityLabel).toBe('Bench, 3 × 8 · 170 lb');
  });

  it('the Next-up card and each history row show a chevron: they open on a tap (S25 r3 TR-15)', async () => {
    mockTrain.templates = [pushA];
    mockTrain.recentSessions = [done('s1', 3, [{ id: 'e1', name: 'Bench', weight: 135 }], 't1')];
    const ui = await render(<TrainScreen />);
    expect(ui.getByTestId('session-chevron-s1', { includeHiddenElements: true })).toBeTruthy();
    // The only template is Next up: no Start of its own on the card, so the
    // chevron is what says "tap" (a card with Start beside it needs none).
    expect(ui.queryByTestId('start-template-t1')).toBeNull();
    expect(ui.getByTestId('template-chevron-t1', { includeHiddenElements: true })).toBeTruthy();
  });
});

describe('the pinned title row (S25 r7 SHELL-4)', () => {
  it('has bottom padding and the scroll-edge hairline Trends draws; scrolled away at large text, it has none', async () => {
    atFontScale(1);
    const ui = await render(<TrainScreen />);
    const row = ui.getByTestId('train-header');
    expect(flat(row.props.style).paddingBottom).toBeGreaterThan(0);
    expect(within(row).getByTestId('train-header-edge')).toBeTruthy();
    expect(ui.getByTestId('train-start-scroll').props.onScroll).toBeTruthy();
    spy?.mockRestore();
    atFontScale(3);
    const big = await render(<TrainScreen />);
    expect(big.queryByTestId('train-header-edge')).toBeNull();
  });
});

describe('history preview (N1)', () => {
  it('lists each lift by name, not only its sets', async () => {
    mockTrain.recentSessions = [done('s1', 3, [{ id: 'e1', name: 'Bench', weight: 135 }, { id: 'e2', name: 'Row', weight: 115 }], 't1')];
    const ui = await render(<TrainScreen />);
    const preview = within(ui.getAllByTestId('ctx-preview').at(-1)!);
    const name = preview.getByTestId('session-preview-name-0');
    expect(name).toHaveTextContent('Bench');
    // `flex: 1` in this column sized the name to nothing.
    expect(flat(name.props.style).flex).toBe(0);
    expect(preview.getByTestId('session-preview-name-1')).toHaveTextContent('Row');
  });
});

describe('one tag per template (N7)', () => {
  const withPair = {
    ...pushA,
    exercises: pushA.exercises.map((e) => ({ ...e, supersetGroup: 1 })),
  } as unknown as WorkoutTemplate;

  it('a template built with supersets says so on Next up AND on its card', async () => {
    mockTrain.templates = [withPair];
    const ui = await render(<TrainScreen />);
    expect(ui.getByTestId('next-up-tag')).toHaveTextContent('Supersets');
    expect(ui.getByTestId('template-supersets-t1')).toHaveTextContent('Supersets');
  });

  it('a superset draft shows the same "since" text in both places', async () => {
    mockTrain.templates = [withPair];
    mockTrain.drafts = [{ id: 'd1', draftOf: 't1', status: 'active', activatedAt: '2026-10-11T12:00:00Z' }];
    const ui = await render(<TrainScreen />);
    const card = ui.getByTestId('template-supersets-t1');
    expect(card).toHaveTextContent(/^Supersets since Oct 1[01]$/);
    expect(ui.getByTestId('next-up-tag')).toHaveTextContent(String(card.props.children));
  });

  it('a plain template wears no tag in either place', async () => {
    mockTrain.templates = [pushA];
    const ui = await render(<TrainScreen />);
    expect(ui.queryByTestId('next-up-tag')).toBeNull();
    expect(ui.queryByTestId('template-supersets-t1')).toBeNull();
  });
});

describe('accessibility text sizes (N10, N11)', () => {
  it('normal size: names on one line beside Start, and the title row pinned', async () => {
    atFontScale(1);
    mockTrain.templates = [pushA];
    const ui = await render(<TrainScreen />);
    expect(ui.getByTestId('template-names-t1').props.numberOfLines).toBe(1);
    expect(ui.queryByTestId('template-actions-row-t1')).toBeNull();
    expect(within(ui.getByTestId('train-start-scroll')).queryByTestId('train-glossary-open')).toBeNull();
    expect(ui.getByTestId('train-glossary-open')).toBeTruthy();
  });

  it('fontScale 2: names in full, Start on its own row, and the title row scrolls away', async () => {
    atFontScale(2);
    // Push A is Next up, which carries its Start (S25 Train-9); Push B's card has its own.
    mockTrain.templates = [pushA, { ...pushA, id: 't2', name: 'Push B' }];
    const ui = await render(<TrainScreen />);
    expect(ui.getByTestId('template-names-t1').props.numberOfLines).toBeUndefined();
    expect(within(ui.getByTestId('template-actions-row-t2')).getByTestId('start-template-t2')).toBeTruthy();
    expect(ui.queryByTestId('start-template-t1')).toBeNull();
    expect(within(ui.getByTestId('train-start-scroll')).getByTestId('train-glossary-open')).toBeTruthy();
    expect(ui.getAllByTestId('train-header')).toHaveLength(1);
  });
});

describe('read-only sheets (N6, N8)', () => {
  it('the exercise library has a visible Done that closes it', async () => {
    const onClose = jest.fn();
    const ui = await render(
      <ExerciseLibrarySheet visible catalog={mockTrain.catalog as never} onClose={onClose} onOpenExercise={jest.fn()} onAddSeed={jest.fn()} />,
    );
    expect(ui.getByRole('header', { name: 'Exercises' })).toBeTruthy();
    await fireEvent.press(ui.getByTestId('library-done'));
    expect(onClose).toHaveBeenCalled();
  });

  // UX_AUDIT S24-13: a plan in one tap. Added last-first, because the newest
  // never-done template is "Next up" and the plan starts with Push Day.
  it('offers Push / Pull / Legs as one plan and adds the three so Push Day is next up', async () => {
    mockTrain.cloneStarterTemplate.mockClear();
    mockTrain.cloneStarterTemplate.mockResolvedValue(undefined);
    const onClose = jest.fn();
    const ui = await render(<StarterTemplatesSheet visible train={mockTrain as never} onClose={onClose} />);
    expect(ui.getByTestId('starter-bundle-ppl')).toBeTruthy();
    await fireEvent.press(ui.getByTestId('use-bundle-ppl'));
    await waitFor(() => expect(mockTrain.cloneStarterTemplate).toHaveBeenCalledTimes(3));
    expect(mockTrain.cloneStarterTemplate.mock.calls.map((c) => (c[0] as { key: string }).key)).toEqual(['leg-day', 'pull-day', 'push-day']);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('does not offer the plan once one of its three is already a template', async () => {
    const saved = mockTrain.templates;
    mockTrain.templates = [{ id: 't1', name: 'Push Day', seedKey: 'push-day', exercises: [] } as unknown as WorkoutTemplate];
    try {
      const ui = await render(<StarterTemplatesSheet visible train={mockTrain as never} onClose={jest.fn()} />);
      expect(ui.queryByTestId('starter-bundle-ppl')).toBeNull();
      expect(ui.getByTestId('use-starter-pull-day')).toBeTruthy();
    } finally {
      mockTrain.templates = saved;
    }
  });

  it('a starter row says what it is in its label; Add stays short', async () => {
    const ui = await render(<StarterTemplatesSheet visible train={mockTrain as never} onClose={jest.fn()} />);
    const info = ui.getByTestId('starter-info-push-day');
    expect(info.props.accessible).toBe(true);
    // The plain line (muscles, sets × reps) comes before the count (S24-13).
    expect(info.props.accessibilityLabel).toMatch(/^Push Day, Chest, shoulders and triceps. Mostly 3 sets of 8–15 reps., \d+ exercises, .+/);
    // On screen the range is joined at its dash (S25 r7 TRN-12).
    expect(ui.getByTestId('starter-desc-push-day')).toHaveTextContent('Chest, shoulders and triceps. Mostly 3 sets of 8⁠–⁠15 reps.');
    const add = ui.getByTestId('use-starter-push-day');
    expect(add.props.accessibilityLabel).toBe('Add Push Day');
    expect(add.props.accessibilityHint).toBeUndefined();
    // One filled button on the sheet, the plan's (S25 r5 TR-7): a starter's
    // own Add is outlined, and the cluster starter's subtitle is a sibling's.
    const flat = (st: unknown) => Object.assign({}, ...[st].flat(3).filter(Boolean));
    expect(flat(add.props.style).backgroundColor).toBe('transparent');
    expect(flat(ui.getByTestId('use-bundle-ppl').props.style).backgroundColor).not.toBe('transparent');
  });

  it('S25 Train-12: tapping a starter shows every lift, read-only, with Add and a way back', async () => {
    const train = { ...mockTrain, cloneStarterTemplate: jest.fn().mockResolvedValue(undefined) };
    const ui = await render(<StarterTemplatesSheet visible train={train as never} onClose={jest.fn()} />);
    await fireEvent.press(ui.getByTestId('starter-info-push-day'));
    expect(ui.getByTestId('starter-preview')).toBeTruthy();
    // Every lift, not three names and "+3".
    expect(ui.getAllByTestId(/^starter-preview-row-/).length).toBe(6);
    // Sets × reps, as the session will offer them (S25 r4 TR-11).
    expect(ui.getByTestId('starter-preview-row-0').props.accessibilityLabel).toMatch(/, 3 × 8$/);
    expect(ui.getByTestId('starter-preview-row-5').props.accessibilityLabel).toMatch(/, 2 × 12$/);
    // The numbers' key and the workout's totals (S25 r5 TR-8); DB spelled out.
    expect(ui.getByTestId('starter-preview-key', { includeHiddenElements: true })).toHaveTextContent('sets × reps');
    expect(ui.getByTestId('starter-preview-totals')).toHaveTextContent(/6 exercises · \d+ sets · ≈ \d+ min$/);
    expect(ui.getByTestId('starter-preview-row-2').props.accessibilityLabel).toMatch(/^Seated Dumbbell Shoulder Press, /);
    await fireEvent.press(ui.getByTestId('starter-preview-back'));
    expect(ui.queryByTestId('starter-preview')).toBeNull();
    await fireEvent.press(ui.getByTestId('starter-info-push-day'));
    // Named, pinned under the list (S25 r3 TR-5): "Add" alone, flush left,
    // ended the list with half the sheet blank.
    expect(within(ui.getByTestId('starter-preview-add-push-day')).getByText('Add Push Day')).toBeTruthy();
    expect(within(ui.getByTestId('starter-preview')).queryByTestId('starter-preview-add-push-day')).toBeNull();
    await fireEvent.press(ui.getByTestId('starter-preview-add-push-day'));
    await waitFor(() => expect(train.cloneStarterTemplate).toHaveBeenCalledWith(expect.objectContaining({ key: 'push-day' })));
  });
});
