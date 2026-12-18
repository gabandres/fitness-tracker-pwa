import Ionicons from '@/components/Icon';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { Touchable } from '@/components/Touchable';
import { useLocale, useT } from '@/i18n';
import { formatNumber } from '@/lib/date-format';
import * as haptics from '@/lib/haptics';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { font, radius, space, TARGET } from '@/theme';

/**
 * Two of Today's retention cards (`docs/research/retention-levers.md`,
 * 2026-12-17). Both are Nudges: they take Today's single Nudge slot
 * (`useTodayNudge`), so they never stack with each other, the reminders ask or
 * anything else; their gates are pure in `lib/today-gate.ts` and their
 * per-device memory is `lib/retention-cards.ts`.
 *
 * Same card shape as `ReminderAskCard`: an outlined secondary action, because
 * Today's one filled button is the + button.
 */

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
  return (
    <View style={styles.card} testID="welcome-back-card">
      <View style={styles.headRow}>
        <Text style={[styles.title, styles.flex]} accessibilityRole="header">
          {t('welcomeBack.title')}
        </Text>
        <Touchable
          style={styles.close}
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
      <Text style={styles.body}>{t('welcomeBack.body')}</Text>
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
          <Text style={styles.secondaryText}>{t('welcomeBack.log')}</Text>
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
  const steps = widgetSteps(Platform.OS);
  return (
    <View style={styles.card} testID="widget-ask-card">
      <View style={styles.headRow}>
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
        <View style={styles.flex}>
          <Text style={styles.title} accessibilityRole="header">
            {t('widgetAsk.title')}
          </Text>
          <Text style={styles.body}>{t('widgetAsk.body')}</Text>
        </View>
        {expanded ? null : (
          <Touchable
            style={styles.close}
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
            <Text key={k} style={styles.body}>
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
            <Text style={styles.secondaryText}>{t('common.done')}</Text>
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
            <Text style={styles.secondaryText}>{t('widgetAsk.how')}</Text>
          </Touchable>
        )}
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
    flex: { flex: 1, gap: space.xs },
    title: { fontSize: font.body, color: colors.ink, fontWeight: '800' },
    body: { fontSize: font.small, color: colors.muted, lineHeight: 20 },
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
