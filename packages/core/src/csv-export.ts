// Shared CSV export — the single long-format serializer for BOTH apps
// (Angular PWA + Expo). Pure string-building only; the DOM download / native
// file-share wrapper lives in each app. Every row carries a `type`
// discriminator and fills only the columns relevant to that type, so the file
// opens cleanly in Excel/Sheets and a user can filter by type to recover any
// single dataset.

import type { DailyLog, Measurement } from './types';
import { fastLengthHours, type Fast } from './fasting-history';
import { isLoggedCardioBlock, isWorkoutMarkerRow } from './cardio';
import { type LoadUnit, type WorkoutSession, type WorkoutTemplate, DEFAULT_EFFORT_STANDARD, type EffortStandard, isLoggedSet } from './workout';
import { rowUnitSystem, toDisplayLoad } from './load-units';
import { type DailyTargetRecord, describeTargetChange } from './target-history';
import { normalizeClusterGroups } from './cluster-groups';
import { snapshotSupersets } from './superset';
import { MIDNIGHT, dayKeyAt, type DayBoundary } from './day-boundary';
import { zone2Check } from './cardio';
import { latestRotation, volumeBetween } from './volume-credits';
import type { MuscleGroup } from './workout';
import { compareLogsOldestFirst } from './firestore-mappers';
import { epleyE1rm, targetRirOf } from './progression-engine';
import { DELOAD_RIR } from './deload';
import { REENTRY_RIR } from './reentry';
import { isTravelDay, travelPeriodsOf, TRAVEL_SCALE_NOTE } from './travel';
import { remainingStepText, remainingSteps, sessionStatusLabel } from './session-pause';
import { accountUnit, kgOf, setUnit } from './gym-units';
import type { UnitSystem } from './unit-system';
import type { DailyActivity } from './daily-scalars';
import { activitySourceLabel } from './steps';
import { loadSourceOf } from './load-source';
import { sidesOf } from './side-tracks';
import type { RecommendationSnapshot } from './workout';

const COLS = [
  'type', 'date', 'timestamp',
  'calories', 'protein', 'carbs', 'fat', 'weight',
  'exerciseCompleted', 'liftCompleted', 'cardioCompleted', 'mealLabel', 'mealType',
  'waterFlOz',
  'waist', 'chest', 'bicep', 'hip', 'neck',
  // Workout columns — filled on 'workout' (session) + 'workout_set' rows.
  'template', 'exercise', 'setKind', 'setGroup', 'setWeight', 'setReps',
  // A `time`-style set (plank, a mobility hold) has no reps: its count is a
  // duration. It went blank in the export for as long as `time` has existed
  // (found 2026-09-15 on a plank that read setReps=NaN from 09-08 on); the
  // hold was in Firestore the whole time. Its own column, never a default
  // into `setReps` — a 90 in a reps column is a lie about a hold.
  'setDurationSec',
  'setRir', 'durationMin', 'sleepHours',
  // Cardio columns — filled on 'cardio' rows only (ADR-0025). Distance is
  // exported in METERS, the stored unit, so the file does not depend on which
  // display preference the user happened to have on export day.
  'modality', 'cardioLabel', 'cardioDurationSec', 'cardioDistanceM',
  'cardioAvgHr', 'cardioMaxHr', 'cardioKcal', 'cardioRpe', 'cardioSource',
  'cardioProvider', 'cardioStartedAt', 'notes',
  // Fasting columns — filled on 'fast' rows only (ADR-0032). `date` is the day
  // the fast ENDED and `timestamp` is when it started, so the row carries the
  // whole interval and a reader can re-derive any attribution rule they like
  // rather than being stuck with ours.
  'fastEndedAt', 'fastHours',
  // Measured body fat — 'measurement' rows only (ADR-0043). Appended, not
  // placed beside the tapes, so no existing column moves.
  'bodyFatPct', 'bodyFatMethod',
  // ── 2026-10-08, appended so no existing column moves (older readers index
  // by position as well as by name) ──
  // 'template' rows: the programme as it stands, one row per exercise (and one
  // per cardio slot), so a coach can check it against what was logged.
  'position', 'load', 'clusters', 'clusterLabels', 'miniRestSec', 'restBetweenSec',
  'effortStandard', 'lastModifiedAt', 'lastModifiedBy',
  // 'target' rows: the targets in effect on each day, from stored records only.
  'kcalTarget', 'kcalTargetSource', 'proteinTarget', 'proteinTargetSource',
  'maintenanceEstimate', 'compositionAdjustedMaintenance', 'targetChangeReason',
  // ── 2026-10-11, appended for the same reason (`superset.ts`) ──
  // 'template' rows: all four (the group's rests resolved onto every member).
  // 'workout_set' rows: group and position, from the session's snapshot.
  // Session duration was already here as `durationMin` on 'workout' rows.
  'supersetGroup', 'pairPosition', 'transitionRestSec', 'roundRestSec',
  // ── Program v2 (2026-10-11), appended for the same reason ──
  // `templateVersion` on 'workout', 'workout_set', 'cardio' and 'template'
  // rows (the session's snapshot; blank before versions existed).
  // `supersetBlock` / `supersetOrder` / `transitionSec` carry the same values
  // as `supersetGroup` / `pairPosition` / `transitionRestSec` under the names
  // the program spec uses — both stay, because nothing is removed or renamed.
  // `side` is a set's L/R; `avgHR` and `zone2InBand` are on 'cardio' rows;
  // `bedtime` / `wakeTime` beside `sleepHours` on 'sleep' rows; and one
  // 'weeklyVolume' row per week per muscle (`volume-credits.ts`).
  'templateVersion', 'supersetBlock', 'supersetOrder', 'side', 'transitionSec',
  'avgHR', 'zone2InBand', 'bedtime', 'wakeTime',
  'weekStart', 'muscle', 'directClusters', 'fractionalClusters',
  // ── 2026-10-15 (owner bug D), appended for the same reason ──
  // 'template' rows: the two rests the live timer actually uses, split.
  // `restBetweenClustersSec` is the gap between this lift's own clusters (the
  // row's `restClusterSec`, else the template's); `restToNextSec` the gap
  // before the next exercise (the row's `restAfterSec`, else the cluster
  // rest). `restBetweenSec` stays as it was — it never read the row's own
  // cluster rest, which is why these exist.
  'restBetweenClustersSec', 'restToNextSec',
  // ── 2026-10-20, appended for the same reason ──
  // 'hunger' rows: the day's evening hunger rating, 0 (full) – 10 (starving)
  // (`evening-hunger.ts`).
  'eveningHunger',
  // ── 2026-10-20 (owner, item 8), appended for the same reason ──
  // Which window a volume row covers: 'calendar week' on `weeklyVolume` rows
  // (Monday start), 'latest rotation' on `rotationVolume` rows — the latest
  // completed session of each rotation template, the window Train's volume
  // sheet shows. `rotationSessions` names those sessions ("Push Day
  // 2026-10-15; …") on `rotationVolume` rows.
  'volumeWindow', 'rotationSessions',
  // ── Program v2.2 (2026-10-22), appended for the same reason ──
  // The RIR the set was MEANT to stop at, so compliance can be audited against
  // `setRir`: on 'workout_set' rows for the sets the engine reads (activation;
  // a straight lift's working sets), from the lift's CURRENT effort standard
  // (0 failure · 1 rir1 · 2 rir2; 3 in a deload session); on 'template' rows
  // for the activation. Blank on minis, drops and warm-ups.
  'rirTarget',
  // ── 2026-10-24, appended for the same reason ──
  // 'dayLogged' rows: the user's "Day fully logged?" answer for the date,
  // 'true' / 'false' (`complete-day.ts`). An unanswered day has no row.
  'dayFullyLogged',
  // ── Travel mode (2026-10-26), appended for the same reason ──
  // 'meal' rows: 'eyeballed' on a meal sized by eye (`EstimateQuality`), and
  // 'true' on one built protein-first. 'workout' rows: 'reentry:travel' /
  // 'reentry:post-travel' and 'notComparable' (`reentry.ts`), ';'-joined.
  // A 'travel' row per trip; a travel-day 'weight' row's notes say it is a
  // travel scale and out of the trend.
  'estimateQuality', 'proteinFirst', 'sessionFlags',
  // ── Travel gym (2026-11-02), appended for the same reason ──
  // A row trained in another unit: `loadUnit` says which, `loadInUnit` is its
  // `load` ('template' rows) or `setWeight` ('workout_set' rows) in it. Those
  // two stay in pounds. 'workout_set' `sessionFlags` carry 'calibration' on a
  // lift's first session at an away gym and 'travel-re-entry' on a linked lift's;
  // one 'travel_plan' row per planned session of a trip.
  'loadUnit', 'loadInUnit',
  // ── Pause / resume (2026-11-04, `session-pause.ts`), appended for the same
  // reason ── 'workout' and 'workout_set' rows: 'complete' / 'paused' /
  // 'partial' (a partial session is a completed one closed early; its
  // 'workout' row's notes name the skipped steps, a paused one's the steps
  // left). 'workout_set' rows: the 1-based part the set was logged in.
  'sessionStatus', 'segmentIndex',
  // ── kg (2026-11-05, `gym-units.ts`), appended for the same reason ──
  // `setWeightKg` ('workout_set') and `loadKg` ('template') are DERIVED from
  // the stored pounds, round(lb ÷ 2.2046, 1), for every row home or away.
  // `unit`: the unit the set was typed in ('workout_set'), else its row's,
  // else the account's; on 'template' rows the row's unit.
  'setWeightKg', 'loadKg', 'unit',
  // A set logged as a stack position (2026-11-16, `WorkoutSet.plate`): no
  // setWeight; `loadUnit` and `unit` say 'plate', `loadInUnit` is the number.
  // ── Daily steps (2026-11-06, `steps.ts`), appended for the same reason ──
  // One 'steps' row per day with a count: `steps` is the day's de-duplicated
  // total from the source (HealthKit's cumulativeSum over the local day, so a
  // recorded walk is already inside it — never add 'cardio' rows to it),
  // `distanceM` walking + running metres, `source` who wrote it ('HealthKit',
  // 'Oura'; blank on days stored before sources were recorded) and
  // `lastUpdated` when the importer last changed the day.
  'steps', 'distanceM', 'source', 'lastUpdated',
  // ── Train audit (2026-12-14), appended for the same reason ──
  // `exportSchemaVersion`: on the first row only, type 'export' (see
  // EXPORT_SCHEMA_VERSION). Ids, so a row can be joined back to its record
  // across renames and versions: `templateId` ('workout', 'workout_set',
  // 'template'), `exerciseId` ('workout_set', 'template'). `archivedAt` on an
  // archived template's rows. `setLoggedAt`: when the set was ticked (the
  // `timestamp` is the session's start). `sideCluster`: an L/R set's cluster
  // number on its own side (L1, R1, L2, R2). `roundAlign` 'end' on a superset
  // whose shorter members run in the LAST rounds. `legacyEffortStandard`
  // 'true' on a set logged under the old effort standard (history, not
  // evidence). `recommendation`: the engine's call as the session opened;
  // `loadSource`: where the lifted load came from (`load-source.ts`).
  // `sideSwitchSec`: the rest between an L and an R cluster.
  'exportSchemaVersion', 'templateId', 'exerciseId', 'archivedAt', 'setLoggedAt', 'sideCluster',
  'roundAlign', 'legacyEffortStandard', 'recommendation', 'loadSource', 'sideSwitchSec',
  // ── Train audit round 2 (2026-12-14), schema 3 ──
  // `lastEditedAt` ('workout_set'): when a completed set was last changed;
  // `setLoggedAt` is its FIRST completion and never moves. On 'template' rows:
  // `unilateral` 'true' on an L/R lift, whose `clusters` is then per side;
  // `dropSet` the structured drop step ("10 lb after last cluster"); `cue` the
  // coaching shown in the runner; `systemNotes` the lift's program history
  // (baseline, excluded reads, cluster-count change, carryover, stored system
  // notes), hidden in the app. A template row's `notes` keeps only how the lift
  // is set up (straight sets, drop set, alternatives, sides, optional).
  'lastEditedAt', 'unilateral', 'dropSet', 'cue', 'systemNotes',
] as const;

/**
 * The file's shape, on its first data row (type 'export'). 1 = every file
 * before 2026-12-14, which had no such row; 2 adds the train-audit columns;
 * 3 (2026-12-14, round 2) appends `lastEditedAt`, `unilateral`, `dropSet`,
 * `cue`, `systemNotes`, counts an L/R lift's `clusters` per side, and moves the
 * template rows' history and cues out of `notes`.
 * Bump it when a column's meaning changes; appending a column is a bump too,
 * so a reader can tell an empty cell from a column that did not exist.
 */
export const EXPORT_SCHEMA_VERSION = 3;

/** Weights are stored and exported in pounds whatever the unit typed:
 *  `setWeight`, `load` and `weight` are lb; `loadInUnit` is in `loadUnit`;
 *  `setWeightKg` / `loadKg` are derived. Said once, on the 'export' row. */
const UNITS_NOTE = 'setWeight, load and weight are pounds; loadInUnit is in loadUnit; setWeightKg and loadKg are derived (lb / 2.2046)'
  // Train audit round 2 (A4): the legacy `timestamp` keeps its meaning.
  + '; on workout_set rows timestamp is the session start, setLoggedAt the set\'s first completion, lastEditedAt its last edit';
type Col = typeof COLS[number];

/** The `loadUnit` / `loadInUnit` columns of a row trained in another unit. */
const unitCols = (unit: LoadUnit | undefined, lb: number | undefined) =>
  unit ? { loadUnit: unit, ...(lb != null ? { loadInUnit: toDisplayLoad(lb, rowUnitSystem(unit, undefined)) } : {}) } : {};

/**
 * The engine's "load changed" note, per cluster group, for `workout_set` rows
 * (owner, 2026-10-20). The engine warns `load-changed-mid-cluster` only on the
 * NEXT session's call, on screen — nothing on the session said it, so the
 * export carried no trace of why a lift read the way it did. Same rules as
 * `readExercise`: e1RM from the activation; across clusters, the LAST
 * cluster's load is the one read. Text is English, like every other cell.
 */
export function mixedLoadNotes(sets: readonly { kind?: string; group?: number; weight?: number; reps?: number }[]): Map<number, string> {
  const notes = new Map<number, string>();
  const acts = sets.filter((x) => x.kind === 'activation' && x.reps != null && x.weight != null);
  const fmt = (n: number) => String(Math.round(n * 10) / 10);
  const e1 = (a: { weight?: number; reps?: number }) => `e1RM ${fmt(epleyE1rm(a.weight!, a.reps!))} from the activation set (${fmt(a.weight!)} × ${a.reps})`;
  for (const a of acts) {
    const g = a.group ?? 1;
    const minis = [...new Set(sets.filter((x) => x.kind === 'mini' && (x.group ?? 1) === g && x.reps != null && x.weight != null && x.weight !== a.weight).map((x) => x.weight!))];
    if (minis.length) notes.set(g, `load changed mid-cluster: activation ${fmt(a.weight!)}, minis ${minis.map(fmt).join('/')} — ${e1(a)}`);
  }
  const loads = acts.map((a) => a.weight!);
  if (new Set(loads).size > 1) {
    const last = acts[acts.length - 1];
    const g = last.group ?? 1;
    const across = `load changed between clusters (${loads.map(fmt).join(' → ')}) — read from the ${fmt(last.weight!)} cluster: ${e1(last)}`;
    notes.set(g, notes.has(g) ? `${notes.get(g)}; ${across}` : across);
  }
  return notes;
}

/** An L/R lift's cluster number on its own side, by set group: L1 R1 L2 R2
 *  for v2.5's two clusters per side. Unlabelled groups are left out. */
function sideClusterRanks(sets: readonly { kind?: string; group?: number; label?: string }[]): Map<number, string> {
  const out = new Map<number, string>();
  const count: Record<string, number> = {};
  const acts = sets.filter((s) => s.kind === 'activation').sort((a, b) => (a.group ?? 1) - (b.group ?? 1));
  for (const a of acts) {
    const l = a.label?.trim();
    if ((l !== 'L' && l !== 'R') || out.has(a.group ?? 1)) continue;
    count[l] = (count[l] ?? 0) + 1;
    out.set(a.group ?? 1, `${l}${count[l]}`);
  }
  return out;
}

/** "hold 30 (read 2026-12-07; target 10)" — the call as the session opened. */
function recommendationCell(r: RecommendationSnapshot): string {
  const extra = [
    r.basedOn ? `read ${r.basedOn.slice(0, 10)}${r.basedOnTemplate ? ` from ${r.basedOnTemplate}` : ''}` : '',
    r.targetReps != null ? `target ${r.targetReps}` : '',
    r.predictedReps != null ? `expect ${r.predictedReps}` : '',
  ].filter(Boolean).join('; ');
  return `${r.action}${r.load != null ? ` ${+r.load.toFixed(2)}` : ''}${extra ? ` (${extra})` : ''}`;
}

function escape(v: unknown): string {
  if (v === undefined || v === null || v === '') return '';
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function row(values: Partial<Record<Col, unknown>>): string {
  return COLS.map((c) => escape(values[c])).join(',');
}

export interface ExportData {
  logs: DailyLog[];
  measurements: Measurement[];
  dailyWeights: Record<string, number>;
  dailyWater: Record<string, number>;
  dailySleep: Record<string, number>;
  /** Completed (and in-progress) workout sessions. Optional so existing
   *  callers without workout data keep working. */
  workoutSessions?: WorkoutSession[];
  /** Completed fasts (ADR-0032, #97). Optional for the same reason, and it is
   *  worth saying why this field exists at all: until #97 the export was
   *  silently incomplete — a user who asked for "their data" got none of their
   *  fasting, because ending a fast deleted it. */
  fasts?: Fast[];
  /** Workout templates, for `template` rows. Optional like the others. */
  templates?: WorkoutTemplate[];
  /** The catalog's effort standard per exercise id (absent → failure). */
  effortStandards?: Record<string, EffortStandard | undefined>;
  /** Stored per-day target records (`target-history.ts`), for `target` rows. */
  targetRecords?: DailyTargetRecord[];
  /** Bedtime / wake time per date ("HH:MM"), for `sleep` rows. */
  dailySleepTimes?: Record<string, { bedtime?: string; wakeTime?: string }>;
  /** Evening hunger per date, 0–10 (`evening-hunger.ts`), for `hunger` rows. */
  dailyHunger?: Record<string, number>;
  /** "Day fully logged?" answers per date (`complete-day.ts`), for
   *  `dayLogged` rows. */
  dailyLogged?: Record<string, boolean>;
  /** `dailyActivity` docs by day — one 'steps' row per day with a count
   *  (2026-11-06). Absent = no rows, as before. */
  dailyActivity?: Record<string, DailyActivity>;
  /** The program version each template runs as (`programVersion`), by id. */
  templateVersions?: Record<string, 'v1' | 'v2'>;
  /** The templates that make up the rotation (`rotationTemplates`, the set
   *  Train's volume sheet reads), for `rotationVolume` rows. Absent → every
   *  template in {@link templates}. */
  rotationTemplateIds?: readonly string[];
  /** Catalog muscles by exercise id, for `weeklyVolume` rows. Absent → the
   *  credit table alone decides (exercises it does not know are left out). */
  catalogMuscles?: readonly { id?: string; muscles: readonly MuscleGroup[] }[];
  /** The profile's `travelPeriods`, for `travel` rows and the travel-scale
   *  note on weigh-ins inside a trip. */
  travelPeriods?: unknown;
  /** When the file was made, for the 'export' row. Absent → that row has no
   *  time (tests, and any caller that wants a byte-stable file). */
  exportedAt?: Date;
  /** The account's unit system, for the `unit` column of a row that names
   *  none. Absent → lb. */
  unitSystem?: UnitSystem;
}

/**
 * Long-format CSV: every row carries a `type` discriminator
 * (meal | workout_marker | weight | water | sleep | hunger | dayLogged | measurement |
 * workout | workout_set | cardio | template | target | weeklyVolume |
 * rotationVolume) and only fills the columns relevant to that type.
 *
 * `workout_marker` is the 0-kcal `dailyLogs` row a finished session writes so
 * the day counts toward the streak (`workoutMarkerEntry`). Until 2026-10-13 it
 * was exported as `meal`, and a 0-kcal, unlabeled "meal" at the exact second a
 * workout was saved reads as junk — the owner asked for it to be deleted. Workout sessions emit one
 * `workout` summary row, one `workout_set` row per logged set, and one `cardio`
 * row per logged cardio block (ADR-0025).
 *
 * A cardio-only session — a run with no lifting — emits its `cardio` row and
 * NO `workout` row (2026-10-20: that row had no template and no duration and
 * read as an empty lifting workout). The cardio row carries the date and time.
 */
export function buildCsv(data: ExportData, boundary: DayBoundary = MIDNIGHT): string {
  const rows: string[] = [COLS.join(',')];
  rows.push(row({
    type: 'export',
    exportSchemaVersion: EXPORT_SCHEMA_VERSION,
    ...(data.exportedAt ? { timestamp: data.exportedAt.toISOString(), date: dayKeyAt(data.exportedAt, boundary) } : {}),
    unit: accountUnit(data.unitSystem),
    notes: UNITS_NOTE,
  }));

  const sortedLogs = [...data.logs].sort(compareLogsOldestFirst);
  for (const l of sortedLogs) {
    const marker = isWorkoutMarkerRow(l);
    rows.push(row({
      type: marker ? 'workout_marker' : 'meal',
      date: dayKeyAt(l.date, boundary),
      timestamp: l.date.toISOString(),
      calories: l.calories,
      protein: l.protein,
      carbs: l.carbs,
      fat: l.fat,
      weight: l.weight,
      exerciseCompleted: l.exerciseCompleted ? 'true' : '',
      liftCompleted: l.liftCompleted ? 'true' : '',
      cardioCompleted: l.cardioCompleted ? 'true' : '',
      mealLabel: l.mealLabel,
      mealType: l.mealType,
      // The cardio rows' column; a meal's note is the same kind of free text.
      notes: l.note,
      estimateQuality: l.estimateQuality,
      proteinFirst: l.proteinFirst ? 'true' : '',
    }));
  }

  const trips = travelPeriodsOf({ travelPeriods: data.travelPeriods });
  for (const p of trips) {
    rows.push(row({
      type: 'travel',
      date: p.start,
      notes: [
        `${p.label ?? 'Travel'}: ${p.start} → ${p.end}`,
        p.altitude ? `${p.altitude.place} ${p.altitude.meters} m from ${p.altitude.arrival}` : '',
        p.usualSteps ? `usual steps ${p.usualSteps}` : '',
      ].filter(Boolean).join('; '),
    }));
    for (const e of p.plan ?? []) {
      rows.push(row({
        type: 'travel_plan',
        date: e.from,
        template: e.label,
        notes: [e.from === e.to ? e.from : `${e.from} → ${e.to}`, e.kind, e.note ?? ''].filter(Boolean).join('; '),
      }));
    }
  }

  const weightKeys = Object.keys(data.dailyWeights).sort();
  for (const date of weightKeys) {
    rows.push(row({
      type: 'weight', date, weight: data.dailyWeights[date],
      notes: isTravelDay(date, trips) ? TRAVEL_SCALE_NOTE : undefined,
    }));
  }

  // dailyWater is already in US fluid ounces (the stored unit).
  const waterKeys = Object.keys(data.dailyWater).sort();
  for (const date of waterKeys) {
    rows.push(row({ type: 'water', date, waterFlOz: Math.round(data.dailyWater[date]) }));
  }

  const sleepKeys = Object.keys(data.dailySleep).sort();
  for (const date of sleepKeys) {
    const times = data.dailySleepTimes?.[date];
    rows.push(row({ type: 'sleep', date, sleepHours: data.dailySleep[date], bedtime: times?.bedtime, wakeTime: times?.wakeTime }));
  }

  for (const date of Object.keys(data.dailyActivity ?? {}).sort()) {
    const a = data.dailyActivity![date];
    if (a?.steps == null) continue;
    rows.push(row({
      type: 'steps',
      date,
      steps: Math.round(a.steps),
      distanceM: a.distanceM != null ? Math.round(a.distanceM) : undefined,
      source: activitySourceLabel(a.source),
      lastUpdated: a.updatedAt?.toISOString(),
    }));
  }

  for (const date of Object.keys(data.dailyHunger ?? {}).sort()) {
    rows.push(row({ type: 'hunger', date, eveningHunger: data.dailyHunger![date] }));
  }

  for (const date of Object.keys(data.dailyLogged ?? {}).sort()) {
    const complete = data.dailyLogged![date];
    if (typeof complete !== 'boolean') continue;
    rows.push(row({ type: 'dayLogged', date, dayFullyLogged: complete ? 'true' : 'false' }));
  }

  const sortedMeasurements = [...data.measurements].sort((a, b) => a.date.getTime() - b.date.getTime());
  for (const m of sortedMeasurements) {
    rows.push(row({
      type: 'measurement',
      date: dayKeyAt(m.date, boundary),
      timestamp: m.date.toISOString(),
      waist: m.waist,
      chest: m.chest,
      bicep: m.bicep,
      hip: m.hip,
      neck: m.neck,
      bodyFatPct: m.bodyFatPct,
      bodyFatMethod: m.bodyFatMethod,
    }));
  }

  const sortedSessions = [...(data.workoutSessions ?? [])].sort(
    (a, b) => a.date.getTime() - b.date.getTime(),
  );
  for (const s of sortedSessions) {
    const date = dayKeyAt(s.date, boundary);
    const timestamp = s.date.toISOString();
    // A cardio-only session — a standalone Watch walk — is a `cardio` row, not
    // a lifting workout: until 2026-10-20 it also emitted an empty `workout`
    // row (no template, no duration) that read as a workout nobody did.
    const lifting = s.exercises.some((ex) => ex.sets.some((set) => isLoggedSet(set, ex.logStyle)));
    const status = sessionStatusLabel(s);
    const statusNote = s.partial
      ? `partial: skipped ${s.partial.skipped.join('; ') || 'nothing'}`
      : s.status === 'paused'
        ? `paused: left ${remainingSteps(s).map(remainingStepText).join('; ')}`
        : undefined;
    const parts = s.segments && s.segments.length > 1 ? `${s.segments.length} parts` : undefined;
    const skips = s.exercises.filter((ex) => ex.skipped).map((ex) => `${ex.name} (${ex.skipped})`);
    const skipNote = skips.length ? `skipped: ${skips.join('; ')}` : undefined;
    if (lifting) rows.push(row({
      type: 'workout',
      date,
      timestamp,
      sessionStatus: status,
      notes: [statusNote, parts, skipNote, s.durationNote, s.sessionNote].filter(Boolean).join(' · ') || undefined,
      template: s.templateName,
      templateId: s.templateId,
      weight: s.bodyweight,
      durationMin: s.durationMin,
      sleepHours: s.sleepHours,
      templateVersion: s.templateVersion,
      sessionFlags: [
        s.reentry ? `reentry:${s.reentry}` : '',
        s.reentry && s.reentryRule ? `reentry:-${s.reentryRule.loadPct}%:${s.reentryRule.rir != null ? `rir${s.reentryRule.rir}` : 'normal'}` : '',
        s.notComparable ? 'notComparable' : '',
        s.exercises.some((ex) => ex.calibration && ex.linkedHome) ? 'travel-re-entry' : '',
      ].filter(Boolean).join(';'),
    }));
    for (const ex of s.exercises) {
      // Drop unfilled scaffold rows (no rep/duration count — phantom clusters
      // and blank-reps sets) and re-derive cluster groups on what survives, so
      // already-saved sessions export cleanly: no blank rows, and every
      // exported cluster set carries its group.
      const logged = ex.sets.filter((set) => isLoggedSet(set, ex.logStyle));
      // A mini carries no label; its cluster's activation does ("L" / "R").
      const sideOf = (group: number | undefined) => {
        const l = ex.sets.find((x) => x.kind === 'activation' && (x.group ?? 1) === (group ?? 1))?.label?.trim();
        return l === 'L' || l === 'R' ? l : undefined;
      };
      const loadNotes = mixedLoadNotes(logged);
      const sideRank = sideClusterRanks(ex.sets);
      const rec = ex.recommendation;
      const recText = rec ? recommendationCell(rec) : undefined;
      const sideRecText = Object.entries(ex.sideRecommendations ?? {})
        .map(([side, r]) => (r ? `${side}: ${recommendationCell(r)}` : '')).filter(Boolean).join('; ');
      const source = loadSourceOf(ex, date);
      for (const set of normalizeClusterGroups(logged)) {
        rows.push(row({
          type: 'workout_set',
          date,
          timestamp,
          template: s.templateName,
          exercise: ex.name,
          setKind: set.kind,
          setGroup: set.group,
          setWeight: set.weight,
          setReps: set.reps,
          setDurationSec: set.durationSec,
          setRir: set.rir,
          supersetGroup: ex.supersetGroup,
          pairPosition: ex.pairPosition,
          templateVersion: s.templateVersion,
          supersetBlock: ex.supersetGroup,
          supersetOrder: ex.pairPosition,
          side: set.kind === 'activation' || set.kind === 'mini' ? sideOf(set.group) : undefined,
          transitionSec: ex.supersetGroup ? ex.transitionRestSec : undefined,
          notes: set.kind === 'activation' ? loadNotes.get(set.group ?? 1) : undefined,
          rirTarget: set.kind === 'activation' || set.kind === 'working'
            ? (s.deload ? DELOAD_RIR : s.reentry || ex.calibration ? REENTRY_RIR : targetRirOf(data.effortStandards?.[ex.exerciseId]))
            : undefined,
          sessionFlags: [
            ex.calibration ? 'calibration' : '',
            ex.calibration && ex.linkedHome ? 'travel-re-entry' : '',
            ex.carryover ? `carryover:${ex.carryover.from}:${ex.carryover.clusters}` : '',
            ex.optional ? 'optional' : '',
          ].filter(Boolean).join(';'),
          ...unitCols(ex.loadUnit, set.weight),
          setWeightKg: set.weight != null ? kgOf(set.weight) : undefined,
          unit: ex.logStyle === 'time' ? undefined : setUnit(set, ex.loadUnit, data.unitSystem),
          // A stack position (`WorkoutSet.plate`, 2026-11-16): no weight, the
          // plate number in `loadInUnit`, and 'plate' says which was used.
          ...(set.plate != null && set.weight == null ? { loadUnit: 'plate', loadInUnit: set.plate, unit: 'plate' } : {}),
          sessionStatus: status,
          segmentIndex: set.segment ?? 1,
          templateId: s.templateId,
          exerciseId: ex.exerciseId,
          setLoggedAt: set.loggedAt,
          lastEditedAt: set.lastEditedAt,
          sideCluster: set.kind === 'activation' || set.kind === 'mini' ? sideRank.get(set.group ?? 1) : undefined,
          roundAlign: ex.supersetGroup ? ex.roundAlign : undefined,
          legacyEffortStandard: set.legacyEffortStandard ? 'true' : undefined,
          recommendation: [recText, sideRecText].filter(Boolean).join('; ') || undefined,
          loadSource: source,
          sideSwitchSec: ex.sideSwitchSec,
        }));
      }
    }
    // Unperformed prescriptions are dropped, exactly as scaffold sets are:
    // `isLoggedCardioBlock` is the same gate the roll-ups use, so the CSV can
    // never claim work the user did not do.
    for (const b of (s.cardio ?? []).filter(isLoggedCardioBlock)) {
      rows.push(row({
        type: 'cardio',
        date,
        // A block carries its OWN start time when the source knew it — a run
        // imported at 9pm may have happened at 6am — so prefer it over the
        // session's timestamp.
        timestamp: (b.startedAt ?? s.date).toISOString(),
        template: s.templateName,
        modality: b.modality,
        cardioLabel: b.label,
        cardioDurationSec: b.durationSec,
        cardioDistanceM: b.distanceM,
        cardioAvgHr: b.avgHr,
        cardioMaxHr: b.maxHr,
        // Provenance, and worth being explicit because a spreadsheet invites
        // arithmetic: this is what the device reported, and it is NOT part of
        // any calorie budget (ADR-0024 decision 4 / ADR-0026 decision 5).
        cardioKcal: b.kcal,
        cardioRpe: b.rpe,
        cardioSource: b.source,
        cardioProvider: b.provider,
        cardioStartedAt: b.startedAt?.toISOString(),
        notes: b.notes,
        templateVersion: s.templateVersion,
        avgHR: b.avgHr,
        zone2InBand: inBandCell(zone2Check(b).inBand),
      }));
    }
  }

  // Fasting (ADR-0032, #97). Sorted by END instant because that is the day the
  // row is attributed to, so the file reads in the same order as History.
  //
  // The interval is exported WHOLE - `timestamp` is the start, `fastEndedAt`
  // the end - rather than only the derived hours. That is deliberate: `date`
  // uses the end-day rule the app shows, and a reader who disagrees with it
  // (Zero and BodyFast attribute a fast to the day it STARTED) can re-derive
  // their own rule from the same row. Exporting only a per-day number would
  // bake our attribution decision into the user's own copy of their data,
  // which is the one place it must not be baked in.
  const sortedFasts = [...(data.fasts ?? [])].sort(
    (a, b) => a.endedAt.getTime() - b.endedAt.getTime(),
  );
  for (const f of sortedFasts) {
    rows.push(row({
      type: 'fast',
      date: dayKeyAt(f.endedAt, boundary),
      timestamp: f.startedAt.toISOString(),
      fastEndedAt: f.endedAt.toISOString(),
      // Two decimals: a fast is a duration a person quotes in hours, and the
      // raw float would render as 15.983333333333333 in a spreadsheet cell.
      fastHours: Math.round(fastLengthHours(f) * 100) / 100,
      // Reuses the shared free-text column rather than minting a fasting-only
      // provenance one. `source` here means what it means on every other row
      // in this file: measured, or asserted by hand.
      notes: f.source,
    }));
  }

  rows.push(...templateRows(data));
  rows.push(...targetRows(data, boundary));
  rows.push(...weeklyVolumeRows(data, boundary));
  rows.push(...rotationVolumeRows(data, boundary));

  return rows.join('\r\n');
}

const inBandCell = (v: boolean | undefined) => (v == null ? undefined : v ? 'true' : 'false');

/** The Monday a date key's week starts on (weeks run Monday–Sunday). */
function weekStartOf(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const at = new Date(y, m - 1, d);
  at.setDate(at.getDate() - ((at.getDay() + 6) % 7));
  return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
}

/**
 * One `weeklyVolume` row per calendar week (Monday start) per muscle with any
 * credit: direct clusters (primary muscle) and fractional (primary 1.0 +
 * secondary 0.5), from COMPLETED sessions — the same numbers the weekly
 * volume view shows, in clusters (myo-rep), never sets.
 */
function weeklyVolumeRows(data: ExportData, boundary: DayBoundary): string[] {
  const done = (data.workoutSessions ?? []).filter((s) => s.status === 'completed');
  const weeks = new Map<string, WorkoutSession[]>();
  for (const s of done) {
    const w = weekStartOf(dayKeyAt(s.date, boundary));
    weeks.set(w, [...(weeks.get(w) ?? []), s]);
  }
  const out: string[] = [];
  for (const w of [...weeks.keys()].sort()) {
    const v = volumeBetween(weeks.get(w) ?? [], data.catalogMuscles ?? [], -Infinity, Infinity);
    for (const m of v.week.filter((x) => x.fractional > 0)) {
      out.push(row({ type: 'weeklyVolume', date: w, weekStart: w, muscle: m.muscle, directClusters: m.direct, fractionalClusters: m.fractional, volumeWindow: 'calendar week' }));
    }
  }
  return out;
}

/**
 * One `rotationVolume` row per credited muscle over the LATEST ROTATION — the
 * latest completed session of each rotation template — computed with
 * `latestRotation` + `volumeBetween`, i.e. exactly core `rotationVolume`, the
 * function Train's "Volume per rotation" sheet calls. `weeklyVolume` rows group
 * by calendar week instead, so a week can hold only part of a rotation (the
 * week of 10/19 held Leg + Pull, with Push on 10/15); these rows are the
 * in-app number. `date` is the day of the rotation's newest session;
 * `rotationSessions` lists every session it counts.
 */
function rotationVolumeRows(data: ExportData, boundary: DayBoundary): string[] {
  const ids = data.rotationTemplateIds ?? (data.templates ?? []).flatMap((t) => (t.id ? [t.id] : []));
  const rotation = latestRotation(data.workoutSessions ?? [], ids);
  if (!rotation.length) return [];
  const v = volumeBetween(rotation, data.catalogMuscles ?? [], -Infinity, Infinity);
  const date = dayKeyAt(rotation[rotation.length - 1].date, boundary);
  const sessions = rotation.map((s) => `${s.templateName ?? s.templateId ?? ''} ${dayKeyAt(s.date, boundary)}`).join('; ');
  return v.week
    .filter((m) => m.fractional > 0)
    .map((m) => row({
      type: 'rotationVolume', date, muscle: m.muscle, directClusters: m.direct, fractionalClusters: m.fractional,
      volumeWindow: 'latest rotation', rotationSessions: sessions,
    }));
}

/** `90-120` for a range, `60` for a single value. */
function secRange(sec: number | undefined, maxSec?: number): string | undefined {
  if (sec == null) return undefined;
  return maxSec != null && maxSec !== sec ? `${sec}-${maxSec}` : String(sec);
}

/**
 * One `template` row per exercise per template, in programme order, then one
 * per cardio slot. `clusters` counts activation sets; `clusterLabels` lists the
 * clusters' labels in order ("L,R"). A drop set is not a cluster and is named
 * in `notes`. `lastModified*` is the row's own stamp, else its newest load
 * move, else blank — never a guess.
 */
function templateRows(data: ExportData): string[] {
  const out: string[] = [];
  const templates = [...(data.templates ?? [])].sort((a, b) => a.name.localeCompare(b.name));
  for (const t of templates) {
    const supersets = snapshotSupersets(t.exercises);
    t.exercises.forEach((ex, i) => {
      const acts = ex.plannedSets.filter((p) => p.kind === 'activation');
      const labels: string[] = [];
      for (const p of acts) if (p.label && !labels.includes(p.label)) labels.push(p.label);
      const drops = ex.plannedSets.filter((p) => p.kind === 'drop');
      const lastLoad = ex.loadLog?.[ex.loadLog.length - 1];
      const ccc = ex.clusterCountChange;
      // A straight lift has no activation, so `clusters` is blank: say what it
      // IS instead ("straight 2 × 8-12", Program v2.2).
      const working = ex.plannedSets.filter((p) => p.kind === 'working');
      const straight = acts.length === 0 && working.length > 0
        ? `straight ${working.length} × ${working[0].reps ?? ''}${working[0].repsMax != null ? `-${working[0].repsMax}` : ''}`.trim()
        : undefined;
      const sides = sidesOf(ex);
      const unilateral = sides.length >= 2;
      // An L/R lift's clusters are counted per side ("2 rounds × L+R"), as
      // volume counts an L+R pair once (round 2, A3).
      const clusters = acts.length > 0 ? (unilateral ? Math.ceil(acts.length / sides.length) : acts.length) : undefined;
      const lastAct = ex.plannedSets.map((p) => p.kind).lastIndexOf('activation');
      const dropSet = drops.map((d) => {
        const at = ex.plannedSets.indexOf(d);
        const where = at > lastAct ? 'after last cluster' : 'inside a cluster';
        return `${d.weight != null ? `${+d.weight.toFixed(2)} lb` : 'lighter'} ${where}`;
      }).join('; ');
      const notes = [
        ...(straight ? [straight] : []),
        ...drops.map((d) => `+ drop set${d.weight != null ? ` at ${+d.weight.toFixed(2)} lb` : ''}`),
        ...(ex.alternatives ?? []).map((a) => `alt: ${a.name}${a.note ? ` (${a.note})` : ''}`),
        ...(ex.sideSwitchSec != null
          ? [ex.supersetGroup ? `L+R in one round, ${ex.sideSwitchSec} s between sides` : `L then R, ${ex.sideSwitchSec} s between sides`]
          : []),
        ...(ex.optional ? ['optional'] : []),
      ].join('; ');
      const systemNotes = [
        ...(ex.baseline ? [`baseline since ${ex.baseline.since}: ${ex.baseline.reason}`] : []),
        ...(ex.excludedReads ?? []).map((x) => `${x.date} not read: ${x.reason}`),
        ...(ex.carryover ? [`carryover from ${ex.carryover.from}: ${ex.carryover.clusters}`] : []),
        ...(ccc ? [`cluster count changed ${ccc.from}→${ccc.to}${ccc.since ? ` on ${ccc.since}` : ''}; baseline`] : []),
        ...(ex.systemNotes ?? []),
      ].join(' | ');
      out.push(row({
        type: 'template',
        template: t.name,
        position: i + 1,
        exercise: ex.name,
        load: ex.targetLoad,
        clusters,
        clusterLabels: labels.join(','),
        miniRestSec: ex.restMiniSec ?? t.restMiniSec,
        restBetweenSec: secRange(ex.restAfterSec ?? t.restClusterSec, ex.restAfterSec != null ? ex.restAfterMaxSec : undefined),
        restBetweenClustersSec: ex.restClusterSec ?? t.restClusterSec,
        restToNextSec: secRange(ex.restAfterSec ?? ex.restClusterSec ?? t.restClusterSec, ex.restAfterSec != null ? ex.restAfterMaxSec : undefined),
        effortStandard: data.effortStandards?.[ex.exerciseId] ?? DEFAULT_EFFORT_STANDARD,
        rirTarget: targetRirOf(data.effortStandards?.[ex.exerciseId]),
        notes,
        lastModifiedAt: ex.lastModifiedAt ?? lastLoad?.at,
        lastModifiedBy: ex.lastModifiedBy ?? lastLoad?.by,
        ...supersets[i],
        templateVersion: t.templateVersion ?? (t.id ? data.templateVersions?.[t.id] : undefined),
        supersetBlock: supersets[i].supersetGroup,
        supersetOrder: supersets[i].pairPosition,
        transitionSec: supersets[i].transitionRestSec,
        ...unitCols(ex.loadUnit, ex.targetLoad),
        loadKg: ex.targetLoad != null ? kgOf(ex.targetLoad) : undefined,
        unit: ex.logStyle === 'time' ? undefined : (ex.loadUnit ?? accountUnit(data.unitSystem)),
        templateId: t.id,
        exerciseId: ex.exerciseId,
        archivedAt: t.archivedAt?.toISOString(),
        sideSwitchSec: ex.sideSwitchSec,
        unilateral: unilateral ? 'true' : undefined,
        dropSet: dropSet || undefined,
        cue: (ex.cues ?? []).join(' | ') || undefined,
        systemNotes: systemNotes || undefined,
      }));
    });
    (t.cardioBlocks ?? []).forEach((b, j) => {
      out.push(row({
        type: 'template',
        template: t.name,
        position: t.exercises.length + j + 1,
        exercise: b.label ?? b.modality,
        durationMin: b.targetDurationSec != null ? Math.round(b.targetDurationSec / 60) : undefined,
        templateVersion: t.templateVersion ?? (t.id ? data.templateVersions?.[t.id] : undefined),
        templateId: t.id,
        archivedAt: t.archivedAt?.toISOString(),
      }));
    });
  }
  return out;
}

/**
 * One `target` row per date: every date that has a stored target record or
 * any other row in this file. Values come ONLY from stored records — a date
 * with none has blank target columns, because a target recomputed today from
 * today's inputs is not the target that was in effect then.
 */
function targetRows(data: ExportData, boundary: DayBoundary): string[] {
  const records = new Map((data.targetRecords ?? []).map((r) => [r.date, r]));
  const dates = new Set<string>(records.keys());
  for (const l of data.logs) dates.add(dayKeyAt(l.date, boundary));
  for (const k of Object.keys(data.dailyWeights)) dates.add(k);
  if (dates.size === 0) return [];
  return [...dates].sort().map((date) => {
    const r = records.get(date);
    return row(r ? {
      type: 'target',
      date,
      kcalTarget: r.kcalTarget,
      kcalTargetSource: r.kcalSource,
      proteinTarget: r.proteinTarget,
      proteinTargetSource: r.proteinSource,
      maintenanceEstimate: r.maintenanceEstimate,
      compositionAdjustedMaintenance: r.compositionAdjustedMaintenance,
      targetChangeReason: r.change ? describeTargetChange(r.change) : undefined,
    } : { type: 'target', date });
  });
}
