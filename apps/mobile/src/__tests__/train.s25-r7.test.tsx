import React from 'react';
import { fireEvent, renderWithProviders as render, within } from '@/test-utils';
import { StarterTemplatesSheet, keepRangesWhole } from '@/components/train/StarterTemplatesSheet';
import { TrainGlossary } from '@/components/TrainGlossary';
import { SessionDetailSheet } from '@/components/train/SessionDetailSheet';
import { setLine, setsKeyText } from '@/components/train/train-summary';
import type { I18nKey, TFn } from '@/i18n';
import { en } from '@/i18n/en';
import type { SessionExercise, WorkoutSession } from '@/lib/workout';

const tEn: TFn = (key: I18nKey, params) =>
  ((en as Record<string, string>)[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => String(params?.[k] ?? ''));

jest.mock('@/components/BottomSheet', () => {
  const actual = jest.requireActual('@/components/BottomSheet');
  return { ...actual, NATIVE_SHEETS: false, BottomSheet: (p: object) => actual.BottomSheet({ ...p, native: false }) };
});

/**
 * S25 round 7, Train (R7-FINDINGS "Train"). TRN-1 is in
 * `train.home-fix-h` and core `superset-context.test.ts`; TRN-2 in `toast`;
 * TRN-3/4 in `train.r5` / `train.s25-r4`; TRN-6 in
 * `train.template-editor-ux`; TRN-7 in `train.s25-r6`; SHELL-4 in
 * `train.home-fix-h`.
 */

jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: null }) }));

describe('TRN-12: the cluster split under an "Advanced" heading, and ranges that never break', () => {
  it('draws the everyday splits, then "Advanced", then the cluster split with a plain sentence', async () => {
    const ui = await render(
      <StarterTemplatesSheet visible train={{ templates: [], cloneStarterTemplate: jest.fn() } as never} onClose={() => {}} />,
    );
    const ids = ui.getAllByTestId(/^starter-row-|^starter-group-advanced$/).map((n) => n.props.testID as string);
    const heading = ids.indexOf('starter-group-advanced');
    expect(heading).toBeGreaterThan(0);
    expect(ids.slice(heading + 1)).toEqual(['starter-row-chest-tri-sh-cluster']);
    expect(ui.getByTestId('starter-advanced-chest-tri-sh-cluster')).toHaveTextContent('Hard sets, each followed by a few short mini-sets.');
    expect(ui.getByTestId('starter-desc-push-day').props.children).toContain('8⁠–⁠15');
  });
  it('joins a number range at its dash', () => {
    expect(keepRangesWhole('Mostly 3 sets of 8–12 reps.')).toBe('Mostly 3 sets of 8⁠–⁠12 reps.');
    expect(keepRangesWhole('Chest – shoulders')).toBe('Chest – shoulders');
  });
});

describe('TRN-8— a starter\'s minutes at the lifter\'s own pace', () => {
  const minutesOf = async (pace: number | null) => {
    const ui = await render(
      <StarterTemplatesSheet visible pace={pace} train={{ templates: [], cloneStarterTemplate: jest.fn() } as never} onClose={() => {}} />,
    );
    await fireEvent.press(ui.getByTestId('starter-info-push-day'));
    const text = within(ui.getByTestId('starter-preview-totals')).getByText(/min/).props.children as string;
    // "≈ 32 min" or, past an hour, "≈ 1 h 4 min" (S25 r20 TRN-33).
    const m = /(?:(\d+)\sh\s)?(\d+)\smin/.exec(text);
    return Number(m?.[1] ?? 0) * 60 + Number(m?.[2]);
  };
  it('doubles the formula for a lifter whose templates take twice it', async () => {
    const base = await minutesOf(null);
    expect(base).toBeGreaterThan(0);
    expect(await minutesOf(2)).toBe(base * 2);
  });
});

describe('TRN-9— one key line over the set rows, and no "lb" hanging after each', () => {
  const ex = (rirs: (number | undefined)[], extra: Partial<SessionExercise> = {}): SessionExercise => ({
    exerciseId: 'bench', name: 'Bench Press', cues: [], logStyle: 'weight-reps',
    sets: rirs.map((rir) => ({ kind: 'working', weight: 170, reps: 8, done: true, ...(rir != null ? { rir } : {}) })),
    ...extra,
  });

  it('keys the rows "lb × reps @RIR" when a set logged RIR, "lb × reps" when none did', () => {
    expect(setsKeyText([ex([2, 1])], 'us', tEn)).toBe('lb × reps @ reps in reserve (RIR)');
    expect(setsKeyText([ex([undefined])], 'us', tEn)).toBe('lb × reps');
    expect(setsKeyText([ex([2])], 'metric', tEn)).toBe('kg × reps @ reps in reserve (RIR)');
    expect(setsKeyText([{ ...ex([2]), logStyle: 'bodyweight' }], 'us', tEn)).toBeNull();
  });

  it('a keyed row drops its trailing unit; a row trained in the other unit keeps its own', () => {
    expect(setLine(ex([2, 1]), 'weight-reps', 'us', { keyed: true })).toBe('170×8 @2   170×8 @1');
    expect(setLine(ex([2]), 'weight-reps', 'us')).toBe('170×8 @2   lb');
    expect(setLine(ex([undefined], { loadUnit: 'kg' }), 'weight-reps', 'us', { keyed: true })).toMatch(/ {3}kg · /);
  });

  it('the past-session sheet draws the key once, over the lifts', async () => {
    const session = { id: 's1', status: 'completed', date: new Date('2026-11-30T12:00:00Z'), templateName: 'Upper A', exercises: [ex([2, 1, 0])] } as unknown as WorkoutSession;
    const ui = await render(
      <SessionDetailSheet visible session={session} history={[session]} onClose={() => {}} onEdit={() => {}} onShare={() => {}} onDelete={() => {}} />,
    );
    expect(ui.getByTestId('session-detail-key')).toHaveTextContent('lb × reps @ reps in reserve (RIR)');
    expect(ui.getByText('170×8 @2   170×8 @1   170×8 @0')).toBeTruthy();
  });
});

describe('the past-session tile counts its sets as Finish does (UX r3 ignia-r-past-session-W-STYLE-1)', () => {
  const one = (n: number) =>
    ({
      id: 's1', status: 'completed', date: new Date('2026-11-30T12:00:00Z'), templateName: 'Upper A',
      exercises: [{ exerciseId: 'bench', name: 'Bench Press', cues: [], logStyle: 'weight-reps',
        sets: Array.from({ length: n }, () => ({ kind: 'working', weight: 170, reps: 8, done: true })) }],
    }) as unknown as WorkoutSession;
  it.each([[1, 'Set', '1 set'], [3, 'Sets', '3 sets']] as const)('%i set(s): "%s", spoken "%s"', async (n, label, spoken) => {
    const s = one(n);
    const ui = await render(
      <SessionDetailSheet visible session={s} history={[s]} onClose={() => {}} onEdit={() => {}} onShare={() => {}} onDelete={() => {}} />,
    );
    const tile = ui.getByTestId('detail-sets');
    expect(tile.props.accessibilityLabel).toBe(spoken);
    expect(within(tile).getByText(label)).toBeTruthy();
  });
});

describe('TRN-5 —the glossary points at the RIR box the rows show', () => {
  it('says to tap the RIR box, with the set number as the other way in', async () => {
    const ui = await render(<TrainGlossary visible onClose={() => {}} />);
    expect(ui.getByLabelText(/RIR box \(or its number\)/)).toBeTruthy();
  });
});
