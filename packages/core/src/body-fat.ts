/**
 * U.S. Navy body-fat estimate. Pure and dependency-free: the circumference
 * formula and all its guards live here, so this one function is the whole
 * test surface. Shared by the Angular PWA and the Expo app (ADR-0012).
 *
 * Inputs are inches (the app stores measurements + height in inches). The
 * estimate is a rough field method — accurate to ~3–4% vs a DEXA scan —
 * so callers should frame it as an estimate, never a clinical number.
 */
import { MIDNIGHT, dayKeyAt, type DayBoundary } from './day-boundary';
import type { BodyFatMethod, Sex } from './types';

/** Plausible body-fat band; results outside it mean bad inputs, so we
 *  clamp rather than show a -5% or 80% figure. */
const MIN_BF = 2;
const MAX_BF = 60;

/**
 * Estimate body-fat percentage from tape measurements via the U.S. Navy
 * formula. Returns null when a required input is missing or non-positive,
 * or when the log argument would be ≤ 0 (e.g. neck ≥ waist) — i.e. when
 * there's nothing trustworthy to show. Result is clamped to a plausible
 * band and rounded to 0.1%.
 *
 * Male needs `waist`, `neck`, `heightIn`; female additionally needs `hip`.
 * All in inches.
 */
export function navyBodyFat(
  sex: Sex,
  heightIn: number,
  waistIn: number,
  neckIn: number,
  hipIn?: number,
): number | null {
  if (!(heightIn > 0) || !(waistIn > 0) || !(neckIn > 0)) return null;

  let pct: number;
  if (sex === 'female') {
    if (!(hipIn != null && hipIn > 0)) return null;
    const girth = waistIn + hipIn - neckIn;
    if (girth <= 0) return null;
    pct = 163.205 * Math.log10(girth) - 97.684 * Math.log10(heightIn) - 78.387;
  } else {
    const girth = waistIn - neckIn;
    if (girth <= 0) return null;
    pct = 86.01 * Math.log10(girth) - 70.041 * Math.log10(heightIn) + 36.76;
  }

  const clamped = Math.min(MAX_BF, Math.max(MIN_BF, pct));
  return Math.round(clamped * 10) / 10;
}

/** The subset of a Measurement the Navy formula reads (inches). */
export interface BodyFatMeasurement {
  waist?: number | null;
  neck?: number | null;
  hip?: number | null;
}

/**
 * Most recent body-fat estimate across a **newest-first** measurement list:
 * the first measurement that carries the inputs the Navy formula needs (waist
 * + neck, plus hip for female) and yields a valid result. Returns null when
 * profile inputs are missing or no measurement qualifies.
 *
 * This differs from estimating off only the single newest measurement: a later
 * partial measurement (e.g. a bicep-only entry) must not hide the last
 * body-fat you actually have the tape numbers for.
 */
export function latestNavyBodyFat(
  measurements: readonly BodyFatMeasurement[],
  sex: Sex | null | undefined,
  heightIn: number | null | undefined,
): number | null {
  if (!sex || !(heightIn != null && heightIn > 0)) return null;
  for (const m of measurements) {
    if (m.waist == null || m.neck == null) continue;
    const bf = navyBodyFat(sex, heightIn, m.waist, m.neck, m.hip ?? undefined);
    if (bf != null) return bf;
  }
  return null;
}

/** A tape input the Navy formula needs. */
export type BodyFatInput = 'waist' | 'neck' | 'hip';

/**
 * Which tape inputs are still missing before a body-fat estimate is possible.
 * Empty array = the formula can run.
 *
 * This exists because the UI could not tell a user what to do. Both apps
 * collapsed every failure into one message — "Add a waist + neck measurement"
 * — which is *wrong for women*: {@link navyBodyFat} additionally requires
 * `hip`, so a female user could add exactly what she was told, get no
 * estimate, and be shown the same instruction again with nothing to act on.
 * The requirement was documented in the intro copy and absent from the one
 * message shown at the moment it fails.
 *
 * Checked against the newest measurement that carries ANY tape input, matching
 * {@link latestNavyBodyFat}'s tolerance for a later partial (bicep-only) row.
 */
export function missingBodyFatInputs(
  measurements: readonly BodyFatMeasurement[],
  sex: Sex | null | undefined,
): BodyFatInput[] {
  const needed: BodyFatInput[] = sex === 'female'
    ? ['waist', 'neck', 'hip']
    : ['waist', 'neck'];
  const withTape = measurements.find(
    (m) => m.waist != null || m.neck != null || m.hip != null,
  );
  if (!withTape) return needed;
  return needed.filter((k) => withTape[k] == null);
}

/** What the Body tab's body-fat card shows. */
export type BodyFatShown =
  | { source: 'measured'; pct: number; method: BodyFatMethod; date: Date }
  | {
      source: 'navy';
      pct: number;
      /** The day whose tapes gave `pct` (S25 r2 TB-7: the card named no date). */
      dateKey?: string;
      /** The OLDEST day with a Navy estimate, when it is an earlier day — what
       *  the card's "since" change is measured from. */
      since?: { dateKey: string; pct: number } | null;
    };

/**
 * The body fat to show: a MEASURED value (DXA, or another method — ADR-0043)
 * when it is at least as recent, by day, as the newest day whose tapes yield a
 * Navy estimate; otherwise that estimate. A scan someone just entered must not
 * sit under a tape number from the same week, and a weekly tape after an old
 * scan must not be hidden by it. Same day → the measured value. It needs no
 * sex/height, so a missing profile cannot hide it. Rounded to 0.1, like the
 * estimate.
 *
 * Read per DAY, the way the estimator reads them (`compositionPoints`): a
 * day's tapes combine per field (median), so a hip saved on its own row still
 * completes a woman's set, and on a day with both, DXA beats another method.
 */
export function bodyFatToShow(
  measurements: readonly (BodyFatMeasurement & { date: Date; bodyFatPct?: number | null; bodyFatMethod?: BodyFatMethod | null })[],
  sex: Sex | null | undefined,
  heightIn: number | null | undefined,
  boundary: DayBoundary = MIDNIGHT,
): BodyFatShown | null {
  type Row = (typeof measurements)[number];
  const byDay = new Map<string, Row[]>();
  for (const m of measurements) {
    const key = dayKeyAt(m.date, boundary);
    const list = byDay.get(key);
    if (list) list.push(m);
    else byDay.set(key, [m]);
  }
  const days = [...byDay.keys()].sort().reverse();
  const newestFirst = (rows: Row[]) => [...rows].sort((a, b) => b.date.getTime() - a.date.getTime());

  let measured: { key: string; pct: number; method: BodyFatMethod; date: Date } | null = null;
  for (const key of days) {
    const rows = byDay.get(key)!;
    for (const method of ['dxa', 'other'] as const) {
      const hits = newestFirst(rows.filter((r) => r.bodyFatMethod === method && r.bodyFatPct != null));
      if (hits.length) {
        measured = { key, pct: median(hits.map((r) => r.bodyFatPct!)), method, date: hits[0].date };
        break;
      }
    }
    if (measured) break;
  }

  let navy: { key: string; pct: number } | null = null;
  let oldest: { key: string; pct: number } | null = null;
  if (sex && heightIn != null && heightIn > 0) {
    for (const key of days) {
      const pct = navyForDay(byDay.get(key)!, sex, heightIn);
      if (pct != null) {
        navy = { key, pct };
        break;
      }
    }
    for (const key of [...days].reverse()) {
      const pct = navyForDay(byDay.get(key)!, sex, heightIn);
      if (pct != null) {
        oldest = { key, pct };
        break;
      }
    }
  }

  if (measured && (!navy || measured.key >= navy.key)) {
    return { source: 'measured', pct: Math.round(measured.pct * 10) / 10, method: measured.method, date: measured.date };
  }
  return navy
    ? {
        source: 'navy',
        pct: navy.pct,
        dateKey: navy.key,
        since: oldest && oldest.key < navy.key ? { dateKey: oldest.key, pct: oldest.pct } : null,
      }
    : null;
}

/** One day's Navy estimate: each tape field is the day's median, so a hip
 *  saved on its own row still completes a woman's set. */
function navyForDay(
  rows: readonly BodyFatMeasurement[],
  sex: Sex,
  heightIn: number,
): number | null {
  const field = (k: BodyFatInput) => {
    const vals = rows.map((r) => r[k]).filter((v): v is number => v != null);
    return vals.length ? median(vals) : undefined;
  };
  const waist = field('waist');
  const neck = field('neck');
  if (waist == null || neck == null) return null;
  return navyBodyFat(sex, heightIn, waist, neck, field('hip'));
}

function median(values: readonly number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
