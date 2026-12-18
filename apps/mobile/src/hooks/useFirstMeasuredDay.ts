import { useEffect, useState } from 'react';
import { getFirstMeasuredTargetDay } from '@/lib/ledger';

/**
 * The first day maintenance was measured, from the target history — the date
 * of the derived `first-measured` milestone (core `DERIVED_MILESTONES`,
 * 2026-12-18). One one-document read (`getFirstMeasuredTargetDay`), the same
 * shape as `useMilestoneEvidenceDates`: a past fact, so no listener.
 *
 * - `undefined` — not asked yet, still reading, or the read failed (a failed
 *   read is no date, never an error: nothing keyed on it may show).
 * - `null` — no record says measured.
 * - a `YYYY-MM-DD` key.
 *
 * A found day never changes (the record is per day and the earliest one stays
 * the earliest), so it is kept for the session per account and asked once.
 * `null` is not kept: the account may become measured later today.
 */
const known = new Map<string, string>();

export function useFirstMeasuredDay(uid: string | null | undefined, enabled = true): string | null | undefined {
  const cached = uid ? known.get(uid) : undefined;
  const [answer, setAnswer] = useState<{ uid: string; day: string | null } | null>(null);
  useEffect(() => {
    if (!uid || !enabled || cached) return;
    let live = true;
    // Through a resolved promise so even a synchronous throw lands in the
    // rejection branch: a failed read is no date, never a crash.
    Promise.resolve()
      .then(() => getFirstMeasuredTargetDay(uid))
      .then(
        (day) => {
          if (day) known.set(uid, day);
          if (live) setAnswer({ uid, day });
        },
        () => {
          // Offline or denied: stays unknown, asked again on the next mount.
        },
      );
    return () => {
      live = false;
    };
  }, [uid, enabled, cached]);
  if (!uid) return undefined;
  if (cached) return cached;
  return answer?.uid === uid ? answer.day : undefined;
}

/** Test seam: forget what this session learned. */
export function resetFirstMeasuredDayCache(): void {
  known.clear();
}
