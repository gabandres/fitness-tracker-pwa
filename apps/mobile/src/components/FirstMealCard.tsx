import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, View } from 'react-native';
import { Touchable } from '@/components/Touchable';
import { useLocale, useT } from '@/i18n';
import { formatNumber } from '@/lib/date-format';
import * as haptics from '@/lib/haptics';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { font, radius, space, TARGET } from '@/theme';

/**
 * "Log your first meal" (2026-11-19). Production: only a third of signups ever
 * logged a food, and the median first log came 34 minutes in — Today did not
 * point at the one thing a new account has to do. This card does, directly
 * under the hero, for an account that has never logged (`showFirstMealCard` in
 * `lib/today-gate.ts`), and goes by itself once an entry exists.
 *
 * Its button is FILLED on purpose: for this state it is the screen's primary
 * action, and it opens the same add sheet the + button does.
 */
export function FirstMealCard({ onLog }: { onLog: () => void }) {
  const t = useT();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.card} testID="first-meal-card">
      <Text style={styles.title} accessibilityRole="header">
        {t('firstMeal.title')}
      </Text>
      <Text style={styles.body}>{t('firstMeal.body')}</Text>
      <Touchable
        style={styles.cta}
        onPress={() => {
          haptics.tap();
          onLog();
        }}
        accessibilityRole="button"
        accessibilityLabel={t('firstMeal.cta')}
        testID="first-meal-log"
      >
        <Text style={styles.ctaText}>{t('firstMeal.cta')}</Text>
      </Touchable>
    </View>
  );
}

/**
 * What takes the first-meal card's place once food is logged (UX review S25
 * FR-5): the tour used to push itself over Today the moment the first-log
 * sheet closed — six cards between a stranger and the number they had just
 * moved. Now Today says the log landed, and OFFERS the tour in one line the
 * user can open or dismiss. Shown while `shouldOfferTour` holds (`lib/tour.ts`);
 * dismissing marks the tour seen, exactly as its own Skip does, and Settings →
 * How Ignia works still replays it.
 *
 * @param firstDayLeft kcal left today on the account's FIRST day of logging —
 *   the confirmation line — or null on any other day (an existing user who
 *   never saw the tour gets the offer without a "first log" message that would
 *   not be true for them).
 */
export function HowIgniaWorksCard({
  firstDayLeft,
  onOpen,
  onDismiss,
}: {
  firstDayLeft: number | null;
  onOpen: () => void;
  onDismiss: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const title = t('settings.tour');
  return (
    <View style={styles.card} testID="tour-card">
      {firstDayLeft != null ? (
        <View style={styles.loggedRow} accessible accessibilityRole="text" testID="tour-card-logged">
          <Ionicons
            name="checkmark-circle"
            size={20}
            color={colors.accent}
            accessibilityElementsHidden
            importantForAccessibility="no"
          />
          <Text style={styles.title}>
            {firstDayLeft >= 0
              ? t('tourCard.logged', { n: formatNumber(Math.round(firstDayLeft), locale) })
              : t('tourCard.loggedOver', { n: formatNumber(Math.round(-firstDayLeft), locale) })}
          </Text>
        </View>
      ) : null}
      <View style={styles.offerRow}>
        <Touchable
          style={styles.offer}
          onPress={() => {
            haptics.tap();
            onOpen();
          }}
          accessibilityRole="button"
          accessibilityLabel={title}
          testID="tour-card-open"
        >
          <Ionicons
            name="help-circle-outline"
            size={20}
            color={colors.ink}
            accessibilityElementsHidden
            importantForAccessibility="no"
          />
          <Text style={styles.offerText}>{title}</Text>
          <Ionicons
            name="chevron-forward"
            size={18}
            color={colors.muted}
            accessibilityElementsHidden
            importantForAccessibility="no"
          />
        </Touchable>
        <Touchable
          style={styles.dismiss}
          onPress={() => {
            haptics.tap();
            onDismiss();
          }}
          accessibilityRole="button"
          accessibilityLabel={t('tourCard.dismissA11y')}
          testID="tour-card-dismiss"
        >
          <Ionicons name="close" size={20} color={colors.muted} />
        </Touchable>
      </View>
    </View>
  );
}

// The Today card shape (`RecalibrationCard`, `TargetChangeNotice`), so it reads
// as the same system.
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
    title: { flexShrink: 1, fontSize: font.body, color: colors.ink, fontWeight: '800' },
    body: { fontSize: font.small, color: colors.muted, lineHeight: 20 },
    cta: {
      alignSelf: 'flex-start',
      marginTop: space.sm,
      backgroundColor: colors.accent,
      borderRadius: radius.pill,
      paddingHorizontal: space.lg,
      minHeight: TARGET,
      justifyContent: 'center',
    },
    ctaText: { fontSize: font.small, fontWeight: '800', color: colors.onFill },
    loggedRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
    // The offer is one line: the whole row opens the tour, the X beside it
    // dismisses. Both are full targets.
    offerRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
    offer: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: TARGET },
    offerText: { flexShrink: 1, fontSize: font.body, color: colors.ink, fontWeight: '600' },
    dismiss: { width: TARGET, height: TARGET, alignItems: 'center', justifyContent: 'center', marginRight: -space.sm },
  });
