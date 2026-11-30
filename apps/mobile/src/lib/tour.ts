import { useEffect, useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

// The guided tour's "have they seen it" flag.
//
// ## Why this exists at all
//
// A real user asked for it: *"she needs some kind of tutorial or something.
// Like a walkthrough of the app"* (UX_AUDIT, F0, 2026-08-22). The app has never
// explained itself — it is learnable only by tapping at it, which serves the
// people who learn that way and nobody else. GenderMag (Burnett et al.) calls
// that split LEARNING STYLE, tinkering vs process-oriented, and it is one of
// five problem-solving facets whose individual differences cluster by gender.
//
// The load-bearing consequence is what it does NOT license: those are
// statistical clusters, not rules about individuals, so this is a path anyone
// can take and there is no gender branch anywhere in it.
//
// ## Why AsyncStorage and not the profile
//
// Device-local is the right shape and the cheaper one. A Firestore field would
// need a `firestore.rules` change deployed before any client could write it
// (the profile is validated with `keys().hasOnly`), and it would buy only
// cross-device suppression of a screen the user can dismiss in one tap. The
// precedent is already here: `appUpdate.dismissed` in `app-update.ts`.
//
// The cost is honest and small: a new device shows the tour once more. For a
// tour, being offered again on a new phone is closer to right than wrong.

const SEEN_KEY = 'tour.seen';

// ## The tour no longer opens by itself (UX review S25 FR-5)
//
// Until S25 the tab layout pushed the tour onto Today the moment the first-log
// sheet closed: six cards between a stranger and the number they had just
// changed. It is now OFFERED, never pushed: Today carries a one-line "How
// Ignia works" card (`HowIgniaWorksCard`) for anyone who has logged food and
// not yet been through or dismissed the tour, and Settings → How Ignia works
// replays it. Opening, finishing, skipping and dismissing the card all set
// the same seen flag. The existing users who asked for a tour (the reason
// the auto-open reached everyone, not only new accounts) meet the card too.

// ## The hold (retention lever 1, 2026-09-02)
//
// Onboarding ends by offering a first log, and its CTA lands on Today with the
// add sheet already open. `holdTour()` is set by that CTA and `releaseTour()`
// by the sheet closing (logged or dismissed). Nothing opens the tour on its
// own any more, but What's New still waits on the hold (`whatsNew.ts`), so it
// cannot open over the first-log sheet either. In-memory on purpose: a hold
// that outlived the process would silence What's New forever.

let held = false;
const listeners = new Set<() => void>();

function emit(): void {
  for (const l of listeners) l();
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function holdTour(): void {
  held = true;
  emit();
}

export function releaseTour(): void {
  if (!held) return;
  held = false;
  emit();
}

/** For the layout's What's New hook: re-renders on hold/release. */
export function useTourHeld(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => held,
    () => held,
  );
}

// The seen flag as the screens see it: `null` until storage answers, then the
// stored value, flipped to true the moment anything marks it — so the Today
// card leaves as the tour is finished or the card is dismissed, without a
// re-read on focus.
let seenCache: boolean | null = null;

/** Has the user finished or skipped the tour on this device? `false` on any
 *  storage error — the tour is cheap to offer and a lost flag must not become a
 *  crash. */
export async function loadTourSeen(): Promise<boolean> {
  try {
    const seen = (await AsyncStorage.getItem(SEEN_KEY)) === '1';
    // Never downgrade: a mark that landed while this read was in flight wins.
    if (seenCache !== true) {
      seenCache = seen;
      emit();
    }
    return seenCache;
  } catch {
    return false;
  }
}

/** Record that the tour is done. Called on the last step, on Skip, and when
 *  Today's "How Ignia works" card is dismissed — each is a decision, and
 *  re-offering it would punish it. */
export async function markTourSeen(): Promise<void> {
  seenCache = true;
  emit();
  try {
    await AsyncStorage.setItem(SEEN_KEY, '1');
  } catch {
    // Storage unavailable. The card reappears next launch, which is a nuisance
    // rather than a fault; there is nothing useful to do about it here.
  }
}

/** The seen flag for a component: `null` while it loads. Reads storage on
 *  first use and re-renders when the tour is marked seen. */
export function useTourSeen(): boolean | null {
  const seen = useSyncExternalStore(subscribe, readSeen, readSeen);
  useEffect(() => {
    if (seenCache === null) void loadTourSeen();
  }, []);
  return seen;
}

function readSeen(): boolean | null {
  return seenCache;
}

/** Test seam: forget the cached flag. */
export function resetTourSeenForTest(): void {
  seenCache = null;
}

/**
 * Should Today offer the tour — the one-line "How Ignia works" card?
 *
 * Pure, because both ways it can go wrong are judgement calls:
 *
 *  - offering it before there is anything to explain. A new account's Today
 *    already has one card (the first meal); the tour waits for the first log,
 *    which is when the numbers on Today start to mean something.
 *  - never reaching the EXISTING users, who are the ones who asked for it. The
 *    rule reads the device flag, not the account's age, so it does.
 *
 * @param seen        the stored flag; `null` while it is still loading
 * @param isToday     Today is showing today (not a past day)
 * @param everLogged  `everLoggedFood` — `null` while the logs load
 */
export function shouldOfferTour(args: {
  seen: boolean | null;
  isToday: boolean;
  everLogged: boolean | null;
  /** Distinct days with food. Optional so an older caller compiles. */
  loggedDays?: number;
}): boolean {
  const { seen, isToday, everLogged, loggedDays = 0 } = args;
  // Still reading storage. Never guess: guessing false hides the offer from
  // the people it exists for, and guessing true flashes it at everyone else.
  if (seen !== false) return false;
  // A user with a few days logged has found their way (S25 r2 TODAY-1): the
  // card sat between the hero and the meals on a 21-day account. The tour
  // stays replayable from Settings (`settings-tour`).
  if (loggedDays >= TOUR_OFFER_MAX_DAYS) return false;
  return isToday && everLogged === true;
}

/** Days logged after which Today stops offering the tour. */
export const TOUR_OFFER_MAX_DAYS = 3;
