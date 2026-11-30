import { Glossary, type GlossarySection } from '@/components/Glossary';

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
 */
const BASE_TERMS = ['weighIn', 'trend', 'why', 'weekAvg', 'pace', 'chart'];

export function BodyGlossary({
  visible,
  onClose,
  consistency = null,
}: {
  visible: boolean;
  onClose: () => void;
  /** Weigh-ins in the trailing window, when there are any. */
  consistency?: { logged: string; days: string } | null;
}) {
  const sections: GlossarySection[] = [
    { title: 'body.glossary.title', terms: consistency ? [...BASE_TERMS, 'consistency'] : BASE_TERMS },
  ];
  return (
    <Glossary
      visible={visible}
      onClose={onClose}
      titleKey="body.glossary.title"
      introKey="body.glossary.intro"
      prefix="body.glossary"
      sections={sections}
      termParams={consistency ? { consistency: { n: consistency.logged, days: consistency.days } } : undefined}
      testID="body-glossary-title"
    />
  );
}
