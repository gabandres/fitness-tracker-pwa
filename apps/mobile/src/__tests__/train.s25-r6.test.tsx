/**
 * S25 round 6, Train (batch C): the RIR a lifter logged reads back in
 * history (TR-4), the starter preview says what kit it needs (TR-10), the
 * glossary's LAST example carries its unit (TR-12), Next up says a workout
 * done under 48 h ago is a rest-or-choose moment (TR-15), and the rest-bar
 * offer draws its buttons smaller while keeping 44 pt targets (TR-9).
 */
import React from 'react';
import { renderWithProviders as render } from '@/test-utils';
import { NextUpCard } from '@/components/train/NextUpCard';
import { RestNotifyPrompt } from '@/components/train/RestNotifyPrompt';
import { equipmentNeeded, rirLoggedLastTime, setLine } from '@/components/train/train-summary';
import { TrainGlossary } from '@/components/TrainGlossary';
import type { I18nKey, TFn } from '@/i18n';
import { en } from '@/i18n/en';
import type { SessionExercise, WorkoutSession } from '@/lib/workout';

jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: null }) }));

const tEn: TFn = (key: I18nKey, params) =>
  ((en as Record<string, string>)[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => String(params?.[k] ?? ''));

const bench = (rirs: (number | undefined)[]): SessionExercise =>
  ({
    exerciseId: 'bench', name: 'Bench Press', logStyle: 'weight-reps', cues: [],
    sets: rirs.map((rir) => ({ kind: 'working', weight: 170, reps: 8, done: true, ...(rir != null ? { rir } : {}) })),
  }) as unknown as SessionExercise;

describe('TR-4 — history shows the RIR it asked for', () => {
  it('"170×8 @2" on a set that logged one, nothing on one that did not', () => {
    expect(setLine(bench([2, 1, undefined]), 'weight-reps', 'us')).toBe('170×8 @2   170×8 @1   170×8   lb');
    expect(setLine(bench([undefined]), 'weight-reps', 'us')).toBe('170×8   lb');
  });
});

describe('TR-1 — "RIR last time" is read from the row the card shows', () => {
  const session = (over: Partial<WorkoutSession>, rir?: number) =>
    ({ id: 'x', status: 'completed', date: new Date(2026, 10, 30), exercises: [bench([rir])], ...over }) as unknown as WorkoutSession;
  it('a comparable session with RIR: yes; a not-comparable one: no', () => {
    expect(rirLoggedLastTime([session({}, 2)], { exerciseId: 'bench' })).toBe(true);
    expect(rirLoggedLastTime([session({ notComparable: true }, 2)], { exerciseId: 'bench' })).toBe(false);
    expect(rirLoggedLastTime([session({})], { exerciseId: 'bench' })).toBe(false);
  });
});

describe('TR-10 — the starter preview says what it needs', () => {
  it('lists the kit in a fixed order, bodyweight left out', () => {
    expect(equipmentNeeded(['Rope Pushdown', 'Barbell Bench Press', 'Incline Dumbbell Press', 'Push-up'], tEn)).toBe('barbell, dumbbells, cable or machine');
    expect(equipmentNeeded(['Push-up'], tEn)).toBe('');
  });
});

describe('TR-12 — the glossary\'s LAST', () => {
  it('is title case and its example carries the unit', async () => {
    const ui = await render(<TrainGlossary visible onClose={() => {}} />);
    expect(ui.getByLabelText(/^Last\. .*“Last: 135\slb × 8”/)).toBeTruthy();
  });
});

describe('TR-15 — Next up, done under 48 h ago', () => {
  const next = (daysAgo: number | null) => ({
    template: { id: 't', name: 'Upper A', exercises: [] } as never,
    lastPerformed: daysAgo == null ? null : new Date(Date.now() - daysAgo * 86_400_000),
    daysAgo,
  });
  it('yesterday: one line into the button — rest, pick another, or train again; three days ago: says nothing more', async () => {
    const ui = await render(<NextUpCard next={next(1)} onStart={() => {}} onEdit={() => {}} />);
    // S25 r11 TRN-4: one message, ending on the button it introduces.
    expect(ui.getByTestId('next-up-rest-hint')).toHaveTextContent('Done yesterday. Rest today, pick another below, or train again.');
    expect(ui.queryByText('last done yesterday')).toBeNull();
    expect(ui.getByText('Next up')).toBeTruthy();
    const older = await render(<NextUpCard next={next(3)} onStart={() => {}} onEdit={() => {}} />);
    expect(older.queryByTestId('next-up-rest-hint')).toBeNull();
  });
  it('with no other template below: rest or train again, and no "Next up" (S25 r7 TRN-7, r11 TRN-4)', async () => {
    const ui = await render(<NextUpCard next={next(1)} othersBelow={false} onStart={() => {}} onEdit={() => {}} />);
    expect(ui.getByTestId('next-up-rest-hint')).toHaveTextContent('Done yesterday. Rest today, or train again.');
    expect(ui.queryByText('Next up')).toBeNull();
    // The button says which workout it starts (S25 r8 TRN-2).
    expect(ui.getByTestId('next-up-start')).toHaveTextContent('Start Upper A');
    expect(ui.queryByText(/another workout/)).toBeNull();
  });
  // S25 r17 V16-1: under the trip's "Lifting can wait", "or train again" was a
  // second answer. A demoted Start says rest, nothing else; Start stays below.
  // S25 r21 V20-2: "Done yesterday. Rest today." under the trip's "Log a
  // walk" mixed three answers; a demoted day says when the session is for.
  it('a demoted Start (altitude-rest day) says when the session is for, not "Rest today"', async () => {
    const ui = await render(<NextUpCard next={next(1)} demoted demotedWhy="altitude" onStart={() => {}} onEdit={() => {}} />);
    expect(ui.getByTestId('next-up-rest-hint')).toHaveTextContent(/^For after the altitude days\.$/);
    expect(ui.queryByText(/Rest today/)).toBeNull();
    expect(ui.queryByText(/train again/)).toBeNull();
    // S25 r20 V19-1 / V16-1b: no Start on a demoted day; the card names the
    // next gym day (the template list still starts it).
    expect(ui.queryByTestId('next-up-start')).toBeNull();
    expect(ui.getByTestId('next-up-gym-day')).toHaveTextContent('Next gym day');
    // TalkBack heard "Edit Upper A, …": the label leads with the card's name,
    // and the hint says a tap edits (S25 r17 TB-7).
    const card = ui.getByTestId('next-up-edit');
    expect(card.props.accessibilityLabel).toBe('Upper A, For after the altitude days.');
    expect(card.props.accessibilityHint).toBe('Opens the template editor.');
  });
  it('on a home-plan training day, done yesterday says no "Rest today" (S25 r15 R1)', async () => {
    const ui = await render(<NextUpCard next={next(1)} planDay onStart={() => {}} onEdit={() => {}} />);
    expect(ui.queryByTestId('next-up-rest-hint')).toBeNull();
    expect(ui.queryByText(/Rest today/)).toBeNull();
    expect(ui.getByText('last done yesterday')).toBeTruthy();
  });
});

describe('TR-9 — the rest-bar offer is shorter, its targets are not', () => {
  it('draws 34 pt buttons and slops them to 44 pt', async () => {
    const ui = await render(<RestNotifyPrompt onAllow={() => {}} onNotNow={() => {}} />);
    for (const id of ['rest-notify-allow', 'rest-notify-not-now']) {
      const b = ui.getByTestId(id);
      const style = Object.assign({}, ...[b.props.style].flat(3).filter(Boolean));
      const slop = b.props.hitSlop as { top: number; bottom: number };
      expect(style.minHeight + slop.top + slop.bottom).toBeGreaterThanOrEqual(44);
    }
  });
});
