// Workout domain types for the Train tab: core's (`@macrolog/core/workout`),
// re-exported. The strength types were once a mobile copy of the PWA's models;
// that app is gone (ADR-0036) and 22 of 23 changes to the copy had to repeat a
// core change by hand (architecture review 2026-12-14). Mobile-only helpers
// (template → session snapshot, empty-set drops) stay below.

import { isWorkingSet, normalizeClusterGroups, snapshotSupersets } from '@macrolog/core';
import { isLoggedSet as isLoggedSetCore } from '@macrolog/core/workout';
import { isLoggedCardioBlock } from '@macrolog/core/cardio';
export type {
  Exercise,
  LogStyle,
  PlannedSet,
  ProgressionRule,
  SessionExercise,
  SessionStatus,
  SetKind,
  TemplateExercise,
  WorkoutSession,
  WorkoutSet,
  WorkoutTemplate,
} from '@macrolog/core/workout';
import type {
  Exercise,
  PlannedSet,
  SessionExercise,
  SetKind,
  WorkoutSession,
  WorkoutTemplate,
} from '@macrolog/core/workout';
import { DEFAULT_LOG_STYLE } from '@macrolog/core/workout';
export { DEFAULT_LOG_STYLE };

export type {
  CardioBlock,
  CardioModality,
  CardioProvider,
  CardioSource,
  PlannedCardioBlock,
} from '@macrolog/core/cardio';
import type { CardioBlock, PlannedCardioBlock } from '@macrolog/core/cardio';
export type { EffortStandard, RepBand } from '@macrolog/core/workout';
export type { ExerciseCategory, LoadChange, RepRange, TrainingPhase } from '@macrolog/core/workout';
export type { SetStructure } from '@macrolog/core/workout';

export type { LoadUnit, MuscleGroup } from '@macrolog/core/workout';








// ─── Templates ──────────────────────────────────────────────────
// An editable blueprint (ADR-0007). Starting a session SNAPSHOTS the
// template's exercises into the session doc, so later template edits never
// rewrite history. Shapes mirror src/app/models/workout.ts +
// firestore.rules isValidWorkoutTemplate. The mobile template editor authors
// every field below — clusters, cues and progression included. It writes
// `exercises` as a full overwrite, so a field the editor cannot see is a
// field the next mobile save deletes; keep the editor and this type in step.





export type TemplateDraft = Omit<WorkoutTemplate, 'id' | 'createdAt' | 'updatedAt'>;

/** Snapshot a template's exercises into fresh session exercises: each planned
 *  set becomes a scaffold {@link WorkoutSet} pre-filled with whatever the
 *  template prescribes, so the lifter confirms numbers instead of typing them.
 *
 *  Precedence for load is per-set `weight` → exercise `targetLoad`, because
 *  `targetLoad` is the one-number fallback that predates per-set targets and
 *  must keep working for every template written before them. Reps come only
 *  from the set: there has never been an exercise-level rep target, and
 *  `progression.targetReps` is a bump *trigger*, not a prescription — reading
 *  it here would silently pre-fill every set with a number the user never
 *  wrote as a target.
 *
 *  A rep RANGE prescribes its lower bound, which is the number you must beat;
 *  `repsMax` stays on the template as the goal to reach.
 *
 *  Reps/duration land in `targetReps`/`targetDurationSec`, NOT in
 *  `reps`/`durationSec` — {@link isLoggedSet} reads the latter as proof the
 *  set was performed, so writing them here would make finishing a session
 *  record every prescribed set as done. Weight is different and IS pre-filled
 *  outright: a load with no reps has never counted as a logged set, which is
 *  why `targetLoad` could always be seeded this way.
 *
 *  Unfilled scaffold rows are dropped by {@link dropEmptySets} on finish. An
 *  exercise with no planned sets gets one empty working set so it's loggable. */
export function templateToSessionExercises(template: WorkoutTemplate): SessionExercise[] {
  // A superset changes order and rest only: the sets below are built exactly
  // as for a straight exercise, and the group rides alongside.
  const supersets = snapshotSupersets(template.exercises);
  return template.exercises.map((ex, i) => {
    const style = ex.logStyle ?? DEFAULT_LOG_STYLE;
    const planned = ex.plannedSets.length ? ex.plannedSets : [{ kind: 'working' as SetKind }];
    return {
      exerciseId: ex.exerciseId,
      name: ex.name,
      targetLoad: ex.targetLoad,
      cues: ex.cues ?? [],
      logStyle: ex.logStyle,
      progression: ex.progression,
      sets: planned.map((ps) => ({
        kind: ps.kind,
        group: ps.group,
        weight: style === 'time' ? undefined : (ps.weight ?? ex.targetLoad),
        targetReps: style === 'time' ? undefined : ps.reps,
        targetDurationSec: style === 'time' ? ps.durationSec : undefined,
        ...(ps.label ? { label: ps.label } : {}),
        done: false,
      })),
      ...supersets[i],
      ...(ex.restClusterSec != null ? { restClusterSec: ex.restClusterSec } : {}),
      ...(ex.minClusterRestSec != null ? { minClusterRestSec: ex.minClusterRestSec } : {}),
      ...(ex.sideSwitchSec != null ? { sideSwitchSec: ex.sideSwitchSec } : {}),
      ...(ex.loadUnit ? { loadUnit: ex.loadUnit } : {}),
      ...(ex.awayGym ? { awayGym: ex.awayGym } : {}),
      ...(ex.linkedHome ? { linkedHome: true } : {}),
      ...(ex.alternatives?.length ? { alternatives: ex.alternatives } : {}),
      ...(ex.optional ? { optional: true } : {}),
      ...(ex.carryover ? { carryover: ex.carryover } : {}),
      ...(ex.stackPositions ? { stackPositions: true } : {}),
    };
  });
}

/**
 * Re-seed one lift's sets with the engine's call, so the boxes hold the load
 * the card tells the lifter to use. Owner, 2026-10-09: the card said
 * "20 lb · HOLD" over six sets pre-filled at the template's 25 — when the two
 * disagree, the card wins and the template's load stays one tap away on it.
 *
 * Only WORKING sets the template seeded move — those holding the template's
 * load, or nothing — the same sets a tap on the card moves
 * (`loadTargetIndices`). A warm-up or drop set is its own prescription, and so
 * is a planned set with a weight of its own. Only a `weight-reps` lift is
 * seeded: a bodyweight lift has no weight box, so a seeded load (an engine
 * "add 5 lb" on a pull-up) would be saved without the lifter ever seeing it.
 *
 * The template's load is its `targetLoad`, else the weight its first working
 * set prescribes (the editor writes per-set weights); either way it is
 * recorded as `targetLoad`, the session's note of what the template said that
 * day, which the card's "Template: X" line reads.
 */
export function seedCallLoad(se: SessionExercise, load: number | undefined): SessionExercise {
  if (load == null || (se.logStyle ?? DEFAULT_LOG_STYLE) !== 'weight-reps') return se;
  const templateLoad = se.targetLoad ?? se.sets.find((s) => isWorkingSet(s) && s.weight != null)?.weight;
  const fromTemplate = (w: number | undefined) =>
    w == null || (templateLoad != null && Math.abs(w - templateLoad) < 0.01);
  return {
    ...se,
    ...(templateLoad != null ? { targetLoad: templateLoad } : {}),
    sets: se.sets.map((s) => (isWorkingSet(s) && !s.done && fromTemplate(s.weight) ? { ...s, weight: load } : s)),
  };
}


export type ExerciseDraft = Omit<Exercise, 'id' | 'createdAt'>;
/** The lift settings a catalog edit can CLEAR: `null` deletes the field, so
 *  the engine falls back to its default (inferred category, the category's
 *  rep range, no entered steps, approximate Smith predictions, off). */
type ClearableExerciseField =
  | 'targetRepBand' | 'category' | 'repRange' | 'availableLoads'
  | 'smithBarEffectiveLb' | 'loadable' | 'microplates';
/** A catalog edit; `null` on a {@link ClearableExerciseField} deletes it. */
export type ExercisePatch = Omit<Partial<ExerciseDraft>, ClearableExerciseField> & {
  [K in ClearableExerciseField]?: ExerciseDraft[K] | null;
};
export type SessionDraft = Omit<WorkoutSession, 'id' | 'createdAt' | 'updatedAt'>;

// The types above stay local (the PWA's `models/workout.ts` holds a
// structurally identical copy — `@macrolog/core/workout` deliberately does not
// barrel its types, or the PWA's `export *` shims would clash). The FUNCTIONS
// are shared: they were duplicated here, in the PWA model, and in core, which
// is three places for one rule.

/** A set counts as logged only if it carries the count its log style needs:
 *  a duration for `time`, otherwise reps. Weight alone is scaffold. */
export { isLoggedSet } from '@macrolog/core/workout';

/** Ticked done with its count — a live session's "finished" (see core). */
export { isTickedSet } from '@macrolog/core/workout';

/** Total working volume (Σ weight×reps) of a session — for history rows. */
export { sessionVolume } from '@macrolog/core';

/** Drop unfilled scaffold sets from every exercise before a session is
 *  frozen as `completed`, then re-derive cluster `group` numbers on what
 *  remains (so no phantom-cluster gaps survive). */
export function dropEmptySets(exercises: SessionExercise[]): SessionExercise[] {
  return exercises.map((ex) => ({
    ...ex,
    sets: normalizeClusterGroups(ex.sets.filter((s) => isLoggedSetCore(s, ex.logStyle ?? DEFAULT_LOG_STYLE))),
  }));
}

// ─── Cardio (ADR-0025) ──────────────────────────────────────────

/**
 * Snapshot a template's prescribed cardio into scaffold blocks, the way
 * {@link templateToSessionExercises} does for sets.
 *
 * The prescription lands in `targetDurationSec` / `targetDistanceM` and
 * **never** in `durationSec` / `distanceM`: `isLoggedCardioBlock` reads the
 * latter as proof the work happened, so pre-filling them would record every
 * prescribed block as performed. `durationSec` starts at 0, which is exactly
 * what makes the block invisible to every roll-up until the user fills it in.
 *
 * This is the same footgun ADR-0007 already paid for once with `targetReps`.
 */
export function templateToSessionCardio(template: WorkoutTemplate): CardioBlock[] {
  return (template.cardioBlocks ?? []).map((pb) => ({
    modality: pb.modality,
    ...(pb.label !== undefined ? { label: pb.label } : {}),
    durationSec: 0,
    ...(pb.notes !== undefined ? { notes: pb.notes } : {}),
    ...(pb.targetDurationSec !== undefined ? { targetDurationSec: pb.targetDurationSec } : {}),
    ...(pb.targetDistanceM !== undefined ? { targetDistanceM: pb.targetDistanceM } : {}),
    ...(pb.targetHrMin !== undefined ? { targetHrMin: pb.targetHrMin } : {}),
    ...(pb.targetHrMax !== undefined ? { targetHrMax: pb.targetHrMax } : {}),
    source: 'manual' as const,
  }));
}

/** Drop unperformed scaffold blocks before a session is frozen as `completed`
 *  — the cardio twin of {@link dropEmptySets}. A prescription the user never
 *  did must not enter their training history. */
export function dropEmptyCardio(cardio: CardioBlock[] | undefined): CardioBlock[] | undefined {
  if (cardio === undefined) return undefined;
  return cardio.filter(isLoggedCardioBlock);
}

/** The zero-calorie marker a finished session writes, however much energy an
 *  imported block reported (ADR-0026 decision 5 / ADR-0024 decision 4). */
export { workoutMarkerEntry } from '@macrolog/core';
