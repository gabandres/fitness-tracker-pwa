import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SheetTextInput } from '@/components/SheetTextInput';
import { parseRecipeFromHtml, type ParsedRecipe, withUnit } from '@macrolog/core';
import { useLocale, useT } from '@/i18n';
import { SubSheetHeader } from '@/components/SubSheetHeader';
import { formatNumber } from '@/lib/date-format';
import * as haptics from '@/lib/haptics';
import { useStacked } from '@/lib/font-scale';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { font, radius, space, TARGET } from '@/theme';
import type { RecipeEstimate } from '@/components/RecipeBuilder';

interface Props {
  onApply: (estimate: RecipeEstimate) => void;
  onCancel: () => void;
  /** Close the whole add sheet — Cancel, top right (S25 r6 TL-8). */
  onClose?: () => void;
  /** Whether a URL has been typed — see RecipeBuilder's prop of the same name. */
  onDirtyChange?: (dirty: boolean) => void;
}

const FETCH_TIMEOUT_MS = 8000;
// A browser-ish UA — some recipe sites 403 the default RN agent.
const UA = 'Mozilla/5.0 (compatible; IgniaRecipeImporter/1.0; +https://ignia.fit)';

/** The URL to fetch, or null for anything that is not an http(s) URL. Out of
 *  the component because the React Compiler skips one holding a `throw`
 *  inside `try`. */
function httpHref(raw: string): string | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('scheme');
    return u.href;
  } catch {
    return null;
  }
}

/**
 * Recipe-URL import (mobile). Unlike the web, React Native's fetch is not
 * CORS-bound, so the app fetches the recipe page directly and parses its
 * JSON-LD via the shared core parser (`parseRecipeFromHtml`) — no Cloud
 * Function needed. When the page publishes nutrition, one serving is emitted
 * to prefill the manual form (same path as the recipe builder).
 */
export function RecipeImport({ onApply, onCancel, onClose, onDirtyChange }: Props) {
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createStyles);
  const stacked = useStacked();
  const { colors } = useTheme();
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ParsedRecipe | null>(null);

  const perServingKcal = result?.perServing?.calories ?? 0;
  const perServingProtein = result?.perServing?.protein ?? null;
  const canApply = perServingKcal > 0;

  const dirty = url.trim() !== '';
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const noUrl = url.trim() === '';

  async function fetchRecipe() {
    const raw = url.trim();
    if (loading) return;
    // Unreachable from the button (off while empty); the keyboard's Go can
    // still land here.
    if (!raw) {
      setError(t('recipeImport.errEmpty'));
      return;
    }
    const href = httpHref(raw);
    if (href == null) {
      setError(t('recipeImport.errInvalidUrl'));
      return;
    }
    setLoading(true);
    setError(null);
    setResult(null);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    // An async body with `.catch`/`.finally` chained on, not a try statement:
    // the React Compiler skips a component holding `try/finally` or a `throw`
    // inside `try`. The early `return` still ends the body; the timer and the
    // spinner are still cleared on every path.
    await (async () => {
      const res = await fetch(href, {
        headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml' },
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`status ${res.status}`);
      const html = await res.text();
      const parsed = parseRecipeFromHtml(html);
      if (!parsed || parsed.perServing?.calories == null) {
        setError(t('recipeImport.noNutrition'));
        return;
      }
      haptics.success();
      setResult(parsed);
    })()
      .catch(() => {
        setError(t('recipeImport.errFetch'));
      })
      .finally(() => {
        clearTimeout(timer);
        setLoading(false);
      });
  }

  function apply() {
    if (!result || !canApply) return;
    haptics.success();
    onApply({
      calories: perServingKcal,
      protein: perServingProtein ?? undefined,
      mealLabel: result.name.trim(),
    });
  }

  return (
    <View style={styles.wrap}>
      <SubSheetHeader title={t('recipeImport.title')} onBack={onCancel} onClose={onClose} backTestID="recipe-import-back" closeTestID="recipe-import-close" />
      {/* ONE instruction, with its example (S25 r4 IMP-2): the sheet said
          "paste a recipe URL" and then, under the field, "paste a link to a
          recipe page" — the same sentence twice, the first in jargon. The
          example is what tells a user what kind of page works. */}
      <Text style={styles.desc} testID="recipe-import-desc">{t('recipeImport.desc')}</Text>

      {/* Large text (S25 AX-11): the link field full width, Import under it
          — beside it the field was ~30% of the sheet. */}
      <View style={[styles.row, stacked && styles.rowStacked]}>
        <SheetTextInput
          style={[styles.input, styles.urlInput, stacked && styles.urlInputStacked]}
          placeholder={t('recipeImport.urlPlaceholder')}
          placeholderTextColor={colors.faint}
          value={url}
          onChangeText={(v) => { setUrl(v); if (error) setError(null); }}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          returnKeyType="go"
          onSubmitEditing={fetchRecipe}
          // Named: the placeholder "https://…" was all a screen reader had
          // to go on, and it is gone once anything is typed (S21).
          accessibilityLabel={t('recipeImport.urlA11y')}
          testID="recipe-import-url"
        />
        {/* Off until there is a link (S25 r3 IMP-1), with its reason drawn
            under the row and spoken as the hint — live-but-useless was the
            r2 answer and the reviewer read it as broken. */}
        <TouchableOpacity
          style={[styles.fetchBtn, stacked && styles.fetchBtnStacked, (loading || noUrl) && styles.btnDisabled]}
          onPress={fetchRecipe}
          disabled={loading || noUrl}
          accessibilityRole="button"
          accessibilityHint={noUrl ? t('recipeImport.errEmpty') : undefined}
          // The fetch can take up to 8 s; "busy" is what tells a screen
          // reader the tap landed (audit #19).
          accessibilityState={{ disabled: loading || noUrl, busy: loading }}
          testID="recipe-import-fetch"
        >
          <Text style={styles.fetchText}>
            {loading ? t('recipeImport.fetching') : t('recipeImport.fetch')}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Why Import is off is the line above (and Import's spoken hint). */}
      {error ? (
        <Text style={styles.error} accessibilityRole="alert" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}

      {/* How to get a link, while there is nothing else to show (S25 r8
          TL-26): the sheet was 70% empty under one field, and "paste a link"
          assumed the user knew where a recipe's link comes from. A Paste
          button would need a clipboard module no installed binary has. */}
      {!result && !error && !loading ? (
        <View style={styles.how} testID="recipe-import-how">
          <Text style={styles.howTitle} accessibilityRole="header">{t('recipeImport.howTitle')}</Text>
          {(['recipeImport.how1', 'recipeImport.how2', 'recipeImport.how3'] as const).map((k, i) => (
            <View key={k} style={styles.howRow}>
              <View style={styles.howNum} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                <Text style={styles.howNumText}>{formatNumber(i + 1, locale)}</Text>
              </View>
              <Text style={styles.howText}>{t(k)}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {result ? (
        <ScrollView keyboardShouldPersistTaps="handled" style={styles.resultScroll}>
          <View style={styles.resultCard}>
            <Text style={styles.resultName}>{result.name || t('recipeImport.untitled')}</Text>
            <Text style={styles.resultMeta}>
              {withUnit(formatNumber(perServingKcal, locale), t('today.kcal'))}
              {perServingProtein != null
                ? ` · ${t('entry.proteinAmount', { n: formatNumber(perServingProtein, locale, { maximumFractionDigits: 1 }) })}`
                : ''}
              {' '}{t('recipeImport.perServing')}
              {result.servings ? ` · ${t('recipeImport.servings', { n: result.servings })}` : ''}
            </Text>
            {result.ingredients.length ? (
              <Text style={styles.resultIng}>
                {t('recipeImport.ingredientCount', { n: result.ingredients.length })}
              </Text>
            ) : null}
          </View>
        </ScrollView>
      ) : null}

      {result && !canApply ? (
        // A page whose nutrition says 0 kcal a serving (an empty or broken
        // JSON-LD block) left "Use this" greyed out with no reason (#19).
        <Text style={styles.error} testID="recipe-import-no-kcal">
          {t('recipeImport.noKcal')}
        </Text>
      ) : null}
      {result ? (
        <TouchableOpacity
          style={[styles.apply, !canApply && styles.btnDisabled]}
          onPress={apply}
          disabled={!canApply}
          accessibilityRole="button"
          accessibilityState={{ disabled: !canApply }}
          testID="recipe-import-apply"
        >
          <Text style={styles.applyText}>{t('recipeImport.useThis')}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const createStyles = ({ colors }: Theme) => StyleSheet.create({
  /** A real 44/48 target around the text (it measured ~19 dp with only a
   *  hitSlop, which TalkBack and Switch Access do not see — UX_AUDIT S22);
   *  the negative margin keeps the header row its old height. */
  wrap: { minHeight: 320, gap: space.sm },
  desc: { fontSize: font.small, color: colors.muted, lineHeight: 18 },
  row: { flexDirection: 'row', gap: space.xs, alignItems: 'center' },
  input: {
    backgroundColor: colors.inputBg,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    color: colors.ink,
    fontSize: font.body,
  },
  urlInput: { flex: 1 },
  rowStacked: { flexDirection: 'column', alignItems: 'stretch', gap: space.sm },
  urlInputStacked: { flex: 0 },
  fetchBtnStacked: { alignSelf: 'flex-start' },
  fetchBtn: {
    // A full target (#19): it measured ~34 dp tall with only its padding.
    minHeight: TARGET,
    justifyContent: 'center',
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.ink,
    borderRadius: radius.pill,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  btnDisabled: { opacity: 0.4 },
  fetchText: { fontSize: font.small, fontWeight: '800', color: colors.ink },
  error: { fontSize: font.small, color: colors.danger, lineHeight: 18 },
  resultScroll: { maxHeight: 180 },
  how: { marginTop: space.md, gap: space.sm, padding: space.md, borderRadius: radius.md, backgroundColor: colors.card },
  howTitle: { fontSize: font.body, fontWeight: '800', color: colors.ink },
  howRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  howNum: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  howNumText: { fontSize: font.tiny, fontWeight: '800', color: colors.onInk },
  howText: { flex: 1, fontSize: font.small, color: colors.ink, lineHeight: 20 },
  resultCard: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    padding: space.md,
    gap: 2,
  },
  resultName: { fontSize: font.body, color: colors.ink, fontWeight: '700' },
  resultMeta: { fontSize: font.small, color: colors.muted },
  resultIng: { fontSize: font.small, color: colors.faint, marginTop: 2 },
  apply: {
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    paddingVertical: space.md,
    alignItems: 'center',
  },
  applyText: { fontSize: font.body, fontWeight: '800', color: colors.onFill },
});
