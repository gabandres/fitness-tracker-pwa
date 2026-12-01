import { useCallback } from 'react';
import {
  type CustomFood,
  type LogEntry,
  type MealPreset,
  customFoodDocId,
  newLedgerId,
} from '@macrolog/core';
import { isOffline } from '@/lib/connectivity';
import { exportNutrition, forgetNutrition, replaceNutrition } from '@/lib/health-sync';
import { recordScanMilestone } from '@/lib/first-scan';
import { useAuth } from '@/lib/auth';
import { addLogDurably, dropPendingLogs, editParkedLog, type WriteOutcome } from '@/lib/pending-logs';
import { track } from '@/lib/analytics';
import { takeLogTimerSecs } from '@/lib/log-timer';
import {
  addCustomFood as addCustomFoodDoc,
  addLogWithId as addLogWithIdDoc,
  addPreset as addPresetDoc,
  deleteCustomFood as deleteCustomFoodDoc,
  deleteLog as deleteLogDoc,
  deletePreset as deletePresetDoc,
  setPresetNow,
  updateLog as updateLogDoc,
} from '@/lib/ledger';

/**
 * The write half of a logging tab.
 *
 * `useToday` and `useHistory` are separate hooks on purpose — each owns its own
 * `onSnapshot` subscriptions and ADR-0016 says to keep it that way. But the
 * READ side is what that decision is about. The write side was duplicated
 * verbatim between them and then drifted: Today's `addEntry` grew a meal-slot
 * default and an Apple Health mirror, History's stayed a bare pass-through, so
 * the same meal behaved differently depending on which screen it was added
 * from.
 *
 * These seven verbs hold no state and open no listeners, so sharing them
 * costs nothing the ADR was protecting and removes the surface the drift
 * happened on. The slot default itself lives one level lower still, at the
 * ledger write (`addLog`), where even a caller that never touches this hook
 * gets it.
 */
/** What an add hands back: whether it landed or parked, and the id the
 *  receipt's Undo deletes by. */
export interface AddReceipt {
  outcome: WriteOutcome;
  id: string;
}

export interface LogWrites {
  /** Resolves with the durable-write receipt (`outcome: 'queued'` when parked
   *  offline, `'rejected'` when the rules refused it) so the screen can show a
   *  receipt with Undo — or say it was not saved; `undefined` when signed out. */
  /** `id`, when given, is the row's id — minted by a caller that needs it
   *  before the write settles (the optimistic receipt, `useDiaryActions`). */
  addEntry: (entry: LogEntry, id?: string) => Promise<AddReceipt | undefined>;
  updateEntry: (id: string, entry: LogEntry) => Promise<void>;
  deleteEntry: (id: string) => Promise<void>;
  /** `id`: write at that id — an Undo putting a removed preset back where a
   *  widget slot can still find it. */
  addPreset: (preset: Omit<MealPreset, 'id'>, id?: string) => Promise<void>;
  deletePreset: (id: string) => Promise<void>;
  /** Save a food to the library. Barcode-sourced foods de-dup at their barcode
   *  doc id via `customFoodDocId`; others auto-id. */
  addCustomFood: (food: Omit<CustomFood, 'id'>) => Promise<void>;
  deleteCustomFood: (id: string) => Promise<void>;
}

/**
 * Await an SDK edit or delete — unless the device is known offline, where the
 * promise settles only on reconnect and an awaiting caller hung for the whole
 * outage (audit 2026-10-15, final report). Offline the SDK still holds the
 * write and lands it on reconnect; a later refusal rolls the local cache back
 * and the live list shows it. Online, a failure still rejects, so the screen's
 * "couldn't save" toast keeps working.
 *
 * Health (audit #22): the samples `exportNutrition` writes are tagged with the
 * log id (HealthKit metadata, Health Connect `clientRecordId`), so a delete
 * removes them and an edit replaces them — `forgetNutrition` /
 * `replaceNutrition` in `health-sync.ts`. A receipt's Undo goes through
 * `undoAdds` (`pending-logs.ts`), which does the same. Meals exported before
 * tagging (2026-10-15) carry no id and are left in Health as they were.
 */
async function settleUnlessOffline(write: Promise<void>): Promise<void> {
  if (isOffline()) {
    write.catch(() => {});
    return;
  }
  await write;
}

export function useLogWrites(): LogWrites {
  const { user } = useAuth();
  const uid = user?.uid;

  const addEntry = useCallback(
    async (entry: LogEntry, mintedId?: string) => {
      if (!uid) return;
      // Durable: parked on disk if it cannot reach Firestore, because this app
      // has no SDK persistence and an in-memory write dies with the process.
      // See `pending-logs.ts` — edits and deletes below are deliberately not
      // covered, and that file says why.
      const id = mintedId ?? newLedgerId(Math.random);
      const outcome = await addLogDurably(uid, entry, id);
      // Refused by the rules: nothing landed and nothing will. No usage count,
      // no Health mirror (the meal is not in the diary), no milestone — the
      // receipt says it was not saved (`useAddReceipt`).
      if (outcome === 'rejected') return { outcome, id };
      // Two counters, not one: `log_queued_offline` is the health signal that
      // says how often the durable path is actually load-bearing. If it is near
      // zero the queue is insurance; if it is not, connectivity is a product
      // problem and the numbers say so.
      track(outcome === 'queued' ? 'log_queued_offline' : 'log_added');
      // Seconds since the logging surface opened (`lib/log-timer.ts`), the
      // numerator of seconds-per-log. Taken on every add so a multi-item scan
      // restarts the clock per item; recorded only against a `log_added`, so
      // the server's `log_secs / log_added` divides like with like.
      const secs = takeLogTimerSecs();
      if (outcome !== 'queued' && secs > 0) track('log_secs', secs);
      // Mirror the meal's macros to Health at the entry's own time (skip
      // weight-only / marker rows). A back-dated add therefore lands on the
      // day it is for, in Health as well as in the ledger. Runs for a queued
      // write too: Health is a local store, so it is reachable when Firestore
      // is not, and the meal was genuinely eaten either way.
      // Tagged with the log id so Undo / delete / edit can reach the samples.
      if (entry.calories > 0) {
        void exportNutrition({
          at: entry.timestamp ?? new Date(),
          kcal: entry.calories,
          protein: entry.protein,
          carbs: entry.carbs,
          fat: entry.fat,
          logId: id,
        });
      }
      // `first-scan` (#109), at the write that earned it. Here rather than in
      // `scan.tsx` for the reason the meal-slot default is one level lower
      // still: this is the funnel every in-app add passes through, so a future
      // photo-scan surface inherits the award instead of having to remember it.
      // Not awaited, and it cannot throw — see `first-scan.ts`.
      void recordScanMilestone(uid, entry.source);
      // The screen shows `offline.queued` on a parked add (UX_AUDIT S18-12)
      // and an Undo keyed on the id; without this return the receipt is inert.
      return { outcome, id };
    },
    [uid],
  );

  const updateEntry = useCallback(
    async (id: string, entry: LogEntry) => {
      if (!uid) return;
      // A row still parked offline has no server doc to patch — and the flush
      // would land the ORIGINAL values over the edit. Rewrite it in the queue,
      // AND hand the SDK the whole edited doc: the SDK may still hold the
      // original add as a pending write, which the live list shows (and wins
      // the merge with the parked overlay) until reconnect. The set carries the
      // same fields the flush will write (the queue holds the note too), so
      // landing twice is idempotent. Not awaited: offline it never acks.
      // Health first and not awaited: it is a local store, reachable offline,
      // and it never fails the edit. Without a time on the edit the tagged
      // export's own instant is kept (see `replaceNutrition`).
      void replaceNutrition(
        id,
        entry.calories > 0
          ? {
              at: entry.timestamp,
              kcal: entry.calories,
              protein: entry.protein,
              carbs: entry.carbs,
              fat: entry.fat,
            }
          : null,
      );
      const landed = await editParkedLog(uid, id, entry);
      if (landed) {
        void addLogWithIdDoc(uid, id, landed).catch(() => {});
        return;
      }
      await settleUnlessOffline(updateLogDoc(uid, id, entry));
    },
    [uid],
  );

  const deleteEntry = useCallback(
    async (id: string) => {
      if (!uid) return;
      // Queue-aware: a row parked offline is drawn from the queue overlay, not
      // from Firestore, so deleting only the doc left it on screen under a
      // "Deleted" toast — and the next flush wrote it back. Dropping it from
      // the queue first is what makes swipe-delete work on a parked row.
      await dropPendingLogs([id]);
      // The meal's tagged samples leave Health with it. Not awaited: Health
      // never fails the delete.
      void forgetNutrition([id]);
      await settleUnlessOffline(deleteLogDoc(uid, id));
    },
    [uid],
  );

  const addPreset = useCallback(
    async (preset: Omit<MealPreset, 'id'>, id?: string) => {
      if (!uid) return;
      if (id) await setPresetNow(uid, id, preset);
      else await addPresetDoc(uid, preset);
    },
    [uid],
  );

  const deletePreset = useCallback(
    async (id: string) => {
      if (uid) await deletePresetDoc(uid, id);
    },
    [uid],
  );

  const addCustomFood = useCallback(
    async (food: Omit<CustomFood, 'id'>) => {
      if (uid) await addCustomFoodDoc(uid, food, customFoodDocId(food));
    },
    [uid],
  );

  const deleteCustomFood = useCallback(
    async (id: string) => {
      if (uid) await deleteCustomFoodDoc(uid, id);
    },
    [uid],
  );

  return {
    addEntry,
    updateEntry,
    deleteEntry,
    addPreset,
    deletePreset,
    addCustomFood,
    deleteCustomFood,
  };
}
