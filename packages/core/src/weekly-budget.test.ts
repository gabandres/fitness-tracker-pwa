import { describe, it, expect } from 'vitest';
import { computeWeeklyBudget } from './weekly-budget';
import type { DaySummary } from './day-summary';

function day(dateKey: string, totalCalories: number): DaySummary {
  return {
    dateKey,
    totalCalories,
    totalProtein: 0,
    totalCarbs: 0,
    totalFat: 0,
    mealCount: totalCalories > 0 ? 1 : 0,
    exercised: false,
    weightLb: null,
  };
}

/** Mon→Sun keys for an arbitrary ISO week. */
const WEEK = [
  '2026-06-08', // Mon
  '2026-06-09',
  '2026-06-10',
  '2026-06-11',
  '2026-06-12',
  '2026-06-13',
  '2026-06-14', // Sun
];

function week(...cals: number[]): DaySummary[] {
  return WEEK.map((k, i) => day(k, cals[i] ?? 0));
}

describe('computeWeeklyBudget', () => {
  const TARGET = 2000;

  it('returns null without a positive target', () => {
    expect(computeWeeklyBudget(week(2000, 2000, 2000), 3, 0)).toBeNull();
  });

  it('returns null when the week is not exactly 7 days', () => {
    expect(computeWeeklyBudget(week(2000).slice(0, 6), 3, TARGET)).toBeNull();
  });

  it('sums only the elapsed days and leaves the rest for the bank', () => {
    // Wed (day 3): Mon 1800 + Tue 1900 + Wed 2100 = 5800 consumed.
    const r = computeWeeklyBudget(week(1800, 1900, 2100, 9999, 9999), 3, TARGET)!;
    expect(r.weeklyBudget).toBe(14_000);
    expect(r.consumed).toBe(5800);
    expect(r.remaining).toBe(8200);
    expect(r.daysElapsed).toBe(3);
    expect(r.daysRemaining).toBe(4);
    // Wednesday is still open, so it is one of the days the average covers:
    // what Mon+Tue left (14,000 − 3,700) over Wed..Sun.
    expect(r.daysLeftInclToday).toBe(5);
    expect(r.perDayInclToday).toBe(2060); // 10,300 / 5
  });

  it('carries today\'s intake so the card can show how remaining and the average meet (S25 r5 TR-2)', () => {
    // Tuesday: Mon 2,137 done, 1,464 eaten so far today, target 2,331.
    const r = computeWeeklyBudget(week(2137, 1464), 2, 2331)!;
    expect(r.todayCalories).toBe(1464);
    expect(r.remaining).toBe(2331 * 7 - 2137 - 1464);
    // remaining ÷ 6 is NOT the average; (remaining + today) ÷ 6 is.
    expect(r.perDayInclToday).toBe(Math.round((r.remaining + r.todayCalories) / r.daysLeftInclToday));
    expect(r.perDayInclToday).not.toBe(Math.round(r.remaining / r.daysLeftInclToday));
  });

  it('reports a negative pace once the week is overspent', () => {
    // A huge Monday blows the budget before Tuesday begins.
    const r = computeWeeklyBudget(week(20_000), 2, TARGET)!;
    expect(r.remaining).toBe(14_000 - 20_000);
    expect(r.perDayInclToday).toBe(-1000); // -6000 / 6 (Tuesday is open too)
    // Overspent TODAY: the average can still be positive, but the week is
    // over — no floor note then (that state has its own copy).
    const today = computeWeeklyBudget(week(20_000), 1, TARGET, 1500)!;
    expect(today.remaining).toBeLessThan(0);
    expect(today.perDayBelowFloor).toBe(false);
  });

  it("on the last day of the week, the average is Sunday's whole allowance", () => {
    const r = computeWeeklyBudget(week(2000, 2000, 2000, 2000, 2000, 2000, 1500), 7, TARGET)!;
    expect(r.daysRemaining).toBe(0);
    expect(r.daysLeftInclToday).toBe(1);
    expect(r.perDayInclToday).toBe(2000);
    expect(r.consumed).toBe(13_500);
    expect(r.remaining).toBe(500);
  });

  // The inflated-room bug: skipping Monday used to bank 2,000 kcal.
  it('counts a past unlogged day at the target, not as zero eaten', () => {
    // Wed (day 3): Mon unlogged, Tue 1900, Wed 600 so far.
    const r = computeWeeklyBudget(week(0, 1900, 600), 3, TARGET)!;
    expect(r.unloggedDays).toBe(1);
    expect(r.consumed).toBe(2500); // what was LOGGED — the "used" line
    expect(r.remaining).toBe(14_000 - 2500 - 2000);
    expect(r.perDayInclToday).toBe(Math.round((14_000 - 1900 - 2000) / 5));
    expect(r.bars.map((b) => b.assumed)).toEqual([true, false, false, false, false, false, false]);
  });

  it('never treats today as unlogged, however empty', () => {
    const r = computeWeeklyBudget(week(2000, 2000, 0), 3, TARGET)!;
    expect(r.unloggedDays).toBe(0);
    expect(r.bars[2].assumed).toBe(false);
    expect(r.remaining).toBe(10_000);
    expect(r.perDayInclToday).toBe(2000);
  });

  it('marks bars elapsed up to and including today, future days not', () => {
    const r = computeWeeklyBudget(week(1800, 1900, 2100), 3, TARGET)!;
    expect(r.bars).toHaveLength(7);
    expect(r.bars.map((b) => b.elapsed)).toEqual([true, true, true, false, false, false, false]);
    expect(r.bars[0]).toEqual({ dateKey: '2026-06-08', calories: 1800, elapsed: true, assumed: false });
    expect(r.bars[3].calories).toBe(0);
  });

  // S25 r4 TB-1: "2,122 a day for the days left" on a Monday with a 2,331
  // target and 1,464 eaten = 14,853 ÷ 7. Today's intake was subtracted AND
  // today was counted as a whole day, so a user exactly on pace was told to
  // eat 209 kcal a day less. The average covers today's WHOLE day, so only
  // the days before today come off the budget.
  it('on pace, the daily average is the target, whatever today holds so far', () => {
    const r = computeWeeklyBudget(week(1464), 1, 2331)!;
    expect(r.perDayInclToday).toBe(2331);
    expect(r.remaining).toBe(2331 * 7 - 1464); // the "Remaining" row still counts today's intake
    const wed = computeWeeklyBudget(week(2000, 2000, 900), 3, TARGET)!;
    expect(wed.perDayInclToday).toBe(TARGET);
  });

  it('clamps daysElapsed into [1,7]', () => {
    expect(computeWeeklyBudget(week(2000), 0, TARGET)!.daysElapsed).toBe(1);
    expect(computeWeeklyBudget(week(2000), 99, TARGET)!.daysElapsed).toBe(7);
  });
});
