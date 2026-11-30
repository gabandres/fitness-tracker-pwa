import { addDays, calendarDateKey, parseYmd } from './date';
import type { DatedWeight } from './log-window';

/**
 * The one sentence a weight chart leads with (UX S25 TB-4/TB-5, rubric A64):
 * "Down 4.5 lb in 4 weeks — on pace for 172 lb around Jan 3".
 *
 * Body's hero printed about a dozen numbers (scale, trend, 7-day average,
 * pace, goal date, start, end, percent, remaining, a count) and none of them
 * said what they added up to. This reads the TREND line — not the scale, whose
 * day-to-day water swing would make the sentence flip-flop — over a trailing
 * window, and hands back the facts the sentence is built from. The words are
 * the app's (i18n); the arithmetic is here so it is tested once.
 *
 * Pure: the caller owns "today" (its day boundary) and the goal projection
 * (`weight-projection.ts`), so this never asks what time it is.
 */

/** The trailing window the change is read over: the projection's own 28-day
 *  fit (`PROJECTION_WINDOW_DAYS` on Body), so "down X in 4 weeks" and "on pace
 *  for Y" describe the same stretch of days. */
export const TAKEAWAY_WINDOW_DAYS = 28;

/** Below this change over the window the trend is "holding steady" — the same
 *  half-pound band the Trends weight card calls steady. */
export const TAKEAWAY_STEADY_LB = 0.5;

export interface WeightTakeaway {
  direction: 'down' | 'up' | 'steady';
  /** |change| of the trend over the window, in POUNDS. */
  deltaLb: number;
  /** Days between the first and last trend points read — the span the
   *  sentence names ("in 9 days", "in 4 weeks"). */
  days: number;
  /** The goal and the day the projection reaches it, only when the trend is
   *  moving TOWARD it (a projection the caller produced; passed through). */
  goal: { lb: number; dateKey: string } | null;
}

const DAY_MS = 86_400_000;
function dayIndex(key: string): number {
  return Math.round(parseYmd(key).getTime() / DAY_MS);
}

/**
 * The takeaway, or null when there is nothing honest to say yet: fewer than
 * two trend points inside the window, or a span under two days.
 *
 * @param trend the trend at every reading, oldest first (`trendWeightSeries`).
 * @param todayKey the user's day (under their boundary) — the window ends here.
 * @param opts.goalLb / goalDateKey the projection's goal crossing, if any.
 * @param opts.steadyLb the steady band in pounds (callers in kg pass ~0.44).
 */
export function weightTakeaway(
  trend: readonly DatedWeight[],
  todayKey: string,
  opts: { goalLb?: number | null; goalDateKey?: string | null; steadyLb?: number; windowDays?: number } = {},
): WeightTakeaway | null {
  const windowDays = opts.windowDays ?? TAKEAWAY_WINDOW_DAYS;
  const from = calendarDateKey(addDays(parseYmd(todayKey), -windowDays));
  const inWindow = trend.filter((p) => p.dateKey >= from && p.dateKey <= todayKey && Number.isFinite(p.weightLb));
  if (inWindow.length < 2) return null;
  const first = inWindow[0];
  const last = inWindow[inWindow.length - 1];
  const days = dayIndex(last.dateKey) - dayIndex(first.dateKey);
  if (days < 2) return null;
  const change = last.weightLb - first.weightLb;
  const steady = Math.abs(change) < (opts.steadyLb ?? TAKEAWAY_STEADY_LB);
  const direction: WeightTakeaway['direction'] = steady ? 'steady' : change < 0 ? 'down' : 'up';
  const goalLb = opts.goalLb;
  const goalDateKey = opts.goalDateKey;
  // Only a goal the trend is heading for: "down 3 lb — on pace for 190" when
  // 190 is ABOVE would be a sentence that contradicts itself.
  const toward =
    goalLb != null &&
    goalDateKey != null &&
    ((direction === 'down' && goalLb < last.weightLb) || (direction === 'up' && goalLb > last.weightLb));
  return {
    direction,
    deltaLb: Math.abs(change),
    days,
    goal: toward ? { lb: goalLb as number, dateKey: goalDateKey as string } : null,
  };
}

/** How a span of days is said: under two weeks in days, from there in whole
 *  weeks ("in 9 days", "in 3 weeks"). */
export function takeawaySpan(days: number): { unit: 'days' | 'weeks'; n: number } {
  return days < 14 ? { unit: 'days', n: days } : { unit: 'weeks', n: Math.round(days / 7) };
}
