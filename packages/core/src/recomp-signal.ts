/**
 * The recomposition signal (ADR-0043 Phase 4): is the scale and the waist
 * telling the same story? Two slopes and a fixed classification — no energy
 * model, no densities.
 *
 * - Weight: least squares over the RAW weigh-ins of the last
 *   {@link RECOMP_WEIGHT_DAYS} days (`weightSlopeLbPerWeek`, the line the Body
 *   tab's trend weight already comes from). The brief asked for "OLS on the
 *   7-day average"; no such series exists in this app, and OLS on raw daily
 *   points has the same expected slope without the moving average's
 *   end-effects (ADR-0043).
 * - Waist: least squares over the tapes of the last {@link RECOMP_WAIST_DAYS}
 *   days, one value per day (median of that day's readings), as in/4 weeks.
 *   Needs ≥ {@link RECOMP_MIN_TAPES} tapes.
 *
 * The waist slope also carries its standard error from the tape reading error
 * (σ 0.25 in). Its thresholds (±0.125 in / 4 weeks) sit BELOW one reading's
 * σ, so with three tapes a single quarter-inch reading decides the class.
 * `waistWithinNoise` says so, and the card says it in words; the class itself
 * follows the brief's table, with one gate (owner, 2026-12-09):
 *
 * - **"Gaining, including fat" needs two tapes in a row, not one.** The table's
 *   `gaining_fat` stands only when the last TWO tape days each read the waist
 *   â‰¥ {@link RECOMP_FAT_WAIST_RISE_IN} above the tape before them, AND the
 *   weight slope over the last {@link RECOMP_FAT_WEIGHT_DAYS} days is up (â‰¥ the
 *   stable band). Otherwise it is `within_noise`. A single tape never
 *   triggers it: the first weeks of a recomp put 1â€“2 lb of stored carbohydrate
 *   and food volume on the scale, and one tape on top of that read as fat.
 */
import { TAPE_SD_IN } from './composition-maintenance';
import { dayNumber, tapeDays } from './body-composition';
import { MIDNIGHT, dayKeyAt, type DayBoundary } from './day-boundary';
import type { Measurement } from './types';
import { weightSlopeLbPerWeek } from './weight-projection';

export const RECOMP_WEIGHT_DAYS = 28;
export const RECOMP_WAIST_DAYS = 42;
export const RECOMP_MIN_TAPES = 3;
/** |weight slope| at or under this is "stable", lb/week. */
export const RECOMP_WEIGHT_STABLE_LB_PER_WEEK = 0.25;
/** Waist slope magnitude that counts as a move, inches per 4 weeks. */
export const RECOMP_WAIST_IN_PER_4WK = 0.125;
/** "Gaining, including fat": the waist rise each of the last two tapes must
 *  show over the tape before them, inches. */
export const RECOMP_FAT_WAIST_RISE_IN = 0.5;
/** "Gaining, including fat": the weight trend window that must be up, days. */
export const RECOMP_FAT_WEIGHT_DAYS = 14;

export type RecompClass =
  | 'recomp'
  | 'fat_loss'
  | 'scale_loss_waist_flat'
  | 'gaining_fat'
  | 'gaining_waist_stable'
  /** The table said gaining fat, but the two-tape gate did not confirm it. */
  | 'within_noise'
  | 'no_signal';

export type RecompSignal =
  | { status: 'insufficient'; reason: 'weight' | 'tapes'; tapes: number }
  | {
      status: 'ok';
      cls: RecompClass;
      weightLbPerWeek: number;
      waistInPer4Wk: number;
      /** 1σ of the waist slope from reading error alone, in/4 weeks. */
      waistSeInPer4Wk: number;
      /** The waist interval the card prints (slope ± 1 SE) reaches zero — the
       *  move cannot be told from tape noise. {@link waistIntervalExcludesZero}. */
      waistWithinNoise: boolean;
      tapes: number;
    };

function shiftKey(key: string, days: number): string {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/**
 * Does the waist interval the card prints — `slope ± se`, the "−0.24 ± 0.34"
 * beside the headline — leave zero out? Only then may a headline that rests
 * on the waist MOVING state it outright; an interval that touches or crosses
 * zero gets the "Possible …" wording. Gated on the printed interval, not a
 * wider one, so the headline and the number under it can never disagree.
 */
export function waistIntervalExcludesZero(waistInPer4Wk: number, waistSeInPer4Wk: number): boolean {
  return Number.isFinite(waistInPer4Wk) && Number.isFinite(waistSeInPer4Wk) && Math.abs(waistInPer4Wk) > waistSeInPer4Wk;
}

/** The brief's table, in its order — the first matching row wins. */
export function classifyRecomp(weightLbPerWeek: number, waistInPer4Wk: number): RecompClass {
  const W = RECOMP_WEIGHT_STABLE_LB_PER_WEEK;
  const T = RECOMP_WAIST_IN_PER_4WK;
  const waistFlat = Math.abs(waistInPer4Wk) <= T;
  if (Math.abs(weightLbPerWeek) <= W && waistInPer4Wk <= -T) return 'recomp';
  if (weightLbPerWeek <= -W && waistInPer4Wk <= -T) return 'fat_loss';
  if (weightLbPerWeek <= -W && waistFlat) return 'scale_loss_waist_flat';
  if (weightLbPerWeek >= W && waistInPer4Wk >= T) return 'gaining_fat';
  if (weightLbPerWeek >= W && waistFlat) return 'gaining_waist_stable';
  return 'no_signal';
}

/**
 * The gate on `gaining_fat`: the last two tape days both read the waist at
 * least {@link RECOMP_FAT_WAIST_RISE_IN} above the tape before them (tapes
 * oldest first, one per day), and the 14-day weight slope is up.
 */
export function gainingFatConfirmed(tapesOldestFirst: readonly number[], weight14LbPerWeek: number | null): boolean {
  const n = tapesOldestFirst.length;
  if (n < 3 || weight14LbPerWeek == null || weight14LbPerWeek < RECOMP_WEIGHT_STABLE_LB_PER_WEEK) return false;
  const ref = tapesOldestFirst[n - 3];
  // Rounded to 0.01 in: 31.8 âˆ’ 31.3 is 0.4999â€¦ in floating point.
  const rise = (v: number) => Math.round((v - ref) * 100) / 100;
  return rise(tapesOldestFirst[n - 2]) >= RECOMP_FAT_WAIST_RISE_IN && rise(tapesOldestFirst[n - 1]) >= RECOMP_FAT_WAIST_RISE_IN;
}

export function recompSignal(input: {
  dailyWeights: Readonly<Record<string, number>>;
  measurements: readonly Measurement[];
  boundary?: DayBoundary;
  now?: Date;
}): RecompSignal {
  const boundary = input.boundary ?? MIDNIGHT;
  const todayKey = dayKeyAt(input.now ?? new Date(), boundary);

  // A tape is `tapeDays`' tape — the same per-day, median-of-readings unit the
  // Navy points are built from — that carries a waist, in the last 42 days.
  const tapes = tapeDays(input.measurements, boundary, {
    fromKey: shiftKey(todayKey, -RECOMP_WAIST_DAYS),
    toKey: todayKey,
  }).flatMap((t) => (t.waistIn != null ? [{ x: dayNumber(t.dateKey), y: t.waistIn }] : []));
  if (tapes.length < RECOMP_MIN_TAPES) return { status: 'insufficient', reason: 'tapes', tapes: tapes.length };

  const weightFrom = shiftKey(todayKey, -RECOMP_WEIGHT_DAYS);
  const weighIns = Object.entries(input.dailyWeights)
    .filter(([k, w]) => k >= weightFrom && k <= todayKey && w > 0)
    .map(([dateKey, weightLb]) => ({ dateKey, weightLb }));
  const weightLbPerWeek = weightSlopeLbPerWeek(weighIns);
  if (weightLbPerWeek == null) return { status: 'insufficient', reason: 'weight', tapes: tapes.length };

  const mx = tapes.reduce((a, p) => a + p.x, 0) / tapes.length;
  const my = tapes.reduce((a, p) => a + p.y, 0) / tapes.length;
  let sxy = 0;
  let sxx = 0;
  for (const p of tapes) {
    sxy += (p.x - mx) * (p.y - my);
    sxx += (p.x - mx) ** 2;
  }
  if (sxx === 0) return { status: 'insufficient', reason: 'tapes', tapes: tapes.length };
  const waistInPer4Wk = (sxy / sxx) * 28;
  const waistSeInPer4Wk = (TAPE_SD_IN.waist / Math.sqrt(sxx)) * 28;

  let cls = classifyRecomp(weightLbPerWeek, waistInPer4Wk);
  if (cls === 'gaining_fat') {
    const from14 = shiftKey(todayKey, -RECOMP_FAT_WEIGHT_DAYS);
    const weight14 = weightSlopeLbPerWeek(weighIns.filter((p) => p.dateKey >= from14));
    const ordered = [...tapes].sort((a, b) => a.x - b.x).map((p) => p.y);
    if (!gainingFatConfirmed(ordered, weight14)) cls = 'within_noise';
  }

  return {
    status: 'ok',
    cls,
    weightLbPerWeek,
    waistInPer4Wk,
    waistSeInPer4Wk,
    waistWithinNoise: !waistIntervalExcludesZero(waistInPer4Wk, waistSeInPer4Wk),
    tapes: tapes.length,
  };
}
