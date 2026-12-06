import type { UnitSystem } from '@macrolog/core';
import { Glossary, type GlossarySection } from '@/components/Glossary';
import { useLocale } from '@/i18n';
import { formatNumber } from '@/lib/date-format';

/**
 * What Body's numbers mean, behind the same "?" Today, Trends and Train carry
 * (review 2026-10-06). Body leads with two weights — the latest weigh-in and,
 * under it, "Trend" — and nothing in the app said what a trend weight is or
 * why it disagrees with the scale. Same sheet component, same place in the
 * header; the terms are in the order the hero shows them.
 *
 * The weigh-in count ("Weighed in 14 of the last 14 days") lived in the hero
 * as one more number under eleven others (S25 TB-4); it is a fact about how
 * the trend is fed, so it is defined here, with the user's own count in it.
 *
 * The "7-day average" entry went with the number it defined (S25 r2 TB-3).
 * The amounts are in the user's own unit (S25 r2 TB-17): "often by 1–2 kg
 * (2–4 lb)" led with kilograms to a pound account.
 */
/** The chart's entry, by what the chart shows (S25 r12 BD-1): "On 1M and 3M"
 *  named chips that a short history does not draw, and a dash a user with no
 *  pace yet does not see. */
export type BodyChartTerm = 'chart' | 'chartOne' | 'chartPlain';

export function BodyGlossary({
  visible,
  onClose,
  consistency = null,
  unitSystem = 'us',
  goal = false,
  weighedToday = true,
  chart = 'chart',
}: {
  visible: boolean;
  onClose: () => void;
  /** Weigh-ins in the trailing window, when there are any. */
  consistency?: { logged: string; days: string } | null;
  unitSystem?: UnitSystem;
  /** The hero shows goal progress — defined here, with what it reads (the
   *  trend), since the hero line no longer says "(from trend)" (S25 r3 BD-3). */
  goal?: boolean;
  /** The hero's label: "Today's weigh-in", or "Most recent · Dec 1" before
   *  today's (S25 r12 BD-2) — the entry carries the same name. */
  weighedToday?: boolean;
  chart?: BodyChartTerm;
}) {
  const locale = useLocale();
  const metric = unitSystem === 'metric';
  // 'change' (S25 r25 BD-13): a row's "−0.6 lb" said from what nowhere.
  const terms = [weighedToday ? 'weighInToday' : 'weighIn', 'trend', 'why', 'pace', chart, 'change', ...(goal ? ['goal'] : []), ...(consistency ? ['consistency'] : [])];
  const sections: GlossarySection[] = [{ title: 'body.glossary.title', terms }];
  const termParams: Record<string, Record<string, string | number>> = {
    // A day's water swing, and the pace "holding steady" stops at.
    why: { swing: metric ? '1–2 kg' : '2–4 lb' },
    pace: { steady: metric ? `${formatNumber(0.05, locale)} kg` : `${formatNumber(0.1, locale)} lb` },
  };
  if (consistency) termParams.consistency = { n: consistency.logged, days: consistency.days };
  return (
    <Glossary
      visible={visible}
      onClose={onClose}
      titleKey="body.glossary.title"
      introKey="body.glossary.intro"
      prefix="body.glossary"
      sections={sections}
      termParams={termParams}
      testID="body-glossary-title"
    />
  );
}
