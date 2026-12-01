import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * When the running rest STARTED, kept across a JS restart (S25 r4 TR-5).
 *
 * The rest bar's progress fill is `1 − remaining / total`. After an iOS memory
 * kill, an OTA reload or a relaunch mid-rest, `ActiveSession` re-adopts the
 * countdown the Lock Screen is still showing (`reconcileWithNative`), but
 * native reports only the DEADLINE — so the restored total was the time LEFT,
 * the fill restarted from empty, and at "Rest · 0:18" of a 1:00 rest there was
 * no fill at all. This keeps the one fact native cannot give back: the start.
 *
 * One entry, overwritten by every rest. A stored start is used only for the
 * same session and a deadline it can explain — the one it recorded, or that
 * one moved by the ±30 s buttons (in the app or on the Lock Screen) — so a
 * rest the Lock Screen started on its own never borrows an older start.
 */
export const REST_SPAN_KEY = 'train.restSpan';

export interface RestSpan {
  sessionId: string;
  /** When the rest began, epoch ms. */
  startedAt: number;
  /** Its deadline as last set in the app, epoch ms. */
  endsAt: number;
}

/** The ±30 s step, and how far a deadline may drift from a whole number of them. */
const STEP_MS = 30_000;
const SLACK_MS = 1_500;
/** At most this many ±30 s presses between the record and the restore. */
const MAX_STEPS = 20;

/**
 * The whole length of a restored rest, seconds — the progress track's 100 %.
 * Falls back to the time left (the old behaviour: the fill starts empty) when
 * the stored start does not belong to this rest. Pure; `now` is passed in.
 */
export function restoredRestTotal(span: RestSpan | null, sessionId: string, endsAt: number, now: number): number {
  const left = Math.max(0, Math.round((endsAt - now) / 1000));
  if (!span || span.sessionId !== sessionId) return left;
  if (!(span.startedAt <= now && span.startedAt < endsAt)) return left;
  const drift = endsAt - span.endsAt;
  const steps = Math.round(drift / STEP_MS);
  if (Math.abs(steps) > MAX_STEPS || Math.abs(drift - steps * STEP_MS) > SLACK_MS) return left;
  return Math.max(left, Math.round((endsAt - span.startedAt) / 1000));
}

/** The span last recorded in this JS session — module state, not a ref, so
 *  the session's rest path (reachable from closures built during render)
 *  reads no ref and the React Compiler keeps the screen. */
let current: RestSpan | null = null;

/** Remember the rest that just started. Fire-and-forget: a lost record costs
 *  a fill that restarts empty after a relaunch, nothing more. */
export function recordRestSpan(span: RestSpan): void {
  current = span;
  void AsyncStorage.setItem(REST_SPAN_KEY, JSON.stringify(span)).catch(() => {});
}

/** The running rest's deadline moved (−30 s / +30 s in the app). */
export function moveRestSpanEnd(endsAt: number): void {
  if (current) recordRestSpan({ ...current, endsAt });
}

/** The last recorded rest, or null (none, unreadable, or malformed). */
export async function loadRestSpan(): Promise<RestSpan | null> {
  try {
    const raw = await AsyncStorage.getItem(REST_SPAN_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<RestSpan>;
    return typeof v.sessionId === 'string' && typeof v.startedAt === 'number' && typeof v.endsAt === 'number'
      ? { sessionId: v.sessionId, startedAt: v.startedAt, endsAt: v.endsAt }
      : null;
  } catch {
    return null;
  }
}
