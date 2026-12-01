import { StyleSheet, Text } from 'react-native';
import { type ServingOption, foodNameParts, withUnit } from '@macrolog/core';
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
 * - One base on every row (S25 r3 ADD-4): per 100 g leads, so "112 kcal" and
 *   "33 kcal" compare. Wraps rather than truncating (S25 r2 ADD-4).
 * - The portion a pick adds, where the hit carries one.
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
  const lines = serving ? hitLines(serving, locale, t) : null;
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
      {lines ? (
        <Text style={styles.hitServing} maxFontSizeMultiplier={2.2} testID={`search-hit-base-${testIDSuffix}`}>
          {lines.base}
        </Text>
      ) : null}
      {lines?.portion ? (
        <Text style={styles.hitPortion} maxFontSizeMultiplier={2.2} testID={`search-hit-portion-${testIDSuffix}`}>
          {lines.portion}
        </Text>
      ) : null}
    </>
  );
}

/**
 * A portion's name as a result row prints it: the database's own label, or,
 * when that label is a sentence ("1 unit (yield from 1 lb ready-to-cook
 * chicken) (136 g)", S25 ADD-2, cut off mid-word), just its weight. The portion
 * picker still shows the full label. Exported for test.
 */
export function shortServingLabel(s: Pick<ServingOption, 'label' | 'grams'>, locale: Locale): string {
  if (s.label.length <= SERVING_LABEL_MAX || !(s.grams > 0)) return s.label;
  return withUnit(formatNumber(Math.round(s.grams), locale), 'g');
}
const SERVING_LABEL_MAX = 24;

/** "1 cup (160 g) · 104 kcal · 1 g protein" — localized number, localized unit. */
function servingLine(s: ServingOption, locale: Locale, t: TFn): string {
  return `${shortServingLabel(s, locale)} · ${formatNumber(s.kcal, locale)} ${t('today.kcal')} · ${t('entry.proteinAmount', { n: Math.round(s.protein) })}`;
}

/**
 * A result row's two lines (S25 r3 ADD-4): `base`, the food per 100 g — one
 * base on every row, so the list compares at a glance — and `portion`, what ⊕
 * logs, when that is not 100 g already. A portion with no weight keeps the
 * one line it always had. Exported for test.
 */
export function hitLines(
  s: ServingOption,
  locale: Locale,
  t: TFn,
): { base: string; portion: string | null } {
  if (!(s.grams > 0)) return { base: servingLine(s, locale, t), portion: null };
  const k = 100 / s.grams;
  const base = t('food.per100', {
    kcal: formatNumber(Math.round(s.kcal * k), locale),
    protein: formatNumber(Math.round(s.protein * k), locale),
  });
  // Every row says what ⊕ adds (S25 r4 ADD-4), a 100 g portion included:
  // the first hit alone lacked the line, and read as a row ⊕ did not log.
  return {
    base,
    portion: t('food.logsPortion', { portion: shortServingLabel(s, locale), kcal: formatNumber(s.kcal, locale) }),
  };
}

const createStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    hitDesc: { fontSize: font.body, color: colors.ink, fontWeight: '600' },
    // The name's preparation clauses (S25 r5 SRCH-1): muted, regular weight.
    hitDetail: { fontSize: font.small, color: colors.muted, marginTop: 1 },
    hitServing: { fontSize: font.small, color: colors.muted, marginTop: 2 },
    hitPortion: { fontSize: font.small, color: colors.muted, marginTop: 1 },
  });
