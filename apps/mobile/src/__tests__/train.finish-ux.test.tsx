/**
 * The Finish sheet and the share card after the train-ux pass (2026-10-11,
 * review F): a like-for-like volume comparison (F4), a forgotten workout's
 * length (F15), a HOLD that moves the template says why (F16), a record is
 * spoken (F12), the summary stacks at accessibility sizes (F17), and the
 * share card counts what was saved and keeps a fixed layout (F10/F11/J13).
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, renderWithProviders as render, waitFor, within } from '@/test-utils';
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
const mockAnnounce = jest.fn();
const mockConfirm = jest.fn();
jest.mock('@/components/ConfirmSheet', () => ({
  ...jest.requireActual('@/components/ConfirmSheet'),
  confirm: (o: unknown) => mockConfirm(o),
  confirmNative: (o: object) => mockConfirm({ ...o, native: true }),
}));
jest.mock('@/lib/a11y', () => ({ ...jest.requireActual('@/lib/a11y'), announce: (...a: unknown[]) => mockAnnounce(...a) }));

import { FinishSheet, TrainFinishSheet } from '@/components/train/FinishSheet';
import { WorkoutShareCard, workoutShareStats } from '@/components/train/WorkoutShareCard';
import { en } from '@/i18n/en';

const t = ((key: keyof typeof en, params?: Record<string, string | number>) =>
  String(en[key]).replace(/\{(\w+)\}/g, (_, k: string) => String(params?.[k] ?? `{${k}}`))) as never;

const day = (n: number, h = 9) => new Date(2026, 9, n, h);
const set = (weight: number, reps: number) => ({ kind: 'working' as const, weight, reps, done: true });

function live(exercises: WorkoutSession['exercises'], extra: Partial<WorkoutSession> = {}): WorkoutSession {
  return { id: 'live', status: 'active', date: new Date(Date.now() - 50 * 60_000), exercises, ...extra } as WorkoutSession;
}

const ex = (exerciseId: string, sets: ReturnType<typeof set>[] | object[]) =>
  ({ exerciseId, name: exerciseId[0].toUpperCase() + exerciseId.slice(1), logStyle: 'weight-reps', cues: [], sets }) as never;

beforeEach(() => mockAnnounce.mockClear());

describe('volume vs last time is like for like (F4)', () => {
  it('compares the lifts this session logged with the same lifts last time, and says so', async () => {
    const last = {
      id: 'prev', status: 'completed', date: day(1), templateId: 'push',
      exercises: [ex('bench', [set(100, 10)]), ex('row', [set(100, 10)]), ex('curl', [set(50, 10)])],
    } as unknown as WorkoutSession;
    const session = live([ex('bench', [set(100, 11)]), ex('row', [{ kind: 'working' }]), ex('curl', [])], { templateId: 'push' });
    const ui = await render(
      <FinishSheet visible session={session} recentSessions={[last]} invalid={[]} onFinish={jest.fn()} onClose={jest.fn()} />,
    );
    // 1100 against Bench's 1000 — not against the 2500 of all three lifts.
    // With lifts left out it names the one lift compared (S25 r8 TRN-1).
    expect(ui.getByTestId('finish-vs-last')).toHaveTextContent(/^Bench: \+100\slb \(\+10%\) volume vs last time$/);
  });

  it('with sets skipped, never words one lift as the whole workout (S25 r8 TRN-1)', async () => {
    const last = {
      id: 'prev', status: 'completed', date: day(1), templateId: 'upper', templateName: 'Upper A',
      exercises: [ex('bench', [set(170, 8), set(170, 8), set(170, 8)]), ex('row', [set(150, 10)]), ex('press', [set(100, 8)])],
    } as unknown as WorkoutSession;
    // r-finish: one Bench set done, two skipped, Row and Press not started.
    const session = live(
      [ex('bench', [set(175, 8), { kind: 'working' }, { kind: 'working' }]), ex('row', []), ex('press', [])],
      { templateId: 'upper', templateName: 'Upper A' },
    );
    const ui = await render(
      <FinishSheet visible session={session} recentSessions={[last]} invalid={[]} onFinish={jest.fn()} onClose={jest.fn()} />,
    );
    expect(ui.getByTestId('finish-vs-last')).toHaveTextContent(/^Bench: \+40\slb \(\+3%\) volume vs last time$/);
    expect(ui.getByTestId('finish-vs-last')).not.toHaveTextContent(/Upper A/);
  });

  it('keeps the workout-level line when every planned set was done (S25 r8 TRN-1)', async () => {
    const last = {
      id: 'prev', status: 'completed', date: day(1), templateId: 'upper', templateName: 'Upper A',
      exercises: [ex('bench', [set(170, 8)]), ex('row', [set(100, 10)])],
    } as unknown as WorkoutSession;
    const session = live([ex('bench', [set(175, 8)]), ex('row', [set(100, 10)])], { templateId: 'upper', templateName: 'Upper A' });
    const ui = await render(
      <FinishSheet visible session={session} recentSessions={[last]} invalid={[]} onFinish={jest.fn()} onClose={jest.fn()} />,
    );
    expect(ui.getByTestId('finish-vs-last')).toHaveTextContent(/^\+40\slb \(\+2%\) volume vs last Upper A$/);
  });

  it('says which lift moved, in pounds, when one did (S25 round 2, Train-6)', async () => {
    const last = {
      id: 'prev', status: 'completed', date: day(1), templateId: 'push',
      exercises: [ex('bench', [set(170, 8), set(170, 8)]), ex('row', [set(100, 10)])],
    } as unknown as WorkoutSession;
    const session = live([ex('bench', [set(175, 8), { kind: 'working' }]), ex('row', [set(100, 10)]), ex('curl', [])], { templateId: 'push' });
    const ui = await render(
      <FinishSheet visible session={session} recentSessions={[last]} invalid={[]} onFinish={jest.fn()} onClose={jest.fn()} />,
    );
    // 175 × 8 is also a new best, and the record says it (S25 r3 TR-16): no
    // "+5 lb vs last time" line repeating the heading, and no volume line
    // standing in for it.
    expect(ui.getByTestId('finish-pr-hero')).toHaveTextContent('Bench 175 lb × 8', { exact: false });
    expect(ui.queryByTestId('finish-vs-last')).toBeNull();
    // One "Not done" list: the lift not started, then the set skipped.
    expect(ui.getByTestId('finish-not-saved')).toHaveTextContent('Not done: Curl, 1 set of Bench.');
  });

  it('with the moved lift said by its record, the workout is still compared with the last one of its template, in pounds (S25 r7 TRN-11)', async () => {
    const last = {
      id: 'prev', status: 'completed', date: day(1), templateId: 'push', templateName: 'Push A',
      exercises: [ex('bench', [set(170, 8), set(170, 8)]), ex('row', [set(100, 10)])],
    } as unknown as WorkoutSession;
    const session = live([ex('bench', [set(175, 8), { kind: 'working' }]), ex('row', [set(100, 10)])], { templateId: 'push', templateName: 'Push A' });
    const ui = await render(
      <FinishSheet visible session={session} recentSessions={[last]} invalid={[]} onFinish={jest.fn()} onClose={jest.fn()} />,
    );
    // 1400 + 1000 against 1360 + 1000 over the sets done both times — and,
    // with a Bench set skipped, said so (S25 r8 TRN-1).
    expect(ui.getByTestId('finish-vs-last')).toHaveTextContent(/^\+40\slb \(\+2%\) volume vs last time, counting only sets done both times$/);
    // Complete follows the content; the scroll no longer grows to push it down.
    expect(StyleSheet.flatten(ui.getByTestId('finish-scroll').props.style).flexGrow).toBe(0);
  });

  it('a lift that moved without a record still says so, in pounds (S25 round 2, Train-6)', async () => {
    const last = {
      id: 'prev', status: 'completed', date: day(1), templateId: 'push',
      exercises: [ex('bench', [set(170, 8), set(170, 8)]), ex('row', [set(100, 10)])],
    } as unknown as WorkoutSession;
    const session = live([ex('bench', [set(165, 8), set(165, 8)]), ex('row', [set(100, 10)])], { templateId: 'push' });
    const ui = await render(
      <FinishSheet visible session={session} recentSessions={[last]} invalid={[]} onFinish={jest.fn()} onClose={jest.fn()} />,
    );
    expect(ui.queryByTestId('finish-pr-hero')).toBeNull();
    expect(ui.getByTestId('finish-vs-last')).toHaveTextContent('Bench: −5 lb vs last time');
    expect(ui.getByTestId('finish-vs-last')).not.toHaveTextContent(/volume|Row/);
  });
});

describe('a workout left open (F15)', () => {
  it('reads hours as hours, asks for the real length, and passes it to the finish', async () => {
    const onFinish = jest.fn().mockResolvedValue(true);
    const session = live([ex('bench', [set(100, 5)])], { date: new Date(Date.now() - 14 * 60 * 60_000) });
    const ui = await render(
      <FinishSheet visible session={session} recentSessions={[]} invalid={[]} onFinish={onFinish} onClose={jest.fn()} />,
    );
    // Over the 150-min cap with no set times: 60 min pre-filled (core
    // `session-idle.ts` rules 4 + 10), and the tile shows what will be saved.
    expect(ui.getByTestId('finish-long-open')).toHaveTextContent(/The timer ran 14 h 0 min and the sets have no times\. Saving 60 min/);
    expect(ui.getByTestId('finish-length').props.value).toBe('60');
    expect(ui.getByText('1 h 0 min')).toBeTruthy();

    await fireEvent.changeText(ui.getByTestId('finish-length'), '0');
    await fireEvent.press(ui.getByTestId('finish-confirm'));
    expect(ui.getByTestId('finish-length-error')).toBeTruthy();
    expect(onFinish).not.toHaveBeenCalled();

    await fireEvent.changeText(ui.getByTestId('finish-length'), '55');
    expect(ui.getByText('55 min')).toBeTruthy();
    await fireEvent.press(ui.getByTestId('finish-confirm'));
    await waitFor(() => expect(onFinish).toHaveBeenCalledTimes(1));
    expect(onFinish.mock.calls[0][0]).toEqual(expect.objectContaining({ durationMin: 55, durationNote: 'user-entered: 840 → 55 min' }));
  });

  it('11/10: 178 min on the timer saves the last set + 5, flagged auto-capped', async () => {
    const onFinish = jest.fn().mockResolvedValue(true);
    const start = Date.now() - 178 * 60_000;
    const timed = (min: number) => ({ ...set(100, 5), loggedAt: new Date(start + min * 60_000).toISOString() });
    const session = live([ex('bench', [timed(10), timed(52)])], { date: new Date(start) });
    const ui = await render(
      <FinishSheet visible session={session} recentSessions={[]} invalid={[]} onFinish={onFinish} onClose={jest.fn()} />,
    );
    expect(ui.getByTestId('finish-length').props.value).toBe('57');
    await fireEvent.press(ui.getByTestId('finish-confirm'));
    await waitFor(() => expect(onFinish).toHaveBeenCalledTimes(1));
    expect(onFinish.mock.calls[0][0]).toEqual(expect.objectContaining({ durationMin: 57, durationNote: expect.stringMatching(/^auto-capped: 178 → 57 min/) }));
  });

  it('a session over the cap saves only once the lifter confirms it', async () => {
    mockConfirm.mockClear();
    const onFinish = jest.fn().mockResolvedValue(true);
    const start = Date.now() - 178 * 60_000;
    const session = live([ex('bench', [{ ...set(100, 5), loggedAt: new Date(start + 170 * 60_000).toISOString() }])], { date: new Date(start) });
    const ui = await render(
      <FinishSheet visible session={session} recentSessions={[]} invalid={[]} onFinish={onFinish} onClose={jest.fn()} />,
    );
    // A typed 170 is said back first…
    await fireEvent.changeText(ui.getByTestId('finish-length'), '170');
    await fireEvent.press(ui.getByTestId('finish-confirm'));
    expect(onFinish).not.toHaveBeenCalled();
    expect(mockConfirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Save 2\u00a0h 50\u00a0min?', native: true }));
    // …and "Keep 2 h 58 min" is the confirm for the timer's own number.
    await fireEvent.press(ui.getByTestId('finish-keep-long'));
    await fireEvent.press(ui.getByTestId('finish-confirm'));
    await waitFor(() => expect(onFinish).toHaveBeenCalledTimes(1));
    expect(onFinish.mock.calls[0][0]).toEqual(expect.objectContaining({ durationMin: 178, confirmedLong: true }));
  });

  it('a typed length guards the close like the other extras (fix R)', async () => {
    mockConfirm.mockClear();
    const onClose = jest.fn();
    const session = live([ex('bench', [set(100, 5)])], { date: new Date(Date.now() - 14 * 60 * 60_000) });
    const ui = await render(
      <FinishSheet visible session={session} recentSessions={[]} invalid={[]} onFinish={jest.fn()} onClose={onClose} />,
    );
    await fireEvent.press(ui.getByTestId('finish-keep-training'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockConfirm).not.toHaveBeenCalled();
    onClose.mockClear();
    await fireEvent.changeText(ui.getByTestId('finish-length'), '55');
    await fireEvent.press(ui.getByTestId('finish-keep-training'));
    expect(onClose).not.toHaveBeenCalled();
    // The system dialog, not a branded sheet over the native sheet (S23-2).
    expect(mockConfirm).toHaveBeenCalledWith(expect.objectContaining({ title: en['train.finishDropExtrasTitle'], native: true }));
    // Whitespace alone is not a typed value.
    mockConfirm.mockClear();
    await fireEvent.changeText(ui.getByTestId('finish-length'), '  ');
    await fireEvent.press(ui.getByTestId('finish-keep-training'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockConfirm).not.toHaveBeenCalled();
  });

  it('does not ask for an ordinary, timed workout', async () => {
    const timed = { ...set(100, 5), loggedAt: new Date(Date.now() - 10 * 60_000).toISOString() };
    const ui = await render(
      <FinishSheet visible session={live([ex('bench', [timed])])} recentSessions={[]} invalid={[]} onFinish={jest.fn()} onClose={jest.fn()} />,
    );
    expect(ui.queryByTestId('finish-long-open')).toBeNull();
  });

  it('asks, suggesting 60 min, when the sets carry no times (bulk / older logging)', async () => {
    const ui = await render(
      <FinishSheet visible session={live([ex('bench', [set(100, 5)])])} recentSessions={[]} invalid={[]} onFinish={jest.fn()} onClose={jest.fn()} />,
    );
    expect(ui.getByTestId('finish-long-open')).toHaveTextContent(/logged without times/);
    expect(ui.getByTestId('finish-length').props.value).toBe('60');
  });
});

describe('a record is spoken, not only shown (F12)', () => {
  it('announces the record heading once when the sheet opens', async () => {
    const prior = { id: 'prev', status: 'completed', date: day(1), exercises: [ex('bench', [set(100, 5)])] } as unknown as WorkoutSession;
    await render(
      <FinishSheet visible session={live([ex('bench', [set(110, 5)])])} recentSessions={[prior]} invalid={[]} onFinish={jest.fn()} onClose={jest.fn()} />,
    );
    await waitFor(() => expect(mockAnnounce).toHaveBeenCalledWith('New best: Bench 110\u00a0lb × 5'));
    expect(mockAnnounce).toHaveBeenCalledTimes(1);
  });
});

// F16, restated by S25 round 2 (Train-1): "80 lb · HOLD" beside "Template
// 75 → 80 (the weight you lifted)" was one answer told three ways. Now: the
// weight against today's, and a switch that names what it does.
describe('a HOLD that moves the template says why (F16)', () => {
  it('reads "same as today" and offers "Update Pull A to 80 lb"', async () => {
    const cluster = (w: number, act: number) => [
      { kind: 'activation' as const, group: 1, weight: w, reps: act, rir: 0, done: true },
      { kind: 'mini' as const, group: 1, weight: w, reps: 3, rir: 0, done: true },
      { kind: 'mini' as const, group: 1, weight: w, reps: 2, rir: 0, done: true },
    ];
    const template: WorkoutTemplate = {
      id: 't1', name: 'Pull A', createdAt: day(1), updatedAt: day(1),
      exercises: [{
        exerciseId: 'row', name: 'Row', targetLoad: 75,
        plannedSets: [{ kind: 'activation', group: 1 }, { kind: 'mini', group: 1 }, { kind: 'mini', group: 1 }],
      }],
    } as WorkoutTemplate;
    const session = {
      id: 'live', status: 'active', date: day(7), templateId: 't1', templateName: 'Pull A',
      exercises: [{ exerciseId: 'row', name: 'Row', logStyle: 'weight-reps', cues: [], targetLoad: 75, sets: cluster(80, 10) }],
    } as unknown as WorkoutSession;
    const train = {
      active: session, editingExisting: false, templates: [template], recentSessions: [] as WorkoutSession[],
      catalog: [{ id: 'row', name: 'Row', category: 'compound', muscles: ['back'], defaultCues: [], createdAt: day(1) }] as never,
      trainingPhase: 'cut' as const, finishWorkout: jest.fn().mockResolvedValue(true), saveTemplate: jest.fn(),
    };
    const ui = await render(<TrainFinishSheet train={train} visible onClose={() => {}} />);
    await waitFor(() => expect(ui.getByTestId('finish-change-row')).toBeTruthy());
    // One block (S25 r5 TR-1): no "Next time: 80 lb" over the same choice.
    expect(ui.queryByTestId('finish-call-row-headline')).toBeNull();
    expect(ui.getByTestId('finish-change-row').props.children).toBe('Row next time');
    expect(ui.getByTestId('finish-toggle-row')).toHaveTextContent(/80\slb · suggested$/);
    expect(ui.queryByText(/HOLD|the weight you lifted/)).toBeNull();
  });
});

describe('Finish at accessibility text sizes (QA v2 item 1)', () => {
  const at = async (fontScale: number) => {
    const rn = jest.requireActual('react-native');
    const spy = jest.spyOn(rn, 'useWindowDimensions').mockReturnValue({ width: 390, height: 844, scale: 3, fontScale });
    try {
      return await render(
        <FinishSheet visible session={live([ex('bench', [set(100, 5)])])} recentSessions={[]} invalid={[]} onFinish={jest.fn()} onClose={jest.fn()} onDiscard={jest.fn()} />,
      );
    } finally {
      spy.mockRestore();
    }
  };

  it('normal size: the footer is pinned under the scroll', async () => {
    const ui = await at(1);
    expect(within(ui.getByTestId('finish-scroll')).queryByTestId('finish-footer')).toBeNull();
    expect(ui.getByTestId('finish-footer')).toBeTruthy();
  });

  it('fontScale ≥ 1.6: the footer ends the scroll, and the title wraps with no line cap', async () => {
    const ui = await at(2);
    expect(within(ui.getByTestId('finish-scroll')).getByTestId('finish-confirm')).toBeTruthy();
    expect(within(ui.getByTestId('finish-scroll')).getByTestId('finish-discard')).toBeTruthy();
    const title = ui.getByRole('header', { name: 'Finish workout' });
    expect(title.props.numberOfLines).toBeUndefined();
  });
});

describe('the summary stacks at accessibility text sizes (F17)', () => {
  it('lays the tiles out as rows at fontScale ≥ 1.5', async () => {
    const rn = jest.requireActual('react-native');
    const spy = jest.spyOn(rn, 'useWindowDimensions').mockReturnValue({ width: 390, height: 844, scale: 3, fontScale: 2 });
    try {
      const ui = await render(
        <FinishSheet visible session={live([ex('bench', [set(100, 5)])])} recentSessions={[]} invalid={[]} onFinish={jest.fn()} onClose={jest.fn()} />,
      );
      const grid = ui.getByTestId('finish-summary');
      const flat = Object.assign({}, ...[grid.props.style].flat(Infinity).filter(Boolean));
      expect(flat.flexDirection).toBe('column');
    } finally {
      spy.mockRestore();
    }
  });
});

describe('the share card (F10, F11, J13)', () => {
  it('counts only what the save keeps and names the file for the workout', () => {
    const session = live(
      [ex('bench', [set(100, 5), { kind: 'working' }]), ex('row', [{ kind: 'working' }]), ex('curl', [])],
      { templateName: 'Push Día 1', date: day(7) },
    );
    const stats = workoutShareStats(session, [], t, 'en', 'us');
    expect(stats.exercises).toBe(1);
    expect(stats.sets).toBe(1);
    expect(stats.fileName).toBe('Ignia-push-dia-1-2026-10-07');
  });

  it('leads with volume on its own line, says "Records", and never follows Dynamic Type', async () => {
    const ui = await render(
      <WorkoutShareCard stats={{ title: 'Push A', date: 'Tue, Oct 7', volume: '12,648 lb', sets: 14, exercises: 5, prs: 2, fileName: 'x' }} />,
    );
    expect(ui.getByTestId('share-card-volume')).toHaveTextContent(/12,648 lb/);
    expect(ui.getByText('Records')).toBeTruthy();
    for (const label of ['Push A', 'Tue, Oct 7', '12,648 lb', 'Volume', '14', 'Sets', 'Records', 'Logged with Ignia']) {
      expect(ui.getByText(label).props.allowFontScaling).toBe(false);
    }
  });
});

/** Round 2 (FIX-PLAN-3, agent F): F4 copy, F8 at Finish, F12 detent. */
describe('round 2 — one coherent statement (F4) and the Android partial detent (F12)', () => {
  const { esPR } = jest.requireActual('@/i18n/es-PR') as { esPR: Record<string, string> };
  const { ptBR } = jest.requireActual('@/i18n/pt-BR') as { ptBR: Record<string, string> };

  it('F4: what is left out never says "won\'t be saved" beside "your sets are saved"', () => {
    const dropped = ['train.notDone', 'train.notDoneLifts.one', 'train.notDoneLifts.other', 'train.notDoneSetsOf.one', 'train.notDoneSetsOf.other', 'train.unloggedCardio'] as const;
    for (const k of dropped) expect(en[k]).not.toMatch(/saved/i);
    expect(en['train.invalidHint']).not.toMatch(/saved/i);
    for (const dict of [esPR, ptBR]) {
      for (const k of dropped) expect(dict[k]).not.toMatch(/guard|salv/i);
      expect(dict['train.invalidHint']).not.toMatch(/guard|salv/i);
    }
  });

  it('F8: the RIR notes at Finish say it in plain words, with the term in brackets, never "activation"', () => {
    for (const k of ['train.rec.invalid.rirMissing', 'train.invalidRirMissing', 'train.invalidRirEasy'] as const) {
      expect(en[k]).not.toMatch(/activation/i);
      expect(en[k]).toMatch(/reps in reserve \(RIR\)/);
    }
  });

  it('F12: under the sheet route\'s hidden band (Android, lower detent) the sheet pads its bottom so Complete is on screen', async () => {
    const { SheetHiddenBelowContext } = jest.requireActual('@/lib/sheet-detent') as typeof import('@/lib/sheet-detent');
    const sheet = (hidden: number) => (
      <SheetHiddenBelowContext.Provider value={hidden}>
        <FinishSheet visible session={live([ex('bench', [set(100, 5)])])} recentSessions={[]} invalid={[]} onFinish={jest.fn()} onClose={jest.fn()} />
      </SheetHiddenBelowContext.Provider>
    );
    const ui = await render(sheet(320));
    const flat = (st: unknown) => Object.assign({}, ...[st].flat(Infinity).filter(Boolean));
    expect(flat(ui.getByTestId('finish-below-fold').props.style).height).toBe(320);
    // At the top detent (or on iOS) there is no band and no spacer.
    await ui.rerender(sheet(0));
    expect(ui.queryByTestId('finish-below-fold')).toBeNull();
    expect(ui.getByTestId('finish-confirm')).toBeTruthy();
  });
});
