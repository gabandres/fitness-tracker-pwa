// Data export — gather every tracked dataset, serialize to the shared
// long-format CSV (@macrolog/core buildCsv, same output as the PWA), then hand
// it to the OS share sheet on device. On web (Expo web / Playwright) it falls
// back to a browser download so the flow is verifiable off-device.

import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { buildCsv, programDrafts, rotationTemplates } from '@macrolog/core';
import {
  getAllDailySleep,
  getAllDailyWater,
  getAllDailyWeights,
  getAllLogs,
  getAllMeasurements,
  getAllSessions,
  getAllTemplates,
  getAllExercises,
  getAllDailyTargets,
  getAllDailySleepTimes,
  getAllDailyHunger,
  getAllDailyLogged,
  getAllDailyActivity,
  getAllTemplateDrafts,
  getFasts,
} from './ledger';

/** Local timestamp (no colons — invalid in filenames) so repeat same-day
 *  exports get distinct names instead of colliding. */
function stamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

export interface ExportResult {
  /** Approximate row count (logs + measurements + sessions) for a toast. */
  rows: number;
  /** True when the OS share sheet was actually opened (native only). */
  shared: boolean;
}

/**
 * Read all of the user's data one-shot, build the CSV, and either open the
 * native share sheet (device) or trigger a browser download (web). A UTF-8 BOM
 * is prepended so Excel renders accented meal labels correctly.
 */
export async function exportDataCsv(
  uid: string,
  /** Profile facts the CSV reads (travel mode: the trips, for `travel` rows
   *  and the travel-scale note on weigh-ins inside one). */
  opts: ExportProfileFacts = {},
): Promise<ExportResult> {
  const { csv, rows } = await buildExportCsv(uid, opts);
  const filename = `ignia-export-${stamp()}.csv`;
  return shareCsv(csv, filename, rows);
}

/** The profile facts the CSV reads. `unitSystem` fills the `unit` column of a
 *  row that names none (train audit 2026-12-14: it was never passed, so a
 *  metric account's rows said lb). */
export interface ExportProfileFacts {
  travelPeriods?: unknown;
  unitSystem?: 'us' | 'metric';
}

/**
 * Every stored dataset as the one CSV, with its BOM. Shared by the manual
 * export and the scheduled cloud export (`cloud-export.ts`), so the two files
 * cannot differ.
 */
export async function buildExportCsv(uid: string, opts: ExportProfileFacts = {}): Promise<{ csv: string; rows: number }> {
  const [logs, measurements, dailyWeights, dailyWater, dailySleep, workoutSessions, fasts, templates, exercises, targetRecords, dailySleepTimes, drafts, dailyHunger, dailyLogged, dailyActivity] =
    await Promise.all([
      getAllLogs(uid),
      getAllMeasurements(uid),
      getAllDailyWeights(uid),
      getAllDailyWater(uid),
      getAllDailySleep(uid),
      getAllSessions(uid),
      // Until #97 this line did not exist and could not: ending a fast deleted
      // it, so "all of the user's data" silently excluded every fast they had
      // ever completed.
      getFasts(uid),
      // 2026-10-08: the programme and the targets, so a coach can check what
      // was prescribed and what the day's targets were — not only what was
      // logged. Records are stored history only; a day without one exports
      // blank target columns, never a recomputed value.
      getAllTemplates(uid),
      getAllExercises(uid),
      getAllDailyTargets(uid),
      // Program v2 (2026-10-11): bedtime / wake time, and which version each
      // template runs as. A failed drafts read exports blank versions.
      getAllDailySleepTimes(uid),
      getAllTemplateDrafts(uid).catch(() => []),
      // 2026-10-20: the evening hunger rating, one `hunger` row per rated day.
      getAllDailyHunger(uid),
      // 2026-10-24: "Day fully logged?" answers, one `dayLogged` row each.
      getAllDailyLogged(uid),
      // 2026-11-06: daily steps, one `steps` row per counted day.
      getAllDailyActivity(uid),
    ]);

  const csv = '﻿' + buildCsv({
    logs,
    measurements,
    dailyWeights,
    dailyWater,
    dailySleep,
    workoutSessions,
    fasts,
    templates,
    effortStandards: Object.fromEntries(exercises.map((e) => [e.id ?? '', e.effortStandard])),
    targetRecords,
    dailySleepTimes,
    dailyHunger,
    dailyLogged,
    dailyActivity,
    travelPeriods: opts.travelPeriods,
    unitSystem: opts.unitSystem,
    exportedAt: new Date(),
    templateVersions: Object.fromEntries(programDrafts(drafts).map((d) => [d.draftOf, d.status === 'active' ? 'v2' : 'v1'] as const)),
    catalogMuscles: exercises.map((e) => ({ id: e.id, muscles: e.muscles })),
    // The rotation Train's volume sheet reads (`rotationTemplates`, same
    // inputs as StartView): `rotationVolume` rows match the in-app numbers.
    rotationTemplateIds: rotationTemplates(
      templates,
      new Set(programDrafts(drafts).map((d) => d.draftOf)),
      workoutSessions,
      Date.now(),
    ).flatMap((tp) => (tp.id ? [tp.id] : [])),
  });
  const rows = logs.length + measurements.length + workoutSessions.length + fasts.length;
  return { csv, rows };
}

async function shareCsv(csv: string, filename: string, rows: number): Promise<ExportResult> {

  if (Platform.OS === 'web') {
    // Expo web / Playwright: browser download (no native FS/share module).
    const g = globalThis as any;
    const blob = new g.Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = g.URL.createObjectURL(blob);
    const a = g.document.createElement('a');
    a.href = url;
    a.download = filename;
    g.document.body.appendChild(a);
    a.click();
    g.document.body.removeChild(a);
    setTimeout(() => g.URL.revokeObjectURL(url), 1000);
    return { rows, shared: false };
  }

  const file = new File(Paths.cache, filename);
  file.create({ overwrite: true });
  file.write(csv);

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, {
      mimeType: 'text/csv',
      dialogTitle: 'Export Ignia data',
      UTI: 'public.comma-separated-values-text',
    });
    return { rows, shared: true };
  }
  return { rows, shared: false };
}
