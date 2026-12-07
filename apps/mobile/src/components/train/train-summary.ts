import type {
  ActivationIssue,
  CalibrationRaise,
  Equipment,
  Recommendation,
  ProgressionSuggestion,
  StallContext,
  UnitSystem,
} from '@macrolog/core';
import {
  dualLoadText,
  calibrationRaise,
  engineHistory,
  engineSessions,
  readableRow,
  formatLoad,
  toDisplayLoad,
  loadUnit,
  rowUnitSystem,
  honourLifterLoad,
  isWorkingSet,
  lastPerformed,
  inferEquipment,
  muscleSignals,
  previousHistory,
  previousSets,
  recommend,
  recommendOptionsFor,
  sideRecKey,
  sidesOf,
  zone2Check,
  isLoggedCardioBlock,
  readableHistory,
  sessionCardioSec,
  sessionCounts,
  sessionStartLoad,
  templateCounts,
  topWorkingLoad,
  volumeCalls,
  weeklyClusterAudit,
  workingSetCells,
} from '@macrolog/core';
import type { CardioModality } from '@macrolog/core/cardio';
import type { Side } from '@macrolog/core/workout';
import type { I18nKey, Locale, TFn } from '@/i18n';
import { plural } from '@/i18n/grammar';
import { LOCALE_DEFS } from '@/i18n/registry';
import type {
  Exercise,
  LogStyle,
  MuscleGroup,
  SessionExercise,
  SetStructure,
  TrainingPhase,
  WorkoutSession,
  WorkoutSet,
  WorkoutTemplate,
} from '@/lib/workout';
import { DEFAULT_LOG_STYLE, isLoggedSet } from '@/lib/workout';

/**
 * The Train tab's plain functions — wording and lookups the split components
 * share. They lived as file-scope helpers in `app/(app)/train.tsx`, and moved
 * here when that route was split (Train review item 32) so the screen, the
 * live session and the sheets read one copy.
 *
 * Nothing here holds state or renders. Anything that is a number about
 * training belongs in `@macrolog/core`; this is where it gets words.
 */

/**
 * Rest between sets when a session has no template to ask (an empty workout,
 * a run). The template's own `restMiniSec` / `restClusterSec` win whenever
 * there is one. A setting would be the better home for these, and Train has
 * no settings surface of its own yet (Train review item 7) — so they are
 * named constants rather than literals inside the rest logic, which is where
 * a setting would plug in.
 */
export const DEFAULT_REST_MINI_SEC = 60;
export const DEFAULT_REST_CLUSTER_SEC = 120;

/** The per-exercise rest choices the live ⋯ menu offers, seconds. */
export const REST_CHOICES_SEC = [30, 60, 90, 120, 180, 240] as const;

/** One i18n key per reason a progression read was rejected. A `Record` rather
 *  than a switch so adding an `ActivationIssue` without a string is a compile
 *  error — the union is small and its members are user-facing. */
const ACTIVATION_ISSUE_KEYS: Record<ActivationIssue, I18nKey> = {
  'rir-too-easy': 'train.invalidRirEasy',
  'rir-missing': 'train.invalidRirMissing',
  'not-clustered': 'train.invalidNotClustered',
};
export const activationIssueKey = (issue: ActivationIssue): I18nKey => ACTIVATION_ISSUE_KEYS[issue];

/** Modality → i18n key. The picker and the card keep their own copies for
 *  the reason the set-kind labels are duplicated between screen and sheet. */
export const CARDIO_MODALITY_KEY: Record<CardioModality, I18nKey> = {
  run: 'cardio.modality.run',
  walk: 'cardio.modality.walk',
  ride: 'cardio.modality.ride',
  swim: 'cardio.modality.swim',
  row: 'cardio.modality.row',
  elliptical: 'cardio.modality.elliptical',
  stair: 'cardio.modality.stair',
  hike: 'cardio.modality.hike',
  sport: 'cardio.modality.sport',
  other: 'cardio.modality.other',
};

/** The set kinds of a myo-rep / rest-pause / cluster lift — where the engine
 *  reads RIR (the activation's effort gate, ADR-0039/0040). */
const CLUSTER_KINDS: ReadonlySet<WorkoutSet['kind']> = new Set(['activation', 'mini', 'continuation']);
const CLUSTER_STRUCTURES: ReadonlySet<SetStructure> = new Set(['myoreps', 'rest-pause', 'cluster']);

/**
 * Whether a live lift shows the RIR column (S23-5 / F8). A straight-set lift
 * with no RIR anywhere carried an empty "RIR" column on every card — engine
 * vocabulary on the default path for a number nothing reads there. Shown when:
 * - any set of the lift already HOLDS an RIR — a logged value is never hidden;
 * - the lift is clustered (its sets, or its declared structure): the
 *   activation's RIR is what the progression engine gates on;
 * - last session logged an RIR on it — this lifter tracks it here.
 * Otherwise hidden. The set sheet (tap the set number) still offers the RIR
 * scale on every effort row, and logging one there brings the column back.
 */
export function liftUsesRir(
  sets: readonly WorkoutSet[],
  previous: readonly (WorkoutSet | undefined)[],
  structure: SetStructure | undefined,
): boolean {
  if (sets.some((s) => s.rir != null || CLUSTER_KINDS.has(s.kind))) return true;
  if (structure != null && CLUSTER_STRUCTURES.has(structure)) return true;
  return previous.some((s) => s?.rir != null);
}

const EQUIPMENT_KEY: Partial<Record<Equipment, I18nKey>> = {
  barbell: 'train.equip.barbell',
  dumbbell: 'train.equip.dumbbell',
  smith: 'train.equip.smith',
  stack: 'train.equip.stack',
  plate: 'train.equip.plate',
};

/**
 * What a starter template needs, from its lifts' names (core
 * `inferEquipment`), in a fixed order: "barbell, dumbbells, cable or
 * machine". Bodyweight and unknown kit are not listed. Empty when nothing is
 * known. The starter preview said nothing of it and stood half empty (S25 r6
 * TR-10).
 */
export function equipmentNeeded(names: readonly string[], t: TFn): string {
  const have = new Set(names.map((n) => inferEquipment(n)));
  const order: Equipment[] = ['barbell', 'dumbbell', 'smith', 'stack', 'plate'];
  const words = order.filter((e) => have.has(e)).map((e) => t(EQUIPMENT_KEY[e]!));
  return words.join(', ');
}

/**
 * Whether the lift's LAST session logged an RIR — the "last time" half of
 * {@link liftUsesRir}, read from the same row the card's LAST column shows
 * (`previousHistory` → `previousSets`: this gym's comparable row with numbers
 * in it). Finish asks about blank RIRs only where the card draws the RIR
 * column; it read "the newest session with the lift" instead, so a row from
 * another gym or a not-comparable day put "RIR missing" on a lift whose card
 * showed no RIR anywhere (S25 r6 TR-1).
 */
export function rirLoggedLastTime(
  recentSessions: readonly WorkoutSession[],
  ex: Pick<SessionExercise, 'exerciseId' | 'awayGym' | 'linkedHome'>,
): boolean {
  return previousSets(previousHistory(recentSessions as WorkoutSession[], ex)).some((s) => s.rir != null);
}

/**
 * The planned cardio blocks of a workout that hold nothing logged, by name —
 * the label the plan gave them, else the modality ("Run"). Complete drops
 * them (`ledger-ops` → `dropEmptyCardio`, the same `isLoggedCardioBlock`), so
 * the Finish sheet says so beside "not started" lifts instead of letting a
 * planned run vanish silently (L-N12, R44).
 */
export function unloggedCardioNames(session: Pick<WorkoutSession, 'cardio'>, t: TFn): string[] {
  return (session.cardio ?? [])
    .filter((b) => !isLoggedCardioBlock(b))
    .map((b) => b.label?.trim() || t(CARDIO_MODALITY_KEY[b.modality]));
}

/** `m:ss`, for the session clock and the rest picker. Hours roll into the
 *  minutes on purpose — "74:10" reads as a long session, "1:14:10" as a time
 *  of day. */
export function clock(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * How long a workout has run, as a label that cannot be read as a time of
 * day — "55 s", "12 min", "1 h 5 min" (S25 r4 TR-14). The pill's "0:55"
 * beside a workout's name read as a clock. Whole minutes past the first: the
 * pill is a glance, not a stopwatch (the session header keeps `clock`).
 */
export function elapsedText(totalSec: number, t: TFn): string {
  const s = Math.max(0, Math.floor(totalSec));
  if (s < 60) return t('train.elapsedSeconds', { n: s });
  const min = Math.floor(s / 60);
  return min >= 60
    ? t('train.summaryHoursMinutes', { h: Math.floor(min / 60), m: min % 60 })
    : t('train.summaryMinutes', { n: min });
}

/**
 * A planned or usual length in whole minutes, in the one format every Train
 * duration uses (S25 r20 TRN-33): "45 min", "1 h 1 min". "usually 61 min"
 * sat beside "1 h 1 min" for the same workout.
 */
export function durationMinutes(min: number, t: TFn): string {
  const m = Math.max(0, Math.round(min));
  return m >= 60
    ? t('train.summaryHoursMinutes', { h: Math.floor(m / 60), m: m % 60 })
    : t('train.summaryMinutes', { n: m });
}

/**
 * A duration as a screen reader should say it: "12 minutes 34 seconds", not
 * the "12:34" {@link clock} draws, which VoiceOver reads as a time of day
 * (Train re-score 3). Past an hour the seconds are dropped — nobody needs
 * them read out on a 70-minute session.
 */
export function spokenDuration(totalSec: number, t: TFn, locale: Locale): string {
  const s = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const parts: string[] = [];
  if (h > 0) parts.push(plural(t, locale, 'train.durHours', h));
  if (m > 0) parts.push(plural(t, locale, 'train.durMinutes', m));
  if (h === 0 && (sec > 0 || m === 0)) parts.push(plural(t, locale, 'train.durSeconds', sec));
  return parts.join(' ');
}

/**
 * The sets a load chosen for the whole lift lands on — an accepted
 * recommendation, the card's "Template: X" line and the "↑ Try X" bump chip
 * alike: every working set that has not been ticked and still holds what the
 * session was SEEDED with — no weight, or one of `seededLoads` (the template's
 * `targetLoad`, the engine's call frozen at start). One rule for all three;
 * the bump used to fill only the FIRST working set, so the rest were ticked at
 * last week's load without anyone noticing (Train re-score 3, bug 4).
 *
 * A seeded load counts as untouched because a template start pre-fills every
 * set with it: checking for an EMPTY weight only made Accept a silent no-op on
 * every templated lift (10/6: "Repeat 25" over sets seeded at 30, typed by
 * hand). Both seeds count so the lifter can move between the card's load and
 * the template's and back. A ticked set is a record of what was lifted, and a
 * typed weight other than a seed is the lifter's own call — neither moves.
 */
export function loadTargetIndices(
  sets: readonly WorkoutSet[],
  seededLoads: readonly (number | undefined)[] = [],
): number[] {
  const out: number[] = [];
  const seeded = (w: number) => seededLoads.some((l) => l != null && Math.abs(w - l) < 0.01);
  sets.forEach((s, i) => {
    const w = s.weight ?? 0;
    if (isWorkingSet(s) && !s.done && (w === 0 || seeded(w))) out.push(i);
  });
  return out;
}

/**
 * The load the lift's untouched sets hold right now (0 when they are empty),
 * or `undefined` when every working set is ticked or typed over — nothing a
 * tap could still move. The card offers a load only when it differs from this.
 */
export function untouchedLoad(
  sets: readonly WorkoutSet[],
  seededLoads: readonly (number | undefined)[] = [],
): number | undefined {
  const first = loadTargetIndices(sets, seededLoads)[0];
  return first == null ? undefined : (sets[first].weight ?? 0);
}

/** Working-set summary line for one logged exercise, by logStyle. The cells
 *  come from core; the separator is this app's spacing. */
export function setLine(
  ex: SessionExercise,
  style: LogStyle,
  unitSystem: UnitSystem,
  /** `keyed`: a {@link setsKeyText} line above the rows names the account's
   *  unit (S25 r7 TRN-9), so a row in that unit drops its trailing "lb" —
   *  it hung alone after every row. A row in another unit keeps its own. */
  opts: { keyed?: boolean } = {},
): string {
  // A row trained in its own unit (a kg gym, `loadUnit`) reads in THAT unit —
  // "12×8", not the pound value "26.5×8" (owner, 2026-11-04). The account's
  // unit follows as a secondary label on the heaviest load: "kg · 12 kg = 26 lb".
  // Since 2026-11-05 a SET says which unit it was typed in (`WorkoutSet.unit`):
  // the line reads in the unit the heaviest set was typed in, and that set is
  // restated in both units — "12 kg (26.5 lb)".
  const topSet = ex.sets.reduce<WorkoutSet | null>((m, x) => ((x.weight ?? 0) > (m?.weight ?? 0) ? x : m), null);
  const typed = topSet?.unit ?? ex.loadUnit;
  const rowUnits = rowUnitSystem(typed, unitSystem) ?? unitSystem;
  // A logged RIR reads back after its set, "170×8 @2" (S25 r6 TR-4).
  const line = workingSetCells(ex, style, rowUnits, { rir: true }).join('   ');
  if (!line || style !== 'weight-reps' || !topSet?.weight) return line;
  if (opts.keyed && rowUnits === unitSystem) return line;
  // The unit, once, after the loads (S25 round 2, Train-9): "170×8" alone
  // did not say lb or kg.
  if (!typed) return `${line}   ${loadUnit(rowUnits)}`;
  return `${line}   ${loadUnit(rowUnits)} · ${dualLoadText(topSet.weight, typed)}`;
}

/**
 * The one key line over a list of {@link setLine} rows (S25 r7 TRN-9): "lb ×
 * reps @RIR" — what "170×8 @2" means, said where it appears, with the unit
 * the rows no longer repeat. "@RIR" only when a row carries one; null when no
 * row is a weighted weight-reps line.
 */
export function setsKeyText(
  exercises: readonly SessionExercise[],
  unitSystem: UnitSystem,
  t: TFn,
): string | null {
  const weighted = exercises.filter(
    (e) => (e.logStyle ?? DEFAULT_LOG_STYLE) === 'weight-reps' && e.sets.some((s) => isWorkingSet(s) && (s.weight ?? 0) > 0 && s.reps != null),
  );
  if (weighted.length === 0) return null;
  const rir = weighted.some((e) => e.sets.some((s) => isWorkingSet(s) && s.rir != null));
  return t(rir ? 'train.setsKeyRir' : 'train.setsKey', { unit: loadUnit(unitSystem) });
}

/**
 * How many rows of a scrolled list end below what is in sight (S25 r27
 * TRN-53): the starter preview showed 4 of Push Day's 6 lifts with only a
 * hairline hinting at more. `bottoms` are each row's bottom edge in content
 * coordinates (unmeasured rows are skipped); a row cut by at most `slack`
 * points counts as shown.
 */
export function rowsBelow(bottoms: readonly (number | undefined)[], offset: number, viewport: number, slack = 1): number {
  if (viewport <= 0) return 0;
  const edge = offset + viewport + slack;
  return bottoms.reduce<number>((n, b) => (b != null && b > edge ? n + 1 : n), 0);
}

/** "3 exercises · 12 sets" from the counts core derived. Pluralization is
 *  per-locale, which is why the counting and the wording are separate. */
export function countsLine({ exercises, sets }: { exercises: number; sets: number }, t: TFn): string {
  const ex = `${exercises} ${exercises === 1 ? t('train.exerciseOne') : t('train.exerciseMany')}`;
  const st = `${sets} ${sets === 1 ? t('train.setOne') : t('train.setMany')}`;
  return `${ex} · ${st}`;
}

/**
 * "3 exercises · 12 sets · 32 min cardio".
 *
 * The cardio clause is APPENDED rather than folded into the counts, which is
 * the summary-line form of ADR-0025's rule: `sessionCounts` walks
 * `exercises[]` and must keep walking only that, so a session with cardio must
 * not report more sets than it has.
 *
 * A cardio-only session drops the "0 exercises · 0 sets" prefix entirely —
 * a run is not a lifting day with nothing in it.
 */
export function sessionSummary(s: WorkoutSession, t: TFn): string {
  const minutes = Math.round(sessionCardioSec(s) / 60);
  const cardio = minutes > 0
    ? `${minutes} ${t('cardio.durationUnit')} ${t('cardio.title').toLowerCase()}`
    : '';
  // Program v2: a logged Zone 2 block whose average HR left its band, and one
  // logged too hard for Zone 2, are said in the summary as well as on the block.
  const logged = (s.cardio ?? []).filter((b) => isLoggedCardioBlock(b));
  const flags = [
    ...(logged.some((b) => zone2Check(b).inBand === false) ? [t('cardio.outsideZone2Short')] : []),
    ...(logged.some((b) => zone2Check(b).rpeTooHigh) ? [t('cardio.rpeTooHighZone2')] : []),
  ];
  const withCardio = cardio && flags.length ? `${cardio} · ${flags.join(' · ')}` : cardio;
  const counts = sessionCounts(s);
  if (counts.exercises === 0 && withCardio) return withCardio;
  const line = countsLine(counts, t);
  return withCardio ? `${line} · ${withCardio}` : line;
}

export function templateSummary(tpl: WorkoutTemplate, t: TFn): string {
  return countsLine(templateCounts(tpl), t);
}

/** "Bench Press · Row · Squat +2" — the first three exercise names, so a
 *  template row says what is IN it (Train review item 10). */
export function templateExerciseNames(tpl: WorkoutTemplate, t: TFn, shown = 3): string {
  const names = tpl.exercises.slice(0, shown).map((e) => e.name);
  const rest = tpl.exercises.length - names.length;
  return rest > 0 ? `${names.join(' · ')} ${t('train.tplMore', { n: rest })}` : names.join(' · ');
}

/**
 * "Last: 135 lb × 8" — the ghost hint, shown on a COLLAPSED card only.
 *
 * It used to be the exercise's whole memory: one aggregate line at the card
 * head, where Hevy, Strong and Boostcamp all put last session's numbers on
 * EVERY set row. The per-row answer is the PREVIOUS column (`previousCell`);
 * this survives as the one-line summary a collapsed row can fit.
 *
 * In the TRAINING unit. It printed the stored pounds raw — "Last: 220 × 5"
 * on a kg account, beside a column headed KG (Train review bug 5).
 */
export function lastHint(sug: ProgressionSuggestion, style: LogStyle, t: TFn, unitSystem: UnitSystem): string | null {
  const last = lastPerformed(sug, style);
  if (!last) return null;
  const prefix = `${t('train.last')}: `;
  if (last.style === 'time') return `${prefix}${last.durationSec}s`;
  if (last.style === 'bodyweight') return `${prefix}${last.reps} ${t('train.reps')}`;
  return `${prefix}${formatLoad(last.weight, unitSystem)} × ${last.reps}`;
}

/**
 * {@link lastHint} for a screen reader: "last time 165 pounds for 8 reps".
 * The visible "Last: 165 lb × 8" was read with its "×" and the unit as
 * letters (S25 r10); this one names the unit and the reps in words.
 */
export function lastHintA11y(sug: ProgressionSuggestion, style: LogStyle, t: TFn, unitSystem: UnitSystem, locale: Locale): string | null {
  const last = lastPerformed(sug, style);
  if (!last) return null;
  const what =
    last.style === 'time'
      ? spokenDuration(last.durationSec, t, locale)
      : last.style === 'bodyweight'
        ? plural(t, locale, 'train.repsCount', last.reps)
        : t('train.loadForRepsA11y', {
            load: toDisplayLoad(last.weight, unitSystem).toLocaleString(LOCALE_DEFS[locale].intlTag),
            unit: t(loadUnit(unitSystem) === 'kg' ? 'body.unitKgLong' : 'body.unitLbLong'),
            reps: plural(t, locale, 'train.repsCount', last.reps),
          });
  return t('train.lastTimeA11y', { what });
}

/**
 * What the engine needs beyond the log for one lift: whether the weekly
 * volume rules allow one more cluster for its muscle (offered at the rep cap
 * only), and the facts the stall checklist reads. Every field is optional —
 * an absent fact is "no data" to the engine, never "fine".
 */
export interface RecommendationExtras {
  volumeAllowsCluster?: boolean;
  stallContext?: StallContext;
}

/** A cache key for {@link RecommendationExtras}: the extras arrive as a fresh
 *  object each render, so the memo compares their VALUES. */
const extrasKey = (x: RecommendationExtras | undefined): string =>
  x
    ? `${x.volumeAllowsCluster ? 1 : 0}|${x.stallContext?.sleepHours ?? ''}|${x.stallContext?.intakeBelowTarget ?? ''}|${x.stallContext?.restMiniSec ?? ''}`
    : '';

/**
 * The engine's call for one exercise, from the completed history the tab
 * already holds. The prescription (cluster or not, rep target, increment)
 * comes from the template row; the equipment (`availableLoads`, `assisted`)
 * and the rep range from the catalog exercise. An ad-hoc session exercise has
 * no template row, so its own sets say whether it is clustered and its
 * snapshotted `progression` supplies the increment.
 *
 * Takes the two data fields rather than the whole hook result, so a memo
 * keyed on them actually hits. `extras` is compared by value for the same
 * reason.
 */
export function recommendationFor(
  data: { recentSessions: readonly WorkoutSession[]; catalog: readonly Exercise[]; engineCatalog?: readonly Exercise[] },
  exerciseId: string,
  templateRow: WorkoutTemplate['exercises'][number] | null | undefined,
  sessionEx?: SessionExercise,
  extras?: RecommendationExtras,
): Recommendation {
  // The live workout asks this twice per exercise per render — the card (for
  // its note) and the session (for whether ⋯ offers "Lift settings") — with
  // the SAME objects, and it walks the whole recent history each time
  // (UX_AUDIT S20). Session state is immutable, so identical inputs are the
  // identical answer: the second caller gets the first one's result. Keyed by
  // the live exercise object, so a keystroke (a new `ex`) misses by
  // construction and an abandoned one is collected with it.
  if (sessionEx) {
    const key = extrasKey(extras);
    const hit = recCache.get(sessionEx);
    if (
      hit &&
      hit.recentSessions === data.recentSessions &&
      hit.catalog === (data.engineCatalog ?? data.catalog) &&
      hit.exerciseId === exerciseId &&
      hit.templateRow === templateRow &&
      hit.extras === key
    ) {
      return hit.rec;
    }
    const rec = computeRecommendation(data, exerciseId, templateRow, sessionEx, extras);
    recCache.set(sessionEx, {
      recentSessions: data.recentSessions, catalog: data.engineCatalog ?? data.catalog, exerciseId, templateRow, extras: key, rec,
    });
    return rec;
  }
  return computeRecommendation(data, exerciseId, templateRow, sessionEx, extras);
}

const recCache = new WeakMap<
  SessionExercise,
  {
    recentSessions: readonly WorkoutSession[];
    catalog: readonly Exercise[];
    exerciseId: string;
    templateRow: WorkoutTemplate['exercises'][number] | null | undefined;
    extras: string;
    rec: Recommendation;
  }
>();

function computeRecommendation(
  data: { recentSessions: readonly WorkoutSession[]; catalog: readonly Exercise[]; engineCatalog?: readonly Exercise[] },
  exerciseId: string,
  templateRow: WorkoutTemplate['exercises'][number] | null | undefined,
  sessionEx?: SessionExercise,
  extras?: RecommendationExtras,
  /** An L/R lift's side — its own track (core `side-tracks.ts`). */
  side?: Side,
): Recommendation {
  const completed = data.recentSessions.filter((s) => s.status === 'completed');
  // Engine history honours the row's baseline marker (and Program v2's read
  // rules: a cluster-count change, one side of an L/R lift); charts keep the
  // full log.
  const history = engineHistory(completed, exerciseId, templateRow, side);
  const catalogEx = (data.engineCatalog ?? data.catalog).find((e) => e.id === exerciseId) ?? null;
  const opts = templateRow
    ? recommendOptionsFor(templateRow, catalogEx)
    : {
        // No template row: this is an ad-hoc exercise, so its own sets are the
        // only statement of intent there is — both for `expectsCluster` and,
        // via the fallback list, for the ADR-0040 structure.
        ...recommendOptionsFor(null, catalogEx, sessionEx?.sets),
        expectsCluster: sessionEx?.sets.some((x) => x.kind === 'activation') ?? false,
        ...(sessionEx?.progression ? { progression: sessionEx.progression } : {}),
      };
  const rec = recommend(history, {
    ...opts,
    ...(extras?.volumeAllowsCluster != null ? { volumeAllowsCluster: extras.volumeAllowsCluster } : {}),
    ...(extras?.stallContext ? { stallContext: extras.stallContext } : {}),
  });
  // The same rule `startFromTemplate` seeds the sets with, so the card and
  // the boxes cannot name two loads.
  // The session the newest read came from: the first one the engine may read
  // (`engineSessions`) whose sets survive the read rules (core `sessionCall`).
  const basedOn = engineSessions(completed, templateRow).find((s) => {
    const e = readableRow(s, exerciseId, templateRow?.awayGym);
    return e != null && readableHistory([e], templateRow, side).length > 0;
  })?.date;
  const row = side && templateRow
    ? { targetLoad: templateRow.sideLoads?.[side] ?? templateRow.targetLoad, loadLog: templateRow.loadLog?.filter((c) => !c.side || c.side === side) }
    : templateRow;
  return honourLifterLoad(rec, row, basedOn);
}

/**
 * The mid-session calibration prompt for one live lift (S-v2 training,
 * 2026-10-24; core `calibrationRaise`): set 1 of a straight row's first
 * session since its baseline overshot the top of the range by 3+. Reads the
 * engine's own history and options — the same `engineHistory` /
 * `recommendOptionsFor` the card's call uses — so the step it offers is the
 * one the engine would propose. Template rows only; an L/R lift (two tracks)
 * is left alone.
 */
export function calibrationRaiseFor(
  data: { recentSessions: readonly WorkoutSession[]; catalog: readonly Exercise[]; engineCatalog?: readonly Exercise[] },
  exerciseId: string,
  templateRow: WorkoutTemplate['exercises'][number] | null | undefined,
  sessionEx: SessionExercise,
): CalibrationRaise | null {
  if (!templateRow || sidesOf(templateRow).length >= 2) return null;
  const completed = data.recentSessions.filter((s) => s.status === 'completed');
  const catalogEx = (data.engineCatalog ?? data.catalog).find((e) => e.id === exerciseId) ?? null;
  return calibrationRaise({
    row: templateRow,
    history: engineHistory(completed, exerciseId, templateRow),
    sessionExercise: sessionEx,
    opts: recommendOptionsFor(templateRow, catalogEx),
  });
}

/** Each side's call on an L/R lift, for the card (undefined otherwise). */
export function sideRecommendationsFor(
  data: { recentSessions: readonly WorkoutSession[]; catalog: readonly Exercise[]; engineCatalog?: readonly Exercise[] },
  exerciseId: string,
  templateRow: WorkoutTemplate['exercises'][number] | null | undefined,
  sessionEx?: SessionExercise,
): Partial<Record<Side, Recommendation>> | undefined {
  const sides = sidesOf(templateRow);
  if (sides.length < 2) return undefined;
  return Object.fromEntries(sides.map((sd) => [sd, computeRecommendation(data, exerciseId, templateRow, sessionEx, undefined, sd)]));
}

/** Sessions the sleep average reads: the last few completed ones that logged it. */
const SLEEP_SESSIONS = 3;

/**
 * Average sleep over the last {@link SLEEP_SESSIONS} completed sessions that
 * logged one (newest first, as `recentSessions` is), for the stall
 * checklist's sleep line. Undefined when none did — the check then reads
 * "no data" rather than passing.
 */
export function recentSleepHours(recentSessions: readonly WorkoutSession[]): number | undefined {
  const hours = recentSessions
    .filter((s) => s.status === 'completed' && s.sleepHours != null)
    .slice(0, SLEEP_SESSIONS)
    .map((s) => s.sleepHours as number);
  if (hours.length === 0) return undefined;
  return hours.reduce((a, b) => a + b, 0) / hours.length;
}

/**
 * The muscles the weekly volume rules (core `volumeCalls`) give one more
 * cluster this week. Never any in a cut. Computed once per session render,
 * not per lift — the audit walks every completed session in the week.
 */
export function musclesAllowingCluster(
  recentSessions: readonly WorkoutSession[],
  catalog: readonly Exercise[],
  phase: TrainingPhase,
  now: number,
): ReadonlySet<MuscleGroup> {
  // A cut never adds volume — skip the audit entirely.
  if (phase === 'cut') return new Set();
  const completed = recentSessions.filter((s) => s.status === 'completed');
  const calls = volumeCalls(
    weeklyClusterAudit(completed, catalog, now),
    phase,
    muscleSignals(completed, catalog, now),
  );
  return new Set(calls.filter((c) => c.add === 1).map((c) => c.muscle));
}

/** Whether one lift's PRIMARY muscle (catalog `muscles[0]`, the one the
 *  weekly audit counts it toward) may take another cluster. */
export function liftAllowsCluster(
  allowed: ReadonlySet<MuscleGroup>,
  catalog: readonly Exercise[],
  exerciseId: string,
): boolean {
  const primary = catalog.find((e) => e.id === exerciseId)?.muscles[0];
  return primary != null && allowed.has(primary);
}

/** One lift's call at the finish boundary. */
export interface FinishCall {
  /** The exercise id — or, for one side of an L/R lift, `sideRecKey(id, side)`
   *  (the key the template's progression reads). */
  exerciseId: string;
  name: string;
  rec: Recommendation;
  side?: Side;
  /** Working sets logged / planned on this lift (S25 Train-2): a call read
   *  off 1 of 3 sets says so, and its template box starts unticked. */
  logged: number;
  planned: number;
  /** The load this lift was worked at today (core `topWorkingLoad`), for
   *  "Next time: 175 lb (same as today)" (S25 round 2, Train-1). */
  today?: number | null;
  /** The load the template card, editor and session showed for this lift
   *  BEFORE this session (core `sessionStartLoad` over the earlier sessions,
   *  S25 r23 TRN-45): "175 lb · up from 170 lb". Finish reads it so "the
   *  template stays" is never said of a step the lifter already saw. */
  shownStart?: number;
}

/**
 * The engine's call for every lift of a session being finished, read from
 * the history INCLUDING that session — it is treated as the newest completed
 * one, because it is what the next session's call will be made from. Lifts
 * the engine has nothing to say about (`action: 'none'`) are left out; a lift
 * logged twice is called once.
 */
export function finishCalls(input: {
  session: WorkoutSession;
  recentSessions: readonly WorkoutSession[];
  catalog: readonly Exercise[];
  template: WorkoutTemplate | null;
  phase: TrainingPhase;
  now: number;
}): FinishCall[] {
  const { session, catalog, template } = input;
  const finished: WorkoutSession = { ...session, status: 'completed' };
  const history = [
    finished,
    ...input.recentSessions.filter((s) => s.id == null || s.id !== session.id),
  ];
  const allowed = musclesAllowingCluster(history, catalog, input.phase, input.now);
  // The session being finished has no sleep logged yet; the average reads the
  // ones before it.
  const sleepHours = recentSleepHours(input.recentSessions);
  // The sessions before this one, as the template card read them.
  const before = input.recentSessions.filter((s) => s.status === 'completed' && (s.id == null || s.id !== session.id));
  const out: FinishCall[] = [];
  const seen = new Set<string>();
  for (const ex of session.exercises) {
    if (seen.has(ex.exerciseId)) continue;
    seen.add(ex.exerciseId);
    const row = template?.exercises.find((te) => te.exerciseId === ex.exerciseId);
    const restMiniSec = row?.restMiniSec ?? template?.restMiniSec;
    const extras = {
      volumeAllowsCluster: liftAllowsCluster(allowed, catalog, ex.exerciseId),
      stallContext: {
        ...(sleepHours != null ? { sleepHours } : {}),
        ...(restMiniSec != null ? { restMiniSec } : {}),
      },
    };
    const working = ex.sets.filter(isWorkingSet);
    const counts = {
      logged: working.filter((x) => isLoggedSet(x, ex.logStyle ?? DEFAULT_LOG_STYLE)).length,
      planned: working.length,
      today: topWorkingLoad(ex),
    };
    // An L/R lift: one call per side, each its own track.
    const sides = sidesOf(row);
    if (sides.length > 1) {
      for (const side of sides) {
        const rec = computeRecommendation({ recentSessions: history, catalog }, ex.exerciseId, row, ex, extras, side);
        if (rec.action !== 'none') out.push({ exerciseId: sideRecKey(ex.exerciseId, side), name: `${ex.name} · ${side}`, rec, side, ...counts });
      }
      continue;
    }
    const rec = computeRecommendation({ recentSessions: history, catalog }, ex.exerciseId, row, ex, extras);
    if (rec.action === 'none') continue;
    const shownStart = row ? sessionStartLoad(row, before, catalog.find((e) => e.id === ex.exerciseId) ?? null).load : undefined;
    out.push({ exerciseId: ex.exerciseId, name: ex.name, rec, ...counts, ...(shownStart != null ? { shownStart } : {}) });
  }
  return out;
}
