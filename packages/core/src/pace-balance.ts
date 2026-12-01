import { addDays, calendarDateKey, parseYmd } from './date';
import { isCompleteDay, type DayCompleteMap } from './complete-day';
import { KCAL_PER_POUND } from './tdee';
import type { WeightPace } from './weight-pace';

/**
 * The energy balance over THE pace window (S25 r5 TR-1), for the Trends
 * hero's "How this number is worked out".
 *
 * The breakdown printed the estimator's own diagnostics — a trimmed intake
 * mean and a segmented weight fit over up to 42 logged days — under a headline
 * that says "Losing 1.4 lb a week (last 4 weeks)" and a card that says the
 * week averaged 2,090. It read "averaged 2,081 … moved −1.3 lb/wk … burn about
 * 2,724" under a 2,731 hero, named no window, and none of its three numbers
 * matched anything else on the screen.
 *
 * This is the same arithmetic on the numbers the screen already states: the
 * pace (`weightPace`, the same fit as the headline) and the plain mean of the
 * complete days logged in the same calendar window. `burn = intake − pace ×
 * 3,500 ÷ 7`. It is display only — the hero is still `calculateTdee`'s, and the
 * card says in a second sentence how the two meet (blended with the longer
 * record and, while it settles, the formula).
 *
 * Pure: the caller owns "today". The day in progress is never counted — at
 * lunchtime it is a half day — and a finished day counts only under the
 * complete-day rule the estimator uses (`isCompleteDay`).
 */

/** Complete days of intake the window needs before the sum is worth stating:
 *  one week. Under it, a single heavy day moves the "burn" by hundreds. */
export const PACE_BALANCE_MIN_DAYS = 7;

export interface PaceBalance {
  /** Calendar days the window spans — the pace's own (28). */
  windowDays: number;
  /** Complete days with food inside it, today excluded. */
  intakeDays: number;
  /** Plain mean of those days' calories. */
  avgIntake: number;
  /** The pace, signed lb/week (negative = losing). */
  lbPerWeek: number;
  /** `avgIntake − lbPerWeek × KCAL_PER_POUND ÷ 7`: what that intake and that
   *  pace imply is burned a day. */
  burn: number;
}

/**
 * @param days day totals covering (at least) the pace window, any order.
 * @param dayComplete the user's "day fully logged?" answers.
 * @param pace THE pace, or null (then there is nothing to balance).
 * @param todayKey the user's day under their boundary — the window ends here.
 */
export function paceBalance(
  days: readonly { dateKey: string; totalCalories: number }[],
  dayComplete: DayCompleteMap,
  pace: Pick<WeightPace, 'lbPerWeek' | 'windowDays'> | null,
  todayKey: string,
): PaceBalance | null {
  if (!pace || !Number.isFinite(pace.lbPerWeek)) return null;
  const fromKey = calendarDateKey(addDays(parseYmd(todayKey), -(pace.windowDays - 1)));
  let sum = 0;
  let n = 0;
  const seen = new Set<string>();
  for (const d of days) {
    if (d.dateKey < fromKey || d.dateKey >= todayKey || seen.has(d.dateKey)) continue;
    seen.add(d.dateKey);
    const kcal = d.totalCalories;
    if (!(kcal > 0) || !isCompleteDay(kcal, dayComplete[d.dateKey])) continue;
    sum += kcal;
    n++;
  }
  if (n < PACE_BALANCE_MIN_DAYS) return null;
  const avgIntake = sum / n;
  return {
    windowDays: pace.windowDays,
    intakeDays: n,
    avgIntake,
    lbPerWeek: pace.lbPerWeek,
    burn: avgIntake - (pace.lbPerWeek * KCAL_PER_POUND) / 7,
  };
}
