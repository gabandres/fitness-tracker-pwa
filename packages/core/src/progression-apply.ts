/**
 * Turning progression calls into template edits — and recording every one.
 *
 * The engine (`progression-engine.ts`) never touches a template. This module
 * is the only path from a call to a `targetLoad`, and it runs in exactly two
 * cases: the lifter taps "Apply to template" on the finish sheet (all lifts,
 * or the ones they leave switched on), or they have turned on "Auto-apply
 * progression" — which is OFF by default. {@link finishProgression} is where
 * that setting is read, so "never change a template silently while the
 * setting is off" is one branch with a test on it, not a convention.
 *
 * Every applied move appends a {@link LoadChange} to the row's `loadLog`, and
 * so does a load the lifter edits by hand in the template editor
 * ({@link logUserLoadEdits}). The lift's history reads that log to show when
 * the load moved and whether the engine or the lifter moved it.
 *
 * Pure, framework-free (ADR-0012).
 */
import { type ProgressionCall, type Recommendation, progressionCall } from './progression-engine';
import type { LoadChange, Side, TemplateChangeBy, TemplateExercise } from './workout';
import { sideLoad, sidesOf } from './side-tracks';

/** The key a side's call is stored under in a `recs` map (an L/R lift has
 *  two calls, one per side — `side-tracks.ts`). */
export const sideRecKey = (exerciseId: string, side: Side): string => `${exerciseId}#${side}`;

export interface TemplateLoadChange {
  exerciseId: string;
  name: string;
  /** The row's load before, pounds; absent when it had none. */
  from?: number;
  to: number;
  call: ProgressionCall;
  /** The sentence shown for the call — stored on the log as given. */
  reason: string;
  /** On an L/R lift, the side this change moves. */
  side?: Side;
}

/** Calls that may move a template's load. An invalid read says nothing about
 *  the load (the 10/6 crunch: the template's 30 must not be "corrected" back
 *  to the 25 an invalid session was performed at), and a first session has
 *  nothing to move it with. */
const MOVES: ReadonlySet<ProgressionCall> = new Set<ProgressionCall>(['increase', 'drop', 'hold', 'stalled']);

const same = (a: number | undefined, b: number | undefined) =>
  a != null && b != null && Math.abs(a - b) < 0.01;

/**
 * The template moves a set of calls implies, one per row whose load would
 * change. A hold proposes the load that was actually lifted when the
 * template had drifted from it (a template at 15 for a lift done at 25).
 */
export function proposeTemplateChanges(
  rows: readonly (Pick<TemplateExercise, 'exerciseId' | 'name' | 'targetLoad'> & Partial<Pick<TemplateExercise, 'plannedSets' | 'sideLoads'>>)[],
  recs: ReadonlyMap<string, Recommendation>,
  reasonFor: (rec: Recommendation) => string,
): TemplateLoadChange[] {
  const out: TemplateLoadChange[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    if (seen.has(row.exerciseId)) continue;
    // An L/R lift moves each side on its own call.
    const sides = row.plannedSets ? sidesOf({ plannedSets: row.plannedSets }) : [];
    if (sides.length > 1) {
      seen.add(row.exerciseId);
      for (const side of sides) {
        const rec = recs.get(sideRecKey(row.exerciseId, side));
        const from = sideLoad({ targetLoad: row.targetLoad, sideLoads: row.sideLoads }, side);
        if (!rec || rec.load == null) continue;
        const call = progressionCall(rec);
        if (!MOVES.has(call) || same(rec.load, from)) continue;
        out.push({
          exerciseId: row.exerciseId, name: row.name, side,
          ...(from != null ? { from } : {}),
          to: rec.load, call, reason: reasonFor(rec),
        });
      }
      continue;
    }
    const rec = recs.get(row.exerciseId);
    if (!rec || rec.load == null) continue;
    const call = progressionCall(rec);
    if (!MOVES.has(call) || same(rec.load, row.targetLoad)) continue;
    seen.add(row.exerciseId);
    out.push({
      exerciseId: row.exerciseId,
      name: row.name,
      ...(row.targetLoad != null ? { from: row.targetLoad } : {}),
      to: rec.load,
      call,
      reason: reasonFor(rec),
    });
  }
  return out;
}

/**
 * Apply the chosen changes: `targetLoad` moves, a planned activation or mini
 * that carried the old load explicitly moves with it (a drop set keeps its
 * own lighter weight), and a {@link LoadChange} is appended.
 */
export function applyTemplateChanges(
  rows: readonly TemplateExercise[],
  changes: readonly TemplateLoadChange[],
  opts: { at: Date; by: LoadChange['by'] },
): TemplateExercise[] {
  if (changes.length === 0) return [...rows];
  const byId = new Map(changes.filter((c) => !c.side).map((c) => [c.exerciseId, c]));
  return rows.map((row) => {
    const sideChanges = changes.filter((c) => c.side && c.exerciseId === row.exerciseId);
    if (sideChanges.length) return applySideChanges(row, sideChanges, opts);
    const c = byId.get(row.exerciseId);
    if (!c) return row;
    const entry: LoadChange = {
      at: opts.at.toISOString(),
      ...(row.targetLoad != null ? { from: row.targetLoad } : {}),
      to: c.to,
      by: opts.by,
      reason: c.reason,
    };
    return {
      ...row,
      lastModifiedAt: entry.at,
      lastModifiedBy: opts.by,
      targetLoad: c.to,
      plannedSets: row.plannedSets.map((p) =>
        (p.kind === 'activation' || p.kind === 'mini') && p.weight != null && same(p.weight, row.targetLoad)
          ? { ...p, weight: c.to }
          : p,
      ),
      loadLog: [...(row.loadLog ?? []), entry],
    };
  });
}

/** {@link applyTemplateChanges} for an L/R lift: each side's load moves in
 *  `sideLoads` (and on that side's planned sets that carried it), one log
 *  entry per side. `targetLoad` is left as it was. */
function applySideChanges(
  row: TemplateExercise,
  changes: readonly TemplateLoadChange[],
  opts: { at: Date; by: LoadChange['by'] },
): TemplateExercise {
  const at = opts.at.toISOString();
  const sideLoads = { ...(row.sideLoads ?? {}) };
  const entries: LoadChange[] = [];
  let plannedSets = row.plannedSets;
  for (const c of changes) {
    const side = c.side as Side;
    const from = sideLoad(row, side);
    sideLoads[side] = c.to;
    entries.push({ at, ...(from != null ? { from } : {}), to: c.to, by: opts.by, reason: c.reason, side });
    const groups = new Set(plannedSets.filter((p) => p.kind === 'activation' && p.label?.trim() === side).map((p) => p.group ?? 1));
    plannedSets = plannedSets.map((p) =>
      (p.kind === 'activation' || p.kind === 'mini') && groups.has(p.group ?? 1) && p.weight != null && same(p.weight, from)
        ? { ...p, weight: c.to }
        : p,
    );
  }
  return {
    ...row, lastModifiedAt: at, lastModifiedBy: opts.by, sideLoads, plannedSets,
    loadLog: [...(row.loadLog ?? []), ...entries],
  };
}

/**
 * What finishing a session does to its template. With auto-apply OFF the
 * answer is "nothing": `applied` is null and the rows are untouched until the
 * lifter taps Apply. With it ON, every proposed change is applied as the
 * engine's.
 */
export function finishProgression(input: {
  rows: readonly TemplateExercise[];
  recs: ReadonlyMap<string, Recommendation>;
  autoApply: boolean;
  at: Date;
  reasonFor: (rec: Recommendation) => string;
}): { proposed: TemplateLoadChange[]; applied: TemplateExercise[] | null } {
  const proposed = proposeTemplateChanges(input.rows, input.recs, input.reasonFor);
  if (!input.autoApply || proposed.length === 0) return { proposed, applied: null };
  return { proposed, applied: applyTemplateChanges(input.rows, proposed, { at: input.at, by: 'engine' }) };
}

/**
 * The finish sheet's "keep" (S25 r19 TRN-28): a proposed move the lifter
 * turned down. The template's load is unchanged, but without a record of the
 * choice the next session still opened at the call's load — "it stays at
 * 170 lb" on the finish sheet, "Next session: 175 lb" in the editor. A
 * `by: 'user'` entry at the template's own load is the lifter's move that
 * `honourLifterLoad` holds the next session at, once; the session after reads
 * the engine again. Rows with no `targetLoad`, and L/R sides, are left alone
 * (nothing for `honourLifterLoad` to hold them at).
 */
export function logKeptLoads(
  rows: readonly TemplateExercise[],
  kept: readonly Pick<TemplateLoadChange, 'exerciseId' | 'side'>[],
  opts: { at: Date; reason: string },
): TemplateExercise[] | null {
  const ids = new Set(kept.filter((c) => !c.side).map((c) => c.exerciseId));
  let changed = false;
  const out = rows.map((row) => {
    if (!ids.has(row.exerciseId) || row.targetLoad == null || sidesOf(row).length > 1) return row;
    changed = true;
    const entry: LoadChange = { at: opts.at.toISOString(), to: row.targetLoad, by: 'user', reason: opts.reason };
    return { ...row, loadLog: [...(row.loadLog ?? []), entry] };
  });
  return changed ? out : null;
}

/**
 * The template editor's save: a row whose `targetLoad` the lifter changed by
 * hand gets a `by: 'user'` entry. Rows are matched by exercise id; a new row
 * is not a move (it had no load to move from), and a removed row has nowhere
 * to log.
 */
export function logUserLoadEdits(
  before: readonly Pick<TemplateExercise, 'exerciseId' | 'targetLoad' | 'loadLog'>[],
  after: readonly TemplateExercise[],
  opts: { at: Date; reason: string },
): TemplateExercise[] {
  const prev = new Map(before.map((r) => [r.exerciseId, r]));
  return after.map((row) => {
    const old = prev.get(row.exerciseId);
    // The editor rebuilds rows from its draft; carry the log across first.
    const log = row.loadLog ?? old?.loadLog;
    const carried = log ? { ...row, loadLog: log } : row;
    if (!old || old.targetLoad == null || row.targetLoad == null || same(old.targetLoad, row.targetLoad)) return carried;
    return {
      ...carried,
      loadLog: [...(log ?? []), { at: opts.at.toISOString(), from: old.targetLoad, to: row.targetLoad, by: 'user', reason: opts.reason }],
    };
  });
}

/** Row fields no editor screen shows, carried across a full-overwrite save
 *  exactly like `loadLog` — dropping one would erase it on any edit. */
const CARRIED_ROW_FIELDS = [
  'restAfterSec', 'restAfterMaxSec', 'baseline', 'lastModifiedAt', 'lastModifiedBy',
  // Program v2 (2026-10-11): no editor screen shows these either.
  'restClusterSec', 'minClusterRestSec', 'clusterCountChange', 'sideLoads',
  // Travel gym (2026-11-02): an edit must not turn a kg row into a home row.
  'loadUnit',
  'awayGym',
  'linkedHome',
  // Row options (2026-11-05, `row-options.ts`): swaps, optional, carryover.
  'alternatives', 'optional', 'carryover',
  // Train audit round 2 (2026-12-14, A6): the lift's program history.
  'systemNotes',
  // Program v2.4 (2026-11-06): both sides in one superset round.
  'sideSwitchSec',
  // Stack positions (2026-11-19): "plate #" was erased by every editor save.
  'stackPositions',
  // Owner-data rows (2026-11-19): set by scripts, no editor screen shows them.
  'excludedReads', 'ladder',
] as const;

/** The fields that make a row's PRESCRIPTION — what a change stamp is about. */
function rowContent(row: TemplateExercise, position: number): string {
  const canon = (v: unknown): unknown =>
    Array.isArray(v) ? v.map(canon)
      : v && typeof v === 'object'
        ? Object.fromEntries(Object.keys(v as object).sort()
            .filter((k) => (v as Record<string, unknown>)[k] !== undefined)
            .map((k) => [k, canon((v as Record<string, unknown>)[k])]))
        : v;
  const { loadLog: _l, lastModifiedAt: _a, lastModifiedBy: _b, name: _n, ...content } = row;
  return JSON.stringify(canon({ ...content, position }));
}

/**
 * Carry the fields an editor cannot see from `before` onto `after`, and stamp
 * `lastModifiedAt` / `lastModifiedBy` on every row whose prescription or
 * position changed (or that is new). Rows that did not change keep their old
 * stamp, so saving an untouched template stamps nothing.
 *
 * One helper for every writer of template rows — the editor (`user`), the
 * engine's apply (`engine`, via {@link applyTemplateChanges}) and the owner's
 * data scripts (`prompt`) — so "who last changed this row" has one meaning.
 */
export function carryAndStampRows(
  before: readonly TemplateExercise[],
  after: readonly TemplateExercise[],
  opts: { at: Date; by: TemplateChangeBy },
): TemplateExercise[] {
  const prev = new Map(before.map((r) => [r.exerciseId, r]));
  const carriedRows = after.map((row) => {
    const old = prev.get(row.exerciseId);
    if (!old) return row;
    const carried: Partial<TemplateExercise> = {};
    for (const k of CARRIED_ROW_FIELDS) {
      if (row[k] === undefined && old[k] !== undefined) (carried as Record<string, unknown>)[k] = old[k];
    }
    return { ...row, ...carried };
  });
  return stampChangedRows(before, carriedRows, opts);
}

/**
 * The stamping half of {@link carryAndStampRows}, for a writer whose rows are
 * already complete — one that must be able to REMOVE a field (a superset
 * revert dropping the baseline its activation added), which a carry would
 * silently put back. Rows whose prescription and position are unchanged keep
 * their stamp.
 */
export function stampChangedRows(
  before: readonly TemplateExercise[],
  after: readonly TemplateExercise[],
  opts: { at: Date; by: TemplateChangeBy },
): TemplateExercise[] {
  const prev = new Map(before.map((r, i) => [r.exerciseId, { row: r, position: i }]));
  return after.map((row, i) => {
    const old = prev.get(row.exerciseId);
    const changed = !old || rowContent({ ...old.row }, old.position) !== rowContent(row, i);
    return changed ? { ...row, lastModifiedAt: opts.at.toISOString(), lastModifiedBy: opts.by } : row;
  });
}

/** Every logged move of one exercise across a set of templates, oldest first. */
export function loadChangesFor(
  templates: readonly { name: string; exercises: readonly Pick<TemplateExercise, 'exerciseId' | 'loadLog'>[] }[],
  exerciseId: string,
): Array<LoadChange & { template: string }> {
  return templates
    .flatMap((t) => t.exercises
      .filter((e) => e.exerciseId === exerciseId)
      .flatMap((e) => (e.loadLog ?? []).map((c) => ({ ...c, template: t.name }))))
    .sort((a, b) => a.at.localeCompare(b.at));
}
