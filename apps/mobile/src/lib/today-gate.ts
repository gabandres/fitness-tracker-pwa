/**
 * When Today is allowed to draw numbers. Pure, and a module of its own with NO
 * imports for the same reason `health-errors.ts` is: `useToday` reaches
 * Firestore through `ledger.ts`, so a test cannot reach past the global mock
 * without pulling Firebase's ESM build through a transform jest cannot handle.
 * A rule that decides whether a user is shown someone else's calorie target
 * deserves a seam a test can reach.
 */

/**
 * True while Today must show a spinner rather than a hero.
 *
 * Three inputs, and each clause is a bug that has actually happened here.
 *
 * **`logsReady`** — a server snapshot OR a disk-cache hit. Without the cache
 * half, a cold start offline spins forever: the listener never answers, and the
 * whole point of the cache is that it does not have to.
 *
 * **`profileReady`** — added 2026-08-28. `snapshotArrived` is latched by the
 * LOGS listener alone, so the spinner used to clear while `profile` was still
 * null, and `dailyTargets(null, …)` returns a SEED rather than the user's
 * numbers: measured, `calorieTarget: 1800` and `proteinTarget: 0`. Today
 * therefore painted a hero belonging to nobody and then count-upped to the real
 * target once the profile landed, sweeping the big number through values that
 * were never true. That sweep is what made the clipped `"1,14"` visible at all
 * — and it is the more serious half of that report, because clipping is
 * cosmetic and a wrong calorie target is not.
 *
 * Note the deliberate ASYMMETRY: `profileReady` is satisfied by any answer,
 * including a cache-only one, while `logsReady`'s server half is authoritative.
 * Requiring an authoritative profile would hang a cold-cache offline start
 * forever, which is exactly the trade rejected for logs.
 *
 * **`failed`** — the exit, and it short-circuits BOTH. A failure must end the
 * spinner rather than convert it into a permanent one; Today renders its error
 * line instead. This is why the clause is checked first.
 */
export function isTodayLoading(input: {
  logsReady: boolean;
  profileReady: boolean;
  failed: boolean;
}): boolean {
  if (input.failed) return false;
  return !input.logsReady || !input.profileReady;
}

/**
 * Whether this account has logged a food, ever — as far as Today can tell.
 *
 * Keyed on the log window Today already holds (`subscribeRecentLogs`, the
 * newest `LOG_WINDOW_ROWS` rows of ALL time, not a date range): a food row
 * (`calories > 0`) today, or on any earlier day in it. There is no lifetime
 * "first entry" field on the profile, and none is needed — the window is the
 * newest 400 rows, so for an account to have logged food and show none here it
 * would need 400 newer non-food rows. `null` while the rows are not in yet
 * (`dataReady` false): unknown is neither answer, so no card keyed on it can
 * flash for a returning user while the feed loads.
 */
export function everLoggedFood(input: {
  dataReady: boolean;
  todayEntries: number;
  hasPriorEntries: boolean;
}): boolean | null {
  if (!input.dataReady) return null;
  return input.todayEntries > 0 || input.hasPriorEntries;
}

/**
 * The first-meal card (2026-11-19): only on today, only on an empty day, only
 * for an account that has never logged — and only once that is KNOWN
 * (`everLogged === false`, never `null`).
 */
export function showFirstMealCard(input: {
  isToday: boolean;
  todayEntries: number;
  everLogged: boolean | null;
}): boolean {
  return input.isToday && input.todayEntries === 0 && input.everLogged === false;
}

/**
 * Whether Today wants to ask about meal reminders (2026-11-19: the ask moved
 * here from onboarding, after the first log). It only CLAIMS the Nudge slot;
 * `useTodayNudge` decides whether it gets it. `remindersOn` / `answered` are
 * `null` until their device reads land, and unknown never asks.
 *
 * Exclusive with {@link showFirstMealCard} by construction: this needs
 * `everLogged === true`, that needs `false`.
 *
 * Only once TODAY has a log (S25 r23 TODAY-4): on a fresh morning the card
 * sat under fasting, water, sleep and See trends before anything was eaten,
 * one more thing to read on the emptiest screen of the day.
 */
export function wantsReminderAsk(input: {
  isToday: boolean;
  everLogged: boolean | null;
  remindersOn: boolean | null;
  answered: boolean | null;
  todayEntries: number;
}): boolean {
  return (
    input.isToday &&
    input.todayEntries > 0 &&
    input.everLogged === true &&
    input.remindersOn === false &&
    input.answered === false
  );
}

/** Logged days before a "Not now" on the reminders ask may be asked once more
 *  (retention lever 3, 2026-12-17). */
export const REMINDER_REASK_MIN_DAYS = 3;

/**
 * Whether the reminders ask is still open, from what the device stored for it
 * (`reminderAsk.v1.<uid>`):
 *
 * - nothing → never answered: open.
 * - `later:<day>` → one "Not now", on that day: open again ONCE, on a later
 *   day, from the account's {@link REMINDER_REASK_MIN_DAYS}rd logged day on.
 * - anything else (`'1'`: a yes, an OS answer, a second "Not now", or the
 *   answer stored before 2026-12-17) → closed for good. Existing users who
 *   already decided keep their decision.
 *
 * `undefined` = the read has not landed: unknown never asks.
 */
export function reminderAskOpen(input: {
  stored: string | null | undefined;
  loggedDays: number;
  todayKey: string;
}): boolean | null {
  if (input.stored === undefined) return null;
  if (input.stored === null) return true;
  const m = /^later:(\d{4}-\d{2}-\d{2})$/.exec(input.stored);
  if (!m) return false;
  return input.loggedDays >= REMINDER_REASK_MIN_DAYS && input.todayKey > m[1];
}

/** Whole days with no log, before today, that make an open a "return"
 *  (retention lever 5). Last log Friday, opened Tuesday: 3. */
export const WELCOME_BACK_MISSED_DAYS = 3;

/**
 * The calm "Welcome back. Start with today." card (lever 5): only on an empty
 * today, for an account that HAS logged before, after
 * {@link WELCOME_BACK_MISSED_DAYS}+ whole days without a log
 * (`missedDays`, core `missedDaysBeforeToday`). Once per lapse: `dismissedFor`
 * is the lapse's last logged day the card was last closed for (`undefined`
 * until the device read lands — unknown never shows). It goes by itself with
 * the day's first entry. It never counts or names the missed days.
 */
export function wantsWelcomeBack(input: {
  isToday: boolean;
  todayEntries: number;
  missedDays: number | null;
  lapseKey: string | null;
  dismissedFor: string | null | undefined;
}): boolean {
  return (
    input.isToday &&
    input.todayEntries === 0 &&
    input.missedDays != null &&
    input.missedDays >= WELCOME_BACK_MISSED_DAYS &&
    input.lapseKey != null &&
    input.dismissedFor !== undefined &&
    input.dismissedFor !== input.lapseKey
  );
}

/** The logged-day window the widget ask may appear in (lever 8): from the
 *  2nd logged day, and through the first week in case another card held the
 *  slot on days 2–3. Never after. */
export const WIDGET_ASK_FIRST_DAY = 2;
export const WIDGET_ASK_LAST_DAY = 7;

/**
 * The one-time "Add Ignia to your home screen" card (lever 8): after a log on
 * today, on the account's 2nd–7th logged day, never once seen (`seen`:
 * dismissed or tapped, per device; null until read), and not on a day another
 * retention card was already answered (`otherAnsweredToday`) — one ask a day.
 */
export function wantsWidgetAsk(input: {
  isToday: boolean;
  todayEntries: number;
  loggedDays: number;
  seen: boolean | null;
  otherAnsweredToday: boolean | null;
}): boolean {
  return (
    input.isToday &&
    input.todayEntries > 0 &&
    input.loggedDays >= WIDGET_ASK_FIRST_DAY &&
    input.loggedDays <= WIDGET_ASK_LAST_DAY &&
    input.seen === false &&
    input.otherAnsweredToday === false
  );
}

/** Days after the first measured day the "it's ready" card may still appear
 *  (2026-12-18). Inside a week it is news; after that it is a status the hero
 *  already states, so an account measured before this shipped never sees it. */
export const MEASURED_READY_DAYS = 7;

/**
 * The one-time "Measured maintenance is ready" card: maintenance is measured
 * now (`measured`, from authoritative targets), the first measured day is
 * known and at most {@link MEASURED_READY_DAYS} days ago (`daysAgo`), and the
 * card was never closed on this device for this account (`done`, null until
 * read). Unknown never shows.
 */
export function wantsMeasuredReady(input: {
  isToday: boolean;
  measured: boolean;
  daysAgo: number | null;
  done: boolean | null;
}): boolean {
  return (
    input.isToday &&
    input.measured &&
    input.done === false &&
    input.daysAgo != null &&
    input.daysAgo >= 0 &&
    input.daysAgo <= MEASURED_READY_DAYS
  );
}

/** Days into the week the weekly review may show: Monday (0), and Tuesday
 *  (1) for a week whose Monday went unopened. Never later — by Wednesday "last
 *  week" is old news. */
export const WEEKLY_REVIEW_LAST_DAY = 1;

/**
 * The weekly review's window (2026-12-18): the week's first two days, not
 * closed for the reviewed week (`reviewedWeek`: the week's first day the card
 * was last closed for; undefined until read — unknown never opens), and NOT
 * for someone coming back after a lapse: {@link wantsWelcomeBack} owns that
 * open, and a review of the week they drifted away in is the opposite of its
 * calm (`missedDays` ≥ {@link WELCOME_BACK_MISSED_DAYS}). While open, Today
 * reads the reviewed week; while closed it reads nothing.
 */
export function weeklyReviewOpen(input: {
  isToday: boolean;
  dayOfWeek: number;
  weekFrom: string;
  reviewedWeek: string | null | undefined;
  missedDays: number | null;
}): boolean {
  return (
    input.isToday &&
    input.dayOfWeek >= 0 &&
    input.dayOfWeek <= WEEKLY_REVIEW_LAST_DAY &&
    input.reviewedWeek !== undefined &&
    input.reviewedWeek !== input.weekFrom &&
    !(input.missedDays != null && input.missedDays >= WELCOME_BACK_MISSED_DAYS)
  );
}

/** The card itself: the window is open and the reviewed week has at least one
 *  logged day (`daysLogged`, 0 when there is no review yet). A week with
 *  nothing logged shows nothing — no card that opens on a zero. */
export function wantsWeeklyReview(input: Parameters<typeof weeklyReviewOpen>[0] & { daysLogged: number }): boolean {
  return weeklyReviewOpen(input) && input.daysLogged > 0;
}
