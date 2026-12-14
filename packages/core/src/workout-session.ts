import type { CardioBlock, CardioModality } from './cardio';
import { normalizeClusterGroups } from './cluster-groups';
import type { LoadUnit, SessionExercise, SetKind, WorkoutSession, WorkoutSet } from './workout';
import { switchRowUnit } from './gym-units';
import { canSwap, swapToAlternative } from './row-options';
import { type SupersetFields, withoutSuperset } from './superset';

/**
 * Every structural edit an in-progress workout accepts, as data.
 *
 * This exists because the mobile Train hook exposed **22 mutation callbacks**
 * whose semantics differed only in prose. Three of them — `editSet`,
 * `applySetPatch` and `setSetKind` — produced set edits that were
 * indistinguishable at the call site (`(i, j, patch) => …`) while their doc
 * comments said one wrote locally and needed a later `commitActive`, one
 * persisted atomically, and one also re-derived cluster groups. Picking the
 * wrong one silently failed to save a user's set. `editSet` and `applySetPatch`
 * in fact computed the **identical** next state; they differed only in whether
 * the write happened, which is a caller's concern and not a domain one — so
 * here they are one `patchSet` action and the write policy rides beside it.
 *
 * Out-of-range indices are a no-op returning the session unchanged, which is
 * what the callbacks did (a `.map` that matches nothing, a `.filter` that
 * removes nothing). It is now stated rather than emergent.
 */
export type SessionAction =
  /** Append an exercise, already resolved against the catalog by the caller. */
  | { type: 'addExercise'; exercise: SessionExercise }
  | { type: 'removeExercise'; exerciseIndex: number }
  /** Run a superset as straight sets for THIS workout only: its members lose
   *  their group here, never on the template. The session then records what
   *  was done, so the superset report counts it as unpaired. */
  | { type: 'unpairGroup'; group: string }
  /** Undo `unpairGroup`: put each member's superset fields back, by exercise id. */
  | { type: 'restoreSuperset'; fields: Record<string, SupersetFields> }
  /** Append one empty working set. Does NOT re-derive cluster groups — a
   *  working set appended after a cluster starts a new plain row. */
  | { type: 'addSet'; exerciseIndex: number }
  /** Append a cluster — one activation plus two mini sets — and renumber. */
  | { type: 'addCluster'; exerciseIndex: number }
  /** Append a rest-pause / cluster-set block (ADR-0040) and renumber: one
   *  PRESCRIBED continuation, plus the activation to hang it off when the
   *  exercise has none yet. The template editor could scaffold this and the
   *  live session could not, so a lift PROGRAMMED as rest-pause had no way to
   *  gain another block mid-workout — the user had to pick `continuation`
   *  out of the set-kind list by hand and know that it was the right one. */
  | { type: 'addBlock'; exerciseIndex: number }
  /** Patch one set's fields. Does NOT re-derive cluster groups; use
   *  `setSetKind` for a change that can form or dissolve a cluster. */
  | { type: 'patchSet'; exerciseIndex: number; setIndex: number; patch: Partial<WorkoutSet> }
  /** Change a set's kind and renumber — a kind change can form or dissolve a
   *  cluster, which is the whole reason this is not a `patchSet`. */
  | { type: 'setSetKind'; exerciseIndex: number; setIndex: number; kind: SetKind }
  | { type: 'removeSet'; exerciseIndex: number; setIndex: number }
  // ── Cardio (ADR-0025) ──
  // Cardio edits live in the SAME reducer as set edits, deliberately. The whole
  // reason this module exists is that the alternative — a callback per edit on
  // the hook — produced three mutations that were indistinguishable at the call
  // site. Giving cardio its own set of callbacks would rebuild exactly that.
  /** Append one empty block of `modality`, ready to be filled in. */
  | { type: 'addCardio'; modality: CardioModality }
  /** Patch one block's fields, by index into `session.cardio`. */
  | { type: 'patchCardio'; blockIndex: number; patch: Partial<CardioBlock> }
  | { type: 'removeCardio'; blockIndex: number }
  // ── Travel mode (2026-10-26) ──
  /** "Different equipment — not comparable": out of the engine's reads and
   *  out of e1RM / PRs (`WorkoutSession.notComparable`). */
  | { type: 'setNotComparable'; value: boolean }
  // ── kg / lb and row options (2026-11-05) ──
  /** The row reads and takes `unit`; unticked sets follow (`switchRowUnit`). */
  | { type: 'setRowUnit'; exerciseIndex: number; unit: LoadUnit }
  /** One-tap swap to the row's alternative `alternativeIndex` (`row-options.ts`). */
  | { type: 'swapExercise'; exerciseIndex: number; alternativeIndex: number; calibration: boolean }
  /** Replace the rows wholesale (the "kg or lb?" answer re-labels them). */
  | { type: 'setExercises'; exercises: SessionExercise[] };

/** A load typed or a set ticked records the unit it was in (`WorkoutSet.unit`):
 *  the patch's own, else the row's. A set already carrying one keeps it. */
function stampUnit(next: WorkoutSet, patch: Partial<WorkoutSet>, rowUnit: LoadUnit | undefined): WorkoutSet {
  if (next.unit !== undefined || !rowUnit || next.weight == null) return next;
  if (patch.weight === undefined && patch.done !== true) return next;
  return { ...next, unit: rowUnit };
}

/** The fields whose change after a tick is an EDIT of the set. */
const EDITED_FIELDS = ['weight', 'reps', 'rir', 'durationSec', 'done'] as const;

/**
 * A set ticked done records WHEN it was first completed (`WorkoutSet.loggedAt`,
 * the timer's auto-stop, `session-idle.ts`): stamped with `now` on its first
 * not-done → done flip and never moved again — an untick, a re-tick or an edit
 * keeps it (train audit round 2, A4). No clock (`now` absent — editing a
 * finished session) stamps nothing: the edit's time is not when it was lifted.
 *
 * A change to a set that was already completed (its weight, count, RIR, or an
 * untick / re-tick) stamps `lastEditedAt` with `editedAt`, which the caller
 * passes in a finished session too: that IS when it was edited.
 */
function stampLoggedAt(
  prev: WorkoutSet,
  next: WorkoutSet,
  patch: Partial<WorkoutSet>,
  now: Date | undefined,
  editedAt: Date | undefined,
): WorkoutSet {
  if (patch.done === true && prev.loggedAt === undefined && next.loggedAt === undefined && now) {
    return { ...next, loggedAt: now.toISOString() };
  }
  const completedBefore = prev.loggedAt !== undefined || prev.done === true;
  const edited = EDITED_FIELDS.some((k) => k in patch && patch[k] !== prev[k]);
  if (completedBefore && edited && editedAt) return { ...next, lastEditedAt: editedAt.toISOString() };
  return next;
}

/** One empty working set — the row every "add set" produces. */
export function newWorkoutSet(kind: SetKind = 'working'): WorkoutSet {
  return { kind, done: false };
}

/**
 * A cluster: one activation set followed by two mini sets.
 *
 * The shape is the domain rule, not a UI choice — `normalizeClusterGroups`
 * opens a new group at each `activation` and closes it at the next non-`mini`,
 * so activation-then-minis is what makes the rows render and persist as one
 * cluster. Callers append it through `addCluster`, which renumbers.
 */
export function newCluster(): WorkoutSet[] {
  return [
    { kind: 'activation', done: false },
    { kind: 'mini', done: false },
    { kind: 'mini', done: false },
  ];
}

/**
 * One empty manual block — what "add cardio" produces.
 *
 * `durationSec: 0` is load-bearing rather than a placeholder: `isLoggedCardioBlock`
 * reads a positive duration as proof the work happened, so a block sits invisible
 * to every roll-up, and is dropped on finish, until the user actually fills it in.
 */
export function newCardioBlock(modality: CardioModality): CardioBlock {
  return { modality, durationSec: 0, source: 'manual' };
}

/** Replace one exercise by index, leaving the session untouched if the index
 *  is out of range. */
function mapExercise(
  session: WorkoutSession,
  index: number,
  fn: (ex: SessionExercise) => SessionExercise,
): WorkoutSession {
  if (index < 0 || index >= session.exercises.length) return session;
  return { ...session, exercises: session.exercises.map((ex, i) => (i === index ? fn(ex) : ex)) };
}

/** Replace one set by index within an exercise, leaving it untouched if the
 *  index is out of range. */
function mapSets(
  ex: SessionExercise,
  fn: (sets: WorkoutSet[]) => WorkoutSet[],
): SessionExercise {
  return { ...ex, sets: fn(ex.sets) };
}

/**
 * Apply one {@link SessionAction} to a workout session, purely.
 *
 * Returns a new session; never mutates. Returns the SAME session reference when
 * the action changes nothing (an out-of-range index), so a caller can skip a
 * write on identity if it wants to.
 *
 * Deliberately non-generic. Both frontends declare structurally identical
 * `WorkoutSession`/`SessionExercise`/`WorkoutSet` shapes — the PWA in
 * `models/workout.ts`, the Expo app in `lib/workout.ts`, both mirroring
 * `firestore.rules` — so structural typing carries each app's own value in and
 * its own type back out without a cast, exactly as it already does for
 * {@link fillMissingClusterLoads}. The types stay un-barreled (see index.ts);
 * this function and {@link SessionAction} are exported function-only.
 */
export function applySessionAction(
  session: WorkoutSession,
  action: SessionAction,
  /** The clock, for {@link stampLoggedAt}. Absent = no set is time-stamped. */
  now?: Date,
  /** When this action happens, for a completed set's `lastEditedAt` — given
   *  while editing a finished session too. Defaults to `now`. */
  editedAt: Date | undefined = now,
): WorkoutSession {
  switch (action.type) {
    case 'setRowUnit':
      return mapExercise(session, action.exerciseIndex, (ex) => (ex.loadUnit === action.unit ? ex : switchRowUnit(ex, action.unit)));

    case 'swapExercise':
      return mapExercise(session, action.exerciseIndex, (ex) => {
        const alt = ex.alternatives?.[action.alternativeIndex];
        return alt && canSwap(ex) ? swapToAlternative(ex, alt, action.calibration) : ex;
      });

    case 'setExercises':
      return { ...session, exercises: action.exercises };

    case 'setNotComparable':
      if ((session.notComparable === true) === action.value) return session;
      return { ...session, notComparable: action.value };

    case 'addExercise':
      return { ...session, exercises: [...session.exercises, action.exercise] };

    case 'removeExercise':
      if (action.exerciseIndex < 0 || action.exerciseIndex >= session.exercises.length) {
        return session;
      }
      return {
        ...session,
        exercises: session.exercises.filter((_, i) => i !== action.exerciseIndex),
      };

    case 'unpairGroup': {
      if (!session.exercises.some((e) => e.supersetGroup === action.group)) return session;
      return {
        ...session,
        exercises: session.exercises.map((e) => {
          if (e.supersetGroup !== action.group) return e;
          return withoutSuperset(e);
        }),
      };
    }

    case 'restoreSuperset': {
      const ids = new Set(Object.keys(action.fields));
      if (!session.exercises.some((e) => ids.has(e.exerciseId))) return session;
      return {
        ...session,
        exercises: session.exercises.map((e) => (ids.has(e.exerciseId) ? { ...e, ...action.fields[e.exerciseId] } : e)),
      };
    }

    case 'addSet':
      return mapExercise(session, action.exerciseIndex, (ex) =>
        mapSets(ex, (sets) => [...sets, newWorkoutSet()]),
      );

    case 'addCluster':
      return mapExercise(session, action.exerciseIndex, (ex) =>
        mapSets(ex, (sets) => normalizeClusterGroups([...sets, ...newCluster()])),
      );

    case 'addBlock':
      return mapExercise(session, action.exerciseIndex, (ex) =>
        mapSets(ex, (sets) =>
          normalizeClusterGroups(
            sets.some((x) => x.kind === 'activation')
              ? [...sets, newWorkoutSet('continuation')]
              : [...sets, newWorkoutSet('activation'), newWorkoutSet('continuation')],
          ),
        ),
      );

    case 'patchSet':
      return mapExercise(session, action.exerciseIndex, (ex) =>
        mapSets(ex, (sets) =>
          sets.map((s, j) => (j === action.setIndex
            ? stampLoggedAt(s, stampUnit({ ...s, ...action.patch }, action.patch, ex.loadUnit), action.patch, now, editedAt)
            : s)),
        ),
      );

    case 'setSetKind':
      return mapExercise(session, action.exerciseIndex, (ex) =>
        mapSets(ex, (sets) =>
          normalizeClusterGroups(
            sets.map((s, j) => (j === action.setIndex ? { ...s, kind: action.kind } : s)),
          ),
        ),
      );

    case 'removeSet':
      return mapExercise(session, action.exerciseIndex, (ex) =>
        mapSets(ex, (sets) => normalizeClusterGroups(sets.filter((_, j) => j !== action.setIndex))),
      );

    case 'addCardio':
      return { ...session, cardio: [...(session.cardio ?? []), newCardioBlock(action.modality)] };

    case 'patchCardio': {
      const cardio = session.cardio ?? [];
      if (action.blockIndex < 0 || action.blockIndex >= cardio.length) return session;
      return {
        ...session,
        cardio: cardio.map((b, i) => (i === action.blockIndex ? { ...b, ...action.patch } : b)),
      };
    }

    case 'removeCardio': {
      const cardio = session.cardio ?? [];
      if (action.blockIndex < 0 || action.blockIndex >= cardio.length) return session;
      // An IMPORTED block remembers it was removed, or the next Health / Oura
      // import (matched by `sourceId`) puts it straight back.
      const sourceId = cardio[action.blockIndex].sourceId;
      return {
        ...session,
        cardio: cardio.filter((_, i) => i !== action.blockIndex),
        ...(sourceId ? { dismissedSourceIds: [...(session.dismissedSourceIds ?? []), sourceId] } : {}),
      };
    }
  }
}
