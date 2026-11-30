import { addDays, calendarDateKey, parseYmd } from './date';
import { projectWeight, type WeightPoint, type WeightProjection } from './weight-projection';

/**
 * THE weight pace — one number for "how fast is my weight moving", read by
 * every sentence and chip that states one (UX S25 round 2, TB-1).
 *
 * Before this, one account saw four answers at once: Body's hero said "Down
 * 4.9 lb in 4 weeks" (the trend line's start-to-end change), the Trends weight
 * card "Down 4.5 lb over the last 21 days" (the chart range), the Trends answer
 * "about 1.4 lb a week" and its stats row "−1.4 lb/wk" (a fit ending on a
 * different day), while the glossary described a four-week fit that came to
 * about 1.2. Each was defensible; together they taught the reader that none of
 * them meant anything.
 *
 * The pace is the least-squares slope of the weigh-ins in the
 * {@link PACE_WINDOW_DAYS} calendar days ending on `todayKey` — the same fit
 * Body's dashed projection and goal date already used, so "losing 1.2 lb a
 * week" and "on pace for 172 lb around Jan 3" are one line said twice. The
 * window is stated in words wherever the number is ("last 4 weeks").
 *
 * Pure: the caller owns "today" (its day boundary), so this never asks what
 * time it is. Null below the fit's own gate (three weigh-ins spanning five
 * days) — a two-point "pace" is the difference of two noisy mornings.
 */

/** Calendar days the pace is fitted over, today included. */
export const PACE_WINDOW_DAYS = 28;

/** Under this many pounds a week (either way) the weight is "holding steady":
 *  0.1 lb/wk is 0.4 lb over the window, inside one morning's water swing. */
export const PACE_STEADY_LB_PER_WEEK = 0.1;

export interface WeightPace {
  /** Signed lb/week (negative = losing). */
  lbPerWeek: number;
  direction: 'down' | 'up' | 'steady';
  /** The window the number was fitted over, for the words beside it. */
  windowDays: number;
  /** Weigh-ins inside the window. */
  readings: number;
  /** The fit itself — the projection the chart dashes forward and the goal
   *  date the hero names come from THIS, not from a second fit. */
  projection: WeightProjection;
}

/** The weigh-ins inside the pace window ending on `todayKey`, oldest first. */
export function pacePoints(
  weights: Readonly<Record<string, number>>,
  todayKey: string,
  windowDays: number = PACE_WINDOW_DAYS,
): WeightPoint[] {
  const today = parseYmd(todayKey);
  const out: WeightPoint[] = [];
  for (let i = windowDays - 1; i >= 0; i--) {
    const key = calendarDateKey(addDays(today, -i));
    const v = weights?.[key];
    if (typeof v === 'number' && Number.isFinite(v)) out.push({ dateKey: key, weightLb: v });
  }
  return out;
}

/** Steady / down / up for a signed lb-per-week figure. */
export function paceDirection(lbPerWeek: number): WeightPace['direction'] {
  if (!Number.isFinite(lbPerWeek) || Math.abs(lbPerWeek) < PACE_STEADY_LB_PER_WEEK) return 'steady';
  return lbPerWeek < 0 ? 'down' : 'up';
}

/**
 * The pace, or null when the window holds too few weigh-ins to fit a line.
 *
 * @param weights the `dailyWeights` map (date key → lb).
 * @param todayKey the user's day under their boundary — the window ends here.
 * @param opts.goalLb a goal weight, so the projection can name the day it is
 *   reached (only when the pace heads toward it; see `projectWeight`).
 */
export function weightPace(
  weights: Readonly<Record<string, number>>,
  todayKey: string,
  opts: { goalLb?: number | null; windowDays?: number } = {},
): WeightPace | null {
  const windowDays = opts.windowDays ?? PACE_WINDOW_DAYS;
  const points = pacePoints(weights, todayKey, windowDays);
  const projection = projectWeight(points, opts.goalLb ?? null);
  if (!projection) return null;
  return {
    lbPerWeek: projection.slopeLbPerWeek,
    direction: paceDirection(projection.slopeLbPerWeek),
    windowDays,
    readings: points.length,
    projection,
  };
}
