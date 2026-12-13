/**
 * Branded string type for local-timezone YYYY-MM-DD date keys.
 * Prevents accidentally passing UTC-derived strings (e.g. toISOString().slice(0,10))
 * where a local date key is expected. Use calendarDateKey() to create one.
 */
export type DateKey = string & { readonly __brand: 'DateKey' };

/**
 * The CALENDAR date of `d`, as YYYY-MM-DD in the user's LOCAL timezone.
 *
 * Do NOT use `toISOString().slice(0,10)` — that returns the UTC date, which
 * lands entries on the wrong day for everyone west or east of UTC.
 *
 * ## This is not always the day the user means (ADR-0030)
 *
 * This function was called `localDateKey` until 2026-08-25 and was reached in
 * ~155 places, which made "the calendar date" and "the user's day" the same
 * answer by default and configurable nowhere. They are not the same answer: a
 * meal logged at 00:30 belongs to the night before for most people, and the
 * measured TDEE estimator fits per-day intake against a weight trend, so
 * mis-bucketing one late meal makes one day read under-eaten and the next
 * over-eaten — a sawtooth in the estimator's input that cannot be told apart
 * from real behaviour.
 *
 * The rename exists so that no call site can pick between the two by accident.
 * Use {@link dayKeyAt} — never this — whenever the answer means "which of the
 * user's days does this instant belong to".
 *
 * **The rule, and it is mechanical:** this is correct only when `d` was
 * *synthesized* from a key that is already settled — `parseYmd(key)`, or
 * `addDays` off one. When `d` is a real wall-clock instant (`new Date()`, a
 * log's `date`, a HealthKit sample's `endDate`, a Firestore timestamp), the
 * answer is {@link dayKeyAt} and this function is a latent bug.
 */
export function calendarDateKey(d: Date): DateKey {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` as DateKey;
}

/** Add `n` days to a date. Uses date arithmetic so DST transitions don't drift. */
export function addDays(d: Date, n: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

/**
 * Parse a YYYY-MM-DD key into a local-midnight Date. A missing month or day
 * defaults to 1 (`'2026-02'` is Feb 1).
 *
 * A key naming a day that does not exist — `'2026-02-30'`, `'2026-13-01'` —
 * is an **Invalid Date** (`getTime()` is NaN), the same contract garbage like
 * `'foo'` always had. The `Date` constructor used to roll it over silently, so
 * Feb 30 became March 2 and a bad key landed on a real, different day.
 */
export function parseYmd(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  const month = (m ?? 1) - 1;
  const dayOfMonth = d ?? 1;
  const date = new Date(y, month, dayOfMonth);
  // Rolled over (or NaN in): the fields read back differently from the input.
  return date.getMonth() === month && date.getDate() === dayOfMonth ? date : new Date(Number.NaN);
}

/** First day of the calendar month for `d` (local midnight). */
export function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

/**
 * 6×7 (42-cell) Sunday-first grid covering the month containing `d`.
 * Cells outside the month carry `inMonth: false`. Useful for calendar UIs.
 */
export function monthGrid(d: Date, weekStartsOn: 0 | 1 = 0): { date: Date; inMonth: boolean; key: DateKey }[] {
  const first = startOfMonth(d);
  const start = addDays(first, -((first.getDay() - weekStartsOn + 7) % 7));
  const cells: { date: Date; inMonth: boolean; key: DateKey }[] = [];
  for (let i = 0; i < 42; i++) {
    const date = addDays(start, i);
    cells.push({ date, inMonth: date.getMonth() === d.getMonth(), key: calendarDateKey(date) });
  }
  return cells;
}

/**
 * `weekStartsOn` (both grids): 0 Sunday (the default), 1 Monday — History
 * passes 1 so its rows are the weekly budget's ISO week (UX r2 U-WALK-3-2).
 *
 * The last `weeks` Sunday-first weeks ending with the week that holds `today`
 * (S25 r5 HIST-1) — History's opening view. On the 1st of a month the month
 * grid was a row of past days over five rows of future ones; this is the
 * recent past, always. Same cell shape as {@link monthGrid}; `inMonth` here
 * means "not after today", so the trailing days of this week draw dimmed.
 */
export function recentWeeksGrid(today: Date, weeks = 5, weekStartsOn: 0 | 1 = 0): { date: Date; inMonth: boolean; key: DateKey }[] {
  const day = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const start = addDays(day, -((day.getDay() - weekStartsOn + 7) % 7) - 7 * (weeks - 1));
  const cells: { date: Date; inMonth: boolean; key: DateKey }[] = [];
  for (let i = 0; i < weeks * 7; i++) {
    const date = addDays(start, i);
    cells.push({ date, inMonth: date.getTime() <= day.getTime(), key: calendarDateKey(date) });
  }
  return cells;
}
