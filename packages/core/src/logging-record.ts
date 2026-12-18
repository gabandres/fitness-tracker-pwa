import { addDays, calendarDateKey, parseYmd } from './date';
import { isCompleteDay, type DayCompleteMap } from './complete-day';
import type { MeasurementProgress } from './measurement-progress';
import { PACE_WINDOW_DAYS, weightPace, type WeightPace } from './weight-pace';

/**
 * The logging RECORD — which days a user has logged food on, read backwards
 * (retention levers 5, 7 and 9, `docs/research/retention-levers.md`,
 * 2026-12-17).
 *
 * Everything here is retrospective on purpose (`UX_AUDIT.md` §S13 "Decided
 * against"): a count of days already logged, how long since the last one, and
 * what the logged days so far add up to. Nothing counts down, nothing names
 * what was missed, and nothing here can be "lost" by one empty day — a new
 * week simply starts a new count.
 *
 * Day keys are the caller's: Today passes `dayKeyAt(date, boundary)` under the
 * profile's day boundary (ADR-0030), so "this week" and "yesterday" mean the
 * user's days, the same ones the diary shows.
 */

/** Distinct days with a FOOD row (`calories > 0`), oldest first — the same
 *  rule `loggedDays`, the streak and the repeat-yesterday filter use. */
export function foodDayKeys(
  logs: ReadonlyArray<{ date: Date; calories: number }>,
  dayKeyOf: (at: Date) => string,
): string[] {
  const keys = new Set<string>();
  for (const l of logs) if (l.calories > 0) keys.add(dayKeyOf(l.date));
  return [...keys].sort();
}

/** The diary's week: Monday first — History's grid and the weekly budget's
 *  ISO week (UX r2 U-WALK-3-2). There is no per-user week-start setting. */
export const DIARY_WEEK_STARTS_ON = 1 as const;

/** First day of the week holding `todayKey`: 0 = Sunday, 1 = Monday. */
export function weekStartKey(todayKey: string, weekStartsOn: 0 | 1): string {
  const d = parseYmd(todayKey);
  return calendarDateKey(addDays(d, -((d.getDay() - weekStartsOn + 7) % 7)));
}

/**
 * Days logged in the week that holds `todayKey`, today included — "4 of 7 days
 * logged this week". A RECORD: it only ever counts up inside a week, starts
 * over on the week's first day, and a missed day costs nothing (Lally 2010: one
 * missed day does not affect habit formation). Days after today are ignored
 * (clock skew, a phone ahead of this one).
 */
export function daysLoggedThisWeek(dayKeys: Iterable<string>, todayKey: string, weekStartsOn: 0 | 1): number {
  const from = weekStartKey(todayKey, weekStartsOn);
  let n = 0;
  for (const k of new Set(dayKeys)) if (k >= from && k <= todayKey) n++;
  return n;
}

/**
 * Whole calendar days BETWEEN the last logged day before today and today —
 * the days with no log at all, today not counted (it is not over). Logged
 * yesterday → 0; last log on Friday and opened Tuesday → 3. Null when nothing
 * before today was ever logged.
 */
export function missedDaysBeforeToday(dayKeys: Iterable<string>, todayKey: string): number | null {
  let last: string | null = null;
  for (const k of dayKeys) if (k < todayKey && (last == null || k > last)) last = k;
  if (last == null) return null;
  const gap = Math.round((parseYmd(todayKey).getTime() - parseYmd(last).getTime()) / 86_400_000);
  return Math.max(0, gap - 1);
}

/** Logged days before the partial readout appears: halfway to the 14. */
export const SO_FAR_MIN_DAYS = 7;
/** Complete days the intake average needs before it says anything. */
export const SO_FAR_MIN_COMPLETE_DAYS = 3;

/**
 * What the days logged so far add up to, for the stretch between day 7 and
 * the first measured maintenance (lever 7).
 *
 * **This is NOT a maintenance estimate, and must never be drawn as one**
 * (ADR-0024; `measurement-progress.ts`). Nothing measured exists before
 * `MEASURED_MIN_DAYS`, and a number that looked like a burn would be the formula
 * or a two-week fit passed off as the user's own. So it carries only the two
 * raw readings anyone could take from their own diary:
 *
 * - `avgKcal` — the average intake of the COMPLETE finished days in the last
 *   {@link PACE_WINDOW_DAYS} days (the estimator's own complete-day rule, so a
 *   half-logged day does not drag it down; today is never in it), and
 * - `weight` — the direction of the weigh-in pace over the same window (core
 *   `weightPace`, the one pace every screen states), or null below its gate.
 *
 * Null before {@link SO_FAR_MIN_DAYS} logged days, once measured mode is open
 * (`progress` null), or with fewer than {@link SO_FAR_MIN_COMPLETE_DAYS}
 * complete days to average.
 */
export interface MeasurementSoFar {
  avgKcal: number;
  /** Complete days averaged. */
  days: number;
  weight: WeightPace['direction'] | null;
}

export function measurementSoFar(input: {
  progress: MeasurementProgress | null;
  logs: ReadonlyArray<{ date: Date; calories: number }>;
  weights: Readonly<Record<string, number>>;
  todayKey: string;
  dayKeyOf: (at: Date) => string;
  dayComplete?: DayCompleteMap;
}): MeasurementSoFar | null {
  const { progress, logs, weights, todayKey, dayKeyOf, dayComplete } = input;
  if (!progress || progress.loggedDays < SO_FAR_MIN_DAYS) return null;
  const from = calendarDateKey(addDays(parseYmd(todayKey), -PACE_WINDOW_DAYS));
  const byDay = new Map<string, number>();
  for (const l of logs) {
    if (!(l.calories > 0)) continue;
    const key = dayKeyOf(l.date);
    if (key < from || key >= todayKey) continue;
    byDay.set(key, (byDay.get(key) ?? 0) + l.calories);
  }
  let sum = 0;
  let days = 0;
  for (const [key, kcal] of byDay) {
    if (!isCompleteDay(kcal, dayComplete?.[key])) continue;
    sum += kcal;
    days++;
  }
  if (days < SO_FAR_MIN_COMPLETE_DAYS) return null;
  return {
    avgKcal: Math.round(sum / days),
    days,
    weight: weightPace(weights, todayKey)?.direction ?? null,
  };
}
