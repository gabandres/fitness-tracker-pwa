/**
 * "Something was just logged" — the beat Today's hero answers with a brief
 * ring tick (S25 r4 #18, the confirmation moment).
 *
 * Every add surface already ends in ONE place, the add receipt
 * (`useAddReceipt`: sheet save, one-tap quick log, scan, "Add all", repeat
 * yesterday, History's re-log), so that is the one emitter; the hero is the one
 * listener. A module-level signal rather than a context: the receipt and the
 * hero sit in different trees (a sheet, the scan route), and nothing here is
 * state — a missed tick is a missed animation, not a wrong number.
 *
 * Adds only. Edits, deletes and Undo never emit — the moment is for "it
 * landed", and a ring that ticked on a delete would celebrate removing food.
 */

type Listener = () => void;

const listeners = new Set<Listener>();
/** The receipt that last ticked: the diary can show one add's receipt twice
 *  (optimistic, then the honest "saved offline"), and that is still one log. */
let lastKey: string | null = null;

export function emitLogTick(key?: string): void {
  if (key != null) {
    if (key === lastKey) return;
    lastKey = key;
  }
  for (const l of [...listeners]) l();
}

export function subscribeLogTick(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
