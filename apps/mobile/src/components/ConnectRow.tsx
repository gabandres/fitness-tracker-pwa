import Ionicons from '@/components/Icon';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { AdaptiveRow } from '@/components/AdaptiveRow';
import { useStacked } from '@/lib/font-scale';
import { popIn } from '@/lib/motion';
import { Touchable } from '@/components/Touchable';
import { useT } from '@/i18n';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { font, radius, space, TARGET } from '@/theme';

/**
 * One way to connect anything (S25 R2 SET-4). Health had a switch, Oura a
 * status pill over a full-width button, and the sign-in methods a teal text
 * link — three patterns for one act, two of them on one screen. Every
 * connectable thing is now this row: its name, one status line ("Connected" /
 * "Not connected"), and one button at the end that does the opposite —
 * **Connect** filled, **Disconnect** outlined. Large text stacks the button
 * under the name (`AdaptiveRow`).
 *
 * `secondary` (S25 R3 SET-2): on a page where connecting is not the point —
 * the sign-in methods on Your data & account — Connect is outlined too, on
 * the field fill, so a column of solid-black buttons stops outshouting it.
 *
 * The button's spoken name carries the visible word and the thing ("Connect
 * Google", WCAG 2.5.3); the row's status is plain text before it, so a screen
 * reader hears name, state, action in order.
 *
 * **Connected ✓** (S25 R4 delight): when a Connect pressed HERE ends with
 * the row connected, the status dot becomes a tick that pops in for a beat.
 * Only after this row's own Connect, and within `JUST_CONNECTED_WINDOW_MS`
 * of it (consent can take a trip through the provider's site), so a status
 * that merely finishes loading as connected never celebrates. Under Reduce
 * Motion the tick simply appears (`popIn`).
 *
 * **`locked`** (S25 r5 SET-3): a connected row that cannot be disconnected
 * (the account's only sign-in method) shows a quiet tag in the button's
 * place, rather than a greyed Disconnect with a caption under the card
 * explaining why it was grey. Not a control, so no button role; its spoken
 * name carries the reason.
 */
export const JUST_CONNECTED_WINDOW_MS = 10 * 60_000;
export const JUST_CONNECTED_MS = 2600;

export function ConnectRow({
  name,
  connected,
  onPress,
  icon,
  large = false,
  description,
  busy = false,
  busyLabel,
  disabled = false,
  expanded,
  secondary = false,
  locked,
  testID,
  actionTestID,
  children,
}: {
  name: string;
  connected: boolean;
  /** Connect when off, disconnect when on — the caller asks first if it must. */
  onPress: () => void;
  /** A leading brand/mail glyph (the sign-in methods). */
  icon?: keyof typeof Ionicons.glyphMap;
  /** A provider card's heading (Connected apps) rather than a list row. */
  large?: boolean;
  /** What connecting does, under the status line. */
  description?: string | null;
  busy?: boolean;
  /** Said on the button while `busy` ("Connecting…"); a spinner without it. */
  busyLabel?: string;
  disabled?: boolean;
  /** For a Connect that opens a form below (the password). */
  expanded?: boolean;
  /** Connect outlined rather than filled (a secondary place for it). */
  secondary?: boolean;
  /** In the button's place: a tag naming why there is nothing to press. */
  locked?: { label: string; a11y: string } | null;
  testID?: string;
  actionTestID: string;
  /** Lines under the description (evidence, notices). */
  children?: ReactNode;
}) {
  const t = useT();
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const stacked = useStacked();
  const off = disabled || busy;
  const verb = connected ? t('signInMethods.disconnect') : t('signInMethods.connect');
  // Filled only for a primary Connect; every other button is ink on an outline.
  const filled = !connected && !secondary;
  // When this row's Connect was pressed, for the tick (see the doc).
  const askedAt = useRef<number | null>(null);
  const wasConnected = useRef(connected);
  const [justConnected, setJustConnected] = useState(false);
  useEffect(() => {
    const asked = askedAt.current;
    if (connected && !wasConnected.current && asked != null && Date.now() - asked < JUST_CONNECTED_WINDOW_MS) {
      askedAt.current = null;
      setJustConnected(true);
    }
    if (!connected) setJustConnected(false);
    wasConnected.current = connected;
  }, [connected]);
  useEffect(() => {
    if (!justConnected) return;
    const timer = setTimeout(() => setJustConnected(false), JUST_CONNECTED_MS);
    return () => clearTimeout(timer);
  }, [justConnected]);
  function press() {
    if (!connected) askedAt.current = Date.now();
    onPress();
  }
  return (
    <AdaptiveRow style={styles.row} stackedStyle={styles.rowStacked} gap={space.md} testID={testID}>
      {icon ? (
        <Ionicons name={icon} size={20} color={colors.muted} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
      ) : null}
      <View style={styles.text}>
        <Text style={large ? styles.nameLarge : styles.name} accessibilityRole={large ? 'header' : undefined}>
          {name}
        </Text>
        <View style={styles.status} testID={testID ? `${testID}-status` : undefined}>
          {connected && justConnected ? (
            <Animated.View entering={popIn} testID={testID ? `${testID}-just-connected` : undefined}>
              <Ionicons name="checkmark-circle" size={16} color={colors.tealSolid} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
            </Animated.View>
          ) : connected ? (
            <View style={styles.dot} />
          ) : null}
          <Text style={connected ? styles.statusOn : styles.statusOff}>
            {connected ? t('connected.statusConnected') : t('connected.statusOff')}
          </Text>
        </View>
        {description ? <Text style={styles.description}>{description}</Text> : null}
        {children}
      </View>
      {locked ? (
        <View
          style={[styles.tag, { alignSelf: stacked || large ? 'flex-start' : 'center' }]}
          accessible
          accessibilityLabel={locked.a11y}
          testID={actionTestID}
        >
          <Ionicons name="lock-closed" size={13} color={colors.muted} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
          <Text style={styles.tagText}>{locked.label}</Text>
        </View>
      ) : (
      <Touchable
        style={[styles.btn, { alignSelf: stacked || large ? 'flex-start' : 'center' }, connected ? styles.btnQuiet : filled ? styles.btnPrimary : styles.btnSecondary, off && styles.btnOff]}
        onPress={press}
        disabled={off}
        accessibilityRole="button"
        accessibilityLabel={t(connected ? 'settings.disconnectProviderA11y' : 'settings.connectProviderA11y', { provider: name })}
        accessibilityState={{ disabled: off, busy, ...(expanded === undefined ? null : { expanded }) }}
        testID={actionTestID}
      >
        {busy && !busyLabel ? (
          <ActivityIndicator color={filled ? colors.onInk : colors.ink} />
        ) : (
          <Text style={filled ? styles.btnTextPrimary : styles.btnTextQuiet}>{busy ? busyLabel : verb}</Text>
        )}
      </Touchable>
      )}
    </AdaptiveRow>
  );
}

const createStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    row: { alignItems: 'flex-start' },
    rowStacked: { alignItems: 'stretch' },
    text: { flex: 1, gap: 2 },
    name: { fontSize: font.body, color: colors.ink, fontWeight: '600' },
    nameLarge: { fontSize: font.h3, color: colors.ink, fontWeight: '800' },
    status: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
    dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.tealSolid },
    statusOn: { fontSize: font.small, color: colors.teal, fontWeight: '700' },
    statusOff: { fontSize: font.small, color: colors.muted },
    description: { fontSize: font.small, color: colors.muted, marginTop: space.xs },
    // 44pt / 48dp floor, one size for every connect button on every screen.
    btn: {
      minHeight: TARGET,
      minWidth: 112,
      paddingHorizontal: space.lg,
      borderRadius: radius.md,
      alignItems: 'center',
      justifyContent: 'center',
    },
    btnPrimary: { backgroundColor: colors.ink },
    btnQuiet: { borderWidth: 1, borderColor: colors.lineStrong },
    btnSecondary: { borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.inputBg },
    btnOff: { opacity: 0.5 },
    btnTextPrimary: { color: colors.onInk, fontWeight: '700', fontSize: font.body },
    btnTextQuiet: { color: colors.ink, fontWeight: '700', fontSize: font.body },
    // The locked tag: a pill on the field fill, quieter than any button.
    // Plain muted text with its lock (S25 r14 ACC-2): a filled pill beside
    // real buttons read as one more button to press.
    tag: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.xs,
      paddingVertical: space.xs,
    },
    tagText: { fontSize: font.small, color: colors.muted, fontWeight: '500' },
  });
