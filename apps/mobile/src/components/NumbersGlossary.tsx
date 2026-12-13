import type { ProteinFirstView } from '@macrolog/core';
import { useLocale, type Locale } from '@/i18n';
import { formatNumber } from '@/lib/date-format';
import { Glossary, type GlossarySection } from './Glossary';

/**
 * What the numbers on Today and Trends actually mean (UX_AUDIT F6).
 *
 * Today's hero reads `0 / 2,323 kcal` above `maintenance 2,723`; Trends leads
 * with a **MEASURED** badge, *Maintenance estimate* and *73% logging
 * completeness*. Those are the two most-viewed panels in the app and none of
 * those words was defined anywhere in it. "kcal" appears in 20+ strings where
 * most people would read "calories"; "maintenance" is a word someone who has
 * dieted before knows and nobody else does; and a first-run user has no way to
 * tell whether 73% completeness is good.
 *
 * One list, not two, even though it is opened from two screens: the terms
 * overlap heavily (maintenance appears on both) and splitting them would mean
 * deciding which screen owns a word, then keeping two definitions of it in
 * step. Ordered by where a reader meets them — the hero first, then Trends.
 */
const SECTIONS: GlossarySection[] = [
  {
    title: 'numbers.glossary.sectionToday',
    // `measured` here (S25 r3 TODAY-2): the badge is on Today's hero first.
    terms: ['kcal', 'target', 'maintenance', 'measured', 'protein', 'streak'],
  },
  {
    title: 'numbers.glossary.sectionTrends',
    // No separate "Maintenance estimate" (S25 r7 TL-13): one concept, one
    // entry — Maintenance, above, says Trends calls it the estimate.
    // In the order Trends shows them at rest (S25 r17 TR-8): the hero's range,
    // the answer's pace and run, the charts, the budget; terms that only some
    // screens show (milestone marks, the method's completeness) last.
    terms: ['range', 'pace', 'targetRun', 'formulaLine', 'trend', 'budget', 'atTarget', 'milestoneMark', 'completeness'],
  },
];

/** The plan terms (UX r1 ignia-s-today-glossary-P-MOB-A52-1), listed when
 *  Today leads with protein: the hero then shows a calorie range, maybe a
 *  protein minimum and a 7-day guide, none of which "Your daily target"
 *  describes. They take the single target's place in Today's section. */
function todayTerms(plan: GlossaryPlan | null): string[] {
  if (!plan) return SECTIONS[0].terms;
  // A plan with its own protein target says so (UX r2
  // ignia-s-today-glossary-W-TERM-1): "Protein target" defined the usual
  // weight-based 145 g while the hero counted to the plan's 165 g.
  return ['kcal', 'calorieRange', plan.ownProtein ? 'proteinPlan' : 'protein', ...(plan.floor ? ['proteinMinimum'] : []), ...(plan.guide ? ['weeklyGuide'] : []), 'maintenance', 'measured', 'streak'];
}

/** What the plan terms need: whether it has a minimum and a guide, and —
 *  when the plan sets its own protein target — that target and the usual one,
 *  formatted. */
export type GlossaryPlan = { floor: boolean; guide: boolean; ownProtein?: { plan: string; usual: string } | null };

/** The glossary's plan prop from the protein-first view Today and Trends
 *  already hold, and the usual protein target. */
export function glossaryPlanOf(pf: ProteinFirstView, usualProtein: number, locale: Locale): GlossaryPlan {
  return {
    floor: pf.proteinFloor != null,
    guide: pf.weeklyAvgMax != null,
    ownProtein:
      pf.ownTarget && usualProtein > 0 && Math.round(usualProtein) !== Math.round(pf.proteinTarget)
        ? { plan: formatNumber(pf.proteinTarget, locale), usual: formatNumber(Math.round(usualProtein), locale) }
        : null,
  };
}

/** The composition terms (ADR-0043), listed only where that line is shown. */
const COMPOSITION_TERMS = ['composition', 'recomp'];

export function NumbersGlossary({
  visible,
  onClose,
  composition = false,
  from = 'today',
  range = null,
  plan = null,
  lead,
}: {
  visible: boolean;
  onClose: () => void;
  /** `FEATURES.compositionMaintenance` is on for this user. */
  composition?: boolean;
  /** The screen that opened it: its own section comes first (S25 r3 TR-9 —
   *  from Trends the sheet opened on "On Today"). */
  from?: 'today' | 'trends';
  /** The range the hero shows, formatted, so the "Likely range" example is
   *  the user's own (S25 r12 TR-5); a fixed example without one. */
  range?: { low: string; high: string } | null;
  /** Protein-first mode on today (a plan window, a trip or the setting): its
   *  range, minimum and guide get their own entries. */
  plan?: GlossaryPlan | null;
  /** One line above the list, for a sheet opened by tapping a number. */
  lead?: string;
}) {
  const locale = useLocale();
  const raw = range ?? { low: formatNumber(2600, locale), high: formatNumber(2850, locale) };
  // Word joiners hold "2,607–2,855" on one line (S25 r20 GL-2), as the
  // Trends answer's range does (r19 V18-3): it broke after the dash.
  const example = { low: `${raw.low}\u2060`, high: `\u2060${raw.high}` };
  const withComp = SECTIONS.map((s) =>
    s.title === 'numbers.glossary.sectionToday'
      ? { ...s, terms: todayTerms(plan) }
      : composition && s.title === 'numbers.glossary.sectionTrends'
      ? { ...s, terms: [...s.terms, ...COMPOSITION_TERMS] }
      : s,
  );
  const sections = from === 'trends' ? [...withComp].reverse() : withComp;
  return (
    <Glossary
      visible={visible}
      onClose={onClose}
      titleKey="numbers.glossary.title"
      introKey="numbers.glossary.intro"
      lead={lead}
      prefix="numbers.glossary"
      sections={sections}
      termParams={{ range: example, ...(plan?.ownProtein ? { proteinPlan: plan.ownProtein } : {}) }}
      testID="numbers-glossary-title"
    />
  );
}
