// Days toward the measured maintenance, counted by core's estimator code.
//
// `calculateTdee` opens measured mode at MEASURED_MIN_DAYS COMPLETE days:
// every `aggregateByDay` row, the day in progress kept, a finished day under
// 1,000 kcal or marked "not fully logged" left out (`partitionCompleteDays`).
// The app hands it its newest LOG_WINDOW_ROWS (400) log rows under the
// MIDNIGHT boundary (`measurement-progress.ts`). This does the same with the
// same functions — vendored from packages/core by `scripts/vendor-core.mjs`,
// not re-implemented — so the "N of 14" in the fresh-start email is the
// number Today shows. Not modelled: travel periods (they only REMOVE days, so
// a traveller's email can read a day or two high).
//
// Core buckets a `Date` with LOCAL getters (`calendarDateKey`), and Cloud
// Functions run in UTC. So each log is keyed in the user's zone first
// (`timezoneOffsetMin`, America/Puerto_Rico when absent) and handed to core as
// local noon of that key, which every getter agrees on whatever the process
// zone is.
import { aggregateByDay, MEASURED_MIN_DAYS, partitionCompleteDays, withoutInProgressIntake } from "./_core/tdee";
import { MIDNIGHT } from "./_core/day-boundary";
import { LOG_WINDOW_ROWS } from "./_core/log-window";
import type { DailyLog } from "./_core/types";

export { MEASURED_MIN_DAYS, LOG_WINDOW_ROWS };

/** `YYYY-MM-DD` of an instant in a zone given as `getTimezoneOffset()`. */
export function localKey(ms: number, tzOffsetMin: number): string {
  return new Date(ms - tzOffsetMin * 60_000).toISOString().slice(0, 10);
}

function noonOf(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
}

/**
 * Complete days toward the measured estimate.
 *
 * @param logs the user's newest log rows (≤ LOG_WINDOW_ROWS): instant + kcal.
 * @param dayComplete "Day fully logged?" answers, `YYYY-MM-DD → complete`.
 */
export function measuredDays(
  logs: ReadonlyArray<{ ms: number; kcal: number }>,
  dayComplete: Readonly<Record<string, boolean>>,
  tzOffsetMin: number,
  nowMs: number,
): number {
  const rows: DailyLog[] = logs.map((l) => ({ date: noonOf(localKey(l.ms, tzOffsetMin)), calories: l.kcal }));
  const now = noonOf(localKey(nowMs, tzOffsetMin));
  const daily = withoutInProgressIntake(aggregateByDay(rows, MIDNIGHT), MIDNIGHT, now);
  return partitionCompleteDays(daily, MIDNIGHT, now, dayComplete).complete.length;
}
