import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { MilestoneKey, RecalibrationDigest } from '@macrolog/core';
import { type I18nKey, type TFn, useLocale, useT } from '@/i18n';
import { formatNumber } from '@/lib/date-format';
import * as haptics from '@/lib/haptics';
import { enterUp, PressScale } from '@/lib/motion';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import type { useRecalibration } from '@/hooks/useRecalibration';
import { font, radius, space, TARGET } from '@/theme';

const DISMISS_KEY = 'milestones.note.dismissedDay';

/**
 * Remember that today's milestone note was dismissed — and only today's.
 *
 * Stores the DAY KEY rather than a boolean, so the latch clears itself
 * tomorrow. A permanent flag would silence every future milestone, and one key
 * per dismissed day would accumulate forever; one key holding the last
 * dismissed day does neither.
 */
function useDismissedForDay(dayKey: string): [boolean, () => void] {
  const [day, setDay] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void AsyncStorage.getItem(DISMISS_KEY)
      .then((v) => {
        if (alive) setDay(v);
      })
      // A cache that cannot be read is not an error worth surfacing: the note
      // simply renders, which is a correct screen.
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const dismiss = useCallback(() => {
    setDay(dayKey);
    // Fire and forget — the note is already gone on screen, and a failed write
    // costs one dismissal, never a wrong render.
    void AsyncStorage.setItem(DISMISS_KEY, dayKey).catch(() => {});
  }, [dayKey]);

  return [day === dayKey, dismiss];
}

/**
 * What the maintenance recalibration says in one line, or null when the digest
 * has nothing fresh. Exported for test.
 *
 * ONE number: the new maintenance (S25 r2 TODAY-1 / TB-4). It used to name
 * what it replaced — "Profile estimate 2,691 → measured 2,731", or old → new
 * plus the target — which put a second maintenance figure on Today that
 * matched nothing else on screen (Trends' dashed formula line read ~2,760 for
 * the same account, from the weight back then). The figure it replaced lives
 * on Trends' chart, where it has a date; the target has its own notice
 * (`TargetChangeNotice`). Never says "recalibrated": a first disclosure is
 * not one (2026-09-04).
 */
export function recalibrationLine(
  digest: RecalibrationDigest,
  t: TFn,
  kcal: (n: number) => string,
): string | null {
  if (!digest.shouldSurface) return null;
  return t('recalibration.updated', { kcal: kcal(digest.trueTdee) });
}

/** The milestone half of the line: the first title, and how many more. */
export function milestoneLine(keys: readonly MilestoneKey[], t: TFn): string | null {
  if (keys.length === 0) return null;
  const title = t(`milestones.${keys[0]}` as I18nKey);
  return keys.length > 1
    ? t('milestones.todayLineMore', { title, n: String(keys.length - 1) })
    : t('milestones.todayLine', { title });
}

/**
 * ONE compact, dismissible line under the hero for "something new about your
 * record" — today's milestones and a maintenance recalibration (S25 TODAY-2).
 *
 * They were two cards: a "RECORDED TODAY" block with an accent rule and up to
 * three stacked titles, then "Your measured maintenance is ready" with two
 * lines of figures, a sentence of why and a red "Got it". On the reviewed
 * account that put the first meal row on the third screen. Neither asks the
 * user to do anything, so neither earns more than a line: the tap opens the
 * detail (the milestone archive, or Trends for the number), and the × clears
 * both — today's milestones for today, the recalibration until the number
 * moves again (its acknowledgement is the existing latch).
 *
 * Neutral on purpose (TODAY-5): red is for errors and destructive actions, and
 * this is neither — it is a record of something that already happened.
 */
export function TodayNote({
  milestones,
  dayKey,
  onOpenMilestones,
  recalibration,
  recalSuppressed = false,
  onOpenMaintenance,
}: {
  milestones: readonly MilestoneKey[];
  /** Today's day key under the user's boundary — scopes the dismissal. */
  dayKey: string;
  onOpenMilestones: () => void;
  recalibration: ReturnType<typeof useRecalibration>;
  /** The Nudge queue gave its slot to something else. */
  recalSuppressed?: boolean;
  onOpenMaintenance: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const [milestonesDismissed, dismissMilestones] = useDismissedForDay(dayKey);

  const kcal = (n: number) => formatNumber(Math.round(n), locale);
  const recal = recalSuppressed ? null : recalibrationLine(recalibration.digest, t, kcal);
  const earned = milestonesDismissed ? null : milestoneLine(milestones, t);
  if (!recal && !earned) return null;

  const text = [earned, recal].filter(Boolean).join(' · ');
  // The milestone archive when there is a milestone to see; otherwise the
  // screen that explains the number.
  const open = earned ? onOpenMilestones : onOpenMaintenance;

  return (
    <Animated.View entering={enterUp(0)} style={styles.card} testID="today-note">
      <PressScale
        style={styles.body}
        testID="today-note-open"
        accessibilityRole="button"
        accessibilityLabel={text}
        accessibilityHint={earned ? t('a11y.milestonesOpen') : t('a11y.opensTrends')}
        onPress={() => {
          haptics.tap();
          open();
        }}
      >
        <Text style={styles.text}>{text}</Text>
      </PressScale>
      {/* Outside the navigating pressable — nested touchables make which one
          fired depend on a few pixels, and these two actions are opposites. */}
      <PressScale
        style={styles.dismiss}
        testID="today-note-dismiss"
        accessibilityRole="button"
        accessibilityLabel={t('common.dismiss')}
        onPress={() => {
          haptics.tap();
          if (earned) dismissMilestones();
          if (recal) recalibration.acknowledge();
        }}
      >
        <Ionicons name="close" size={16} color={colors.muted} />
      </PressScale>
    </Animated.View>
  );
}

const createStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    card: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.card,
      borderRadius: radius.lg,
      minHeight: TARGET,
      overflow: 'hidden',
    },
    // `flex: 1` keeps the dismiss inside the card rather than pushed off the
    // edge by the text's intrinsic width.
    body: { flex: 1, minHeight: TARGET, justifyContent: 'center', paddingVertical: space.sm, paddingLeft: space.lg, paddingRight: space.xs },
    text: { fontSize: font.small, color: colors.ink, lineHeight: 20, fontVariant: ['tabular-nums'] },
    dismiss: { minWidth: TARGET, minHeight: TARGET, alignItems: 'center', justifyContent: 'center' },
  });
