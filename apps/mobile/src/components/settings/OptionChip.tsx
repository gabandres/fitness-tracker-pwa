import Ionicons from '@expo/vector-icons/Ionicons';
import type { StyleProp, ViewStyle } from 'react-native';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { font, radius, space, TARGET } from '@/theme';

/**
 * How a chosen option looks, everywhere an option is chosen (S25 r6 SET-1).
 *
 * Solid ink meant two things on one screen: the selected choice ("Lose fat",
 * "Automatic", "Male") and the primary button under it ("Save targets"). Ink
 * is the primary action's now, and only its. A selected option is the teal
 * secondary accent — its outline, its wash, and a check — the same cue in
 * every theme, and not colour alone (the check and the heavier edge carry it).
 *
 * `selectionStyles` is the one definition; `OptionChip` draws it for a plain
 * choice, and screens whose options are richer cards (onboarding's goal
 * cards) spread the same styles onto their own.
 */
export const selectionStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    /** The selected option's box: teal edge, teal wash. 2 wide so the edge is
     *  a cue of its own beside the 1-wide unselected `lineStrong`. */
    on: { backgroundColor: colors.tealSoft, borderColor: colors.tealSolid, borderWidth: 2 },
    /** Its label: still ink — the wash is light in light mode, deep in dark. */
    onText: { color: colors.ink },
  });

/** The check's colour on a selected option (4.7:1 on `tealSoft`, theme.ts). */
export function useSelectionCheckColor(): string {
  return useTheme().colors.tealSolid;
}

/**
 * One option of a choice: a radio with its label (and an optional hint
 * line), the check beside the label once chosen. `fill` shares a row's width
 * (a segment); without it the option is a full-width row (a list of levels).
 */
export function OptionChip({
  label,
  hint,
  selected,
  onPress,
  testID,
  fill = false,
  disabled = false,
  dimmed = false,
  compact = false,
  accessibilityLabel,
  style,
}: {
  label: string;
  hint?: string | null;
  selected: boolean;
  onPress: () => void;
  testID?: string;
  /** Share the row's width with its siblings (a segment). */
  fill?: boolean;
  disabled?: boolean;
  /** Greyed (offline) — `disabled` alone also covers a save in flight. */
  dimmed?: boolean;
  /** The smaller label size of a preference segment. */
  compact?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useThemedStyles(createStyles);
  const sel = useThemedStyles(selectionStyles);
  const check = useSelectionCheckColor();
  const row = hint != null && hint !== '';
  return (
    <TouchableOpacity
      style={[styles.box, fill && styles.fill, row ? styles.boxRow : styles.boxCentered, selected && sel.on, dimmed && styles.dimmed, style]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ selected, disabled }}
      // Named outright, so the check's glyph is never read as text.
      accessibilityLabel={accessibilityLabel ?? (row ? `${label}, ${hint}` : label)}
      testID={testID}
    >
      {row ? (
        <>
          <View style={styles.texts}>
            <Text style={[styles.label, styles.labelStrong]}>{label}</Text>
            <Text style={styles.hint}>{hint}</Text>
          </View>
          {selected ? (
            <Ionicons name="checkmark-circle" size={22} color={check} accessibilityElementsHidden importantForAccessibility="no" />
          ) : null}
        </>
      ) : (
        <View style={styles.inline}>
          {selected ? (
            <Ionicons name="checkmark" size={compact ? 16 : 18} color={check} accessibilityElementsHidden importantForAccessibility="no" />
          ) : null}
          <Text style={[styles.label, compact && styles.labelCompact, selected && sel.onText, selected && styles.labelOn]}>{label}</Text>
        </View>
      )}
    </TouchableOpacity>
  );
}

const createStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    box: {
      minHeight: TARGET,
      borderWidth: 1,
      // A control's edge (WCAG 1.4.11, 3:1) — `line` is ~1.2:1.
      borderColor: colors.lineStrong,
      borderRadius: radius.md,
      backgroundColor: colors.inputBg,
    },
    fill: { flex: 1 },
    boxCentered: { justifyContent: 'center', alignItems: 'center', paddingVertical: space.md, paddingHorizontal: space.sm },
    boxRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: space.lg,
      paddingVertical: space.md,
    },
    dimmed: { opacity: 0.5 },
    inline: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xs, flexShrink: 1 },
    texts: { flex: 1, gap: 2, marginRight: space.sm },
    label: { fontSize: font.body, color: colors.muted, fontWeight: '600', textAlign: 'center', flexShrink: 1 },
    labelCompact: { fontSize: font.small },
    labelOn: { fontWeight: '700' },
    labelStrong: { color: colors.ink, textAlign: 'left' },
    hint: { fontSize: font.small, color: colors.muted },
  });
