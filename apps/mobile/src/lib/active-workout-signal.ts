/**
 * "Is a workout open right now?" — readable from any tab, without a second
 * Firestore listener.
 *
 * ## The gap this closes
 *
 * A live session was visible only from the Train tab. Nothing in the tab bar
 * said so, and the raised coral Log button actively pulls you to Today
 * mid-workout (to log a shake), from where the open session is invisible. Hevy
 * and Strong both keep a persistent in-progress affordance for exactly this.
 *
 * ## Why a signal and not a shared subscription
 *
 * [ADR-0016](../../../docs/adr/0016-mobile-per-hook-subscriptions-intentional.md)
 * says reading hooks own their own `onSnapshot` calls and the duplication is
 * intentional. This is **not** a shared subscription cache and must not grow
 * into one: it opens no listener, holds no documents, and is written by
 * exactly one producer (`useTrain`'s `setActive`). It is a single boolean plus
 * a name — the minimum a tab bar needs to draw a dot.
 *
 * ## Why it is persisted
 *
 * `useTrain` only mounts once the Train tab has been visited. Without a cached
 * value, the one case that matters most — quitting the app mid-workout and
 * reopening it on Today — would show no dot at all. The cached value is a
 * HINT: `useTrain` overwrites it with the truth the moment Train loads, and
 * every write is uid-scoped so signing into another account cannot inherit it.
 *
 * Storage failures are swallowed on purpose. A missing dot is a cosmetic loss;
 * a crashed tab bar is not.
 *
 * ## The rest deadline
 *
 * `restEndsAt` is the one field with a second producer: the live session's
 * rest timer (`ActiveSession`, via {@link publishRestEndsAt}), so the pill can
 * show the countdown the way Hevy's mini-bar does (Train re-score). It is a
 * number, not a subscription. It rides in the cached hint too (S25 r5 TR-6):
 * the app quit mid-rest and reopened on Today showed the pill counting the
 * WORKOUT's time while the rest was still running on the Lock Screen. A
 * deadline already past when it is read back is dropped.
 */
import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { clockStart } from '@macrolog/core';

export interface ActiveWorkoutSignal {
  active: boolean;
  /** The source template's name, when the session came from one. */
  name: string | null;
  /** When the session started (epoch ms) — the elapsed clock on the
   *  "Workout · 12:34 · Resume" pill. Null on a cached hint written before
   *  the field existed. */
  startedAt: number | null;
  /** When the running rest ends (epoch ms), or null when none is. Changes on
   *  a rest's start, stop and run-out — never once a second. */
  restEndsAt: number | null;
}

const EMPTY: ActiveWorkoutSignal = { active: false, name: null, startedAt: null, restEndsAt: null };

let current: ActiveWorkoutSignal = EMPTY;
let listeners: (() => void)[] = [];

const keyFor = (uid: string) => `activeWorkout:${uid}`;

/** The account the last `publishActiveWorkout` was for — where a rest
 *  deadline, which arrives without a uid, is cached. */
let lastUid: string | undefined;

/**
 * What this runtime last asked AsyncStorage to hold, per key — the serialized
 * hint, or `null` for a removal. `publishActiveWorkout` runs on EVERY set edit
 * (it is called from `useTrain`'s `setActive`), and the cached hint is three
 * fields that do not move while the user types: without this it was one
 * AsyncStorage write per digit, on the same bridge the keystroke itself needs.
 * A key absent from the map was never written in this runtime, so the first
 * publish always reaches the disk.
 */
const lastWritten = new Map<string, string | null>();

function emit(next: ActiveWorkoutSignal) {
  // Same object identity for an unchanged value, or `useSyncExternalStore`
  // re-renders every tab on every set that is logged.
  if (
    next.active === current.active
    && next.name === current.name
    && next.startedAt === current.startedAt
    && next.restEndsAt === current.restEndsAt
  ) return;
  current = next;
  for (const l of listeners) l();
}

/** Called by `useTrain` whenever the active session changes. `uid` scopes the
 *  cached copy; pass `null` when signed out, which clears the signal. */
export function publishActiveWorkout(
  uid: string | undefined,
  session: { templateName?: string; date?: Date; status?: string; segments?: { start: Date; end?: Date }[] } | null,
): void {
  // A reopened COMPLETED session is an edit of history, not a workout in
  // progress: no dot, no pill, no clock counting from last Tuesday.
  const live = session && session.status !== 'completed' && session.status !== 'paused' ? session : null;
  const next: ActiveWorkoutSignal = live
    ? {
        active: true,
        name: live.templateName ?? null,
        // Active time only: a resumed session's clock does not count the gap.
        startedAt: live.date instanceof Date ? clockStart({ date: live.date, segments: live.segments }).getTime() : null,
        // A set logged mid-rest must not clear the rest the pill is showing.
        restEndsAt: current.active ? current.restEndsAt : null,
      }
    : EMPTY;
  emit(next);
  lastUid = uid;
  writeHint(uid, next);
}

/** Cache `next` under `uid` — skipped when it is what the disk already holds. */
function writeHint(uid: string | undefined, next: ActiveWorkoutSignal): void {
  if (!uid) return;
  const k = keyFor(uid);
  const value = next.active ? JSON.stringify(next) : null;
  if (lastWritten.has(k) && lastWritten.get(k) === value) return;
  lastWritten.set(k, value);
  const write = value != null ? AsyncStorage.setItem(k, value) : AsyncStorage.removeItem(k);
  // A failed write is forgotten, so the next publish tries again rather than
  // believing the disk holds a value it never took.
  void write.catch(() => {
    if (lastWritten.get(k) === value) lastWritten.delete(k);
  });
}

/**
 * The live session's rest deadline, for the pill (null = no rest running).
 * Ignored while no workout is open: a rest cannot outlive its session, and a
 * late call from an unmounting session must not light anything up.
 */
export function publishRestEndsAt(endsAt: number | null): void {
  if (!current.active && endsAt != null) return;
  emit({ ...current, restEndsAt: endsAt });
  if (current.active) writeHint(lastUid, current);
}

/**
 * Drop the in-memory signal on sign-out. Module state outlives the session:
 * without this, an account that signed out mid-workout left the dot lit for
 * whoever signed in next until Train mounted and overwrote it. The uid-scoped
 * AsyncStorage copy is left alone — it is keyed to the account that owns it,
 * and `hydrateActiveWorkout` only ever reads the signed-in uid's key.
 */
export function clearActiveWorkoutSignal(): void {
  lastUid = undefined;
  emit(EMPTY);
}

/** Restore the cached hint at app start, before Train has ever mounted. Never
 *  overwrites a signal `useTrain` has already published — the live value is
 *  always the truth, and a slow disk read must not resurrect a finished
 *  workout. */
export async function hydrateActiveWorkout(uid: string | undefined): Promise<void> {
  if (!uid || current.active) return;
  try {
    const raw = await AsyncStorage.getItem(keyFor(uid));
    if (!raw || current.active) return;
    const parsed = JSON.parse(raw) as ActiveWorkoutSignal;
    if (parsed?.active) {
      lastUid = uid;
      emit({
        active: true,
        name: parsed.name ?? null,
        startedAt: typeof parsed.startedAt === 'number' ? parsed.startedAt : null,
        // A rest that ran out while the app was closed is over.
        restEndsAt: typeof parsed.restEndsAt === 'number' && parsed.restEndsAt > Date.now() ? parsed.restEndsAt : null,
      });
    }
  } catch {
    // Unreadable or malformed cache: no dot. See the module docstring.
  }
}

function subscribe(onChange: () => void): () => void {
  listeners.push(onChange);
  return () => {
    listeners = listeners.filter((l) => l !== onChange);
  };
}

const snapshot = () => current;

/** Read the signal. Returns a stable object while nothing changes. */
export function useActiveWorkout(): ActiveWorkoutSignal {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/** Test seam — resets module state between cases. */
export function __resetActiveWorkoutSignal(): void {
  current = EMPTY;
  listeners = [];
  lastUid = undefined;
  lastWritten.clear();
}
