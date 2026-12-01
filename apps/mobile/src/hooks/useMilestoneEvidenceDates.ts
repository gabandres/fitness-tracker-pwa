import { useEffect, useState } from 'react';
import { getEarliestDailyWeight, getFirstFastEndedAt, getFirstWorkoutAt } from '@/lib/ledger';
import type { DatedMilestone, MilestoneEvidenceDates } from '@/lib/milestone-dates';

/**
 * The account's own dates for the backfilled milestones that have one
 * (`lib/milestone-dates.ts`). One-shot reads, one document each (the workout
 * read takes five), only for the keys asked for — the archive asks only for
 * rows the backfill left undated, so an account with real dates on every row
 * reads nothing. A failed read is no date, never an error: the row keeps
 * saying "Earned".
 */
export function useMilestoneEvidenceDates(
  uid: string | null | undefined,
  wanted: readonly DatedMilestone[],
): MilestoneEvidenceDates {
  const [dates, setDates] = useState<MilestoneEvidenceDates>({});
  const want = wanted.join(',');
  useEffect(() => {
    if (!uid || !want) return;
    let live = true;
    const keys = want.split(',');
    const none = () => null;
    void Promise.all([
      keys.includes('first-weigh-in') ? getEarliestDailyWeight(uid).then((w) => w?.dateKey ?? null, none) : null,
      keys.includes('first-workout') ? getFirstWorkoutAt(uid).catch(none) : null,
      keys.includes('first-fast') ? getFirstFastEndedAt(uid).catch(none) : null,
    ]).then(([firstWeighInKey, firstWorkoutAt, firstFastAt]) => {
      if (live) setDates({ firstWeighInKey, firstWorkoutAt, firstFastAt });
    });
    return () => {
      live = false;
    };
  }, [uid, want]);
  return dates;
}
