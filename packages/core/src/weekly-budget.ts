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
  /** A day before the user's first day (the `firstDay` passed in): the
   *  account did not exist, so the day is outside the budget — not eaten, not
   *  assumed, not in {@link WeeklyBudget.weeklyBudget}. Draw it empty
   *  (UX r5 ignia-f-43-trends-new-OQ-1). Never today or a later day. */
  readonly preAccount: boolean;
}

export interface WeeklyBudget {
  /** dailyTarget × {@link budgetDays} — the whole week's allowance. */
  readonly weeklyBudget: number;
  /** Days of this week the budget covers: 7, or fewer in the account's first
   *  week, which starts on its first day (UX r5 ignia-f-43-trends-new-OQ-1:
   *  the six days before sign-up were "assumed at target" and the first
   *  week read "on budget" on day one). */
  readonly budgetDays: number;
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
  /**
   * Today's "kcal left": exactly the figure Today's hero prints, from the
   * same helper ({@link kcalLeft}). Signed: negative once today is over its
   * target. The card shows it as its own row so the budget and Today agree
   * on today (S25 r6 TR-1).
   */
  readonly leftToday: number;
  /**
   * What each day AFTER today can average and still land the week on
   * budget, once today gets what Today says it has left:
   * (remaining − max(0, leftToday)) ÷ daysRemaining. So the card's rows add
   * up: remaining = leftToday + daysRemaining × this (± rounding). On pace it
   * equals the target. Signed: negative when the week has less left than
   * today does. Null on the week's last day (no day after today).
   *
   * History. Until 2026-10-04 it was `remaining / daysAfterToday`, which
   * spread what was left of TODAY's allowance over the other days too. From
   * then until S25 r6 it was an average over today AND the days after it,
   * (remaining + todayCalories) ÷ days incl. today, which put a second
   * "today" number on the card (899) beside Today's (867) and did not divide
   * out of "Remaining" (S25 r6 TR-1).
   */
  readonly perDayAfterToday: number | null;
  /**
   * True when {@link perDayAfterToday} is at or above zero but BELOW the
   * calorie floor passed in: landing the week on budget would mean eating
   * under the floor every day after today. The floor is a medical constraint
   * for at least one user, not a preference, so the card must not present
   * the sub-floor figure as a plan (audit 2026-10-15). Always false when no
   * floor was passed, on the last day, and once the figure or
   * {@link remaining} is negative: those states have their own copy.
   */
  readonly perDayBelowFloor: boolean;
  /** {@link perDayAfterToday} raised to the floor when
   *  {@link perDayBelowFloor}, lowered to {@link maintenanceCap} when
   *  {@link capped}; otherwise identical to it. The number to SHOW as a
   *  per-day suggestion. */
  readonly perDaySuggested: number | null;
  /**
   * The most any one day may take from the week's budget: the maintenance
   * passed in, or null when none was (no estimate yet) or when it sits
   * BELOW the daily target (a gaining target: capping there would put every
   * day under its own target).
   *
   * ## Why (TR-1c, owner decision A, 2026-12-06)
   *
   * Banking hands a week's unspent room to the days left. On the last day
   * that was all of it in one day — "Eating up to 2,314 kcal more today",
   * 1,447 over the target and past maintenance for a user who is cutting.
   * A day's share of the budget never exceeds maintenance. The week's own
   * numbers ({@link remaining}, {@link perDayAfterToday}) stay true; only
   * the suggestion is capped, and {@link capped} says so.
   */
  readonly maintenanceCap: number | null;
  /**
   * True when the cap binds: on a day with days after it, the share
   * ({@link perDayAfterToday}) is above {@link maintenanceCap} and
   * {@link perDaySuggested} is the cap instead; on the last day, today's
   * intake plus the week's {@link remaining} passes the cap, so the rest of
   * the week's room is NOT today's to eat. Never with a negative
   * {@link remaining} or {@link perDayBelowFloor}.
   */
  readonly capped: boolean;
  /** True when {@link perDayAfterToday} is a rounded share — the days after
   *  today do not split the rest evenly, so "left today + N × per day" is
   *  off Remaining by a few kcal. The card then says "about" (S25 r7 TR-11).
   *  False when it is exact, when there is no per-day figure, or when the
   *  floor replaced it. */
  readonly perDayRounded: boolean;
  /** What today holds so far ({@link leftToday}'s input). */
  readonly todayCalories: number;
  /** Full week, Monday→Sunday, for the bar strip. */
  readonly bars: readonly DayBudgetBar[];
}

const DAYS_IN_WEEK = 7;

/**
 * A day's "kcal left": target − eaten, signed (negative = over). The ONE
 * definition: Today's hero and the weekly budget's "Left today" row both
 * read it, so the two screens cannot print different numbers for today
 * (S25 r6 TR-1).
 */
export function kcalLeft(target: number, eaten: number): number {
  return target - eaten;
}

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
  /** The maintenance the user is shown (Trends' hero), or null/undefined
   *  before there is one. Caps a day's share; see `maintenanceCap`. */
  maintenance?: number | null,
  /** The user's first day (`seriesFirstDay`: profile createdAt, first log,
   *  first weigh-in), `YYYY-MM-DD`. Days of the week before it are outside
   *  the budget ({@link DayBudgetBar.preAccount}). Null/omitted: no cut. */
  firstDay?: string | null,
): WeeklyBudget | null {
  if (dailyTarget <= 0) return null;
  if (weekDays.length !== DAYS_IN_WEEK) return null;
  const elapsed = Math.min(Math.max(Math.trunc(daysElapsed), 1), DAYS_IN_WEEK);

  const todayIdx = elapsed - 1;
  // Before day one: outside the week's budget. Today and later never are.
  const isPre = (i: number) => firstDay != null && i < todayIdx && weekDays[i].dateKey < firstDay;
  let preDays = 0;
  for (let i = 0; i < todayIdx; i++) if (isPre(i)) preDays++;
  const budgetDays = DAYS_IN_WEEK - preDays;
  const weeklyBudget = dailyTarget * budgetDays;
  const isAssumed = (i: number) => i < todayIdx && !isPre(i) && !(weekDays[i].totalCalories > 0);
  let consumed = 0;
  let unloggedDays = 0;
  for (let i = 0; i < elapsed; i++) {
    if (isPre(i)) continue;
    if (isAssumed(i)) unloggedDays++;
    else consumed += Math.max(0, weekDays[i].totalCalories);
  }

  const remaining = weeklyBudget - consumed - unloggedDays * dailyTarget;
  const todayCalories = Math.max(0, weekDays[todayIdx].totalCalories);
  const daysRemaining = DAYS_IN_WEEK - elapsed;
  const leftToday = kcalLeft(dailyTarget, todayCalories);
  // Today keeps what Today says it has left; the days after it share the
  // rest. An over-target today keeps nothing: its overrun is already in
  // `remaining`.
  const perDayAfterToday =
    daysRemaining > 0 ? Math.round((remaining - Math.max(0, leftToday)) / daysRemaining) : null;
  const floor = calorieFloor != null && Number.isFinite(calorieFloor) && calorieFloor > 0 ? calorieFloor : null;
  const perDayBelowFloor =
    floor != null && perDayAfterToday != null && remaining >= 0 && perDayAfterToday >= 0 && perDayAfterToday < floor;
  // No day's share above maintenance (TR-1c). Not for a gaining target, whose
  // every day is already above it.
  const maintenanceCap =
    maintenance != null && Number.isFinite(maintenance) && maintenance > 0 && maintenance >= dailyTarget
      ? Math.round(maintenance)
      : null;
  const capped =
    maintenanceCap != null &&
    remaining >= 0 &&
    !perDayBelowFloor &&
    (perDayAfterToday != null ? perDayAfterToday > maintenanceCap : todayCalories + remaining > maintenanceCap);
  const perDaySuggested =
    floor != null && perDayBelowFloor ? floor : capped && perDayAfterToday != null ? maintenanceCap : perDayAfterToday;
  const perDayRounded =
    perDayAfterToday != null &&
    !perDayBelowFloor &&
    !capped &&
    (remaining - Math.max(0, leftToday)) % daysRemaining !== 0;

  const bars: DayBudgetBar[] = weekDays.map((d, i) => ({
    dateKey: d.dateKey,
    calories: d.totalCalories,
    elapsed: i < elapsed,
    assumed: isAssumed(i),
    preAccount: isPre(i),
  }));

  return {
    weeklyBudget,
    budgetDays,
    dailyTarget,
    consumed,
    unloggedDays,
    remaining,
    daysElapsed: elapsed,
    daysRemaining,
    leftToday,
    perDayAfterToday,
    perDayBelowFloor,
    perDaySuggested,
    maintenanceCap,
    capped,
    perDayRounded,
    todayCalories,
    bars,
  };
}
