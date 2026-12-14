/**
 * Workout domain types shared by the Train tab in both apps (ADR-0007,
 * ADR-0012). Framework-free; the canonical home for the structural shapes
 * the pure progression/PR math operates on. The Angular PWA
 * (src/app/models/workout.ts) and the Expo app (apps/mobile/src/lib/workout.ts)
 * keep their own richer copies (drafts, Firestore-facing helpers); these are
 * the minimal shapes @macrolog/core needs and is the dedup target.
 */

import type { RowAlternative, RowCarryover, TimeCap } from './row-options';
import type { CardioBlock, PlannedCardioBlock } from './cardio';
import type { PartialClose, SessionSegment } from './session-pause';
import type { ReentryRule } from './reentry-rule';

/** How a set counts. `working` is the default straight set; `activation`
 *  + `mini` model cluster training; `warmup` is excluded from PR/progression
 *  math; `drop` is a back-off set; `mobility` is a timed hold or joint-prep
 *  movement, also excluded (ADR-0028).
 *
 *  This union is hand-mirrored in FOUR places, not three — `src/app/models/
 *  workout.ts`, `apps/mobile/src/lib/workout.ts`, and the web template
 *  editor's `SET_KINDS` array, which populates the kind `<select>`. Missing
 *  the last one compiles cleanly and silently never offers the kind. */
export type SetKind =
  | 'warmup' | 'activation' | 'working' | 'mini' | 'drop' | 'mobility'
  /** A PRESCRIBED continuation of an activation — rest-pause and cluster
   *  sets (ADR-0040). Deliberately not `mini`: `mini` means *autoregulated
   *  to failure* to the progression engine, and "not autoregulated" is
   *  exactly what separates a cluster set from myo-reps. Nothing reads this
   *  yet; no structure that uses it has an engine reader. */
  | 'continuation';

/** Muscle groups a catalog exercise can target. */
export type MuscleGroup =
  | 'chest' | 'back' | 'shoulders' | 'biceps' | 'triceps' | 'quads'
  | 'hamstrings' | 'glutes' | 'calves' | 'core' | 'forearms';

/**
 * Every {@link MuscleGroup}, in the order a picker should offer them
 * (push, pull, legs, then the rest) — the one place the union is enumerated
 * as a value.
 *
 * It exists because the attribution editor needs to RENDER the union, and the
 * `satisfies` below makes a missing entry a compile error rather than a chip
 * nobody notices is absent. `weeklyClusterAudit` reads these, so a group that
 * cannot be picked is a group that can never be counted.
 */
export const MUSCLE_GROUPS = [
  'chest', 'back', 'shoulders', 'biceps', 'triceps',
  'quads', 'hamstrings', 'glutes', 'calves', 'core', 'forearms',
] as const satisfies readonly MuscleGroup[];

/** Planned scaffold for one set the session pre-fills. `group` clusters sets
 *  (C1/C2); omit it for plain straight sets.
 *
 *  `reps`/`repsMax`/`weight`/`durationSec` are the PRESCRIPTION — what the
 *  template tells you to do on this set. They are what makes a template say
 *  "3 × 8 @ 135" instead of just "three sets", and they are what
 *  `templateToSessionExercises` pre-fills the logger with, so a lifter
 *  confirms a number instead of typing it. All optional: every template
 *  written before they existed stays valid and simply prescribes nothing.
 *
 *  Not to be confused with {@link ProgressionRule.targetReps}, which is a
 *  *trigger* ("bump the load once you hit this for N sessions"), not a target
 *  for a given set. */
export interface PlannedSet {
  kind: SetKind;
  group?: number;
  /** Prescribed reps. With `repsMax`, the lower bound of a range. */
  reps?: number;
  /** Upper bound of a rep RANGE, e.g. `reps: 8, repsMax: 10` → "8-10". */
  repsMax?: number;
  /** Prescribed load for this set. Overrides the exercise-level
   *  `targetLoad`, which stays the fallback for sets that omit it. */
  weight?: number;
  /** Prescribed hold in seconds — `time` logStyle only. */
  durationSec?: number;
  /** A name for the cluster this set belongs to, shown in place of its
   *  number — "L" / "R" on a single-leg lift, where cluster 1 and cluster 2
   *  are the two sides, not two efforts. Snapshotted onto the session set. */
  label?: string;
}

/** How an exercise is logged. `weight-reps` (default) is load×reps;
 *  `bodyweight` logs reps only; `time` logs a hold duration in seconds. */
export type LogStyle = 'weight-reps' | 'bodyweight' | 'time';

/** Treat a missing logStyle as the classic load×reps set. */
export const DEFAULT_LOG_STYLE: LogStyle = 'weight-reps';

/**
 * How an exercise's sets are STRUCTURED — what it is programmed as (ADR-0040).
 *
 * The sibling of {@link LogStyle}: a small closed union on the PRESCRIPTION,
 * declared rather than recovered by inspecting what got logged. That
 * distinction is the whole point. Myo-reps, rest-pause and cluster sets are
 * all "an activation followed by continuations" in shape; what separates a
 * cluster set from myo-reps is that it is not autoregulated, which lives in
 * the prescription and leaves no trace in the set list.
 *
 * Only `myoreps` and `straight` have an engine reader. The rest are
 * declarable so a user can state the intent and be told, honestly, that the
 * engine does not read it yet — see `unsupported-structure` in
 * `progression-engine.ts`. A structure must never fall through to the
 * myo-reps path.
 */
export type SetStructure =
  /** N sets × target reps, full rest. Double progression. */
  | 'straight'
  /** Activation set + autoregulated mini-sets (ADR-0038/0039). */
  | 'myoreps'
  /** Activation to failure, short rest, continue to failure. */
  | 'rest-pause'
  /** Prescribed reps per mini-block with intra-set rest, NOT autoregulated. */
  | 'cluster'
  /** Load reduced within a single set. */
  | 'drop'
  /** Two exercises paired with shared rest. */
  | 'superset'
  /** A single set taken to failure. */
  | 'hit';

/**
 * What an exercise with no declared structure is read as.
 *
 * NOT a constant: absence means "infer with the pre-ADR-0040 rule", which
 * depends on the set list. See `structureOf` in `set-structure.ts` — that
 * resolver IS the old behaviour, which is what lets ADR-0040 ship without
 * rewriting a single stored document.
 */
export const DEFAULT_SET_STRUCTURE: SetStructure = 'straight';

/** Deterministic double-progression rule. When the key set hits `targetReps`
 *  for `holdSessions` consecutive sessions, suggest bumping by `incrementLb`. */
export interface ProgressionRule {
  targetReps: number;
  holdSessions: number;
  incrementLb: number;
}

/**
 * Reps-in-reserve is a 0–5 integer scale: 0 is to failure, 5 is the practical
 * ceiling (anything easier is logged as 5). Nothing enforced this before — the
 * field was a bare `number` written straight from a numeric text input on both
 * clients, and `firestore.rules` cannot help, because rules have no way to
 * iterate a list and therefore never validate individual sets at all. A set
 * was found stored with `rir: 8`.
 */
export const RIR_MIN = 0;
export const RIR_MAX = 5;

/**
 * Coerce user input to a storable RIR, or `undefined` to leave it unset.
 * Non-numeric, negative and non-integer input becomes `undefined` rather than
 * a silently rounded value — a half-rep-in-reserve is not a thing the user
 * meant, and guessing which whole number they intended is worse than asking
 * again. Values above the ceiling clamp to it, since "very easy" is the one
 * intent that IS unambiguous.
 */
export function clampRir(value: unknown): number | undefined {
  // Guard emptiness BEFORE coercion: Number('') and Number(null) are both 0,
  // and 0 is a legitimate RIR meaning "to failure". Without this, clearing the
  // field would silently record the most aggressive value on the scale.
  if (value == null || value === '') return undefined;
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < RIR_MIN) return undefined;
  return Math.min(RIR_MAX, n);
}

export interface WorkoutSet {
  kind: SetKind;
  group?: number;
  weight?: number;
  reps?: number;
  /** Hold duration in seconds — for `time` logStyle exercises. */
  durationSec?: number;
  /** Reps in reserve (0 = to failure), 0–5. Write through {@link clampRir}. */
  rir?: number;
  done?: boolean;
  /** The template's PRESCRIPTION for this set, snapshotted at start.
   *
   *  Deliberately NOT written into `reps`/`durationSec`: {@link isLoggedSet}
   *  treats those as proof the set was performed, so pre-filling them would
   *  make finishing a session record every prescribed set as done — training
   *  history the lifter never did. These render as the input's placeholder
   *  instead, and are committed to the real fields only when the set is
   *  ticked `done`. */
  targetReps?: number;
  targetDurationSec?: number;
  /** The template's cluster label ("L" / "R"), snapshotted at start. */
  label?: string;
  /**
   * The set was logged BEFORE the effort standard was fixed (ADR-0039,
   * cutoff 2026-09-15 inclusive), when self-reported RIR was uncalibrated —
   * a logged RIR 2 was functionally RIR 4-5. The progression engine EXCLUDES
   * flagged sets when it derives an exercise's rep band and never judges one
   * as the latest read; history and PRs still show them. Written once by
   * `scripts/mark-legacy-effort-standard.mjs`, never by a client.
   */
  legacyEffortStandard?: boolean;
  /** The 1-based part of a paused-and-resumed session this set was logged in
   *  (`session-pause.ts`), stamped when that part closes. Absent = part 1. */
  segment?: number;
  /** The unit the lifter TYPED this set's load in (`gym-units.ts`). `weight`
   *  stays pounds — a kg entry is full-precision pounds — and the set is shown
   *  in this unit. Absent (every set before 2026-11-05) = the row's unit. */
  unit?: LoadUnit;
  /**
   * The load as a STACK POSITION — the plate number on a selectorized stack
   * whose plates are not marked in kg or lb (owner, 2026-11-16: an Airbnb
   * multi-gym). Only on a row that allows it (`stackPositions`). A plate set
   * carries no `weight` and no `unit`: a position is not a mass, so nothing
   * that reads `weight` (volume load, e1RM, PRs, the engine) may read it as
   * one. Which of the two the lifter used is therefore stored per set: this
   * field, or `weight` + `unit`. A set with BOTH is a kg ESTIMATE of the
   * plate count (owner, 2026-11-17: ≈5 kg/plate on an unmarked stack,
   * written by an owner-data script): `weight` is read as usual and `plate`
   * is kept for the record; the row's cues say it is an estimate.
   */
  plate?: number;
  /** When the set was FIRST ticked done, ISO 8601 — stamped by the session
   *  reducer (`applySessionAction` with a clock) and never moved afterwards:
   *  an untick, a re-tick or an edit keeps it (train audit round 2, A4: an
   *  untick → re-tick used to re-stamp it, so the 12/14 lateral raise's round-1
   *  activation read 12:56, after round 2's). What the timer's auto-stop reads
   *  (`session-idle.ts`). Absent on every set before 2026-11-10 and on one
   *  logged while editing a finished session. */
  loggedAt?: string;
  /** When a set already ticked was last changed (its weight, count, RIR or a
   *  re-tick), ISO 8601. Absent on a set never edited after its tick. */
  lastEditedAt?: string;
}

export interface SessionExercise {
  exerciseId: string;
  name: string; // snapshot
  targetLoad?: number;
  cues: string[]; // snapshot
  logStyle?: LogStyle;
  progression?: ProgressionRule; // snapshot
  sets: WorkoutSet[];
  /**
   * What the progression engine RECOMMENDED for this exercise when the session
   * was started, frozen here so the recommendation can be audited against what
   * the lifter actually did (`progression-engine.ts`, "every override must be
   * logged"). The engine never mutates a template; this is its only write, and
   * it is a snapshot on the session, not on the template.
   */
  recommendation?: RecommendationSnapshot;
  /** Superset group and position, snapshotted from the template row at start
   *  (`superset.ts`). Absent on a straight exercise and on every session
   *  logged before supersets existed. */
  supersetGroup?: string;
  pairPosition?: 1 | 2 | 3;
  /** The group's rests, resolved onto every member at start, seconds. */
  transitionRestSec?: number;
  roundRestSec?: number;
  /** The group's round alignment, on every member at start — see
   *  `SupersetFields.roundAlign` (`superset.ts`). */
  roundAlign?: 'start' | 'end';
  /** Snapshotted from the template row (Program v2, 2026-10-11) — see
   *  {@link TemplateExercise.restClusterSec}. */
  restClusterSec?: number;
  /** See {@link TemplateExercise.minClusterRestSec}. */
  minClusterRestSec?: number;
  /** See {@link TemplateExercise.sideSwitchSec}. */
  sideSwitchSec?: number;
  /** Per-side calls on an L/R lift — each side is its own progression track
   *  (`side-tracks.ts`). `recommendation` is absent on such a row. */
  sideRecommendations?: Partial<Record<Side, RecommendationSnapshot>>;
  /** Snapshotted from the template row — see {@link TemplateExercise.loadUnit}. */
  loadUnit?: LoadUnit;
  /** See {@link TemplateExercise.awayGym}. */
  awayGym?: string;
  /** See {@link TemplateExercise.linkedHome}. */
  linkedHome?: boolean;
  /** Set at start: the lift's first session at {@link awayGym}. Its activation
   *  is RIR 2 and the engine does not judge its first mini (`readExercise`). */
  calibration?: boolean;
  /** Snapshotted from the template row — see `row-options.ts`. After a swap,
   *  the lift it replaced is the first entry. */
  alternatives?: RowAlternative[];
  optional?: boolean;
  /** The load may be logged as a stack position (`WorkoutSet.plate`) instead
   *  of kg / lb: a selectorized stack with unmarked plates. */
  stackPositions?: boolean;
  carryover?: RowCarryover;
  /** Why this row was SKIPPED on purpose ("machine unstable", 2026-11-17).
   *  Such a row has no sets, so it counts for nothing; it is not missed work
   *  and the session stays `completed` (not `partial`). Exported in the
   *  'workout' row's notes. Written by owner-data scripts. */
  skipped?: string;
}

/** The unit a row is trained in. Stored loads are ALWAYS pounds; this only says
 *  which unit the lifter reads and types (`rowUnitSystem`). */
export type LoadUnit = 'lb' | 'kg';

/** The two sides of a single-leg / single-arm lift, as the planned sets label
 *  them (`PlannedSet.label`). */
export type Side = 'L' | 'R';

/** The frozen half of a recommendation — enough to tell, later, whether the
 *  session followed it. The live object is `Recommendation` in
 *  `progression-engine.ts`; this is deliberately the small storable subset. */
export interface RecommendationSnapshot {
  /** `add-load` | `hold` | `build-reps` | `repeat-invalid` | `calibrate` | `none`. */
  action: string;
  /** The load the engine asked for, pounds. Absent for bodyweight/unknown. */
  load?: number;
  /** ISO timestamp of the session the read came from. */
  basedOn?: string;
  /** That session's template name, when it is NOT this lift's own template
   *  lineage (train audit round 2, A1: the 12/14 Push rear delt flye read Pull
   *  Day's 12/11). Absent when the read is from the same template. */
  basedOnTemplate?: string;
  /** The activation rep target shown with the call ("Target: ≥ N reps"). */
  targetReps?: number;
  /** Expected reps at the new load (Epley), on an increase. */
  predictedReps?: number;
}

/** `paused` (2026-11-04, `session-pause.ts`): stopped partway, to be resumed
 *  in the same record. A PARTIAL session is `completed` with `partial` set —
 *  not a status of its own, so every `completed` reader counts it as it is. */
export type SessionStatus = 'active' | 'paused' | 'completed';

/**
 * A logged workout instance — the full read-model both frontends map to
 * (was a minimal CSV-only shape; promoted to the canonical domain type so the
 * shared `toWorkoutSession` mapper can return it). Starting a session snapshots
 * the template's exercises here so template edits never rewrite history.
 */
export interface WorkoutSession {
  id?: string;
  status: SessionStatus;
  templateId?: string;
  templateName?: string; // snapshot, for reference after template edits
  date: Date;
  /** Logged bodyweight; the store mirrors this into dailyWeights on finish. */
  bodyweight?: number;
  sleepHours?: number;
  /** The programme version this session ran as, frozen at start
   *  (`sessionVersionFor`): the template's own label ("v2.4") when it has
   *  one, else the draft marker below. Before 2026-11-26 only the marker was
   *  written here (`v1` / `v2`). A snapshot — later edits never rewrite it. */
  templateVersion?: string;
  /** Which Program v2 draft the template ran as (2026-10-11): `v2` when its
   *  draft was active, `v1` when a draft existed but was not. Absent for every
   *  other session; older sessions keep it in `templateVersion`
   *  (`startProgramVersion`). */
  programVersion?: 'v1' | 'v2';
  /**
   * How long the whole SESSION took, in minutes.
   *
   * Not to be confused with `CardioBlock.durationSec`, which is how long one
   * run was. Different unit, different question, one careless autocomplete
   * apart (ADR-0025).
   */
  durationMin?: number;
  exercises: SessionExercise[];
  /**
   * Logged cardio (ADR-0025). A lifting day with a finisher has both arrays;
   * a run on its own is a session with `exercises: []` and one block here.
   *
   * **No strength derivation may read this.** `sessionVolume`,
   * `computeExercisePRs`, `bestE1RMByExercise`, `metricForSet`,
   * `suggestProgression` and `trainHeroStats` walk `exercises` only, and
   * `cardio-strength-independence.test.ts` fails if that stops being true.
   */
  cardio?: CardioBlock[];
  /**
   * `sourceId`s of imported cardio blocks the user REMOVED from this session
   * (2026-10-15). The Health / Oura import matches by `sourceId` only, so a
   * removed block came straight back on the next foreground; the import skips
   * these (`mergeImportedBlocks`). The 10/14 Apple Watch walk the owner asked
   * to delete is the case that found it.
   */
  dismissedSourceIds?: string[];
  /** A deload session (Program v2.1, `deload.ts`): half the clusters at the
   *  same loads, RIR 3. The progression engine never reads one. Set at start,
   *  never changed. */
  deload?: boolean;
  /** A re-entry session (travel mode, `reentry.ts`): loads −10 %, RIR 2, after
   *  time away. Like a deload the engine never reads it, so the session after
   *  it reads the pre-trip history and a lower day is never a regression. Set
   *  at start, never changed. */
  reentry?: 'travel' | 'post-travel';
  /** How this re-entry session backs off (`reentry-rule.ts`, 2026-11-18): the
   *  load cut and the RIR, or the lift's normal effort when `rir` is absent.
   *  Absent on a re-entry session → −10 %, RIR 2. Set at start. */
  reentryRule?: ReentryRule;
  /** "Different equipment — not comparable" (travel mode, 2026-10-26): a gym
   *  away from home. Out of the engine's reads AND out of e1RM charts and PRs
   *  (`exerciseHistory`, `bestE1RMByExercise`). The lifter can switch it. */
  notComparable?: boolean;
  /** "Next session notes" carried forward to the next session of the template. */
  nextNotes?: string;
  /** The active parts of a session that was paused (`session-pause.ts`).
   *  Absent on one that never was. `durationMin` is their sum. */
  segments?: SessionSegment[];
  /** Closed before all of it was done — see `session-pause.ts`. */
  partial?: PartialClose;
  /** `durationMin` was corrected after the fact, and how ("auto-corrected:
   *  901 → 43 min …", 2026-11-05). Written by owner-data scripts; exported in
   *  the 'workout' row's notes. */
  durationNote?: string;
  /** A note about the session as a whole ("machines busy — supersets done out
   *  of order", 2026-11-10). Exported in the 'workout' row's notes. Not
   *  `nextNotes`, which is carried forward to the next session. */
  sessionNote?: string;
  createdAt: Date;
  updatedAt: Date;
}

// ─── Exercise catalog ───────────────────────────────────────────

/**
 * Comparison key for an exercise name. Exercise identity is a per-user
 * Firestore doc id with a free-text `name`; nothing dedupes, so "Bench Press",
 * "bench press" and "Bench  Press" become three catalog rows and three
 * disjoint progression histories.
 *
 * This collapses only what is unambiguously the same string — case, surrounding
 * and repeated whitespace, and trailing punctuation. It deliberately does NOT
 * try to equate "DB Incline Chest Press" with "Incline Dumbbell Press": that
 * needs abbreviation expansion and fuzzy token matching, and a false positive
 * merges two real exercises and destroys the progression history of both.
 * Near-duplicates should be SUGGESTED to the user, never merged silently.
 */
export function exerciseNameKey(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[.,/#!$%^&*;:{}=_`~()]/g, '')
    .replace(/\s+/g, ' ');
}

/** The existing catalog entry an incoming name would duplicate, if any. */
export function findDuplicateExercise<T extends { id?: string; name: string }>(
  name: string,
  catalog: readonly T[],
): T | undefined {
  const key = exerciseNameKey(name);
  if (!key) return undefined;
  return catalog.find((e) => exerciseNameKey(e.name) === key);
}

/**
 * How close to failure the ACTIVATION set of a cluster is taken on a lift.
 * `failure` (RIR 0) is the standard since ADR-0039; `rir1` leaves one rep in
 * reserve, for lifts where failure under load conflicts with a restriction
 * (the owner's Smith squat and seated cable row — lumbar). `rir2` (Program
 * v2.2, 2026-10-22) leaves two — the owner's DB Romanian deadlift, straight
 * sets, low-back rule. On a straight-set lift it is the target of EVERY
 * working set. A property of the lift, not of the programme, so it lives on
 * the catalog exercise.
 */
export type EffortStandard = 'failure' | 'rir1' | 'rir2';
export const DEFAULT_EFFORT_STANDARD: EffortStandard = 'failure';

/**
 * The activation-rep band a clustered lift is judged against. Derived per
 * exercise from observed reps (`progression-engine.ts` `repBandFrom`): reps
 * at or over `addLoadAt` → add load; `holdLo`-`holdHi` → hold; under
 * `holdLo` → build reps. Stored on the catalog exercise ONLY as a manual
 * override; the derived band is computed on read and never written.
 */
export interface RepBand {
  addLoadAt: number;
  holdLo: number;
  holdHi: number;
}

/**
 * What kind of lift this is, for its default rep range (2026-10-07 progression
 * rules). A property of the movement, not of the programme.
 */
export type ExerciseCategory =
  /** Squat, RDL, presses, rows, pulldown — and the leg extension / leg curl
   *  machines, which progress like compounds on a stack. */
  | 'compound'
  /** Dumbbell or cable isolation: raises, flyes, curls, triceps extensions,
   *  calf raises. */
  | 'isolation'
  | 'core'
  /** Pull-up, push-up, knee raise — the body is the load. */
  | 'bodyweight';

export const EXERCISE_CATEGORIES: readonly ExerciseCategory[] = ['compound', 'isolation', 'core', 'bodyweight'];

/** The activation-rep range a lift progresses through, inclusive. Reaching
 *  `max` on every cluster makes it a load-increase candidate; a new load is
 *  only taken when the lifter is expected to land at or above `min` on it. */
export interface RepRange {
  min: number;
  max: number;
}

/** Category defaults. A lift's own `Exercise.repRange` overrides these. */
export const CATEGORY_REP_RANGES: Readonly<Record<ExerciseCategory, RepRange>> = {
  compound: { min: 6, max: 12 },
  isolation: { min: 8, max: 15 },
  core: { min: 8, max: 15 },
  bodyweight: { min: 6, max: 15 },
};

/** The diet phase training runs in. Decides whether the engine may ever
 *  suggest more weekly volume — never in a cut (`weekly-cluster-audit.ts`). */
export type TrainingPhase = 'cut' | 'maintenance' | 'bulk';
export const TRAINING_PHASES: readonly TrainingPhase[] = ['cut', 'maintenance', 'bulk'];
export const DEFAULT_TRAINING_PHASE: TrainingPhase = 'cut';

/**
 * The phase training runs in. The lifter's own pick wins; until there is one
 * it FOLLOWS THE DIET GOAL (UX_AUDIT S24-10, 2026-11-19) — it used to be 'cut'
 * for everybody, so an account set to gain weight was told its training was in
 * a cut. No goal on the profile keeps 'cut', the phase that never adds volume.
 */
export function effectiveTrainingPhase(
  profile: { trainingPhase?: TrainingPhase | null; goalDirection?: 'lose' | 'maintain' | 'gain' | null } | null | undefined,
): TrainingPhase {
  if (profile?.trainingPhase) return profile.trainingPhase;
  if (profile?.goalDirection === 'gain') return 'bulk';
  if (profile?.goalDirection === 'maintain') return 'maintenance';
  return DEFAULT_TRAINING_PHASE;
}

/**
 * One move of a template row's `targetLoad`, appended whenever it changes so
 * the lift's history can say when the load moved, by whom, and why.
 * `reason` is the sentence the lifter was shown when it was applied, in their
 * language at the time — it is a record, not a key to re-render.
 */
export interface LoadChange {
  /** ISO timestamp of the change. */
  at: string;
  /** The load before, pounds; absent when the row had none. */
  from?: number;
  /** The load after, pounds. */
  to: number;
  /** The engine's call (applied by the lifter or by auto-apply), the
   *  lifter's own edit in the template editor, or a change made on the
   *  owner's instruction by a one-off data script (`scripts/owner-data-*`). */
  by: TemplateChangeBy;
  reason: string;
  /** On an L/R lift, the side whose load moved (`TemplateExercise.sideLoads`). */
  side?: Side;
}

/** Who changed a template row: the lifter in the editor, the progression
 *  engine, or a data script run on the owner's written instruction. */
export type TemplateChangeBy = 'engine' | 'user' | 'prompt';

/**
 * A progression BASELINE marker on a template row: history before `since` is
 * not evidence for the engine, and the first session on or after it sets a
 * new baseline instead of being judged against the old reads.
 *
 * For a change that invalidates the old reads without changing the lift — a
 * lift moved in the order is performed fresher or more fatigued than every
 * read before it (owner, 2026-10-09: Seated DB Shoulder Press 1st → 3rd).
 */
export interface ProgressionBaseline {
  /** `YYYY-MM-DD`: sessions on this day or later are read. */
  since: string;
  /** Why, as shown to the lifter ("position changed 10/9"). A record, not a key. */
  reason: string;
  /** On the baseline read, drop back to this load — but only when the
   *  activation came in under {@link dropBackBelowReps}. Both or neither. */
  dropBackTo?: number;
  dropBackBelowReps?: number;
}

/**
 * One session whose read of a lift is NOT evidence for the engine: the lift
 * was performed in a context its other reads were not. Unlike a
 * {@link ProgressionBaseline}, nothing before or after it is cut — the engine
 * reads the sessions around it as if it had not been logged, so it compares
 * same-context sessions only (owner, 2026-10-14: Pull Day's row ran before
 * the pull-up that one session; every other read has the pull-up first).
 */
export interface ExcludedRead {
  /** `YYYY-MM-DD`: the session on this calendar day is skipped. */
  date: string;
  /** Why, as recorded ("context changed: position 2026-10-14"). A record, not a key. */
  reason: string;
}

export interface Exercise {
  id?: string;
  name: string;
  muscles: MuscleGroup[];
  /** Form cues shown by default when this exercise is added to a template. */
  defaultCues: string[];
  logStyle?: LogStyle;
  /** Stable slug of the shipped library entry this was cloned from, if any. */
  seedKey?: string;
  /**
   * The loads this exercise's equipment can actually be set to, in POUNDS,
   * ascending — a DB rack, a selectorized stack, the plates the gym stocks.
   * Read by the progression engine's increment check (`progression-engine.ts`
   * layer 3): "add load" is only a recommendation when the next step exists
   * and is not too large a jump. Absent means "unknown", and the engine falls
   * back to the template's `progression.incrementLb`. An EQUIPMENT property,
   * so it lives on the catalog exercise rather than on every template row.
   */
  availableLoads?: number[];
  /**
   * True when the logged `weight` is ASSISTANCE (an assisted-dip machine, a
   * band), so progress means LESS of it. Without this the engine would read
   * "add load" as "add assistance" — the opposite of the intent. Set on the
   * exercise, not the set, because it describes the movement's loading.
   */
  assisted?: boolean;
  /** See {@link EffortStandard}. Absent reads as {@link DEFAULT_EFFORT_STANDARD}. */
  effortStandard?: EffortStandard;
  /** Retired by the 2026-10-07 rep-range rules: the engine no longer derives
   *  or reads a band. Kept in the type so old docs still map. */
  targetRepBand?: RepBand;
  /** What kind of lift this is. Absent → inferred from the name
   *  (`inferCategory` in `progression-engine.ts`). */
  category?: ExerciseCategory;
  /** The lifter's own rep range; absent → the category default. */
  repRange?: RepRange;
  /** Smith machines only: what the empty bar weighs in effect (counterbalanced
   *  bars differ by machine). Until it is entered, predicted reps for the lift
   *  are labelled approximate — Epley needs the TOTAL load. */
  smithBarEffectiveLb?: number;
  /** Bodyweight lifts: added load is available (a dumbbell between the feet,
   *  a vest). Absent → false. */
  loadable?: boolean;
  /** The lifter has microplates for this lift — offered when the next real
   *  step is too big a jump. Absent → false. */
  microplates?: boolean;
  /** The DEFAULT structure for this lift (ADR-0040) — used by templates that
   *  do not state one. A template's own `setStructure` wins. */
  setStructure?: SetStructure;
  /** The unit this lift was last used in, per gym (`gym-units.ts`; key = the
   *  gym name, or `home`). Written when the lifter switches a row's unit. */
  unitByGym?: Partial<Record<string, LoadUnit>>;
  /** Out of the default exercise picker (owner, 2026-11-18): a lift kept only
   *  for its history — another gym's machine. A search by name still finds it;
   *  its sessions and history are untouched. */
  pickerHidden?: boolean;
  /** Where this lift is done when it is not the home gym ("Haven", "Airbnb").
   *  A label for the picker and the export; absent = home. */
  context?: string;
  createdAt: Date;
}

// ─── Template ───────────────────────────────────────────────────
export interface TemplateExercise {
  exerciseId: string;
  /** Snapshot of the catalog name so the template renders without a join. */
  name: string;
  targetLoad?: number;
  /** Per-template cue override; falls back to the exercise's defaultCues.
   *  Coaching only — what the runner shows under "How to do it". */
  cues?: string[];
  /** The lift's program history, written by the system or by owner-data
   *  scripts ("Baseline pending — …", "Moved to LAST 9/4 …"): kept, but hidden
   *  by default (train audit round 2, A6). Never shown in the runner. The
   *  generated history (`baseline`, `excludedReads`, `clusterCountChange`,
   *  `carryover`) stays in its own fields; the export's `systemNotes` column
   *  joins both. */
  systemNotes?: string[];
  logStyle?: LogStyle;
  progression?: ProgressionRule;
  /** What this lift is PROGRAMMED as (ADR-0040). Absent means "infer with
   *  the pre-0040 rule" — see `structureOf`. Falls back to the catalog
   *  exercise's `setStructure` before inference. */
  setStructure?: SetStructure;
  plannedSets: PlannedSet[];
  /** Rest before this exercise's mini-sets / straight sets, seconds — an
   *  EXERCISE-level override of the template's `restMiniSec`. Exists because a
   *  bodyweight cluster cannot shed load between efforts: 15–20 s of rest
   *  yields 1-rep minis on a pull-up while it is right for every loaded lift on
   *  the same day, so the template default must not move. Read through
   *  `restAfterSet`'s callers; nothing else. Absent means "use the template's". */
  restMiniSec?: number;
  /**
   * Rest AFTER this exercise's last set, before the next exercise, seconds.
   * Overrides the template's `restClusterSec` for that one gap only — the
   * rest between this lift's own clusters is unchanged. Exists because the
   * owner's rule depends on the PAIR: 90–120 s when the next exercise hits the
   * same muscle, 60 s when it switches (2026-10-09). Absent → the template's.
   */
  restAfterSec?: number;
  /** Upper end when the prescription is a range ("90–120 s"); the timer runs
   *  {@link restAfterSec}. Display and export only. */
  restAfterMaxSec?: number;
  /** See {@link ProgressionBaseline}. */
  baseline?: ProgressionBaseline;
  /** See {@link ExcludedRead}. */
  excludedReads?: ExcludedRead[];
  /** When and by whom this row last changed — any field, not only the load. */
  lastModifiedAt?: string;
  lastModifiedBy?: TemplateChangeBy;
  /** Every move of `targetLoad`, oldest first — see {@link LoadChange}. */
  loadLog?: LoadChange[];
  /** Superset group letter ("A", "B"…) — see `superset.ts`. Changes ORDER and
   *  REST only; the row keeps its own load, clusters and history. */
  supersetGroup?: string;
  /** 1, 2 or 3: the order the group's members alternate in. */
  pairPosition?: 1 | 2 | 3;
  /** The group's rest from one member to the next, seconds. Stored on the
   *  group's leader (`pairPosition` 1) only; read through `groupRest`. */
  transitionRestSec?: number;
  /** The group's rest after its last member, before the first again, seconds.
   *  Leader only, like {@link transitionRestSec}. */
  roundRestSec?: number;
  /** Where a member with fewer clusters runs: the group's first rounds
   *  (absent, `'start'`) or its last (`'end'`). Leader only — see
   *  `SupersetFields.roundAlign` (`superset.ts`). */
  roundAlign?: 'start' | 'end';
  /** Rest between THIS lift's own clusters, seconds — overrides the
   *  template's `restClusterSec` for this row (Program v2: the lateral raise
   *  rests 60 s into its second cluster while the day's default is 105). */
  restClusterSec?: number;
  /** A superset member must rest at least this long between its OWN
   *  clusters, seconds (Program v2: 90 on A1/B1). When the partner's cluster
   *  and the transitions took less, the round rest grows by the difference
   *  (`roundRestWithFloor` in `superset.ts`). */
  minClusterRestSec?: number;
  /**
   * An L/R lift inside a superset runs BOTH sides in the same round, back to
   * back, with this rest between them, seconds (Program v2.4, 2026-11-06: calf
   * L → R and one-arm overhead extension L → R; the other side rests while one
   * works). Absent → each side is its own round, as before. A straight row is
   * unaffected; its sides already run back to back. See `supersetFlow`.
   */
  sideSwitchSec?: number;
  /**
   * The lift's cluster count changed (Program v2: the lateral raise 1 → 2).
   * While set, the engine judges only the first `from` clusters — the ones
   * that have a history — so the added cluster cannot read as a failed
   * session; it starts its own baseline. `since` is the change's date key.
   */
  clusterCountChange?: { from: number; to: number; since: string };
  /** Per-side loads on an L/R lift, pounds — each side is its own progression
   *  track (`side-tracks.ts`). A side absent here uses `targetLoad`. */
  sideLoads?: Partial<Record<Side, number>>;
  /**
   * A no-equipment lift's "make it harder" ladder (travel templates,
   * 2026-10-26): once any working set reaches `capReps` (20, or 15 per leg),
   * the next session gets harder in a fixed order — (1) a 3 s lowering and a
   * 1 s pause, (2) backpack load, (3) `harder`, the next variation. The call
   * replaces the engine's load step for this row (`ladderCall`). Absent on
   * every other row.
   */
  ladder?: { capReps: number; harder?: string };
  /** The gym's rack is in kg (travel gym, 2026-11-02): this row shows and takes
   *  kg, with the lb equivalent beside it. `targetLoad` and every logged weight
   *  stay in pounds, so the engine, volume and export read one unit. */
  loadUnit?: LoadUnit;
  /** The gym this row is programmed at ("Haven Gym", `travel-plan.ts`). The
   *  row reads only its own gym's sessions, and a first session is calibration. */
  awayGym?: string;
  /** The row shares its `exerciseId` with the lifter's home program: one lift
   *  record, but a session row carrying this is not home evidence — out of the
   *  home engine's reads, the e1RM chart and PRs (`exerciseHistory`). */
  linkedHome?: boolean;
  /** One-tap swaps for this row (`row-options.ts`). */
  alternatives?: RowAlternative[];
  /** The session may leave this row out; leaving it out is not a skip. */
  optional?: boolean;
  /** The load may be logged as a stack position (`WorkoutSet.plate`) instead
   *  of kg / lb: a selectorized stack with unmarked plates. */
  stackPositions?: boolean;
  /** Clusters carried from an earlier session that did not reach them. */
  carryover?: RowCarryover;
}

/** See {@link WorkoutTemplate.oneOff}. */
export interface OneOff {
  /** YYYY-MM-DD: archived on this day even if never logged. */
  archiveOn: string;
}

export interface WorkoutTemplate {
  id?: string;
  name: string;
  /** Protocol notes (e.g. "60-min cap. Cluster format…"). */
  notes?: string;
  /**
   * The programme version this template is written to — "v2.2" (owner,
   * 2026-10-22). A label for the export and for audits: nothing branches on
   * it. Written by the owner-data scripts only; the app's template saves merge,
   * so they carry it through untouched. Not the SESSION's `templateVersion`,
   * which records which draft (`v1` / `v2`) a session ran.
   */
  templateVersion?: string;
  /** Rest between mini-sets / straight sets, seconds. */
  restMiniSec?: number;
  /** Rest between clusters / exercises, seconds. */
  restClusterSec?: number;
  exercises: TemplateExercise[];
  /** Prescribed cardio (ADR-0025) — the analogue of `plannedSets`. Starting a
   *  session snapshots these into `WorkoutSession.cardio` as TARGETS, which
   *  render as placeholders and are committed to the real fields only when the
   *  block is actually performed. A prescription is not a record of work. */
  cardioBlocks?: PlannedCardioBlock[];
  /** Stable slug of the shipped starter this was cloned from, if any. */
  seedKey?: string;
  /** When the lifter archived this template (2026-10-24). Absent = active.
   *  Archived templates leave Start's list and the rotation but are never
   *  deleted — sessions keep referencing them by `templateId`. */
  archivedAt?: Date;
  /** Past N active minutes, what to drop first (`row-options.ts`). */
  timeCap?: TimeCap;
  /** "Gym busy" starts ON for this template's sessions (a private gym: any
   *  order). Absent = off, as before. */
  gymBusy?: boolean;
  /** A ONE-OFF, temporary template (owner, 2026-11-16): never in a rotation,
   *  and archived once a session of it is logged or on `archiveOn`
   *  (YYYY-MM-DD), whichever comes first (`oneOffsToArchive`). */
  oneOff?: OneOff;
  /** Free labels (owner, 2026-11-18: `travel kit`): the Archived list can
   *  restore every template sharing one in one tap (`archivedByTag`). */
  tags?: string[];
  /** The session length the lifter states, minutes, warm-up and set-up
   *  included (owner, 2026-11-18: Leg ≈ 60). Shown on Start's card instead of
   *  the app's estimate (`estimateTemplateDuration`), which counts work and rest. */
  expectedMin?: number;
  createdAt: Date;
  updatedAt: Date;
}

/** True when a set carries a logged value for its style: a duration for
 *  `time` exercises, otherwise a rep count. Filters unfilled scaffold sets. */
export function isLoggedSet(s: WorkoutSet, logStyle: LogStyle = DEFAULT_LOG_STYLE): boolean {
  return logStyle === 'time' ? s.durationSec != null : s.reps != null;
}

/** True when a set is TICKED done and carries its count — what a LIVE session
 *  means by "finished": the check badge, the "N/M" counts, and the "this lift
 *  is complete, open the next one" step. Not {@link isLoggedSet}: a count is
 *  typed before the tick (a cluster's 12, 4, 3 between minis), and reading it
 *  as done closed the card on the cluster's first tick (owner, 2026-10-23).
 *  What a session SAVES is still {@link isLoggedSet} — typed work is kept. */
export function isTickedSet(s: WorkoutSet, logStyle: LogStyle = DEFAULT_LOG_STYLE): boolean {
  return s.done === true && isLoggedSet(s, logStyle);
}

/**
 * Auto-default missing loads at the finish boundary. For each `weight-reps`
 * exercise, any LOGGED set (reps entered) with no positive weight inherits the
 * heaviest weight among its sibling sets — the correct load for cluster
 * training, where the activation + mini rows share one weight, and the common
 * data-entry gap where a row gets reps + RIR but the weight is left blank.
 *
 * Exercises with no loaded set keep their legitimate 0, so a genuine
 * bodyweight / isometric move (pull-up, plank — often mis-catalogued as
 * `weight-reps`) is never given a load it did not carry, and `time`/`bodyweight`
 * styles are skipped entirely. On such an exercise a logged set that stored NO
 * weight inherits an explicit sibling `0`: for a bodyweight lift `0` means "no
 * added load" and absent means "unknown" (CONTEXT.md, "Set load"), and one row
 * left blank beside two typed 0s is the grey `0` placeholder, not an unknown —
 * 2026-09-23's pull-up stored 0, 0, (none). An exercise where no set carries
 * any weight is left alone: nothing says what the load was. Pure;
 * apply alongside {@link isLoggedSet}-based pruning so a reps-but-no-weight row
 * can't persist into a completed session (ADR-0012: both apps call this).
 */
export function fillMissingClusterLoads<
  S extends WorkoutSet,
  E extends { logStyle?: LogStyle; sets: S[] },
>(exercises: E[]): E[] {
  return exercises.map((ex) => {
    const style = ex.logStyle ?? DEFAULT_LOG_STYLE;
    if (style !== 'weight-reps') return ex;
    const maxWeight = ex.sets.reduce((m, s) => Math.max(m, s.weight ?? 0), 0);
    // No loaded sibling → bodyweight/isometric: 0 is correct, and the only gap
    // worth closing is a blank beside an explicit 0.
    const fill = maxWeight > 0 ? maxWeight : ex.sets.some((s) => s.weight === 0) ? 0 : null;
    if (fill == null) return ex;
    let changed = false;
    const sets = ex.sets.map((s): S => {
      // A stack-position set (`plate`) has no mass on purpose: never given one.
      if (isLoggedSet(s, style) && s.plate == null && (s.weight == null || (fill > 0 && s.weight <= 0))) {
        changed = true;
        return { ...s, weight: fill };
      }
      return s;
    });
    return changed ? { ...ex, sets } : ex;
  });
}
