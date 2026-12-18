import { StyleSheet, Text } from 'react-native';
import { type ServingOption, type UnitSystem, bindUnits, foodNameParts, withUnit } from '@macrolog/core';
import { type Locale, type TFn, useLocale, useT } from '@/i18n';
import { formatNumber } from '@/lib/date-format';
import { useStacked } from '@/lib/font-scale';
import { portionName } from '@/lib/portion-words';
import { useThemedStyles, type Theme } from '@/lib/theme-context';
import { font } from '@/theme';

/**
 * A database hit's text, as a result row draws it — shared by the search list
 * and the recipe builder's ingredient suggestions (S25 r5 REC-1), so a food
 * reads the same wherever it is picked.
 *
 * - The name in two parts (S25 r5 SRCH-1): a short bold title and the USDA
 *   preparation clauses ("skin / coating eaten, from raw") as a muted subtitle,
 *   where they used to run the bold name to two lines and an ellipsis.
 * - One numbers line (S25 r6 TL-3): the portion ⊕ adds, its kcal and protein.
 *   Wraps rather than truncating (S25 r2 ADD-4). Its portion reads in ONE
 *   style per unit system (S25 r15 SRCH-1): see {@link shortServingLabel}.
 */
export function FoodHitText({
  description,
  serving,
  testIDSuffix,
  unitSystem,
}: {
  description: string;
  serving: ServingOption | null;
  testIDSuffix: string;
  /** The profile's units: the portion's weight reads oz first, or grams. */
  unitSystem: UnitSystem;
}) {
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createStyles);
  const stacked = useStacked();
  const { title, detail } = foodNameParts(description);
  const line = serving ? hitLine(serving, locale, t, unitSystem) : null;
  return (
    <>
      <Text style={styles.hitDesc} numberOfLines={stacked ? undefined : 2} maxFontSizeMultiplier={2.2} testID={`search-hit-title-${testIDSuffix}`}>
        {title}
      </Text>
      {detail ? (
        <Text style={styles.hitDetail} maxFontSizeMultiplier={2.2} testID={`search-hit-detail-${testIDSuffix}`}>
          {detail}
        </Text>
      ) : null}
      {line ? (
        <Text style={styles.hitPortion} maxFontSizeMultiplier={2.2} testID={`search-hit-portion-${testIDSuffix}`}>
          {line}
        </Text>
      ) : null}
    </>
  );
}

/**
 * A portion's name as a result row prints it: the database's own label, or,
 * when that label is a sentence ("1 unit (yield from 1 lb ready-to-cook
 * chicken) (136 g)", S25 ADD-2, cut off mid-word), just its weight. The portion
 * picker still shows the full label. So does a label that counts ONE of a
 * plural ("1 giblets (115 g)", S25 r7 TL-28): the weight says it without the
 * grammar slip. Exported for test.
 */
export function shortServingLabel(s: Pick<ServingOption, 'label' | 'grams'>, locale: Locale, system: UnitSystem): string {
  if (!(s.grams > 0)) return portionName(s.label, locale) ?? s.label;
  // ONE style per unit system (S25 r15 SRCH-1): one list mixed "100 g",
  // "3 oz (85 g)" and "1 serving (85 g)" for the same user. A weight reads
  // "3 oz (85 g)" (imperial, oz first) or "85 g" (metric); a counted portion
  // keeps its name and says its weight in the same unit: "1 serving (3 oz)",
  // "1 serving (85 g)". Display only — the portion itself is unchanged.
  const grams = withUnit(formatNumber(Math.round(s.grams), locale), 'g');
  const weight = system === 'us' ? `${withUnit(ozText(s.grams, locale), 'oz')} (${grams})` : grams;
  if (WEIGHT_LABEL.test(s.label)) return weight;
  if (s.label.length > SERVING_LABEL_MAX || ONE_OF_PLURAL.test(s.label)) return weight;
  const counted = GRAMS_SUFFIX.exec(s.label);
  // The database's portion words in the app's language; one it cannot say
  // ("4 oz crumbled") is its weight (UX r7 walk-es-pr-search-X-ignia-03-1).
  if (locale !== 'en') {
    const name = portionName(counted ? counted[1] : s.label, locale);
    if (name == null) return weight;
    if (!counted || (system === 'us' && IMPERIAL_WEIGHT.test(counted[1]))) return name;
    return `${name} (${system === 'us' ? withUnit(ozText(s.grams, locale), 'oz') : grams})`;
  }
  if (counted && system === 'us') {
    // "4 oz crumbled (113 g)" already names its ounces: a suffix would print
    // "4 oz crumbled (4 oz)" (S25 r17 SRCH-2).
    if (IMPERIAL_WEIGHT.test(counted[1])) return counted[1];
    return `${counted[1]} (${withUnit(ozText(s.grams, locale), 'oz')})`;
  }
  return s.label;
}
/** "4 oz crumbled", "1 lb": a portion name that already says an imperial weight. */
const IMPERIAL_WEIGHT = /\d\s*(oz|lb)\b/i;
/** "100 g", "3 oz (85 g)", "1.5 oz": a label that is only a weight. */
const WEIGHT_LABEL = /^\s*[\d.,/]+\s*(g|oz)\b(\s*\([^)]*\))?\s*$/i;
/** "1 serving (85 g)": a counted portion with its grams in parentheses. */
const GRAMS_SUFFIX = /^(.*\S)\s*\(\s*[\d.,]+\s*g\s*\)\s*$/i;
/** Ounces to one decimal, ".0" dropped: 85 g → "3", 100 g → "3.5", 12 g → "0.4".
 *  Check and add says the same ounces beside its grams (S25 r17 UNIT-1). */
export function ozText(grams: number, locale: Locale): string {
  const oz = Math.round((grams / 28.3495) * 10) / 10;
  return formatNumber(oz, locale);
}
/** "1 giblets", "1 wings": a count of one before a word ending in a plural s. */
const ONE_OF_PLURAL = /^1\s+[a-z]+[^s\s]s\b/i;
const SERVING_LABEL_MAX = 24;

/**
 * A result row's one numbers line (S25 r6 TL-3): what ⊕ adds — the portion,
 * its kcal and its protein — "Adds 100 g · 112 kcal · 23 g protein", on every
 * row (S25 r4 ADD-4). The per-100 g line each row carried as well (S25 r3
 * ADD-4) made a row four lines with two kcal numbers; the food per 100 g is on
 * Check and add now. Exported for test.
 */
export function hitLine(s: ServingOption, locale: Locale, t: TFn, system: UnitSystem): string {
  return bindUnits(
    t('food.logsPortion', {
      portion: shortServingLabel(s, locale, system),
      kcal: formatNumber(Math.round(s.kcal), locale),
      protein: formatNumber(Math.round(s.protein), locale),
    }),
  );
}

const createStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    hitDesc: { fontSize: font.body, color: colors.ink, fontWeight: '600' },
    // The name's preparation clauses (S25 r5 SRCH-1): muted, regular weight.
    hitDetail: { fontSize: font.small, color: colors.muted, marginTop: 1 },
    hitPortion: { fontSize: font.small, color: colors.muted, marginTop: 2 },
  });
