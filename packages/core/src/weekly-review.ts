import { addDays, calendarDateKey, parseYmd } from './date';
import { daysLoggedThisWeek, foodDayKeys, weekStartKey } from './logging-record';
import { trainedDayRows } from './train-view';
import type { WorkoutSession } from './workout';
import { weightPace, type WeightPace } from './weight-pace';

/**
 * The WEEKLY REVIEW — last week, read back on Monday (retention,
 * `docs/research/retention-levers.md`, 2026-12-18).
 *
 * Same rules as lever 9's "4 of 7 days logged this week" line, and built on
 * its helpers (`daysLoggedThisWeek`, `weekStartKey`): a RECORD of a week that
 * is over. It never names a streak, never says what is left or "to go", and
 * never counts a miss — a line with nothing to say is left out rather than
 * shown as a zero, so a week with no workouts says nothing about workouts.
 *
 * Pure: the caller passes the rows for the week (a DATE window — never the
 * 14-row RecentLogs cache or the 400-row log window, ADR-0004), its day keys
 * (ADR-0030 boundary) and a protein target per day.
 */

/** The week reviewed: the full Monday–Sunday (diary week) before `todayKey`'s. */
export function previousWeek(todayKey: string, weekStartsOn: 0 | 1): { from: string; to: string } {
  const thisWeek = parseYmd(weekStartKey(todayKey, weekStartsOn));
  return { from: calendarDateKey(addDays(thisWeek, -7)), to: calendarDateKey(addDays(thisWeek, -1)) };
}

/** Whole days since the start of `todayKey`'s week: 0 on its first day. */
export function dayOfWeek(todayKey: string, weekStartsOn: 0 | 1): number {
  const start = parseYmd(weekStartKey(todayKey, weekStartsOn));
  return Math.round((parseYmd(todayKey).getTime() - start.getTime()) / 86_400_000);
}

export interface WeeklyReview {
  /** First and last day of the reviewed week. */
  from: string;
  to: string;
  /** Days with food logged, 1–7 (a review with 0 is never built). */
  daysLogged: number;
  /** Logged days whose protein reached that day's target; null when no day
   *  had a target to read against. 0 is reported as-is — the UI leaves it out. */
  proteinDays: number | null;
  /** The weight TREND over the week (core `weightPace` on the week's own 7
   *  days, the same fit Body and Trends state), or null below the fit's gate
   *  (three weigh-ins spanning five days). */
  weight: Pick<WeightPace, 'lbPerWeek' | 'direction' | 'readings'> | null;
  /** Finished workouts with logged work (core `trainedDayRows`, the rule the
   *  streak and Today's "trained" use). */
  workouts: number;
}

export function weeklyReview(input: {
  todayKey: string;
  weekStartsOn: 0 | 1;
  /** The reviewed week's rows; rows outside it are ignored. */
  logs: ReadonlyArray<{ date: Date; calories: number; protein?: number }>;
  dayKeyOf: (at: Date) => string;
  /** The protein target that applied on a day, or null when unknown. */
  proteinTargetOn: (dayKey: string) => number | null;
  /** `dailyWeights` (date key → lb); keys outside the week are ignored. */
  weights: Readonly<Record<string, number>>;
  sessions: ReadonlyArray<Pick<WorkoutSession, 'status' | 'date' | 'exercises' | 'cardio'>>;
}): WeeklyReview | null {
  const { from, to } = previousWeek(input.todayKey, input.weekStartsOn);
  const inWeek = (k: string) => k >= from && k <= to;

  const dayKeys = foodDayKeys(input.logs, input.dayKeyOf).filter(inWeek);
  // Lever 9's own count, asked as of the week's last day.
  const daysLogged = daysLoggedThisWeek(dayKeys, to, input.weekStartsOn);
  if (daysLogged === 0) return null;

  const protein = new Map<string, number>();
  for (const l of input.logs) {
    if (!(l.calories > 0)) continue;
    const k = input.dayKeyOf(l.date);
    if (!inWeek(k)) continue;
    protein.set(k, (protein.get(k) ?? 0) + (Number.isFinite(l.protein) ? (l.protein as number) : 0));
  }
  let withTarget = 0;
  let hit = 0;
  for (const k of dayKeys) {
    const target = input.proteinTargetOn(k);
    if (target == null || !Number.isFinite(target) || target <= 0) continue;
    withTarget++;
    if ((protein.get(k) ?? 0) >= target) hit++;
  }

  const weekWeights: Record<string, number> = {};
  for (const [k, v] of Object.entries(input.weights)) if (inWeek(k)) weekWeights[k] = v;
  const pace = weightPace(weekWeights, to, { windowDays: 7 });

  const workouts = trainedDayRows(input.sessions).filter((r) => inWeek(input.dayKeyOf(r.date))).length;

  return {
    from,
    to,
    daysLogged,
    proteinDays: withTarget > 0 ? hit : null,
    weight: pace ? { lbPerWeek: pace.lbPerWeek, direction: pace.direction, readings: pace.readings } : null,
    workouts,
  };
}
