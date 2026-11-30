/**
 * The "maintenance" line for Today — the one number that answers *am I above
 * or below my own burn today*, as opposed to above or below my target.
 *
 * ## Why this is a separate thing from the target
 *
 * Ignia already shows maintenance as the hero on Trends, which is the detail
 * screen. What it never showed was the number on the screen people actually
 * open. That is the shape the category settled on: MacroFactor puts an
 * Expenditure widget on the dashboard and opens a dedicated Expenditure screen
 * when you tap it, and pairs it with an Energy Balance widget that reads intake
 * against expenditure rather than against the target. Ignia had the detail half
 * and was missing the dashboard half.
 *
 * The distinction matters because a target can be clamped by a floor while
 * maintenance is not: a user whose floor sits above their measured burn is at
 * their target and at maintenance simultaneously, losing nothing, with no
 * screen saying so.
 *
 * ## No math is invented here
 *
 * Every number below already existed — `calculateTdee` produced the
 * maintenance figure and the day summary produced the intake. This module only
 * decides *whether it is honest to show them together*, which is a rule worth
 * having in one place rather than in two view layers.
 */
import { calculateTdee, type TdeeResult } from './tdee';
import type { TravelHold } from './travel';
import type { MaintenanceDisplay } from './maintenance-display';
import type { Profile } from './types';
import { toProfileFields } from './targets';
import { MIDNIGHT, type DayBoundary } from './day-boundary';

export interface MaintenanceView {
  /** Measured maintenance (kcal/day). */
  maintenance: number;
  /** Today's consumed kcal. */
  consumed: number;
  /**
   * `consumed - maintenance` — negative is a deficit, positive a surplus — or
   * **null before anything has been logged today**.
   *
   * Null rather than the arithmetic answer because the arithmetic answer is
   * useless: at 8am it reads "2,143 under your burn", which is true, says
   * nothing, and would greet the user every single morning. Caught by looking
   * at the rendered screen rather than at the function. The maintenance figure
   * still shows — that part is worth seeing on an empty day.
   */
  delta: number | null;
  /**
   * Whether the estimate met the logging-completeness bar. False does NOT mean
   * hide it — it means present it softly. The number is still derived from this
   * user's own data; it is just built on a patchier record.
   */
  reliable: boolean;
  /** Logged days the estimate was built from, and the calendar span they are
   *  spread across. Present so an unreliable reading can say WHY it is rough
   *  instead of just that it is: "28 of 49 days". Null when the TDEE result
   *  did not carry a completeness figure. */
  loggedDays: number | null;
  /** Of those, the days carrying FOOD. Lower than {@link loggedDays} whenever
   *  the window holds a weigh-in-only or workout-only day — a finished workout
   *  writes `WORKOUT_MARKER_KCAL = 0`, which is a row but not a meal, and the
   *  intake maths filters it straight back out with `calories > 0`. The caveat
   *  names this when the two differ, because "42 of 63 days logged" reads as
   *  42 days of intake evidence when there may only be 38. */
  intakeDays: number | null;
  spanDays: number | null;
  /**
   * Weigh-ins the estimate threw away as implausible, or null when the TDEE
   * result did not report a count.
   *
   * Surfaced because a non-zero count is the one warning that fires while
   * everything else looks fine. Measured: a two-week break with a real 4 lb
   * gain makes the robust guard discard **all seven** post-break weigh-ins —
   * the step looks exactly like seven bad readings against a window that is
   * mostly the old plateau — and the result still reports `reliable: true`.
   * The number was already computed and displayed nowhere.
   *
   * It does NOT mean the estimate is wrong. It means the estimate is not
   * describing the last three weeks, which is a different and more useful
   * thing to be able to say.
   */
  weighInsDropped: number | null;
  /**
   * True when the target derived from this maintenance figure was deliberately
   * held back — `confidence < 1`, so part of the estimate is the formula anchor
   * rather than this user's own measurement.
   *
   * Distinct from `reliable`, and the difference is the whole point of having
   * both. `reliable` says *the record behind this number is patchy*.
   * `provisional` says *and we therefore did not act on it at full strength*.
   * Until 2026-08-19 only the first was true: the app said the estimate was
   * rough and then shipped the rough number as the day's food anyway.
   */
  provisional: boolean;
  /** 0..1. How much of the estimate is this user's own data; the remainder is
   *  the formula anchor. 1 ⇒ nothing was held back. */
  confidence: number;
  /**
   * True when the estimate's 95% interval is too wide to treat as a fresh
   * measurement, even after the window widened to look at more days.
   *
   * Stronger than {@link reliable} and than {@link provisional}, and it
   * subsumes both: those describe how patchy the RECORD is, this describes how
   * wide the ANSWER is. An account can log every single day and still land here
   * if the scale is noisy enough, which is why completeness could never have
   * caught it — `confidence` read 0.957 on the account that reported 2,509 off
   * an interval of 1,775..3,242.
   */
  holding: boolean;
  /** A trip holds the number (`travel.ts`): "held for travel", or "rebuilding
   *  after travel (n of 14)". Absent when the number is the live fit. */
  travelHold?: TravelHold;
  /** The 95% range around {@link maintenance}, when the display is on
   *  (`maintenance-display.ts`) and the run measured one. */
  range?: { low: number; high: number };
  /** Days with food in the fit, when the display is on. */
  validDays?: number;
}

/**
 * The maintenance line, or `null` when there is nothing honest to show.
 *
 * Gated on `source === 'measured'` on purpose. A `formula` figure is a
 * population average wearing this user's height and weight, and a `seed` figure
 * is the hardcoded 2,450 that stands in before there is any data at all.
 * Either would read on Today as *observed*, which is exactly the claim it
 * cannot support — and this app's whole pitch for the number is that it is
 * measured rather than assumed.
 *
 * `consumed` comes from the day summary; a day with nothing logged yet still
 * returns a view, because "0 against 1,870" is a true and useful statement at
 * 8am.
 */
export function maintenanceView(
  tdee: TdeeResult,
  consumedKcal: number,
  display?: MaintenanceDisplay | null,
): MaintenanceView | null {
  if (tdee.source !== 'measured' || tdee.trueTdee <= 0) return null;
  const consumed = Math.max(0, Math.round(consumedKcal));
  const maintenance = display?.displayed ?? tdee.trueTdee;
  return {
    maintenance,
    consumed,
    delta: consumed > 0 ? consumed - maintenance : null,
    // No `=== true` / `?? null` guards below: the early return above narrows
    // `tdee` to `MeasuredTdee`, where every one of these is REQUIRED. They were
    // defences against a shape that can no longer exist — a formula or seed
    // result reaching this line — and the compiler now rules that out instead.
    reliable: tdee.reliable,
    // The counts, not the percentage: "28 of 49 days" is something a user can
    // act on where "57%" is not.
    //
    // **What the gap does NOT do is drag the number down**, and this comment
    // used to say it did — which is where the Today card's copy came from.
    // Gaps lower `confidence`, and confidence blends the measured estimate
    // TOWARD the Mifflin anchor: `confidence * measured + (1 - confidence) *
    // anchor`. Whether that raises or lowers the figure depends entirely on
    // which side of the anchor the user sits. Measured on the owner's account
    // 2026-09-04: measured 2,350 -> trueTdee 2,358, so the damping pushed it
    // UP. The old copy was not merely vague, it was backwards for him.
    //
    // Note also that `windowDays` is CAPPED at MEASURED_WINDOW_DAYS, so the
    // numerator cannot grow past 42. A patchy record improves by the SPAN
    // shrinking, not by the count rising — "42 of 63" becomes "42 of 42".
    loggedDays: tdee.windowDays,
    intakeDays: tdee.intakeDays,
    spanDays: tdee.spanDays,
    weighInsDropped: tdee.outliersDropped,
    confidence: tdee.confidence,
    provisional: tdee.confidence < 1,
    // Still optional WITHIN measured mode — a run with no widening pass does
    // not compute it — and an absent state reads as NOT holding: a run that did
    // not measure the interval is not evidence that it was wide.
    holding: tdee.estimateState === 'holding',
    ...(tdee.travelHold ? { travelHold: tdee.travelHold } : {}),
    ...(display?.range ? { range: display.range } : {}),
    ...(display ? { validDays: display.validDays } : {}),
  };
}

/**
 * The ONE word every screen uses for how far to trust the maintenance number
 * (S25 TODAY-1 / TB-1).
 *
 * Until S25 three surfaces answered this with three different rules: Today's
 * hero said "Part formula for now" (`confidence < 1`), the card under it said
 * "Your measured maintenance is ready", and Trends' badge said MEASURED
 * (`source === 'measured'`) — about the same 2,731. Each was true by its own
 * test and together they contradicted each other. This is the shared test.
 *
 * - `estimate` — not measured at all (`formula` or `seed`), or no figure.
 * - `holding`  — measured, but the answer is too wide to move
 *                ({@link MaintenanceView.holding}); strongest, so it wins.
 * - `settling` — measured, but the record is patchy or part of the figure is
 *                still the profile anchor (`!reliable` or `confidence < 1`).
 * - `measured` — measured, at full strength.
 *
 * Takes either the TDEE result (Trends) or the view built from it (Today); the
 * result goes through {@link maintenanceView} in both cases, so the two cannot
 * drift apart.
 */
export type MaintenanceStatus = 'measured' | 'settling' | 'holding' | 'estimate';

/**
 * The FORMULA ESTIMATE of maintenance (kcal/day) for this profile as of `now`,
 * or null when the profile cannot produce one (S25 r2 TB-4).
 *
 * One term and one source for the number every screen calls the "formula
 * estimate": Mifflin-St Jeor x activity on the profile, exactly what
 * `calculateTdee` returns with no logs. Until S25 r2 Today said "Profile
 * estimate 2,691" (this, on today's weight) while Trends' dashed line said
 * "Formula estimate" ~2,760 (the same formula replayed on the weight of
 * each past day, `tdeeSeries`) — two names for one formula, and two numbers
 * a user could not reconcile. The dashed line's points are this function's
 * answer on their own day; a screen that needs TODAY's formula figure reads
 * it here rather than re-deriving it, and calls it "formula estimate".
 */
export function formulaMaintenance(
  profile: Profile | null | undefined,
  now: Date,
  boundary: DayBoundary = MIDNIGHT,
): number | null {
  const fields = toProfileFields(profile ?? null);
  if (!fields) return null;
  const r = calculateTdee([], fields, boundary, now);
  return r.source === 'formula' && r.trueTdee > 0 ? r.trueTdee : null;
}

export function maintenanceStatus(input: TdeeResult | MaintenanceView | null | undefined): MaintenanceStatus {
  if (!input) return 'estimate';
  const view = 'source' in input ? maintenanceView(input, 0) : input;
  if (!view) return 'estimate';
  if (view.holding) return 'holding';
  if (view.provisional || !view.reliable) return 'settling';
  return 'measured';
}
