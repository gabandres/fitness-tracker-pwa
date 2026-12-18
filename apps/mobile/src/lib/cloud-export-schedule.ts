import {
  currentFailure,
  EMPTY_RUN_STATE,
  localDateKey,
  MAX_SCHEDULED_RUNS_PER_DATE,
  nextRunAt,
  runDue,
  type CloudExportRunState,
  type CloudExportSettings,
  type CloudExportStatusView,
} from '@macrolog/core';

/**
 * When the next scheduled export happens, for the Cloud export screen. Pure:
 * core's own `nextRunAt` over what the status doc lets the app know.
 *
 * The server's attempt count is not in that doc, so a date that has been
 * failing for longer than its retries last (one an hour, at most
 * `MAX_SCHEDULED_RUNS_PER_DATE`) is read as used up, and the next try is
 * tomorrow's.
 */
export function nextExport(
  now: Date,
  settings: CloudExportSettings,
  status: CloudExportStatusView,
): { soon: boolean; at: Date } | null {
  const zone = settings.timeZone;
  const { dateKey, at: scheduled } = runDue(now, settings, EMPTY_RUN_STATE);
  const failedToday = currentFailure(status) != null && localDateKey(status.lastFailureAt ?? 0, zone) === dateKey;
  const hoursIn = (now.getTime() - scheduled.getTime()) / 3_600_000;
  const state: CloudExportRunState = {
    ...EMPTY_RUN_STATE,
    ...(status.lastSuccessAt != null ? { lastSuccessDate: localDateKey(status.lastSuccessAt, zone) } : {}),
    ...(failedToday && hoursIn >= MAX_SCHEDULED_RUNS_PER_DATE ? { attemptDate: dateKey, attempts: MAX_SCHEDULED_RUNS_PER_DATE } : {}),
  };
  const at = nextRunAt(now, settings, state);
  if (!at) return null;
  // The hourly tick picks it up within the hour once its time has come.
  return { soon: at.getTime() <= now.getTime(), at };
}

/** A stored `HH:MM` as a Date whose LOCAL clock reads it, for the system time
 *  picker and for printing. A fixed winter day: no clock change to fall into. */
export function wallClockDate(localTime: string): Date {
  const [h, m] = localTime.split(':').map(Number);
  return new Date(2026, 0, 15, h, m);
}

/** The picked time in its stored form, `HH:MM`. */
export function timeFromDate(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** The hour an export lands in: the server looks once an hour. */
export function timeWindow(localTime: string): { from: Date; to: Date } {
  const from = wallClockDate(localTime);
  return { from, to: new Date(from.getTime() + 3_600_000) };
}
