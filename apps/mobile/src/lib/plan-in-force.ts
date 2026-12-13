import {
  dayBoundaryOf,
  dayKeyAt,
  displayKcalRange,
  homePlanOf,
  nutritionWindowToday,
  parseYmd,
  proteinFirstForDay,
  type ProteinFirstProfile,
} from '@macrolog/core';
import type { Locale } from '@/i18n';
import { formatDate, formatNumber } from '@/lib/date-format';

/**
 * The home plan's nutrition window when it covers today, in the figures
 * every Settings page shows (UX r2: Settings' row, Daily targets and
 * Advanced said the usual 2,331 kcal / 145 g while Today ran on the plan's
 * 2,050–2,300 kcal / 165 g). One reading, so the three pages cannot drift
 * from each other or from Today (`proteinFirstForDay` is Today's own).
 *
 * Display only: the usual targets are untouched and come back when the plan
 * ends. ADR-0024's seed-only multiplier is not involved — nothing here feeds
 * an estimate.
 */
export interface PlanInForce {
  /** The window's last day, short and localised ("Feb 10"). */
  until: string;
  /** The range as Today prints it (`displayKcalRange`). */
  kcalMin: number;
  kcalMax: number;
  /** Protein the plan counts to, g (its own, or the usual one). */
  protein: number;
  /** The plan's protein minimum, g, or null. */
  floor: number | null;
  /** The plan's 7-day guide, kcal, or null. */
  guide: number | null;
}

export function planInForceToday(
  profile: unknown,
  targets: { calorieTarget: number; proteinTarget: number; proteinMinTarget?: number | null } | null | undefined,
  locale: Locale,
  now: Date = new Date(),
): PlanInForce | null {
  if (!targets) return null;
  const p = profile as (ProteinFirstProfile & { dayBoundary?: unknown }) | null;
  const todayKey = dayKeyAt(now, dayBoundaryOf(p as Parameters<typeof dayBoundaryOf>[0]));
  const pf = proteinFirstForDay(p, todayKey, {
    calorieTarget: targets.calorieTarget,
    proteinTarget: targets.proteinTarget,
    proteinMin: targets.proteinMinTarget,
  });
  if (pf?.source !== 'plan') return null;
  const w = nutritionWindowToday(homePlanOf(p as { homePlan?: unknown } | null), todayKey);
  if (!w) return null;
  const range = displayKcalRange(pf);
  return {
    until: formatDate(parseYmd(w.to), locale, { month: 'short', day: 'numeric' }),
    kcalMin: range.min,
    kcalMax: range.max,
    protein: pf.proteinTarget,
    floor: pf.proteinFloor,
    guide: pf.weeklyAvgMax ?? null,
  };
}

/** "2,050–2,300" for a plan's range, or one number when it has collapsed. */
export function planRangeText(plan: Pick<PlanInForce, 'kcalMin' | 'kcalMax'>, locale: Locale): string {
  return plan.kcalMin < plan.kcalMax
    ? `${formatNumber(plan.kcalMin, locale)}–${formatNumber(plan.kcalMax, locale)}`
    : formatNumber(plan.kcalMax, locale);
}
