import Ionicons from '@/components/Icon';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { Touchable } from '@/components/Touchable';
import { bodyWeightUnit, parseYmd, toDisplayWeight, type UnitSystem, type WeeklyReview } from '@macrolog/core';
import { useLocale, useT } from '@/i18n';
import { plural } from '@/i18n/grammar';
import { formatDayRange, formatNumber } from '@/lib/date-format';
import { ACCESSIBILITY_FONT_SCALE, useStacked } from '@/lib/font-scale';
import * as haptics from '@/lib/haptics';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { font, radius, space, TARGET } from '@/theme';

/**
 * Today's retention cards (`docs/research/retention-levers.md`,
 * 2026-12-17). Both are Nudges: they take Today's single Nudge slot
 * (`useTodayNudge`), so they never stack with each other, the reminders ask or
 * anything else; their gates are pure in `lib/today-gate.ts` and their
 * per-device memory is `lib/retention-cards.ts`.
 *
 * Same card shape as `ReminderAskCard`: an outlined secondary action, because
 * Today's one filled button is the + button.
 */

/** These cards sit between the hero and the diary: uncapped at AX5 one of them
 *  filled three screens (UX r7 t-today-P-IOS-01-1). */
const CARD_TEXT_MAX = 1.6;

/**
 * Lever 5 — "Welcome back. Start with today." After 3+ whole days without a
 * log. Calm on purpose (Lally 2010: a missed day does not break a habit; the
 * "I already blew it" spiral is the dropout path): no count of missed days, no
 * request to fill them in, nothing red. One action, the add sheet; a close
 * cross for the rest. Goes by itself with today's first entry.
 */
export function WelcomeBackCard({ onLog, onDismiss }: { onLog: () => void; onDismiss: () => void }) {
  const t = useT();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const stacked = useStacked(ACCESSIBILITY_FONT_SCALE);
  return (
    <View style={styles.card} testID="welcome-back-card">
      <View style={[styles.headRow, stacked && styles.headStacked]}>
        <Text style={[styles.title, styles.flex, stacked && styles.flat]} maxFontSizeMultiplier={CARD_TEXT_MAX} accessibilityRole="header">
          {t('welcomeBack.title')}
        </Text>
        <Touchable
          style={[styles.close, stacked && styles.closeStacked]}
          onPress={() => {
            haptics.tap();
            onDismiss();
          }}
          accessibilityRole="button"
          accessibilityLabel={t('common.dismiss')}
          testID="welcome-back-dismiss"
        >
          <Ionicons name="close" size={18} color={colors.muted} />
        </Touchable>
      </View>
      <Text style={styles.body} maxFontSizeMultiplier={CARD_TEXT_MAX}>{t('welcomeBack.body')}</Text>
      <View style={styles.actions}>
        <Touchable
          style={styles.secondary}
          onPress={() => {
            haptics.tap();
            onLog();
          }}
          accessibilityRole="button"
          accessibilityLabel={t('welcomeBack.log')}
          testID="welcome-back-log"
        >
          <Text style={styles.secondaryText} maxFontSizeMultiplier={CARD_TEXT_MAX}>{t('welcomeBack.log')}</Text>
        </Touchable>
      </View>
    </View>
  );
}

/** Which steps to show: Android's launcher flow, else iOS's (web previews
 *  read as iOS). */
export function widgetSteps(os: string): readonly ['widgetAsk.android1' | 'widgetAsk.ios1', 'widgetAsk.android2' | 'widgetAsk.ios2', 'widgetAsk.android3' | 'widgetAsk.ios3'] {
  return os === 'android'
    ? ['widgetAsk.android1', 'widgetAsk.android2', 'widgetAsk.android3']
    : ['widgetAsk.ios1', 'widgetAsk.ios2', 'widgetAsk.ios3'];
}

/**
 * Lever 8 — "Add Ignia to your home screen", once (`wantsWidgetAsk`). A drawn
 * picture of the widget (theme tokens, so it reads in light and dark and adds
 * no image to the bundle), then the steps for this platform behind one tap.
 *
 * `react-native-android-widget` 0.21 has no pin-widget request (Android's
 * `requestPinAppWidget` would need a native module and a new binary), so both
 * platforms get steps. Opening the steps or dismissing marks it seen for good;
 * an opened card stays until Done so the steps can be read.
 */
export function WidgetAskCard({
  expanded,
  onExpand,
  onDone,
}: {
  expanded: boolean;
  onExpand: () => void;
  onDone: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const stacked = useStacked(ACCESSIBILITY_FONT_SCALE);
  const steps = widgetSteps(Platform.OS);
  return (
    <View style={styles.card} testID="widget-ask-card">
      <View style={[styles.headRow, stacked && styles.headStacked]}>
        {/* The picture: the Today widget's face, kcal left over protein left. */}
        <View
          style={styles.widget}
          accessible
          accessibilityRole="image"
          accessibilityLabel={t('widgetAsk.pictureA11y')}
          testID="widget-ask-picture"
        >
          <View style={styles.widgetRing}>
            <Text style={styles.widgetNum} maxFontSizeMultiplier={1.2}>
              {formatNumber(1240, locale)}
            </Text>
          </View>
          <Text style={styles.widgetCaption} numberOfLines={1} maxFontSizeMultiplier={1.2}>
            {t('widgetAsk.pictureKcal')}
          </Text>
        </View>
        <View style={[styles.flex, stacked && styles.flat]}>
          <Text style={styles.title} maxFontSizeMultiplier={CARD_TEXT_MAX} accessibilityRole="header">
            {t('widgetAsk.title')}
          </Text>
          <Text style={styles.body} maxFontSizeMultiplier={CARD_TEXT_MAX}>{t('widgetAsk.body')}</Text>
        </View>
        {expanded ? null : (
          <Touchable
            style={[styles.close, stacked && styles.closeStacked]}
            onPress={() => {
              haptics.tap();
              onDone();
            }}
            accessibilityRole="button"
            accessibilityLabel={t('common.dismiss')}
            testID="widget-ask-dismiss"
          >
            <Ionicons name="close" size={18} color={colors.muted} />
          </Touchable>
        )}
      </View>
      {expanded ? (
        <View style={styles.steps} testID="widget-ask-steps" accessibilityLiveRegion="polite">
          {steps.map((k, i) => (
            <Text key={k} style={styles.body} maxFontSizeMultiplier={CARD_TEXT_MAX}>
              {`${formatNumber(i + 1, locale)}. ${t(k)}`}
            </Text>
          ))}
        </View>
      ) : null}
      <View style={styles.actions}>
        {expanded ? (
          <Touchable
            style={styles.secondary}
            onPress={() => {
              haptics.tap();
              onDone();
            }}
            accessibilityRole="button"
            accessibilityLabel={t('common.done')}
            testID="widget-ask-done"
          >
            <Text style={styles.secondaryText} maxFontSizeMultiplier={CARD_TEXT_MAX}>{t('common.done')}</Text>
          </Touchable>
        ) : (
          <Touchable
            style={styles.secondary}
            onPress={() => {
              haptics.tap();
              onExpand();
            }}
            accessibilityRole="button"
            accessibilityLabel={t('widgetAsk.how')}
            testID="widget-ask-how"
          >
            <Text style={styles.secondaryText} maxFontSizeMultiplier={CARD_TEXT_MAX}>{t('widgetAsk.how')}</Text>
          </Touchable>
        )}
      </View>
    </View>
  );
}

/**
 * "Your maintenance is measured" (2026-12-18) — the day-14 moment. The hero's
 * countdown just stops when maintenance turns measured; this says once what
 * changed: the number, where it came from, and what the target does now.
 *
 * Auto targets follow the measured number from today; a target the user set
 * stays theirs (core `dailyTargets`: `calorieSource === 'user'` is never
 * recalculated). Either way the measured estimate is energy balance alone —
 * the device's activity multiplier is a formula-only prior and never reaches
 * it (ADR-0024 decision 4), which is what the second line says in words.
 *
 * One link, to Daily targets, where the target and the measured number sit
 * side by side; a close cross for the rest. Shown once (`lib/retention-cards`).
 */
export function MeasuredReadyCard({
  kcal,
  userTarget,
  onOpenTargets,
  onDismiss,
}: {
  kcal: number;
  userTarget: boolean;
  onOpenTargets: () => void;
  onDismiss: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const stacked = useStacked(ACCESSIBILITY_FONT_SCALE);
  return (
    <View style={styles.card} testID="measured-ready-card">
      <View style={[styles.headRow, stacked && styles.headStacked]}>
        <Text style={[styles.title, styles.flex, stacked && styles.flat]} maxFontSizeMultiplier={CARD_TEXT_MAX} accessibilityRole="header">
          {t('measuredReady.title')}
        </Text>
        <Touchable
          style={[styles.close, stacked && styles.closeStacked]}
          onPress={() => {
            haptics.tap();
            onDismiss();
          }}
          accessibilityRole="button"
          accessibilityLabel={t('common.dismiss')}
          testID="measured-ready-dismiss"
        >
          <Ionicons name="close" size={18} color={colors.muted} />
        </Touchable>
      </View>
      <Text style={styles.lead} maxFontSizeMultiplier={CARD_TEXT_MAX} testID="measured-ready-kcal">
        {t('measuredReady.body', { n: formatNumber(Math.round(kcal), locale) })}
      </Text>
      <Text style={styles.body} maxFontSizeMultiplier={CARD_TEXT_MAX}>{t(userTarget ? 'measuredReady.user' : 'measuredReady.auto')}</Text>
      <View style={styles.actions}>
        <Touchable
          style={styles.secondary}
          onPress={() => {
            haptics.tap();
            onOpenTargets();
          }}
          accessibilityRole="button"
          accessibilityLabel={t('measuredReady.open')}
          testID="measured-ready-open"
        >
          <Text style={styles.secondaryText} maxFontSizeMultiplier={CARD_TEXT_MAX}>{t('measuredReady.open')}</Text>
        </Touchable>
      </View>
    </View>
  );
}

/**
 * The review's lines, in order, each only when it has something to say
 * (2026-12-18). A RECORD of a finished week, as lever 9's "4 of 7 days" line:
 * no streak, nothing "to go", and no zero shown for a miss — a week with no
 * protein day or no workout simply has no such line. The weight line is the
 * week's own trend fit (core `weightPace` over its 7 days), present only past
 * the fit's gate.
 */
export function weeklyReviewLines(
  review: WeeklyReview,
  unitSystem: UnitSystem | undefined,
  t: ReturnType<typeof useT>,
  locale: ReturnType<typeof useLocale>,
): string[] {
  const lines = [t('weeklyReview.days', { n: formatNumber(review.daysLogged, locale) })];
  if (review.proteinDays != null && review.proteinDays > 0) {
    lines.push(plural(t, locale, 'weeklyReview.protein', review.proteinDays));
  }
  if (review.weight) {
    if (review.weight.direction === 'steady') lines.push(t('weeklyReview.weightSteady'));
    else {
      const n = formatNumber(toDisplayWeight(Math.abs(review.weight.lbPerWeek), unitSystem), locale, {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      });
      lines.push(
        t(review.weight.direction === 'down' ? 'weeklyReview.weightDown' : 'weeklyReview.weightUp', {
          rate: `${n}\u00a0${bodyWeightUnit(unitSystem)}`,
        }),
      );
    }
  }
  if (review.workouts > 0) lines.push(plural(t, locale, 'weeklyReview.workouts', review.workouts));
  return lines;
}

/**
 * The weekly review card (2026-12-18): last Monday–Sunday, on Monday (and
 * Tuesday if Monday was not opened), closed with one tap for the week.
 * Read as one block by a screen reader.
 */
export function WeeklyReviewCard({
  review,
  unitSystem,
  onDismiss,
}: {
  review: WeeklyReview;
  unitSystem: UnitSystem | undefined;
  onDismiss: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const stacked = useStacked(ACCESSIBILITY_FONT_SCALE);
  const range = formatDayRange(parseYmd(review.from), parseYmd(review.to), locale);
  const lines = weeklyReviewLines(review, unitSystem, t, locale);
  return (
    <View style={styles.card} testID="weekly-review-card">
      <View style={[styles.headRow, stacked && styles.headStacked]}>
        <View
          style={[styles.flex, stacked && styles.flat]}
          accessible
          accessibilityLabel={[t('weeklyReview.a11y', { range }), ...lines].join('. ')}
          testID="weekly-review-summary"
        >
          <Text style={styles.title} maxFontSizeMultiplier={CARD_TEXT_MAX} accessibilityRole="header">
            {t('weeklyReview.title')}
          </Text>
          <Text style={styles.caption} maxFontSizeMultiplier={CARD_TEXT_MAX}>{range}</Text>
          <View style={styles.lines}>
            {lines.map((line, i) => (
              <Text key={i} style={i === 0 ? styles.lead : styles.body} maxFontSizeMultiplier={CARD_TEXT_MAX} testID={`weekly-review-line-${i}`}>
                {line}
              </Text>
            ))}
          </View>
        </View>
        <Touchable
          style={[styles.close, stacked && styles.closeStacked]}
          onPress={() => {
            haptics.tap();
            onDismiss();
          }}
          accessibilityRole="button"
          accessibilityLabel={t('common.dismiss')}
          testID="weekly-review-dismiss"
        >
          <Ionicons name="close" size={18} color={colors.muted} />
        </Touchable>
      </View>
    </View>
  );
}

const createStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.card,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.line,
      paddingHorizontal: space.lg,
      paddingVertical: space.md,
      gap: space.xs,
    },
    headRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
    // Accessibility sizes: the close button on its own line above the title,
    // which then has the card's width ("measure/d" beside it).
    headStacked: { flexDirection: 'column-reverse', alignItems: 'stretch', gap: 0 },
    flat: { flex: 0 },
    closeStacked: { alignSelf: 'flex-end' },
    flex: { flex: 1, gap: space.xs },
    title: { fontSize: font.body, color: colors.ink, fontWeight: '800' },
    body: { fontSize: font.small, color: colors.muted, lineHeight: 20 },
    lead: { fontSize: font.small, color: colors.ink, lineHeight: 20, fontWeight: '600' },
    caption: { fontSize: font.small, color: colors.muted },
    lines: { gap: 2, marginTop: space.xs },
    close: { minWidth: TARGET, minHeight: TARGET, alignItems: 'center', justifyContent: 'center', marginTop: -space.sm, marginRight: -space.sm },
    actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm, marginTop: space.sm },
    secondary: {
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.lineStrong,
      paddingHorizontal: space.lg,
      minHeight: TARGET,
      justifyContent: 'center',
    },
    secondaryText: { fontSize: font.small, fontWeight: '700', color: colors.ink },
    steps: { gap: space.xs, marginTop: space.xs },
    widget: {
      width: 72,
      height: 72,
      borderRadius: 18,
      backgroundColor: colors.inputBg,
      borderWidth: 1,
      borderColor: colors.line,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 2,
    },
    widgetRing: {
      width: 42,
      height: 42,
      borderRadius: 21,
      borderWidth: 4,
      borderColor: colors.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    widgetNum: { fontSize: 10, fontWeight: '800', color: colors.ink },
    widgetCaption: { fontSize: 9, color: colors.muted, fontWeight: '600' },
  });
