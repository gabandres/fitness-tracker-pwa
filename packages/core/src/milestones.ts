// Milestones — the retrospective record (#108/#109/#110).
// Pure, framework-free, no I/O — the day-summary convention (ADR-0003).

/**
 * ## Why this is called "milestones" and not "achievements"
 *
 * `UX_AUDIT.md` §S12 lists **shame-based gamification** — streak-break
 * punishment, red/green progress — under things this product explicitly does
 * not do, and names four load-bearing positioning words, one of which is *log*:
 * "editorial, adult, **not gamified**". `README.md` sells the app as "not
 * another gamified shame-tracker". ADR-0032 shipped fasting with "no goal, no
 * protocol, no streak" as a deliberate difference from Fastic's Flames and
 * Frosties.
 *
 * That decision was narrowed on 2026-08-29 rather than reversed, and the
 * narrowing is the whole design of this module: **a record of what already
 * happened is permitted; a mechanism that applies forward pressure is not.**
 *
 * ## The line, stated once
 *
 * The pressure in a badge system lives in the FORWARD-LOOKING meter, not in the
 * backward-looking record. Ignia already shows a live streak on Today and on
 * ShareCard, so recording that someone once reached 30 days adds no pressure the
 * running counter does not already create. "Four days to your next badge"
 * manufactures a new one.
 *
 * **So this module cannot express that, structurally.** There is no function
 * here that takes a current value and returns an unearned target, no ordering
 * that implies a ladder to climb, and no export whose name contains `next`,
 * `remaining`, `until`, `progress` or `toGo`. `milestones.test.ts` asserts that
 * over the export surface, so a later "helpful" addition fails the suite rather
 * than passing review. Add a countdown here and the build breaks; that is
 * deliberate, and it is the enforcement `UX_AUDIT.md` asked for in prose and
 * never got.
 *
 * A milestone is also **write-once and never recomputed on read**. `earnedAt` is
 * a fact about a moment. If the streak later breaks the record stands, because a
 * badge that can be taken away is exactly the streak-break punishment the
 * positioning rejects.
 */

/** Every milestone this app can record. Closed union — the archive renders it. */
export type MilestoneKey =
  | 'streak-7'
  | 'streak-14'
  | 'streak-30'
  | 'streak-60'
  | 'streak-100'
  | 'first-scan'
  | 'first-workout'
  | 'first-fast'
  | 'first-weigh-in'
  | 'meals-100'
  | 'goal-reached'
  | 'first-measured';

/**
 * Milestones that are DERIVED on every read and never written to
 * `users/{uid}/milestones` (2026-12-18).
 *
 * `first-measured` — the first day maintenance came from the user's own logs
 * and weigh-ins rather than the formula — already has a dated record: the
 * daily target history (`users/{uid}/dailyTargets/{dateKey}`) stores
 * `maintenanceSource` for every day Today planned, so the first
 * `'measured'` record IS the milestone. Storing a second copy would need a
 * `firestore.rules` change (`isMilestoneKey` enumerates the stored keys) for a
 * fact the account already holds, so readers merge it in with
 * {@link firstMeasuredDay} instead. Like every derived milestone its date is
 * when Ignia noticed (the first day Today planned on a measured number), so
 * the archive says "Recorded", never "Achieved on".
 *
 * Nothing may pass one of these to a milestone WRITE: the rules would deny
 * it, and a denied write is swallowed, so the mistake would be silent.
 */
export const DERIVED_MILESTONES: readonly MilestoneKey[] = ['first-measured'];

/** The first day the target history says maintenance was MEASURED, or null.
 *  Records may arrive in any order; a record without a source says nothing. */
export function firstMeasuredDay(
  records: Iterable<{ date: string; maintenanceSource?: 'measured' | 'formula' | 'seed' | null }>,
): string | null {
  let first: string | null = null;
  for (const r of records) {
    if (r.maintenanceSource === 'measured' && (first == null || r.date < first)) first = r.date;
  }
  return first;
}

/**
 * Consecutive-day thresholds, ascending.
 *
 * Ascending order is for *reading* the earned set back in the order it was
 * earned. It is deliberately NOT exposed alongside any "current streak" value —
 * pairing the two is how a ladder gets rendered.
 */
export const STREAK_MILESTONES = [7, 14, 30, 60, 100] as const;

/** Meals logged before `meals-100` is recorded. */
export const MEALS_MILESTONE = 100;

/**
 * Minimum weigh-ins behind the trend before `goal-reached` may be recorded.
 *
 * This, not provenance, is the primary defence against a fabricated award. A
 * single stray import has already been observed to move this project's numbers
 * hard — one 158 lb reading on the demo account dropped measured maintenance
 * from 2,741 to 1,619 kcal and clamped the target to the floor
 * (`CLAUDE.local.md`). A trend over five readings does not cross a goal line on
 * one bad sample; a latest-reading check does.
 */
export const GOAL_MIN_READINGS = 5;

/**
 * The archive's display order: streaks ascending, then the firsts in the order
 * a real account tends to hit them, then the goal.
 *
 * Only EARNED entries are ever rendered from this (#110 decision). Rendering the
 * unearned remainder is the progress meter this module exists to prevent, in the
 * shape of a list.
 */
export const MILESTONE_ORDER: readonly MilestoneKey[] = [
  'first-weigh-in',
  'first-scan',
  'first-workout',
  'first-fast',
  'streak-7',
  'streak-14',
  'first-measured',
  'meals-100',
  'streak-30',
  'streak-60',
  'streak-100',
  'goal-reached',
];

/** Streak thresholds this streak length has passed. Never what is coming. */
export function streakMilestonesReached(streak: number): MilestoneKey[] {
  if (!Number.isFinite(streak) || streak <= 0) return [];
  return STREAK_MILESTONES.filter((n) => streak >= n).map((n) => `streak-${n}` as MilestoneKey);
}

/** What `goalReached` needs to answer honestly. Every field may be absent. */
export interface GoalEvidence {
  /** `'maintain'` can never award — there is no line to cross. */
  goalDirection?: 'lose' | 'gain' | 'maintain' | null;
  targetWeightLbs?: number | null;
  /**
   * The least-squares TREND weight, in pounds — never a single reading. The
   * caller already computes this for the Body hero.
   */
  trendWeightLb?: number | null;
  /** How many weigh-ins the trend was fitted over. */
  readingCount?: number | null;
  /**
   * How many of those the user entered by hand. Secondary to the trend, but a
   * record built entirely from passive imports is a record of the phone's
   * behaviour rather than the person's.
   */
  manualReadingCount?: number | null;
}

/**
 * Has the user reached the goal weight they set for themselves?
 *
 * ## Why this is the ONLY body milestone
 *
 * The other two candidates were dropped on 2026-08-29. "First 5 lb" is a
 * *magnitude* award — the eating-disorder-adjacent half, and the one a stray
 * import can fabricate. "Four weeks on target" is adherence pressure wearing a
 * badge. Goal-reached is neither: the number is one the user chose, so recording
 * that they arrived at it is descriptive rather than prescriptive.
 *
 * ## The direction is read, never assumed
 *
 * `CutPace` is unsigned and every consumer subtracted it, so a "gain" user was
 * handed a deficit once the estimator took over (UX_AUDIT F7). A milestone built
 * on the same assumption congratulates a bulking user for losing weight. Both
 * directions are asserted in the tests, because a mis-fire here is silent in
 * BOTH — a wrongly-withheld award looks identical to a user who has not arrived.
 */
export function goalTrendCrossed(ev: GoalEvidence): boolean {
  const { goalDirection, targetWeightLbs, trendWeightLb } = ev;

  // Maintain has no line to cross, and an absent direction is not a licence to
  // guess one from the numbers.
  if (goalDirection !== 'lose' && goalDirection !== 'gain') return false;
  if (typeof targetWeightLbs !== 'number' || !Number.isFinite(targetWeightLbs)) return false;
  if (typeof trendWeightLb !== 'number' || !Number.isFinite(trendWeightLb)) return false;

  const readings = ev.readingCount ?? 0;
  if (readings < GOAL_MIN_READINGS) return false;

  return goalDirection === 'lose'
    ? trendWeightLb <= targetWeightLbs
    : trendWeightLb >= targetWeightLbs;
}

/**
 * The same fact, plus evidence that the person put the numbers there.
 *
 * ## Why this is separate from {@link goalTrendCrossed}, and must stay separate
 *
 * `users/{uid}/dailyWeights/{dateKey}` is `{ weight }` with **no `source`** — a
 * hand-typed weigh-in and one auto-imported from Apple Health or Health Connect
 * are byte-identical documents. So on today's schema this predicate cannot be
 * satisfied by an app that imports weight, and that is the correct outcome
 * rather than a bug to route around: `useHealthAutoImport` re-imports on every
 * foreground, and one stray 158 lb reading has already moved this project's
 * measured maintenance from 2,741 to 1,619 kcal.
 *
 * **`goalTrendCrossed` is therefore what a UI asks a question with, and this is
 * what an automatic writer would have to satisfy.** The split exists so that a
 * later automatic path cannot quietly acquire the loose test: anything awarding
 * `goal-reached` without a human in the loop must call THIS one.
 */
export function goalReached(ev: GoalEvidence): boolean {
  return goalTrendCrossed(ev) && (ev.manualReadingCount ?? 0) >= 1;
}

/**
 * The candidates not already on record.
 *
 * Call sites write with the milestone key as the DOCUMENT ID, so a duplicate
 * attempt is an idempotent overwrite rather than a second badge; this exists so
 * the common case issues no write at all, and so the celebration fires once.
 */
export function newlyEarned(
  earned: Iterable<MilestoneKey | string>,
  candidates: readonly MilestoneKey[],
): MilestoneKey[] {
  const have = new Set<string>(earned);
  return candidates.filter((k) => !have.has(k));
}

/** What {@link freshToday} needs to tell a milestone that HAPPENED today from
 *  one that was only RECORDED today. */
export interface FreshTodayEvidence {
  /** Current consecutive-day streak. */
  streak: number;
  /** A weigh-in exists on a day before today. */
  weighedInBeforeToday: boolean;
}

/**
 * Of the milestones recorded today, the ones that happened today — what Today's
 * note may announce (S25 r2 TODAY-1).
 *
 * Recording is evaluated where the evidence is (`useMilestones`), so an account
 * whose record starts empty — a restore, a new milestone kind, a seeded demo —
 * records its whole past in one pass on its next open. The archive is right to
 * keep those (it says "Recorded", never "Achieved on"); Today announcing
 * "First weigh-in" to someone who has weighed in for three weeks is not.
 *
 * A key is stale when its own evidence predates today — `streak-N` with the
 * streak already past N, `first-weigh-in` with an earlier weigh-in — and so is
 * every key recorded in the SAME pass as a stale one (within
 * {@link SAME_PASS_MS}): the probes behind `first-fast`/`first-workout` carry
 * no date, and a key written beside a proven backfill is one. Never adds a key;
 * an unknown case stays shown.
 */
export function freshToday(
  todays: readonly { key: MilestoneKey; at: Date }[],
  ev: FreshTodayEvidence,
): MilestoneKey[] {
  const staleOwn = (k: MilestoneKey): boolean => {
    if (k.startsWith('streak-')) return ev.streak > Number(k.slice('streak-'.length));
    if (k === 'first-weigh-in') return ev.weighedInBeforeToday;
    return false;
  };
  const staleAt = todays.filter((m) => staleOwn(m.key)).map((m) => m.at.getTime());
  return todays
    .filter((m) => !staleOwn(m.key) && !staleAt.some((t) => Math.abs(t - m.at.getTime()) <= SAME_PASS_MS))
    .map((m) => m.key);
}

/** Keys written within this of each other came from one evaluation pass. */
export const SAME_PASS_MS = 60_000;

/** Earned keys in archive order. Unearned keys are never returned. */
export function sortMilestones(earned: Iterable<MilestoneKey | string>): MilestoneKey[] {
  const have = new Set<string>(earned);
  return MILESTONE_ORDER.filter((k) => have.has(k));
}
