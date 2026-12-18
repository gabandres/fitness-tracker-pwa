/**
 * Sanity bands for the four Mifflin-St Jeor profile inputs.
 *
 * They existed as bare literals in three places that had to agree and had no
 * way to say so: `firestore.rules` (`heightIn >= 40 && <= 96`, the age band),
 * the Refine-targets screen's `heightValid` / `ageValid`, and — as
 * of F1/F2 — the onboarding body step, which collects the same four fields at
 * first run. A client band looser than the rules band is a write the server
 * silently rejects; a tighter one is a value the user cannot enter for no
 * stated reason. Naming them once is what keeps the two ends honest.
 *
 * `firestore.rules` cannot import TypeScript, so it still spells the numbers
 * out. `functions/test/rules/firestore-rules.spec.ts` is where that copy is pinned.
 *
 * Bands are typo filters, not fitness judgements: 40 in / 96 in spans a small
 * teenager to the tallest adult on record. The minimum age is the exception:
 * it is policy, and it has two numbers (below).
 */

/** Total height in inches. */
export const HEIGHT_IN_MIN = 40;
export const HEIGHT_IN_MAX = 96;
/** Years. The app's minimum age since 2026-12-18, for any age being SET. */
export const AGE_MIN = 16;
/** The minimum until 2026-12-18. A profile that already stores 13-15 keeps it
 *  and stays writable; nobody can enter one any more. */
export const AGE_STORED_MIN = 13;
export const AGE_MAX = 120;

export function isPlausibleHeightIn(value: number | null | undefined): value is number {
  return value != null && Number.isFinite(value) && value >= HEIGHT_IN_MIN && value <= HEIGHT_IN_MAX;
}

/** An age a profile may HOLD, old accounts included: what the formula takes. */
export function isPlausibleAge(value: number | null | undefined): value is number {
  return value != null && Number.isFinite(value) && value >= AGE_STORED_MIN && value <= AGE_MAX;
}

/** An age a form may SAVE: 16 or more, or the one already stored, unchanged.
 *  The same rule `firestore.rules` applies to the write. */
export function isAllowedAgeEntry(value: number | null | undefined, stored?: number | null): value is number {
  return isPlausibleAge(value) && (value >= AGE_MIN || value === stored);
}
