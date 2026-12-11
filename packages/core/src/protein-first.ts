/**
 * Protein-first mode (2026-11-20).
 *
 * The day read the other way round: protein is the headline, calories are a
 * RANGE to land inside, and nothing grades a deficit. Two people asked for it
 * in the same week — someone eating little by appetite (a GLP-1 medication),
 * for whom the risk is too little protein and too few calories, never too
 * many; and the owner on a trip with no kitchen, where a calorie figure is an
 * estimate and only protein is worth steering by.
 *
 * Three things turn it on, the dated plan window winning:
 *
 * - a `homePlan.nutrition` window covering today (owner-data; its own protein
 *   target, floor and calorie range);
 * - a trip covering today (`travel.ts`, S25 r13 VAC-1): the trip card already
 *   says "protein first, calories are a guess", so the hero must too. A trip
 *   carries no calorie range of its own, so it reads like the setting;
 * - the profile's `proteinFirst` setting — the range then runs from the
 *   calorie safety minimum (`calorieFloor`) to the day's calorie target, and
 *   the protein floor is the 1.6 g/kg muscle-retention minimum.
 *
 * Presentation only: no target, no maintenance estimate and no stored number
 * changes. Pure; no I/O, no clock.
 */
import { type HomePlanNutrition, homePlanOf, nutritionWindowToday } from './home-plan';
import { addDays, calendarDateKey, parseYmd } from './date';
import { calorieFloor } from './tdee';
import { activeTravel, travelPeriodsOf } from './travel';

export interface ProteinFirstView {
  /** Why it is on: a dated plan window, a trip, or the profile's setting. */
  source: 'plan' | 'trip' | 'setting';
  /** Protein to aim for, g. */
  proteinTarget: number;
  /** The least that still counts as a good day, g. Null when there is none
   *  below the target. */
  proteinFloor: number | null;
  /** The calorie range. `kcalMin === kcalMax` when the minimum has reached the
   *  target: then it is one number, shown as one. */
  kcalMin: number;
  kcalMax: number;
  note?: string;
  /** The plan's 7-day average guide, kcal (`HomePlanNutrition.weeklyAvgMax`). */
  weeklyAvgMax?: number;
  /** A plan window that sets its own protein target (S25 r19 V18-2): Trends
   *  then says the plan's target is not the usual one. Absent = the usual. */
  ownTarget?: boolean;
}

export interface ProteinFirstInput {
  /** The plan window covering today (`nutritionWindowToday`), or null. */
  window: HomePlanNutrition | null;
  /** The profile's setting. */
  enabled: boolean;
  /** A trip covers the day: on like the setting, labelled `trip`. */
  trip?: boolean;
  /** Today's targets, as Today already shows them. */
  calorieTarget: number;
  proteinTarget: number;
  /** The calorie safety minimum (`calorieFloor(profile)`). */
  calorieFloor: number;
  /** The 1.6 g/kg minimum (`TargetsResult.proteinMinTarget`), when known. */
  proteinMin?: number | null;
}

/** The token a plan window's note writes where Today's measured maintenance
 *  goes (owner, 2026-12-09: the note quoted "the app measured 2,287" while the
 *  Maintenance line under it read 2,199). */
export const MAINTENANCE_TOKEN = '{maintenance}';

/** A plan note as Today shows it: the token becomes the same number the
 *  Maintenance line shows (already formatted), or a dash before there is one. */
export function planNoteText(note: string, maintenance: string | null): string {
  return note.split(MAINTENANCE_TOKEN).join(maintenance ?? '—');
}

/** The protein-first view for today, or null when the mode is off or the
 *  targets are not known yet (nothing honest to show). */
export function proteinFirstView(input: ProteinFirstInput): ProteinFirstView | null {
  const w = input.window;
  if (w) {
    const target = w.proteinTarget ?? input.proteinTarget;
    if (!(target > 0)) return null;
    return {
      source: 'plan',
      proteinTarget: target,
      proteinFloor: w.proteinFloor != null && w.proteinFloor < target ? w.proteinFloor : null,
      kcalMin: w.kcalMin,
      kcalMax: w.kcalMax,
      ...(w.note ? { note: w.note } : {}),
      ...(w.weeklyAvgMax != null ? { weeklyAvgMax: w.weeklyAvgMax } : {}),
      ...(w.proteinTarget != null ? { ownTarget: true } : {}),
    };
  }
  if (!input.enabled && !input.trip) return null;
  if (!(input.proteinTarget > 0) || !(input.calorieTarget > 0)) return null;
  const max = Math.round(input.calorieTarget);
  const min = Math.min(Math.round(input.calorieFloor), max);
  const floor = input.proteinMin != null && input.proteinMin > 0 ? Math.round(input.proteinMin) : null;
  return {
    source: input.trip ? 'trip' : 'setting',
    proteinTarget: Math.round(input.proteinTarget),
    proteinFloor: floor != null && floor < Math.round(input.proteinTarget) ? floor : null,
    kcalMin: min > 0 ? min : max,
    kcalMax: max,
  };
}

/** The profile fields {@link proteinFirstForDay} reads. */
export type ProteinFirstProfile = { homePlan?: unknown; proteinFirst?: boolean; calorieFloor?: number; travelPeriods?: unknown };

/**
 * Whether a day reads protein first for this profile, and with which numbers.
 *
 * The one place the three triggers are read off a profile. Today's hero was its
 * only caller until 2026-11-20, and assembled the inputs itself; Trends and
 * the home-screen widget read the same day, so the assembly lives here — a
 * surface cannot now disagree with the hero about whether the mode is on.
 */
export function proteinFirstForDay(
  profile: ProteinFirstProfile | null | undefined,
  day: string,
  targets: { calorieTarget: number; proteinTarget: number; proteinMin?: number | null },
): ProteinFirstView | null {
  return proteinFirstView({
    window: nutritionWindowToday(homePlanOf(profile ?? null), day),
    enabled: profile?.proteinFirst === true,
    trip: activeTravel(day, travelPeriodsOf(profile ?? null)) != null,
    calorieTarget: targets.calorieTarget || 0,
    proteinTarget: targets.proteinTarget || 0,
    calorieFloor: calorieFloor(profile ?? null),
    proteinMin: targets.proteinMin,
  });
}

/**
 * The range as it is PRINTED (S25 r15 N6): "1,500–2,300", not "1,500–2,329".
 * The low end rounds to the nearest 50, the high end rounds DOWN to a 50, so
 * the printed top never promises more than the real one. Display only: the
 * ring, the band state and everything stored keep the exact numbers.
 *
 * A range narrower than the step would print as "2,300–2,300"; it then
 * rounds to 10, and failing that to whole calories, so a real range always
 * prints as two numbers (S25 r16).
 */
export function displayKcalRange(view: Pick<ProteinFirstView, 'kcalMin' | 'kcalMax'>): { min: number; max: number } {
  let shown = { min: 0, max: 0 };
  for (const step of [50, 10, 1]) {
    const max = Math.floor(view.kcalMax / step) * step;
    const min = Math.min(Math.round(view.kcalMin / step) * step, max);
    shown = { min, max };
    if (min < max || !(view.kcalMin < view.kcalMax)) break;
  }
  return shown;
}

/** Where today's calories sit against the range. */
export type CalorieRangeState = 'below' | 'in' | 'above';

export function calorieRangeState(kcal: number, view: Pick<ProteinFirstView, 'kcalMin' | 'kcalMax'>): CalorieRangeState {
  if (kcal < view.kcalMin) return 'below';
  return kcal > view.kcalMax ? 'above' : 'in';
}

/** Where today's protein sits: under the floor, between floor and target, or
 *  at the target. With no floor, `floor` never happens. */
export type ProteinState = 'under-floor' | 'floor' | 'target';

export function proteinState(grams: number, view: Pick<ProteinFirstView, 'proteinTarget' | 'proteinFloor'>): ProteinState {
  if (grams >= view.proteinTarget) return 'target';
  return view.proteinFloor != null && grams >= view.proteinFloor ? 'floor' : 'under-floor';
}

/**
 * The average intake of the logged days among the `days` finished days before
 * `today` (owner, 2026-12-11: "judged on weekly average"). A day with no
 * calories logged is left out, not counted as zero. Intake only: steps and
 * active energy never enter it. Null when none of those days is logged.
 */
export function trailingKcalAverage(
  logs: ReadonlyArray<{ date: Date; calories: number }>,
  dayKeyOf: (at: Date) => string,
  today: string,
  days = 7,
): { avg: number; days: number } | null {
  const from = calendarDateKey(addDays(parseYmd(today), -days));
  const byDay = new Map<string, number>();
  for (const l of logs) {
    if (!(l.calories > 0)) continue;
    const key = dayKeyOf(l.date);
    if (key < from || key >= today) continue;
    byDay.set(key, (byDay.get(key) ?? 0) + l.calories);
  }
  if (byDay.size === 0) return null;
  let sum = 0;
  for (const v of byDay.values()) sum += v;
  return { avg: Math.round(sum / byDay.size), days: byDay.size };
}
