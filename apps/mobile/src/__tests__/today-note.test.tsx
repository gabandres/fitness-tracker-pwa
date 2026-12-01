jest.mock('@/lib/auth', () => ({
  useAuth: () => ({ user: { uid: 'u1' }, profile: null }),
}));

import AsyncStorage from '@react-native-async-storage/async-storage';
import { waitFor } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import type { MilestoneKey, RecalibrationDigest } from '@macrolog/core';
import { fireEvent, renderWithProviders as render } from '@/test-utils';
import { recalibrationLine, TodayNote } from '@/components/TodayNote';
import { en } from '@/i18n/en';
import type { TFn } from '@/i18n';
import { palettes, TARGET } from '@/theme';

/**
 * S25 TODAY-2: milestones and the maintenance recalibration were two cards
 * above the diary (an accent-ruled "RECORDED TODAY" block with up to three
 * titles, then a titled card with figures, a why-sentence and a red "Got it").
 * They are one compact, dismissible line now. What the two cards pinned still
 * holds: the first run's backfill stays one line, the dismiss is local and
 * separate from the open, and a first disclosure never claims a recalibration.
 */

const FIVE: MilestoneKey[] = ['first-weigh-in', 'first-workout', 'streak-7', 'streak-14', 'streak-30'];

const digest = (over: Partial<RecalibrationDigest> = {}): RecalibrationDigest => ({
  available: true,
  trueTdee: 2380,
  calorieTarget: 1880,
  weightTrendLbPerWeek: -0.7,
  loggingCompletenessPct: 80,
  deltaSinceAck: -70,
  deltaVsFormula: -300,
  trend: 'metabolism-slowed',
  shouldSurface: true,
  ...over,
});
const quiet = { digest: digest({ shouldSurface: false }), acknowledge: jest.fn(), previous: null };
const noop = () => {};
const flat = (s: unknown) => (StyleSheet.flatten(s as never) ?? {}) as Record<string, unknown>;

const t: TFn = (key, params) =>
  String(en[key as keyof typeof en]).replace(/\{(\w+)\}/g, (_, k) => String(params?.[k] ?? `{${k}}`));
const kcal = (n: number) => n.toLocaleString('en-US');

describe('recalibrationLine', () => {
  // S25 r3 TODAY-1: a change line, measured to measured — never a repeat of
  // the hero's number, never the "profile estimate" it replaced (r2 TB-4).
  it('a drift: the change, measured to measured', () => {
    const line = recalibrationLine(digest(), t, kcal)!;
    expect(line).toBe('Maintenance 2,450 → 2,380 kcal');
    expect(line).not.toMatch(/estimate|recalibrat/i);
  });

  it('a first showing says nothing: the hero already shows the number, marked Measured', () => {
    expect(recalibrationLine(digest({ deltaSinceAck: null }), t, kcal)).toBeNull();
  });

  it('says nothing when the digest has nothing fresh', () => {
    expect(recalibrationLine(digest({ shouldSurface: false }), t, kcal)).toBeNull();
  });
});

describe('TodayNote', () => {
  // The dismissal is a real AsyncStorage write that persists across tests.
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it('renders nothing when there is nothing to say', async () => {
    const view = await render(
      <TodayNote milestones={[]} dayKey="2026-11-30" onOpenMilestones={noop} recalibration={quiet} onOpenMaintenance={noop} />,
    );
    expect(view.queryByTestId('today-note')).toBeNull();
  });

  it('the first-run backfill is ONE line: the first title and a count', async () => {
    const view = await render(
      <TodayNote milestones={FIVE} dayKey="2026-11-30" onOpenMilestones={noop} recalibration={quiet} onOpenMaintenance={noop} />,
    );
    expect(view.getByTestId('today-note-open')).toHaveTextContent('Recorded today: First weigh-in and 4 more');
    expect(view.queryByText('First workout finished')).toBeNull();
  });

  it('milestones and a recalibration share the one line', async () => {
    const recal = { digest: digest(), acknowledge: jest.fn(), previous: { tdee: 2450, target: 1950 } };
    const view = await render(
      <TodayNote milestones={['streak-7']} dayKey="2026-11-30" onOpenMilestones={noop} recalibration={recal} onOpenMaintenance={noop} />,
    );
    expect(view.getAllByTestId('today-note')).toHaveLength(1);
    expect(view.getByTestId('today-note-open')).toHaveTextContent(
      'Recorded today: A week of logging · Maintenance 2,450 → 2,380 kcal',
    );
  });

  it('the recalibration half waits for its Nudge slot', async () => {
    const recal = { digest: digest(), acknowledge: jest.fn(), previous: { tdee: 2450, target: 1950 } };
    const view = await render(
      <TodayNote milestones={[]} dayKey="2026-11-30" onOpenMilestones={noop} recalibration={recal} recalSuppressed onOpenMaintenance={noop} />,
    );
    expect(view.queryByTestId('today-note')).toBeNull();
  });

  it('opens the archive when there is a milestone', async () => {
    const openM = jest.fn();
    const view = await render(
      <TodayNote milestones={FIVE} dayKey="2026-11-30" onOpenMilestones={openM} recalibration={quiet} onOpenMaintenance={noop} />,
    );
    fireEvent.press(view.getByTestId('today-note-open'));
    expect(openM).toHaveBeenCalledTimes(1);
  });

  it('takes a first measured maintenance as seen, and says nothing (S25 r3 TODAY-1)', async () => {
    const recal = { digest: digest({ deltaSinceAck: null }), acknowledge: jest.fn(), previous: null };
    const view = await render(
      <TodayNote milestones={[]} dayKey="2026-11-30" onOpenMilestones={noop} recalibration={recal} onOpenMaintenance={noop} />,
    );
    expect(view.queryByTestId('today-note')).toBeNull();
    expect(recal.acknowledge).toHaveBeenCalledTimes(1);
  });

  it('opens the maintenance detail for a recalibration alone', async () => {
    const openT = jest.fn();
    const recal = { digest: digest(), acknowledge: jest.fn(), previous: null };
    const view = await render(
      <TodayNote milestones={[]} dayKey="2026-11-30" onOpenMilestones={noop} recalibration={recal} onOpenMaintenance={openT} />,
    );
    fireEvent.press(view.getByTestId('today-note-open'));
    expect(openT).toHaveBeenCalledTimes(1);
  });

  it('× clears both halves — the milestones for today, the recalibration by its acknowledgement', async () => {
    const recal = { digest: digest(), acknowledge: jest.fn(), previous: { tdee: 2450, target: 1950 } };
    const onOpen = jest.fn();
    const view = await render(
      <TodayNote milestones={FIVE} dayKey="2026-11-30" onOpenMilestones={onOpen} recalibration={recal} onOpenMaintenance={onOpen} />,
    );
    fireEvent.press(view.getByTestId('today-note-dismiss'));
    expect(recal.acknowledge).toHaveBeenCalledTimes(1);
    // Separate targets: the dismiss never opens anything.
    expect(onOpen).not.toHaveBeenCalled();
    await waitFor(() => expect(view.getByTestId('today-note-open')).not.toHaveTextContent(/Recorded today/));
  });

  it('the dismiss is a labelled, full-size button and nothing is red (TODAY-5)', async () => {
    const view = await render(
      <TodayNote milestones={FIVE} dayKey="2026-11-30" onOpenMilestones={noop} recalibration={quiet} onOpenMaintenance={noop} />,
    );
    const dismiss = view.getByTestId('today-note-dismiss');
    expect(dismiss.props.accessibilityLabel).toBe('Dismiss');
    expect(flat(dismiss.props.style).minWidth).toBeGreaterThanOrEqual(TARGET);
    expect(flat(dismiss.props.style).minHeight).toBeGreaterThanOrEqual(TARGET);
    // Red is for errors and destructive actions; this is neither.
    const tree = JSON.stringify(view.toJSON()).toLowerCase();
    expect(tree).not.toContain(palettes.light.colors.accent.toLowerCase());
    expect(tree).not.toContain(palettes.light.colors.danger.toLowerCase());
  });
});
