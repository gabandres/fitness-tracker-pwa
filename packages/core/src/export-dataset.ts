/**
 * Every stored dataset of one account → `buildCsv`'s input, from raw
 * documents (`{ id, data }`), with core's mappers.
 *
 * The app reads through `apps/mobile/src/lib/ledger.ts` (`buildExportCsv` in
 * `lib/dataExport.ts`); the server's scheduled cloud export reads the same
 * collections with the Admin SDK and hands the documents here. Both go through
 * the same mappers — `toDailyLog`, `toWorkoutSession`, `readWeightLb`… — so
 * there is ONE document shape, and the two files cannot differ except in the
 * `export` row's timestamp.
 *
 * Two mappers the app keeps privately in `ledger.ts` (`toFast`,
 * `toTemplateDraftDoc`) test `instanceof Timestamp` from the client SDK; the
 * copies here ({@link fastFromDoc}, {@link templateDraftFromDoc}) duck-type the
 * Timestamp like every other core mapper, which is what lets an Admin SDK
 * Timestamp through. Same fields, same fallbacks.
 */
import type { ExportData } from './csv-export';
import type { Fast } from './fasting-history';
import { toDailyLog, toDate, toMeasurement, isTimestampLike } from './firestore-mappers';
import { toWorkoutExercise, toWorkoutSession, toWorkoutTemplate } from './workout-mappers';
import { readActivity, readSleepClock, readSleepHours, readWaterFlOz, readWeightLb, type DailyActivity } from './daily-scalars';
import { readEveningHunger } from './evening-hunger';
import { readDayLogged } from './complete-day';
import { toDailyTargetRecord, type DailyTargetRecord } from './target-history';
import type { TemplateBody, TemplateDraftDoc } from './superset-context';
import { programDrafts } from './program';
import { rotationTemplates } from './rotation-templates';
import type { UnitSystem } from './unit-system';

export interface RawExportDoc {
  id: string;
  data: Record<string, unknown>;
}

/** The collections the export reads, under `users/{uid}/`. */
export const EXPORT_COLLECTIONS = {
  logs: 'dailyLogs',
  measurements: 'measurements',
  dailyWeights: 'dailyWeights',
  dailyWater: 'dailyWater',
  dailySleep: 'dailySleep',
  workoutSessions: 'workoutSessions',
  fasts: 'fasts',
  templates: 'workoutTemplates',
  exercises: 'exercises',
  dailyTargets: 'dailyTargets',
  templateDrafts: 'templateDrafts',
  dailyHunger: 'dailyHunger',
  dailyLogged: 'dailyLogged',
  dailyActivity: 'dailyActivity',
} as const;

export type ExportDocs = { [K in keyof typeof EXPORT_COLLECTIONS]: readonly RawExportDoc[] };

/** The bound the app's `getFasts` reads the fasts with (`endedAt` desc). */
export const EXPORT_FASTS_LIMIT = 2000;

export function fastFromDoc(id: string, data: Record<string, unknown>): Fast {
  const at = (v: unknown) => (isTimestampLike(v) ? v.toDate() : new Date(NaN));
  const source = data['source'];
  return {
    id,
    startedAt: at(data['startedAt']),
    endedAt: at(data['endedAt']),
    ...(source === 'timer' || source === 'manual' ? { source } : {}),
  };
}

function toBody(v: unknown): TemplateBody | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const b = v as TemplateBody;
  return { ...b, exercises: (b.exercises ?? []).map((e) => ({ ...e, plannedSets: e.plannedSets ?? [] })) };
}

function isAutoActivate(v: unknown): v is { afterTemplateId: string; after: string } {
  const a = v as { afterTemplateId?: unknown; after?: unknown } | null | undefined;
  return typeof a?.afterTemplateId === 'string' && typeof a?.after === 'string';
}

export function templateDraftFromDoc(id: string, data: Record<string, unknown>): TemplateDraftDoc {
  const previous = toBody(data['previous']);
  return {
    id,
    draftOf: String(data['draftOf'] ?? ''),
    label: String(data['label'] ?? ''),
    status: data['status'] === 'active' ? 'active' : 'draft',
    template: toBody(data['template']) ?? { name: '', exercises: [] },
    ...(previous ? { previous } : {}),
    ...(typeof data['activatedAt'] === 'string' ? { activatedAt: data['activatedAt'] } : {}),
    ...(typeof data['revertedAt'] === 'string' ? { revertedAt: data['revertedAt'] } : {}),
    ...(data['program'] === 'v2' ? { program: 'v2' as const } : {}),
    ...(typeof data['reason'] === 'string' ? { reason: data['reason'] } : {}),
    ...(Array.isArray(data['keepBaselines'])
      ? { keepBaselines: (data['keepBaselines'] as unknown[]).filter((x): x is string => typeof x === 'string') }
      : {}),
    ...(isAutoActivate(data['autoActivate']) ? { autoActivate: data['autoActivate'] } : {}),
    ...(typeof data['autoActivatedAt'] === 'string' ? { autoActivatedAt: data['autoActivatedAt'] } : {}),
    createdAt: toDate(data['createdAt']),
    updatedAt: toDate(data['updatedAt']),
  };
}

function byId<V>(docs: readonly RawExportDoc[], read: (data: Record<string, unknown>) => V | null | undefined): Record<string, V> {
  const out: Record<string, V> = {};
  for (const d of docs) {
    const v = read(d.data);
    if (v != null) out[d.id] = v;
  }
  return out;
}

export interface ExportProfileFacts {
  travelPeriods?: unknown;
  unitSystem?: UnitSystem;
}

/**
 * `buildCsv`'s input from raw documents — the same steps, in the same order,
 * as the app's `buildExportCsv`. The caller supplies the documents in the
 * order the app queries them (logs, measurements, sessions by `timestamp`
 * ascending; fasts by `endedAt` descending, at most {@link EXPORT_FASTS_LIMIT}).
 */
export function exportDataFromDocs(
  docs: ExportDocs,
  facts: ExportProfileFacts,
  exportedAt: Date,
): ExportData & { rowCount: number } {
  const logs = docs.logs.map((d) => toDailyLog(d.id, d.data));
  const measurements = docs.measurements.map((d) => toMeasurement(d.id, d.data));
  const workoutSessions = docs.workoutSessions.map((d) => toWorkoutSession(d.id, d.data));
  const fasts = docs.fasts.map((d) => fastFromDoc(d.id, d.data));
  const templates = docs.templates.map((d) => toWorkoutTemplate(d.id, d.data));
  const exercises = docs.exercises.map((d) => toWorkoutExercise(d.id, d.data));
  const targetRecords = docs.dailyTargets
    .map((d) => toDailyTargetRecord(d.id, d.data))
    .filter((r): r is DailyTargetRecord => r != null);
  const drafts = docs.templateDrafts.map((d) => templateDraftFromDoc(d.id, d.data));
  const dailySleepTimes: Record<string, { bedtime?: string; wakeTime?: string }> = {};
  for (const d of docs.dailySleep) {
    const bedtime = readSleepClock(d.data, 'bedtime');
    const wakeTime = readSleepClock(d.data, 'wakeTime');
    if (bedtime || wakeTime) dailySleepTimes[d.id] = { ...(bedtime ? { bedtime } : {}), ...(wakeTime ? { wakeTime } : {}) };
  }
  const dailyActivity: Record<string, DailyActivity> = {};
  for (const d of docs.dailyActivity) dailyActivity[d.id] = readActivity(d.data);
  const program = programDrafts(drafts);

  return {
    logs,
    measurements,
    dailyWeights: byId(docs.dailyWeights, readWeightLb),
    // The app stores 0 for an unreadable water doc rather than dropping it.
    dailyWater: Object.fromEntries(docs.dailyWater.map((d) => [d.id, readWaterFlOz(d.data) ?? 0])),
    dailySleep: byId(docs.dailySleep, readSleepHours),
    workoutSessions,
    fasts,
    templates,
    effortStandards: Object.fromEntries(exercises.map((e) => [e.id ?? '', e.effortStandard])),
    targetRecords,
    dailySleepTimes,
    dailyHunger: byId(docs.dailyHunger, readEveningHunger),
    dailyLogged: byId(docs.dailyLogged, readDayLogged),
    dailyActivity,
    travelPeriods: facts.travelPeriods,
    unitSystem: facts.unitSystem,
    exportedAt,
    templateVersions: Object.fromEntries(program.map((d) => [d.draftOf, d.status === 'active' ? 'v2' : 'v1'] as const)),
    catalogMuscles: exercises.map((e) => ({ id: e.id, muscles: e.muscles })),
    rotationTemplateIds: rotationTemplates(
      templates,
      new Set(program.map((d) => d.draftOf)),
      workoutSessions,
      exportedAt.getTime(),
    ).flatMap((tp) => (tp.id ? [tp.id] : [])),
    rowCount: logs.length + measurements.length + workoutSessions.length + fasts.length,
  };
}
