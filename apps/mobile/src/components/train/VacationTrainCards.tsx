/**
 * Train's two vacation-mode cards, above "Next up" (S25 r14 F1, F8): what the
 * away week or the trip says about training today comes BEFORE the button that
 * starts a barbell session, never under it.
 *
 * - {@link TripTrainNote}: during a trip. On its altitude-rest days (core
 *   `altitudeNote`, the same source as Today's altitude line) it says to walk
 *   only, and StartView demotes Start to a secondary button; on other trip days
 *   it is one quiet line.
 * - {@link HomePlanWeekCard}: the home plan's default week and dated notes
 *   (core `home-plan.ts`), moved here from `ProgramSignals` unchanged.
 */
import Ionicons from '@/components/Icon';
import { useMemo } from 'react';
import { Text, View } from 'react-native';
import { Touchable } from './Touchable';
import { activeHomeNotes, dayBoundaryOf, dayKeyAt, homePlanOf, type HomePlan, type TravelPeriod } from '@macrolog/core';
import { formatDate } from '@/lib/date-format';
import { useLocale, useT } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { useTheme, useThemedStyles } from '@/lib/theme-context';
import { space } from '@/theme';
import { createStyles } from './train-styles';

/** "Mon / Wed / Fri" in the user's locale (ISO weekdays; 2024-01-01 is a Monday). */
function weekdays(days: readonly number[], locale: Parameters<typeof formatDate>[1]): string {
  return days.map((d) => formatDate(new Date(2024, 0, d), locale, { weekday: 'short' })).join(' / ');
}

export function TripTrainNote({
  trip,
  altitude,
  onLogWalk,
}: {
  trip: TravelPeriod;
  /** Today's altitude-rest day (`altitudeNote`), or null. */
  altitude: { place: string; day: number } | null;
  /** A walk session: the one thing an altitude-rest day says to do, so it is
   *  this card's primary there (S25 r19 V16-1b); the template's Start below
   *  is demoted. */
  onLogWalk?: () => void;
}) {
  const t = useT();
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  return (
    <View style={[styles.nextCard, { gap: space.xs }]} testID="train-trip-note">
      {/* The trip's one name, as Today's card prints it (S25 r17 R3): "BOLIVIA" here, "TRIP · BOLIVIA" there. */}
      <Text style={styles.nextCaption} accessibilityRole="header" testID="train-trip-label">
        {t('travel.banner', { label: trip.label ?? t('travel.defaultLabel') })}
      </Text>
      {altitude ? (
        <View style={{ flexDirection: 'row', gap: space.xs, alignItems: 'flex-start' }}>
          <Ionicons name="triangle-outline" size={16} color={colors.muted} />
          <Text style={[styles.volumeLine, { flex: 1 }]} testID="train-trip-altitude">
            {t('train.trip.altitude', { place: altitude.place, day: altitude.day })}
          </Text>
        </View>
      ) : (
        <Text style={styles.volumeLine} testID="train-trip-line">{t('train.trip.note')}</Text>
      )}
      {altitude && onLogWalk ? (
        <Touchable
          style={[styles.startBtn, { marginTop: space.sm }]}
          onPress={onLogWalk}
          accessibilityRole="button"
          testID="train-trip-log-walk"
        >
          <Text style={styles.startBtnText}>{t('train.trip.logWalk')}</Text>
        </Touchable>
      ) : null}
    </View>
  );
}

/**
 * Whether Train's "Start <template>" drops to the outlined, secondary button:
 * on a trip's altitude-rest day (S25 r14 F1), and on any day a home-plan week
 * note is active ("No-gym week — bodyweight sessions at home", S25 r15 N4), so
 * the filled primary never contradicts the card above it. Copy is unchanged.
 */
export function startDemoted({
  trip,
  altitude,
  plan,
  today,
}: {
  trip: TravelPeriod | null;
  altitude: { place: string; day: number } | null;
  plan: HomePlan | null;
  today: string;
}): boolean {
  if (trip) return altitude != null;
  return activeHomeNotes(plan, today).length > 0;
}

export function HomePlanWeekCard({
  now,
  onStartEmpty,
}: {
  now: number;
  /** An empty workout — the bodyweight session a no-gym week asks for (S25
   *  r19 V16-3). Offered only while a week note is active, as this card's
   *  own primary: the template's Start below is a barbell session. */
  onStartEmpty?: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createStyles);
  const { profile } = useAuth();
  const plan = useMemo(() => homePlanOf(profile as { homePlan?: unknown } | null), [profile]);
  const today = dayKeyAt(new Date(now), dayBoundaryOf(profile));
  const notes = activeHomeNotes(plan, today);
  if (!plan?.trainingDays?.length && !notes.length) return null;
  return (
    <View style={[styles.nextCard, { gap: space.xs }]} testID="home-plan">
      {plan?.label ? <Text style={styles.nextCaption} accessibilityRole="header">{plan.label}</Text> : null}
      {plan?.trainingDays?.length ? (
        <Text style={styles.volumeLine} testID="home-plan-week">
          {t('train.homePlan.week', { days: weekdays(plan.trainingDays, locale) })}
        </Text>
      ) : null}
      {notes.map((n) => (
        <Text key={`${n.from}-${n.label}`} style={styles.volumeNote} testID={`home-plan-note-${n.from}`}>
          {/* A note named like the plan does not repeat the card's own
              header ("No-gym week — No-gym week — …", S25 r13 VAC-5). */}
          {n.note ? (n.label === plan?.label ? n.note : `${n.label} — ${n.note}`) : n.label}
        </Text>
      ))}
      {notes.length > 0 && onStartEmpty ? (
        <>
          <Touchable
            style={[styles.startBtn, { marginTop: space.sm }]}
            onPress={onStartEmpty}
            accessibilityRole="button"
            accessibilityHint={t('train.homePlan.startBodyweightHint')}
            testID="home-plan-start-empty"
          >
            <Text style={styles.startBtnText}>{t('train.homePlan.startBodyweight')}</Text>
          </Touchable>
          <Text style={styles.volumeNote} importantForAccessibility="no" accessibilityElementsHidden testID="home-plan-start-empty-hint">
            {t('train.homePlan.startBodyweightHint')}
          </Text>
        </>
      ) : null}
    </View>
  );
}
