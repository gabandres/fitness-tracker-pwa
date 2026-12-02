import Ionicons from '@expo/vector-icons/Ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import Animated from 'react-native-reanimated';
import { useT } from '@/i18n';
import { useAuth } from '@/lib/auth';
import * as haptics from '@/lib/haptics';
import { enterUp, PressScale } from '@/lib/motion';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { font, radius, space, TARGET } from '@/theme';

/** Dismissed (or learned) for good, per device. */
export const PLUS_HINT_KEY = 'ignia.plusHint.v1';
/** How long after the account was made the hint may show at all. */
export const PLUS_HINT_DAYS = 7;

/**
 * Whether the hint is due: an account made in the last `PLUS_HINT_DAYS`. No
 * creation time, no hint — an established account has found the + by now, and
 * a guess would put a beginner's tip in front of someone who is not one.
 * Exported for test.
 */
export function plusHintDue(createdAt: number | null, now: number): boolean {
  return createdAt != null && Number.isFinite(createdAt) && now >= createdAt && now - createdAt < PLUS_HINT_DAYS * 86_400_000;
}

/** Take the hint away for good — its ×, or the dial opened by the long-press it
 *  teaches (`LogSpeedDial`). Best effort: a failed write shows it once more. */
export function markPlusHintDone(): void {
  AsyncStorage.setItem(PLUS_HINT_KEY, '1').catch(() => {});
}

/**
 * The one-time tip that HOLDING the + opens Scan meal, Scan a barcode and
 * Write it in (S25 r3, Today & logging #20). A long-press is invisible: the
 * owner once could not find the camera at all (LogSpeedDial). First week of an
 * account only, until dismissed or the dial has been opened once; one quiet
 * line in the diary's flow, not a coach mark over the screen. Its entrance is
 * `enterUp`, which honours Reduce Motion.
 */
export function PlusHint({ suppressed = false }: { suppressed?: boolean } = {}) {
  const t = useT();
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const { user } = useAuth();
  const created = user?.metadata?.creationTime ? Date.parse(user.metadata.creationTime) : null;
  const [now] = useState(() => Date.now());
  const due = plusHintDue(created, now);
  // null until storage answers: nothing flashes in and back out.
  const [done, setDone] = useState<boolean | null>(null);
  useEffect(() => {
    if (!due) return;
    AsyncStorage.getItem(PLUS_HINT_KEY)
      .then((v) => setDone(v === '1'))
      .catch(() => setDone(true));
  }, [due]);

  // One prompt under the diary at a time (S25 r7 TL-23): while another card
  // has the slot (the reminders ask, the tour offer) the tip waits its turn.
  if (suppressed || !due || done !== false) return null;
  const text = t('today.plusHint');
  return (
    <Animated.View entering={enterUp(0)} style={styles.card} testID="plus-hint">
      <Ionicons name="add-circle-outline" size={18} color={colors.muted} />
      <Text style={styles.text}>{text}</Text>
      <PressScale
        style={styles.dismiss}
        onPress={() => {
          haptics.tap();
          setDone(true);
          markPlusHintDone();
        }}
        accessibilityRole="button"
        accessibilityLabel={t('today.plusHintDismissA11y')}
        testID="plus-hint-dismiss"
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
      gap: space.sm,
      paddingLeft: space.md,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.line,
      minHeight: TARGET,
    },
    text: { flex: 1, fontSize: font.small, color: colors.muted, paddingVertical: space.sm },
    dismiss: { minWidth: TARGET, minHeight: TARGET, alignItems: 'center', justifyContent: 'center' },
  });
