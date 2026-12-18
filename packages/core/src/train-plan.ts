/**
 * What to train next, what you did last time, and what a declared structure
 * scaffolds — the three questions the Train UI asks that had no answer in
 * core, so each frontend was about to answer them in a renderer.
 *
 * A SIBLING of `./train-view`, not an edit to it. `train-view` derives numbers
 * from history the screen already shows (hero, sparkline, summary counts).
 * This module decides *what the screen should offer* — which template comes
 * up, which previous set a row compares itself to, which set list a structure
 * implies. Same rule as everywhere else here: no `TFn`, no formatting that
 * needs a locale, nothing that must know what a chip looks like.
 *
 * ## Why "next up" is least-recently-performed and not an order field
 *
 * An A/B/C split is a rotation, and a rotation needs a starting point. Three
 * shapes were considered:
 *
 * - **An explicit `order` on the template.** Correct, and it makes the user
 *   maintain a number they never think about. It also cannot answer the
 *   question for someone who trains two of their four templates.
 * - **Next after the last one performed, cyclically.** Reads well until the
 *   list reorders — `subscribeTemplates` returns most-recently-updated first,
 *   so editing a template silently changes what comes next.
 * - **Least recently performed.** What this module does. It needs no stored
 *   order, it is stable under any list ordering, a never-performed template
 *   sorts first (which is what you want the day after you write one), and for
 *   a plain A/B/C rotation it produces exactly the rotation.
 *
 * Ties break on the template list's own order, so the result is deterministic
 * for a brand-new account where nothing has been performed at all.
 */
import type {
  LogStyle,
  SessionExercise,
  SetKind,
  SetStructure,
  WorkoutSession,
  WorkoutSet,
  WorkoutTemplate,
} from './workout';
import { isLoggedSet } from './workout';
import { sideOf } from './side-tracks';
import { isWorkingSet } from './workout-progression';
import { toDisplayLoad } from './load-units';
import { MIDNIGHT, dayKeyAt, type DayBoundary } from './day-boundary';
import { parseYmd } from './date';
import { isTravelTemplate } from './reentry';
import { activeTravel, type TravelPeriod } from './travel';
import { travelWeek } from './travel-plan';
import { isArchivedTemplate, isOneOffTemplate } from './rotation-templates';
import type { UnitSystem } from './unit-system';

/**
 * Whole days between `at` and `now`, counted in the user's days (S25 Train-3).
 *
 * `floor(elapsed / 24h)` called a session at 23:00 "today" at 08:00 the next
 * morning — nine hours is zero 24-hour blocks. The card says "today",
 * "yesterday", "last Tuesday", which are calendar words, so this counts the
 * day keys the two instants fall on under the user's day boundary. Rounded
 * because a DST day is 23 or 25 hours between two local midnights.
 */
export function daysAgoIn(at: Date, now: number, boundary: DayBoundary = MIDNIGHT): number {
  const from = parseYmd(dayKeyAt(at, boundary)).getTime();
  const to = parseYmd(dayKeyAt(new Date(now), boundary)).getTime();
  return Math.max(0, Math.round((to - from) / 86_400_000));
}

// ─── What did I last do, and when ───────────────────────────────

/**
 * Most recent completed date per `templateId`.
 *
 * Only `completed` sessions count: an abandoned or in-progress session is not
 * evidence that the day was trained, and counting it would push a template to
 * the back of the rotation for a workout that never happened.
 */
export function templateLastPerformed(
  sessions: readonly WorkoutSession[],
): Record<string, Date> {
  const out: Record<string, Date> = {};
  for (const s of sessions) {
    if (s.status !== 'completed' || !s.templateId) continue;
    const seen = out[s.templateId];
    if (!seen || s.date.getTime() > seen.getTime()) out[s.templateId] = s.date;
  }
  return out;
}

export interface NextUp {
  template: WorkoutTemplate;
  /** When it was last completed, or `null` if never. */
  lastPerformed: Date | null;
  /** Whole days since `lastPerformed`, or `null` if never performed. */
  daysAgo: number | null;
}

/**
 * The template to offer as "next up": the one gone longest without being
 * performed, never-performed first.
 *
 * `now` is passed rather than read for the same reason `trainHeroStats` takes
 * it — a screen that already knows the render time must not disagree with
 * itself mid-frame, and the day arithmetic has to be testable.
 *
 * Returns `null` when there are no templates, which is the cold-start case the
 * caller renders as "create one" rather than as an empty card.
 *
 * An archived template (`archivedAt`, 2026-10-24) is never "next up" — not on
 * the card, not from Siri's "start my next workout". With every template
 * archived this is `null`, the same as having none.
 *
 * `trip` (travel mode): inside a trip with a plan the next planned session is
 * next up, and outside one the travel templates are not — "never performed
 * wins" would otherwise offer a hotel-room workout at home.
 */
export function nextTemplateUp(
  all: readonly WorkoutTemplate[],
  sessions: readonly WorkoutSession[],
  now: number,
  trip?: { today: string; periods: readonly TravelPeriod[]; boundary: DayBoundary },
): NextUp | null {
  const active = trip ? activeTravel(trip.today, trip.periods) : null;
  const unarchived = all.filter((tp) => !isArchivedTemplate(tp));
  const home = unarchived.filter((tp) => !isTravelTemplate(tp));
  const templates = trip && !active && home.length > 0 ? home : unarchived;
  if (templates.length === 0) return null;
  const last = templateLastPerformed(sessions);
  if (trip && active?.plan) {
    const planned = travelWeek(active.plan, trip.today, sessions, trip.boundary).next;
    const template = templates.find((tp) => tp.id != null && tp.id === planned?.templateId);
    if (template) {
      const at = template.id ? last[template.id] ?? null : null;
      return { template, lastPerformed: at, daysAgo: at ? daysAgoIn(at, now, trip?.boundary) : null };
    }
  }
  let best: NextUp | null = null;
  // A one-off is next up only when a trip plan names it (above): "never
  // performed wins" would otherwise offer it every day until it is archived.
  for (const template of templates.filter((tp) => !isOneOffTemplate(tp))) {
    const at = template.id ? last[template.id] ?? null : null;
    const candidate: NextUp = {
      template,
      lastPerformed: at,
      daysAgo: at ? daysAgoIn(at, now, trip?.boundary) : null,
    };
    if (!best) {
      best = candidate;
      continue;
    }
    // Never-performed wins outright; otherwise the older date wins. A tie
    // keeps the incumbent, so the template list's own order breaks it.
    if (best.lastPerformed == null) continue;
    if (candidate.lastPerformed == null) {
      best = candidate;
      continue;
    }
    if (candidate.lastPerformed.getTime() < best.lastPerformed.getTime()) best = candidate;
  }
  return best;
}

// ─── The PREVIOUS column ────────────────────────────────────────

/** How many of a template's recent sessions its length is read from. */
export const RECENT_DURATION_SESSIONS = 3;

/**
 * How long a template has been TAKING, in whole minutes (S25 r5 TR-11): the
 * median `durationMin` of its last {@link RECENT_DURATION_SESSIONS} completed
 * sessions, or `null` when none recorded one.
 *
 * The card said "≈ 18 min" (the set-and-rest estimate) for an Upper A the
 * lifter's last session ran 59 minutes: the model counts sets and rests, not
 * the walk to the rack or the chat between them. What they actually took is
 * the better number once there is one. A median, so one session cut short
 * (or left running) does not move it. A partial session (closed early) is
 * not a sample of the whole template.
 *
 * Nor is one that FINISHED with most of the template undone (UX r4
 * ignia-r-template-card-U-OTHER-1): two 1-set, 5-minute sessions of a 9-set
 * Upper A outvoted its one full 59-minute run and the card said "usually
 * 5 min". With `plannedSets` (the template's working sets) a session counts
 * only when it logged more than half of them — the same logged-vs-planned
 * working-set count Finish calls a lift "partial" by. None counts → `null`.
 */
export function recentTemplateMinutes(
  templateId: string,
  sessions: readonly Pick<WorkoutSession, 'templateId' | 'status' | 'durationMin' | 'date' | 'partial' | 'exercises'>[],
  plannedSets?: number,
): number | null {
  const mostDone = (s: Pick<WorkoutSession, 'exercises'>): boolean => {
    if (plannedSets == null || plannedSets <= 0) return true;
    let logged = 0;
    for (const ex of s.exercises ?? []) {
      for (const set of ex.sets) if (isWorkingSet(set) && isLoggedSet(set, ex.logStyle)) logged++;
    }
    return logged * 2 > plannedSets;
  };
  const samples = sessions
    .filter((s) => s.templateId === templateId && s.status === 'completed' && !s.partial
      && typeof s.durationMin === 'number' && s.durationMin > 0 && mostDone(s))
    .sort((a, b) => b.date.getTime() - a.date.getTime())
    .slice(0, RECENT_DURATION_SESSIONS)
    .map((s) => s.durationMin as number)
    .sort((a, b) => a - b);
  if (samples.length === 0) return null;
  const mid = Math.floor(samples.length / 2);
  return Math.round(samples.length % 2 ? samples[mid] : (samples[mid - 1] + samples[mid]) / 2);
}

/**
 * The sets this exercise was last logged with.
 *
 * `history` is what `exerciseHistory` returns — newest first, because
 * `recentSessions` is. The first entry that actually has sets is the answer;
 * an exercise that was opened and abandoned with nothing in it is not a
 * previous performance, and skipping it is the difference between "compare
 * yourself to last Tuesday" and "compare yourself to a blank row".
 */
export function previousSets(
  history: readonly { sets: readonly WorkoutSet[] }[],
): readonly WorkoutSet[] {
  for (const ex of history) {
    if (ex.sets.some((s) => s.reps != null || s.durationSec != null)) return ex.sets;
  }
  return [];
}

/**
 * Last time's row at this position, if a tick may ACCEPT its numbers into
 * `current` — i.e. it was the same kind of set. `undefined` otherwise.
 *
 * The PREVIOUS cell stays positional (row 1 shows row 1, ADR-0041); what a
 * tick or a placeholder offers must not. Last session's warm-up at row 1
 * pre-filled 105 lb into a working / activation row 1, which then read as
 * "load changed between clusters" at Finish (Train UX v2 QA item 10). A
 * row with no match falls back to the prescription (the target reps) or to
 * nothing, which is what a row with no history already does.
 */
export function previousToAccept(
  previous: WorkoutSet | undefined,
  current: Pick<WorkoutSet, 'kind'>,
): WorkoutSet | undefined {
  if (!previous) return undefined;
  return (previous.kind ?? 'working') === (current.kind ?? 'working') ? previous : undefined;
}

/**
 * The count a row offers as its placeholder and a tick accepts: the set's own
 * prescription, else last time's same-kind row (`previousToAccept`), else —
 * on a working set only — the exercise-level target (the progression rule's
 * `targetReps`, "Target reps 8" in Lift settings). `undefined` when there is
 * nothing to offer, which the row reads as "ask".
 *
 * The last step is what `previousToAccept` left out: a working row 1 whose
 * PREVIOUS was a warm-up offered 0 while rows 2 and 3 offered 8, on a lift
 * whose target is 8 (v3 QA). A warm-up, activation, mini or drop row does not
 * borrow it — that number describes a working set.
 *
 * @param previous last time's row, ALREADY filtered by `previousToAccept`
 */
export function countToAccept(
  set: Pick<WorkoutSet, 'kind' | 'targetReps' | 'targetDurationSec'>,
  previous: Pick<WorkoutSet, 'reps' | 'durationSec'> | undefined,
  style: LogStyle,
  exerciseTargetReps: number | undefined,
): number | undefined {
  if (style === 'time') return set.targetDurationSec ?? previous?.durationSec;
  const own = set.targetReps ?? previous?.reps;
  if (own != null) return own;
  return (set.kind ?? 'working') === 'working' ? exerciseTargetReps : undefined;
}

/**
 * The reps the call EXPECTS on this row, when the row holds the load the call
 * raised it to — what an empty reps field offers and a tick accepts in place
 * of last time's count (UX round 7, r2-session-P-MOB-A37-1). The card said
 * "17.5 lb, expected about 8 reps" over a field offering the 14 done at 15,
 * and one tap stored 14 at 17.5 as a new best nobody lifted. Last time's
 * reps are last time's LOAD's reps (ADR-0041 §3 repeats a set: both numbers
 * or neither).
 *
 * Only an `add-load` call with an estimate, on a read row (working /
 * activation) with no prescription of its own, at exactly the called load and
 * not the load last time: a lifter who types another weight is back to last
 * time's numbers. An L/R lift reads the row's own side.
 *
 * @param previous last time's row, ALREADY filtered by `previousToAccept`
 */
export function expectedReps(
  ex: Pick<SessionExercise, 'recommendation' | 'sideRecommendations' | 'logStyle'>,
  set: Pick<WorkoutSet, 'kind' | 'weight' | 'plate' | 'targetReps' | 'label'>,
  previous: Pick<WorkoutSet, 'weight'> | undefined,
): number | undefined {
  if ((ex.logStyle ?? 'weight-reps') !== 'weight-reps' || set.targetReps != null || set.plate != null) return undefined;
  const kind = set.kind ?? 'working';
  if (kind !== 'working' && kind !== 'activation') return undefined;
  const side = sideOf(set.label);
  const call = (side ? ex.sideRecommendations?.[side] : undefined) ?? ex.recommendation;
  if (call?.action !== 'add-load' || call.load == null || call.predictedReps == null || call.predictedReps < 1) return undefined;
  const near = (a: number | undefined, b: number) => a != null && Math.abs(a - b) < 0.01;
  if (!near(set.weight, call.load) || previous?.weight == null || near(previous.weight, call.load)) return undefined;
  return call.predictedReps;
}

/**
 * One PREVIOUS cell — "135 × 8", "8", "45s" — or `null` when that row has no
 * comparable record.
 *
 * Deliberately positional: row 3 compares against row 3. The alternative
 * (compare against the nth *working* set) drifts the moment a warm-up is added
 * or dropped, and a comparison that silently re-points at a different set is
 * worse than no comparison. A row past the end of last session's list gets
 * `null`, which renders as the em dash the header column already implies.
 */
export function previousCell(
  set: WorkoutSet | undefined,
  style: LogStyle,
  unitSystem?: UnitSystem,
): string | null {
  if (!set) return null;
  if (style === 'time') return set.durationSec != null ? `${set.durationSec}s` : null;
  if (style === 'bodyweight') return set.reps != null ? `${set.reps}` : null;
  if (set.weight != null && set.reps != null) {
    return `${toDisplayLoad(set.weight, unitSystem)}×${set.reps}`;
  }
  if (set.plate != null && set.reps != null) return `#${set.plate}×${set.reps}`;
  // A rep count with no load is still a real comparison — a machine logged
  // without its weight, or a set typed reps-first. Saying "8" beats saying
  // nothing, and it can never be mistaken for a load.
  return set.reps != null ? `${set.reps}` : null;
}

// ─── What a declared structure scaffolds (ADR-0040) ─────────────

/**
 * The set list a structure implies, as kinds.
 *
 * This is the same scaffolding the template editor's three add-buttons did by
 * hand — `addSet` appends `working`, `addCluster` appends
 * `activation, mini, mini`, `addBlock` appends `activation, continuation`.
 * Naming it here is what lets the editor ask for the structure FIRST and
 * derive the rows, instead of asking the user to build rows that imply a
 * structure and then declare it underneath them.
 *
 * `undefined` (the "Auto" choice) has no scaffold on purpose: it means the
 * template states nothing, so there is nothing for it to state in sets either.
 * `drop` and `superset` are declared-but-unread (ADR-0040) and scaffold plain
 * working sets — the app must not pretend to express a structure its engine
 * refuses to read.
 */
export function scaffoldKindsFor(structure: SetStructure | undefined): SetKind[] {
  switch (structure) {
    case 'straight':
      return ['working', 'working', 'working'];
    case 'myoreps':
      return ['activation', 'mini', 'mini'];
    case 'rest-pause':
      return ['activation', 'continuation'];
    case 'cluster':
      return ['activation', 'continuation', 'continuation'];
    case 'hit':
      return ['working'];
    case 'drop':
      return ['working', 'drop'];
    case 'superset':
      return ['working', 'working', 'working'];
    default:
      return [];
  }
}

/** Which add-buttons a structure's card should offer. A myo-reps lift has no
 *  use for "add block" and a straight-set lift has no use for either — the
 *  three-button row every card carried was the union of every structure's
 *  needs, shown to everyone. */
export function addActionsFor(
  structure: SetStructure | undefined,
): { set: boolean; cluster: boolean; block: boolean } {
  switch (structure) {
    case 'straight':
    case 'hit':
    case 'drop':
    case 'superset':
      return { set: true, cluster: false, block: false };
    case 'myoreps':
      return { set: true, cluster: true, block: false };
    case 'rest-pause':
    case 'cluster':
      return { set: true, cluster: false, block: true };
    default:
      // Undeclared: offer everything, exactly as the editor did before
      // ADR-0040 had a field to read. Legacy templates keep every affordance
      // they were written with.
      return { set: true, cluster: true, block: true };
  }
}

/**
 * True when a set list is still an untouched scaffold — no prescribed reps,
 * load or duration anywhere in it.
 *
 * The gate on re-scaffolding. Changing the declared structure of an exercise
 * whose numbers are blank should rewrite its rows, because those rows are
 * placeholders the previous choice put there. Changing it on an exercise the
 * user has typed into must NOT: this repo does not silently overrule a person
 * who typed a number, and a template is the one artifact whose numbers took
 * real effort to enter.
 */
export function isPristineScaffold(
  sets: readonly { reps?: number; weight?: number; durationSec?: number }[],
): boolean {
  return sets.every(
    (s) => s.reps == null && s.weight == null && s.durationSec == null,
  );
}
