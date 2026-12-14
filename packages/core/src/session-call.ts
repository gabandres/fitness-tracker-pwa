// The session call: the progression engine's call for one lift, exactly as
// Train shows and uses it. One module for session start (the seeded load),
// the live card, the finish sheet and `scripts/train-calls.mts`, so none of
// them can disagree (architecture review 2026-12-14: start ran here, while the
// card and the finish sheet re-derived it in the app, without the ladder and
// with their own side row; the 12/14 flat press was a card and a finish
// sheet that disagreed).
//
// What it folds in, in order: the history the engine may read
// (`engineHistory`: baseline cut, excluded reads, cluster-count change, one
// side of an L/R lift), the options from the row and the catalog entry
// (`recommendOptionsFor`, ADR-0040), the caller's extras (stall context,
// volume headroom), the lifter's own load (`honourLifterLoad`) and, for a
// no-equipment lift at its cap, the ladder. The catalog entry must carry the
// profile's dumbbell step (`engineCatalogOf`).

import {
  honourLifterLoad,
  ladderCall,
  recommend,
  recommendOptionsFor,
  type EngineCatalogFields,
  type Recommendation,
  type StallContext,
} from './progression-engine';
import { pendingLoadTest } from './superset';
import { engineHistory, engineSessions, exerciseHistory, readableRow } from './train-view';
import { readableHistory, sideLoad, sidesOf } from './side-tracks';
import { isWorkingSet } from './workout-progression';
import type { SessionExercise, SetStructure, Side, TemplateExercise, WorkoutSession } from './workout';

/** A catalog entry as the engine reads it (with the dumbbell step merged). */
export type CallCatalogEntry = (EngineCatalogFields & { setStructure?: SetStructure }) | null | undefined;

/** What the live card adds to a call: the stall diagnosis inputs and whether
 *  the weekly volume rules allow one more cluster. */
export interface CallExtras {
  volumeAllowsCluster?: boolean;
  stallContext?: StallContext;
}

export interface RowCallInput {
  exerciseId: string;
  /** The template row; absent for an ad-hoc lift. */
  row: TemplateExercise | null | undefined;
  /** COMPLETED sessions, newest first. */
  completed: readonly WorkoutSession[];
  catalogExercise: CallCatalogEntry;
  /** An ad-hoc lift's own session row: with no template row, its sets are the
   *  only statement of structure there is (ADR-0040). */
  adHoc?: Pick<SessionExercise, 'sets' | 'progression'>;
  extras?: CallExtras;
  /** One side of an L/R lift: that side's own track and load. */
  side?: Side;
}

/** The call for one lift (or one side of it), and the session its newest
 *  read came from. */
export function rowCall(input: RowCallInput): { rec: Recommendation; basedOn?: Date; history: SessionExercise[] } {
  const { exerciseId, row, completed, catalogExercise, adHoc, extras, side } = input;
  const history = engineHistory(completed, exerciseId, row, side);
  // The newest READ: the first session the engine may read (`engineSessions`)
  // whose sets survive the read rules for this side.
  const basedOn = engineSessions(completed, row).find((s) => {
    const e = readableRow(s, exerciseId, row?.awayGym);
    return e != null && readableHistory([e], row, side).length > 0;
  })?.date;
  const opts = row
    ? recommendOptionsFor(row, catalogExercise ?? null)
    : {
        ...recommendOptionsFor(null, catalogExercise ?? null, adHoc?.sets),
        expectsCluster: adHoc?.sets.some((x) => x.kind === 'activation') ?? false,
        ...(adHoc?.progression ? { progression: adHoc.progression } : {}),
      };
  const engine = recommend(history, {
    ...opts,
    ...(extras?.volumeAllowsCluster != null ? { volumeAllowsCluster: extras.volumeAllowsCluster } : {}),
    ...(extras?.stallContext ? { stallContext: extras.stallContext } : {}),
  });
  const lifterRow = side && row
    ? { targetLoad: sideLoad(row, side), loadLog: row.loadLog?.filter((c) => !c.side || c.side === side) }
    : row;
  const honoured = honourLifterLoad(engine, lifterRow, basedOn);
  // A no-equipment lift at its cap gets the ladder, not a load step.
  const rec = (!side && row?.ladder && ladderCall(row.ladder, history, honoured)) || honoured;
  return { rec, ...(basedOn ? { basedOn } : {}), history };
}

/**
 * The engine's call for one template row as starting a session computes it,
 * with each side's own call on an L/R lift. One function so the
 * pending-load-test warning and the session's seeded load cannot disagree.
 */
export function sessionCall(
  row: TemplateExercise,
  completed: readonly WorkoutSession[],
  catalogExercise: CallCatalogEntry,
  extras?: CallExtras,
): {
  rec: Recommendation;
  basedOn?: Date;
  history: SessionExercise[];
  /** An L/R lift: each side's own call (`side-tracks.ts`). */
  sides?: Partial<Record<Side, { rec: Recommendation; basedOn?: Date }>>;
} {
  const whole = rowCall({ exerciseId: row.exerciseId, row, completed, catalogExercise, extras });
  const sideList = sidesOf(row);
  if (sideList.length < 2) return whole;
  const sides: Partial<Record<Side, { rec: Recommendation; basedOn?: Date }>> = {};
  for (const side of sideList) {
    const { rec, basedOn } = rowCall({ exerciseId: row.exerciseId, row, completed, catalogExercise, extras, side });
    sides[side] = { rec, ...(basedOn ? { basedOn } : {}) };
  }
  return { ...whole, sides };
}

/** The load a call puts on a session's working sets: the call's own when it
 *  makes one, else `fallback` (the template's). Starting a session seeds
 *  exactly this. */
export function seededLoad(rec: Recommendation, fallback: number | undefined): number | undefined {
  return rec.action !== 'none' && rec.load != null ? rec.load : fallback;
}

/**
 * The load a session started from this row today will open at (S25 r7
 * TRN-1): the template preview said "3 × 8 · 170 lb" and the session opened
 * at 175. One function, so the preview, the pending-load-test check and the
 * session's seeded sets cannot disagree. `from` is the template's load when
 * the two differ.
 */
export function sessionStartLoad(
  row: TemplateExercise,
  completed: readonly WorkoutSession[],
  catalogExercise: CallCatalogEntry,
): { load: number | undefined; from?: number } {
  // The template's load as a started session reads it (`seedCallLoad`): the
  // row's own, else its first working set's.
  const from = row.targetLoad
    ?? row.plannedSets.find((s) => isWorkingSet(s) && s.weight != null)?.weight;
  const load = seededLoad(sessionCall(row, completed, catalogExercise).rec, from);
  return load != null && from != null && Math.abs(load - from) >= 0.01 ? { load, from } : { load };
}

/** The pending load test for a row, judged on the load the session will
 *  actually seed — the call's, else the template's. */
export function rowPendingLoadTest(
  row: TemplateExercise,
  completed: readonly WorkoutSession[],
  catalogExercise: CallCatalogEntry,
): { from: number; to: number } | null {
  const planned = sessionStartLoad(row, completed, catalogExercise).load;
  // Every session, not only post-baseline ones: "the last time it was lifted".
  return pendingLoadTest(planned, exerciseHistory(completed, row.exerciseId, row.awayGym), catalogExercise?.assisted === true);
}
