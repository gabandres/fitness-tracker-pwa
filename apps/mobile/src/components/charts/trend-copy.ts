import {
  type PaceBalance,
  type BalanceVerdict,
  type ProteinFirstView,
  type TdeeResult,
  type UnitSystem,
  type WeeklyBudget,
  type WeeklyInsights,
  MIN_INSIGHT_DAYS,
  balanceVerdict,
  bodyWeightUnit,
  calorieRangeState,
  paceDirection,
  toDisplayWeight,
  bindUnits,
  displayKcalRange,
  parseYmd,
} from '@macrolog/core';
import type { Locale, TFn } from '@/i18n';
import { formatDate, formatDayRange, formatNumber } from '@/lib/date-format';

/**
 * Trends sentences that need a little logic — kept out of the route file so
 * they can be unit-tested (`src/app/` holds routes and nothing else).
 */

/** Same rule as Body's trend chip: the steady threshold stays in POUNDS (a
 *  statement about the measurement), the shown number follows the user's
 *  unit. This printed the pound value under "lb/wk" to metric users once, and
 *  `toFixed(1)` printed "0.5" to Brazilian users after that — the decimal is
 *  the locale's (`0,5 kg/sem`), which is why it goes through `formatNumber`. */
export function slopeLabel(slopeLbPerWeek: number, unitSystem: UnitSystem, t: TFn, locale: Locale): string {
  if (paceDirection(slopeLbPerWeek) === 'steady') return t('body.holdingSteady');
  const shown = toDisplayWeight(Math.abs(slopeLbPerWeek), unitSystem);
  const n = formatNumber(shown, locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return `${slopeLbPerWeek < 0 ? '−' : '+'}${n} ${bodyWeightUnit(unitSystem)}/${t('body.perWeek')}`;
}

/**
 * THE pace, in words: "Losing 1.4 lb a week (last 4 weeks)" (S25 r2 TB-1).
 *
 * Every weight-change statement on Body and Trends goes through here, from
 * core's `weightPace` — the hero sentence, the answer card, the weight chart
 * card. They said "Down 4.9 lb in 4 weeks", "Down 4.5 lb over the last 21
 * days", "about 1.4 lb a week" and "−1.4 lb/wk" for one account on one day.
 * Now each says one number, per week, with its window named. No full stop:
 * callers end the sentence or extend it.
 */
export function paceText(lbPerWeek: number, unitSystem: UnitSystem, t: TFn, locale: Locale): string {
  const direction = paceDirection(lbPerWeek);
  if (direction === 'steady') return keepUnitsTogether(t('pace.steady'));
  const n = formatNumber(toDisplayWeight(Math.abs(lbPerWeek), unitSystem), locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return keepUnitsTogether(t(direction === 'down' ? 'pace.down' : 'pace.up', { rate: `${n} ${bodyWeightUnit(unitSystem)}` }));
}

/**
 * "168 kcal/day under maintenance" — a whole sentence per side, never a sign
 * glyph glued to a noun. The tile used to print "−1 Avg deficit" against the
 * TARGET while the real deficit against maintenance was ~170 (owner's device,
 * 2026-10-04).
 */
export function maintenanceLine(v: BalanceVerdict, t: TFn, locale: Locale): string {
  if (v.kind === 'on') return t('trends.atMaintenance');
  return t(v.kind === 'under' ? 'trends.underMaintenance' : 'trends.overMaintenance', {
    n: formatNumber(v.kcal, locale),
  });
}

/** The labelled vs-target line: "1 kcal under target" never; "On target" within
 *  the dead band (`ON_TARGET_BAND_KCAL`). */
export function targetLine(v: BalanceVerdict, t: TFn, locale: Locale): string {
  if (v.kind === 'on') return t('trends.onTarget');
  return t(v.kind === 'under' ? 'trends.underTarget' : 'trends.overTarget', {
    n: formatNumber(v.kcal, locale),
  });
}

/**
 * Glue every number to its unit and every unit to its "/day" so a sentence
 * can only wrap BETWEEN quantities: "2,641 kcal/day" broke as "kcal/" ↵
 * "day." in the Trends breakdown (S21 simulator QA). A no-break space after
 * the number (U+00A0) and a word joiner either side of the slash (U+2060 —
 * iOS and Android both offer a break after "/" otherwise). Applies to every
 * locale's units: kcal, kg, lb, g, and the "/día" / "/sem" / "/dia" suffixes.
 */
export function keepUnitsTogether(s: string): string {
  // The number-to-unit half is core's `bindUnits` (S25 AX-13), shared with
  // every other translated string; the slash half is this sentence's own.
  return bindUnits(s).replace(/(\p{L})\/(?=\p{L})/gu, '$1\u2060/\u2060');
}

/**
 * "Over the 20 days you logged in the last 28, you ate about 2,090 kcal a day while losing 1.4 lb a
 * week — so you burn about 2,790 kcal a day." The hero's arithmetic, in the
 * user's unit and locale.
 *
 * Since S25 r5 TR-1 the numbers are the screen's own: the rate is THE pace
 * (the headline's "Losing 1.4 lb a week (last 4 weeks)"), the intake is the
 * same 28 days (core `paceBalance`), and the window is named. It printed the
 * estimator's 42-day diagnostics before — "averaged 2,081 … −1.3 lb/wk … burn
 * about 2,724" under a 1.4 headline and a 2,090 week, with no window at all.
 *
 * The hero is still `calculateTdee`'s, over the longer record and — while
 * `confidence` < 1 — blended with the formula. So a second sentence ends on
 * the hero's number and says which of those it is, rather than printing a sum
 * that does not land on the figure above it. Null outside measured mode or
 * without a balance to state.
 */
/**
 * A window's name, said ONE way on Trends (S25 r21 TR-20): the pace and
 * "Where you stand" say "last 4 weeks", and the maintenance working, the
 * charts' captions said "Last 28 days" for the same window. 28 days is "4
 * weeks"; any other window keeps its days. `form`: the bare phrase ("last 4
 * weeks"), the phrase after a verb ("in the last 4 weeks", with es/pt's
 * article), or a caption ("Last 4 weeks").
 */
export function windowWords(days: number, t: TFn, form: 'bare' | 'in' | 'caption'): string {
  const weeks = days === 28;
  const n = weeks ? 4 : days;
  if (form === 'caption') return t(weeks ? 'trends.chart.lastWeeks' : 'trends.chart.lastDays', { n });
  if (form === 'in') return t(weeks ? 'trends.window.inLastWeeks' : 'trends.window.inLastDays', { n });
  return t(weeks ? 'trends.window.lastWeeks' : 'trends.window.lastDays', { n });
}

export function maintenanceBreakdown(
  tdee: TdeeResult,
  balance: PaceBalance | null | undefined,
  heroKcal: number,
  unitSystem: UnitSystem,
  t: TFn,
  locale: Locale,
): { line: string; blended: string | null; working: BreakdownWorking } | null {
  if (tdee.source !== 'measured' || !balance || !(balance.avgIntake > 0) || !(balance.burn > 0)) return null;
  const days = balance.windowDays;
  // The days that carry the intake, named (S25 r6 TR-2): "over the last 28
  // days" under a chart with food from only 20 of them read as 28 days of
  // food, and sat beside a "100% logging completeness" from another window.
  const n = balance.intakeDays;
  const intake = formatNumber(Math.round(balance.avgIntake), locale);
  const burn = formatNumber(Math.round(balance.burn), locale);
  const direction = paceDirection(balance.lbPerWeek);
  const rate = `${formatNumber(toDisplayWeight(Math.abs(balance.lbPerWeek), unitSystem), locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} ${bodyWeightUnit(unitSystem)}`;
  const line =
    direction === 'steady'
      ? t('trends.breakdownSteady', { n, window: windowWords(days, t, 'in'), intake, burn })
      : t(direction === 'down' ? 'trends.breakdownDown' : 'trends.breakdownUp', { n, window: windowWords(days, t, 'in'), intake, rate, burn });
  const hero = Math.round(heroKcal);
  const blended =
    Math.abs(hero - Math.round(balance.burn)) >= 10
      ? tdee.confidence < 1
        ? t('trends.breakdownBlendFormula', { kcal: formatNumber(hero, locale) })
        : t('trends.breakdownBlendHistory', { kcal: formatNumber(hero, locale), n: tdee.windowUsedDays ?? tdee.windowDays })
      : null;
  // The same sum as an equation (S25 r7 TR-12): a centred five-line
  // paragraph was slow to check. Eaten + the weight's kcal = burned, the
  // middle term taken as burned − eaten after rounding, so the rows add up
  // to the kcal they print.
  const intakeR = Math.round(balance.avgIntake);
  const burnR = Math.round(balance.burn);
  const delta = burnR - intakeR;
  const kcal = (v: number) => keepUnitsTogether(`${formatNumber(v, locale)} ${t('trends.kcalUnit')}`);
  const working: BreakdownWorking = {
    intro: t('trends.breakdownIntro', { n, window: windowWords(days, t, 'bare') }),
    rows: [
      { key: 'eaten', label: t('trends.breakdownEaten'), value: kcal(intakeR) },
      {
        key: 'weight',
        label: keepUnitsTogether(
          direction === 'steady'
            ? t('trends.breakdownRowSteady')
            : t(direction === 'down' ? 'trends.breakdownRowLost' : 'trends.breakdownRowGained', { rate }),
        ),
        value: `${delta < 0 ? '−' : '+'} ${kcal(Math.abs(delta))}`,
      },
      { key: 'burned', label: t('trends.breakdownBurned'), value: `= ${kcal(burnR)}`, total: blended == null },
      // The blend as a row of its own, signed, so the sum lands on the
      // headline (S25 r11 TB-3): "= 2,780 burned" then "Your maintenance
      // 2,731" under a sentence ending in "→" left 49 kcal unexplained, and
      // the arrow looked like a link.
      ...(blended == null
        ? []
        : [{ key: 'blend', label: blended, value: `${hero - burnR < 0 ? '−' : '+'} ${kcal(Math.abs(hero - burnR))}` }]),
    ],
    // The sum ends on the headline's own number when a blend moved it off
    // 'burned': a bold '= 2,754' read as THE answer beside a 2,728 headline
    // (S25 r8 TR-13).
    final: blended == null ? null : { label: t('trends.breakdownMaintenance'), value: kcal(hero) },
  };
  return { line: keepUnitsTogether(line), blended: blended == null ? null : keepUnitsTogether(blended), working };
}

/** {@link maintenanceBreakdown}'s sum as rows: eaten, ± the weight's kcal,
 *  = burned, then ± the blend when there is one. `line` stays the sentence a
 *  screen reader hears. */
export interface BreakdownWorking {
  intro: string;
  rows: { key: string; label: string; value: string; total?: boolean }[];
  /** The headline's own number, after the blend row, when the blend moved
   *  it off "burned" — so the working ends where the headline is. */
  final: { label: string; value: string } | null;
}

/** Weigh-ins a weight direction needs before it can be stated at all. */
export const ANSWER_WEIGH_INS = 2;

/**
 * What Trends says FIRST (UX_AUDIT S24-5, 2026-11-19). The screen opened on
 * "Maintenance estimate 2,665 kcal" and five lines of method; a new user wants
 * to know two things — which way the weight is going and how the eating
 * compares with the plan — and both were already computed further down.
 *
 * Display only: `weightSlopeLbPerWeek` and `avgUnderTarget` come from
 * `calculateWeeklyInsights`, the same seven complete days the Last-7-days card
 * reads, and `balanceVerdict` supplies the dead band. Kilocalories round to
 * the nearest 10 because the sentence says "about".
 *
 * Below the insight gate there is no sentence to make, so the answer is the
 * two things that produce one: food on {@link MIN_INSIGHT_DAYS} days, and
 * {@link ANSWER_WEIGH_INS} weigh-ins.
 */
export type TrendsAnswer =
  | {
      kind: 'sentence';
      weight: string | null;
      eating: string | null;
      needsWeighIns: boolean;
      /** The Coach's prefill, in the user's own voice: "I'm losing 1.4 lb a
       *  week, about 240 kcal a day under my target. What should I focus
       *  on?" (S25 r5 CO-1). It quoted the card's sentences inside a
       *  machine-made frame, windows and all. Null with nothing to ask. */
      coachQuestion: string | null;
    }
  | { kind: 'checklist'; foodDays: number; foodNeeded: number; weighIns: number; weighInsNeeded: number; todayCounted?: boolean };

/**
 * Where the week's average calories sit against the protein-first range — a
 * place, never a verdict: "inside", "below" or "above", with no "over target"
 * and nothing in red. A range that has collapsed to one number says nothing.
 */
export function rangeLine(
  avgCalories: number,
  view: Pick<ProteinFirstView, 'kcalMin' | 'kcalMax'>,
  t: TFn,
  locale: Locale,
): string | null {
  if (!(view.kcalMin < view.kcalMax)) return null;
  const state = calorieRangeState(avgCalories, view);
  const shown = displayKcalRange(view);
  return keepUnitsTogether(
    t(state === 'in' ? 'trends.pfRangeIn' : state === 'below' ? 'trends.pfRangeBelow' : 'trends.pfRangeAbove', {
      min: formatNumber(shown.min, locale),
      max: formatNumber(shown.max, locale),
    }),
  );
}

/** A name mid-sentence: "No-gym week" → "no-gym week". An acronym or a
 *  name whose second letter is a capital ("DXA week") is left alone. */
function inSentence(label: string): string {
  return label.length > 1 && label[1] === label[1].toLowerCase() ? label[0].toLowerCase() + label.slice(1) : label;
}

export function trendsAnswer(input: {
  insights: (Pick<WeeklyInsights, 'avgUnderTarget' | 'weightSlopeLbPerWeek'> & Partial<Pick<WeeklyInsights, 'avgCalories' | 'avgProtein'>>) | null;
  /** Protein-first mode (core `protein-first.ts`): the eating sentence is
   *  about protein, and calories are placed in the range. */
  proteinFirst?: ProteinFirstView | null;
  /** The home plan's own name ("No-gym week"), as Today and Train label it
   *  (S25 r18 V17-1); its source sentence names it. */
  planLabel?: string;
  /** The profile's own protein target (useTrends `proteinTarget`). A plan
   *  with its own target that differs from it reads the average against this
   *  one and names the plan's apart (S25 r25 V24-1). */
  usualProteinTarget?: number;
  /** The range's first day and the average over its finished days (S25 r25
   *  V23-3): "Calories are averaging 2,080, inside your range" set a 4-week
   *  average, mostly before the trip, against the trip's range. With this the
   *  calories sentence reads only those days, and says since when; a null
   *  average (no finished day yet) drops it. */
  rangeSince?: { from: string; avgCalories: number | null } | null;
  /** The intake over the pace's 4 weeks (useTrends `leadInsights`): the
   *  eating sentence then reads the SAME window as the pace beside it (S25
   *  r15 TR-3). Absent → the 7-day `insights`, said as 7 days. */
  leadInsights?: (Pick<WeeklyInsights, 'avgUnderTarget'> & Partial<Pick<WeeklyInsights, 'avgCalories' | 'avgProtein'>>) | null;
  loggedThisWeek: number;
  /** Today has a meal. The checklist counts it (UX r2
   *  ignia-walk-signup-first-meal-U-WALK-4-1: "0 of 3" right after the first
   *  log read as if it had not counted); the averages still wait for it. */
  todayLogged?: boolean;
  weighIns: number;
  hasTarget: boolean;
  unitSystem: UnitSystem;
  t: TFn;
  locale: Locale;
}): TrendsAnswer {
  const { insights, unitSystem, t, locale } = input;
  if (!insights) {
    return {
      kind: 'checklist',
      foodDays: Math.max(0, Math.min(input.loggedThisWeek + (input.todayLogged ? 1 : 0), MIN_INSIGHT_DAYS)),
      ...(input.todayLogged ? { todayCounted: true } : {}),
      foodNeeded: MIN_INSIGHT_DAYS,
      weighIns: Math.max(0, Math.min(input.weighIns, ANSWER_WEIGH_INS)),
      weighInsNeeded: ANSWER_WEIGH_INS,
    };
  }
  // The insights' slope is fitted over `pacePoints` (useTrends), so this is
  // the same number Body's hero states, in the same words.
  const slope = insights.weightSlopeLbPerWeek;
  const weight = slope != null ? `${paceText(slope, unitSystem, t, locale)}.` : null;
  let eating: string | null = null;
  // The same two facts as the Coach's question, first person (CO-1).
  let qWeight: string | null = null;
  let qEating: string | null = null;
  if (slope != null) {
    const dir = paceDirection(slope);
    const rate = `${formatNumber(toDisplayWeight(Math.abs(slope), unitSystem), locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} ${bodyWeightUnit(unitSystem)}`;
    qWeight = dir === 'steady' ? t('coach.q.steady') : t(dir === 'down' ? 'coach.q.down' : 'coach.q.up', { rate });
  }
  const pf = input.proteinFirst;
  // Protein-first reads the pace's 4 weeks too when they are there (S25 r16),
  // so the whole card speaks one window.
  const pfLead =
    input.leadInsights?.avgProtein != null && input.leadInsights.avgCalories != null
      ? { avgProtein: input.leadInsights.avgProtein, avgCalories: input.leadInsights.avgCalories }
      : null;
  const pfSrc = pfLead ?? (insights.avgProtein != null && insights.avgCalories != null ? { avgProtein: insights.avgProtein, avgCalories: insights.avgCalories } : null);
  if (pf && pfSrc) {
    // Never the 4-week figure (S25 r17 CO-1): the Coach says it reads 14 days.
    if (!pfLead) {
      qEating = t('coach.q.protein', {
        n: formatNumber(Math.round(pfSrc.avgProtein), locale),
        target: formatNumber(pf.proteinTarget, locale),
      });
    }
    // A plan that sets its own protein target, over a window that mostly
    // predates it (S25 r25 V24-1): "averaged 155 g; your target is 160 g"
    // read as short, beside a chart counting each day against its own target
    // (145 g before the plan). The average is set against the usual target and
    // the plan's is named apart.
    const usual = Math.round(input.usualProteinTarget ?? 0);
    const vsUsual = pf.source === 'plan' && pf.ownTarget === true && usual > 0 && usual !== Math.round(pf.proteinTarget);
    // After a pace sentence that names the 4 weeks, "In that time" (TR-10).
    const protein = vsUsual
      ? t(pfLead ? (weight ? 'trends.answer.pfProteinUsualThen' : 'trends.answer.pfProteinUsual4w') : 'trends.answer.pfProteinUsual', {
          n: formatNumber(Math.round(pfSrc.avgProtein), locale),
          usual: formatNumber(usual, locale),
        })
      : t(pfLead ? (weight ? 'trends.answer.pfProteinThen' : 'trends.answer.pfProtein4w') : 'trends.answer.pfProtein', {
          n: formatNumber(Math.round(pfSrc.avgProtein), locale),
          target: formatNumber(pf.proteinTarget, locale),
        });
    const since = input.rangeSince ?? null;
    const kcalAvg = since ? since.avgCalories : pfSrc.avgCalories;
    const state = kcalAvg != null ? calorieRangeState(kcalAvg, pf) : 'in';
    const kcalKey = since
      ? state === 'in' ? 'trends.answer.pfKcalInSince' : state === 'below' ? 'trends.answer.pfKcalBelowSince' : 'trends.answer.pfKcalAboveSince'
      : state === 'in' ? 'trends.answer.pfKcalIn' : state === 'below' ? 'trends.answer.pfKcalBelow' : 'trends.answer.pfKcalAbove';
    const calories =
      pf.kcalMin < pf.kcalMax && kcalAvg != null
        ? t(kcalKey, {
            date: since ? formatDate(parseYmd(since.from), locale, { month: 'short', day: 'numeric' }) : '',
            n: formatNumber(Math.round(kcalAvg), locale),
            // Word joiners hold "1,500–2,300" on one line (S25 r19 V18-3): it
            // broke after the dash, "1,500–" / "2,300 range".
            min: `${formatNumber(displayKcalRange(pf).min, locale)}\u2060`,
            max: `\u2060${formatNumber(displayKcalRange(pf).max, locale)}`,
          })
        : null;
    // Where a plan's or a trip's protein target comes from (S25 r17 N10): the
    // same account read 160 g on a home week and 145 g on a trip, unexplained.
    const planName = inSentence(input.planLabel ?? t('homePlan.defaultLabel'));
    // The target in force is named FIRST, with its minimum (UX r1
    // ignia-t-trends-W-TERM-1): "your usual target is 145 g. Your home plan's
    // own target is 165 g." led with the one not in force and never said the
    // 150 g minimum Today and History use.
    const sourceNote = vsUsual
      ? t(pf.proteinFloor != null ? 'trends.answer.pfSourcePlanTargetFloor' : 'trends.answer.pfSourcePlanTarget', {
          label: planName,
          target: formatNumber(pf.proteinTarget, locale),
          floor: pf.proteinFloor != null ? formatNumber(pf.proteinFloor, locale) : '',
        })
      : pf.source === 'plan'
        ? t(pf.ownTarget ? 'trends.answer.pfSourcePlan' : 'trends.answer.pfSourcePlanUsual', { label: planName })
        : pf.source === 'trip'
          ? t('trends.answer.pfSourceTrip')
          : null;
    eating = (vsUsual ? [sourceNote, protein, calories] : [protein, sourceNote, calories]).filter(Boolean).join(' ');
  } else if (input.hasTarget) {
    const lead = input.leadInsights;
    const v = balanceVerdict((lead ?? insights).avgUnderTarget);
    const rounded = Math.max(10, Math.round(v.kcal / 10) * 10);
    // The pace sentence before it already says "(last 4 weeks)": the eating
    // one points back to it rather than naming the window twice (S25 r17 TR-10).
    eating = lead
      ? v.kind === 'on'
        ? t(weight ? 'trends.answer.eatOnThen' : 'trends.answer.eatOn4w')
        : weight
          ? t(v.kind === 'under' ? 'trends.answer.eatUnderThen' : 'trends.answer.eatOverThen', { n: formatNumber(rounded, locale) })
          : t(v.kind === 'under' ? 'trends.answer.eatUnder4w' : 'trends.answer.eatOver4w', { n: formatNumber(rounded, locale) })
      : v.kind === 'on'
        ? t('trends.answer.eatOn')
        : t(v.kind === 'under' ? 'trends.answer.eatUnder' : 'trends.answer.eatOver', {
            n: formatNumber(rounded, locale),
          });
    // The Coach reads the last 14 days of meals (coach.intro): a question
    // quoting the card's 4-week figure disagreed with it one screen later
    // (S25 r17 CO-1). With the 4-week lead it asks without the number.
    qEating = lead
      ? null
      : v.kind === 'on'
        ? t('coach.q.on')
        : t(v.kind === 'under' ? 'coach.q.under' : 'coach.q.over', { n: formatNumber(rounded, locale) });
  }
  const said =
    qWeight && qEating
      ? t('coach.q.both', { weight: qWeight, eating: qEating })
      : qWeight
        ? t('coach.q.weightOnly', { weight: qWeight })
        : qEating
          ? t('coach.q.eatingOnly', { eating: qEating })
          : null;
  return {
    kind: 'sentence',
    weight: weight == null ? null : keepUnitsTogether(weight),
    eating: eating == null ? null : keepUnitsTogether(eating),
    needsWeighIns: slope == null,
    coachQuestion: said == null ? null : `${said} ${t('coach.q.ask')}`,
  };
}

/** Within this many kcal of the reference, a week's average is "at" it. */
const WEEK_AT_KCAL = 25;

/**
 * One sentence on THIS week (Monday-start, the weekly budget's week) for
 * "Where you stand" (UX r2 ignia-walk-weekly-reader-U-WALK-3-1): asked "am I
 * on track this week?", the card spoke of the last 7 / 28 days and this week
 * appeared only as a running total far down the screen. The finished days
 * only — today is a running total, an unlogged day is not an average of 0.
 * Null before the week has a finished, logged day.
 */
export function thisWeekLine(
  budget: Pick<WeeklyBudget, 'bars' | 'daysElapsed' | 'dailyTarget'> | null,
  basis: 'target' | 'guide' | 'ceiling',
  t: TFn,
  locale: Locale,
): string | null {
  if (!budget || !(budget.dailyTarget > 0)) return null;
  const done = budget.bars.slice(0, budget.daysElapsed - 1).filter((b) => b.elapsed && !b.assumed && b.calories > 0);
  if (done.length === 0) return null;
  const avg = Math.round(done.reduce((s, b) => s + b.calories, 0) / done.length);
  const diff = avg - budget.dailyTarget;
  const key =
    Math.abs(diff) <= WEEK_AT_KCAL ? 'trends.answer.thisWeekAt' : diff < 0 ? 'trends.answer.thisWeekUnder' : 'trends.answer.thisWeekOver';
  return t(key, {
    range: formatDayRange(parseYmd(done[0].dateKey), parseYmd(done[done.length - 1].dateKey), locale),
    n: formatNumber(avg, locale),
    ref: t(basis === 'guide' ? 'trends.answer.weekRefGuide' : basis === 'ceiling' ? 'trends.answer.weekRefCeiling' : 'trends.answer.weekRefTarget', {
      kcal: formatNumber(budget.dailyTarget, locale),
    }),
  });
}
