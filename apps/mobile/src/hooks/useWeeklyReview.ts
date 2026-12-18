import { useMemo, useState } from 'react';
import {
  dayKeyAt,
  previousWeek,
  TRAINED_DAYS_SESSIONS,
  weeklyReview,
  DIARY_WEEK_STARTS_ON,
  type DailyLog,
  type DailyTargetRecord,
  type DateKey,
  type DayBoundary,
  type WeeklyReview,
} from '@macrolog/core';
import type { WorkoutSession } from '@/lib/workout';
import { feedChannel, useLedgerFeed } from '@/hooks/useLedgerFeed';
import {
  subscribeDailyTargets,
  subscribeDailyWeightsSince,
  subscribeLogsForRange,
  subscribeRecentSessions,
} from '@/lib/ledger';

/** Target records read for the protein line: the same limit `useTargetHistory`
 *  uses, so the two listeners share one server query (ADR-0016). */
const TARGET_RECORDS = 60;

/**
 * Last week's review for Today (2026-12-18; core `weeklyReview`).
 *
 * Its own channels, per ADR-0016, opened ONLY while the card may show
 * (`enabled`: the week's first two days, not yet closed for that week) — the
 * other five days, and once closed, this costs nothing:
 *
 * - **logs: a DATE window** (`subscribeLogsForRange` over the reviewed
 *   Monday–Sunday), never Today's 400-row window or the 14-row RecentLogs
 *   cache — a row window is not a calendar window (ADR-0004, CONTEXT.md "Time
 *   windows over logs");
 * - weigh-ins from the week's first day (`subscribeDailyWeightsSince`; the
 *   core function drops the days after it);
 * - finished workouts: the newest {@link TRAINED_DAYS_SESSIONS} sessions,
 *   the query Today and `useReminderSync` already hold, so it shares their
 *   server target;
 * - the per-day target records for the protein line: a day reads its own
 *   stored target; a day without one reads today's (`fallbackProtein`), the
 *   number the user sees on Today.
 *
 * `review` is null until the logs answer, and null for a week with nothing
 * logged.
 */
export function useWeeklyReview(input: {
  uid: string | undefined;
  todayKey: string;
  boundary: DayBoundary;
  enabled: boolean;
  fallbackProtein: number | null;
}): WeeklyReview | null {
  const { uid, todayKey, boundary, enabled, fallbackProtein } = input;
  const week = previousWeek(todayKey, DIARY_WEEK_STARTS_ON);
  const [logs, setLogs] = useState<{ key: string; rows: DailyLog[] } | null>(null);
  const [weights, setWeights] = useState<Record<string, number>>({});
  const [sessions, setSessions] = useState<WorkoutSession[]>([]);
  const [records, setRecords] = useState<DailyTargetRecord[]>([]);
  const feedKey = `${uid ?? ''}|${week.from}`;
  useLedgerFeed({
    uid,
    label: 'Today weekly review',
    gate: 'focus',
    enabled,
    channels: () =>
      uid
        ? [
            feedChannel<DailyLog[], 'logs'>({
              key: 'logs',
              settles: 'none',
              // No `fail`: a review that cannot load is simply not shown.
              open: (deliver) => subscribeLogsForRange(uid, week.from as DateKey, week.to as DateKey, boundary, deliver),
              apply: (rows, p) => {
                // An offline cache hit is the absence of an answer: an empty
                // one must not read as "nothing logged".
                if (p.authoritative || rows.length > 0) setLogs({ key: feedKey, rows });
              },
            }),
            feedChannel({
              key: 'weights',
              settles: 'none',
              open: (deliver) => subscribeDailyWeightsSince(uid, week.from, deliver),
              apply: setWeights,
            }),
            feedChannel({
              key: 'sessions',
              settles: 'none',
              open: (deliver) => subscribeRecentSessions(uid, TRAINED_DAYS_SESSIONS, deliver),
              apply: setSessions,
            }),
            feedChannel({
              key: 'targets',
              settles: 'none',
              open: (deliver) => subscribeDailyTargets(uid, TARGET_RECORDS, deliver),
              apply: setRecords,
            }),
          ]
        : [],
    deps: [uid, week.from, week.to, boundary, feedKey],
  });

  const rows = logs?.key === feedKey ? logs.rows : null;
  return useMemo(() => {
    if (!enabled || !rows) return null;
    const byDay = new Map(records.map((r) => [r.date, r.proteinTarget]));
    return weeklyReview({
      todayKey,
      weekStartsOn: DIARY_WEEK_STARTS_ON,
      logs: rows,
      dayKeyOf: (at) => dayKeyAt(at, boundary),
      proteinTargetOn: (k) => byDay.get(k) ?? fallbackProtein,
      weights,
      sessions,
    });
  }, [enabled, rows, records, todayKey, boundary, weights, sessions, fallbackProtein]);
}
