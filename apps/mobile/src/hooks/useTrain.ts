import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useCachedState } from '@/hooks/useCachedState';
import { asError, feedChannel, useLedgerFeed } from '@/hooks/useLedgerFeed';
import { closeExpiredPauses, deleteWorkout, finishWorkout as finishWorkoutOp } from '@/lib/ledger-ops';
import { useAuth } from '@/lib/auth';
import {
  type PendingFinish,
  readPendingFinishes,
  recordPendingFinish,
  removePendingFinish,
} from '@/lib/active-session-journal';
import { createActiveSession } from '@/lib/active-session';
import { useOtaHold } from '@/lib/ota-hold';
import {
  addExercise as addExerciseDoc,
  addTemplate as addTemplateDoc,
  archiveTemplate as archiveTemplateDoc,
  unarchiveTemplate as unarchiveTemplateDoc,
  deleteExercise as deleteExerciseDoc,
  deleteSession as deleteSessionDoc,
  deleteTemplate as deleteTemplateDoc,
  editExercise as editExerciseDoc,
  mergeExercises as mergeExercisesDoc,
  setTrainingSettings,
  startSession,
  subscribeExercises,
  subscribeRecentSessions,
  subscribeTemplateDrafts,
  subscribeTemplates,
  updateSession,
  updateTemplate as updateTemplateDoc,
  commitDraftSwaps,
  deleteTemplateDraft,
  deleteTemplateWithDraft,
  clearUnitAsk as clearUnitAskDoc,
  setExerciseUnitByGym,
} from '@/lib/ledger';
import {
  type SessionAction,
  applySessionAction,
  findDuplicateExercise,
  dayBoundaryOf,
  newCardioBlock,
  newWorkoutSet,
  toRecommendationSnapshot,
  undoRemoval as applyUndoRemoval,
  planSwaps,
  rowPendingLoadTest,
  programAutoActivation,
  programVersion as programVersionOf,
  sessionVersionFor,
  engineCatalogOf,
  deloadProgress,
  deloadSessionExercises,
  type DayBoundary,
  type DeloadProgress,
  seedSideLoads,
  type ProgramVersion,
  sessionDurationMin,
  capDuration,
  moveInSession,
  canUndoMove,
  undoMoveRows,
  seededLoad,
  sessionCall,
  recommendOptionsFor,
  activeTravel,
  dayKeyAt,
  reentryFor,
  reentryPeriod,
  reentryRuleFor,
  reentrySessionExercises,
  travelPeriodsOf,
  isTravelTemplate,
  startUnit,
  unitByGymOf,
  gymKeyOf,
  gymLoadHint,
  type SwapPlan,
  type TemplateDraftDoc,
  canResume,
  finishedSegments,
  pausedSession,
  resumedSession,
  oneOffsToArchive,
  supersetOf,
} from '@macrolog/core';
import {
  type Exercise,
  type ExerciseDraft,
  type ExercisePatch,
  type LogStyle,
  type SessionExercise,
  type SessionDraft,
  type SetKind,
  type TemplateDraft,
  type TemplateExercise,
  type TrainingPhase,
  type WorkoutSession,
  type WorkoutTemplate,
  dropEmptyCardio,
  dropEmptySets,
  templateToSessionCardio,
  seedCallLoad,
  templateToSessionExercises,
} from '@/lib/workout';
import type { CardioModality } from '@macrolog/core/cardio';
import type { RecommendationSnapshot, Side } from '@macrolog/core/workout';
import { type TrainRemoval, undoCardioRemoval } from '@/lib/train-removal';
import { programSwitchWrites } from '@/lib/program-switch';
import {
  type SeedExercise,
  type SeedTemplate,
  fillMissingClusterLoads,
  findSeedExercise,
  findSeedExerciseByName,
  seedExerciseCues,
  seedExerciseName,
  seedTemplateExerciseCues,
  seedTemplateName,
  seedTemplateNotes,
} from '@macrolog/core';
import { rotationTemplates } from '@/components/train/WeeklyVolumeSheet';
import { useLocale } from '@/i18n';

/** Which half of the hook failed. `load` is the Firestore feed (the screen
 *  cannot show data it never received — `train.loadErr`); `save` is one of the
 *  write verbs (the data on screen is fine, the last change did not land —
 *  `train.saveErr`). */
export type TrainErrorKind = 'load' | 'save';

/** One exercise picked in the add sheet: a catalog entry (with the log style
 *  and set kind its row implies) or a shipped library movement. */
export type ActivePick =
  | { kind: 'catalog'; exercise: Exercise; logStyle: LogStyle; setKind: SetKind }
  | { kind: 'seed'; seed: SeedExercise };

/** What Finish hands {@link TrainState.finishWorkout}. `durationMin` is a
 *  length the lifter typed or a rule set (auto-end, the 150-min cap);
 *  `durationNote` says how (core `durationNoteFor`); `confirmedLong` lets a
 *  length over the cap through (core `capDuration`). */
export interface FinishInput {
  bodyweight?: number;
  sleepHours?: number;
  durationMin?: number;
  durationNote?: string;
  confirmedLong?: boolean;
}

export interface TrainState {
  loading: boolean;
  error: Error | null;
  /** Set alongside `error`; null when `error` is null. */
  errorKind: TrainErrorKind | null;
  /** Exercise catalog (alphabetical). */
  catalog: Exercise[];
  /** {@link catalog} as the progression engine reads it: each lift with the
   *  lifter's dumbbell step merged in (profile `dumbbellHalfSteps`, Program
   *  v2.1). Engine calls only — never written back: the rules' exercise
   *  allow-list has no such field. */
  engineCatalog?: Exercise[];
  /** An accepted deload week (Program v2.1, core `deload.ts`): active until
   *  every template of the rotation has a deload session. While a template is
   *  in `remaining`, starting it starts its deload session. */
  deload?: DeloadProgress;
  /** Accept a deload week (now), or end one (`null`) — profile
   *  `deloadStartedAt`. Rejects when the write fails. */
  setDeloadStartedAt?: (at: Date | null) => Promise<void>;
  /** Reusable workout templates, most-recently-updated first. */
  templates: WorkoutTemplate[];
  /** Superset drafts of the templates (2026-10-11), oldest first. */
  drafts: TemplateDraftDoc[];
  /** What switching these drafts on (`activate`) or back (`revert`) would
   *  write and warn about, one plan per draft — pure, no write. Null when a
   *  draft's live template no longer exists. */
  planDraftSwaps: (drafts: readonly TemplateDraftDoc[], mode: 'activate' | 'revert') => SwapPlan[] | null;
  /** Switch one or several drafts on or back, in ONE batch. Drafts already in
   *  the target state are skipped — a stale second tap never overwrites the
   *  way back. */
  switchDrafts: (drafts: readonly TemplateDraftDoc[], mode: 'activate' | 'revert', onLateFailure?: (e: unknown) => void) => Promise<void>;
  /** Delete a draft (an orphan, or one the lifter no longer wants). */
  deleteDraft: (draft: TemplateDraftDoc) => Promise<void>;
  /** Program v2 (`program.ts`): which version is live — undefined when there
   *  is no program — and the switch for all of its templates together. */
  programVersion: ProgramVersion | 'mixed' | undefined;
  switchProgram: (version: ProgramVersion, opts?: { onLateFailure?: (e: unknown) => void }) => Promise<void>;
  /** After a finish: the one automatic switch to v2, when this session is the
   *  one it waits for. `live` = the template as the finish left it. */
  maybeAutoSwitchProgram: (session: WorkoutSession, live?: WorkoutTemplate) => Promise<boolean>;
  /** The load test pending on a template row, judged on the load the
   *  session would seed; null when none. */
  pendingLoadTestFor: (row: TemplateExercise, templateId?: string) => { from: number; to: number } | null;
  /** Completed sessions, newest first. */
  recentSessions: WorkoutSession[];
  /** The in-progress session held in local state, or null. */
  active: WorkoutSession | null;
  /**
   * True until the DEVICE has answered whether a workout is open — the
   * journal and pending-finish reads `onOpen` starts. `loading` clears on the
   * cached sessions list, which can win that race on a cold start, and in
   * that window `active` is null for a workout that IS open: a Start button
   * (or Siri's "Start my next workout") then began a second session over it,
   * and the journal's answer lost to the new one (Train re-score 3, bug 2).
   * The server's answer is not waited for: offline it can take seconds, and a
   * session only the server knows was started on another device.
   */
  activePending: boolean;
  /**
   * True once the SERVER has answered "is a workout open?" (or could not be
   * asked, which leaves the journal's copy standing). Until then `active` may
   * be the journal's guess at a workout finished elsewhere. Questions about
   * the session ("Still training?") wait for this (S25 r10 Train-1).
   */
  activeConfirmed: boolean;
  saving: boolean;
  /** The diet phase the volume rules read (profile `trainingPhase`; absent →
   *  `cut`, where no cluster is ever added). */
  trainingPhase: TrainingPhase;
  /** The profile's day boundary, for day questions a screen asks of sessions. */
  dayBoundary: DayBoundary;
  /** Apply the engine's calls to the template on finish without a tap
   *  (profile `autoApplyProgression`; absent → false — a template is never
   *  changed silently). Read by the finish sheet; set in Settings. */
  autoApplyProgression: boolean;
  /** Dismiss the current error (the screen's Retry/close on a save error). */
  clearError: () => void;
  /** Begin a new empty active session. LOCAL-FIRST since 2026-10-04: the id
   *  is minted on the device, the session is on screen and journaled at once,
   *  and the create runs behind it — it no longer waits on the network, and a
   *  second tap while one is starting is a no-op (Train review bug 1). No-op
   *  if one is already active. */
  startWorkout: () => Promise<void>;
  /** Begin a session seeded from a template (snapshots its exercises +
   *  planned sets + prescribed cardio, stamps templateId/templateName).
   *  No-op if one is active. */
  startFromTemplate: (template: WorkoutTemplate) => Promise<void>;
  /** Begin a cardio-only session — one block, no exercises (ADR-0025). */
  startCardioWorkout: (modality: CardioModality) => Promise<void>;
  /** Create (id omitted) or overwrite (id given) a workout template. */
  saveTemplate: (draft: TemplateDraft, id?: string) => Promise<void>;
  /** Clone a shipped starter template: ensure its library exercises exist in
   *  the catalog (create the missing ones), then add the template. */
  cloneStarterTemplate: (seed: SeedTemplate) => Promise<void>;
  /** Delete a template; with `draftId`, its active superset draft goes in the
   *  same batch. */
  deleteTemplate: (id: string, draftId?: string) => Promise<void>;
  /** Archive a template (2026-10-24): it leaves Start's list and the rotation
   *  but is never deleted — sessions keep referencing it. */
  archiveTemplate: (id: string) => Promise<void>;
  /** The unit a lift was last used in, per gym (core `gym-units.ts`). */
  saveUnitByGym?: (exerciseId: string, map: Partial<Record<string, 'kg' | 'lb'>>) => Promise<void>;
  /** The one-time "kg or lb?" was answered: re-label the session it named
   *  (when given) and delete the question. */
  settleUnitAsk?: (relabel?: { sessionId: string; exercises: SessionExercise[] }) => Promise<void>;
  /** Bring an archived template back into Start's list. */
  unarchiveTemplate: (id: string) => Promise<void>;
  /** Create a catalog exercise, returning its id (used by the template
   *  editor when adding a free-typed exercise).
   *
   *  A typed name that EXACTLY matches a shipped library movement inherits its
   *  muscles, cues and `seedKey`. Before this, every hand-created exercise was
   *  written with `muscles: []` and no screen could ever set them, so the
   *  weekly cluster audit's `unattributed` list was unfixable by the user. */
  addCatalogExercise: (name: string, logStyle: LogStyle) => Promise<string>;
  /** Ensure a shipped library movement exists in the catalog and return its
   *  id and canonical (localized) name. Idempotent: an entry already cloned —
   *  by a starter template or by an earlier pick — is reused, so history and
   *  e1RM never split across a duplicate. */
  addLibraryExercise: (seed: SeedExercise) => Promise<{ id: string; name: string; logStyle: LogStyle }>;
  /** Add a shipped library movement straight to the active session — or, with
   *  `replaceIndex`, put it in place of the exercise there. */
  addLibraryExerciseToActive: (seed: SeedExercise, replaceIndex?: number) => Promise<void>;
  /** Append several picks to the live session at once — the add sheet's
   *  "Add (3)". Each library pick is resolved (and cloned into the catalog if
   *  missing) first; the session then changes ONCE, with one write, so three
   *  picks are not three whole-session writes racing each other. */
  addManyToActive: (picks: readonly ActivePick[]) => Promise<void>;
  /** Move one exercise of the live session. A one-step move (the ⋯ menu's
   *  Move up / Move down, a screen reader's actions, a one-slot drag) treats a
   *  superset as one unit; a longer drag can take a member out of its pair,
   *  reported in `left` so the screen can say so and offer `undoMove`. Returns
   *  where the moved exercise now sits. */
  moveExerciseInActive: (from: number, to: number) => { newIndex: number; left?: { name: string; group: string; before: SessionExercise[] } };
  /** Put the session's exercises back as they were before a move — only when
   *  nothing else changed the list since (same exercises). */
  undoMove: (before: SessionExercise[]) => void;
  /** Put back a set or exercise the live session just removed — the Undo on
   *  the "Set removed" / "Exercise removed" toast. The restore itself is core's
   *  `undoRemoval` (pure, tested there); this persists it. Not a
   *  `SessionAction` for the same reason `moveExerciseInActive` is not: it is
   *  the inverse of one, carrying the removed data, not an edit a screen
   *  composes. A no-op when the exercise a set belonged to is gone. Also
   *  takes a removed cardio block (`TrainRemoval`) — an imported Health
   *  block was one tap from gone with no way back (UX_AUDIT S20). */
  undoRemoval: (removal: TrainRemoval) => void;
  /** Edit a catalog exercise's fields (name / logStyle / muscles / cues /
   *  effort standard / band override — `targetRepBand: null` clears it). */
  editCatalogExercise: (id: string, patch: ExercisePatch) => Promise<void>;
  /** Delete a catalog exercise (sessions/templates keep their name snapshot). */
  deleteCatalogExercise: (id: string) => Promise<void>;
  /** Merge `fromId` into `toId`, rewriting every referencing session/template. */
  mergeCatalogExercises: (fromId: string, toId: string) => Promise<void>;
  /** Add an exercise to the active session, creating a catalog entry first
   *  if `exerciseId` is null (free-typed name). Not a `SessionAction` because
   *  it resolves against the catalog with a ledger WRITE before the pure
   *  append; it dispatches `addExercise` once it has an id. */
  addExerciseToActive: (
    name: string, logStyle: LogStyle, exerciseId?: string, kind?: SetKind,
    /** Replace the exercise at this index instead of appending ("Replace
     *  exercise" in the live ⋯ menu). Its set count is kept, unlogged. */
    replaceIndex?: number,
  ) => Promise<void>;
  /**
   * Apply one structural edit to the active session and persist it.
   *
   * Replaces the seven callbacks this interface used to carry
   * (`removeExercise`, `addSet`, `addCluster`, `editSet`, `applySetPatch`,
   * `setSetKind`, `removeSet`), three of which were indistinguishable at the
   * call site while their doc comments described different write behaviour.
   * The edit itself is `applySessionAction` in `@macrolog/core` — pure, and
   * unit-tested there rather than through a renderer.
   *
   * `defer: true` updates local state WITHOUT writing, for a per-keystroke
   * edit that `commitActive` flushes on blur. Everything else persists
   * immediately. That is the only axis the old callbacks actually varied on.
   *
   * Reads the session from a ref rather than a closed-over value, so the
   * stale-closure hazard the old `applySetPatch` warned about in prose is gone
   * structurally — and `dispatch` keeps a stable identity across renders.
   */
  dispatch: (action: SessionAction, opts?: { defer?: boolean }) => Promise<void>;
  /** Flush the local active session to Firestore (call on input blur, after
   *  any `dispatch(..., { defer: true })`). */
  commitActive: () => Promise<void>;
  /** Complete the workout: drop empty sets, flip to completed, mirror
   *  bodyweight → dailyWeights + sleep → dailySleep, mark the day exercised.
   *
   *  LOCAL-FIRST since 2026-10-04 (Train review bug 2): the session is moved
   *  to the device's pending-finish list and cleared from the screen at once;
   *  the writes run behind it and are replayed after a restart until they
   *  land. A write the server REFUSES puts the session back as active with
   *  the error set, so nothing is lost. Resolves `true` once the finish is
   *  recorded on the device, `false` when there was no active session or the
   *  device could not record it AND the network write failed — so the screen
   *  keeps the Finish sheet open and does not fire the review prompt on a
   *  failure. Never rejects. */
  /** `extras.durationMin` is the real length the lifter typed for a workout
   *  left open (train-ux F15); it wins over the start-to-tap interval. */
  finishWorkout: (extras: FinishInput) => Promise<boolean>;
  /** Abandon the active session (delete the doc). False when the delete
   *  failed (the tab's error says so) — the caller's "discarded" receipt
   *  waits for true (S25 r3 TR-12).
   *
   *  `hold` (S25 r8 SHELL-6): take it off the screen now but keep the doc,
   *  for the receipt's Undo — `undoDiscard` puts it back, `commitDiscard`
   *  deletes it (when the toast leaves). A held discard also commits when the
   *  app backgrounds, the tab unmounts, or another workout starts, so a kill
   *  inside the undo window cannot bring it back. */
  discardWorkout: (opts?: { hold?: boolean }) => Promise<boolean>;
  /** Put a held discard back on screen. False when there is none, or a
   *  workout is already live. */
  undoDiscard: () => boolean;
  /** Delete a held discard. True when there was none. */
  commitDiscard: () => Promise<boolean>;
  /**
   * Paused sessions (2026-11-04, core `session-pause.ts`), newest first —
   * stopped partway, resumable in the same record until the end of their day.
   * Live from the sessions listener; out of `recentSessions` (completed only).
   */
  paused: WorkoutSession[];
  /** Pause the live workout: its part closes, it leaves the screen as
   *  `paused`, its unlogged sets kept for the resume. */
  pauseWorkout: () => Promise<void>;
  /** Resume a paused session in the same record (a new part opens). False when
   *  another workout is open or its window has passed. */
  resumeSession: (id: string) => boolean;
  deleteSession: (id: string) => Promise<void>;
  /** True while a COMPLETED session is loaded into `active` for editing (not a
   *  fresh in-progress workout) — drives the edit-specific chrome so "Discard"
   *  (delete) and the finish/bodyweight prompt don't apply to history edits. */
  editingExisting: boolean;
  /** Load a completed session into `active` as a working copy for editing. No
   *  status change (mirrors the web session-sheet: edits live-write via the
   *  same set callbacks). No-op if a workout is already active. */
  reopenSession: (session: WorkoutSession) => void;
  /** Finish editing a reopened session: flush the last edit and close, leaving
   *  it completed as it was — no bodyweight prompt, no re-mark-exercised. */
  finishEdit: () => Promise<void>;
  /** Cancel a reopened-session edit: since set edits live-write, this restores
   *  the session's pre-edit exercises to Firestore and closes the editor. */
  cancelEdit: () => Promise<void>;
}

/**
 * Finishes whose writes are out right now, by session id — shared by every
 * mount of the hook, because the replay on a remount must not start a second
 * copy of a finish the previous mount is still waiting on.
 */
const finishesInFlight = new Set<string>();
/** Sessions whose Finish was tapped on this device and has not returned yet.
 *  With `finishesInFlight` it is what tells "completed here" from "completed
 *  somewhere else" when the sessions listener reports a status (`serverSaw`). */
const finishingHere = new Set<string>();
const finishedByThisDevice = { has: (id: string) => finishesInFlight.has(id) || finishingHere.has(id) };

/**
 * Everything an edit of a finished session can change, as it was at reopen.
 *
 * Cancel restored `exercises` alone until 2026-10-15, but the editor live-
 * writes cardio blocks (and their RPE), dismissed imports and the duration
 * too — so a cancelled edit kept all of those. Every editable field is put
 * back. A field the edit ADDED to a session that never had it is reset to its
 * empty value where one exists (`cardio: []`, `dismissedSourceIds: []`); a
 * `durationMin` added by the edit stays — a patch cannot delete a field.
 */
export function editRestorePatch(original: WorkoutSession): Partial<SessionDraft> {
  return {
    date: original.date,
    exercises: original.exercises,
    cardio: original.cardio ?? [],
    dismissedSourceIds: original.dismissedSourceIds ?? [],
    ...(original.durationMin !== undefined ? { durationMin: original.durationMin } : {}),
    ...(original.bodyweight !== undefined ? { bodyweight: original.bodyweight } : {}),
    ...(original.sleepHours !== undefined ? { sleepHours: original.sleepHours } : {}),
    ...(original.nextNotes !== undefined ? { nextNotes: original.nextNotes } : {}),
  };
}

/** Test seam — a runtime restart forgets what was in flight. */
export function __resetFinishesInFlight(): void {
  finishesInFlight.clear();
  finishingHere.clear();
}

/**
 * `try { return await work(); } finally { done(); }`, out here at module
 * level. React Compiler cannot lower a `finally` (nor a `try` without a
 * `catch`) and skips the WHOLE function containing one — inside `useTrain`
 * that cost every callback the hook returns its memoization. Same contract as
 * the inline form: `done` runs on success, on a rejection and on a sync
 * throw, and the error still propagates.
 */
async function withFinally<T>(work: () => Promise<T>, done: () => void): Promise<T> {
  try {
    return await work();
  } finally {
    done();
  }
}

/** {@link withFinally} for synchronous work. */
function withFinallySync<T>(work: () => T, done: () => void): T {
  try {
    return work();
  } finally {
    done();
  }
}

export function useTrain(): TrainState {
  const { user, profile } = useAuth();
  const uid = user?.uid;
  const locale = useLocale();
  // Cached to disk on the way in, same as Today's slices. The setters are the
  // ones `onSnapshot` already calls, so the write-through is invisible here.
  const [catalog, setCatalog] = useCachedState<Exercise[]>(uid, 'exercises', []);
  const halfSteps = profile?.dumbbellHalfSteps;
  const engineCatalog = useMemo(() => engineCatalogOf(catalog, { dumbbellHalfSteps: halfSteps }), [catalog, halfSteps]);
  const [templates, setTemplates] = useCachedState<WorkoutTemplate[]>(uid, 'templates', []);
  const [drafts, setDrafts] = useState<TemplateDraftDoc[]>([]);
  /** The drafts as the listener last delivered them — read at the moment a
   *  switch is written, not as the confirm sheet's render saw them. */
  const draftsRef = useRef<TemplateDraftDoc[]>([]);
  useEffect(() => {
    draftsRef.current = drafts;
  }, [drafts]);
  const [recentSessions, setRecentSessions, sessionsFromCache] = useCachedState<WorkoutSession[]>(
    uid,
    'workoutSessions',
    [],
  );
  // Through a ref for `deleteSession`, which looks one workout up at the tap
  // and must not change identity with every snapshot.
  const recentSessionsRef = useRef(recentSessions);
  useEffect(() => {
    recentSessionsRef.current = recentSessions;
  }, [recentSessions]);
  const [active, setActiveState] = useState<WorkoutSession | null>(null);
  const [paused, setPaused] = useState<WorkoutSession[]>([]);
  // Per uid: a refocus re-reads the journal but never puts the screen back
  // behind a spinner it already left.
  const [activeResolvedFor, setActiveResolvedFor] = useState<string | null>(null);
  const activePending = uid != null && activeResolvedFor !== uid;
  const [activeConfirmedFor, setActiveConfirmedFor] = useState<string | null>(null);
  const activeConfirmed = uid != null && activeConfirmedFor === uid;
  // The profile through a ref: the finish replay runs from `onOpen`, whose
  // closure is captured once per focus, and must read today's day boundary.
  const profileRef = useRef(profile);
  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  const [editingExisting, setEditingExisting] = useState(false);
  const [saving, setSaving] = useState(false);
  // ONE error slot for both halves of the hook: the eight write verbs record
  // theirs here, and the feed is told to route a listener failure into the same
  // one rather than a second slot the screen would have to merge. The KIND
  // rides along so the screen can say "could not load" vs "did not save" —
  // until 2026-09-28 every failure rendered as the load message.
  const [errorState, setErrorState] = useState<{ error: Error; kind: TrainErrorKind } | null>(null);
  const error = errorState?.error ?? null;
  const errorKind = errorState?.kind ?? null;
  /** The write verbs' setter. */
  const setError = useCallback(
    (e: Error | null) => setErrorState(e ? { error: e, kind: 'save' } : null),
    [],
  );
  /** The feed's setter. */
  const setLoadError = useCallback(
    (e: Error | null) => setErrorState(e ? { error: e, kind: 'load' } : null),
    [],
  );

  /**
   * The active session (`lib/active-session.ts`): the workout on screen and the
   * rule for which copy of it wins — this runtime's, the device journal's or
   * the server's. Built once; it tells React through the four setters, all of
   * which keep one identity for the hook's life.
   *
   * Every mutation reads `activeSession.peek()` instead of a closed-over
   * `active`: a callback fired from a handler React has not re-rendered yet
   * cannot hold a stale session, and `dispatch` keeps one identity across a
   * whole workout instead of churning on every keystroke.
   *
   * Declared ABOVE the feed, whose `onOpen` calls it: a closure naming a
   * binding declared further down made it a reassignable one to React
   * Compiler, which then skipped the whole hook.
   */
  const [activeSession] = useState(() =>
    createActiveSession({
      onChange: setActiveState,
      onSaving: setSaving,
      onError: setError,
      onResolved: setActiveResolvedFor,
      onConfirmed: setActiveConfirmedFor,
    }),
  );
  /** Every write to `active` goes through the active session; nothing sets
   *  the state directly. */
  const setActive = useCallback(
    (next: WorkoutSession | null) => activeSession.set(uid, next),
    [uid, activeSession],
  );
  /** Persist the current local active session. */
  const persist = useCallback(
    (session: WorkoutSession) => activeSession.persist(uid, session),
    [uid, activeSession],
  );

  /** A discard's copy, kept for its receipt's Undo (S25 r8 SHELL-6). The doc
   *  is deleted AT ONCE, as before: an r8 version that kept the doc until the
   *  toast left showed the discarded workout back on screen under its own
   *  "Upper A discarded" toast (the r9 capture, Finish → Discard), because a
   *  live doc still reads as the active workout. Undo writes the copy back
   *  (`persist` recreates a doc that is gone); the toast leaving drops it. */
  const heldDiscard = useRef<{ uid: string; session: WorkoutSession } | null>(null);
  const commitDiscard = useCallback(async () => {
    heldDiscard.current = null;
    return true;
  }, []);

  // Flush the journal whenever the app leaves the foreground or the tab
  // blurs — the two moments a debounced write could otherwise be lost. A
  // held discard is deleted then too: a kill inside the undo window must not
  // bring the workout back on the next launch.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') {
        void activeSession.flush();
        void commitDiscard();
      }
    });
    return () => {
      sub.remove();
      void activeSession.flush();
      void commitDiscard();
    };
  }, [activeSession, commitDiscard]);
  useFocusEffect(
    useCallback(() => () => void activeSession.flush(), [activeSession]),
  );

  // Focus-gated so the Train tab drops its live listeners when it blurs
  // (battery/network). Re-subscribes + reloads the active session on refocus.
  // See useToday. The three `subscribe*` calls stay this hook's own (ADR-0016).
  const feed = useLedgerFeed({
    uid,
    label: 'Train',
    gate: 'focus',
    onError: setLoadError,
    onOpen: ({ uid: u, alive }) => {
      // Finishes recorded on the device and not yet heard by the server — a
      // restart since, or still in flight. Replayed until each lands.
      const finishes = readPendingFinishes(u);
      void finishes.then((list) => list.forEach((entry) => runFinish(u, entry)));
      // One-shot load of any in-progress session so set edits aren't clobbered
      // by a live subscription mid-typing: the device's journal first, then
      // the server's answer (`activeSession.open`).
      activeSession.open(u, { alive, finishes });
    },
    channels: () =>
      uid
        ? [
            feedChannel({
              key: 'exercises',
              settles: 'none',
              open: (deliver) => subscribeExercises(uid, deliver),
              apply: setCatalog,
            }),
            feedChannel({
              key: 'templates',
              settles: 'none',
              open: (deliver) => subscribeTemplates(uid, deliver),
              apply: setTemplates,
            }),
            // Superset drafts: optional, so a refused read delivers [] rather
            // than failing the feed (`subscribeTemplateDrafts`).
            feedChannel({
              key: 'templateDrafts',
              settles: 'none',
              open: (deliver) => subscribeTemplateDrafts(uid, deliver),
              apply: setDrafts,
            }),
            feedChannel<WorkoutSession[], 'sessions'>({
              key: 'sessions',
              // Only a SERVER answer ends the spinner on its own. An offline
              // listener's immediate empty cache hit is not an answer — the
              // disk cache (`sessionsFromCache`) or an error releases it.
              settles: 'server',
              open: (deliver, fail) => subscribeRecentSessions(uid, 50, deliver, fail),
              // Recent list shows completed sessions; the active one (if any)
              // is surfaced separately via `onOpen` above.
              //
              // The live workout's doc is in this window, so every set edit
              // re-delivers all 50 with the completed ones unchanged. That is
              // a no-op by the time it lands: `useCachedState`'s equality skip
              // keeps the held array (and skips the disk write), so the memos
              // keyed on `recentSessions` and the memoized ExerciseCards hold
              // (`perf-keystroke-churn.test.ts`).
              apply: (sessions: WorkoutSession[], provenance) => {
                // Completed somewhere else (another device, a data script):
                // the copy held here is no longer the live one.
                activeSession.serverSaw(uid, sessions, finishedByThisDevice);
                setRecentSessions(
                  sessions.filter((x) => x.status === 'completed'),
                  provenance,
                );
                setPaused(sessions.filter((x) => x.status === 'paused'));
              },
            }),
          ]
        : [],
    deps: [uid],
  });

  // A workout in progress is not a moment to restart the runtime: an OTA
  // `reloadAsync` drops every set edit still queued in the SDK's memory-only
  // write queue (2026-10-02, `active-session-journal.ts`). Deferred, not
  // cancelled — it applies on the next foreground after Finish or Discard.
  useOtaHold(active?.status === 'active');

  // `feed.answered.sessions` replaces a plain `loading` flag, and the
  // distinction is the bug it fixes. The old flag started true and was cleared
  // in exactly ONE place — the sessions success callback — so an errored
  // listener (offline, a dropped connection) left it true forever. train.tsx
  // checks `loading` BEFORE it renders anything, and the `train.loadErr` string
  // it already has lives inside StartView, i.e. the else branch, so the one
  // screen that could explain the failure was unreachable exactly when it was
  // needed. The spinner now ends at whichever comes first — a server snapshot,
  // a cache hit, or an error — mirroring useToday.
  const loading = !feed.answered.sessions && !sessionsFromCache && !feed.failed;

  // One in-flight guard for every starter. `activeRef` alone is not one: it
  // was set only AFTER the create's round trip, so each tap on a slow or dead
  // connection queued another `status: 'active'` document (Train review
  // bug 1). The session is now on screen before any network, which closes
  // that window by itself; this keeps a re-entrant double tap out of it too.
  const starting = useRef(false);

  /**
   * Begin a live session from a draft: id minted HERE, session on screen and
   * journaled at once, create sent behind it. The create's failure surfaces as
   * a save error on the session itself (Train review bug 3), and a later edit
   * re-sends the whole document if the create never landed (`persist`).
   *
   * Both starters route their failure into `error` rather than letting the
   * promise reject. An uncaught reject here is not silent — it reaches Sentry
   * as an `onunhandledrejection` with no stack frames and no screen name, which
   * is exactly how IGNIA-MOBILE-6 arrived: unreadable, and invisible to the
   * user, who just saw the button do nothing.
   */
  const begin = useCallback(
    (draft: SessionDraft) => {
      if (!uid || activeSession.peek() || starting.current) return;
      // A new workout ends the last one's undo window.
      void commitDiscard();
      starting.current = true;
      withFinallySync(
        () => activeSession.begin(uid, draft),
        () => {
          starting.current = false;
        },
      );
    },
    [uid, activeSession, commitDiscard],
  );

  const startWorkout = useCallback(async () => {
    begin({ status: 'active', date: new Date(), exercises: [] });
  }, [begin]);

  /**
   * Start a session that is cardio only — a run with no lifting.
   *
   * Not a variant of {@link startWorkout} with a follow-up dispatch, because
   * that would write the doc twice and leave a window where an empty session
   * exists. It is the same session shape either way: `exercises: []` plus one
   * block, which is what keeps a run inside Train's single history rather than
   * in a second one (ADR-0025).
   */
  const startCardioWorkout = useCallback(
    async (modality: CardioModality) => {
      begin({
        status: 'active',
        date: new Date(),
        exercises: [],
        cardio: [newCardioBlock(modality)],
      });
    },
    [begin],
  );

  // The accepted deload week, over the rotation's templates — the same set
  // the weekly volume reads (`rotationTemplates`).
  const deloadStartedAt = profile?.deloadStartedAt ?? undefined;
  // The rotation is read AS OF the day the week was accepted, so it cannot
  // grow under a running deload (a template entering the 28-day window would
  // re-open a finished week) or wait on a template nobody runs.
  const deload = useMemo(() => {
    const programIds = new Set(drafts.filter((d) => d.program === 'v2').map((d) => d.draftOf));
    const asOf = deloadStartedAt?.getTime() ?? Date.now();
    const templateIds = rotationTemplates(templates, programIds, recentSessions.filter((s) => s.date.getTime() <= asOf), asOf)
      .flatMap((tp) => (tp.id ? [tp.id] : []));
    return deloadProgress({ startedAt: deloadStartedAt, templateIds, sessions: recentSessions, now: new Date() });
  }, [deloadStartedAt, drafts, templates, recentSessions]);

  const setDeloadStartedAt = useCallback(
    async (at: Date | null) => {
      if (!uid) return;
      await setTrainingSettings(uid, { deloadStartedAt: at });
    },
    [uid],
  );

  /**
   * The unit each lift starts in and, at an away gym, the load hint
   * (2026-11-05, core `gym-units.ts`): the last unit used for the lift at this
   * gym, else the row's, else kg on a trip, else the account's — written onto
   * the row so every set reads in it. A row at an away gym with no load yet
   * gets the hint's load (last load there, else home −10 %).
   */
  const withStartUnits = useCallback(
    (exercises: SessionExercise[], travel: boolean): SessionExercise[] => {
      const completed = recentSessions.filter((s) => s.status === 'completed');
      return exercises.map((se) => {
        if ((se.logStyle ?? 'weight-reps') !== 'weight-reps') return se;
        const cat = catalog.find((c) => c.id === se.exerciseId);
        const unit = startUnit({
          remembered: unitByGymOf(cat?.unitByGym)[gymKeyOf(se.awayGym)],
          rowUnit: se.loadUnit,
          travel,
          unitSystem: profile?.unitSystem,
        });
        let out: SessionExercise = se.loadUnit === unit ? se : { ...se, loadUnit: unit };
        if (se.awayGym && !se.sets.some((x) => x.weight != null && x.weight > 0)) {
          const hint = gymLoadHint(completed, { exerciseId: se.exerciseId, name: se.name, awayGym: se.awayGym });
          if (hint) out = { ...out, sets: out.sets.map((x) => (x.kind === 'warmup' || x.kind === 'drop' ? x : { ...x, weight: hint.lb })) };
        }
        return out;
      });
    },
    [recentSessions, catalog, profile],
  );

  const saveUnitByGym = useCallback(
    async (exerciseId: string, map: Partial<Record<string, 'kg' | 'lb'>>) => {
      if (uid) await setExerciseUnitByGym(uid, exerciseId, map);
    },
    [uid],
  );
  const settleUnitAsk = useCallback(
    async (relabel?: { sessionId: string; exercises: SessionExercise[] }) => {
      if (!uid) return;
      if (relabel) await updateSession(uid, relabel.sessionId, { exercises: relabel.exercises });
      await clearUnitAskDoc(uid);
    },
    [uid],
  );

  const startFromTemplate = useCallback(
    async (template: WorkoutTemplate) => {
      if (!uid || activeSession.peek()) return;
      // A deload week owes this template its deload session: the template's
      // own loads, half the clusters, RIR 3 (core `deloadSessionExercises`).
      // No engine call is frozen on it — the engine never reads a deload.
      if (template.id && deload.active && deload.remaining.includes(template.id)) {
        const version = sessionVersionFor(template, draftsRef.current);
        begin({
          status: 'active',
          date: new Date(),
          templateId: template.id,
          templateName: template.name,
          // The template's loads per SIDE too: an L/R lift's sides are
          // their own tracks (`seedSideLoads`, as a normal start does).
          exercises: withStartUnits(deloadSessionExercises(templateToSessionExercises(template).map((se) => {
            const sideLoads = template.exercises.find((e) => e.exerciseId === se.exerciseId)?.sideLoads;
            return sideLoads ? seedSideLoads(se, sideLoads) : se;
          })), activeTravel(dayKeyAt(new Date(), dayBoundaryOf(profile)), travelPeriodsOf(profile)) != null),
          cardio: templateToSessionCardio(template),
          deload: true,
          ...version,
        });
        return;
      }
      // The engine's call for each lift is FROZEN onto the session at start
      // (progression engine: "every override must be logged"). It is computed
      // from the same completed history the card reads, so what the session
      // stores is exactly what the lifter was shown. A lift the engine has
      // nothing to say about (`none`) gets no snapshot.
      const completed = recentSessions.filter((s) => s.status === 'completed');
      const exercises = templateToSessionExercises(template).map((scaffold) => {
        const row = template.exercises.find((e) => e.exerciseId === scaffold.exerciseId);
        if (!row) return scaffold;
        // The same history the card reads (a baseline marker cuts it off),
        // and a load the lifter set after that session is the plan (10/7: lat
        // pulldown 80 → 90, which the read alone would call "add load: 85").
        const { rec, basedOn, sides, history } = sessionCall(row, completed, engineCatalog.find((e) => e.id === scaffold.exerciseId) ?? null, undefined, template.id);
        // The lift's first session at an away gym is calibration (core
        // `SessionExercise.calibration`): RIR 2 on the activation.
        const se = row.awayGym && history.length === 0 ? { ...scaffold, calibration: true } : scaffold;
        // An L/R lift: each side is its own track — its own call, its own
        // load (Program v2, core `side-tracks.ts`).
        if (sides) {
          const loads: Partial<Record<Side, number>> = {};
          const snaps: Partial<Record<Side, RecommendationSnapshot>> = {};
          for (const side of ['L', 'R'] as const) {
            const call = sides[side];
            if (!call) continue;
            const load = seededLoad(call.rec, row.sideLoads?.[side] ?? row.targetLoad);
            if (load != null) loads[side] = load;
            if (call.rec.action !== 'none') snaps[side] = toRecommendationSnapshot(call.rec, call.basedOn);
          }
          const seeded = seedSideLoads(se, loads);
          return Object.keys(snaps).length ? { ...seeded, sideRecommendations: snaps } : seeded;
        }
        if (rec.action === 'none') return se;
        // The sets hold the card's load, not the template's, when the two
        // differ (owner, 2026-10-09: "says HOLD 20, filled 25").
        return { ...seedCallLoad(se, rec.load), recommendation: toRecommendationSnapshot(rec, basedOn) };
      });
      // The version this template runs as (its label, "v2.4", and the Program
      // v2 draft marker), frozen on the session.
      const version = sessionVersionFor(template, draftsRef.current);
      // Travel mode (core `reentry.ts`): a gym session during a trip after a
      // week without one, or a template's first session after the trip, is a
      // re-entry — loads −10 % on a real step, RIR 2, never read by the engine.
      // A gym session during a trip is another gym's equipment, "not
      // comparable" by default (the lifter can switch it off in the session).
      const periods = travelPeriodsOf(profile);
      const boundary = dayBoundaryOf(profile);
      const today = dayKeyAt(new Date(), boundary);
      const travelIds = new Set(templates.flatMap((tp) => (tp.id && isTravelTemplate(tp) ? [tp.id] : [])));
      const reentry = reentryFor({
        templateId: template.id, today, sessions: completed, periods, travelTemplateIds: travelIds,
        templateCreatedAt: template.createdAt, boundary,
      });
      // The trip's per-template rule (2026-11-18: legs −10 % RIR 2, upper −5 %
      // normal effort); a travel re-entry or a trip without rules → −10 %, RIR 2.
      const reentryRule = reentry ? reentryRuleFor(reentry, template.id, reentryPeriod(today, periods)) : undefined;
      const awayGym = !isTravelTemplate(template) && activeTravel(today, periods) != null;
      const stepFor = (exerciseId: string) => {
        const row = template.exercises.find((e) => e.exerciseId === exerciseId) ?? null;
        const cat = engineCatalog.find((e) => e.id === exerciseId) ?? null;
        const { config } = recommendOptionsFor(row, cat);
        return { loadSteps: config?.loadSteps, stepLb: config?.stepLb ?? 5, loadGrid: config?.loadGrid, assisted: cat?.assisted === true };
      };
      begin({
        status: 'active',
        date: new Date(),
        templateId: template.id,
        templateName: template.name,
        exercises: withStartUnits(reentry ? reentrySessionExercises(exercises, stepFor, reentryRule) : exercises, activeTravel(today, periods) != null),
        cardio: templateToSessionCardio(template),
        ...version,
        ...(reentry ? { reentry, reentryRule } : {}),
        // A one-off (core `WorkoutTemplate.oneOff`, 2026-11-16) is a gym that
        // will not be seen again: out of e1RM charts and PRs from the start.
        ...(awayGym || template.oneOff ? { notComparable: true } : {}),
      });
    },
    [uid, begin, recentSessions, engineCatalog, deload, profile, templates, withStartUnits, activeSession],
  );

  /**
   * Run (or replay) one recorded finish against the server, and forget it
   * once it lands. Idempotent across the two callers — the finish itself and
   * the replay on the next mount — through `finishesInFlight`.
   *
   * A REFUSED write (the SDK retries network failures on its own, so a
   * rejection here is permanent: rules, a deleted account) does not lose the
   * workout: it is put back on screen as active, with the error, where Finish
   * can be tried again or the session discarded on purpose.
   *
   * **Only when the screen is free.** With another workout already open the
   * refused one cannot be shown, and until 2026-10-15 it was dropped from the
   * pending list anyway — the workout was simply gone. It now STAYS in the
   * list, the error says so, and the next mount replays it (and, if refused
   * again with the screen free, puts it back on screen). The pending entry is
   * removed only once the active journal holds the session, so there is never
   * a moment with no durable copy.
   */
  const runFinish = useCallback(
    (u: string, entry: PendingFinish) => {
      const id = entry.session.id;
      if (!id || finishesInFlight.has(id)) return;
      finishesInFlight.add(id);
      // ADR-0030: the boundary is derived here, from the profile the auth
      // context already holds, and passed down rather than re-read. The
      // finish instant is the tap's (`savedAt`), so the extras land on the day
      // they were typed even when this is a replay the next morning.
      finishWorkoutOp(u, entry.session, dayBoundaryOf(profileRef.current), {
        ...entry.extras,
        finishedAt: new Date(entry.savedAt),
      })
        .then(() => removePendingFinish(u, id))
        .catch((e) => {
          setError(asError(e, 'Finish failed'));
          if (activeSession.peek() || u !== uid) return; // kept; replayed on the next mount
          setActive({ ...entry.session, status: 'active' });
          // The journal holds it now — only then is the pending copy dropped
          // (otherwise a Discard of the restored session would be undone by
          // the next mount replaying its finish).
          void activeSession.flush().then(() => removePendingFinish(u, id));
        })
        .finally(() => finishesInFlight.delete(id));
    },
    [uid, setActive, setError, activeSession],
  );

  const saveTemplate = useCallback(
    async (draft: TemplateDraft, id?: string) => {
      if (!uid) return;
      if (id) await updateTemplateDoc(uid, id, draft);
      else await addTemplateDoc(uid, draft);
    },
    [uid],
  );

  const deleteTemplate = useCallback(
    async (id: string, draftId?: string) => {
      if (!uid) return;
      if (draftId) await deleteTemplateWithDraft(uid, id, draftId);
      else await deleteTemplateDoc(uid, id);
    },
    [uid],
  );

  const archiveTemplate = useCallback(
    async (id: string) => {
      if (!uid) return;
      await archiveTemplateDoc(uid, id);
    },
    [uid],
  );

  const unarchiveTemplate = useCallback(
    async (id: string) => {
      if (!uid) return;
      await unarchiveTemplateDoc(uid, id);
    },
    [uid],
  );

  // One-off templates (core `oneOffsToArchive`, 2026-11-16): archived once a
  // session of one is logged, or on its `archiveOn` day — whichever comes
  // first. Reconciled from what the hook already holds, so a finish that lands
  // offline, or a day passing with the app closed, archives on the next read.
  // One attempt per template per mount; a failed write tries again next mount.
  const archivingOneOffs = useRef(new Set<string>());
  useEffect(() => {
    if (!uid) return;
    const today = dayKeyAt(new Date(), dayBoundaryOf(profile));
    for (const t of oneOffsToArchive(templates, recentSessions, today)) {
      const id = t.id;
      if (!id || archivingOneOffs.current.has(id)) continue;
      archivingOneOffs.current.add(id);
      archiveTemplateDoc(uid, id).catch(() => archivingOneOffs.current.delete(id));
    }
  }, [uid, templates, recentSessions, profile]);

  // ── Superset drafts (2026-10-11, core `superset-context.ts`) ──
  // The plan is pure and is what the confirm sheet shows; the write commits the
  // plan recomputed at the tap, so it reads the templates as they stand then.
  // `retired` is every OTHER active draft's straight-set body: where a lift one
  // of them moved last lived (Leg switched first → the crunch is in no live
  // template when Push switches, and is judged from Leg's old body).
  const swapContext = useCallback(
    (forIds: readonly string[]) => ({
      live: templates,
      catalog: (id: string) => catalog.find((e) => e.id === id) ?? null,
      sessions: recentSessions,
      now: new Date(),
      retired: drafts
        .filter((d) => d.status === 'active' && d.previous && !forIds.includes(d.draftOf))
        .map((d) => ({ id: d.draftOf, ...d.previous! })),
    }),
    [templates, catalog, recentSessions, drafts],
  );
  const swapItems = (list: readonly TemplateDraftDoc[], mode: 'activate' | 'revert') =>
    list.map((draft) => (mode === 'activate'
      ? { mode: 'activate' as const, draft }
      : { mode: 'revert' as const, draft: { draftOf: draft.draftOf, previous: draft.previous, activatedAt: draft.activatedAt } }));
  const planDraftSwaps = useCallback(
    (list: readonly TemplateDraftDoc[], mode: 'activate' | 'revert') => {
      if (list.length === 0 || list.some((d) => !templates.some((t) => t.id === d.draftOf))) return null;
      if (mode === 'revert' && list.some((d) => !d.previous)) return null;
      return planSwaps(swapItems(list, mode), swapContext(list.map((d) => d.draftOf)));
    },
    [templates, swapContext],
  );
  const switchDrafts = useCallback(
    async (list: readonly TemplateDraftDoc[], mode: 'activate' | 'revert', onLateFailure?: (e: unknown) => void) => {
      if (!uid) return;
      const target = mode === 'activate' ? 'active' : 'draft';
      // Read the LATEST state, not the one the confirm was opened on.
      const todo = list
        .map((d) => draftsRef.current.find((x) => x.id === d.id) ?? d)
        .filter((d) => d.id && d.status !== target && (mode === 'activate' || d.previous));
      if (todo.length === 0) return;
      const ctx = swapContext(todo.map((d) => d.draftOf));
      const plans = planSwaps(swapItems(todo, mode), ctx);
      await commitDraftSwaps(uid, todo.map((d, k) => ({
        mode, draftId: d.id!, templateId: d.draftOf, body: plans[k].body, kept: plans[k].replaced,
      })), ctx.now, onLateFailure);
    },
    [uid, swapContext],
  );
  /**
   * Program v2: switch EVERY v2 draft to `version` together, in one batch
   * (`program.ts`). Any switch disarms the automatic one; the automatic one
   * also stamps `autoActivatedAt`, so it runs once.
   */
  const programSwitching = useRef(false);
  const switchProgram = useCallback(
    async (
      version: ProgramVersion,
      opts: { auto?: boolean; sessions?: readonly WorkoutSession[]; live?: WorkoutTemplate; onLateFailure?: (e: unknown) => void } = {},
    ) => {
      if (!uid || programSwitching.current) return;
      const now = new Date();
      const extra = opts.sessions ?? [];
      const plan = programSwitchWrites(version, {
        templates: opts.live ? templates.map((t) => (t.id === opts.live!.id ? opts.live! : t)) : templates,
        catalog,
        sessions: [...extra, ...recentSessions.filter((r) => !extra.some((x) => x.id === r.id))],
        drafts: draftsRef.current,
        now,
      }, { auto: opts.auto });
      if (!plan) return;
      programSwitching.current = true;
      await commitDraftSwaps(uid, plan.writes, now, opts.onLateFailure, plan.patches).finally(() => {
        programSwitching.current = false;
      });
    },
    [uid, templates, catalog, recentSessions],
  );
  /** After a finish: Program v2's one automatic switch, if this session is
   *  the one it waits for. `live` is the template as the finish left it (the
   *  auto-applied loads), so the switch carries them. True when it switched. */
  const maybeAutoSwitchProgram = useCallback(
    async (session: WorkoutSession, live?: WorkoutTemplate): Promise<boolean> => {
      const done = { ...session, status: 'completed' as const };
      if (programAutoActivation(draftsRef.current, done).length === 0) return false;
      await switchProgram('v2', { auto: true, sessions: [done], live });
      return true;
    },
    [switchProgram],
  );
  const programVersion = useMemo(() => programVersionOf(drafts), [drafts]);
  // A missed automatic switch (the app closed before the finish's own call
  // ran) is caught up once the finished session is on the server and no
  // finish is in flight: only a session saved over two minutes ago counts, so
  // this never races the finish sheet's progression write.
  useEffect(() => {
    if (!uid || active || saving) return;
    const done = recentSessions.find((x) => x.status === 'completed'
      && Date.now() - x.updatedAt.getTime() > 120_000
      && programAutoActivation(drafts, x).length > 0);
    if (done) void switchProgram('v2', { auto: true, sessions: [done] }).catch(() => undefined);
  }, [uid, active, saving, drafts, recentSessions, switchProgram]);
  const deleteDraft = useCallback(
    async (draft: TemplateDraftDoc) => {
      if (uid && draft.id) await deleteTemplateDraft(uid, draft.id);
    },
    [uid],
  );
  const pendingLoadTestFor = useCallback(
    (row: TemplateExercise, templateId?: string) => rowPendingLoadTest(
      row,
      recentSessions.filter((s) => s.status === 'completed'),
      engineCatalog.find((e) => e.id === row.exerciseId) ?? null,
      templateId,
    ),
    [recentSessions, engineCatalog],
  );

  /**
   * The catalog id for a shipped library movement, creating the entry if it is
   * missing.
   *
   * Lifted out of `cloneStarterTemplate`, which was the ONLY path that ever
   * wrote muscles and cues onto a catalog doc. Every other door — the
   * template editor's adder, the in-session add sheet — wrote
   * `muscles: []`, so a movement acquired its muscle group purely by accident
   * of how it was first added. Dedupe is by `seedKey` first (stable across a
   * locale switch) and by case-insensitive name second (pre-`seedKey` clones).
   */
  const ensureLibraryExercise = useCallback(
    async (seed: SeedExercise) => {
      if (!uid) throw new Error('Not signed in');
      const name = seedExerciseName(seed, locale);
      const logStyle: LogStyle = seed.logStyle ?? 'weight-reps';
      const existing = catalog.find(
        (c) =>
          (c.seedKey && c.seedKey === seed.key) ||
          c.name.toLowerCase() === name.toLowerCase(),
      );
      if (existing?.id) return { id: existing.id, name: existing.name, logStyle: existing.logStyle ?? logStyle };
      const id = await addExerciseDoc(uid, {
        name,
        muscles: seed.muscles,
        defaultCues: seedExerciseCues(seed, locale),
        logStyle,
        seedKey: seed.key,
      });
      return { id, name, logStyle };
    },
    [uid, catalog, locale],
  );

  const cloneStarterTemplate = useCallback(
    async (seed: SeedTemplate) => {
      if (!uid) return;
      const exercises: TemplateExercise[] = [];
      const made = new Map<string, { id: string; name: string; logStyle: LogStyle }>();
      for (const se of seed.exercises) {
        const lib = findSeedExercise(se.key);
        // Resolve display name/cues for the active locale, then store as the
        // user's own data. Dedupe by the stable seedKey (falling back to the
        // resolved name for pre-seedKey clones) so re-cloning — even in another
        // locale — reuses the existing catalog entry instead of splitting
        // history/e1RM across a duplicate.
        // Both of these were hardcoded `'weight-reps'` before ADR-0028, which
        // is right for every lift in the library and wrong for a mobility
        // movement: a timed hold logged as load x reps has no field to put the
        // hold in.
        let name = lib ? seedExerciseName(lib, locale) : se.key;
        let logStyle: LogStyle = lib?.logStyle ?? 'weight-reps';
        let id: string;
        // `ensureLibraryExercise` reads `catalog` from the closure, which does
        // not update between iterations of this loop — so a template naming
        // the same movement twice would mint it twice. The memo is that
        // within-call dedupe, and it is why this loop cannot just call the
        // helper blind.
        //
        // Three plain assignments, not `({ id, name, logStyle } = …)`: `name`
        // is read by the `catalog.find` closure below and the other two are
        // not, and React Compiler cannot lower one destructuring that mixes
        // the two kinds of binding — it skipped the whole hook.
        const madeHere = made.get(se.key);
        if (madeHere) {
          id = madeHere.id;
          name = madeHere.name;
          logStyle = madeHere.logStyle;
        } else if (lib) {
          const entry = await ensureLibraryExercise(lib);
          made.set(se.key, entry);
          id = entry.id;
          name = entry.name;
          logStyle = entry.logStyle;
        } else {
          // A template referencing a key the library does not carry. Nothing
          // to inherit; keep the pre-existing behaviour of minting by key.
          const existing = catalog.find((c) => c.seedKey === se.key || c.name.toLowerCase() === name.toLowerCase());
          id = existing?.id ?? (await addExerciseDoc(uid, { name, muscles: [], defaultCues: [], logStyle, seedKey: se.key }));
          made.set(se.key, { id, name, logStyle });
        }
        exercises.push({
          exerciseId: id,
          name,
          targetLoad: se.targetLoad,
          cues: seedTemplateExerciseCues(seed.key, se, lib, locale),
          logStyle: logStyle,
          progression: se.progression,
          plannedSets: se.plannedSets,
        });
      }
      await addTemplateDoc(uid, {
        name: seedTemplateName(seed, locale),
        notes: seedTemplateNotes(seed, locale),
        restMiniSec: seed.restMiniSec,
        restClusterSec: seed.restClusterSec,
        exercises,
        seedKey: seed.key,
      });
    },
    [uid, catalog, locale, ensureLibraryExercise],
  );

  /**
   * Apply one pure {@link SessionAction} and persist, unless deferred.
   *
   * The whole body of what used to be seven callbacks: read the current session
   * from the ref, run the reducer, store the result, write it. `applySessionAction`
   * returns the SAME reference when an action changes nothing (an out-of-range
   * index), so that case costs no render and no write.
   */
  const dispatch = useCallback(
    async (action: SessionAction, opts?: { defer?: boolean }) => {
      const prev = activeSession.peek();
      if (!prev) return;
      // The clock stamps a ticked set's `loggedAt` (the timer's auto-stop,
      // core `session-idle.ts`) — never while editing a finished session,
      // where the tap's time is not when the set was lifted. An edit of a
      // completed set is stamped `lastEditedAt` in both (train audit round 2).
      const at = new Date();
      const next = applySessionAction(prev, action, activeSession.editing() ? undefined : at, at);
      if (next === prev) return;
      setActive(next);
      // Not awaited: the session is already on screen and journaled, and the
      // RN SDK resolves a write only on the server's ack — offline, awaiting
      // here held every caller (an add sheet, a Finish) until the signal came
      // back (Train review bugs 2, 3). A refusal still lands in `error`.
      if (!opts?.defer) void persist(next);
    },
    [persist, setActive, activeSession],
  );

  const commitActive = useCallback(async () => {
    const current = activeSession.peek();
    if (current) await persist(current);
  }, [persist, activeSession]);

  const addLibraryExercise = useCallback(
    (seed: SeedExercise) => ensureLibraryExercise(seed),
    [ensureLibraryExercise],
  );

  const addCatalogExercise = useCallback(
    async (name: string, logStyle: LogStyle) => {
      if (!uid) throw new Error('Not signed in');
      // An exact name match against the library carries real metadata the
      // free-type path would otherwise throw away. Exact only: a fuzzy match
      // would silently attach the wrong muscle group to a movement the user
      // named deliberately (`findSeedExerciseByName`).
      const seed = findSeedExerciseByName(name, locale);
      if (seed) return (await ensureLibraryExercise(seed)).id;
      return addExerciseDoc(uid, { name, muscles: [], defaultCues: [], logStyle });
    },
    [uid, locale, ensureLibraryExercise],
  );

  const editCatalogExercise = useCallback(
    async (id: string, patch: ExercisePatch) => {
      if (uid) await editExerciseDoc(uid, id, patch);
    },
    [uid],
  );

  const deleteCatalogExercise = useCallback(
    async (id: string) => {
      if (uid) await deleteExerciseDoc(uid, id);
    },
    [uid],
  );

  const mergeCatalogExercises = useCallback(
    async (fromId: string, toId: string) => {
      if (uid) await mergeExercisesDoc(uid, fromId, toId);
    },
    [uid],
  );

  /**
   * Put a freshly built exercise into the live session — appended, or in place
   * of the one at `replaceIndex`. A replacement keeps the slot's SET COUNT
   * (the plan was "four sets of something") but none of its numbers: they
   * belonged to the other lift.
   */
  const placeExercise = useCallback(
    async (exercise: SessionExercise, replaceIndex?: number) => {
      const prev = activeSession.peek();
      if (!prev) return;
      const old = replaceIndex != null ? prev.exercises[replaceIndex] : undefined;
      if (!old) {
        await dispatch({ type: 'addExercise', exercise });
        return;
      }
      const kind = exercise.sets[0]?.kind ?? 'working';
      const placed: SessionExercise = {
        ...exercise,
        sets: old.sets.map(() => newWorkoutSet(kind)),
        // A replacement is the same STATION on another machine (the usual
        // reason to swap mid-workout): it keeps the superset it stood in.
        ...(old.supersetGroup ? supersetOf(old) : {}),
      };
      const next = {
        ...prev,
        exercises: prev.exercises.map((e, i) => (i === replaceIndex ? placed : e)),
      };
      setActive(next);
      void persist(next);
    },
    [dispatch, setActive, persist, activeSession],
  );

  const moveExerciseInActive = useCallback(
    (from: number, to: number) => {
      const prev = activeSession.peek();
      if (!prev) return { newIndex: from };
      // The rule is core's (`moveInSession`); this only writes it.
      const r = moveInSession(prev.exercises, from, to);
      if (!r.changed) return { newIndex: from };
      const next = { ...prev, exercises: r.rows };
      setActive(next);
      void persist(next);
      return { newIndex: r.newIndex, ...(r.left ? { left: { name: r.left.row.name, group: r.left.group, before: prev.exercises } } : {}) };
    },
    [setActive, persist, activeSession],
  );

  const undoMove = useCallback(
    (before: SessionExercise[]) => {
      const prev = activeSession.peek();
      if (!prev || !canUndoMove(before, prev.exercises)) return;
      // The order and pairing from before; the sets as they are NOW.
      const next = { ...prev, exercises: undoMoveRows(before, prev.exercises) };
      setActive(next);
      void persist(next);
    },
    [setActive, persist, activeSession],
  );

  const undoRemoval = useCallback(
    (removal: TrainRemoval) => {
      const prev = activeSession.peek();
      if (!prev) return;
      const next = removal.kind === 'cardio' ? undoCardioRemoval(prev, removal) : applyUndoRemoval(prev, removal);
      if (next === prev) return;
      setActive(next);
      void persist(next);
    },
    [setActive, persist, activeSession],
  );

  const addExerciseToActive = useCallback(
    async (
      name: string,
      logStyle: LogStyle,
      exerciseId?: string,
      kind: SetKind = 'working',
      replaceIndex?: number,
    ) => {
      // The ref, not a closed-over `active` — this callback's deps no longer
      // track the session, so a captured value would be pinned at null forever.
      if (!uid || !activeSession.peek()) return;
      let id = exerciseId;
      // Snapshot the CANONICAL catalog name, not what was typed. Sessions
      // store a name snapshot for display, so reusing an entry while keeping
      // the typed casing would show "bench press" in history next to
      // "Bench Press" everywhere else — the cosmetic half of the very
      // fragmentation this dedupe exists to prevent.
      let canonical = name;
      if (!id) {
        // Reuse an existing catalog entry whose name differs only by case or
        // spacing. Without this, typing "bench press" when "Bench Press"
        // already exists mints a second doc id — and progression history is
        // keyed by exerciseId, so the two never join up again.
        const dupe = findDuplicateExercise(name, catalog);
        if (dupe?.id) {
          id = dupe.id;
          canonical = dupe.name;
        }
      }
      if (!id) {
        // Same rule as `addCatalogExercise`: an exact library name brings its
        // muscles and cues with it rather than minting an unattributable doc.
        const seed = findSeedExerciseByName(name, locale);
        if (seed) {
          const made = await ensureLibraryExercise(seed);
          id = made.id;
          canonical = made.name;
        } else {
          id = await addExerciseDoc(uid, { name, muscles: [], defaultCues: [], logStyle });
        }
      }
      const exercise: SessionExercise = {
        exerciseId: id,
        name: canonical,
        cues: [],
        logStyle,
        // `kind` so a stretch added mid-session is a mobility set, not a
        // working one that can take a duration PR (ADR-0028). The template
        // editor's creation chip fixed the same defect on the other door.
        sets: [newWorkoutSet(kind)],
      };
      await placeExercise(exercise, replaceIndex);
    },
    [uid, catalog, placeExercise, locale, ensureLibraryExercise, activeSession],
  );

  /**
   * Add a shipped library movement to the live session.
   *
   * Not `addExerciseToActive(seed.name, ...)`: that would round-trip the
   * movement through a name lookup it does not need, and a locale whose
   * translation of the name happens to collide with a user-created exercise
   * would resolve to the wrong doc. The seed key is the identity here.
   */
  /** The session exercise a library movement starts as, cloning the catalog
   *  entry first if it is missing. */
  const seedSessionExercise = useCallback(
    async (seed: SeedExercise): Promise<SessionExercise> => {
      const { id, name, logStyle } = await ensureLibraryExercise(seed);
      return {
        exerciseId: id,
        name,
        cues: seedExerciseCues(seed, locale),
        logStyle,
        // A seeded mobility movement stays mobility, so a stretch added
        // mid-session cannot take a duration PR (ADR-0028).
        sets: [newWorkoutSet(logStyle === 'time' ? 'mobility' : 'working')],
      };
    },
    [locale, ensureLibraryExercise],
  );

  const addLibraryExerciseToActive = useCallback(
    async (seed: SeedExercise, replaceIndex?: number) => {
      if (!uid || !activeSession.peek()) return;
      await placeExercise(await seedSessionExercise(seed), replaceIndex);
    },
    [uid, seedSessionExercise, placeExercise, activeSession],
  );

  const addManyToActive = useCallback(
    async (picks: readonly ActivePick[]) => {
      if (!uid || !activeSession.peek()) return;
      const built: SessionExercise[] = [];
      // In order, not in parallel: two seeds resolving at once would both read
      // the same `catalog` and could each clone a movement the other just did.
      for (const pick of picks) {
        if (pick.kind === 'seed') {
          built.push(await seedSessionExercise(pick.seed));
        } else if (pick.exercise.id) {
          built.push({
            exerciseId: pick.exercise.id,
            name: pick.exercise.name,
            cues: [],
            logStyle: pick.logStyle,
            sets: [newWorkoutSet(pick.setKind)],
          });
        }
      }
      // Read AFTER the awaits: an edit made while a clone was in flight stays.
      const prev = activeSession.peek();
      if (!prev || built.length === 0) return;
      const next = { ...prev, exercises: [...prev.exercises, ...built] };
      setActive(next);
      void persist(next);
    },
    [uid, seedSessionExercise, setActive, persist, activeSession],
  );


  // A second Complete tap while the first is recording is a no-op.
  const finishing = useRef(false);

  const finishWorkout = useCallback(
    async (input: FinishInput): Promise<boolean> => {
      const active = activeSession.peek();
      if (!uid || !active?.id || finishing.current) return false;
      finishing.current = true;
      const finishingId = active.id;
      finishingHere.add(finishingId);
      setSaving(true);
      return withFinally(
        async () => {
          // Duration is stamped at the TAP, not when the write lands: a finish
          // replayed on the next launch must not count the hours in between.
          const finishedAt = new Date();
          // A typed length (F15) beats both: the lifter said what it was.
          const { durationMin: typedMin, durationNote: typedNote, confirmedLong, ...extras } = input;
          // A resumed session: its last part closes here and its duration is
          // the sum of the parts, never the gap (`session-pause.ts`).
          const closed = finishedSegments(active, finishedAt);
          const rawMin = typedMin
            ?? (closed.segments ? closed.durationMin : active.durationMin ?? sessionDurationMin(active.date, finishedAt));
          // The backstop (core `session-idle.ts` rule 4): nothing over 150 min
          // saves unless the lifter confirmed it — whatever path got here.
          const capped = capDuration(active, rawMin, confirmedLong === true);
          const durationMin = capped.durationMin;
          const durationNote = capped.note ?? typedNote;
          const done = {
            ...closed,
            ...(durationMin != null ? { durationMin } : {}),
            ...(durationNote ? { durationNote } : {}),
          };
          const entry: PendingFinish = { savedAt: finishedAt.getTime(), session: done, extras };
          try {
            // On the device FIRST — this is what the screen moving on rests on.
            await recordPendingFinish(uid, entry);
          } catch {
            // No durable copy (storage full or unavailable): fall back to the
            // old contract and wait on the network, so a failure keeps the
            // sheet open with the typed values instead of losing the workout.
            try {
              await finishWorkoutOp(uid, done, dayBoundaryOf(profileRef.current), { ...extras, finishedAt });
            } catch (e) {
              // `false`, not a rethrow: the screen used to `await` this inside a
              // handler that then closed the Finish sheet and fired the review
              // prompt regardless. A boolean makes "did it land" a value the
              // handler has to look at; the error itself still surfaces.
              setError(asError(e, 'Finish failed'));
              return false;
            }
            activeSession.close(uid);
            return true;
          }
          // The pending finish IS the durable copy now: drop any queued journal
          // write (it would bring the active session back) and the journal.
          activeSession.close(uid);
          // The six-step sequence itself lives in `ledger-ops.ts`, where it is
          // reachable without a renderer — the pruning order, the weight
          // backstop and which half is fire-and-forget are asserted there.
          runFinish(uid, entry);
          return true;
        },
        () => {
          finishing.current = false;
          finishingHere.delete(finishingId);
          setSaving(activeSession.isSaving());
        },
      );
    },
    [uid, setError, activeSession, runFinish],
  );

  const discardWorkout = useCallback(async (opts?: { hold?: boolean }) => {
    const active = activeSession.peek();
    if (!uid || !active?.id) return false;
    // `hold` (S25 r8 SHELL-6): the same delete, plus a copy for the receipt's
    // Undo. A newer discard replaces an older copy.
    if (opts?.hold) heldDiscard.current = { uid, session: active };
    // Clear the ref BEFORE the delete round-trip, not after. Discard has no
    // confirmation, so the tap can land while a set input still has focus;
    // its blur-commit (and any deferred dispatch) reads `activeRef` and would
    // write to the doc the delete is in the middle of removing. With the ref
    // already null, `dispatch`/`commitActive` see no session and write nothing.
    // The user asked for it gone; a journal must not bring it back — not the
    // stored one, and not a debounced write still waiting to land.
    activeSession.close(uid);
    try {
      await deleteSessionDoc(uid, active.id);
      return true;
    } catch (e) {
      // Same reasoning as the starters: an uncaught reject here reaches Sentry
      // with no stack and no screen. Surface it on the tab instead.
      setError(asError(e, 'Discard failed'));
      return false;
    }
  }, [uid, activeSession, setError]);

  const undoDiscard = useCallback(() => {
    const held = heldDiscard.current;
    if (!held || held.uid !== uid || activeSession.peek()) return false;
    heldDiscard.current = null;
    setActive(held.session);
    // Edits deferred before the discard reach the server with it back.
    void persist(held.session);
    return true;
  }, [uid, activeSession, setActive, persist]);

  /**
   * Pause (2026-11-04). Cleared from the screen first, written behind — the
   * same order as Discard, so a set input's blur-commit cannot write the
   * session back as active. A session whose create never landed is written
   * whole; any other refusal puts it back on screen with the error.
   */
  const pauseWorkout = useCallback(async () => {
    const active = activeSession.peek();
    if (!uid || !active?.id || activeSession.editing()) return;
    const p = pausedSession(active, new Date());
    activeSession.close(uid);
    const patch = { status: p.status, exercises: p.exercises, segments: p.segments, ...(p.durationMin != null ? { durationMin: p.durationMin } : {}) };
    try {
      await updateSession(uid, active.id, patch);
    } catch (e) {
      if ((e as { code?: string } | null)?.code === 'not-found') {
        const { id: _id, createdAt: _c, updatedAt: _u, ...body } = p;
        await startSession(uid, body, active.id).catch((err) => setError(asError(err, 'Pause failed')));
        return;
      }
      setError(asError(e, 'Pause failed'));
      if (!activeSession.peek()) setActive(active);
    }
  }, [uid, setActive, activeSession, setError]);

  const pausedRef = useRef<WorkoutSession[]>([]);
  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);
  const resumeSession = useCallback(
    (id: string): boolean => {
      const s = pausedRef.current.find((x) => x.id === id);
      if (!uid || !s?.id || activeSession.peek() || starting.current) return false;
      const now = new Date();
      if (!canResume(s, now, dayBoundaryOf(profileRef.current))) return false;
      const r = resumedSession(s, now);
      setActive(r);
      void activeSession.flush();
      setPaused((list) => list.filter((x) => x.id !== id));
      updateSession(uid, s.id, { status: 'active', segments: r.segments }).catch((e) => setError(asError(e, 'Resume failed')));
      return true;
    },
    [uid, setActive, activeSession, setError],
  );

  // A paused session past its window is closed as partial by whichever screen
  // sees it first (`closeExpiredPauses`; Today does the same).
  useEffect(() => {
    if (!uid || paused.length === 0) return;
    void closeExpiredPauses(uid, paused, dayBoundaryOf(profileRef.current));
  }, [uid, paused]);

  const deleteSession = useCallback(
    async (id: string) => {
      if (!uid) return;
      try {
        // A listed workout goes through the operation, which also takes the
        // "exercised" row an old finish left in the food log (S23-15).
        const listed = recentSessionsRef.current.find((s) => s.id === id);
        if (listed) await deleteWorkout(uid, listed, dayBoundaryOf(profileRef.current));
        else await deleteSessionDoc(uid, id);
      } catch (e) {
        // The screen fires this from a confirm sheet as `void deleteSession(id)`;
        // an uncaught reject there reaches Sentry with no stack and no screen,
        // the same as every other verb here. Surface it on the tab instead.
        setError(asError(e, 'Delete failed'));
      }
    },
    [uid, setError],
  );

  const reopenSession = useCallback(
    (session: WorkoutSession) => {
      // Single-active invariant: don't clobber a live in-progress workout.
      // The pristine session is snapshotted for Cancel (`activeSession.reopen`).
      if (!activeSession.reopen(uid, session)) return;
      setEditingExisting(true);
    },
    [uid, activeSession],
  );

  const finishEdit = useCallback(async () => {
    // Edits already live-write through dispatch; flush the final state (an
    // input may still hold focus) and drop any empty sets, exactly like
    // finishWorkout — but leave status/date/bodyweight/sleep untouched.
    //
    // The editor closes FIRST and the write runs behind it: offline, the
    // update resolves only when the signal returns, and "Done" used to sit
    // there until it did. A refusal still surfaces on the tab.
    const { edited: active } = activeSession.endEdit(uid);
    setEditingExisting(false);
    if (uid && active?.id) {
      // `dropEmptyCardio` too, as `finishWorkout` does: a block added in the
      // editor and never filled in must not enter history as a real one.
      const cardio = dropEmptyCardio(active.cardio);
      const exercises = dropEmptySets(fillMissingClusterLoads(active.exercises));
      // The patch is built BEFORE the `try`: a conditional (this was a
      // `...(cardio !== undefined ? { cardio } : {})` spread) inside a
      // try/catch is a value block the React Compiler cannot lower yet, and it
      // bailed on ALL of `useTrain` for it — every derivation below
      // un-memoized (measured 2026-10-21).
      const patch = cardio !== undefined ? { exercises, cardio } : { exercises };
      try {
        await updateSession(uid, active.id, patch);
      } catch (e) {
        setError(asError(e, 'Save failed'));
      }
    }
  }, [uid, activeSession, setError]);

  const cancelEdit = useCallback(async () => {
    // Set edits live-write, so cancelling means restoring the pre-edit
    // exercises snapshotted at reopen — otherwise partial edits would stick.
    // Closed first, written behind, for the same reason as `finishEdit`.
    const { original } = activeSession.endEdit(uid);
    setEditingExisting(false);
    if (uid && original?.id) {
      try {
        await updateSession(uid, original.id, editRestorePatch(original));
      } catch (e) {
        setError(asError(e, 'Restore failed'));
      }
    }
  }, [uid, activeSession, setError]);

  const clearError = useCallback(() => setErrorState(null), []);

  // Two profile reads, as values: the memo below then moves only when one of
  // them does, not on every profile write.
  const trainingPhase: TrainingPhase = profile?.trainingPhase ?? 'cut';
  const profileBoundary = profile?.dayBoundary;
  const boundaryOfProfile = useMemo(() => dayBoundaryOf({ dayBoundary: profileBoundary }), [profileBoundary]);
  const autoApplyProgression = profile?.autoApplyProgression === true;

  // ONE object per change, not per render. Every screen component used to
  // receive a fresh `train` on each render of the tab, so nothing below it
  // could memoize — `TemplateNextSession`'s `useMemo([train, template])` never
  // hit once (Train review bug 12). The verbs are stable callbacks; only the
  // data fields move this.
  return useMemo(
    () => ({
      loading,
      error,
      errorKind,
      clearError,
      catalog,
      engineCatalog,
      deload,
      setDeloadStartedAt,
      templates,
      drafts,
      planDraftSwaps,
      switchDrafts,
      deleteDraft,
      programVersion,
      switchProgram,
      maybeAutoSwitchProgram,
      pendingLoadTestFor,
      recentSessions,
      active,
      activePending,
      activeConfirmed,
      saving,
      trainingPhase,
      dayBoundary: boundaryOfProfile,
      autoApplyProgression,
      startWorkout,
      startFromTemplate,
      startCardioWorkout,
      saveTemplate,
      deleteTemplate,
      archiveTemplate,
      unarchiveTemplate,
      cloneStarterTemplate,
      addCatalogExercise,
      addLibraryExercise,
      addLibraryExerciseToActive,
      addManyToActive,
      editCatalogExercise,
      deleteCatalogExercise,
      mergeCatalogExercises,
      addExerciseToActive,
      moveExerciseInActive,
      undoMove,
      undoRemoval,
      dispatch,
      commitActive,
      finishWorkout,
      discardWorkout,
      undoDiscard,
      commitDiscard,
      paused,
      pauseWorkout,
      resumeSession,
      deleteSession,
      editingExisting,
      reopenSession,
      finishEdit,
      cancelEdit,
      saveUnitByGym,
      settleUnitAsk,
    }),
    [
      loading, error, errorKind, clearError, catalog, engineCatalog, deload, setDeloadStartedAt, templates, drafts, planDraftSwaps, switchDrafts,
      deleteDraft, programVersion, switchProgram, maybeAutoSwitchProgram, pendingLoadTestFor, recentSessions, active, activePending, activeConfirmed, saving,
      trainingPhase, boundaryOfProfile, autoApplyProgression,
      startWorkout, startFromTemplate, startCardioWorkout, saveTemplate, deleteTemplate, archiveTemplate, unarchiveTemplate,
      cloneStarterTemplate, addCatalogExercise, addLibraryExercise, addLibraryExerciseToActive, addManyToActive,
      editCatalogExercise, deleteCatalogExercise, mergeCatalogExercises, addExerciseToActive,
      moveExerciseInActive, undoMove, undoRemoval, dispatch, commitActive, finishWorkout, discardWorkout, undoDiscard, commitDiscard, paused, pauseWorkout, resumeSession, deleteSession,
      editingExisting, reopenSession, finishEdit, cancelEdit, saveUnitByGym, settleUnitAsk,
    ],
  );
}
