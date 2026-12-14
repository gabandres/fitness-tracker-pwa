// `@/i18n` pulls in `@/lib/auth`, which imports firebase/auth — untranspiled
// ESM that jest cannot parse. Every screen test here stubs it for that reason.
// The steps card reads `dailyActivity` itself (2026-11-06); not this screen's subject.
jest.mock('@/hooks/useActivityRange', () => ({ useActivityRange: () => null }));
jest.mock('@/lib/auth', () => ({
  useAuth: () => ({ user: { uid: 'u1' }, profile: null }),
}));

const mockPush = jest.fn();
const mockNavigate = jest.fn();
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useRouter: () => ({ push: mockPush, navigate: mockNavigate, back: jest.fn(), replace: jest.fn() }),
  useLocalSearchParams: () => ({}),
  // Needs a navigator's route; there is none in a screen test.
  useScrollToTop: jest.fn(),
}));

jest.mock('@/lib/activity-suggestion', () => ({
  useActivitySuggestion: () => ({ suggestion: null, guidance: { kind: 'none' }, decline: jest.fn(), evidence: null }),
}));
jest.mock('@/hooks/useCountViewPerFocus', () => ({ useCountViewPerFocus: jest.fn() }));
jest.mock('@/components/HeaderAvatar', () => ({ HeaderAvatar: () => null }));
jest.mock('@/components/OfflineBanner', () => ({ OfflineBanner: () => null }));
// Both reach `lib/ledger` (firebase/firestore, untranspiled ESM). Neither is
// what this file is about.
jest.mock('@/components/WeeklyReportCard', () => ({ WeeklyReportCard: () => null }));
jest.mock('@/lib/reminders', () => ({ getTapeReminder: jest.fn(async () => null), setTapeReminder: jest.fn() }));

const mockTrends = jest.fn();
jest.mock('@/hooks/useTrends', () => ({ useTrends: (days: number, opts?: unknown) => mockTrends(days, opts) }));
const mockAnnounce = jest.fn();
jest.mock('@/lib/a11y', () => ({ ...jest.requireActual('@/lib/a11y'), announce: (m: string) => mockAnnounce(m) }));

import React from 'react';
import { StyleSheet } from 'react-native';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  computeWeeklyBudget,
  computeWeeklyInsights,
  type DaySummary,
  type TdeeSeriesPoint,
} from '@macrolog/core';
import { act, fireEvent, renderWithProviders as render, within } from '@/test-utils';
import Trends from '@/app/(app)/trends';
import { openingTags } from './jsx-scan';
import { sleepWindow, SLEEP_WINDOW_DAYS } from '@macrolog/core';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { radius } from '@/theme';

/** Same rule as `a11y-roles.test.ts` (not imported: importing a test file
 *  re-registers its suites here). */
const TOUCHABLES = ['TouchableOpacity', 'Pressable', 'PressScale', 'AnimatedPressable', 'Touchable'];
const HIDDEN = ['accessible={false}', 'accessibilityElementsHidden', 'importantForAccessibility'];
function findRoleless(source: string): number[] {
  return openingTags(source, TOUCHABLES)
    .filter((tag) => !tag.attrs.includes('accessibilityRole') && !HIDDEN.some((h) => tag.attrs.includes(h)))
    .map((tag) => tag.line);
}

const MEASURED = {
  trueTdee: 2017,
  newDailyTarget: 1850,
  weightChangeTrend: -0.1,
  source: 'measured' as const,
  loggingCompletenessPct: 82,
  windowDays: 23,
  intakeDays: 21,
  spanDays: 28,
  reliable: true,
  outliersDropped: 2,
  measuredTdee: 2017,
  confidence: 1,
  avgDailyIntake: 1850,
  weightSlopeLbsPerDay: -0.0486,
  dailyDeficitAchieved: 170,
  ci95Tdee: 180,
};

/**
 * The Trends screen against a stubbed `useTrends` — the wiring the review of
 * 2026-10-04 asked for, rendered: the deficit against maintenance (the owner's
 * device: maintenance 2,017, target 1,850, intake 1,849), the hero's
 * uncertainty, the honest window labels and the budget's new arithmetic.
 */

function day(dateKey: string, totalCalories: number): DaySummary {
  return { dateKey, totalCalories, totalProtein: 120, totalCarbs: 0, totalFat: 0, mealCount: totalCalories > 0 ? 1 : 0, exercised: false, weightLb: null };
}

const KEYS = Array.from({ length: 90 }, (_, i) => {
  const d = new Date(2026, 6, 7 + i);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
});

function state(over: Record<string, unknown> = {}) {
  const week = ['2026-09-29', '2026-09-30', '2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04', '2026-10-05'];
  const tdee = MEASURED;
  const series: TdeeSeriesPoint[] = KEYS.slice(-30).map((k, i) => ({ dateKey: k as never, kcal: 1990 + i, source: 'measured', ci95: 180, holding: false }));
  return {
    loading: false,
    error: null,
    insights: computeWeeklyInsights([day('a', 1849), day('b', 1849), day('c', 1849)], 1850, [], 120, 2017),
    loggedThisWeek: 3,
    proteinTarget: 120,
    tdee,
    targetCalories: 1850,
    // Thursday: Monday unlogged, Tue 1,900, Wed 2,000, Thu 600 so far.
    budget: computeWeeklyBudget(week.map((k, i) => day(k, [0, 1900, 2000, 600][i] ?? 0)), 4, 1850),
    basalKcal: 0,
    activityLevel: null,
    sleep: { kind: 'pending' },
    fasting: { kind: 'pending' },
    water: { kind: 'pending' },
    composition: { enabled: false, composition: null, recomp: null, lastTapeAt: null, female: false },
    chartKeys: KEYS,
    weightSeries: KEYS.map((k, i) => ({ dateKey: k, scale: i % 3 ? null : 180 - i * 0.02, trend: 180 - i * 0.02 })),
    intakeSeries: KEYS.map((_, i) => (i % 4 ? 1850 : null)),
    proteinSeries: KEYS.map((_, i) => (i % 4 ? 110 + (i % 20) : null)),
    historyClip: null,
    insightWindow: { from: '2026-09-27', to: '2026-10-03' },
    streak: 0,
    settledKey: 0,
    expenditure: series,
    historyDays: 90,
    milestones: {},
    progress: null,
    ...over,
  };
}

beforeEach(() => {
  mockPush.mockClear();
  mockNavigate.mockClear();
  mockTrends.mockReset();
  mockAnnounce.mockClear();
});

describe('the last-7-days tile', () => {
  it('keeps the averages and the gap to MEASURED maintenance behind "More about the last 7 days"; the vs-target verdict is the sentence\'s alone (S25 r2, r3 TR-2, r6 TR-3, TR-6)', async () => {
    mockTrends.mockReturnValue(state());
    const view = await render(<Trends />);
    expect(view.queryByTestId('insights-intake')).toBeNull();
    expect(view.queryByTestId('insights-maintenance')).toBeNull();
    const more = view.getByTestId('insights-more');
    expect(more).toHaveTextContent('More about the last 7 days');
    expect(more.props.accessibilityState).toEqual({ expanded: false });
    await fireEvent.press(more);
    expect(view.getByTestId('insights-intake')).not.toHaveTextContent(/maintenance|On target|deficit/i);
    expect(view.getByTestId('insights-maintenance')).toHaveTextContent(/168 kcal\/day under maintenance/);
    expect(view.getByTestId('insights-more').props.accessibilityState).toEqual({ expanded: true });
    // One number per concept: the 1 kcal gap is said once, in the sentence.
    expect(view.getByTestId('trends-answer-eating')).toHaveTextContent(/right at your target/);
  });

  it('lives inside the answer card, not in a second card at the foot (S25 r2 structural)', async () => {
    mockTrends.mockReturnValue(state());
    const view = await render(<Trends />);
    expect(within(view.getByTestId('trends-answer')).getByTestId('insights-card')).toBeTruthy();
    expect(view.queryByTestId('panel-tab-week')).toBeNull();
    // The weight card at the foot of the answer is gone; weight is one row
    // further down (UX r4), never inside the answer card.
    expect(within(view.getByTestId('trends-answer')).queryByTestId('weight-trend-row')).toBeNull();
  });

  it('is one screen-reader stop per tile, not four fragments (re-score 3, A1)', async () => {
    mockTrends.mockReturnValue(state());
    const view = await render(<Trends />);
    await fireEvent.press(view.getByTestId('insights-more'));
    const tile = view.getByTestId('insights-intake');
    expect(tile.props.accessible).toBe(true);
    expect(tile.props.accessibilityLabel).toBe('Avg intake, 1,849 kcal');
  });

  it('without a measured maintenance the tile is the average alone; the sentence says the target gap', async () => {
    mockTrends.mockReturnValue(
      state({ insights: computeWeeklyInsights([day('a', 1700), day('b', 1700), day('c', 1700)], 1850, [], 120, null) }),
    );
    const view = await render(<Trends />);
    await fireEvent.press(view.getByTestId('insights-more'));
    const tile = view.getByTestId('insights-intake');
    expect(tile).not.toHaveTextContent(/maintenance|under target/);
    expect(view.getByTestId('trends-answer-eating')).toHaveTextContent(/150 kcal a day under your target/);
  });

  it('protein first: protein leads, and the calories are placed in the range with no verdict', async () => {
    mockTrends.mockReturnValue(
      state({ proteinFirst: { source: 'setting', proteinTarget: 140, proteinFloor: null, kcalMin: 1500, kcalMax: 1850 } }),
    );
    const view = await render(<Trends />);
    await fireEvent.press(view.getByTestId('insights-more'));
    const intake = view.getByTestId('insights-intake');
    // The range placement is the answer sentence's; the tile adds no verdict.
    expect(view.getByTestId('trends-answer-eating')).toHaveTextContent(/range/);
    expect(intake).not.toHaveTextContent(/under|over|maintenance|On target/i);
    expect(view.getByTestId('insights-protein')).toHaveTextContent(/Target 140 g/);
    // Protein is the first tile of the pair.
    expect(view.getByTestId('insights-card')).toHaveTextContent(/Avg protein.*Avg intake/);
  });

  it('protein first: no calorie streak and no best or off day — those are verdicts against the target', async () => {
    const pf = { source: 'setting', proteinTarget: 140, proteinFloor: null, kcalMin: 1500, kcalMax: 1850 };
    // (Without the mode the streak line is there: the test further down.)
    mockTrends.mockReturnValue(state({ streak: 5, proteinFirst: pf }));
    const view = await render(<Trends />);
    await fireEvent.press(view.getByTestId('insights-more'));
    expect(view.queryByTestId('insights-streak')).toBeNull();
    expect(view.queryByTestId('insights-best-day')).toBeNull();
    expect(view.getByTestId('insights-card')).not.toHaveTextContent(/at or under your target|Off day/);
  });

  it('leads with the 4-week intake beside the 4-week pace (S25 r15 TR-3)', async () => {
    mockTrends.mockReturnValue(state({ leadInsights: computeWeeklyInsights([day('a', 1600), day('b', 1600), day('c', 1600)], 1850) }));
    const view = await render(<Trends />);
    expect(view.getByTestId('trends-answer-eating')).toHaveTextContent(/^Over the last 4 weeks you ate about 250\skcal a day under your target\.$/);
  });

  it('names the 7-day window inside its expander, not beside the lead\'s 4 weeks (S25 r3 TR-5, r15 TR-3)', async () => {
    mockTrends.mockReturnValue(state());
    const view = await render(<Trends />);
    expect(view.queryByTestId('trends-answer-window')).toBeNull();
    await fireEvent.press(view.getByTestId('insights-more'));
    expect(view.getByTestId('trends-answer-window')).toHaveTextContent('Last 7 days · Sep 27 – Oct 3');
    expect(view.getByText('Where you stand')).toBeTruthy();
  });

  it('the hero\'s Daily target sits under the range, above the method link (S25 r4 TB-6)', async () => {
    mockTrends.mockReturnValue(state());
    const view = await render(<Trends />);
    const ids: string[] = [];
    const walk = (n: unknown) => {
      if (n == null || typeof n !== 'object') return;
      if (Array.isArray(n)) return n.forEach(walk);
      const node = n as { props?: { testID?: unknown }; children?: unknown[] | null };
      if (typeof node.props?.testID === 'string') ids.push(node.props.testID);
      (node.children ?? []).forEach(walk);
    };
    walk(view.toJSON());
    const at = (id: string) => ids.indexOf(id);
    expect(at('tdee-target-chip')).toBeGreaterThan(-1);
    expect(at('tdee-target-chip')).toBeLessThan(at('tdee-method-toggle'));
  });

  it('a young account\'s three charts share the pace\'s 4 weeks (S25 r4 TB-3, r5 TR-6)', async () => {
    mockTrends.mockReturnValue(state({ historyDays: 21, pace: { lbPerWeek: -1.4 } }));
    const view = await render(<Trends />);
    await fireEvent.press(view.getByTestId('tdee-method-toggle'));
    expect(view.getByTestId('expenditure-window')).toHaveTextContent('Last 4 weeks');
    // ONE window: maintenance and protein said "Last 21 days" beside it.
    expect(view.getByTestId('protein-trend-chart-plot').props.accessibilityLabel).toMatch(/last 28 days/);
    expect(view.queryByText('Last 21 days')).toBeNull();
    // Named as the pace names it, "4 weeks" (S25 r21 TR-20).
    expect(view.queryByText('Last 28 days')).toBeNull();
    expect(view.getAllByText('Last 4 weeks').length).toBeGreaterThanOrEqual(2);
  });

  it('without a pace a young account keeps its own window', async () => {
    mockTrends.mockReturnValue(state({ historyDays: 21, pace: null }));
    const view = await render(<Trends />);
    expect(view.getByTestId('protein-trend-chart-plot').props.accessibilityLabel).toMatch(/last 21 days/);
  });

  it('holds the sentence and two averages; logged days, the run and best/off day sit one tap down (S25 r3 TR-2)', async () => {
    mockTrends.mockReturnValue(state({ streak: 4 }));
    const view = await render(<Trends />);
    expect(view.queryByText(/of 7 days logged/)).toBeNull();
    expect(view.queryByTestId('insights-streak')).toBeNull();
    expect(view.queryByTestId('insights-best-day')).toBeNull();
    await fireEvent.press(view.getByTestId('insights-more'));
    expect(view.getByText(/3 of 7 days logged/)).toBeTruthy();
    expect(view.getByTestId('insights-best-day')).toBeTruthy();
    expect(view.getByTestId('insights-off-day')).toBeTruthy();
  });

  it('celebrates an on-target run of three or more, and says nothing about a shorter one', async () => {
    mockTrends.mockReturnValue(state({ streak: 4 }));
    const view = await render(<Trends />);
    await fireEvent.press(view.getByTestId('insights-more'));
    // Named apart from Today's logging streak, with its own icon (S25 r2 TB-2).
    expect(view.getByTestId('insights-streak')).toHaveTextContent('On-target run: 4 days');
    mockTrends.mockReturnValue(state({ streak: 2 }));
    const again = await render(<Trends />);
    await fireEvent.press(again.getByTestId('insights-more'));
    expect(again.queryByTestId('insights-streak')).toBeNull();
  });
});

describe('the hero', () => {
  it('is one element for a screen reader, with the interval, and opens Body', async () => {
    mockTrends.mockReturnValue(state());
    const view = await render(<Trends />);
    const top = view.getByTestId('tdee-open-body');
    // The 95% band as the two numbers it spans (S25 TB-10).
    expect(top.props.accessibilityLabel).toBe('Maintenance, Measured, 2,017 calories, likely between 1,837 and 2,197');
    expect(view.getByTestId('tdee-ci')).toHaveTextContent('Likely 1,837–2,197 kcal');
    // Under a MEASURED badge the caption is not "estimate" (S25 TB-1).
    expect(view.getByTestId('tdee-caption')).toHaveTextContent('Your maintenance');
    // Behind the hero's one disclosure since S24-5.
    await fireEvent.press(view.getByTestId('tdee-method-toggle'));
    expect(view.getByTestId('tdee-outliers')).toHaveTextContent(/2 weigh-ins ignored/);
    await fireEvent.press(top);
    expect(mockNavigate).toHaveBeenCalledWith('/body');
  });

  it('says how far a formula estimate is from being measured', async () => {
    mockTrends.mockReturnValue(
      state({
        tdee: { trueTdee: 2500, newDailyTarget: 2000, weightChangeTrend: 0, source: 'formula' },
        insights: null,
        progress: { loggedDays: 9, neededDays: 14, daysToGo: 5, weighIns: 2, neededWeighIns: 2, weighInsToGo: 0, fraction: 9 / 14, notEnoughCompleteDays: false },
      }),
    );
    const view = await render(<Trends />);
    expect(view.getByTestId('tdee-progress')).toHaveTextContent(/Log food on 5 more days/);
  });

  it('prints no number when there are not enough complete days — it says so instead', async () => {
    mockTrends.mockReturnValue(
      state({
        tdee: {
          trueTdee: 2500,
          newDailyTarget: 2000,
          weightChangeTrend: 0,
          source: 'formula',
          notEnoughCompleteDays: { valid: 9, needed: 14 },
        },
        insights: null,
        progress: { loggedDays: 9, neededDays: 14, daysToGo: 5, weighIns: 2, neededWeighIns: 2, weighInsToGo: 0, fraction: 9 / 14, notEnoughCompleteDays: true },
      }),
    );
    const view = await render(<Trends />);
    expect(view.getByTestId('tdee-value')).toHaveTextContent('—');
    expect(view.getByTestId('tdee-incomplete')).toHaveTextContent(/Maintenance: not enough complete days \(9 of 14\)/);
    expect(view.getByTestId('tdee-open-body').props.accessibilityLabel).toBe(
      'Maintenance: not enough complete days (9 of 14)',
    );
    expect(view.queryByTestId('tdee-progress')).toBeNull();
  });
});

describe('the charts', () => {
  it('draws the expenditure history and the weight trend, and asks for the 30-day range by default', async () => {
    mockTrends.mockReturnValue(state());
    const view = await render(<Trends />);
    // UX r4: the history opens from the hero's disclosure; weight is a row.
    expect(view.queryByTestId('expenditure-chart')).toBeNull();
    expect(view.getByTestId('weight-trend-row')).toBeTruthy();
    await fireEvent.press(view.getByTestId('tdee-method-toggle'));
    expect(view.getByTestId('expenditure-chart')).toBeTruthy();
    // v1 forces `isPro`, so the chart cap is a year, not the free 90 days.
    expect(mockTrends).toHaveBeenCalledWith(30, expect.objectContaining({ maxDays: 365, refreshKey: 0 }));
    expect(view.getByTestId('expenditure-chart-plot').props.accessibilityLabel).toMatch(
      /Maintenance estimate over the last 30 days, from 1,990 to 2,019\skcal\. Dots are calories logged\. The dotted line is your daily target, 1,850\skcal\. Line chart, from [\d,]+ to [\d,]+\skcal\.$/,
    );
    // Only the chips shorter than the 90-day history are offered (S25 r2
    // TB-9): 3M, 6M and 1Y would each repeat "All".
    expect(view.getByTestId('trend-range-1m')).toBeTruthy();
    expect(view.queryByTestId('trend-range-3m')).toBeNull();
    expect(view.queryByTestId('trend-range-6m')).toBeNull();
    expect(view.queryByTestId('trend-range-1y')).toBeNull();
  });

  it('draws protein over the same range, and names the window on the cards without chips', async () => {
    mockTrends.mockReturnValue(state());
    const view = await render(<Trends />);
    expect(view.getByTestId('protein-trend-chart')).toBeTruthy();
    expect(view.getByTestId('protein-trend-window')).toHaveTextContent('Last 30 days');
    expect(view.getByTestId('protein-trend-chart-plot').props.accessibilityLabel).toMatch(/^Protein over the last 30 days, /);
  });

  it('clips to the days it has in full when the older rows could not load, and says so', async () => {
    mockTrends.mockReturnValue(state({ historyClip: { days: 20, reason: 'failed' } }));
    const view = await render(<Trends />);
    await fireEvent.press(view.getByTestId('tdee-method-toggle'));
    expect(view.getByTestId('trends-history-clip')).toHaveTextContent(/showing the last 20 days/);
    expect(view.getByTestId('expenditure-chart-plot').props.accessibilityLabel).toMatch(/over the last 20 days/);
  });

  it('pull-to-refresh re-runs the replay in place, holds the spinner until it settles, then says so', async () => {
    mockTrends.mockReturnValue(state());
    const view = await render(<Trends />);
    await fireEvent.press(view.getByTestId('tdee-method-toggle'));
    await act(async () => {
      view.getByTestId('trends-scroll').props.refreshControl.props.onRefresh();
    });
    expect(mockTrends).toHaveBeenLastCalledWith(30, expect.objectContaining({ refreshKey: 1 }));
    expect(view.getByTestId('trends-scroll').props.refreshControl.props.refreshing).toBe(true);
    // The screen was not remounted: the same instance is still on screen.
    expect(view.getByTestId('expenditure-chart')).toBeTruthy();
    mockTrends.mockReturnValue(state({ settledKey: 1 }));
    await view.rerender(<Trends />);
    expect(view.getByTestId('trends-scroll').props.refreshControl.props.refreshing).toBe(false);
    expect(mockAnnounce).toHaveBeenCalledWith('Trends updated');
  });

  it('a placeholder holds the space while the series is still being computed', async () => {
    mockTrends.mockReturnValue(state({ expenditure: null }));
    const view = await render(<Trends />);
    await fireEvent.press(view.getByTestId('tdee-method-toggle'));
    expect(view.getByTestId('expenditure-pending')).toBeTruthy();
  });
});

describe('the budget face', () => {
  const WEEK = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'];
  const budgetOf = (cals: number[], elapsed: number, target: number, maintenance?: number) =>
    computeWeeklyBudget(WEEK.map((k, i) => day(k, cals[i] ?? 0)), elapsed, target, undefined, maintenance);

  it('counts an unlogged day at the target and says so; today keeps its own "left"', async () => {
    mockTrends.mockReturnValue(state());
    const view = await render(<Trends />);
    expect(view.getByTestId('budget-assumed')).toHaveTextContent('1 unlogged day counted at your target');
    // 12,950 − 4,500 used − 1,850 assumed = 6,600 remaining. Today keeps the
    // 1,250 Today shows (1,850 − 600), and Fri..Sun share 5,350.
    expect(view.getByTestId('budget-left-today')).toHaveTextContent('1,250 kcal');
    expect(view.getByTestId('budget-per-day')).toHaveTextContent('about 1,783 kcal');
    // "Used" names the assumed day too, so it and "Remaining" add up (C1).
    expect(view.getByText('4,500 + 1,850 assumed of 12,950 kcal')).toBeTruthy();
    expect(view.getByTestId('budget-strip').props.accessibilityRole).toBe('adjustable');
    // The capture flow's handle (S25 r25 CAP-2): a plain View around the strip.
    expect(within(view.getByTestId('budget-bar-area')).getByTestId('budget-strip')).toBeTruthy();
  });

  // UX r5 ignia-f-43-trends-new-OQ-1 / M-TRUNC-1-1 / U-OTHER-1: a Sunday
  // sign-up's first week is that one day — no six "assumed" days before it.
  it("a new account's first week starts on its first day", async () => {
    const b = computeWeeklyBudget(WEEK.map((k, i) => day(k, i === 6 ? 122 : 0)), 7, 1720, undefined, undefined, WEEK[6]);
    mockTrends.mockReturnValue(state({ budget: b }));
    const view = await render(<Trends />);
    expect(view.getByTestId('budget-used')).toHaveTextContent('122 of 1,720 kcal');
    expect(view.queryByTestId('budget-assumed')).toBeNull();
    expect(view.getByTestId('budget-week')).toHaveTextContent('This week · Dec 6 · 1 × 1,720 kcal');
    expect(view.getByTestId('budget-week').props.accessibilityLabel).toMatch(/1,720 calories at 1,720 a day/);
    expect(view.getByTestId(`budget-bar-before-${WEEK[0]}`, { includeHiddenElements: true })).toBeTruthy();
    expect(view.queryByTestId(`budget-bar-assumed-${WEEK[0]}`, { includeHiddenElements: true })).toBeNull();
  });

  it('"Used this week" wraps under its label rather than squeezing it, and "assumed" is explained right under it', async () => {
    mockTrends.mockReturnValue(state());
    const view = await render(<Trends />);
    const row = view.getByTestId('budget-used-row');
    expect(StyleSheet.flatten(row.props.style).flexWrap).toBe('wrap');
    const value = StyleSheet.flatten(view.getByTestId('budget-used').props.style);
    expect(value.flexShrink).toBe(1);
    // The explanation is the row's next sibling, above the bars.
    const order = view
      .getAllByTestId(/^budget-(used-row|assumed|bar-area)$/, { includeHiddenElements: true })
      .map((n) => n.props.testID);
    expect(order).toEqual(['budget-used-row', 'budget-assumed', 'budget-bar-area']);
  });

  it('leads with one takeaway, under its title inside the card (S25 r3 TR-3)', async () => {
    mockTrends.mockReturnValue(state());
    const view = await render(<Trends />);
    const card = view.getByTestId('budget-card');
    expect(within(card).getByText('Weekly budget')).toBeTruthy();
    // 1,783 a day is under the 1,850 target: not "on track", and no check.
    expect(view.getByTestId('budget-takeaway')).toHaveTextContent('Tight: each day after today needs less than your target.');
    expect(view.queryByTestId('budget-on-track')).toBeNull();
    expect(within(card).queryByText('Daily average to finish on budget')).toBeNull();
  });

  it('says "On track" with a check when the days after today can have at least the target', async () => {
    // Monday 1,500, Tuesday (today) nothing yet: 1,850 kept for today, then
    // 9,600 over five days.
    mockTrends.mockReturnValue(state({ budget: budgetOf([1500, 0], 2, 1850) }));
    const view = await render(<Trends />);
    expect(view.getByTestId('budget-takeaway')).toHaveTextContent(/^On track\.$/);
    expect(view.getByTestId('budget-on-track', { includeHiddenElements: true })).toBeTruthy();
  });

  // S25 r6 TR-1: the card printed 2,363 "from today" (leaving 899 for today)
  // while Today said 867 left, and 12,716 ÷ 6 gave neither.
  it("adds up: Remaining = Today's \"left\" + the days after × the per-day figure (S25 r6 TR-1)", async () => {
    // Monday 2,137; Tuesday (today) 1,464 so far; target 2,331.
    mockTrends.mockReturnValue(state({ budget: budgetOf([2137, 1464], 2, 2331) }));
    const view = await render(<Trends />);
    expect(view.getByTestId('budget-week')).toHaveTextContent('This week · Nov 30 – Dec 6 · 7 × 2,331 kcal');
    // Today's partial bar is named "Today", not its weekday (S25 r20 TR-18).
    expect(view.getAllByTestId('budget-bar-today', { includeHiddenElements: true })).toHaveLength(1);
    expect(view.getByTestId('budget-bar-today', { includeHiddenElements: true })).toHaveTextContent('Today');
    expect(view.getByText('3,601 of 16,317 kcal')).toBeTruthy();
    expect(view.getByText('12,716 kcal')).toBeTruthy();
    // Exactly Today's figure: 2,331 − 1,464.
    expect(view.getByText('Left today')).toBeTruthy();
    expect(view.getByTestId('budget-left-today')).toHaveTextContent('867 kcal');
    // (12,716 − 867) ÷ 5 = 2,370; 867 + 5 × 2,370 = 12,717 (rounding), so
    // the share says "about" (S25 r7 TR-11), and the range is closed up (TR-10).
    expect(view.getByText('Each day, Wed–Sun')).toBeTruthy();
    expect(view.getByTestId('budget-per-day')).toHaveTextContent('about 2,370 kcal');
    // The sentence is the state; the figure is the row's alone (S25 r11 TB-2).
    expect(view.getByTestId('budget-takeaway')).toHaveTextContent(/^On track\.$/);
    expect(view.queryByTestId('budget-per-day-how')).toBeNull();
    // 2,370 is above the 2,331 target: the card says why (S25 r14 TR-1).
    expect(view.getByTestId('budget-above-target-why')).toHaveTextContent(
      'Above your 2,331 kcal target because you ate under it earlier this week.',
    );
  });

  // TR-1c (owner decision A, 2026-12-06; was r17 TR-1b … r20 TR-15b): Mon–Fri
  // well under a 1,850 target left Sat–Sun 3,550 each, past the 2,017
  // maintenance. A day's share now stops at maintenance, and one line says the
  // rest of the week's room is not one day's to eat.
  it('a share above maintenance is capped at it, and the card says so once (TR-1c)', async () => {
    mockTrends.mockReturnValue(state({ budget: budgetOf([1000, 1000, 1000, 1000, 1000], 5, 1850, 2017) }));
    const view = await render(<Trends />);
    expect(view.getByTestId('budget-capped')).toHaveTextContent(
      /^No single day goes above your 2,017 kcal maintenance, even with calories left in the week\.$/,
    );
    // The figure is the cap, a muted ceiling, never the 3,550 share.
    const perDay = view.getByTestId('budget-per-day');
    expect(perDay).toHaveTextContent(/^up to 2,017\skcal$/);
    expect(view.queryByText(/3,550/)).toBeNull();
    const { StyleSheet } = require('react-native');
    expect(StyleSheet.flatten(perDay.props.style).fontWeight).toBe('400');
    // The week's own number stays true: 12,950 − 5,000.
    expect(view.getByTestId('budget-remaining-row')).toHaveTextContent(/7,950/);
    // One line, not two: the above-target reason and the r20 "Why?" are gone.
    expect(view.queryByTestId('budget-above-target-why')).toBeNull();
    expect(view.queryByTestId('budget-why-toggle')).toBeNull();
    const ids: string[] = [];
    const walk = (n: { props?: { testID?: string }; children?: unknown[] } | string) => {
      if (typeof n === 'string') return;
      if (n.props?.testID) ids.push(n.props.testID);
      (n.children ?? []).forEach((c) => walk(c as never));
    };
    walk(view.toJSON() as never);
    expect(ids.indexOf('budget-capped')).toBeLessThan(ids.indexOf('budget-per-day'));
  });

  it('without a maintenance estimate the share is not capped (TR-1c)', async () => {
    mockTrends.mockReturnValue(state({ budget: budgetOf([1000, 1000, 1000, 1000, 1000], 5, 1850) }));
    const view = await render(<Trends />);
    expect(view.queryByTestId('budget-capped')).toBeNull();
    expect(view.getByTestId('budget-per-day')).toHaveTextContent(/^3,550\skcal$/);
  });

  // TR-1c on the last day: the week's 6,450 is not today's to eat. Today's
  // own "left" still leads (Today and Trends agree on today's number).
  it('on Sunday with a big surplus, today is capped at maintenance and the card says the rest is not for one day (TR-1c)', async () => {
    mockTrends.mockReturnValue(state({ budget: budgetOf([1000, 1000, 1000, 1000, 1000, 1000, 500], 7, 1850, 2017) }));
    const view = await render(<Trends />);
    expect(view.getByTestId('budget-takeaway')).toHaveTextContent(/^Today ends your week: 1,350 kcal left\./);
    // S25 r23 TR-24: no "rest of the week" on its last day. S25 r24 TR-24b:
    // and, with today still under its target, no ceiling either — "1,350
    // left today" is the one number for today.
    expect(view.queryByTestId('budget-capped')).toBeNull();
    expect(view.queryByText(/more at most/)).toBeNull();
    expect(view.queryByText(/rest of the week/)).toBeNull();
    expect(view.queryByText(/6,450/)).toBeNull();
    expect(view.queryByTestId('budget-per-day')).toBeNull();
  });

  it('on the last day past its target, the ceiling shows: maintenance less what today holds (S25 r24 TR-24b)', async () => {
    mockTrends.mockReturnValue(state({ budget: budgetOf([1000, 1000, 1000, 1000, 1000, 1000, 1900], 7, 1850, 2017) }));
    const view = await render(<Trends />);
    expect(view.getByTestId('budget-capped')).toHaveTextContent(
      /^Today stops at your 2,017 kcal maintenance: 117 kcal more at most\.$/,
    );
  });

  it('on the last day past maintenance already, the cap line says so with no amount (S25 r23 TR-24)', async () => {
    mockTrends.mockReturnValue(state({ budget: budgetOf([1000, 1000, 1000, 1000, 1000, 1000, 2100], 7, 1850, 2017) }));
    const view = await render(<Trends />);
    expect(view.getByTestId('budget-capped')).toHaveTextContent(/^Today has reached your 2,017 kcal maintenance\.$/);
  });

  it('says nothing extra when the per-day share is at or under the target', async () => {
    mockTrends.mockReturnValue(state({ budget: budgetOf([2000, 2300], 2, 2000) }));
    const view = await render(<Trends />);
    expect(view.queryByTestId('budget-above-target-why')).toBeNull();
  });

  it('an over-target today shows how far over, as Today does, and keeps nothing for today', async () => {
    mockTrends.mockReturnValue(state({ budget: budgetOf([2000, 2300], 2, 2000) }));
    const view = await render(<Trends />);
    expect(view.getByText('Over today')).toBeTruthy();
    expect(view.getByTestId('budget-left-today')).toHaveTextContent('300 kcal');
    // 14,000 − 4,300 = 9,700 over Wed..Sun.
    expect(view.getByTestId('budget-per-day')).toHaveTextContent('1,940 kcal');
  });

  // S25 r21 TR-19: on the last day the card printed "Remaining 2,150" and
  // "Left today 1,850" while Today said 1,850: two "left" answers for one day.
  // They are different quantities (the earlier days' savings), so the card
  // says both in one sentence and drops the Remaining row. Display only.
  it('on Sunday there is no day after today: one sentence names today\'s left and the week\'s ceiling (S25 r21 TR-19)', async () => {
    mockTrends.mockReturnValue(state({ budget: budgetOf([1800, 1800, 1800, 1800, 1800, 1800], 7, 1850) }));
    const view = await render(<Trends />);
    expect(view.queryByTestId('budget-per-day')).toBeNull();
    expect(view.queryByTestId('budget-remaining-row')).toBeNull();
    expect(view.queryByText('Remaining')).toBeNull();
    // S25 r22 TR-19b: today's number leads (Today's own 1,850); the week's
    // 2,150 is never offered as an amount to eat today. The earlier days'
    // saving (2,150 − 1,850 = 300) is the reason, and no row repeats today.
    expect(view.queryByTestId('budget-left-today-row')).toBeNull();
    expect(view.getByTestId('budget-takeaway')).toHaveTextContent(
      /^Today ends your week: 1,850 kcal left\. Your earlier days came in 300 kcal under, so the week is on budget\.$/,
    );
    expect(view.getByTestId('budget-takeaway')).not.toHaveTextContent(/2,150|Eating up to/);
  });

  it('on Sunday with the earlier days exactly on target it never says "0 kcal under" (S25 r22 review)', async () => {
    mockTrends.mockReturnValue(state({ budget: budgetOf([1850, 1850, 1850, 1850, 1850, 1850], 7, 1850) }));
    const view = await render(<Trends />);
    expect(view.getByTestId('budget-takeaway')).toHaveTextContent(
      /^Today ends your week: 1,850 kcal left, and the week is on budget\.$/,
    );
  });

  it('on Sunday over today\'s target, it says how far over and what the week still allows (S25 r21 TR-19)', async () => {
    mockTrends.mockReturnValue(state({ budget: budgetOf([1500, 1500, 1500, 1500, 1500, 1500, 2050], 7, 1850) }));
    const view = await render(<Trends />);
    // The sentence says the 200 over; no row repeats it (S25 r22 TR-19b).
    expect(view.queryByTestId('budget-left-today-row')).toBeNull();
    // 12,950 − 11,050 = 1,900 left in the week.
    expect(view.getByTestId('budget-takeaway')).toHaveTextContent(
      /^Today ends your week: 200 kcal over today's target\. The week is still 1,900 kcal under budget\.$/,
    );
  });

  it('a Sunday that overspends the week keeps the red Remaining row', async () => {
    mockTrends.mockReturnValue(state({ budget: budgetOf([2500, 2500, 2500, 2500, 2500, 2500, 1000], 7, 1850) }));
    const view = await render(<Trends />);
    expect(view.getByTestId('budget-remaining-row')).toHaveTextContent(/−3,050/);
  });

  it('when the week has less left than today does, it says so instead of a negative plan', async () => {
    // 14,000 − 12,500 = 1,500 left in the week; Thursday has 2,000 left.
    mockTrends.mockReturnValue(state({ budget: budgetOf([4500, 4000, 4000, 0], 4, 2000) }));
    const view = await render(<Trends />);
    expect(view.getByTestId('budget-takeaway')).toHaveTextContent('The week has 1,500 kcal left, less than the 2,000 kcal today has left.');
  });

  it('names the target on one line inside the bar area and says the bars open a day (S25 r5 TR-5, r11 TB-2)', async () => {
    mockTrends.mockReturnValue(state({ budget: budgetOf([1500, 0], 2, 1850) }));
    const view = await render(<Trends />);
    expect(view.getByTestId('budget-target-label', { includeHiddenElements: true })).toHaveTextContent(/^Target 1,850 kcal$/);
    expect(view.getByTestId('budget-tap-hint')).toHaveTextContent('Tap a day to open it in History.');
    // The value never wraps away from its unit.
    expect(StyleSheet.flatten(view.getByTestId('budget-per-day').props.style).flexShrink).toBe(0);
  });

  // S25 r4 TB-1 + delight: a user exactly on pace on a Monday, mid-day, must
  // read the target and earn the On-track check.
  it('on pace mid-Monday, reads the target and earns the On-track check', async () => {
    mockTrends.mockReturnValue(state({ budget: budgetOf([1464], 1, 2331) }));
    const view = await render(<Trends />);
    expect(view.getByTestId('budget-per-day')).toHaveTextContent('2,331 kcal');
    expect(view.getByText('Each day, Tue–Sun')).toBeTruthy();
    expect(view.getByTestId('budget-takeaway')).toHaveTextContent(/^On track\.$/);
    expect(view.getByTestId('budget-on-track', { includeHiddenElements: true })).toBeTruthy();
  });

  it('a day that overspends the whole week reads "Over budget", never a per-day figure', async () => {
    mockTrends.mockReturnValue(state({ budget: budgetOf([20_000], 1, 2000) }));
    const view = await render(<Trends />);
    expect(view.getByTestId('budget-per-day')).toHaveTextContent('Over budget');
    expect(view.getByTestId('budget-takeaway')).toHaveTextContent('Over by 6,000 kcal.');
  });

  it('a TAP on a day opens it in History (it was long-press only)', async () => {
    mockTrends.mockReturnValue(state());
    const view = await render(<Trends />);
    await fireEvent.press(view.getByTestId('budget-bar-2026-09-30', { includeHiddenElements: true }));
    expect(mockPush).toHaveBeenCalledWith('/history/2026-09-30');
  });

  // S25 r17 TB-3: TalkBack read MON…SUN as seven stops with the day name only.
  // The columns are out of the tree; the strip's sentence and stepper say each day.
  it('the day columns are no screen-reader stops; the strip is one', async () => {
    mockTrends.mockReturnValue(state());
    const view = await render(<Trends />);
    expect(view.queryByTestId('budget-bar-2026-09-30')).toBeNull();
    const col = view.getByTestId('budget-bar-2026-09-30', { includeHiddenElements: true });
    expect(col.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(view.getByTestId('budget-strip').props.accessibilityLabel).toBeTruthy();
  });
});

// S25 r18 V16-5: on a trip, Trends says what Body says about the flat line.
describe('a trip on Trends', () => {
  it('footnotes the weight chart with the trip days, as Body does', async () => {
    mockTrends.mockReturnValue(state({ todayKey: '2026-10-05', travelPeriods: [{ start: '2026-10-03', end: '2026-10-10', label: 'Bolivia' }] }));
    const view = await render(<Trends />);
    expect(view.getByTestId('trends-travel-note')).toHaveTextContent(/^Weigh-ins from your trip \(Oct.3.10\) show as hollow dots and stay out of the trend/);
  });
  it('says nothing with no trip', async () => {
    mockTrends.mockReturnValue(state({ todayKey: '2026-10-05', travelPeriods: [] }));
    const view = await render(<Trends />);
    expect(view.queryByTestId('trends-travel-note')).toBeNull();
  });
});

describe('every pressable on Trends announces a role', () => {
  const SRC = join(__dirname, '..');
  it.each([
    'app/(app)/trends.tsx',
    'components/charts/TrendChart.tsx',
    'components/charts/TrendsCharts.tsx',
    'components/SleepTrendsCard.tsx',
    'components/FastingTrendsCard.tsx',
    'components/WaterTrendsCard.tsx',
  ])('%s', (file) => {
    // The budget columns are `accessible={false}` (they live inside one
    // adjustable element), which the scan treats as hidden.
    expect(findRoleless(readFileSync(join(SRC, file), 'utf8'))).toEqual([]);
  });
});

// ─── UX round 3, group 1 ─────────────────────────────────────────

describe('Sleep, water and fasting: one collapsed section at the foot (UX r3 ignia-t-trends-M-LEN-2-1)', () => {
  const nightKeys = Array.from({ length: SLEEP_WINDOW_DAYS }, (_, i) => `2026-03-${String(i + 1).padStart(2, '0')}`);
  const sleepCard = () => {
    const byDay: Record<string, { hours: number; source: 'import' }> = {};
    for (const k of nightKeys) byDay[k] = { hours: 7, source: 'import' };
    return { kind: 'card', window: sleepWindow(byDay, nightKeys), contrast: null };
  };

  it('collapsed by default: the row, no card; a tap opens it and is remembered', async () => {
    mockTrends.mockReturnValue(state({ sleep: sleepCard() }));
    const ui = await render(<Trends />);
    const toggle = ui.getByTestId('trends-habits-toggle');
    expect(toggle).toHaveTextContent('Sleep, water and fasting');
    expect(toggle.props.accessibilityState).toMatchObject({ expanded: false });
    expect(ui.queryByTestId('sleep-card')).toBeNull();
    await fireEvent.press(toggle);
    expect(ui.getByTestId('sleep-card')).toBeTruthy();
    expect(ui.getByTestId('trends-habits-toggle').props.accessibilityState).toMatchObject({ expanded: true });
    expect(AsyncStorage.setItem).toHaveBeenCalledWith('trends.habits.open', 'open');
    // Close it again so the module memo does not leak into the next test.
    await fireEvent.press(ui.getByTestId('trends-habits-toggle'));
    expect(ui.queryByTestId('sleep-card')).toBeNull();
  });

  it('no habit card: no section row (the stub rows render as before)', async () => {
    mockTrends.mockReturnValue(state());
    const ui = await render(<Trends />);
    expect(ui.queryByTestId('trends-habits-toggle')).toBeNull();
  });

  it('it sits below the weekly budget', () => {
    const src = readFileSync(join(__dirname, '..', 'app/(app)/trends.tsx'), 'utf8');
    expect(src.indexOf('testID="trends-habits-section"')).toBeGreaterThan(src.indexOf('<Budget budget='));
  });
});

describe('the last day under a plan names what is left of (UX r3 ignia-t-trends-W-UNIT-1)', () => {
  const sunday = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'];
  const budget = () => computeWeeklyBudget(sunday.map((k, i) => day(k, [2000, 2000, 2000, 2000, 2000, 2000, 1464][i])), 7, 2200);

  it('a guide: "736 kcal left to your 2,200 kcal guide"', async () => {
    mockTrends.mockReturnValue(state({ budget: budget(), budgetBasis: 'guide', targetCalories: 2200 }));
    const ui = await render(<Trends />);
    expect(ui.getByTestId('budget-takeaway')).toHaveTextContent(/Today ends your week: 736\s+kcal left to your 2,200\s+kcal guide\./);
  });

  it('the usual target: unchanged', async () => {
    mockTrends.mockReturnValue(state({ budget: budget(), targetCalories: 2200 }));
    const ui = await render(<Trends />);
    expect(ui.getByTestId('budget-takeaway')).toHaveTextContent(/Today ends your week: 736\s+kcal left\. /);
  });
});

describe('the maintenance badge from AX1 (UX r3 ignia-t-trends-P-IOS-01-1)', () => {
  afterEach(() => jest.restoreAllMocks());
  const radiusOf = (ui: Awaited<ReturnType<typeof render>>) =>
    StyleSheet.flatten(ui.getByTestId('tdee-badge').props.style).borderRadius;

  it('a square-cornered block at accessibility sizes, a capsule below them', async () => {
    mockTrends.mockReturnValue(state());
    const dims = jest.spyOn(require('react-native'), 'useWindowDimensions').mockReturnValue({ width: 390, height: 844, scale: 3, fontScale: 2 });
    expect(radiusOf(await render(<Trends />))).toBe(radius.sm);
    dims.mockReturnValue({ width: 390, height: 844, scale: 3, fontScale: 1 });
    expect(radiusOf(await render(<Trends />))).toBe(radius.pill);
  });
});

describe('UX r4 layout (ignia-t-trends-M-LEN-2-1)', () => {
  const order = (json: unknown) => {
    const ids: string[] = [];
    const walk = (n: unknown) => {
      if (n == null || typeof n !== 'object') return;
      if (Array.isArray(n)) return n.forEach(walk);
      const node = n as { props?: { testID?: unknown }; children?: unknown[] | null };
      if (typeof node.props?.testID === 'string') ids.push(node.props.testID);
      (node.children ?? []).forEach(walk);
    };
    walk(json);
    return ids;
  };

  it('the weekly budget follows the answer, before the maintenance hero', async () => {
    mockTrends.mockReturnValue(state());
    const view = await render(<Trends />);
    const ids = order(view.toJSON());
    expect(ids.indexOf('trends-answer')).toBeGreaterThan(-1);
    expect(ids.indexOf('budget-card')).toBeGreaterThan(ids.indexOf('trends-answer'));
    expect(ids.indexOf('budget-card')).toBeLessThan(ids.indexOf('tdee-card'));
  });

  it('the maintenance history opens from "How this number is worked out", collapsed by default', async () => {
    mockTrends.mockReturnValue(state());
    const view = await render(<Trends />);
    expect(view.queryByTestId('expenditure-card')).toBeNull();
    const toggle = view.getByTestId('tdee-method-toggle');
    expect(toggle.props.accessibilityState).toEqual({ expanded: false });
    await fireEvent.press(toggle);
    expect(view.getByTestId('expenditure-card')).toBeTruthy();
    await fireEvent.press(view.getByTestId('tdee-method-toggle'));
    expect(view.queryByTestId('expenditure-card')).toBeNull();
  });

  it('weight is one row that opens Body, not a second chart', async () => {
    mockTrends.mockReturnValue(state());
    const view = await render(<Trends />);
    expect(view.queryByTestId('weight-trend-card')).toBeNull();
    await fireEvent.press(view.getByTestId('weight-trend-row'));
    expect(mockNavigate).toHaveBeenCalledWith('/body');
  });
});
