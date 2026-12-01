import type { DaySummary } from './day-summary';

/**
 * Weekly calorie budget / banking — the "spread your deficit across the
 * week" view. Pure and dependency-free (ADR-0003 sibling of
 * `weekly-insights` / `summarizeDay`): all the budget arithmetic and the
 * pace calculation live here, so this one interface is the whole test
 * surface. The component supplies the ISO-local week's day summaries and
 * how many of those days have elapsed; this module never reads a clock.
 *
 * "Banking" is the idea that an under-target Monday leaves headroom for a
 * heavier Saturday: rather than judging each day in isolation, the week
 * gets one shared budget (`dailyTarget × 7`) and the remaining days share
 * whatever is left.
 */

/** One day's bar in the week strip. */
export interface DayBudgetBar {
  readonly dateKey: string;
  /** Calories logged that day (0 for unlogged or future days). */
  readonly calories: number;
  /** True for days up to and including today — distinguishes a real
   *  zero-calorie day from a not-yet-arrived one in the UI. */
  readonly elapsed: boolean;
  /** A PAST day of this week with nothing logged — counted at the daily
   *  target in the arithmetic (see {@link WeeklyBudget.unloggedDays}), so the
   *  strip should draw it as "assumed", not as an empty column. Today is
   *  never `assumed`: it is still in progress. */
  readonly assumed: boolean;
}

export interface WeeklyBudget {
  /** dailyTarget × 7 — the whole week's allowance. */
  readonly weeklyBudget: number;
  /** Daily target, echoed for the bar baseline. */
  readonly dailyTarget: number;
  /** Calories actually logged across the elapsed days of the week. What the
   *  "used" line shows — never inflated by the assumed days below. */
  readonly consumed: number;
  /**
   * Past days of this week (before today) with no calories logged.
   *
   * ## Why they count at the target, not at zero
   *
   * Until 2026-10-04 an unlogged Monday counted as **0 eaten**, so skipping
   * the app for a day banked a whole day's allowance — the "room left" grew
   * by ~2,000 kcal for doing nothing, and the per-day figure invited the user
   * to eat it on Saturday. Ignia cannot tell a day nobody logged from a day
   * nobody ate, and the zero picks the reading that is almost never true.
   *
   * The target is the neutral assumption: such a day neither banks nor
   * borrows. It is still SAID — the card names the count — because an
   * assumption the user cannot see is the same bug in a quieter form.
   */
  readonly unloggedDays: number;
  /** weeklyBudget − consumed − unloggedDays × dailyTarget. Negative once the
   *  week is overspent. */
  readonly remaining: number;
  /** Elapsed days of the week, 1–7 (today's 1-based position). */
  readonly daysElapsed: number;
  /** Days left after today, 0–6. */
  readonly daysRemaining: number;
  /** Days still open INCLUDING today, 1–7 — the divisor of
   *  {@link perDayInclToday}. */
  readonly daysLeftInclToday: number;
  /**
   * The daily AVERAGE — today's whole day and each day after it — that lands
   * the week on budget: (weekly budget − what the days BEFORE today used,
   * assumed days included) ÷ {@link daysLeftInclToday}. On pace it equals
   * the target. Signed: negative means the days before today already spent
   * more than the whole week.
   *
   * History. Until 2026-10-04 it was `remaining / daysAfterToday`, which
   * spread what was left of TODAY's allowance over the other days too. The
   * fix put today in the divisor but kept today's intake in the numerator,
   * so today was counted twice — eaten AND still to come — and a user exactly
   * on pace on a Monday was told 2,122 against a 2,331 target (S25 r4 TB-1).
   * Today's intake now stays out: it is one day of the average, not a
   * deduction from it. It is still in {@link remaining}, the "Remaining" row.
   * On Sunday this is Sunday's whole allowance, not what is left of it.
   */
  readonly perDayInclToday: number;
  /**
   * True when {@link perDayInclToday} is at or above zero but BELOW the
   * calorie floor passed in — landing the week on budget would mean eating
   * under the floor every remaining day. The floor is a medical constraint
   * for at least one user, not a preference, so the card must not present
   * the sub-floor figure as a plan (audit 2026-10-15). Always false when no
   * floor was passed, and false once the week is over ({@link remaining} or
   * the figure negative): that state has its own copy.
   */
  readonly perDayBelowFloor: boolean;
  /** {@link perDayInclToday} raised to the floor when
   *  {@link perDayBelowFloor}; otherwise identical to it. The number to SHOW
   *  as a per-day suggestion. */
  readonly perDaySuggested: number;
  /** What today holds so far. It is in {@link perDayInclToday}'s numerator
   *  (today's share is a whole day), which is why "remaining ÷ days left"
   *  does not give the average; the card says so (S25 r5 TR-2). */
  readonly todayCalories: number;
  /** Full week, Monday→Sunday, for the bar strip. */
  readonly bars: readonly DayBudgetBar[];
}

const DAYS_IN_WEEK = 7;

/**
 * Compute the weekly calorie budget from the ISO-local week's summaries.
 *
 * `weekDays` must be the seven Monday→Sunday `DaySummary` rows for the
 * current week (future days carry zero totals); `daysElapsed` is today's
 * 1-based position in that week (Monday = 1 … Sunday = 7). Returns null
 * when there's nothing trustworthy to show: no positive target (profile
 * incomplete) or a malformed week. Past days with nothing logged count at
 * the daily target ({@link WeeklyBudget.unloggedDays} says why), and
 * today is always in progress — never "unlogged", whatever it holds.
 */
export function computeWeeklyBudget(
  weekDays: readonly DaySummary[],
  daysElapsed: number,
  dailyTarget: number,
  /** The user's calorie floor (`calorieFloor(profile)`). Optional so a
   *  caller without one keeps the old output; see `perDayBelowFloor`. */
  calorieFloor?: number,
): WeeklyBudget | null {
  if (dailyTarget <= 0) return null;
  if (weekDays.length !== DAYS_IN_WEEK) return null;
  const elapsed = Math.min(Math.max(Math.trunc(daysElapsed), 1), DAYS_IN_WEEK);

  const weeklyBudget = dailyTarget * DAYS_IN_WEEK;
  const todayIdx = elapsed - 1;
  const isAssumed = (i: number) => i < todayIdx && !(weekDays[i].totalCalories > 0);
  let consumed = 0;
  let unloggedDays = 0;
  for (let i = 0; i < elapsed; i++) {
    if (isAssumed(i)) unloggedDays++;
    else consumed += Math.max(0, weekDays[i].totalCalories);
  }

  const remaining = weeklyBudget - consumed - unloggedDays * dailyTarget;
  const todayCalories = Math.max(0, weekDays[todayIdx].totalCalories);
  const daysRemaining = DAYS_IN_WEEK - elapsed;
  const daysLeftInclToday = daysRemaining + 1;
  // Today's WHOLE day is in the divisor, so today's intake so far must not
  // also come off the top (S25 r4 TB-1): what is shared out is the budget
  // left before today began.
  const perDayInclToday = Math.round((remaining + todayCalories) / daysLeftInclToday);
  const floor = calorieFloor != null && Number.isFinite(calorieFloor) && calorieFloor > 0 ? calorieFloor : null;
  const perDayBelowFloor = floor != null && remaining >= 0 && perDayInclToday >= 0 && perDayInclToday < floor;
  const perDaySuggested = floor != null && perDayBelowFloor ? floor : perDayInclToday;

  const bars: DayBudgetBar[] = weekDays.map((d, i) => ({
    dateKey: d.dateKey,
    calories: d.totalCalories,
    elapsed: i < elapsed,
    assumed: isAssumed(i),
  }));

  return {
    weeklyBudget,
    dailyTarget,
    consumed,
    unloggedDays,
    remaining,
    daysElapsed: elapsed,
    daysRemaining,
    daysLeftInclToday,
    perDayInclToday,
    perDayBelowFloor,
    perDaySuggested,
    todayCalories,
    bars,
  };
}
