import { useEffect, useMemo, useRef } from 'react';
import { feedChannel, useLedgerFeed } from '@/hooks/useLedgerFeed';
import { useStableState } from '@/hooks/useCachedState';
import {
  dayKeyAt,
  freshToday,
  newlyEarned,
  streakMilestonesReached,
  type DayBoundary,
  type MilestoneKey,
} from '@macrolog/core';
import {
  hasAnyCompletedFast,
  hasAnyCompletedWorkout,
  recordMilestone,
  subscribeMilestones,
} from '@/lib/ledger';

/**
 * The milestone record: what is on file, and what was recorded today.
 *
 * ## Where evaluation happens, and the honest cost of that
 *
 * #109 argued detection belongs at the WRITE that creates the thing, so
 * `earnedAt` is when it happened rather than when the app noticed. That holds
 * for events. It cannot hold for the derived milestones — a streak length is not
 * an event, and nothing writes when it ticks over — so those are evaluated where
 * the number already exists, which is Today.
 *
 * The consequence is stated rather than hidden: for a user who logs on Monday
 * and opens the app on Wednesday, a streak milestone is dated Wednesday. The
 * archive therefore says **Recorded**, never "Achieved on", and no surface in
 * this app quotes a milestone date as if it were the moment of the act.
 *
 * ## The probes are gated, so a settled account pays nothing
 *
 * `first-fast` and `first-workout` live in collections Today does not subscribe.
 * Each is one `limit(1)` read, attempted only while the milestone is unrecorded
 * and at most once per mount. Once earned, the gate closes permanently and the
 * hook issues no reads at all beyond its own listener.
 *
 * ## Not evaluated here, deliberately
 *
 * `meals-100` and `goal-reached` are declared in the core union and in
 * `firestore.rules` — so shipping them later needs no rules deploy — but are
 * NOT awarded. Each is blocked on data this app does not have:
 *
 * - **`meals-100`** — needs a lifetime count. `subscribeRecentLogs` is a bounded
 *   rolling window (ADR-0004), and reading it as a lifetime total is precisely
 *   the footgun `CONTEXT.md` "Time windows over logs" warns about.
 * - **`goal-reached`** — `users/{uid}/dailyWeights/{dateKey}` is `{ weight }`
 *   with **no `source`**, so a hand-typed weigh-in and an auto-imported one are
 *   the same document. `goalReached()` requires manual provenance for a reason
 *   this project has measured — one stray 158 lb import moved maintenance from
 *   2,741 to 1,619 kcal — and awarding off a purely imported trend is the exact
 *   failure the guard exists to prevent. The fix is a confirmation step, not a
 *   weaker predicate.
 *
 * **`first-scan` was in that list until 2026-09-03** and is not any more: the
 * log doc carries a `source` (`LogSource`, `'photo'`) written only by the scan
 * path, so a photo-scanned row is no longer indistinguishable from a typed one.
 * It is awarded at the WRITE (`lib/first-scan.ts`) because a scan is an event
 * and events can be caught where they happen. What this hook contributes is the
 * recovery half — see `hasPhotoScan` below.
 */
export interface MilestonesState {
  /** Everything on file, key → when it was recorded. */
  earned: Record<string, Date>;
  /** Recorded today. Empty on almost every day, which is the intent. */
  todays: MilestoneKey[];
  /** False until the listener has answered — nothing may be written before. */
  ready: boolean;
}

export interface MilestoneEvidence {
  uid: string | null | undefined;
  /** Current consecutive-day streak, as Today already computes it. */
  streak: number;
  /** Whether any weigh-in exists at all. */
  hasWeighIn: boolean;
  /**
   * Whether a photo-scanned row is visible in Today's already-subscribed
   * window (`useToday.hasPhotoScan`).
   *
   * **The recovery half of `first-scan`, not the primary.** The award is made
   * at the write, where `earnedAt` is the moment of the scan; this catches the
   * narrow case that cannot — the milestone write failing in the seconds after
   * the meal succeeded — and it costs no read, because Today holds the rows
   * already. It is SUFFICIENT ONLY: the window is bounded (ADR-0004), so
   * `false` never means "never scanned". Optional so an older caller compiles
   * as it did.
   */
  hasPhotoScan?: boolean;
  /** A weigh-in exists on a day before today — tells a first weigh-in that
   *  happened today from one only recorded today (`freshToday`). */
  weighedInBeforeToday?: boolean;
  boundary: DayBoundary;
}

/**
 * READ-ONLY view of the record. The archive screen uses this.
 *
 * Split from {@link useMilestones} deliberately rather than reusing it with
 * empty evidence: a read-only caller must be structurally incapable of writing,
 * not merely passing arguments that happen to evaluate to nothing. The archive
 * opening should never be able to record a milestone.
 */
export function useMilestoneRecord(uid: string | null | undefined): {
  earned: Record<string, Date>;
  ready: boolean;
} {
  return useMilestoneFeed(uid, 'Milestones');
}

/**
 * The milestones listener, FOCUS-GATED through `useLedgerFeed` (ADR-0016).
 *
 * Both hooks used to open it in a mount effect with no `trackSubs` — so Today
 * and Body each held one for as long as they stayed mounted, blurred or not,
 * and the dev counter could not see either (09-22 review, still open on
 * 2026-10-15). A blurred tab now drops it; the last answer stays in state.
 *
 * `ready` waits for a SERVER answer: an offline cache-only snapshot is the
 * absence of an answer (memory-only Firestore), and reading it as "nothing on
 * file" re-attempted every milestone the account ever earned. A listener error
 * clears `ready` until a refocus retries — as before, a record that cannot be
 * read is not worth an error surface.
 *
 * Earned rows are keyed to the account, so a switch reads empty at once
 * rather than showing the previous account's record for a frame.
 */
function useMilestoneFeed(
  uid: string | null | undefined,
  label: string,
): { earned: Record<string, Date>; ready: boolean } {
  const id = uid ?? undefined;
  // Equality-skipping (`useStableState`): every refocus re-opens the listener,
  // and its answer is the same earned rows as a new object — on Today, one
  // more full render of the screen for nothing.
  const [held, setHeld] = useStableState<{ uid: string | undefined; rows: Record<string, Date> }>(() => ({
    uid: id,
    rows: NO_MILESTONES,
  }));
  const feed = useLedgerFeed({
    uid: id,
    label,
    gate: 'focus',
    retryOnOpen: true,
    channels: () =>
      id
        ? [
            feedChannel({
              key: 'milestones',
              settles: 'server',
              open: (deliver, fail) => subscribeMilestones(id, deliver, fail),
              apply: (rows: Record<string, Date>) => setHeld({ uid: id, rows }),
            }),
          ]
        : [],
    deps: [id],
  });
  const earned = held.uid === id ? held.rows : NO_MILESTONES;
  return { earned, ready: !!id && feed.answered.milestones === true && !feed.failed };
}

const NO_MILESTONES: Record<string, Date> = Object.freeze({}) as Record<string, Date>;

export function useMilestones(ev: MilestoneEvidence): MilestonesState {
  const { uid, streak, hasWeighIn, hasPhotoScan, weighedInBeforeToday = false, boundary } = ev;

  const { earned, ready } = useMilestoneFeed(uid, 'Today milestones');
  // One probe attempt per mount, per collection. A `useRef` rather than state:
  // flipping it must not schedule a render, and it must not re-run the effect.
  // The probe's ANSWER per mount, not merely whether it was asked. The effect
  // below re-runs whenever `streak` or `earned` moves — on a cold start that is
  // routinely while the first probe is still in flight — and the superseded run
  // drops its result at the `alive` check. With only an asked-flag, the new run
  // then skipped the probe, and a true answer was lost for the whole mount.
  const probed = useRef<{ fast?: boolean; workout?: boolean }>({});

  // ── Evaluate and record ──────────────────────────────────────────────
  //
  // Gated on `ready` so nothing is written before the listener has said what is
  // already on file — without that, every cold start would re-attempt every
  // milestone the account has ever earned. The writes are still idempotent and
  // the rules would still deny them, but a burst of denied writes on every
  // launch is a cost with no upside.
  useEffect(() => {
    if (!uid || !ready) return;
    let alive = true;

    void (async () => {
      const candidates: MilestoneKey[] = [...streakMilestonesReached(streak)];
      if (hasWeighIn) candidates.push('first-weigh-in');
      // Costs no read — the evidence is a field on rows Today already holds.
      // Deliberately does NOT call `recordPositiveMoment`: the write path does
      // that, at a moment the user is present for. See `lib/first-scan.ts`.
      if (hasPhotoScan) candidates.push('first-scan');

      // Probes, each gated on the milestone being unrecorded. `newlyEarned`
      // filters again below, so a probe answering true is not itself a write.
      if (!earned['first-fast']) {
        if (probed.current.fast === undefined) {
          try {
            probed.current.fast = await hasAnyCompletedFast(uid);
          } catch {
            // Offline or denied — left unanswered, so the next run asks again.
          }
        }
        if (probed.current.fast) candidates.push('first-fast');
      }
      if (!earned['first-workout']) {
        if (probed.current.workout === undefined) {
          try {
            probed.current.workout = await hasAnyCompletedWorkout(uid);
          } catch {
            /* same */
          }
        }
        if (probed.current.workout) candidates.push('first-workout');
      }

      if (!alive) return;
      const fresh = newlyEarned(Object.keys(earned), candidates);
      // Sequential rather than Promise.all: this is never more than a handful of
      // documents, it is entirely off the critical path, and a burst of parallel
      // writes on a cold start competes with the listeners Today is opening.
      for (const key of fresh) {
        if (!alive) return;
        await recordMilestone(uid, key);
      }
    })();

    return () => {
      alive = false;
    };
  }, [uid, ready, streak, hasWeighIn, hasPhotoScan, earned]);

  // Recorded today AND happened today (S25 r2 TODAY-1): a pass that records
  // an account's past in one go is the archive's news, not Today's.
  const todays = useMemo(() => {
    const today = dayKeyAt(new Date(), boundary);
    const recorded = (Object.keys(earned) as MilestoneKey[])
      .filter((k) => dayKeyAt(earned[k], boundary) === today)
      .map((key) => ({ key, at: earned[key] }));
    return freshToday(recorded, { streak, weighedInBeforeToday });
  }, [earned, boundary, streak, weighedInBeforeToday]);

  return { earned, todays, ready };
}
