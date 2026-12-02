import { StyleSheet, Text } from 'react-native';
import { type ServingOption, bindUnits, foodNameParts, withUnit } from '@macrolog/core';
import { type Locale, type TFn, useLocale, useT } from '@/i18n';
import { formatNumber } from '@/lib/date-format';
import { useStacked } from '@/lib/font-scale';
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
 *   Wraps rather than truncating (S25 r2 ADD-4).
 */
export function FoodHitText({
  description,
  serving,
  testIDSuffix,
}: {
  description: string;
  serving: ServingOption | null;
  testIDSuffix: string;
}) {
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createStyles);
  const stacked = useStacked();
  const { title, detail } = foodNameParts(description);
  const line = serving ? hitLine(serving, locale, t) : null;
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
export function shortServingLabel(s: Pick<ServingOption, 'label' | 'grams'>, locale: Locale): string {
  if (!(s.grams > 0)) return s.label;
  if (s.label.length <= SERVING_LABEL_MAX && !ONE_OF_PLURAL.test(s.label)) return s.label;
  return withUnit(formatNumber(Math.round(s.grams), locale), 'g');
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
export function hitLine(s: ServingOption, locale: Locale, t: TFn): string {
  return bindUnits(
    t('food.logsPortion', {
      portion: shortServingLabel(s, locale),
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
