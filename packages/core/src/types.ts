/**
 * Shared domain types — the Date-typed shapes that cross the ledger seam
 * and are consumed by UI / derivations in BOTH the Angular PWA and the
 * Expo app. Stored-doc shapes (Firestore `Timestamp`-typed) are NOT here;
 * they stay per-frontend next to the SDK that owns `Timestamp`.
 *
 * Source of truth: `@macrolog/core`. The Angular app re-exports these from
 * `services/firebase.service.ts` so existing imports keep working.
 */
import type { DayBoundary } from './day-boundary';
import type { GoalDirection } from './macro-heuristic';
import type { TravelPeriod } from './travel';

/** Whether the daily targets come from the estimator or from numbers the user
 *  typed. See `Profile.targetMode` for why this is explicit rather than
 *  inferred from whether a manual value happens to be present. */
export type TargetMode = 'auto' | 'custom';
import type { UnitSystem } from './unit-system';

// ─── Log types ──────────────────────────────────────────────────
// Note: `liftCompleted` and `cardioCompleted` are legacy fields kept
// for reading historic docs. New writes only set `exerciseCompleted`.

/** Diary slot. Absent on legacy rows — those render in an "other"
 *  bucket, never silently reassigned to a slot. */
export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export const MEAL_TYPES: readonly MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];

/**
 * How a log row got its numbers — provenance, written once at creation.
 *
 * ## Why absence is the normal case, and means nothing
 *
 * Only the photo-scan path writes this. A typed meal, a barcode capture, a
 * preset, a quick-add and every row written before 2026-09-03 carry no `source`
 * at all — so this field answers "was this photo-scanned?" and nothing else.
 * Reading absence as "hand-typed" would be wrong for every historic row.
 *
 * ## The naming footgun, and why it is now the compiler's problem
 *
 * EIGHT unrelated domain axes are spelled `source` — this one, {@link FoodSource}
 * on a `CustomFood`, `CardioSource`, `FoodDbSource`, `FastSource`,
 * `SleepSource`, `ScannedItemSource` and `TdeeResult['source']`. They are not
 * interchangeable and they are no longer guarded by prose: each is a named
 * alias over a disjoint literal set, so crossing them is TS2322, and
 * `./source-axes` pins the disjointness so widening one into another's
 * vocabulary fails the build. `source-axes.test.ts` asserts the crossings do
 * not compile. Read that file before adding a ninth axis or a new member here.
 *
 * `'photo'` is one member today, deliberately — a value nothing writes is
 * speculative, and adding one later is a `firestore.rules` deploy that must
 * land before any client writes it.
 */
export type LogSource = 'photo';

/**
 * How trustworthy a row's NUMBERS are, as opposed to where they came from
 * ({@link LogSource}). `'eyeballed'` = sized by eye with no label, scale or
 * database behind it — the travel-mode "Eyeballed meal" (2026-10-26). Absent
 * on every other row, which means "as good as the source it came from", not
 * "measured". Exported as the `estimateQuality` column.
 */
export type EstimateQuality = 'eyeballed';

export interface DailyLog {
  id?: string;
  weight?: number;
  calories: number;
  date: Date;
  protein?: number;
  carbs?: number;
  fat?: number;
  exerciseCompleted?: boolean;
  liftCompleted?: boolean;
  cardioCompleted?: boolean;
  mealLabel?: string;
  mealType?: MealType;
  /** Provenance, when there is any. See {@link LogSource}. */
  source?: LogSource;
  /** Free text the user attached ("weighed", "logged high"). At most
   *  {@link LOG_NOTE_MAX} characters; absent when there is none. */
  note?: string;
  /** The weight eaten, in grams, that the row's numbers describe — set when
   *  the food was picked at a known weight (search, scan, My Foods) and its
   *  numbers were not hand-edited away from it. With it an edit can re-weigh
   *  the row ("it was 180 g, not 150") from the row's own numbers. Absent on
   *  typed meals and on rows older than 2026-10-07. At most
   *  {@link LOG_GRAMS_MAX}. */
  grams?: number;
  /** When the row was CREATED, as opposed to `date`, the time the food was
   *  eaten. Only a tie-break: rows sharing a minute list in the order they were
   *  logged ({@link compareLogsOldestFirst}). Absent on rows older than
   *  2026-10-04 and on rows written by builds that predate it. */
  createdAt?: Date;
  /** See {@link EstimateQuality}. Absent on every row not eyeballed. */
  estimateQuality?: EstimateQuality;
  /** An eyeballed meal the user built protein-first (the plate started from
   *  its protein). A flag the user sets, kept for the export. */
  proteinFirst?: boolean;
}

/** Longest note a log row may carry — `isValidLog` in firestore.rules says the same. */
export const LOG_NOTE_MAX = 500;

/** Heaviest gram weight a log row may carry (5 kg of anything is a typo) —
 *  `isValidLog` in firestore.rules says the same. */
export const LOG_GRAMS_MAX = 5000;

/** Longest `mealLabel` a log row may carry — `isValidLog` caps it at 100.
 *  619 bundled food names are longer, and an uncapped one was rejected by the
 *  rules, parked as "saved offline" and lost at the queue's TTL (S20). */
export const LOG_LABEL_MAX = 100;

/** A meal label as stored: trimmed and capped at {@link LOG_LABEL_MAX}
 *  characters, ending in an ellipsis when cut. Cut on code points so an emoji
 *  is never split in half. Absent rather than empty. */
export function cleanLogLabel(label: string | undefined): string | undefined {
  const t = label?.trim();
  if (!t) return undefined;
  const chars = Array.from(t);
  return chars.length <= LOG_LABEL_MAX ? t : `${chars.slice(0, LOG_LABEL_MAX - 1).join('').trimEnd()}…`;
}

/** Shape passed to addLog / updateLog — the fields the user submits. */
export interface LogEntry {
  weight?: number;
  calories: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  exerciseCompleted?: boolean;
  mealLabel?: string;
  mealType?: MealType;
  timestamp?: Date; // for undo-restore at original time
  /** Set only by the photo-scan path. See {@link LogSource}. */
  source?: LogSource;
  /** See {@link DailyLog.note}. On an EDIT, absent means "no note" and clears
   *  a stored one — the entry sheet always passes the field. */
  note?: string;
  /** See {@link DailyLog.grams}. On an EDIT, absent clears a stored weight,
   *  as {@link note} does — every edit path passes a whole entry (the sheet's,
   *  or `entryFromLog` for undo and move), and a weight that no longer
   *  describes the numbers must not survive the edit that changed them. */
  grams?: number;
  /** Creation instant to keep — passed only by undo-restore, so a restored
   *  row returns to its old place among same-minute rows. New rows are
   *  stamped by the serializer. */
  createdAt?: Date;
  /** See {@link DailyLog.estimateQuality}. Kept across an edit, like
   *  `source`: the numbers were still sized by eye. */
  estimateQuality?: EstimateQuality;
  /** See {@link DailyLog.proteinFirst}. */
  proteinFirst?: boolean;
}

// ─── Measurement types ──────────────────────────────────────────
export type BodyFatMethod = 'dxa' | 'other';
export const BODY_FAT_METHODS: readonly BodyFatMethod[] = ['dxa', 'other'];

export interface Measurement {
  id?: string;
  waist?: number;
  chest?: number;
  bicep?: number;
  hip?: number;
  /** Neck circumference (inches) — added 2026-06 for the Navy body-fat
   *  estimate. Optional; older rows lack it. */
  neck?: number;
  /** A body-fat % the user MEASURED (DXA, or another method), as opposed to
   *  the Navy estimate the app derives from the tapes. Added 2026-10-03
   *  (ADR-0043): a composition point outranks the tape estimate on its day.
   *  Always paired with {@link bodyFatMethod}. */
  bodyFatPct?: number;
  /** How {@link bodyFatPct} was measured. `dxa` carries ~1 %BF error on a
   *  change; `other` (smart scale, calipers, BIA…) is treated as no better
   *  than the tape method. */
  bodyFatMethod?: BodyFatMethod;
  date: Date;
}

// ─── Report types ───────────────────────────────────────────────
export interface WeeklyReport {
  id?: string;
  markdown: string;
  generatedAt: Date;
}

// ─── Preset types ───────────────────────────────────────────────
export interface MealPreset {
  id?: string;
  name: string;
  calories: number;
  protein?: number;
  carbs?: number;
  fat?: number;
}

// ─── Custom food library types (ADR-0013) ──────────────────────
/** How a CustomFood entered the library. Drives provenance UI and tracks
 *  which resolution path produced it.
 *
 *  One of the eight `source` axes (`./source-axes`). It shares the literal
 *  `'manual'` with `CardioSource`, `FastSource` and `SleepSource` and nothing
 *  else — that single word is the whole residual overlap, and it means the same
 *  thing on all four: a human typed it. */
export type FoodSource = 'barcode' | 'label' | 'text' | 'manual';

/** Serving unit for a CustomFood. Grams-first: mass units are exact;
 *  volume/count units are display conveniences the user defines. */
export type ServingUnit = 'g' | 'ml' | 'oz' | 'piece' | 'serving';
export const SERVING_UNITS: readonly ServingUnit[] = ['g', 'ml', 'oz', 'piece', 'serving'];

/**
 * A user-saved, *portionable* food — the My Foods library
 * ([ADR-0013](../../../docs/adr/0013-food-resolution-my-foods-library.md)).
 * Stored at `users/{uid}/customFoods`. Macros are per **one serving** as
 * defined by `servingSize` + `servingUnit`; logging multiplies by the eaten
 * quantity and writes a macro **snapshot** into the `DailyLog` (never a
 * reference-link, so editing the food doesn't rewrite history). USDA whole
 * foods normalize as `{ servingSize: 100, servingUnit: 'g' }`.
 *
 * Distinct from {@link MealPreset}: a preset is a minimal, free-capped
 * quick-add; a CustomFood carries brand/barcode/serving/source and is not
 * capped.
 */
export interface CustomFood {
  id?: string;
  name: string;
  brand?: string;
  /** GTIN/EAN/UPC, when the food came from a scan. Enables next-scan
   *  auto-match against the user's own library. */
  barcode?: string;
  /** Size of one serving, expressed in `servingUnit` (grams-first). */
  servingSize: number;
  servingUnit: ServingUnit;
  // Macros for ONE serving.
  calories: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  source: FoodSource;
  createdAt: Date;
}

// ─── Profile types ──────────────────────────────────────────────
export type Sex = 'male' | 'female';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';
/** Target weekly weight-change pace in lb/week. Continuous (slider) in
 *  [0, 2]; 0 = maintenance. Persisted to 0.1 precision via {@link clampCutPace}.
 *  (Was a discrete 0|0.5|1|1.5|2 union; widened so a lean cut can sit at,
 *  e.g., 0.9 lb/wk instead of being forced to a coarse 0.5/1.0 step.) */
export type CutPace = number;

/** Clamp a raw pace to the storable band and round to 0.1 lb/wk. */
export function clampCutPace(lbPerWeek: number): CutPace {
  if (!Number.isFinite(lbPerWeek)) return 1.0;
  return Math.max(0, Math.min(2, Math.round(lbPerWeek * 10) / 10));
}

/** v2 2-question onboarding submission. Heuristic targets are computed
 *  by the caller (component) and persisted as manualCaloriesTarget /
 *  manualProteinTarget so the FitnessStore overrides TDEE-based math.
 *  targetWeightLbs is required for lose/gain, omitted for maintain. */
export interface OnboardingV2Submission {
  weightLbs: number;
  goalDirection: GoalDirection;
  targetWeightLbs?: number;
  manualCaloriesTarget: number;
  manualProteinTarget: number;
  /** `'custom'` when the user EDITED either number on the plan step rather
   *  than accepting what was computed for them. Omitted ⇒ `'auto'`, which is
   *  the unchanged behaviour: the two values above act as a seed until the
   *  estimator has data. */
  targetMode?: TargetMode;
  /**
   * The four Mifflin-St Jeor inputs, collected by onboarding's body + activity
   * steps since UX_AUDIT F1/F2 — `computeKcal` alone was biased by sex by up
   * to 27%, and the app collected the right inputs only in Settings → Refine
   * targets, where a new user never goes.
   *
   * **All five travel together or none does.** `firestore.rules` validates
   * them as a group (the strict branch fires as soon as `heightIn` is
   * present), `toProfileFields` needs all four plus a pace before the formula
   * path will run at all, and the steps are skippable — so a partial set is
   * not a state either the server or the target chain can represent.
   * {@link toOnboardingV2Patch} drops the whole set rather than write half.
   */
  sex?: Sex;
  heightIn?: number;
  age?: number;
  activityLevel?: ActivityLevel;
  /** Onboarding has no pace control; the caller derives this from the goal
   *  direction and any stored value — see `onboardingPace`. Required for the
   *  four above to be written. */
  targetPaceLbsPerWeek?: CutPace;
  /**
   * True when an already-completed profile is re-running the wizard —
   * Settings → "Redo setup" pushes `/onboarding`, so this is a target EDIT by
   * an established user, not a first run.
   *
   * It exists because the two cases need different writes. For a new account
   * the computed `manualCaloriesTarget`/`manualProteinTarget` are a good SEED:
   * `calculateTdee` has nothing to measure yet and the alternative is a
   * hardcoded 2,450. For an established account they are a heuristic derived
   * from one weigh-in, and under `targetMode: 'auto'` a stored manual value
   * OUTRANKS the measured estimator whenever it is not `reliable` (the third
   * branch of `dailyTargets`) — so re-running onboarding silently replaced a
   * measured target with a worse guess. Observed 2026-09-04 on the owner's
   * account: 1,905 → 2,080 kcal, with no screen ever saying so.
   *
   * {@link toOnboardingV2Patch} is what acts on it, and only for an `'auto'`
   * redo — a redo that EDITED either number is `'custom'` and those digits are
   * the user's own, so they are still written.
   */
  isRedo?: boolean;
  /**
   * Which of the two plan numbers the user actually CHANGED on a redo — a
   * number tapped open and left as it was is not an edit. Absent ⇒ derived
   * from `targetMode` (custom ⇒ both), which is how it read before.
   *
   * Per field because the old pair-write overwrote the number the user did
   * not touch: editing calories alone stored the plan's 1.6 g/kg protein as
   * their own (found 2026-10-15).
   */
  edited?: { kcal: boolean; protein: boolean };
  /** The profile's `targetMode` before this run. A redo that edits nothing
   *  KEEPS it: a user on their own targets who re-ran setup to change the
   *  goal was silently put back on automatic (found 2026-10-15). */
  previousTargetMode?: TargetMode;
}

/** Payload from the Day-3 "Refine targets" sheet. Promotes a 2-Q-onboarded
 *  profile to a full Mifflin-St Jeor-driven TDEE: writes the missing
 *  profile fields and clears the manual heuristic targets so the
 *  FitnessStore.targetCalories chain falls through to formula mode. */
export interface RefineTargetsSubmission {
  heightIn: number;
  age: number;
  sex: Sex;
  activityLevel: ActivityLevel;
  /** Omitted leaves the stored pace as is: since S25 (SET-3) the goal and
   *  pace are set on Daily targets, and Refine ("About you") sends neither. */
  targetPaceLbsPerWeek?: CutPace;
  /** Personal protein basis (g/kg, 1.6–2.2). Optional: omitted leaves the
   *  default 1.6 g/kg floor in effect. */
  proteinPerKg?: number;
  /**
   * Continuous activity multiplier to store alongside the bucket, or
   * `undefined`/`null` to leave the stored value untouched / clear it.
   *
   * Written only when the user accepts an activity correction, so an account
   * that never sees one keeps falling back to `ACTIVITY_MULTIPLIERS[bucket]`
   * exactly as before.
   */
  activityMultiplier?: number | null;
  /**
   * The goal, set beside the pace since 2026-10-15. Refine used to own the
   * pace and not the goal, so a user could dial a cut pace under "Maintain"
   * and get a deficit Settings did not mention — and the only way to change
   * the goal itself was to redo the whole setup. Omitted leaves it as is.
   * `'maintain'` stores pace 0 and clears the goal weight, as the one-tap
   * maintenance switch does.
   */
  goalDirection?: GoalDirection;
}

/**
 * Profile field values collected during onboarding. These drive the
 * Mifflin-St Jeor seed estimate used before the user has 14 days of
 * real data, and the target calculation thereafter.
 */
export interface ProfileFields {
  heightIn: number;            // total inches, 40–96
  age: number;                 // 13–120
  sex: Sex;
  activityLevel: ActivityLevel;
  /**
   * Continuous activity multiplier derived from the device's own active-energy
   * window, and the value the formula estimate uses when it is present.
   *
   * Supersedes `activityLevel` for ARITHMETIC only — the bucket stays as the
   * user's stated answer and as the word shown in copy. Absent means "no
   * device data", and the multiplier falls back to
   * `ACTIVITY_MULTIPLIERS[activityLevel]`, which is what every account without
   * Health import keeps doing.
   *
   * Why a number and not a sixth bucket: the ladder's rungs are 0.175 apart,
   * or ±285 kcal/day on a 1,632 kcal basal, and the value a real account
   * implied — 1.279 — cannot be expressed on it at all. Floored at the
   * FAO/WHO/UNU free-living minimum of 1.40 before it is stored; see
   * `activityMultiplier()` in ./activity-level.
   */
  activityMultiplier?: number;
  targetPaceLbsPerWeek: CutPace;
  goalWeightLbs?: number;      // optional
  travelMode?: boolean;        // LEGACY, read-only: pace=0. No writer since 2026-08-11 — see ./targets.ts
  /** Travel mode (2026-10-26): every trip, kept forever so a past trip's days
   *  stay out of the maintenance fit. Read it with `travelPeriodsOf` — the
   *  rules can only cap the list's length, so each entry is cleaned on read.
   *  See ./travel. */
  travelPeriods?: TravelPeriod[];
  /** Personal safety floor for the daily calorie target, in kcal. When set,
   *  overrides the hardcoded MIN_DAILY_TARGET (1500) in the TDEE clamp so a
   *  water-suppressed measured TDEE can never silently push the target below
   *  a level the user has deemed too aggressive. Omitted ⇒ 1500 default. */
  calorieFloor?: number;
  /** Personal safety floor for the daily protein target, in grams. Applied to
   *  whichever protein target the chain produces (live g/kg, frozen manual
   *  snapshot, or the 1.6 g/kg default). Unlike `calorieFloor` there is NO
   *  numeric default — omitted means no floor at all, so an unset value leaves
   *  protein behaving exactly as it did before this field existed. */
  proteinFloor?: number;
  /** The diet phase training runs in (2026-10-07). Absent → `cut`: the volume
   *  rules never suggest an added cluster in a cut (`weekly-cluster-audit`). */
  trainingPhase?: 'cut' | 'maintenance' | 'bulk';
  /** Apply the progression engine's calls to the template on finish without a
   *  tap. Absent → false: a template is never changed silently. */
  autoApplyProgression?: boolean;
  /** The lifter's own gate for the next volume phase, in pounds on the 7-day
   *  average weight — shown in the volume panel. Absent → no gate line. */
  volumeGateLb?: number;
  /** "Available dumbbell weights" (Program v2.1): 2.5-lb steps (17.5,
   *  22.5…) unless this is `false`, then 5-lb steps. Absent → 2.5. */
  /** Protein-first mode (2026-11-20, `protein-first.ts`): Today leads with
   *  protein and shows calories as a range from the safety minimum to the
   *  target. For anyone eating little on purpose or by appetite (a GLP-1
   *  medication). Absent = off. */
  proteinFirst?: boolean;
  dumbbellHalfSteps?: boolean;
  /** When an accepted deload week started (core `deload.ts`). Absent or
   *  finished → no deload. */
  deloadStartedAt?: Date | null;
  fastStartedAt?: Date | null; // when fasting — ISO timestamp of fast start
  fcmToken?: string;           // FCM push token
  reminderHour?: number;       // 0–23, default 20 (8 PM)
  timezoneOffsetMin?: number;  // from new Date().getTimezoneOffset()
  ageConfirmedAt?: Date;       // COPPA/EU: timestamp the user attested 13+ (16+ EU)
  ageConfirmed?: boolean;      // transient checkbox state — never persisted, drives the stamp below
  preferredLocale?: string;    // Transloco active lang ('en' | 'es-PR'); used server-side for email locale
  welcomeEmailSentAt?: Date;      // server-set latch; clients never write this
  // v2 2-question onboarding (Q10 of UX revamp v2). When present, the
  // FitnessStore prefers these manual targets over TDEE-derived math.
  /**
   * Which way the pace points — and it took until UX_AUDIT F7 for anything to
   * read it for that.
   *
   * `CutPace` is UNSIGNED and both `calculateTdee` and `paceReality` simply
   * SUBTRACTED it, so a user whose goal is "gain" was handed maintenance MINUS
   * their pace the moment the formula or measured branch took over from the
   * onboarding seed — the exact opposite of the goal they chose, silently, and
   * weeks after they chose it. The direction was sitting right here the whole
   * time; nothing downstream asked.
   *
   * Absent must keep behaving exactly as before — a deficit — because every
   * account predating v2 onboarding has no direction stored. Only `'gain'`
   * flips the sign. See `paceOffsetKcal` in ./tdee.
   */
  goalDirection?: GoalDirection;
  targetWeightLbs?: number;       // for lose/gain; omitted for maintain
  manualCaloriesTarget?: number;  // heuristic: weight_lb × {11/14/17}
  manualProteinTarget?: number;   // heuristic snapshot (frozen grams) from onboarding
  /**
   * Whether the two `manual*Target` fields above are the user's OWN numbers or
   * a computed starting point.
   *
   * ## Why an explicit field and not "is manualCaloriesTarget set"
   *
   * Presence used to be the mode, implicitly, and it made those values
   * load-bearing for two different jobs: onboarding writes a *computed*
   * heuristic into them, and a user who types a number writes an *intent*
   * into the same place. Nothing could tell the two apart, which is why
   * `saveRefinedTargets` had to `deleteField()` them to get back to automatic
   * — throwing away a number the user may have chosen deliberately, with no
   * way back except re-running onboarding.
   *
   * With the mode explicit, the numbers stay stored while `'auto'` is active
   * and come back intact when the user switches to `'custom'`.
   *
   * **Omitted means `'auto'`**, which is every account predating this field —
   * and `targets.ts` keeps the old behaviour byte-for-byte for them, so this
   * is additive rather than a migration.
   *
   * PER-FIELD, deliberately: `'custom'` means "honour whichever `manual*`
   * fields are set", not "the user owns both numbers". Protein left unset
   * keeps tracking body weight, which matters because protein is derived from
   * weight and freezing it is a silent regression nobody asked for.
   */
  targetMode?: TargetMode;
  // Personal protein basis on the g/kg standard (clamped 1.6–2.2). When set
  // it drives proteinTarget LIVE off current weight, overriding the frozen
  // manualProteinTarget snapshot. Lets a lean-cutting lifter dial e.g. 1.9.
  proteinPerKg?: number;
  onboardingV2CompletedAt?: Date;
  targetsRefinedAt?: Date;        // stamped when the user fills the Day-3
                                   // "Refine targets" sheet — drops the
                                   // manual heuristic in favour of the
                                   // formula-mode TDEE chain.

  // Referrals. `referredBy` is set once on profile create from the
  // ?ref=<uid> query param the user followed; immutable thereafter.
  // `compedUntil` is server-stamped to (now + 30d) on each side when
  // the referred user pays for the first time. `referralRewardGrantedAt`
  // is the latch on the referee that prevents double-grants.
  referredBy?: string;
  compedUntil?: Date;
  referralRewardGrantedAt?: Date;

  // Public profile (opt-in transformation page at /u/<slug>).
  publicSlug?: string;
  publicProfileEnabled?: boolean;
  publicDisplayName?: string;

  // Recent-entry suppressions. Per-label hide list so quick-add chips can
  // be dismissed without destroying the underlying log rows. Comparison is
  // case-insensitive — labels are normalized to lowercase at write time.
  hiddenRecentLabels?: string[];

  // Unit system for portion display. `us` (default) leaves behavior
  // unchanged when undefined; `metric` makes per-100g the default option.
  unitSystem?: UnitSystem;

  // Weekly digest opt-in. `lastWeeklyDigestSentAt` is server-stamped;
  // clients read but never write it.
  weeklyDigestOptIn?: boolean;
  lastWeeklyDigestSentAt?: Date;

  /**
   * When the user's day starts (ADR-0030) — the full history of changes,
   * oldest first, NOT a single hour.
   *
   * A boundary is a *temporal* setting: the hour in force on a given day is
   * what governs that day forever. Storing one number would silently
   * reinterpret every past day the moment it changed — a meal that was logged
   * on Tuesday would move to Monday, and the measured estimator, which fits a
   * per-day intake series against a weight trend, would see a step change it
   * cannot tell apart from real behaviour.
   *
   * So this is `{ from, hour }[]` and it is **append-only**: `setDayStartHour`
   * refuses a `from` that is not after every entry already on file, and
   * `firestore.rules` enforces the same shape server-side.
   *
   * **Omitted means midnight**, which is every account today. `dayKeyAt` under
   * an empty boundary is byte-for-byte the calendar date, so an absent field
   * and a never-changed setting are the same behaviour rather than two code
   * paths. Read it with `dayBoundaryOf(profile)`.
   */
  dayBoundary?: DayBoundary;
}

/**
 * **Domain** profile — the shape the ledger seam exposes (see
 * `CONTEXT.md` → Profile). Every date is a JS `Date`; callers never see
 * a Firestore `Timestamp`. This is what `LEDGER_PORT.profile` returns
 * and what every store/component consumes.
 */
export interface Profile extends Partial<ProfileFields> {
  /** Legacy-only: no longer written on new profiles (PII minimization,
   *  2026-07-07). Present on pre-existing docs; email otherwise lives in
   *  Firebase Auth. Optional so both frontends' domain Profile agree. */
  email?: string;
  createdAt: Date;
  lastSeenAt: Date;
  profileCompleted: boolean;
}

/** Date-typed fields on the profile. Listed once so a stored-doc type
 *  can override exactly these to `Timestamp` and the mapper can convert
 *  exactly these back to `Date`. */
export type ProfileDateField =
  | 'createdAt'
  | 'lastSeenAt'
  | 'fastStartedAt'
  | 'ageConfirmedAt'
  | 'welcomeEmailSentAt'
  | 'onboardingV2CompletedAt'
  | 'targetsRefinedAt'
  | 'compedUntil'
  | 'referralRewardGrantedAt'
  | 'lastWeeklyDigestSentAt'
  | 'deloadStartedAt';
