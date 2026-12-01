import { parseYmd } from '@macrolog/core';

/**
 * The real date behind a backfilled milestone (S25 r5, the Milestones archive).
 *
 * The first run stamped every milestone already earned with the day it ran,
 * and the archive shows those rows as "Earned" with no date (r4 MS-2). For
 * three of them the account's own data does hold the day it happened — the
 * first weigh-in's date, the first finished workout, the first fast's end —
 * and this decides whether that date may be shown.
 *
 * Only when it is consistent with the record, never as a guess:
 * - **on or before the recorded date** (the backfill ran after the act; a
 *   later date is a different event, so it is dropped), and
 * - **on or after the day the account was made**, when that is known — a
 *   weight imported from Health from years before Ignia is real data, but it
 *   is not when this account's first weigh-in happened.
 *
 * Streaks and the first scan have no such date in the data and stay undated.
 * Nothing here looks forward: it dates what is on file, and never names a
 * milestone that is not.
 */
export type DatedMilestone = 'first-weigh-in' | 'first-workout' | 'first-fast';
export const DATED_MILESTONES: readonly DatedMilestone[] = ['first-weigh-in', 'first-workout', 'first-fast'];

export interface MilestoneEvidenceDates {
  /** The earliest daily weight's date key (`YYYY-MM-DD`). */
  firstWeighInKey?: string | null;
  firstWorkoutAt?: Date | null;
  firstFastAt?: Date | null;
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export function realEarnedDate(
  key: string,
  recorded: Date,
  evidence: MilestoneEvidenceDates,
  accountCreated: Date | null,
): Date | null {
  let at: Date | null = null;
  if (key === 'first-weigh-in' && evidence.firstWeighInKey) at = parseYmd(evidence.firstWeighInKey);
  else if (key === 'first-workout') at = evidence.firstWorkoutAt ?? null;
  else if (key === 'first-fast') at = evidence.firstFastAt ?? null;
  if (!at || Number.isNaN(at.getTime())) return null;
  // Compared by calendar day: a weigh-in's key is a day, not an instant.
  if (startOfDay(at).getTime() > startOfDay(recorded).getTime()) return null;
  if (accountCreated && !Number.isNaN(accountCreated.getTime()) && startOfDay(at).getTime() < startOfDay(accountCreated).getTime()) {
    return null;
  }
  return at;
}
