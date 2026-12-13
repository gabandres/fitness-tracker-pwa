import { describe, it, expect } from 'vitest';
import { computeWeeklyBudget, kcalLeft } from './weekly-budget';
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
    // Wednesday is over its target (2,100), so it keeps nothing: the four
    // days after it share all 8,200.
    expect(r.leftToday).toBe(-100);
    expect(r.perDayAfterToday).toBe(2050); // 8,200 / 4
  });

  // S25 r6 TR-1: the card said 2,363 a day for "today and 5 more days" (that
  // left 899 for today) while Today said 867 left, and 12,716 ÷ 6 gave
  // neither. Today now keeps Today's own "left"; the days after it share the
  // rest, so the card's rows add up and agree with Today.
  it("leaves today exactly Today's \"left\", and the rows add up to Remaining (S25 r6 TR-1)", () => {
    // Tuesday: Mon 2,137 done, 1,464 eaten so far today, target 2,331.
    const r = computeWeeklyBudget(week(2137, 1464), 2, 2331)!;
    expect(r.todayCalories).toBe(1464);
    expect(r.remaining).toBe(12_716);
    expect(r.leftToday).toBe(kcalLeft(2331, 1464));
    expect(r.leftToday).toBe(867);
    expect(r.perDayAfterToday).toBe(2370); // (12,716 − 867) ÷ 5
    // Adds up to within the rounding of one per-day figure.
    expect(Math.abs(r.leftToday + r.daysRemaining * r.perDayAfterToday! - r.remaining)).toBeLessThanOrEqual(r.daysRemaining);
    // 11,849 ÷ 5 does not split evenly, so the card says "about" (S25 r7 TR-11).
    expect(r.perDayRounded).toBe(true);
  });

  it('perDayRounded is false when the days after today split the rest evenly (S25 r7 TR-11)', () => {
    // Mon 2,331 done, today 1,331 eaten → left 1,000; remaining 16,317 − 3,662 = 12,655; 11,655 ÷ 5 = 2,331.
    const r = computeWeeklyBudget(week(2331, 1331), 2, 2331)!;
    expect(r.perDayAfterToday).toBe(2331);
    expect(r.perDayRounded).toBe(false);
  });

  it('kcalLeft is target minus eaten, signed', () => {
    expect(kcalLeft(2331, 1464)).toBe(867);
    expect(kcalLeft(2000, 2200)).toBe(-200);
  });

  it('reports a negative pace once the week is overspent', () => {
    // A huge Monday blows the budget before Tuesday begins.
    const r = computeWeeklyBudget(week(20_000), 2, TARGET)!;
    expect(r.remaining).toBe(14_000 - 20_000);
    expect(r.perDayAfterToday).toBe(-1600); // (−6000 − 2000 kept for Tuesday) / 5
    // Overspent TODAY: no floor note then (that state has its own copy).
    const today = computeWeeklyBudget(week(20_000), 1, TARGET, 1500)!;
    expect(today.remaining).toBeLessThan(0);
    expect(today.perDayBelowFloor).toBe(false);
  });

  it('on the last day of the week there is no day after today', () => {
    const r = computeWeeklyBudget(week(2000, 2000, 2000, 2000, 2000, 2000, 1500), 7, TARGET, 1500)!;
    expect(r.daysRemaining).toBe(0);
    expect(r.perDayAfterToday).toBeNull();
    expect(r.perDaySuggested).toBeNull();
    expect(r.perDayBelowFloor).toBe(false);
    expect(r.leftToday).toBe(500);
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
    expect(r.leftToday).toBe(1400);
    expect(r.perDayAfterToday).toBe(Math.round((14_000 - 2500 - 2000 - 1400) / 4));
    expect(r.bars.map((b) => b.assumed)).toEqual([true, false, false, false, false, false, false]);
  });

  it('never treats today as unlogged, however empty', () => {
    const r = computeWeeklyBudget(week(2000, 2000, 0), 3, TARGET)!;
    expect(r.unloggedDays).toBe(0);
    expect(r.bars[2].assumed).toBe(false);
    expect(r.remaining).toBe(10_000);
    expect(r.perDayAfterToday).toBe(2000);
  });

  it('marks bars elapsed up to and including today, future days not', () => {
    const r = computeWeeklyBudget(week(1800, 1900, 2100), 3, TARGET)!;
    expect(r.bars).toHaveLength(7);
    expect(r.bars.map((b) => b.elapsed)).toEqual([true, true, true, false, false, false, false]);
    expect(r.bars[0]).toEqual({ dateKey: '2026-06-08', calories: 1800, elapsed: true, assumed: false, preAccount: false });
    expect(r.bars[3].calories).toBe(0);
  });

  // S25 r4 TB-1: "2,122 a day for the days left" on a Monday with a 2,331
  // target and 1,464 eaten = 14,853 ÷ 7. Today's intake was subtracted AND
  // today was counted as a whole day, so a user exactly on pace was told to
  // eat 209 kcal a day less. The average covers today's WHOLE day, so only
  // the days before today come off the budget.
  it('on pace, the per-day figure after today is the target, whatever today holds so far', () => {
    const r = computeWeeklyBudget(week(1464), 1, 2331)!;
    expect(r.perDayAfterToday).toBe(2331);
    expect(r.remaining).toBe(2331 * 7 - 1464); // the "Remaining" row still counts today's intake
    const wed = computeWeeklyBudget(week(2000, 2000, 900), 3, TARGET)!;
    expect(wed.perDayAfterToday).toBe(TARGET);
  });

  it('clamps daysElapsed into [1,7]', () => {
    expect(computeWeeklyBudget(week(2000), 0, TARGET)!.daysElapsed).toBe(1);
    expect(computeWeeklyBudget(week(2000), 99, TARGET)!.daysElapsed).toBe(7);
  });
});

// TR-1c (owner decision A, 2026-12-06): no day's share of the weekly budget
// may exceed maintenance. "Eating up to 2,314 kcal more today" on the last day
// handed the whole unspent week to one day — 1,447 over the target and above
// maintenance. The week's totals stay true; only the per-day share is capped.
describe('computeWeeklyBudget — a day never gets more than maintenance (TR-1c)', () => {
  const TARGET = 1850;
  const MAINT = 2017;

  it('the last day with a big surplus is capped at maintenance; the week stays true', () => {
    // Mon–Sat 1,000 each, Sunday 500 so far: 12,950 − 6,500 = 6,450 left.
    const r = computeWeeklyBudget(week(1000, 1000, 1000, 1000, 1000, 1000, 500), 7, TARGET, undefined, MAINT)!;
    expect(r.remaining).toBe(6450);
    expect(r.leftToday).toBe(1350); // Today's own figure, untouched
    expect(r.maintenanceCap).toBe(MAINT);
    // 500 + 6,450 is far past 2,017: today does not get the week.
    expect(r.capped).toBe(true);
    expect(r.perDayAfterToday).toBeNull();
  });

  it('days after today share the rest, but never more than maintenance each', () => {
    // Mon–Fri 1,000 each, Friday is today: 12,950 − 5,000 = 7,950; today
    // keeps 850, so Sat–Sun would get 3,550 each.
    const r = computeWeeklyBudget(week(1000, 1000, 1000, 1000, 1000), 5, TARGET, undefined, MAINT)!;
    expect(r.remaining).toBe(7950);
    expect(r.perDayAfterToday).toBe(3550); // the true share, still reported
    expect(r.perDaySuggested).toBe(MAINT); // the number to show
    expect(r.capped).toBe(true);
    expect(r.perDayRounded).toBe(false);
  });

  it('a normal mid-week day is unchanged', () => {
    const w = week(1850, 1800, 1000);
    const r = computeWeeklyBudget(w, 3, TARGET, undefined, MAINT)!;
    expect(r.capped).toBe(false);
    expect(r).toEqual({ ...computeWeeklyBudget(w, 3, TARGET)!, maintenanceCap: MAINT });
    expect(r.perDaySuggested).toBe(r.perDayAfterToday);
  });

  it('an on-pace last day is not capped', () => {
    const r = computeWeeklyBudget(week(1850, 1850, 1850, 1850, 1850, 1850, 600), 7, TARGET, undefined, MAINT)!;
    expect(r.remaining).toBe(1250);
    expect(r.capped).toBe(false);
  });

  it('an over-budget week behaves as before', () => {
    const w = week(5000, 5000, 5000, 0);
    const r = computeWeeklyBudget(w, 4, TARGET, undefined, MAINT)!;
    expect(r.remaining).toBeLessThan(0);
    expect(r.capped).toBe(false);
    expect(r).toEqual({ ...computeWeeklyBudget(w, 4, TARGET)!, maintenanceCap: MAINT });
    const sun = computeWeeklyBudget(week(2500, 2500, 2500, 2500, 2500, 2500, 1000), 7, TARGET, undefined, MAINT)!;
    expect(sun.remaining).toBeLessThan(0);
    expect(sun.capped).toBe(false);
  });

  it('with no maintenance estimate yet, nothing is capped (current behaviour)', () => {
    const w = week(1000, 1000, 1000, 1000, 1000);
    const plain = computeWeeklyBudget(w, 5, TARGET)!;
    expect(plain.maintenanceCap).toBeNull();
    expect(plain.capped).toBe(false);
    expect(plain.perDaySuggested).toBe(3550);
    for (const m of [null, 0, -5, Number.NaN]) {
      expect(computeWeeklyBudget(w, 5, TARGET, undefined, m)).toEqual(plain);
    }
  });

  it('a gaining target above maintenance is never capped below itself', () => {
    // Target 2,800 over a 2,500 maintenance: the rule is for a losing or
    // maintaining week; capping would put every day under its own target.
    const r = computeWeeklyBudget(week(2000, 2000), 2, 2800, undefined, 2500)!;
    expect(r.maintenanceCap).toBeNull();
    expect(r.capped).toBe(false);
    expect(r.perDaySuggested).toBe(r.perDayAfterToday);
  });

  it('the calorie floor wins over the cap: a sub-floor share is never capped', () => {
    // 12,950 − 11,850 = 1,100 for Sat–Sun: 550 a day, under the 1,500 floor.
    const r = computeWeeklyBudget(week(2500, 2500, 2500, 2500, 1850), 5, TARGET, 1500, MAINT)!;
    expect(r.perDayBelowFloor).toBe(true);
    expect(r.capped).toBe(false);
    expect(r.perDaySuggested).toBe(1500);
  });
});

describe('computeWeeklyBudget — the first week starts on day one (UX r5 ignia-f-43-trends-new-OQ-1)', () => {
  const TARGET = 1720;

  it('a Sunday sign-up: one budget day, no assumed days, nothing on budget by default', () => {
    const r = computeWeeklyBudget(week(0, 0, 0, 0, 0, 0, 122), 7, TARGET, undefined, undefined, WEEK[6])!;
    expect(r.budgetDays).toBe(1);
    expect(r.weeklyBudget).toBe(TARGET);
    expect(r.unloggedDays).toBe(0);
    expect(r.consumed).toBe(122);
    expect(r.remaining).toBe(TARGET - 122);
    expect(r.remaining).toBe(r.leftToday);
    expect(r.bars.slice(0, 6).every((b) => b.preAccount && !b.assumed)).toBe(true);
    expect(r.bars[6].preAccount).toBe(false);
  });

  it('a Wednesday sign-up: Wed..Sun budgeted, an unlogged Thursday still assumed', () => {
    const r = computeWeeklyBudget(week(0, 0, 1800, 0, 500), 5, TARGET, undefined, undefined, WEEK[2])!;
    expect(r.budgetDays).toBe(5);
    expect(r.weeklyBudget).toBe(5 * TARGET);
    expect(r.unloggedDays).toBe(1);
    expect(r.bars.map((b) => b.preAccount)).toEqual([true, true, false, false, false, false, false]);
    expect(r.remaining).toBe(5 * TARGET - 1800 - 500 - TARGET);
  });

  it('no first day, or one before the week: the full seven-day week', () => {
    const plain = computeWeeklyBudget(week(2000, 0, 900), 3, TARGET)!;
    expect(plain.budgetDays).toBe(7);
    expect(computeWeeklyBudget(week(2000, 0, 900), 3, TARGET, undefined, undefined, null)).toEqual(plain);
    expect(computeWeeklyBudget(week(2000, 0, 900), 3, TARGET, undefined, undefined, '2026-01-01')).toEqual(plain);
  });

  it('never cuts today or a later day', () => {
    const r = computeWeeklyBudget(week(0, 0, 0), 3, TARGET, undefined, undefined, '2026-06-30')!;
    expect(r.bars[2].preAccount).toBe(false);
    expect(r.budgetDays).toBe(5);
  });
});
