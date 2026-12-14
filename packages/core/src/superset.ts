/**
 * Supersets: two or three exercises performed alternately with short rests
 * between them (2026-10-11).
 *
 * ## What a superset is, and is not, in this model
 *
 * A superset changes the ORDER sets are performed in and the REST between
 * them. Nothing else. Each exercise keeps its own identity, load, clusters,
 * effort standard and history; the progression engine still reads one
 * exercise at a time, and a cluster counts once in the weekly audit whether
 * or not it was supersetted.
 *
 * That is why it is a GROUPING of template rows (`supersetGroup` +
 * `pairPosition`) and not a {@link SetStructure}. `SetStructure` describes how
 * one lift's sets are built (straight, myo-reps …); a superset is a
 * relationship between lifts. ADR-0040's declared-but-unread `superset`
 * structure is left alone and stays unread.
 *
 * ## Where the fields live
 *
 * On the template ROW, not the template document. Rules validate a template's
 * top-level keys with `hasOnly` but cannot iterate the `exercises` list, so a
 * row field needs no rules change and no deploy-before-write ordering. The
 * group's two rests (`transitionRestSec`, `roundRestSec`) are stored once, on
 * the group's leader (`pairPosition` 1); {@link groupRest} is the one reader.
 * Starting a session snapshots all four onto every member's
 * `SessionExercise`, so a running workout never needs its template.
 *
 * ## The evidence the guardrails cite
 *
 * Zhang, Weakley et al. 2025 (Sports Med; 19 studies): supersets matched
 * traditional sets for hypertrophy, strength and total reps in less time;
 * agonist–antagonist pairs INCREASED reps (SMD +0.68); pairs with similar
 * biomechanics REDUCED volume load (SMD −1.08); perceived exertion was higher.
 *
 * Pure; no I/O.
 */
import type { MuscleGroup, SetKind } from './workout';
import { restAfterSet, type RestSeconds } from './rest-after-set';

/** Sets done at the station before the effort — never "a unit left open". */
const NON_EFFORT_KINDS: ReadonlySet<SetKind | undefined> = new Set<SetKind | undefined>(['warmup', 'mobility']);

/** Group letters, in the order new groups are named. */
export const SUPERSET_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
/** A pair, or a tri-set. A fourth member is dropped by {@link normalizeSupersets}. */
export const MAX_SUPERSET_SIZE = 3;
export type PairPosition = 1 | 2 | 3;

/**
 * Default rests, seconds. The prescription is "30–45 s" for both; the timer
 * runs the LOW end, the convention `restAfterSec`/`restAfterMaxSec` already
 * follow, and the lifter can raise either per group.
 */
export const DEFAULT_TRANSITION_REST_SEC = 30;
export const DEFAULT_ROUND_REST_SEC = 30;
/** The prescribed range both defaults come from — display only. */
export const SUPERSET_REST_RANGE_SEC = { min: 30, max: 45 } as const;

/** The superset half of a template row or session exercise. */
export interface SupersetFields {
  /** "A", "B", "C"… — absent for a straight exercise. */
  supersetGroup?: string;
  /** 1, 2 or 3 within the group — the order the members alternate in. */
  pairPosition?: PairPosition;
  /** Rest from one member to the next within a round, seconds. Leader row. */
  transitionRestSec?: number;
  /** Rest after the round's last member, before the first again. Leader row. */
  roundRestSec?: number;
  /**
   * Where a member with FEWER rounds than the group sits, leader row
   * ({@link RoundAlign}). Absent = `'start'`: it runs in the first rounds and
   * the longer members finish alone — what every group did before
   * 2026-12-14. `'end'`: it joins the LAST rounds (Program v2.5, owner
   * 2026-12-14: Push C runs OH ext → lateral, then OH ext → lateral → skull).
   */
  roundAlign?: RoundAlign;
}

/** See {@link SupersetFields.roundAlign}. */
export type RoundAlign = 'start' | 'end';

/**
 * Every key of {@link SupersetFields}: the ONE list. Code that strips, copies
 * or restores a row's superset half goes through {@link withoutSuperset} and
 * {@link supersetOf}, so a new field is one line here, never ten hand-kept
 * lists (adding `roundAlign` touched ten, 2026-12-14). A key added to the type
 * and not here fails to compile.
 */
export const SUPERSET_KEYS = ['supersetGroup', 'pairPosition', 'transitionRestSec', 'roundRestSec', 'roundAlign'] as const;
/** The keys only a group's leader carries: its rests and round alignment. */
export const GROUP_KEYS = ['transitionRestSec', 'roundRestSec', 'roundAlign'] as const satisfies readonly (keyof SupersetFields)[];
type MissingSupersetKey = Exclude<keyof SupersetFields, (typeof SUPERSET_KEYS)[number]>;
const SUPERSET_KEYS_COMPLETE: [MissingSupersetKey] extends [never] ? true : MissingSupersetKey = true;
void SUPERSET_KEYS_COMPLETE;

/** The row without its superset half (or only `keys` of it). The same object
 *  when it has none of them. */
export function withoutSuperset<T extends SupersetFields>(
  row: T,
  keys: readonly (keyof SupersetFields)[] = SUPERSET_KEYS,
): Omit<T, keyof SupersetFields> {
  if (!keys.some((k) => k in row)) return row;
  const out: Partial<T> = { ...row };
  for (const k of keys) delete out[k];
  return out as Omit<T, keyof SupersetFields>;
}

/** The row's superset half: only the keys it holds a value for, so spreading
 *  it never writes an `undefined`. */
export function supersetOf(row: SupersetFields): SupersetFields {
  const out: Record<string, unknown> = {};
  for (const k of SUPERSET_KEYS) if (row[k] != null) out[k] = row[k];
  return out as SupersetFields;
}

/** The group's round alignment, read off its leader (else any member). */
export function groupRoundAlign(rows: readonly SupersetFields[], group: string): RoundAlign {
  const members = supersetGroups(rows).get(group) ?? [];
  return members.map((m) => rows[m.index].roundAlign).find((v) => v != null) === 'end' ? 'end' : 'start';
}

/** "A1" for a supersetted row, `undefined` for a straight one. */
export function supersetLabel(row: SupersetFields): string | undefined {
  return row.supersetGroup && row.pairPosition ? `${row.supersetGroup}${row.pairPosition}` : undefined;
}

export interface SupersetMember {
  /** Index of the row in the exercise list. */
  index: number;
  pairPosition: PairPosition;
}

/**
 * Every REAL superset in a list: group letter → members, in alternation order
 * (pairPosition, then list order). A group with one member is not a superset —
 * a partner was removed — and is left out, so it runs as straight sets.
 */
export function supersetGroups(rows: readonly SupersetFields[]): Map<string, SupersetMember[]> {
  const byGroup = new Map<string, SupersetMember[]>();
  rows.forEach((r, index) => {
    if (!r.supersetGroup) return;
    const list = byGroup.get(r.supersetGroup) ?? [];
    list.push({ index, pairPosition: r.pairPosition ?? ((list.length + 1) as PairPosition) });
    byGroup.set(r.supersetGroup, list);
  });
  for (const [g, list] of byGroup) {
    if (list.length < 2) byGroup.delete(g);
    else list.sort((a, b) => a.pairPosition - b.pairPosition || a.index - b.index);
  }
  return byGroup;
}

/** True when the row belongs to a group with at least one partner. */
export function isSupersetted(rows: readonly SupersetFields[], index: number): boolean {
  const g = rows[index]?.supersetGroup;
  return g != null && (supersetGroups(rows).get(g)?.length ?? 0) >= 2;
}

/** The group's two rests, read off its leader (else any member that has
 *  them), else the defaults. */
export function groupRest(
  rows: readonly SupersetFields[],
  group: string,
): { transitionRestSec: number; roundRestSec: number } {
  const members = supersetGroups(rows).get(group) ?? [];
  const pick = (k: 'transitionRestSec' | 'roundRestSec') =>
    members.map((m) => rows[m.index][k]).find((v) => v != null);
  return {
    transitionRestSec: pick('transitionRestSec') ?? DEFAULT_TRANSITION_REST_SEC,
    roundRestSec: pick('roundRestSec') ?? DEFAULT_ROUND_REST_SEC,
  };
}

/**
 * Put a row list into canonical superset form — what every writer saves:
 *
 * - a group with one member loses its group (it is straight now);
 * - members are CONTIGUOUS, gathered at the first member's place in
 *   alternation order (a superset is performed as a block, so it is listed
 *   as one);
 * - members beyond {@link MAX_SUPERSET_SIZE} leave the group;
 * - groups are re-lettered A, B, C… in list order and members renumbered
 *   1, 2, 3;
 * - the two rests sit on the leader only.
 *
 * Rows that are already canonical come back by reference.
 */
/** How a SESSION is normalized: its group letters stay what the lifter has
 *  been reading all workout (re-lettering B to A mid-session renames a
 *  station), and every member keeps the group's rests, as the start snapshot
 *  wrote them. Templates use the defaults: re-lettered, rests on the leader. */
export interface NormalizeOptions {
  keepLetters?: boolean;
  restsOnEveryMember?: boolean;
}

export function normalizeSupersets<T extends SupersetFields>(rows: readonly T[], opts: NormalizeOptions = {}): T[] {
  const groups = supersetGroups(rows);
  const strip = (r: T): T => withoutSuperset(r) as T;
  const out: T[] = [];
  const placed = new Set<number>();
  let letter = 0;
  rows.forEach((row, i) => {
    if (placed.has(i)) return;
    const members = row.supersetGroup ? groups.get(row.supersetGroup) : undefined;
    if (!members) {
      placed.add(i);
      out.push(strip(row));
      return;
    }
    const kept = members.slice(0, MAX_SUPERSET_SIZE);
    const rest = groupRest(rows, row.supersetGroup!);
    // `'end'` is stored; `'start'` is the absence of the field, so every
    // group written before it existed reads back unchanged.
    const align = groupRoundAlign(rows, row.supersetGroup!) === 'end' ? { roundAlign: 'end' as const } : {};
    const name = opts.keepLetters ? row.supersetGroup! : SUPERSET_LETTERS[letter++ % SUPERSET_LETTERS.length];
    kept.forEach((m, k) => {
      placed.add(m.index);
      const src = rows[m.index];
      const pos = (k + 1) as PairPosition;
      const want: SupersetFields = k === 0 || opts.restsOnEveryMember
        ? { supersetGroup: name, pairPosition: pos, transitionRestSec: rest.transitionRestSec, roundRestSec: rest.roundRestSec, ...align }
        : { supersetGroup: name, pairPosition: pos };
      const same = src.supersetGroup === want.supersetGroup && src.pairPosition === want.pairPosition
        && src.transitionRestSec === want.transitionRestSec && src.roundRestSec === want.roundRestSec
        && src.roundAlign === want.roundAlign;
      out.push(same ? src : ({ ...strip(src), ...want } as T));
    });
    // Overflow members run straight, right after the block.
    for (const m of members.slice(MAX_SUPERSET_SIZE)) {
      placed.add(m.index);
      out.push(strip(rows[m.index]));
    }
  });
  return out;
}

/**
 * Pair the row at `index` with the row after it. When `index` is already in a
 * group, the next row joins that group (a tri-set) if there is room. A next row
 * already in ANOTHER group is left alone (the list comes back unchanged).
 * Returns the canonical list.
 */
export function canPairWithNext(rows: readonly SupersetFields[], index: number): boolean {
  const a = rows[index];
  const b = rows[index + 1];
  if (!a || !b) return false;
  const groups = supersetGroups(rows);
  const own = a.supersetGroup && groups.has(a.supersetGroup) ? a.supersetGroup : undefined;
  if (b.supersetGroup && groups.has(b.supersetGroup)) return false;
  return !own || (groups.get(own)?.length ?? 0) < MAX_SUPERSET_SIZE;
}

export function pairWithNext<T extends SupersetFields>(rows: readonly T[], index: number): T[] {
  const a = rows[index];
  const b = rows[index + 1];
  if (!a || !b) return [...rows];
  const groups = supersetGroups(rows);
  const used = new Set(rows.map((r) => r.supersetGroup).filter(Boolean));
  const group = a.supersetGroup && groups.has(a.supersetGroup)
    ? a.supersetGroup
    : [...SUPERSET_LETTERS].find((l) => !used.has(l)) ?? 'Z';
  const size = groups.get(group)?.length ?? 1;
  if (size >= MAX_SUPERSET_SIZE) return [...rows];
  // Never take the next row out of a pair of its own: that would dissolve a
  // choice the lifter made, silently. They unpair it first.
  if (b.supersetGroup && groups.has(b.supersetGroup) && b.supersetGroup !== group) return [...rows];
  const next = rows.map((r, i) => {
    if (i === index && !groups.has(group)) return { ...r, supersetGroup: group, pairPosition: 1 as PairPosition };
    if (i === index + 1) {
      return { ...withoutSuperset(r, GROUP_KEYS), supersetGroup: group, pairPosition: (size + 1) as PairPosition } as T;
    }
    return r;
  });
  return normalizeSupersets(next);
}

/** Take the row at `index` out of its group; a partner left alone goes
 *  straight too. Returns the canonical list. */
export function unpair<T extends SupersetFields>(rows: readonly T[], index: number, opts: NormalizeOptions = {}): T[] {
  const next = rows.map((r, i) => (i === index ? (withoutSuperset(r) as T) : r));
  // The leader's group-level fields (rests, round alignment) stay with the
  // group when the leader leaves it; the heir's own values win.
  const g = rows[index]?.supersetGroup;
  const leaving = rows[index] ? withoutSuperset(supersetOf(rows[index]), ['supersetGroup', 'pairPosition']) : {};
  if (g && Object.keys(leaving).length > 0) {
    const heir = next.findIndex((r) => r.supersetGroup === g);
    if (heir >= 0) next[heir] = { ...next[heir], ...leaving, ...supersetOf(next[heir]) };
  }
  return normalizeSupersets(next, opts);
}

// ─── The alternating flow ───────────────────────────────────────

/**
 * An exercise's sets split into UNITS — the thing a superset alternates.
 *
 * A cluster (activation + its minis / continuations, and a drop set that
 * follows it) is one unit; a straight working set is one unit. Warm-ups and
 * mobility holds ride with the unit after them, so they are done at the
 * station before its first effort. Returns set indices per unit, in order.
 */
export function exerciseUnits(sets: readonly { kind: SetKind }[]): number[][] {
  const units: number[][] = [];
  let lead: number[] = [];
  let open: number[] | null = null;
  let openIsCluster = false;
  sets.forEach((s, i) => {
    switch (s.kind) {
      case 'warmup':
      case 'mobility':
        lead.push(i);
        open = null;
        return;
      case 'activation':
        open = [...lead, i];
        openIsCluster = true;
        units.push(open);
        lead = [];
        return;
      case 'mini':
      case 'continuation':
        if (open && openIsCluster) open.push(i);
        else {
          // An orphan mini opens its own cluster, as `normalizeClusterGroups` does.
          open = [...lead, i];
          openIsCluster = true;
          units.push(open);
          lead = [];
        }
        return;
      case 'drop':
        if (open) open.push(i);
        else {
          open = [...lead, i];
          openIsCluster = false;
          units.push(open);
          lead = [];
        }
        return;
      default:
        open = [...lead, i];
        openIsCluster = false;
        units.push(open);
        lead = [];
    }
  });
  if (lead.length) {
    if (units.length) units[units.length - 1].push(...lead);
    else units.push(lead);
  }
  return units;
}

/** One stop in the workout: one unit of one exercise. */
export interface FlowStep {
  exerciseIndex: number;
  /** Which unit of the exercise (0-based). */
  unit: number;
  /** Which round of its superset (0-based); `unit` again outside one, and
   *  inside one unless the row runs both sides in a round
   *  (`sideSwitchSec`), where an L and an R unit share a round. */
  round: number;
  setIndices: number[];
  /** "A1" inside a superset. */
  label?: string;
  group?: string;
}

type FlowRow = SupersetFields & { sets: readonly { kind: SetKind; label?: string }[]; sideSwitchSec?: number };

const SIDE_LABELS: ReadonlySet<string> = new Set(['L', 'R']);
/** The side a unit is for: the label on its first effort set, if L or R. */
function unitSide(row: FlowRow, unit: readonly number[]): string | undefined {
  const first = unit.find((i) => !NON_EFFORT_KINDS.has(row.sets[i]?.kind));
  const label = first != null ? row.sets[first]?.label?.trim() : undefined;
  return label && SIDE_LABELS.has(label) ? label : undefined;
}

/**
 * A superset member's units grouped into ROUNDS. One unit per round, except
 * on a row with `sideSwitchSec` (Program v2.4): an L unit and the R unit right
 * after it (or R then L) share a round, so the round runs both sides back to
 * back — "Incline → Calf L → Calf R" — instead of one side per round.
 */
function memberRounds(row: FlowRow): number[][] {
  const units = exerciseUnits(row.sets);
  if (row.sideSwitchSec == null) return units.map((_, u) => [u]);
  const rounds: number[][] = [];
  for (let u = 0; u < units.length; u++) {
    const side = unitSide(row, units[u]);
    const next = u + 1 < units.length ? unitSide(row, units[u + 1]) : undefined;
    if (side && next && next !== side) {
      rounds.push([u, u + 1]);
      u++;
    } else rounds.push([u]);
  }
  return rounds;
}

/**
 * The order the session is performed in. Straight exercises run unit after
 * unit; a superset runs A1 unit 1 → A2 unit 1 → A1 unit 2 → A2 unit 2 …, and
 * when the members have different unit counts the leftover units run alone,
 * in alternation order. A group is emitted where its first member sits. A
 * member with `sideSwitchSec` does both sides of an L/R pair in one round
 * ({@link memberRounds}).
 */
export function supersetFlow(rows: readonly FlowRow[]): FlowStep[] {
  const groups = supersetGroups(rows);
  const steps: FlowStep[] = [];
  const emitted = new Set<string>();
  rows.forEach((row, exerciseIndex) => {
    const members = row.supersetGroup ? groups.get(row.supersetGroup) : undefined;
    if (!members) {
      exerciseUnits(row.sets).forEach((setIndices, unit) => steps.push({ exerciseIndex, unit, round: unit, setIndices }));
      return;
    }
    if (emitted.has(row.supersetGroup!)) return;
    emitted.add(row.supersetGroup!);
    const unitsOf = members.map((m) => exerciseUnits(rows[m.index].sets));
    const roundsOf = members.map((m) => memberRounds(rows[m.index]));
    const rounds = Math.max(...roundsOf.map((r) => r.length));
    // `'end'`: a member with fewer rounds starts late, so it shares the LAST
    // rounds — round r holds its round r - offset.
    const end = groupRoundAlign(rows, row.supersetGroup!) === 'end';
    const offsetOf = roundsOf.map((r) => (end ? rounds - r.length : 0));
    for (let r = 0; r < rounds; r++) {
      members.forEach((m, k) => {
        const label = supersetLabel({ supersetGroup: row.supersetGroup, pairPosition: (k + 1) as PairPosition });
        for (const unit of roundsOf[k][r - offsetOf[k]] ?? []) {
          steps.push({ exerciseIndex: m.index, unit, round: r, setIndices: unitsOf[k][unit], group: row.supersetGroup, ...(label ? { label } : {}) });
        }
      });
    }
  });
  return steps;
}

export type RestKind =
  /** Inside a unit: between mini-sets, or into a drop / continuation. */
  | 'intra'
  /** Between two units of the same straight exercise. */
  | 'cluster'
  /** After an exercise (or a whole superset), before the next one. */
  | 'after-exercise'
  /** From one superset member to the next, within a round. */
  | 'transition'
  /** After the round's last member, before its first again. */
  | 'round';

export interface FlowRest {
  seconds: number;
  kind: RestKind;
  /** The set that comes next in the flow, if any. `unit` is its cluster,
   *  0-based ("Next: DB Lateral Raise (cluster 2)"). */
  next?: { exerciseIndex: number; setIndex: number; unit?: number; label?: string };
  /** On a `round` rest: which round comes next, of how many ("Round 2 of 3"). */
  round?: { n: number; total: number };
  /** The next set is this lift's drop step (train audit round 2, A2): the
   *  rest names it, so it is not walked past after the last cluster. */
  intoDrop?: true;
}

/**
 * Which rest follows the set at (`exerciseIndex`, `setIndex`), and what comes
 * after it — the superset-aware sibling of {@link restAfterSet}.
 *
 * Inside a unit nothing changes: mini-set rest, the drop and continuation
 * constants. Between units of a superset:
 *
 * - to the next member in the same round → the group's transition rest;
 * - to another member in the next round → the round rest, whether that round
 *   has one member or several (a round is every member with a cluster left in
 *   it, in member order);
 * - to this exercise's OWN next unit → its between-cluster rest, carrying
 *   `round` when nobody else has that round open (a leftover of this lift),
 *   without it while its partner still has that round open;
 * - back to a partner unit of THIS round that was started and left open (the
 *   lifter jumped ahead mid-cluster) → the transition rest, into it;
 * - after the group's last unit → the rest after the exercise.
 *
 * "Next" skips what is already logged when `isDone` is given: a lifter whose
 * A1 station was taken and who did all of A2 first is not sent back to A2
 * after A1's cluster, and gets A1's own between-cluster rest instead of a
 * 30-second switch to a finished exercise.
 *
 * `restFor` gives an exercise's ordinary rests (template, row and ⋯ override
 * already resolved by the caller). The group's rests come from the rows.
 */
export function restAfterSetInFlow(
  rows: readonly FlowRow[],
  exerciseIndex: number,
  setIndex: number,
  restFor: (exerciseIndex: number) => RestSeconds,
  isDone?: (exerciseIndex: number, setIndex: number) => boolean,
): FlowRest {
  const row = rows[exerciseIndex];
  const own = restFor(exerciseIndex);
  const flow = supersetFlow(rows);
  const at = flow.findIndex((s) => s.exerciseIndex === exerciseIndex && s.setIndices.includes(setIndex));
  const step = flow[at];
  const open = (s: FlowStep) => !isDone || s.setIndices.some((i) => !isDone(s.exerciseIndex, i));
  const nextStep = at >= 0 ? flow.slice(at + 1).find(open) : undefined;
  const nextOf = (s: FlowStep | undefined) =>
    s ? { exerciseIndex: s.exerciseIndex, setIndex: firstOpen(s), unit: s.unit, ...(s.label ? { label: s.label } : {}) } : undefined;
  const firstOpen = (s: FlowStep) => s.setIndices.find((i) => !isDone?.(s.exerciseIndex, i)) ?? s.setIndices[0];

  // Mid-unit, or a set the flow does not know: the per-exercise rule decides.
  const lastOfUnit = step != null && step.setIndices[step.setIndices.length - 1] === setIndex;
  if (!step || !lastOfUnit) {
    const seconds = restAfterSet(row?.sets ?? [], setIndex, own);
    const nextIdx = step ? step.setIndices[step.setIndices.indexOf(setIndex) + 1] : undefined;
    return {
      seconds,
      kind: 'intra',
      ...(nextIdx != null ? { next: { exerciseIndex, setIndex: nextIdx, ...(step ? { unit: step.unit } : {}), ...(step?.label ? { label: step.label } : {}) } } : {}),
      ...(nextIdx != null && row?.sets[nextIdx]?.kind === 'drop' ? { intoDrop: true as const } : {}),
    };
  }

  const next = nextOf(nextStep);
  if (!step.group) {
    // A straight exercise: the per-exercise rule already knows "next cluster"
    // from "next exercise".
    const sameExercise = nextStep?.exerciseIndex === exerciseIndex;
    return {
      seconds: restAfterSet(row.sets, setIndex, own),
      kind: sameExercise ? 'cluster' : 'after-exercise',
      ...(next ? { next } : {}),
    };
  }

  const { transitionRestSec, roundRestSec } = groupRest(rows, step.group);
  const groupSteps = flow.filter((s) => s.group === step.group);
  const total = Math.max(...groupSteps.map((s) => s.round)) + 1;
  // A partner unit of THIS round that the lifter STARTED and left open sits
  // BEHIND this step in the flow, so a forward search never offers it: the
  // lifter who did A1 1a and then jumped to A2 is sent back to A1 1b on the
  // switch rest, not on to A2 set 2 (Train UX pass L1). Narrow on purpose, so
  // a set skipped by choice never bounces every later tick back to it:
  // - effort sets only — a warm-up or mobility hold rides in unit 0 and an
  //   unticked one is a choice, not a station left mid-way;
  // - "left open" = an open effort set AFTER a ticked one in that unit (an
  //   untouched unit behind is a choice too: the station was taken);
  // - this round only, and never once that exercise has a later unit ticked —
  //   the lifter moved on. Only with a logged-state reader.
  const resumeAt = (s: FlowStep): number | undefined => {
    const effort = s.setIndices.filter((i) => !NON_EFFORT_KINDS.has(rows[s.exerciseIndex]?.sets[i]?.kind));
    const first = effort.findIndex((i) => isDone!(s.exerciseIndex, i));
    return first < 0 ? undefined : effort.slice(first + 1).find((i) => !isDone!(s.exerciseIndex, i));
  };
  const movedOn = (s: FlowStep) =>
    groupSteps.some((g) => g.exerciseIndex === s.exerciseIndex && g.unit > s.unit && g.setIndices.some((i) => isDone!(g.exerciseIndex, i)));
  const behind = isDone
    ? flow.slice(0, at).find((s) => s.group === step.group && s.exerciseIndex !== exerciseIndex && s.round === step.round && resumeAt(s) != null && !movedOn(s))
    : undefined;
  if (behind) {
    return {
      seconds: transitionRestSec,
      kind: 'transition',
      next: { exerciseIndex: behind.exerciseIndex, setIndex: resumeAt(behind)!, unit: behind.unit, ...(behind.label ? { label: behind.label } : {}) },
    };
  }
  if (nextStep?.group === step.group) {
    if (nextStep.exerciseIndex === exerciseIndex && nextStep.round === step.round) {
      // The other side of an L/R pair in the same round (`sideSwitchSec`):
      // straight on to it, the other side rested while this one worked.
      return { seconds: row.sideSwitchSec ?? own.cluster, kind: 'transition', ...(next ? { next } : {}) };
    }
    if (nextStep.exerciseIndex === exerciseIndex) {
      // The next open unit is this exercise's own: an ordinary between-cluster
      // rest, as for a straight lift. It is a leftover round — "its partner is
      // done · Round 2/3" — only when the partner has nothing open in that
      // round; otherwise the partner is still to come and saying so is false.
      const partnerOpen = groupSteps.some((s) => s.round === nextStep.round && s.exerciseIndex !== exerciseIndex && open(s));
      return {
        seconds: own.cluster,
        kind: 'cluster',
        ...(partnerOpen ? {} : { round: { n: nextStep.round + 1, total } }),
        ...(next ? { next } : {}),
      };
    }
    if (nextStep.round === step.round) return { seconds: transitionRestSec, kind: 'transition', ...(next ? { next } : {}) };
    // Into the next round — every member with a cluster left in it, in member
    // order — on the group's round rest, also when that round has ONE member
    // (Push v2 Superset C, 2026-10-15: C3 Skull Crusher → C2 lateral raise
    // cluster 2 is a round boundary, 30 s, owner's spec). Until then a
    // one-member round ran on that lift's own between-cluster rest, as if
    // straight; but it has rested since its last cluster — a switch, the other
    // members' clusters, this round rest — and a member that needs a minimum
    // between its own clusters says so (`minClusterRestSec`, applied to every
    // `round` rest by `roundRestWithFloor`).
    return { seconds: roundRestSec, kind: 'round', round: { n: nextStep.round + 1, total }, ...(next ? { next } : {}) };
  }
  return { seconds: own.afterExercise ?? own.cluster, kind: 'after-exercise', ...(next ? { next } : {}) };
}

/**
 * The tag each row shows ("A1"), derived from the REAL groups — so a card never
 * claims a pairing the flow does not run (a partner removed or replaced
 * mid-session leaves a lone member, which runs straight and is untagged), and a
 * tri-set that lost its middle member renumbers A1, A2 rather than A1, A3.
 */
export function supersetTags(rows: readonly SupersetFields[]): (string | undefined)[] {
  const out: (string | undefined)[] = rows.map(() => undefined);
  for (const [group, members] of supersetGroups(rows)) {
    members.forEach((m, k) => {
      out[m.index] = `${group}${k + 1}`;
    });
  }
  return out;
}

/** Resolve a template's superset fields onto each of its session exercises at
 *  start: group, position and the group's two rests on EVERY member, so the
 *  running workout reads them without the template. Straight rows get none. */
export function snapshotSupersets<R extends SupersetFields>(rows: readonly R[]): SupersetFields[] {
  const groups = supersetGroups(rows);
  return rows.map((r, i) => {
    const members = r.supersetGroup ? groups.get(r.supersetGroup) : undefined;
    if (!members) return {};
    const rest = groupRest(rows, r.supersetGroup!);
    return {
      supersetGroup: r.supersetGroup,
      pairPosition: (members.findIndex((m) => m.index === i) + 1) as PairPosition,
      transitionRestSec: rest.transitionRestSec,
      roundRestSec: rest.roundRestSec,
      ...(groupRoundAlign(rows, r.supersetGroup!) === 'end' ? { roundAlign: 'end' as const } : {}),
    };
  });
}

// ─── Guardrails ─────────────────────────────────────────────────

/**
 * Muscle groups that oppose each other across a joint — the pairs whose
 * supersets Zhang 2025 found INCREASE reps. Deliberately short: `shoulders`
 * is one group covering front and rear delts, so it opposes nothing reliably,
 * and `core` has no antagonist in this taxonomy.
 */
export const ANTAGONIST_PAIRS: readonly (readonly [MuscleGroup, MuscleGroup])[] = [
  ['chest', 'back'],
  ['biceps', 'triceps'],
  ['quads', 'hamstrings'],
];

export type PairKind =
  /** Both exercises' PRIMARY muscle is the same — expected to cost volume. */
  | 'same-muscle'
  /** The primaries oppose each other — the best-supported pairing. */
  | 'agonist-antagonist'
  /** Different primaries, but one primary also works in the other lift
   *  (a press's triceps beside an extension). Not in the three-way spec: said
   *  plainly rather than mislabelled "non-competing". */
  | 'overlapping'
  /** Unrelated muscles. Likely fine, less studied. */
  | 'non-competing'
  /** A member has no muscles tagged: nothing to judge. */
  | 'unknown';

export interface PairJudgement {
  kind: PairKind;
  /** The shared muscle for `same-muscle` / `overlapping`. */
  muscle?: MuscleGroup;
}

/**
 * Judge one pairing from each exercise's ordered muscle list. The PRIMARY
 * muscle is `muscles[0]` — the same reading the weekly cluster audit uses, so
 * "which muscle does this lift train" has one answer across the app.
 */
export function classifyPair(a: readonly MuscleGroup[], b: readonly MuscleGroup[]): PairJudgement {
  const pa = a[0];
  const pb = b[0];
  if (!pa || !pb) return { kind: 'unknown' };
  if (pa === pb) return { kind: 'same-muscle', muscle: pa };
  if (ANTAGONIST_PAIRS.some(([x, y]) => (x === pa && y === pb) || (x === pb && y === pa))) {
    return { kind: 'agonist-antagonist' };
  }
  if (b.includes(pa)) return { kind: 'overlapping', muscle: pa };
  if (a.includes(pb)) return { kind: 'overlapping', muscle: pb };
  return { kind: 'non-competing' };
}

/**
 * A load test is pending when the load this session will use differs from the
 * load the exercise was last lifted at in the direction of progress — heavier,
 * or less assistance. The first session at a new load is the test of it, and a
 * superset's shorter rest would confound that test. `plannedLoad` is what the
 * session will seed (the engine's call, the lifter's own load winning — see
 * `honourLifterLoad`), not merely the template's number.
 */
export function pendingLoadTest(
  plannedLoad: number | undefined,
  history: readonly { sets: readonly { kind: SetKind; weight?: number; reps?: number }[] }[],
  assisted = false,
): { from: number; to: number } | null {
  if (plannedLoad == null) return null;
  for (const ex of history) {
    const loads = ex.sets
      .filter((s) => (s.kind === 'activation' || s.kind === 'working') && s.reps != null && s.weight != null)
      .map((s) => s.weight as number);
    if (loads.length === 0) continue;
    const last = assisted ? Math.min(...loads) : Math.max(...loads);
    const progressed = assisted ? plannedLoad < last - 0.01 : plannedLoad > last + 0.01;
    return progressed ? { from: last, to: plannedLoad } : null;
  }
  return null;
}

export interface GroupWarning {
  group: string;
  /** Every pair in the group, in alternation order, with where the two sit in
   *  the performed sequence when it is known ({@link pairSpacing}). */
  pairs: { a: number; b: number; judgement: PairJudgement; spacing?: PairSpacing }[];
  /** A straight lift performed right before the group's first cluster or
   *  right after its last, with the SAME primary muscle as the member next to
   *  it — consecutive "into the next block" (Program v2.1). Needs the rows'
   *  sets, like `spacing`. */
  neighbours?: { member: number; neighbour: number; muscle: MuscleGroup }[];
  /** Members (row indices) with a pending load test. */
  pendingLoadTests: number[];
}

/** Rests when a caller has none: the app's defaults (`session-duration.ts`
 *  `DURATION`). */
export const DEFAULT_REST_SECONDS: RestSeconds = { mini: 10, cluster: 90, afterExercise: 90 };

/** The least time between two same-muscle members for the pairing to be
 *  OK — the minimum the program already keeps between a member's own
 *  clusters (`minClusterRestSec`, 90 s on A1/B1). */
export const SAME_MUSCLE_MIN_GAP_SEC = 90;

/** How two members of a group sit in the performed sequence. */
export type PairSpacing =
  /** One's cluster runs straight into the other's somewhere — also across a
   *  round boundary (C3 → C1 of the next round). */
  | { adjacent: true }
  /** Never back-to-back. `between` are the members whose clusters sit
   *  between them where they come closest; `gapSec` is that closest gap,
   *  estimated (see {@link pairSpacing}). */
  | { adjacent: false; between: number[]; gapSec: number };

/**
 * Where two members of a group fall in the performed sequence
 * ({@link supersetFlow} — the order the live session runs and the estimator
 * counts): back-to-back somewhere, or always separated, and by how long.
 *
 * Exists for the tri-set whose first and third members share a muscle (Push
 * v2's Superset C, 2026-10-15: Overhead DB Extension → lateral raise cluster
 * 1 → Skull Crusher → lateral raise cluster 2). Zhang 2025's same-muscle cost
 * is one lift's set done straight after the other's; with a lateral cluster
 * and two switches between them the triceps are not worked consecutively.
 *
 * The gap is estimated the way `estimateTemplateDuration` estimates a
 * session: {@link CLUSTER_ESTIMATE_SEC} per intervening cluster plus every
 * rest the flow runs between them ({@link restAfterSetInFlow} with `restFor`,
 * so switch, round and between-cluster rests as configured).
 *
 * `undefined` when the two are not in one group, when a member has no sets
 * (the flow cannot be known), or when they never follow one another.
 */
export function pairSpacing(
  rows: readonly (SupersetFields & { sets?: readonly { kind: SetKind }[] })[],
  a: number,
  b: number,
  restFor: (exerciseIndex: number) => RestSeconds = () => DEFAULT_REST_SECONDS,
): PairSpacing | undefined {
  const group = rows[a]?.supersetGroup;
  if (!group || rows[b]?.supersetGroup !== group) return undefined;
  const members = supersetGroups(rows).get(group) ?? [];
  if (members.length === 0 || members.some((m) => rows[m.index].sets == null)) return undefined;
  const flowRows = rows as readonly FlowRow[];
  const flow = supersetFlow(flowRows);
  const restOut = (k: number) => restAfterSetInFlow(flowRows, flow[k].exerciseIndex, flow[k].setIndices[flow[k].setIndices.length - 1], restFor).seconds;
  let closest: { between: number[]; gapSec: number } | undefined;
  let last: number | undefined;
  for (let i = 0; i < flow.length; i++) {
    const ex = flow[i].exerciseIndex;
    if (ex !== a && ex !== b) continue;
    if (last != null && flow[last].exerciseIndex !== ex) {
      if (i === last + 1) return { adjacent: true };
      let gapSec = (i - last - 1) * CLUSTER_ESTIMATE_SEC;
      for (let k = last; k < i; k++) gapSec += restOut(k);
      if (!closest || gapSec < closest.gapSec) {
        const mid = new Set(flow.slice(last + 1, i).map((s) => s.exerciseIndex));
        closest = { between: members.map((m) => m.index).filter((x) => mid.has(x)), gapSec };
      }
    }
    last = i;
  }
  return closest ? { adjacent: false, ...closest } : undefined;
}

/**
 * How the editor treats a pair that shares a primary muscle, from its
 * {@link PairSpacing}:
 * - `consecutive` — back-to-back somewhere (or the order is unknown): the
 *   Zhang 2025 warning, with the fix buttons;
 * - `separated` — never back-to-back and at least
 *   {@link SAME_MUSCLE_MIN_GAP_SEC} apart: an info line, no warning;
 * - `too-close` — never back-to-back, but under that: a warning to add
 *   switch rest or reorder.
 */
export type SameMuscleVerdict = 'consecutive' | 'separated' | 'too-close';

export function sameMuscleVerdict(spacing: PairSpacing | undefined): SameMuscleVerdict {
  if (!spacing || spacing.adjacent) return 'consecutive';
  return spacing.gapSec >= SAME_MUSCLE_MIN_GAP_SEC ? 'separated' : 'too-close';
}

/**
 * What the template editor shows under each superset: the pair type of every
 * pairing, and which members have a load test pending. Advisory only — saving
 * is never blocked. Rows that carry their `sets` also get each pair's
 * `spacing` — `restFor` gives the rests it is estimated with.
 */
export function supersetWarnings(
  rows: readonly (SupersetFields & { exerciseId: string; sets?: readonly { kind: SetKind }[] })[],
  musclesOf: (exerciseId: string) => readonly MuscleGroup[],
  hasPendingLoadTest: (exerciseId: string) => boolean = () => false,
  restFor?: (exerciseIndex: number) => RestSeconds,
): GroupWarning[] {
  const out: GroupWarning[] = [];
  for (const [group, members] of supersetGroups(rows)) {
    const pairs: GroupWarning['pairs'] = [];
    for (let i = 0; i < members.length; i++) {
      for (let j = i + 1; j < members.length; j++) {
        const a = members[i].index;
        const b = members[j].index;
        const spacing = pairSpacing(rows, a, b, restFor);
        pairs.push({ a, b, judgement: classifyPair(musclesOf(rows[a].exerciseId), musclesOf(rows[b].exerciseId)), ...(spacing ? { spacing } : {}) });
      }
    }
    const neighbours = blockNeighbours(rows, group, musclesOf);
    out.push({
      group,
      pairs,
      ...(neighbours.length ? { neighbours } : {}),
      pendingLoadTests: members.map((m) => m.index).filter((i) => hasPendingLoadTest(rows[i].exerciseId)),
    });
  }
  return out.sort((x, y) => x.group.localeCompare(y.group));
}

/** The straight lifts on either side of a group in the performed sequence
 *  that share the adjacent member's primary muscle. */
function blockNeighbours(
  rows: readonly (SupersetFields & { exerciseId: string; sets?: readonly { kind: SetKind }[] })[],
  group: string,
  musclesOf: (exerciseId: string) => readonly MuscleGroup[],
): NonNullable<GroupWarning['neighbours']> {
  if (rows.some((r) => r.sets == null)) return [];
  const flow = supersetFlow(rows as readonly FlowRow[]);
  const first = flow.findIndex((s) => s.group === group);
  let last = -1;
  flow.forEach((s, i) => { if (s.group === group) last = i; });
  if (first < 0) return [];
  const out: NonNullable<GroupWarning['neighbours']> = [];
  for (const [member, other] of [[flow[first], flow[first - 1]], [flow[last], flow[last + 1]]] as const) {
    if (!other || other.group === group) continue;
    const j = classifyPair(musclesOf(rows[member.exerciseIndex].exerciseId), musclesOf(rows[other.exerciseIndex].exerciseId));
    if (j.kind === 'same-muscle' && j.muscle) out.push({ member: member.exerciseIndex, neighbour: other.exerciseIndex, muscle: j.muscle });
  }
  return out;
}

/**
 * Total rest a row list prescribes BETWEEN units, seconds — every gap in the
 * flow except after the last unit (that one leads into cardio or the end, and
 * is the same either way). Intra-cluster rests are left out: a superset does
 * not change them. Used to estimate what a superset version saves, from the
 * same {@link restAfterSetInFlow} the workout runs on.
 */
export function plannedRestSec(rows: readonly FlowRow[], restFor: (exerciseIndex: number) => RestSeconds): number {
  const flow = supersetFlow(rows);
  let total = 0;
  for (let i = 0; i < flow.length - 1; i++) {
    const s = flow[i];
    total += restAfterSetInFlow(rows, s.exerciseIndex, s.setIndices[s.setIndices.length - 1], restFor).seconds;
  }
  return total;
}

/**
 * Move a row from `from` to `to` (a drag) and keep the supersets honest.
 *
 * A member dragged away from every group-mate LEAVES its group (returned as
 * `left`, so the screen can say so); a straight row dropped inside a block is
 * moved out to just after it; the result is canonical. Without this the tag
 * kept saying "A2" on a row nowhere near A1 and save snapped it back — what
 * was shown was not what got saved.
 */
export function reorderWithSupersets<T extends SupersetFields>(
  rows: readonly T[],
  from: number,
  to: number,
  opts: NormalizeOptions = {},
): { rows: T[]; left?: { row: T; group: string } } {
  if (from === to || !rows[from] || to < 0 || to >= rows.length) return { rows: [...rows] };
  const next = [...rows];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  const g = moved.supersetGroup;
  if (g && supersetGroups(rows).has(g)) {
    const nearMate = [next[to - 1], next[to + 1]].some((r) => r != null && r !== moved && r.supersetGroup === g);
    if (!nearMate) {
      const solo = unpair(next, to, opts);
      return { rows: solo, left: { row: moved, group: g } };
    }
  }
  // Inside a block the LIST order is the alternation order now: dragging A1
  // below A2 makes it A2.
  const seen = new Map<string, number>();
  const renumbered = next.map((r) => {
    if (!r.supersetGroup) return r;
    const k = (seen.get(r.supersetGroup) ?? 0) + 1;
    seen.set(r.supersetGroup, k);
    return r.pairPosition === k ? r : { ...r, pairPosition: k as PairPosition };
  });
  return { rows: normalizeSupersets(renumbered, opts) };
}

/**
 * The list's order in UNITS: each superset is one block of its row indices,
 * each straight row a block of one. What a one-step move moves, and how a
 * position is counted out loud ("Superset A moved to 2 of 4").
 */
export function orderBlocks(rows: readonly SupersetFields[]): number[][] {
  const real = supersetGroups(rows);
  const blocks: number[][] = [];
  rows.forEach((r, i) => {
    const last = blocks[blocks.length - 1];
    const g = r.supersetGroup && real.has(r.supersetGroup) ? r.supersetGroup : undefined;
    if (g && last && rows[last[0]].supersetGroup === g) last.push(i);
    else blocks.push([i]);
  });
  return blocks;
}

/**
 * A ONE-STEP move (▲ / ▼, VoiceOver's move up / down) that treats a superset
 * as one unit: a straight row next to a block hops over the whole block, and
 * moving any member moves the whole block. Leaving a superset is never a
 * side effect of a one-step move — that is "Unpair", said out loud. (A
 * one-step move used to swap a row INTO a block, which normalizing then
 * undid — the move did nothing — or left a member with no adjacent partner,
 * which dissolved the pair without a word.)
 *
 * Returns the new list and where the moved row now sits; the list comes back
 * unchanged at either end. Letters and rests are untouched.
 */
export function moveBlockAware<T extends SupersetFields>(
  rows: readonly T[],
  from: number,
  dir: -1 | 1,
): { rows: T[]; newIndex: number } {
  const blocks = orderBlocks(rows);
  const at = blocks.findIndex((b) => b.includes(from));
  const to = at + dir;
  if (at < 0 || to < 0 || to >= blocks.length) return { rows: [...rows], newIndex: from };
  const order = [...blocks];
  [order[at], order[to]] = [order[to], order[at]];
  const flat = order.flat();
  return { rows: flat.map((i) => rows[i]), newIndex: flat.indexOf(from) };
}

/**
 * The live session's move, one rule for ▲ / ▼ and for a drag
 * (`useTrain.moveExerciseInActive` is a thin wrapper around it).
 *
 * - No superset in the list: a plain move.
 * - One step: block-aware ({@link moveBlockAware}) — a superset moves as one
 *   unit and is never dissolved.
 * - A drag: {@link reorderWithSupersets} with the letters and the snapshot's
 *   rests kept as the lifter has read them; a member dragged away from its
 *   partner leaves the pair and is reported in `left`.
 *
 * `newIndex` is where the MOVED row now sits (the open card follows it).
 * `changed` is false when nothing moved — at an end, or a drop on itself —
 * so the caller can skip the write.
 */
export function moveInSession<T extends SupersetFields & { exerciseId: string }>(
  rows: readonly T[],
  from: number,
  to: number,
): { rows: T[]; newIndex: number; changed: boolean; left?: { row: T; group: string } } {
  const same = { rows: [...rows], newIndex: from, changed: false };
  if (from === to || !rows[from] || to < 0 || to >= rows.length) return same;
  let next: T[];
  let newIndex = to;
  let left: { row: T; group: string } | undefined;
  if (!rows.some((r) => r.supersetGroup)) {
    next = [...rows];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
  } else if (Math.abs(to - from) === 1) {
    const r = moveBlockAware(rows, from, to > from ? 1 : -1);
    next = r.rows;
    newIndex = r.newIndex;
  } else {
    const moved = rows[from];
    const r = reorderWithSupersets(rows, from, to, { keepLetters: true, restsOnEveryMember: true });
    next = r.rows;
    // Unpairing rebuilds the row, so find it by what it IS, not by identity.
    const at = next.indexOf(moved);
    newIndex = at >= 0 ? at : Math.max(0, next.findIndex((e) => e.exerciseId === moved.exerciseId && !e.supersetGroup));
    left = r.left;
  }
  if (next.every((e, i) => e === rows[i])) return same;
  return { rows: next, newIndex, changed: true, ...(left ? { left } : {}) };
}

/**
 * Undo a move WITHOUT undoing anything logged since: the CURRENT rows, put
 * back in `before`'s order (matched by exercise and occurrence), with
 * `before`'s superset fields. Sets logged between the move and the Undo tap
 * stay logged — restoring the whole old copy used to erase them. Returns
 * `now` unchanged when the lifts differ ({@link canUndoMove}).
 */
export function undoMoveRows<T extends SupersetFields & { exerciseId: string }>(
  before: readonly T[],
  now: readonly T[],
): T[] {
  if (!canUndoMove(before, now)) return [...now];
  // Each row is found by its own sets array first (Undo keeps it when nothing
  // was logged), so two copies of one lift never swap; then by occurrence.
  const left = [...now];
  const take = (b: T): T => {
    const bySets = 'sets' in b ? left.findIndex((r) => 'sets' in r && (r as { sets: unknown }).sets === (b as { sets: unknown }).sets) : -1;
    const at = bySets >= 0 ? bySets : left.findIndex((r) => r.exerciseId === b.exerciseId);
    return left.splice(at, 1)[0];
  };
  return before.map((b) => {
    const cur = take(b);
    // Every superset field comes back from `before` — the hand-kept list
    // here missed `roundAlign` (architecture review 2026-12-14).
    return { ...withoutSuperset(cur), ...supersetOf(b) } as T;
  });
}

/**
 * Whether an Undo of a move can still apply: the session holds exactly the
 * same exercises as before it (only their order differs). A lift added or
 * removed since makes the old order wrong, so the Undo does nothing.
 */
export function canUndoMove(before: readonly { exerciseId: string }[], now: readonly { exerciseId: string }[]): boolean {
  const key = (xs: readonly { exerciseId: string }[]) => xs.map((e) => e.exerciseId).sort().join('|');
  return key(before) === key(now);
}

/** The partner cluster's length when it was not timed (Program v2's
 *  estimate, seconds). */
export const CLUSTER_ESTIMATE_SEC = 70;

/**
 * The round rest into a member with a minimum rest between its OWN clusters
 * (`minClusterRestSec`, Program v2: 90 s on A1/B1). The member's last cluster
 * ended `sinceOwnClusterSec` ago (measured, or estimated as the transition
 * plus one partner cluster); if that plus the round rest falls short of the
 * minimum, the rest grows by the difference. Never shorter than the round rest.
 */
export function roundRestWithFloor(roundSec: number, minSec: number | undefined, sinceOwnClusterSec: number): number {
  if (minSec == null) return roundSec;
  return Math.max(roundSec, Math.ceil(minSec - sinceOwnClusterSec));
}
