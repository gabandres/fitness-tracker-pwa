import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { type FoodSearchHit, type ServingOption, defaultPortion, foodDisplayName, withUnit } from '@macrolog/core';
import { AdaptiveRow } from '@/components/AdaptiveRow';
import { FoodHitText, shortServingLabel } from '@/components/FoodHitText';
import { SheetTextInput } from '@/components/SheetTextInput';
import Ionicons from '@/components/Icon';
import { type Locale, useLocale, useT } from '@/i18n';
import { formatDecimal, parseDecimal } from '@/lib/entry-input';
import { localSearch, warmFoodIndex } from '@/lib/localFoodSearch';
import { useUnitSystem } from '@/lib/use-unit-system';
import { formatNumber } from '@/lib/date-format';
import * as haptics from '@/lib/haptics';
import { announce } from '@/lib/a11y';
import { useStacked } from '@/lib/font-scale';
import { stepPortion } from '@/lib/portion-step';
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
  /** Close the whole add sheet — Cancel, top right (S25 r6 TL-8). */
  onClose?: () => void;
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
export function RecipeBuilder({ onApply, onCancel, onClose, onDirtyChange }: Props) {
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
  // No ingredient row until asked for (S25 r17 REC-1): a bare "Search a food" in the
  // middle of the form was the screen's only action and did not say so. The
  // "+ Add ingredient" row is, and the list grows under it.
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  /** The row "+ Add ingredient" just made: its name field takes the focus. */
  const [addedAt, setAddedAt] = useState<number | null>(null);
  // The row whose name field has focus: its typed name searches the food
  // index (S25 r5 REC-1). Null when no name is being typed.
  const [active, setActive] = useState<number | null>(null);
  // The faint "Use this" was tapped: its reason shows from then on (S25 r24 FORM-3).
  const [applyAsked, setApplyAsked] = useState(false);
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
  // The last ingredient row holds something: only then may another be added.
  const lastIng = ingredients[ingredients.length - 1];
  const lastFilled = !!(lastIng?.food || lastIng?.name.trim() || lastIng?.calories.trim() || lastIng?.protein.trim());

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
  /** − / + on a picked food's portion: half its picked portion a step, the
   *  stepper Check and add uses (`stepPortion`). */
  function stepGrams(idx: number, dir: 1 | -1) {
    const ing = ingredients[idx];
    if (!ing?.food) return;
    const now = parseDecimal(ing.grams ?? '', locale) ?? ing.food.grams;
    const next = stepPortion(now, dir, ing.food.grams / 2);
    if (next == null) return;
    haptics.selection();
    setGrams(idx, formatDecimal(next, locale));
  }
  function addIng() {
    setAddedAt(ingredients.length);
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
      <SubSheetHeader
        title={t('recipe.title')}
        titleRef={titleRef}
        onBack={onCancel}
        onClose={onClose}
        backTestID="recipe-back"
        closeTestID="recipe-close"
        // The confirm top right, as every logging sheet's (S25 r21 SAVE-1):
        // it was a faint slab at the foot. Faint until a serving has
        // calories; a faint tap says what is missing.
        confirm={{
          label: t('recipe.useThis'),
          onPress: apply,
          disabled: !canApply,
          onDisabledPress: () => {
            haptics.tap();
            setApplyAsked(true);
            announce(anyInvalid ? invalidMessages.join(' ') : totals.kcal > 0 ? t('recipe.roundsToZero') : t('recipe.applyHint'));
          },
          accessibilityHint: !canApply && !anyInvalid && totals.kcal <= 0 ? t('recipe.applyHint') : undefined,
          testID: 'recipe-apply',
        }}
      />

      {/* A visible label (WCAG 3.3.2): the placeholder was the only one, and
          it went the moment anything was typed. */}
      <View style={styles.nameBox}>
        <Text style={styles.fieldLabel}>{t('recipe.namePlaceholder')}</Text>
        <SheetTextInput
          style={styles.input}
          value={name}
          onChangeText={setName}
          // An example, so the empty box says what goes in it (S25 r21 REC-3).
          placeholder={t('recipe.nameExample')}
          placeholderTextColor={colors.faint}
          accessibilityLabel={t('recipe.namePlaceholder')}
          testID="recipe-name"
        />
      </View>

      {/* What the search fields below are FOR (S25 r7 TL-25): an unlabelled
          "Search a food" under the name read as a second, unrelated field. */}
      <Text style={[styles.fieldLabel, styles.ingHead]} accessibilityRole="header" testID="recipe-ingredients-head">
        {t('recipe.ingredients')}
      </Text>
      <ScrollView ref={scrollRef} keyboardShouldPersistTaps="handled" style={styles.scroll}>
        {/* One block per ingredient (S25 r6 TL-2): the name searches; a picked
            food gets a portion stepper and its numbers as plain text; a name
            of one's own gets two number fields, each with its unit beside it.
            No column header, so nothing wraps over a 60 dp field. */}
        {ingredients.map((ing, i) => {
          const hasContent = !!(ing.name.trim() || ing.calories.trim() || ing.protein.trim());
          const grams = ing.food ? parseDecimal(ing.grams ?? '', locale) : null;
          const canLess = ing.food != null && stepPortion(grams ?? ing.food.grams, -1, ing.food.grams / 2) != null;
          const kcalNum = val(num(ing.calories, locale));
          const proteinNum = val(num(ing.protein, locale));
          return (
            <View
              key={i}
              style={[styles.ingBlock, i > 0 && styles.ingDivided]}
              onLayout={(e) => (rowY.current[i] = e.nativeEvent.layout.y)}
            >
              <View style={styles.ingRow}>
                <SheetTextInput
                  style={[styles.input, styles.ingName]}
                  // The name SEARCHES (S25 r5 REC-1): every ingredient used to be
                  // two numbers typed from a label nobody had in hand.
                  placeholder={t('recipe.ingredientSearch')}
                  placeholderTextColor={colors.faint}
                  value={ing.name}
                  onChangeText={(v) => setIng(i, 'name', v)}
                  onFocus={() => onNameFocus(i)}
                  onBlur={() => setActive((a) => (a === i ? null : a))}
                  autoCorrect={false}
                  autoFocus={addedAt === i}
                  accessibilityLabel={t('recipe.ingredientA11y', { n: i + 1 })}
                  accessibilityHint={t('recipe.ingredientHint')}
                  testID={`recipe-ing-name-${i}`}
                />
                {/* Only on a row with something to remove, and neutral: a red ×
                    on every empty row read as an error. */}
                {hasContent || ingredients.length > 1 ? (
                  <TouchableOpacity
                    style={styles.delBtn}
                    onPress={() => removeIng(i)}
                    accessibilityRole="button"
                    accessibilityLabel={t('recipe.removeA11y', { n: i + 1 })}
                    testID={`recipe-ing-remove-${i}`}
                  >
                    <Ionicons name="close" size={20} color={colors.muted} />
                  </TouchableOpacity>
                ) : null}
              </View>
              {/* A picked food: − weight + and what that weight adds. */}
              {ing.food ? (
                <View style={styles.portionRow} testID={`recipe-ing-portion-${i}`}>
                  <View style={styles.stepper}>
                    <Pressable
                      style={({ pressed }) => [styles.step, pressed && styles.pressed]}
                      onPress={() => stepGrams(i, -1)}
                      disabled={!canLess}
                      accessibilityRole="button"
                      accessibilityState={{ disabled: !canLess }}
                      accessibilityLabel={t('recipe.lessA11y', { n: i + 1 })}
                      testID={`recipe-ing-less-${i}`}
                    >
                      <Ionicons name="remove" size={20} color={canLess ? colors.ink : colors.faint} />
                    </Pressable>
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
                    <Text style={styles.unit} importantForAccessibility="no" accessibilityElementsHidden>g</Text>
                    <Pressable
                      style={({ pressed }) => [styles.step, pressed && styles.pressed]}
                      onPress={() => stepGrams(i, 1)}
                      accessibilityRole="button"
                      accessibilityLabel={t('recipe.moreA11y', { n: i + 1 })}
                      testID={`recipe-ing-more-${i}`}
                    >
                      <Ionicons name="add" size={20} color={colors.ink} />
                    </Pressable>
                  </View>
                  <Text style={styles.adds} testID={`recipe-ing-numbers-${i}`}>
                    {withUnit(formatNumber(kcalNum ?? 0, locale), t('today.kcal'))}
                    {proteinNum != null ? ` · ${t('entry.proteinAmount', { n: formatNumber(proteinNum, locale) })}` : ''}
                  </Text>
                </View>
              ) : null}
              {/* A name of one's own: its numbers, each unit beside its field. */}
              {!ing.food && hasContent ? (
                <View style={styles.numsRow}>
                  <View style={styles.numBox}>
                    <SheetTextInput
                      style={[styles.input, styles.numInput, badKcal[i] && styles.inputInvalid]}
                      placeholder="0"
                      placeholderTextColor={colors.faint}
                      inputMode="decimal"
                      {...kbProps}
                      value={ing.calories}
                      onChangeText={(v) => setIng(i, 'calories', v)}
                      accessibilityLabel={t('recipe.kcalA11y', { n: i + 1 })}
                      // RN 0.86 has no invalid state to set, so the field's own
                      // error is its hint: read as the field is reached.
                      accessibilityHint={kcalError(i)}
                      testID={`recipe-ing-kcal-${i}`}
                    />
                    <Text style={styles.unit} importantForAccessibility="no" accessibilityElementsHidden>
                      {t('today.kcal')}
                    </Text>
                  </View>
                  <View style={styles.numBox}>
                    <SheetTextInput
                      style={[styles.input, styles.numInput, badProtein[i] && styles.inputInvalid]}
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
                    <Text style={styles.unit} importantForAccessibility="no" accessibilityElementsHidden>
                      {t('recipe.gProtein')}
                    </Text>
                  </View>
                </View>
              ) : null}
              {/* The food index's matches for the name being typed — the search
                  list's own rows (`FoodHitText`), so a food reads the same here
                  as in Search. A tap fills the row; typing on ignores them. */}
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
                          portion: shortServingLabel(s, locale, unitSystem),
                          kcal: formatNumber(Math.round(s.kcal), locale),
                        })}
                        testID={`recipe-suggest-${i}-${k}`}
                      >
                        <FoodHitText description={h.description} serving={s} testIDSuffix={`recipe-${i}-${k}`} unitSystem={unitSystem} />
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
            </View>
          );
        })}
        {/* Only once the last row holds something (S25 r7 TL-25): beside an
            empty first row it was a second way to start, and a second empty
            row was all it could make. With no row yet it IS the way to start
            (S25 r17 REC-1). */}
        {ingredients.length === 0 || lastFilled ? (
          <TouchableOpacity style={styles.addIng} onPress={addIng} accessibilityRole="button" testID="recipe-add-ing">
            <Text style={styles.addIngText}>{t('recipe.addIngredient')}</Text>
          </TouchableOpacity>
        ) : null}
        {/* What a row holds, before there is one (S25 r26 REC-5): an empty
            recipe was a lone button over a blank half sheet. */}
        {ingredients.length === 0 ? (
          <Text style={styles.example} testID="recipe-ing-example">
            {t(unitSystem === 'metric' ? 'recipe.ingredientExampleMetric' : 'recipe.ingredientExampleUs')}
          </Text>
        ) : null}
      </ScrollView>

      {/* What happens next (S25 r22 REC-4), right above the servings it
          divides by (S25 r26 REC-5): under the footer it read as a footnote
          to the result, below the sheet's half-empty space. */}
      <Text style={styles.applyHint} testID="recipe-how">{t('recipe.howItWorks')}</Text>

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
        {/* Only once an ingredient has calories (S25 r8 REC-1): a bold "Per
            serving 0 kcal" over an empty recipe was a result with nothing
            behind it. */}
        {totals.kcal > 0 ? (
          <View style={[styles.perServing, stacked && styles.perServingStacked]}>
            <Text style={styles.fieldLabel}>{t('recipe.perServing')}</Text>
            <Text style={styles.perValue} testID="recipe-per-serving">
              {withUnit(formatNumber(perServing.kcal, locale), t('today.kcal'))}
              {perServing.protein != null ? ` · ${t('entry.proteinAmount', { n: formatNumber(perServing.protein, locale) })}` : ''}
            </Text>
          </View>
        ) : null}
      </AdaptiveRow>

      {anyInvalid || (totals.kcal > 0 && perServing.kcal <= 0) ? (
        <Text style={styles.invalidText} accessibilityLiveRegion="polite" testID="recipe-invalid">
          {anyInvalid ? invalidMessages.join('\n') : t('recipe.roundsToZero')}
        </Text>
      ) : null}
      {/* Why "Use this" is off, when no error above says (S25 ADD-6) —
          once its faint tap asked (S25 r24 FORM-3), as on every form. */}
      {applyAsked && !canApply && !anyInvalid && totals.kcal <= 0 ? (
        <Text style={styles.applyHint} testID="recipe-apply-hint">{t('recipe.applyHint')}</Text>
      ) : null}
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
  // One block per ingredient (S25 r6 TL-2), a hairline between blocks.
  ingBlock: { gap: space.xs, paddingVertical: space.xs },
  ingDivided: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  ingName: { flex: 1 },
  // A picked food: the stepper Check and add draws (48 dp boxes), then what it adds.
  portionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: space.sm },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  step: {
    width: 48, height: 48, borderRadius: radius.md, borderWidth: 1,
    borderColor: colors.lineStrong, backgroundColor: colors.inputBg, alignItems: 'center', justifyContent: 'center',
  },
  gramsInput: { minWidth: 72, minHeight: 48, textAlign: 'center', fontWeight: '700', paddingVertical: 0 },
  adds: { fontSize: font.small, color: colors.muted, fontWeight: '600', flexShrink: 1 },
  unit: { fontSize: font.small, color: colors.muted, fontWeight: '600' },
  // A name of one's own: two number fields, each unit beside its field.
  numsRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.md },
  numBox: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  numInput: { minWidth: 80, minHeight: TARGET, textAlign: 'center' },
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
  delBtn: { width: TARGET, minHeight: TARGET, alignItems: 'center', justifyContent: 'center' },
  ingRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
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
  inputInvalid: { borderColor: colors.danger, borderWidth: 2 },
  invalidText: { fontSize: font.small, color: colors.danger },
  // An outlined full-width row, not a teal text link (S25 r20 REC-2): on an
  // empty recipe it is the screen's only action, and read as a footnote.
  addIng: {
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.lineStrong,
    borderRadius: radius.md,
    backgroundColor: colors.inputBg,
    marginTop: space.xs,
  },
  addIngText: { fontSize: font.body, color: colors.ink, fontWeight: '700' },
  footer: { alignItems: 'flex-end', justifyContent: 'space-between', marginTop: space.xs },
  footerStacked: { justifyContent: 'flex-start' },
  nameBox: { gap: space.xs },
  // The Ingredients heading sits on the list it names (S25 r7 TL-25).
  ingHead: { marginBottom: -space.xs },
  servingsBox: { gap: space.xs },
  fieldLabel: { fontSize: font.small, color: colors.muted, fontWeight: '600' },
  // Wide enough to read as a field, not a chip (S25 r21 REC-3: it was 90).
  servingsInput: { width: 120, textAlign: 'center' },
  perServing: { alignItems: 'flex-end', gap: space.xs },
  perServingStacked: { alignItems: 'flex-start' },
  perValue: { fontSize: font.body, color: colors.ink, fontWeight: '700' },
  applyHint: { fontSize: font.small, color: colors.muted },
  // Muted, not `faint`: it is read, not a placeholder (contrast).
  example: { fontSize: font.small, color: colors.muted, fontStyle: 'italic', marginTop: space.xs },
});
