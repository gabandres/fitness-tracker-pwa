import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReactNode } from 'react';
import { Platform, StyleSheet, Switch, Text, View } from 'react-native';
import { NATIVE_SEGMENTED_CONTROL, SegmentedControl } from '@/components/charts/SegmentedControl';
import { Touchable } from '@/components/Touchable';
import { OptionChip } from './OptionChip';
import { useStacked } from '@/lib/font-scale';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { contentColumn, font, radius, space, TARGET } from '@/theme';

/**
 * The pieces the three Settings pages share (S25 SET-2): Settings itself,
 * Settings → Your data & account, and Settings → Advanced. One stylesheet and
 * one shape per kind of row, so the split did not grow three dialects.
 */

/** A section heading. */
export function SettingsSection({ children }: { children: string }) {
  const styles = useThemedStyles(createSettingsStyles);
  return (
    <Text style={styles.section} accessibilityRole="header">
      {children}
    </Text>
  );
}

/**
 * A row that opens another screen (or, `external`, a web page) — label,
 * subtitle, chevron. `divided` draws the rule above the second and later rows
 * of a card.
 */
export function NavRow({
  label,
  sub,
  onPress,
  testID,
  divided = false,
  external = false,
  note,
  noteTestID,
  children,
}: {
  label: string;
  sub?: string | null;
  onPress: () => void;
  testID: string;
  divided?: boolean;
  /** Leaves the app's own screens (a web page): a link, with the open glyph. */
  external?: boolean;
  /** A quieter third line under the subtitle, spoken with the row. */
  note?: string | null;
  noteTestID?: string;
  /** Extra lines under the subtitle. */
  children?: ReactNode;
}) {
  const styles = useThemedStyles(createSettingsStyles);
  const { colors } = useTheme();
  return (
    <Touchable
      style={[styles.navRow, divided && styles.navRowDivided]}
      onPress={onPress}
      accessibilityRole={external ? 'link' : 'button'}
      accessibilityLabel={[label, sub, note].filter(Boolean).join(', ')}
      testID={testID}
    >
      <View style={styles.rowText}>
        <Text style={styles.rowLabel}>{label}</Text>
        {sub ? <Text style={styles.rowValue}>{sub}</Text> : null}
        {note ? <Text style={styles.rowSub} testID={noteTestID}>{note}</Text> : null}
        {children}
      </View>
      <Ionicons
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        name={external ? 'open-outline' : 'chevron-forward'}
        size={external ? 16 : 18}
        color={external ? colors.muted : colors.faint}
      />
    </Touchable>
  );
}

/**
 * A switch row (S25 AND-7). The switch alone was the target — 51×29 dp on
 * Android, beside a label a tap did nothing on — and TalkBack met it as a
 * bare "switch" after a separate text stop. Now the whole row is the control:
 * one stop, the switch role and its on/off state on the row, at least a
 * platform target tall, and a tap anywhere on it flips it. The visible Switch
 * stays (and keeps its testID, which the tests drive) but is not a stop of
 * its own, so nothing is announced twice.
 *
 * At large text (`useStacked`, S25 AX-4) the switch moves under the label:
 * beside it, the label's column was a few letters wide and broke words —
 * "reminder / s", "welcome / -back".
 */
export function SwitchRow({
  label,
  sub,
  value,
  onValueChange,
  disabled = false,
  testID,
  divided = false,
}: {
  label: string;
  sub?: string | null;
  value: boolean;
  onValueChange: (next: boolean) => void;
  disabled?: boolean;
  testID: string;
  divided?: boolean;
}) {
  const styles = useThemedStyles(createSettingsStyles);
  const { colors } = useTheme();
  const stacked = useStacked();
  return (
    <Touchable
      style={[styles.switchRow, stacked && styles.switchRowStacked, divided && styles.switchRowDivided]}
      onPress={() => onValueChange(!value)}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={sub ?? undefined}
      accessibilityState={{ checked: value, disabled }}
      testID={`${testID}-row`}
    >
      <View style={[styles.rowText, stacked && styles.rowTextStacked]}>
        <Text style={styles.rowLabel}>{label}</Text>
        {sub ? <Text style={styles.rowValue}>{sub}</Text> : null}
      </View>
      {/* Not its own stop: the row is the control. `accessible={false}` for
          VoiceOver (the row groups it anyway), `no` for TalkBack. */}
      <Switch
        value={value}
        onValueChange={onValueChange}
        disabled={disabled}
        trackColor={{ true: colors.tealSolid, false: colors.lineStrong }}
        accessibilityLabel={label}
        accessible={false}
        importantForAccessibility="no"
        testID={testID}
      />
    </Touchable>
  );
}

/**
 * One preference choice — units, theme, language, day start. On a binary with
 * the native segmented control it IS that control (`UISegmentedControl` /
 * Material 3 segmented buttons, UX_AUDIT S21); elsewhere, and at
 * accessibility text sizes where the native controls truncate, the row of
 * buttons this screen always drew (stacked into full-width options then).
 */
export function ChoiceRow<K extends string>({
  label,
  options,
  value,
  onPick,
  disabled = false,
  dimmed = false,
  stacked,
}: {
  label: string;
  options: readonly { key: K; label: string; testID: string }[];
  value: K;
  onPick: (key: K) => void;
  disabled?: boolean;
  /** Greyed (offline) — `disabled` alone also covers a save in flight. */
  dimmed?: boolean;
  stacked: boolean;
}) {
  const styles = useThemedStyles(createSettingsStyles);
  if (NATIVE_SEGMENTED_CONTROL && !stacked) {
    return (
      <SegmentedControl
        segments={options}
        value={value}
        onChange={onPick}
        role="radio"
        stretch
        disabled={disabled}
        haptic={false}
        accessibilityLabel={label}
      />
    );
  }
  return (
    <View style={[styles.segment, stacked && styles.segmentStacked]} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((opt) => {
        const on = value === opt.key;
        return (
          <OptionChip
            key={opt.key}
            label={opt.label}
            selected={on}
            fill={!stacked}
            compact
            dimmed={dimmed}
            disabled={disabled}
            onPress={() => onPick(opt.key)}
            testID={opt.testID}
          />
        );
      })}
    </View>
  );
}

/**
 * Android: a row reaches the card's edges (and a little above and below its
 * text), so its ripple is a band across the card rather than a square box
 * flush against the label (UX_AUDIT S22). The card's padding is `space.lg`;
 * the negative margins keep the text exactly where it was, and iOS — whose
 * press feedback is an opacity dip on the contents — is untouched.
 */
/** A card button's least width: `ConnectRow`'s, so every button on a
 *  Settings page is one size. */
const BUTTON_MIN_WIDTH = 112;

const ROW_BLEED = Platform.select({
  android: { marginHorizontal: -space.lg, paddingHorizontal: space.lg, marginVertical: -space.sm, paddingVertical: space.sm },
});

export const createSettingsStyles = ({ colors }: Theme) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  body: { ...contentColumn, paddingHorizontal: space.xl, paddingBottom: space.xxl, gap: space.sm },
  /** A one-card sub-page with no section heading to push it off the header. */
  subPageBody: { paddingTop: space.lg },
  section: {
    fontSize: font.small,
    color: colors.muted,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginTop: space.lg,
    marginBottom: space.xs,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: space.lg,
    gap: space.md,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  /** Text column beside a trailing control: yields width to it, and keeps a
   *  gap once it does. */
  rowText: { flex: 1, marginRight: space.md },
  floorStacked: { gap: space.md, alignItems: 'flex-start' },
  /** A row that opens another screen — label, subtitle, chevron (S21-4). */
  navRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: TARGET, ...ROW_BLEED },
  /** The second and later rows of a group card: a rule above, never on the
   *  first. */
  navRowDivided: {
    paddingTop: space.md,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    ...Platform.select({ android: { marginTop: 0 } }),
  },
  /** A switch row: the whole row is the control, a platform target tall. */
  switchRow: { flexDirection: 'row', alignItems: 'center', minHeight: TARGET, ...ROW_BLEED },
  switchRowStacked: { flexDirection: 'column', alignItems: 'flex-start', gap: space.sm, paddingBottom: space.sm },
  /** The label column once the control sits under it: the full width. */
  rowTextStacked: { flex: 0, alignSelf: 'stretch', marginRight: 0 },
  switchRowDivided: {
    paddingTop: space.sm,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    ...Platform.select({ android: { marginTop: 0 } }),
  },
  tipBtn: { marginTop: space.md, alignSelf: 'flex-start', minHeight: TARGET },
  textBtn: { minHeight: TARGET, justifyContent: 'center' },
  /** A text action inside a card ("Choose a different phase"): teal, the
   *  palette's secondary-action colour, as the sign-in rows'. */
  linkText: { fontSize: font.body, color: colors.teal, fontWeight: '700' },
  phaseHead: { gap: 2 },
  /** "Training phase" and its ⓘ (S25 r7 SET-11). The button is a platform
   *  target tall without making the label row that tall: negative margins
   *  pull it back to the text's height. */
  phaseLabelRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  infoBtn: {
    minWidth: TARGET, minHeight: TARGET, alignItems: 'center', justifyContent: 'center',
    marginVertical: -(TARGET - 24) / 2, marginLeft: -space.sm,
  },
  /** Which phase applies, under its explanation: the answer, so ink. */
  phaseStatus: { color: colors.ink, marginTop: space.xs },
  /** A label that opens the second or later control of a group card
   *  (Preferences: Theme, Language): the rule above it, the card's gap
   *  below the control before it. */
  blockDivided: { paddingTop: space.md, borderTopWidth: 1, borderTopColor: colors.line },
  selfStart: { alignSelf: 'flex-start' },
  rowLabel: { fontSize: font.body, color: colors.ink, fontWeight: '600' },
  legalNote: { fontSize: font.tiny, color: colors.muted, marginTop: space.sm, lineHeight: font.tiny * 1.5 },
  /** The medical disclaimer (S25 R4 SET-5): a statement the store review
   *  and the reader both need, at body size — not fine print. */
  legalBody: { fontSize: font.body, color: colors.muted, marginTop: space.sm },
  rowValue: { fontSize: font.body, color: colors.muted, marginTop: 2 },
  rowSub: { fontSize: font.small, color: colors.faint, marginTop: 2 },
  exportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    backgroundColor: colors.ink,
    borderRadius: radius.md,
    paddingVertical: space.sm,
    paddingHorizontal: space.lg,
    // 44pt: these were ~33 (S21-2).
    minHeight: TARGET,
    minWidth: BUTTON_MIN_WIDTH,
  },
  /** A secondary action in a card (Export, Import — S25 R3 SET-2): the same
   *  box as `exportBtn`, outlined on the field fill, ink text. Solid ink is
   *  for the one primary action on a screen; Your data & account had four. */
  /** One button size on Your data & account (r6 SET-9): the Connect
   *  buttons' (`ConnectRow`: a target tall, 112 wide, body text). Export and
   *  Import were a size smaller and Sign out was bare text. */
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    backgroundColor: colors.inputBg,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    borderRadius: radius.md,
    paddingVertical: space.sm,
    paddingHorizontal: space.lg,
    minHeight: TARGET,
    minWidth: BUTTON_MIN_WIDTH,
  },
  secondaryBtnText: { color: colors.ink, fontWeight: '700', fontSize: font.body },
  exportBtnDisabled: { opacity: 0.5 },
  exportBtnText: { color: colors.onInk, fontWeight: '700', fontSize: font.body },
  exportMsg: { fontSize: font.small, color: colors.muted, marginTop: space.sm },
  proActiveRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  proActive: { fontSize: font.body, color: colors.good, fontWeight: '700' },
  proFeatures: { gap: space.xs, marginTop: space.sm },
  proFeatRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  proFeat: { fontSize: font.small, color: colors.ink },
  proUnlockBtn: { marginTop: space.md, alignSelf: 'flex-start', opacity: 0.6 },
  importDivider: { height: 1, backgroundColor: colors.line, marginVertical: space.md },
  importPreview: { marginTop: space.sm, gap: space.xs, backgroundColor: colors.paper, borderRadius: radius.md, padding: space.md },
  importActions: { flexDirection: 'row', alignItems: 'center', gap: space.lg, marginTop: space.sm },
  importCancel: { fontSize: font.body, color: colors.muted, fontWeight: '700' },
  programDurations: { marginTop: space.md, paddingTop: space.md, borderTopWidth: 1, borderTopColor: colors.line, gap: 2 },
  /** `floorStacked` for the second and later blocks of a card: the column
   *  AND the rule above it in one style (S25 round 2 SET-1/SET-2). It was
   *  `[floorStacked, digestRow]`, and `digestRow`'s `flexDirection: 'row'`
   *  came last and won — the Import button and the protein stepper were laid
   *  out beside their paragraphs and pushed off the card's right edge. One
   *  style, so no order of two can bring the row back. */
  floorStackedDivided: {
    gap: space.md,
    alignItems: 'flex-start',
    paddingTop: space.md,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  /** A switch row with its control under it once on (the protein minimum,
   *  S25 r6 SET-2): a column, the rule above, the switch row full width. */
  floorSwitchBlock: { gap: space.sm, paddingTop: space.sm, borderTopWidth: 1, borderTopColor: colors.line },
  segment: { flexDirection: 'row', gap: space.sm },
  segmentStacked: { flexDirection: 'column' },
  segmentBtnOff: { opacity: 0.5 },
  bannerSlot: { paddingHorizontal: space.xl },
  // Stepper + switch share a row; the stepper is hidden when the meal is off,
  // so the switch stays put and the row doesn't reflow as it collapses.
  mealControls: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  // 44, matching refine-targets' pace stepper (S18-15) — these were 36.
  step: {
    width: TARGET, height: TARGET, borderRadius: TARGET / 2, borderWidth: 1, borderColor: colors.lineStrong,
    alignItems: 'center', justifyContent: 'center', backgroundColor: colors.inputBg,
  },
  stepText: { fontSize: font.h3, color: colors.ink, fontWeight: '700' },
  hourValue: { fontSize: font.body, color: colors.ink, fontWeight: '700', minWidth: 56, textAlign: 'center' },
  // The volume gate: a short weight field with its unit inside the box
  // (S25 r5 SET-1), the stepper's footprint.
  gateField: {
    flexDirection: 'row', alignItems: 'center', gap: space.xs,
    minWidth: 120, minHeight: TARGET, paddingHorizontal: space.md, borderRadius: radius.md,
    borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.inputBg,
  },
  gateInput: {
    flexGrow: 1, minWidth: 64, minHeight: TARGET, paddingVertical: 0,
    fontSize: font.body, color: colors.ink, textAlign: 'right',
  },
  gateUnit: { fontSize: font.body, color: colors.muted },
  /** Beside the example, before there is a number: as dim as the example. */
  gateUnitEmpty: { color: colors.faint },
  /** Lose fat pauses the gate (S25 r8 SET-18): dimmed, still editable. */
  gatePaused: { opacity: 0.6 },
  gatePausedLine: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  gatePausedText: { flexShrink: 1, fontSize: font.small, color: colors.muted },
  gateInputErr: { borderColor: colors.danger },
  gateErr: { fontSize: font.small, color: colors.danger },
  accountHead: { gap: 2, marginBottom: space.md },
  accountEmail: { fontSize: font.small, color: colors.muted },
  deleteRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: TARGET },
  deleteLabel: { fontSize: font.body, color: colors.danger, fontWeight: '600' },
  /** Delete account under Sign out in the Account card (S25 r8 Visual). */
  deleteRowDivided: { marginTop: space.md, paddingTop: space.md, borderTopWidth: 1, borderTopColor: colors.line },
});
