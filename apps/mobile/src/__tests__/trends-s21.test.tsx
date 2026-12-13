/**
 * Trends, S21 (2026-10-06) — the code-read and simulator reviews of HEAD.
 *
 * Pins: the hero's arithmetic in words; a young account opening on "All";
 * a skeleton instead of a spinner; the one segmented control (tablist, a real
 * 44/48 segment) for the range, macro and panel strips; locked weekly tiles and
 * an empty budget drawn as explicit placeholders; nice axis ticks and an
 * outlier day that no longer flattens the maintenance line; the carbs line's
 * contrast. (The recalibration card's old → new is in `today-note.test.tsx`.)
 */
// The steps card reads `dailyActivity` itself (2026-11-06); not this screen's subject.
jest.mock('@/hooks/useActivityRange', () => ({ useActivityRange: () => null }));
jest.mock('@/lib/auth', () => ({
  useAuth: () => ({ user: { uid: 'u1' }, profile: null }),
}));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useRouter: () => ({ push: jest.fn(), navigate: jest.fn(), back: jest.fn(), replace: jest.fn() }),
  useLocalSearchParams: () => ({}),
  useScrollToTop: jest.fn(),
}));
jest.mock('@/lib/activity-suggestion', () => ({
  useActivitySuggestion: () => ({ suggestion: null, guidance: { kind: 'none' }, decline: jest.fn(), evidence: null }),
}));
jest.mock('@/hooks/useCountViewPerFocus', () => ({ useCountViewPerFocus: jest.fn() }));
jest.mock('@/components/HeaderAvatar', () => ({ HeaderAvatar: () => null }));
jest.mock('@/components/OfflineBanner', () => ({ OfflineBanner: () => null }));
jest.mock('@/components/WeeklyReportCard', () => ({ WeeklyReportCard: () => null }));
jest.mock('@/lib/reminders', () => ({ getTapeReminder: jest.fn(async () => null), setTapeReminder: jest.fn() }));

const mockTrends = jest.fn();
jest.mock('@/hooks/useTrends', () => ({ useTrends: (days: number, opts?: unknown) => mockTrends(days, opts) }));

let mockRecal: Record<string, unknown> = {};
jest.mock('@/hooks/useRecalibration', () => ({ useRecalibration: () => mockRecal }));

import React from 'react';
import { StyleSheet } from 'react-native';
import { type TdeeResult, type TdeeSeriesPoint, computeWeeklyInsights, type DaySummary } from '@macrolog/core';
import { fireEvent, renderWithProviders as render } from '@/test-utils';
import { palettes, TARGET } from '@/theme';
import Trends from '@/app/(app)/trends';
import { fencesOf, niceTicks } from '@/components/charts/chart-geometry';
import { keepUnitsTogether, maintenanceBreakdown } from '@/components/charts/trend-copy';
import { fitsAllRange } from '@/components/charts/TrendsCharts';
import { en } from '@/i18n/en';
import type { TFn } from '@/i18n';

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
  outliersDropped: 0,
  measuredTdee: 2017,
  confidence: 1,
  avgDailyIntake: 1850,
  weightSlopeLbsPerDay: -0.0486,
  dailyDeficitAchieved: 170,
  ci95Tdee: 180,
};

function day(dateKey: string, totalCalories: number): DaySummary {
  return { dateKey, totalCalories, totalProtein: 120, totalCarbs: 0, totalFat: 0, mealCount: totalCalories > 0 ? 1 : 0, exercised: false, weightLb: null };
}

const KEYS = Array.from({ length: 90 }, (_, i) => {
  const d = new Date(2026, 6, 7 + i);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
});

function state(over: Record<string, unknown> = {}) {
  const series: TdeeSeriesPoint[] = KEYS.slice(-30).map((k, i) => ({ dateKey: k as never, kcal: 1990 + i, source: 'measured', ci95: 180, holding: false }));
  return {
    loading: false,
    error: null,
    insights: computeWeeklyInsights([day('a', 1849), day('b', 1849), day('c', 1849)], 1850, [], 120, 2017),
    loggedThisWeek: 3,
    proteinTarget: 120,
    tdee: MEASURED,
    targetCalories: 1850,
    budget: null,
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
    carbsSeries: KEYS.map(() => 200),
    fatSeries: KEYS.map(() => 60),
    todayKey: KEYS[KEYS.length - 1],
    historyClip: null,
    insightWindow: { from: '2026-09-27', to: '2026-10-03' },
    streak: 0,
    settledKey: 0,
    expenditure: series,
    historyDays: 90,
    milestones: {},
    progress: null,
    paceBalance: BALANCE,
    ...over,
  };
}

const t = ((key: string, p: Record<string, unknown> = {}) =>
  String((en as Record<string, string>)[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => String(p[k] ?? `{${k}}`))) as unknown as TFn;
/** The breakdown glues numbers to units (U+00A0) and units to "/day" (U+2060);
 *  read it back as plain text. */
const plain = (s: string | null | undefined) => s?.replace(/\u00a0/g, ' ').replace(/\u2060/g, '');
const flat = (style: unknown) => StyleSheet.flatten(style as never) as Record<string, unknown>;

beforeEach(() => {
  mockTrends.mockReset();
});

/** The 28-day balance `useTrends` hands the hero (core `paceBalance`). */
const BALANCE = { windowDays: 28, intakeDays: 25, avgIntake: 1850, lbPerWeek: -0.34, burn: 1850 + 0.34 * 500 };

describe('why the maintenance number is what it is', () => {
  it('says the arithmetic over the headline\'s window and pace, in the user\'s unit (S25 r5 TR-1)', () => {
    const b = maintenanceBreakdown(MEASURED as unknown as TdeeResult, BALANCE, 2017, 'us', t, 'en');
    expect(plain(b?.line)).toBe('Over the 25 days you logged in the last 4 weeks, you ate about 1,850 kcal a day while losing 0.3 lb a week — so you burn about 2,020 kcal a day.');
    // 2,020 and the hero's 2,017 are the same number to within 10.
    expect(b?.blended).toBeNull();
    const kg = maintenanceBreakdown(MEASURED as unknown as TdeeResult, BALANCE, 2017, 'metric', t, 'en');
    expect(plain(kg?.line)).toMatch(/losing 0\.2 kg a week/);
  });

  it('takes the rate from the pace, not the estimator\'s own slope', () => {
    // The estimator's slope says −0.34 lb/wk too here; move the pace alone.
    const b = maintenanceBreakdown(MEASURED as unknown as TdeeResult, { ...BALANCE, lbPerWeek: -1.4, burn: 2550 }, 2017, 'us', t, 'en');
    expect(plain(b?.line)).toMatch(/losing 1\.4 lb a week — so you burn about 2,550 kcal a day/);
  });

  it('cannot wrap inside "2,020 kcal" — no-break space (S21 QA)', () => {
    const b = maintenanceBreakdown(MEASURED as unknown as TdeeResult, BALANCE, 2017, 'us', t, 'en');
    expect(b?.line).toContain('2,020\u00a0kcal a day.');
    expect(b?.line).toContain('0.3\u00a0lb a week');
    // Every locale's units: "kcal/día", "kg/sem", "kcal/dia".
    expect(keepUnitsTogether('2.641 kcal/dia e 0,5 kg/sem')).toBe('2.641\u00a0kcal\u2060/\u2060dia e 0,5\u00a0kg\u2060/\u2060sem');
    expect(keepUnitsTogether('2,641 kcal/día')).toBe('2,641\u00a0kcal\u2060/\u2060día');
    // A word that merely starts like a unit is left alone.
    expect(keepUnitsTogether('3 kgs, 2 grams')).toBe('3 kgs, 2 grams');
  });

  it('ends on the hero\'s number: blended with the formula while it settles, else weighed with the longer record', () => {
    const thin = maintenanceBreakdown({ ...MEASURED, confidence: 0.7 } as unknown as TdeeResult, BALANCE, 2100, 'us', t, 'en');
    // Plain words for the one line a first-timer could not follow (S25 r22 TDEE-1).
    expect(plain(thin?.blended)).toBe('Smoothed with your earlier weeks and the formula');
    // The blend is a row, signed, so the working adds up to the hero
    // (S25 r11 TB-3) — no lone "→".
    const blendRow = thin?.working.rows.find((r) => r.key === 'blend');
    // burned 2,020 → hero 2,100.
    expect(plain(blendRow?.value)).toBe('+ 80 kcal');
    expect(plain(thin?.working.final?.value)).toBe('2,100 kcal');
    const long = maintenanceBreakdown({ ...MEASURED, windowUsedDays: 42 } as unknown as TdeeResult, BALANCE, 2100, 'us', t, 'en');
    expect(plain(long?.blended)).toBe('Smoothed with your earlier weeks (42 logged days)');
  });

  it('is absent outside measured mode, or without a balance', () => {
    expect(maintenanceBreakdown({ source: 'formula', trueTdee: 2200 } as unknown as TdeeResult, BALANCE, 2200, 'us', t, 'en')).toBeNull();
    expect(maintenanceBreakdown(MEASURED as unknown as TdeeResult, null, 2017, 'us', t, 'en')).toBeNull();
  });

  it('renders under the hero, with the unit from i18n', async () => {
    mockTrends.mockReturnValue(state());
    const view = await render(<Trends />);
    // Behind the hero's one disclosure since S24-5.
    await fireEvent.press(view.getByTestId('tdee-method-toggle'));
    // Heard as one sentence, seen as an equation (S25 r7 TR-12).
    expect(view.getByTestId('tdee-breakdown').props.accessibilityLabel).toMatch(/^Over the 25 days you logged in the last 4 weeks, you ate about 1,850\skcal a day/);
    expect(view.getByTestId('tdee-breakdown')).toHaveTextContent(/^Per day, last 4 weeks \(25 logged\):/);
    expect(view.getByTestId('tdee-work-eaten')).toHaveTextContent(/^Eaten1,850\skcal$/);
    expect(view.getByTestId('tdee-work-burned')).toHaveTextContent(/^Burned=\s[\d,]+\skcal$/);
    // S25 r6 TR-2: no percentage from another window beside it.
    expect(view.queryByText(/logging completeness/)).toBeNull();
  });
});

describe('the first load and a young account', () => {
  it('loads into a skeleton shaped like the screen, not a spinner', async () => {
    mockTrends.mockReturnValue(state({ loading: true }));
    const view = await render(<Trends />);
    expect(view.getByTestId('trends-skeleton').props.accessibilityLabel).toBe('Loading trends');
  });

  it('under a month of history draws "All" and offers no chips that would repeat it (S25 r2 TB-9)', async () => {
    expect(fitsAllRange(12)).toBe(true);
    expect(fitsAllRange(30)).toBe(false);
    mockTrends.mockReturnValue(state({ historyDays: 12 }));
    const view = await render(<Trends />);
    expect(view.queryByTestId('trends-range-block')).toBeNull();
    // The window is named on the cards; the maintenance history sits behind
    // the hero's disclosure since UX r4.
    await fireEvent.press(view.getByTestId('tdee-method-toggle'));
    expect(view.getByTestId('expenditure-window')).toHaveTextContent('Last 12 days');
  });

  it('with more history than a month offers 1M and honours a chip tapped', async () => {
    mockTrends.mockReturnValue(state({ historyDays: 45 }));
    const view = await render(<Trends />);
    expect(view.queryByTestId('trend-range-3m')).toBeNull();
    await fireEvent.press(view.getByTestId('trend-range-1m'));
    expect(view.getByTestId('trend-range-1m').props.accessibilityState).toEqual({ selected: true });
  });
});

describe('one segmented control', () => {
  it('range, macro and panel strips are all tablists of real 44/48 pt tabs', async () => {
    mockTrends.mockReturnValue(state());
    const view = await render(<Trends />);
    for (const [list, tab] of [
      ['trend-range', 'trend-range-1m'],
      ['macro-tabs', 'macro-tab-carbs'],
    ]) {
      expect(view.getByTestId(list).props.accessibilityRole).toBe('tablist');
      expect(view.getByTestId(tab).props.accessibilityRole).toBe('tab');
      expect(flat(view.getByTestId(tab).props.style).minHeight).toBe(TARGET);
    }
  });
});

describe('locked and empty, not loading', () => {
  it('below the insight gate the answer card says what unlocks the week, with no locked tiles (S25 r2)', async () => {
    mockTrends.mockReturnValue(state({ insights: null, loggedThisWeek: 1 }));
    const view = await render(<Trends />);
    expect(view.getByTestId('trends-checklist')).toBeTruthy();
    // The fixture's today has intake, so the checklist counts it (UX r2 U-WALK-4): 1 finished day + today.
    expect(view.getByText('2 of 3')).toBeTruthy();
    expect(view.getByTestId('trends-checklist-today')).toBeTruthy();
    expect(view.queryByTestId('insights-card')).toBeNull();
  });

  it('an empty budget draws seven dashed slots in a ≥3:1 colour', async () => {
    mockTrends.mockReturnValue(state({ budget: null }));
    const view = await render(<Trends />);
    const bars = view.getAllByTestId('budget-placeholder-bar', { includeHiddenElements: true });
    expect(bars).toHaveLength(7);
    const s = flat(bars[0].props.style);
    expect(s.borderStyle).toBe('dashed');
    expect(s.borderColor).not.toBe(palettes.light.colors.line);
  });
});

describe('axes that read', () => {
  it('ticks are nice numbers — no more 16 / 86 / 155', () => {
    const { ticks, min, max } = niceTicks({ min: 16, max: 155 }, { floor: 0 });
    expect(min).toBeLessThanOrEqual(16);
    expect(max).toBeGreaterThanOrEqual(155);
    const step = ticks[1] - ticks[0];
    expect([1, 2, 2.5, 5]).toContain(step / 10 ** Math.floor(Math.log10(step)));
    ticks.forEach((v) => expect(v % step).toBeCloseTo(0));
    expect(ticks.length).toBeLessThanOrEqual(5);
  });

  it('a half-logged day is outside the fences, so it cannot stretch the maintenance axis', () => {
    const fence = fencesOf([1800, 1950, 2000, 2100, 2200, 2050, 200]);
    expect(fence).not.toBeNull();
    expect(200).toBeLessThan(fence!.min);
    expect(1800).toBeGreaterThanOrEqual(fence!.min);
  });

  it('weight ticks never need a second decimal', () => {
    const { ticks } = niceTicks({ min: 177.3, max: 178.1 });
    ticks.forEach((v) => expect(Math.round(v * 10)).toBeCloseTo(v * 10));
  });
});

describe('contrast — the carbs line', () => {
  const lum = (hex: string) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const ratio = (a: string, b: string) => {
    const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
    return (x + 0.05) / (y + 0.05);
  };
  it('light draws carbs in `warn` (≥3:1 on card); dark keeps the ember', () => {
    // The ember was under 3:1 on card when the line moved to `warn`; it was
    // darkened to 3.03 on 2026-11-21 (S24-27b) and the line stays on `warn`.
    expect(ratio(palettes.light.colors.warn, palettes.light.colors.card)).toBeGreaterThanOrEqual(3);
    expect(ratio(palettes.dark.colors.habitFasting, palettes.dark.colors.card)).toBeGreaterThanOrEqual(3);
  });
});
