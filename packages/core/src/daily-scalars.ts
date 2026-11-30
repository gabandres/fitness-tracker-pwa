/**
 * Readers for the four per-day scalar collections —
 * `dailyWeights`, `dailyWater`, `dailySleep`, `dailyActivity`.
 *
 * Each of these is one doc per `dateKey` holding one or two numbers, and each
 * carries a small piece of storage history that a caller must not have to
 * know: water is stored in fl oz but has a legacy `ml` branch, sleep may be
 * missing its only field, activity packs two independent metrics into one doc
 * so a day may hold either, both, or neither.
 *
 * That knowledge used to be restated at every read site — twelve copies across
 * the mobile ledger's subscribe / range / export paths, three of the water
 * conversion alone, and one of those three rounded while the others did not.
 * It lives here now so there is one place to be right and one place to test.
 *
 * Sibling of `./firestore-mappers`, which does the same job for the shaped
 * collections (logs, measurements, workouts, profile). Same rule applies: this
 * module never imports a Firestore SDK — callers hand it `snap.data()`.
 */

import type { SleepSource } from './sleep-intake';

/** Millilitres per US fluid ounce. The `ml` field is legacy; nothing writes it
 *  any more, but historic docs still carry it. */
export const ML_PER_FL_OZ = 29.5735;

/** Both activity metrics as one day's doc. Either field may be absent: they are
 *  written independently by the Health importer into the same doc. */
export interface DailyActivity {
  steps?: number;
  activeKcal?: number;
  /** Walking + running distance, metres (Apple Health
   *  `distanceWalkingRunning`, 2026-11-06). Same day bucket as `steps`. */
  distanceM?: number;
  /** Who wrote the day's steps: `healthkit` / `healthconnect` / `oura`.
   *  Absent on every doc written before 2026-11-06. */
  source?: ActivitySource;
  /** When the importer last CHANGED the day (it writes only changed days). */
  updatedAt?: Date;
  /** The IANA zone the day was bucketed in (`steps.ts`, `stepDaysToWrite`). */
  tz?: string;
}

export type ActivitySource = 'healthkit' | 'healthconnect' | 'oura';
const ACTIVITY_SOURCES: readonly ActivitySource[] = ['healthkit', 'healthconnect', 'oura'];

/** A finite number, or null for anything else (missing field, string, NaN). */
function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/** Bodyweight in lb from a `dailyWeights/{dateKey}` doc, or null when the doc
 *  carries no usable number. */
export function readWeightLb(data: unknown): number | null {
  return num((data as { weight?: unknown } | null | undefined)?.weight);
}

/** Sleep in hours from a `dailySleep/{dateKey}` doc, or null when absent. */
export function readSleepHours(data: unknown): number | null {
  return num((data as { hours?: unknown } | null | undefined)?.hours);
}

/**
 * Where a night's number came from: `manual` (typed) or `import`.
 *
 * **A missing `source` reads as `manual`, and that is not a default — it is the
 * same conservative reading `importDailySleep` makes.** Documents predating
 * 2026-08-24 carry no `source` at all and could be either; treating them as
 * typed is the direction that cannot destroy a real entry, and the direction a
 * provenance FOOTER should take too — "typed" over-claims nothing about the
 * user, while "imported" would attribute their own entry to a device.
 *
 * Anything that is not one of the two literals is also `manual`, for the same
 * reason: the rules constrain the field, but a reader that trusts the server
 * to have been deployed first is a reader that can be surprised.
 */
export function readSleepSource(data: unknown): SleepSource {
  return (data as { source?: unknown } | null | undefined)?.source === 'import'
    ? 'import'
    : 'manual';
}

/**
 * Water in fl oz from a `dailyWater/{dateKey}` doc, or null when the doc holds
 * neither field.
 *
 * The legacy `ml` branch is rounded to whole fl oz, because that is what the
 * daily-metrics UI has always shown and a 16.907 in the water row is noise.
 * Pass `{ exact: true }` for the Health importer, which diffs its result
 * against HealthKit/Health Connect samples: a rounded value there reads as a
 * changed measurement and re-writes the day on every import.
 */
export function readWaterFlOz(data: unknown, opts?: { exact?: boolean }): number | null {
  const d = data as { flOz?: unknown; ml?: unknown } | null | undefined;
  const flOz = num(d?.flOz);
  if (flOz != null) return flOz;
  const ml = num(d?.ml);
  if (ml == null) return null;
  const converted = ml / ML_PER_FL_OZ;
  return opts?.exact ? converted : Math.round(converted);
}

/** Steps + active energy from a `dailyActivity/{dateKey}` doc. Fields the doc
 *  does not carry come back `undefined` rather than 0 — a day with no steps
 *  recorded is not a day with zero steps. */
export function readActivity(data: unknown): DailyActivity {
  const d = data as
    | { steps?: unknown; activeKcal?: unknown; distanceM?: unknown; source?: unknown; updatedAt?: unknown; tz?: unknown }
    | null
    | undefined;
  const out: DailyActivity = {
    steps: num(d?.steps) ?? undefined,
    activeKcal: num(d?.activeKcal) ?? undefined,
  };
  // The 2026-11-06 fields are added only when present, so a doc without them
  // reads exactly as it always did (two keys) — equality checks downstream
  // compare these objects.
  const distanceM = num(d?.distanceM);
  if (distanceM != null) out.distanceM = distanceM;
  if (typeof d?.source === 'string' && (ACTIVITY_SOURCES as readonly string[]).includes(d.source)) out.source = d.source as ActivitySource;
  const at = d?.updatedAt as { toDate?: () => Date } | Date | undefined;
  const when = at instanceof Date ? at : typeof at?.toDate === 'function' ? at.toDate() : undefined;
  if (when && !Number.isNaN(when.getTime())) out.updatedAt = when;
  if (typeof d?.tz === 'string' && d.tz) out.tz = d.tz;
  return out;
}

/** A clock time "HH:MM" (24 h), as `dailySleep.bedtime` / `wakeTime` store
 *  it (Program v2, 2026-10-11; both optional, both the user's own entry). */
export const CLOCK_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Bedtime or wake time from a `dailySleep/{dateKey}` doc; undefined when
 *  absent or not a clock time. */
export function readSleepClock(data: unknown, field: 'bedtime' | 'wakeTime'): string | undefined {
  const v = (data as Record<string, unknown> | null | undefined)?.[field];
  return typeof v === 'string' && CLOCK_TIME.test(v) ? v : undefined;
}

/**
 * "7:05" / "0705" / "23:05" → "07:05" / "07:05" / "23:05", and a 12-hour time
 * in any of the app's locales — "11:30 PM", "11:30pm", "11 pm", "11:30 p. m."
 * (es-PR), "12:15 a.m." → "23:30" / "23:30" / "23:00" / "23:30" / "00:15" —
 * because the sleep sheet shows times in the locale's own clock (S25 LOG-2)
 * and must read back what it shows. Anything else → undefined.
 */
export function normalizeClockTime(input: string): string | undefined {
  const raw = input.trim().toLowerCase().replace(/ | /g, ' ');
  const twelve = raw.match(/^(\d{1,2})(?::?(\d{2}))?\s*([ap])\.?\s*m?\.?$/);
  if (twelve) {
    const h = Number(twelve[1]);
    if (h < 1 || h > 12) return undefined;
    const h24 = (h % 12) + (twelve[3] === 'p' ? 12 : 0);
    const t = `${String(h24).padStart(2, '0')}:${twelve[2] ?? '00'}`;
    return CLOCK_TIME.test(t) ? t : undefined;
  }
  const m = raw.match(/^(\d{1,2})(?::?(\d{2}))$/);
  if (!m) return undefined;
  const t = `${m[1].padStart(2, '0')}:${m[2]}`;
  return CLOCK_TIME.test(t) ? t : undefined;
}
