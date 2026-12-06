import Ionicons from '@/components/Icon';
import { StyleSheet, Text, View } from 'react-native';
import { useEffect, useState } from 'react';
import { altitudeNote, type MealType, slotForTime, stepsVsUsual, type TravelPeriod } from '@macrolog/core';
import { useLocale, useT } from '@/i18n';
import { capitalizeFirst } from '@/i18n/grammar';
import { formatNumber } from '@/lib/date-format';
import * as haptics from '@/lib/haptics';
import { PressScale } from '@/lib/motion';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { font, radius, space, TARGET } from '@/theme';

/**
 * Today while a trip is on (travel mode, 2026-10-26, core `travel.ts`).
 *
 * Estimated food makes calories the softer number and protein the one worth
 * hitting. Since S25 r13 VAC-1 the hero under this card reads protein first on
 * a trip day, so the card no longer repeats protein (S25 r14 F3: protein was
 * said three times above the fold). It states the day's terms: calories as an
 * approximation against the SAME range the hero shows (`range`, the hero's
 * `proteinFirstForDay` view — one source), steps against the user's usual
 * count, the altitude note for the first days at a high stop, and the
 * "Log an estimated meal" entry.
 *
 * Above the rings, not in the nudge slot: it states the day's terms rather
 * than asking for an action, and it must not wait behind an update banner.
 */
export function TravelCard({
  period,
  todayKey,
  kcal,
  kcalTarget,
  range,
  steps,
  feet = false,
  filledSlots,
  onEyeballMeal,
}: {
  period: TravelPeriod;
  todayKey: string;
  kcal: number;
  kcalTarget: number;
  /** The hero's calorie range (its protein-first view). Null → "≈ eaten / target". */
  range?: { kcalMin: number; kcalMax: number } | null;
  steps: number | null | undefined;
  /** An imperial profile: the altitude reads in feet (S25 r13 VAC-14). */
  feet?: boolean;
  /** The slots today's diary already holds (S25 r23 V19-3). */
  filledSlots?: readonly (MealType | undefined)[];
  /** Opens the sheet for the slot the button names. */
  onEyeballMeal: (slot: MealType) => void;
}) {
  const t = useT();
  const locale = useLocale();
  // The slot the sheet will log into, named on the button (S25 r19 V18-4):
  // "Log an estimated meal" hid it until the sheet said "Logs into Dinner".
  // Read off the clock each minute, as the sheet reads it on the tap.
  const [clockSlot, setClockSlot] = useState(slotNow);
  useEffect(() => {
    const id = setInterval(() => setClockSlot(slotNow()), 60_000);
    return () => clearInterval(id);
  }, []);
  const slot = tripEyeballSlot(clockSlot, filledSlots ?? []);
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const n = (v: number) => formatNumber(Math.round(v), locale);
  const walk = stepsVsUsual(steps, period);
  const altitude = altitudeNote(todayKey, period);

  return (
    <View style={styles.card} testID="travel-card">
      <Text style={styles.eyebrow} accessibilityRole="header" testID="travel-banner">
        {t('travel.banner', { label: period.label ?? t('travel.defaultLabel') })}
      </Text>

      {/* With a range the hero above prints the same calories and range
          (S25 r14 N2): the card's copy was a duplicate one inch below, and
          its "≈" made the two look different. Only the approximate line,
          which the hero does not show, stays. */}
      {range && range.kcalMin < range.kcalMax ? null : (
        <Text style={styles.kcal} testID="travel-kcal">
          {t('travel.kcalApprox', { eaten: n(kcal), target: n(range?.kcalMax ?? kcalTarget) })}
        </Text>
      )}
      <Text style={styles.line} testID="travel-steps">
        {walk.steps != null
          ? t('travel.steps', { steps: n(walk.steps), usual: n(walk.usual) })
          : t('travel.stepsNone', { usual: n(walk.usual) })}
      </Text>

      {altitude ? (
        // Plain text, read once in order (S25 r13 VAC-10): a role of "alert"
        // announced a standing note as if something had just gone wrong.
        <View style={styles.altitude} testID="travel-altitude">
          {/* A peak, not a trend-up arrow (S25 r14 F14): the arrow read as "gaining". */}
          <Ionicons name="triangle-outline" size={16} color={colors.muted} />
          <Text style={styles.altitudeText}>
            {t('travel.altitude', {
              place: altitude.place,
              height: t(feet ? 'settings.travel.feetValue' : 'settings.travel.metersValue', { n: n(feet ? altitude.meters / 0.3048 : altitude.meters) }),
              day: altitude.day,
            })}
          </Text>
        </View>
      ) : null}

      <PressScale
        style={styles.button}
        onPress={() => {
          haptics.tap();
          onEyeballMeal(slot);
        }}
        accessibilityRole="button"
        testID="travel-eyeball"
      >
        <Ionicons name="eye-outline" size={18} color={colors.onInk} />
        <Text style={styles.buttonText}>
          {t('homePlan.estimatedLog', { slot: capitalizeFirst(t(SLOT_WORD[slot]), locale) })}
        </Text>
      </PressScale>
    </View>
  );
}

/** The diary's own slot words, as Today's chips and the sheet's prefill. */
const SLOT_WORD = {
  breakfast: 'meal.breakfast',
  lunch: 'meal.lunch',
  dinner: 'meal.dinner',
  snack: 'meal.snack',
  other: 'meal.other',
} as const;

/**
 * The slot a trip's estimated meal logs into (S25 r23 V19-3): the clock's,
 * unless the diary already holds that meal, then a snack. "Log Breakfast
 * (estimated)" beside a logged Breakfast read as logging it twice; the home
 * plan has a done state, the trip had none. A snack, not the next meal: an
 * extra plate at 9 AM is not lunch. Exported for test.
 */
export function tripEyeballSlot(clock: MealType, filled: readonly (MealType | undefined)[]): MealType {
  return clock !== 'snack' && filled.includes(clock) ? 'snack' : clock;
}

/** The present, out of the component (the React Compiler reads a clock call
 *  in render as impure; the FastSheet pattern). */
function slotNow() {
  return slotForTime(new Date());
}

const createStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: space.lg, gap: space.xs },
    eyebrow: {
      fontSize: font.tiny,
      letterSpacing: 0.8,
      textTransform: 'uppercase',
      // Muted, not the coral (S25 r13 VAC-9): red read as an alarm on a
      // card that only states the day's terms.
      color: colors.muted,
      fontWeight: '700',
    },
    kcal: { fontSize: font.body, color: colors.ink, marginTop: space.xs },
    line: { fontSize: font.small, color: colors.muted },
    altitude: { flexDirection: 'row', gap: space.xs, alignItems: 'flex-start', marginTop: space.xs },
    altitudeText: { flex: 1, fontSize: font.small, color: colors.ink },
    button: {
      flexDirection: 'row',
      gap: space.xs,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.ink,
      borderRadius: radius.md,
      minHeight: TARGET,
      marginTop: space.sm,
    },
    buttonText: { color: colors.onInk, fontWeight: '700', fontSize: font.body },
  });
