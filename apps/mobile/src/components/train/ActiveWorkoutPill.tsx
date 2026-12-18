import Ionicons from '@/components/Icon';
import { localizeSeedTemplateName } from '@macrolog/core';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Touchable } from './Touchable';
import { useRestCountdown } from '@/hooks/useRestTimer';
import { useLocale, useT } from '@/i18n';
import { useActiveWorkout } from '@/lib/active-workout-signal';
import { GLASS_BAR_HEIGHT, glassBarGap } from '@/lib/glass';
import * as haptics from '@/lib/haptics';
import { useThemedStyles, type Theme } from '@/lib/theme-context';
import { font, radius, space } from '@/theme';
import { elapsedText, spokenDuration } from './train-summary';
import { TARGET } from './train-styles';

/**
 * "Workout · 12:34 · Resume" — the open workout, from any tab (Train review
 * item 11).
 *
 * The tab bar's dot says a workout is open; it does not say for how long, and
 * it is a 6pt target in the Train icon's corner. Hevy and Strong keep a bar
 * like this above their tab bars, because the raised Log button pulls you to
 * Today mid-session (a shake, a coffee) and the way back should be one tap.
 *
 * Reads the same signal as the dot (`active-workout-signal.ts`, ADR-0016 — no
 * listener, no documents). Renders nothing when no workout is open, so the
 * caller can mount it unconditionally; the tab layout does, above the tab bar
 * on every tab but Train (which shows the session itself), and insets those
 * tabs' content by {@link pillSceneInset} so it covers nothing.
 *
 * While a rest is running the pill shows the REST instead of the elapsed time
 * ("Workout · Rest 1:12") — the number a lifter who stepped over to Today is
 * actually waiting on, and what Hevy's mini-bar carries (Train re-score).
 */
/** The gap under the pill that clears the raised Log button, which stands
 *  ~26 pt proud of the tab bar. The tab layout's pill slot pads by this. */
export const PILL_TAB_CLEARANCE = 30;

/**
 * How far a tab's content must stop short of the screen's bottom edge while
 * the pill shows — so the pill never sits over a control (Train re-score
 * L-N11 / H-N3 / J-N7: on Body it covered "Log weight" at rest and took the
 * tap meant for it; on Today, the fasting card's button).
 *
 * Under the OPAQUE bar this is 0: the bar and the pill above it are laid out
 * in flow below the content, which already ends at the pill's top. Under the
 * iOS 26 glass capsule the bar floats OVER the content, and the pill with it,
 * so the content is inset by the whole stack — pill, clearance, capsule and
 * its gap. `measured` is that stack as last laid out; until it is, the sum of
 * its parts at default text size.
 *
 * Scroll padding alone could not do this: the overlap is at rest, before any
 * scroll, wherever a short screen happens to put its last button.
 */
export function pillSceneInset(glass: boolean, measured: number | null, insetBottom: number): number {
  if (!glass) return 0;
  return measured ?? TARGET + space.xs + PILL_TAB_CLEARANCE + GLASS_BAR_HEIGHT + glassBarGap(insetBottom);
}

/**
 * The pill is chrome, like the tab labels under it (S25 AX-10): at AX5 its
 * text grew it to a second bar, and pill plus tab bar took ~25% of the
 * screen. Capped at 1.3x it stays one compact row; the whole name and time
 * are in its spoken label, and iOS's large-content viewer shows them big.
 */
const PILL_TEXT_MAX_SCALE = 1.3;

export function ActiveWorkoutPill({ onResume }: { onResume: () => void }) {
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createStyles);
  const workout = useActiveWorkout();
  const rest = useRestCountdown(workout.active ? workout.restEndsAt : null);
  const resting = rest.remaining > 0;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!workout.active) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [workout.active]);

  if (!workout.active) return null;
  const name = (workout.name && localizeSeedTemplateName(workout.name, locale)) || t('train.activePill');
  // Clamped: `now` can trail a just-started workout by up to one tick.
  const elapsedSec = workout.startedAt != null ? Math.max(0, now - workout.startedAt) / 1000 : null;
  // "55 s" / "12 min", not "0:55" (S25 r4 TR-14): beside a name, m:ss read
  // as a time of day. Said in words, as the session header says it.
  const time = elapsedSec != null ? elapsedText(elapsedSec, t) : null;
  const spokenTime = elapsedSec != null ? spokenDuration(elapsedSec, t, locale) : '';

  return (
    <Touchable
      style={styles.pill}
      onPress={() => {
        haptics.tap();
        onResume();
      }}
      accessibilityRole="button"
      accessibilityLabel={
        resting
          ? t('train.activePillRestA11y', { name, time: rest.label })
          : t('train.activePillA11y', { name, time: spokenTime })
      }
      accessibilityShowsLargeContentViewer
      accessibilityLargeContentTitle={name}
      testID="active-workout-pill"
    >
      <View style={styles.dot} />
      <Text style={styles.name} numberOfLines={1} maxFontSizeMultiplier={PILL_TEXT_MAX_SCALE}>{name}</Text>
      {resting ? (
        <Text style={styles.time} maxFontSizeMultiplier={PILL_TEXT_MAX_SCALE} testID="active-workout-pill-rest">{t('train.activePillRest', { time: rest.label })}</Text>
      ) : time ? (
        <Text style={styles.time} maxFontSizeMultiplier={PILL_TEXT_MAX_SCALE}>{time}</Text>
      ) : null}
      <View style={styles.fill} />
      <Text style={styles.resume} numberOfLines={1} maxFontSizeMultiplier={PILL_TEXT_MAX_SCALE}>{t('train.activeResume')}</Text>
      <Ionicons importantForAccessibility="no-hide-descendants" accessibilityElementsHidden name="chevron-forward" size={16} style={styles.chevron} />
    </Touchable>
  );
}

const createStyles = ({ colors, shadow }: Theme) =>
  StyleSheet.create({
    pill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
      minHeight: TARGET,
      marginHorizontal: space.md,
      marginBottom: space.xs,
      paddingHorizontal: space.lg,
      borderRadius: radius.pill,
      // The slab (S25 DK-3): `ink` in light; in dark a raised surface with an
      // edge, where the cream `ink` slab outshone the hero above it.
      backgroundColor: colors.slab,
      borderWidth: 1,
      borderColor: colors.slabLine,
      ...shadow.e2,
    },
    // The session header's "in progress" green (S25 round 2, Train-16): the
    // same open workout wore an orange dot here and a green one there.
    dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.good },
    name: { flexShrink: 1, fontSize: font.small, fontWeight: '700', color: colors.onSlab },
    time: { fontSize: font.small, color: colors.onSlab, opacity: 0.85, fontVariant: ['tabular-nums'] },
    fill: { flex: 1 },
    resume: { fontSize: font.small, fontWeight: '800', color: colors.onSlab },
    chevron: { color: colors.onSlab },
  });
