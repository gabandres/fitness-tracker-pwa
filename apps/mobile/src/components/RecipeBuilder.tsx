import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { type FoodSearchHit, type ServingOption, defaultPortion, foodDisplayName, withUnit } from '@macrolog/core';
import { AdaptiveRow } from '@/components/AdaptiveRow';
import { FoodHitText, shortServingLabel } from '@/components/FoodHitText';
import { SheetTextInput } from '@/components/SheetTextInput';
import Ionicons from '@expo/vector-icons/Ionicons';
import { type Locale, useLocale, useT } from '@/i18n';
import { formatDecimal, parseDecimal } from '@/lib/entry-input';
import { localSearch, warmFoodIndex } from '@/lib/localFoodSearch';
import { useUnitSystem } from '@/lib/use-unit-system';
import { formatNumber } from '@/lib/date-format';
import * as haptics from '@/lib/haptics';
import { useStacked } from '@/lib/font-scale';
import { useA11yFocus } from '@/lib/use-a11y-focus';
import { useDoneKeyProps } from '@/components/KeyboardBar';
import { SubSheetHeader } from '@/components/SubSheetHeader';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { font, radius, space, TARGET } from '@/theme';

export interface RecipeEstimate {
  calories: number;
  protein?: number;
  mealLabel: string;
}

interface Props {
  onApply: (estimate: RecipeEstimate) => void;
  onCancel: () => void;
  /** Whether anything has been typed — the add sheet asks before a stray
   *  backdrop tap throws a half-built recipe away. */
  onDirtyChange?: (dirty: boolean) => void;
}

interface Ingredient {
  name: string;
  calories: string;
  protein: string;
  /** Set when the row was picked from the food index (S25 r5 REC-1): the
   *  picked portion unscaled, so the grams field rescales from the food
   *  itself. Typing a number of one's own over kcal or protein drops it. */
  food?: { grams: number; kcal: number; protein: number };
  /** The row's weight in grams while `food` is set. */
  grams?: string;
}

const EMPTY: Ingredient = { name: '', calories: '', protein: '' };
/** Suggestions under the name being typed: enough to choose, few enough to
 *  stay above the keyboard. */
const SUGGEST_MAX = 3;

/** The index's hits for a typed name, or none — never a network call (the
 *  bundled index, `localFoodSearch.ts`), and never a throw into render. */
function suggestFor(q: string): FoodSearchHit[] {
  if (q.trim().length < 2) return [];
  try {
    return localSearch(q.trim(), SUGGEST_MAX).filter((h) => h.servings?.length);
  } catch {
    return [];
  }
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * A typed field: a number, blank (`null`), or typed-but-not-a-number
 * (`'invalid'`). Read through the locale's own decimal rules. Garbage and
 * negatives used to read as blank and drop out of the sum in silence, so a
 * typo made the recipe lighter with nothing on screen saying so (audit #19).
 */
function num(s: string, locale: Locale): number | null | 'invalid' {
  if (s.trim() === '') return null;
  return parseDecimal(s, locale) ?? 'invalid';
}
const val = (v: number | null | 'invalid') => (typeof v === 'number' ? v : null);

/** Stateless recipe calculator (mirrors the PWA recipe-builder): list
 *  ingredients (kcal + optional protein) and a serving count, then emit one
 *  serving's totals to prefill the manual form. Not persisted — "save as
 *  preset" on the prefilled form is the reuse path. */
export function RecipeBuilder({ onApply, onCancel, onDirtyChange }: Props) {
  // Opens in place of the add sheet's browse view; tell the screen reader.
  const titleRef = useA11yFocus('recipe');
  // The number fields set no return key, so on an iPhone's decimal pad
  // there was no way to put the keyboard away and reach "Use this". This
  // gives them RN's Done toolbar, in the user's language (KeyboardBar.tsx).
  const kbProps = useDoneKeyProps();
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createStyles);
  const stacked = useStacked();
  const { colors } = useTheme();
  const [name, setName] = useState('');
  const [servings, setServings] = useState('1');
  const unitSystem = useUnitSystem();
  const [ingredients, setIngredients] = useState<Ingredient[]>([EMPTY, EMPTY]);
  // The row whose name field has focus: its typed name searches the food
  // index (S25 r5 REC-1). Null when no name is being typed.
  const [active, setActive] = useState<number | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  const rowY = useRef<number[]>([]);
  // Build the bundled index in idle slices if Today has not already.
  useEffect(() => {
    warmFoodIndex();
  }, []);
  const activeName = active != null && !ingredients[active]?.food ? ingredients[active]?.name ?? '' : '';
  const suggestions = useMemo(() => suggestFor(activeName), [activeName]);

  const totals = useMemo(() => {
    let kcal = 0;
    let protein = 0;
    let hasProtein = false;
    for (const ing of ingredients) {
      const c = val(num(ing.calories, locale));
      if (c != null) kcal += c;
      const p = val(num(ing.protein, locale));
      if (p != null) {
        hasProtein = true;
        protein += p;
      }
    }
    return { kcal, protein: hasProtein ? protein : null };
  }, [ingredients, locale]);

  const servingParsed = num(servings, locale);
  const servingCount = val(servingParsed);
  const perServing = useMemo(() => {
    if (servingCount == null || servingCount <= 0) return { kcal: 0, protein: null as number | null };
    return {
      kcal: Math.round(totals.kcal / servingCount),
      protein: totals.protein != null ? Math.round(totals.protein / servingCount) : null,
    };
  }, [totals, servingCount]);

  /** Fields typed but not a number — drawn invalid, and they hold "Use this". */
  const badKcal = ingredients.map((ing) => num(ing.calories, locale) === 'invalid');
  const badProtein = ingredients.map((ing) => num(ing.protein, locale) === 'invalid');
  const badServings = servingParsed === 'invalid' || servingParsed === 0;
  const anyInvalid = badKcal.some(Boolean) || badProtein.some(Boolean) || badServings;
  // One message per bad field, naming the row and the field: a red border
  // alone said nothing to a screen reader or to anyone who cannot see red.
  const kcalError = (i: number) => (badKcal[i] ? t('recipe.badKcal', { n: i + 1 }) : undefined);
  const proteinError = (i: number) => (badProtein[i] ? t('recipe.badProtein', { n: i + 1 }) : undefined);
  const servingsError = badServings ? t('recipe.badServings') : undefined;
  const invalidMessages = [
    ...ingredients.flatMap((_, i) => [kcalError(i), proteinError(i)]),
    servingsError,
  ].filter((m): m is string => !!m);
  // Judged on the ROUNDED serving the form will be prefilled with: a pinch of
  // something over many servings rounded to 0 kcal and still enabled "Use
  // this", which then opened the form on an empty entry (#19).
  const canApply = !anyInvalid && perServing.kcal > 0;

  const dirty =
    name.trim() !== '' || ingredients.some((ing) => ing.name.trim() || ing.calories.trim() || ing.protein.trim());
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  /** A typed name, kcal or protein. Any of them typed by hand lets go of a
   *  picked food: the numbers are the user's now, and the grams line would
   *  rescale them back over what they typed. */
  function setIng(idx: number, field: 'name' | 'calories' | 'protein', value: string) {
    setIngredients((list) =>
      list.map((ing, i) => (i === idx ? { ...ing, [field]: value, food: undefined, grams: undefined } : ing)),
    );
  }
  /** A food from the index fills the row: its name, and the default portion's
   *  kcal, protein and weight (`defaultPortion`, the same one ⊕ logs). */
  function pickFood(idx: number, hit: FoodSearchHit, s: ServingOption) {
    haptics.tap();
    setIngredients((list) =>
      list.map((ing, i) =>
        i === idx
          ? {
              name: foodDisplayName(hit.description),
              calories: String(Math.round(s.kcal)),
              protein: String(Math.round(s.protein)),
              food: s.grams > 0 ? { grams: s.grams, kcal: s.kcal, protein: s.protein } : undefined,
              grams: s.grams > 0 ? formatDecimal(round1(s.grams), locale) : undefined,
            }
          : ing,
      ),
    );
    setActive(null);
  }
  /** The picked food's weight: kcal and protein follow it. */
  function setGrams(idx: number, value: string) {
    setIngredients((list) =>
      list.map((ing, i) => {
        if (i !== idx || !ing.food) return ing;
        const g = parseDecimal(value, locale);
        if (g == null || g <= 0) return { ...ing, grams: value };
        const k = g / ing.food.grams;
        return {
          ...ing,
          grams: value,
          calories: String(Math.round(ing.food.kcal * k)),
          protein: String(Math.round(ing.food.protein * k)),
        };
      }),
    );
  }
  function addIng() {
    setIngredients((list) => [...list, EMPTY]);
  }
  function removeIng(idx: number) {
    setIngredients((list) => (list.length <= 1 ? list : list.filter((_, i) => i !== idx)));
    setActive(null);
  }
  /** Bring a focused name, and the suggestions under it, into view. */
  function onNameFocus(idx: number) {
    setActive(idx);
    const y = rowY.current[idx];
    if (y != null && idx > 0) scrollRef.current?.scrollTo({ y: Math.max(0, y - 8), animated: true });
  }

  function apply() {
    if (!canApply) return;
    haptics.success();
    onApply({
      calories: perServing.kcal,
      protein: perServing.protein ?? undefined,
      mealLabel: name.trim(),
    });
  }

  return (
    <View style={styles.wrap}>
      <SubSheetHeader title={t('recipe.title')} titleRef={titleRef} onBack={onCancel} backTestID="recipe-back" />

      {/* A visible label (WCAG 3.3.2): the placeholder was the only one, and
          it went the moment anything was typed. */}
      <View style={styles.nameBox}>
        <Text style={styles.fieldLabel}>{t('recipe.namePlaceholder')}</Text>
        <SheetTextInput
          style={styles.input}
          value={name}
          onChangeText={setName}
          accessibilityLabel={t('recipe.namePlaceholder')}
          testID="recipe-name"
        />
      </View>

      <ScrollView ref={scrollRef} keyboardShouldPersistTaps="handled" style={styles.scroll}>
        <View style={styles.colHead}>
          <Text style={[styles.colLabel, styles.colName]}>{t('recipe.ingredient')}</Text>
          <Text style={[styles.colLabel, styles.colNum]}>{t('recipe.kcal')}</Text>
          {/* Spelled out (S18-17): "P" is jargon on a first read and a letter
              to a screen reader. With its unit (S25 r4 REC-1), the "g" lower
              case under the caps. The SAME size as KCAL (S25 r5): shrunk to
              fit one line it read as a footnote — it takes two lines instead. */}
          <Text style={[styles.colLabel, styles.colNum]} numberOfLines={2} testID="recipe-col-protein">
            {t('recipe.proteinShort')}
            {'\n'}
            <Text style={styles.colUnit}>(g)</Text>
          </Text>
          <View style={styles.colDel} />
        </View>
        {ingredients.map((ing, i) => (
          <View key={i} onLayout={(e) => (rowY.current[i] = e.nativeEvent.layout.y)}>
          <View style={styles.ingRow}>
            <SheetTextInput
              style={[styles.input, styles.colName]}
              // The name SEARCHES (S25 r5 REC-1): every ingredient used to be
              // two numbers typed from a label nobody had in hand.
              placeholder={t('recipe.ingredientSearch')}
              placeholderTextColor={colors.faint}
              value={ing.name}
              onChangeText={(v) => setIng(i, 'name', v)}
              onFocus={() => onNameFocus(i)}
              onBlur={() => setActive((a) => (a === i ? null : a))}
              autoCorrect={false}
              accessibilityLabel={t('recipe.ingredientA11y', { n: i + 1 })}
              accessibilityHint={t('recipe.ingredientHint')}
              testID={`recipe-ing-name-${i}`}
            />
            <SheetTextInput
              style={[styles.input, styles.colNum, badKcal[i] && styles.inputInvalid]}
              placeholder="0"
              placeholderTextColor={colors.faint}
              inputMode="decimal"
              {...kbProps}
              value={ing.calories}
              onChangeText={(v) => setIng(i, 'calories', v)}
              accessibilityLabel={t('recipe.kcalA11y', { n: i + 1 })}
              // RN 0.86 has no invalid state to set, so the field's own error
              // is its hint: read as the field is reached.
              accessibilityHint={kcalError(i)}
              testID={`recipe-ing-kcal-${i}`}
            />
            <SheetTextInput
              style={[styles.input, styles.colNum, badProtein[i] && styles.inputInvalid]}
              placeholder="0"
              placeholderTextColor={colors.faint}
              inputMode="decimal"
              {...kbProps}
              value={ing.protein}
              onChangeText={(v) => setIng(i, 'protein', v)}
              accessibilityLabel={t('recipe.proteinA11y', { n: i + 1 })}
              accessibilityHint={proteinError(i)}
              testID={`recipe-ing-protein-${i}`}
            />
            <TouchableOpacity
              style={[styles.colDel, styles.delBtn]}
              onPress={() => removeIng(i)}
              // The column is the target now; a hitSlop-only 24 dp ✕ measured
              // 24×17 to TalkBack (UX_AUDIT S22). The slop just spans the gaps.
              hitSlop={{ left: space.xs, right: space.xs }}
              accessibilityRole="button"
              accessibilityLabel={t('common.remove')}
            >
              <Ionicons name="close" size={font.small + 2} color={colors.danger} />
            </TouchableOpacity>
          </View>
          {/* The picked food's weight: kcal and protein follow it. */}
          {ing.food ? (
            <View style={styles.gramsRow} testID={`recipe-ing-portion-${i}`}>
              <Text style={styles.gramsLabel} importantForAccessibility="no" accessibilityElementsHidden>
                {t('recipe.portion')}
              </Text>
              <SheetTextInput
                style={[styles.input, styles.gramsInput]}
                inputMode="decimal"
                {...kbProps}
                value={ing.grams ?? ''}
                onChangeText={(v) => setGrams(i, v)}
                selectTextOnFocus
                maxLength={6}
                accessibilityLabel={t('recipe.gramsA11y', { n: i + 1 })}
                testID={`recipe-ing-grams-${i}`}
              />
              <Text style={styles.gramsLabel} importantForAccessibility="no" accessibilityElementsHidden>g</Text>
            </View>
          ) : null}
          {/* The food index's matches for the name being typed — the search
              list's own rows (`FoodHitText`), so a food reads the same here as
              in Search. A tap fills the row; typing on ignores them. */}
          {active === i && suggestions.length > 0 ? (
            <View style={styles.suggest} testID={`recipe-suggest-${i}`}>
              {suggestions.map((h, k) => {
                const s = defaultPortion(h.servings, h.description, unitSystem);
                if (!s) return null;
                const name = foodDisplayName(h.description);
                return (
                  <Pressable
                    key={`${h.source}-${h.id}`}
                    style={({ pressed }) => [styles.suggestRow, k > 0 && styles.suggestDivided, pressed && styles.pressed]}
                    onPress={() => pickFood(i, h, s)}
                    accessibilityRole="button"
                    accessibilityLabel={t('recipe.useFoodA11y', {
                      name,
                      portion: shortServingLabel(s, locale),
                      kcal: formatNumber(Math.round(s.kcal), locale),
                    })}
                    testID={`recipe-suggest-${i}-${k}`}
                  >
                    <FoodHitText description={h.description} serving={s} testIDSuffix={`recipe-${i}-${k}`} />
                  </Pressable>
                );
              })}
            </View>
          ) : null}
          </View>
        ))}
        <TouchableOpacity style={styles.addIng} onPress={addIng} hitSlop={8} accessibilityRole="button" testID="recipe-add-ing">
          <Text style={styles.addIngText}>{t('recipe.addIngredient')}</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Large text (S25 AX-6): "Per serving 0 k…" ran off the sheet beside
          the servings field; stacked, it reads on its own lines. */}
      <AdaptiveRow style={styles.footer} stackedStyle={styles.footerStacked} gap={space.md}>
        <View style={styles.servingsBox}>
          <Text style={styles.fieldLabel}>{t('recipe.servings')}</Text>
          <SheetTextInput
            style={[styles.input, styles.servingsInput, badServings && styles.inputInvalid]}
            placeholder="1"
            placeholderTextColor={colors.faint}
            inputMode="decimal"
            {...kbProps}
            value={servings}
            onChangeText={setServings}
            accessibilityLabel={t('recipe.servings')}
            accessibilityHint={servingsError}
            testID="recipe-servings"
          />
        </View>
        <View style={[styles.perServing, stacked && styles.perServingStacked]}>
          <Text style={styles.fieldLabel}>{t('recipe.perServing')}</Text>
          <Text style={styles.perValue} testID="recipe-per-serving">
            {withUnit(formatNumber(perServing.kcal, locale), t('today.kcal'))}
            {perServing.protein != null ? ` · ${t('entry.proteinAmount', { n: formatNumber(perServing.protein, locale) })}` : ''}
          </Text>
        </View>
      </AdaptiveRow>

      {anyInvalid || (totals.kcal > 0 && perServing.kcal <= 0) ? (
        <Text style={styles.invalidText} accessibilityLiveRegion="polite" testID="recipe-invalid">
          {anyInvalid ? invalidMessages.join('\n') : t('recipe.roundsToZero')}
        </Text>
      ) : null}
      {/* Why "Use this" is off, when no error above says (S25 ADD-6). */}
      {!canApply && !anyInvalid && totals.kcal <= 0 ? (
        <Text style={styles.applyHint} testID="recipe-apply-hint">{t('recipe.applyHint')}</Text>
      ) : null}
      <TouchableOpacity
        style={[styles.apply, !canApply && styles.applyDisabled]}
        onPress={apply}
        disabled={!canApply}
        accessibilityRole="button"
        accessibilityState={{ disabled: !canApply }}
        accessibilityHint={!canApply && !anyInvalid && totals.kcal <= 0 ? t('recipe.applyHint') : undefined}
        testID="recipe-apply"
      >
        <Text style={styles.applyText}>{t('recipe.useThis')}</Text>
      </TouchableOpacity>
    </View>
  );
}

const createStyles = ({ colors }: Theme) => StyleSheet.create({
  /** A real 44/48 target around the text (it measured ~19 dp with only a
   *  hitSlop, which TalkBack and Switch Access do not see — UX_AUDIT S22);
   *  the negative margin keeps the header row its old height. */
  // `flexShrink` here and on `scroll`: with the keyboard up the sheet is
  // shorter than the builder, and a fixed-height list pushed "Use this" half
  // under the keyboard at six ingredients (Android QA, UX_AUDIT S22). The list
  // is what gives up the height; the footer and the button stay whole.
  wrap: { minHeight: 320, gap: space.sm, flexShrink: 1 },
  scroll: { maxHeight: 360, flexShrink: 1 },
  // Bottom-aligned: KCAL sits on the line PROTEIN's "(g)" does.
  colHead: { flexDirection: 'row', alignItems: 'flex-end', gap: space.xs, marginBottom: space.xs },
  colLabel: { fontSize: font.tiny, color: colors.muted, fontWeight: '600', textTransform: 'uppercase' },
  colUnit: { textTransform: 'none' },
  colName: { flex: 1 },
  colNum: { width: 60, textAlign: 'center' },
  gramsRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginBottom: space.sm, marginTop: -space.xs / 2 },
  gramsLabel: { fontSize: font.small, color: colors.muted, fontWeight: '600' },
  gramsInput: { width: 80, textAlign: 'center', paddingVertical: space.xs, minHeight: TARGET },
  suggest: {
    borderWidth: 1,
    borderColor: colors.lineStrong,
    borderRadius: radius.md,
    backgroundColor: colors.card,
    marginBottom: space.sm,
  },
  suggestRow: { paddingHorizontal: space.md, paddingVertical: space.sm, minHeight: TARGET, justifyContent: 'center' },
  suggestDivided: { borderTopWidth: 1, borderTopColor: colors.line },
  pressed: { opacity: 0.6 },
  colDel: { width: TARGET, alignItems: 'center' },
  delBtn: { minHeight: TARGET, justifyContent: 'center' },
  ingRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginBottom: space.xs },
  input: {
    backgroundColor: colors.inputBg,
    borderWidth: 1,
    // `lineStrong`: an input's edge has to clear 3:1 (WCAG 1.4.11).
    borderColor: colors.lineStrong,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    fontSize: font.body,
    color: colors.ink,
  },
  del: { color: colors.danger, fontSize: font.small, fontWeight: '700' },
  inputInvalid: { borderColor: colors.danger, borderWidth: 2 },
  invalidText: { fontSize: font.small, color: colors.danger },
  addIng: { paddingVertical: space.sm },
  addIngText: { fontSize: font.small, color: colors.teal, fontWeight: '700' },
  footer: { alignItems: 'flex-end', justifyContent: 'space-between', marginTop: space.xs },
  footerStacked: { justifyContent: 'flex-start' },
  nameBox: { gap: space.xs },
  servingsBox: { gap: space.xs },
  fieldLabel: { fontSize: font.small, color: colors.muted, fontWeight: '600' },
  servingsInput: { width: 90, textAlign: 'center' },
  perServing: { alignItems: 'flex-end', gap: space.xs },
  perServingStacked: { alignItems: 'flex-start' },
  perValue: { fontSize: font.body, color: colors.ink, fontWeight: '700' },
  apply: { backgroundColor: colors.ink, borderRadius: radius.md, paddingVertical: space.lg, alignItems: 'center', marginTop: space.sm },
  applyDisabled: { opacity: 0.4 },
  applyHint: { fontSize: font.small, color: colors.muted, textAlign: 'center' },
  applyText: { color: colors.onInk, fontWeight: '700', fontSize: font.h3 },
});
