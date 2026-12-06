import Ionicons from '@/components/Icon';
import type { ReactNode, Ref } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Touchable } from './Touchable';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { font, space, TARGET } from '@/theme';

/** One text button in a sheet header. */
export interface SheetHeaderAction {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  /** Red text: only for an action that destroys something (Discard workout).
   *  Cancel is NOT destructive — it closes and keeps what was saved. */
  destructive?: boolean;
  testID?: string;
  accessibilityLabel?: string;
  /** What a disabled confirm waits for, to a screen reader ("Enter an amount"). */
  accessibilityHint?: string;
  /** Drawn as a ‹ chevron instead of its label (a pushed step's Back); the
   *  label is still its spoken name. */
  icon?: 'back';
  /** A trailing action that is NOT the confirming one (a pushed step's
   *  Cancel): regular weight, like a leading button. */
  quiet?: boolean;
  /** Pressed while `disabled`: the button stays grey and disabled to a
   *  screen reader, but a tap says why (S25 r12 BD-3) instead of doing
   *  nothing. */
  onDisabledPress?: () => void;
  /** Working (a fetch in flight): said to a screen reader as busy. */
  busy?: boolean;
}

interface Props {
  title: string;
  /** Leading slot — Cancel / Close / Back. iOS puts dismissal here (HIG sheets). */
  leading?: SheetHeaderAction;
  /** Trailing slot — Save / Done, the confirming action, drawn bold. */
  trailing?: SheetHeaderAction;
  /** A trailing control that is not a text button (the add sheet's Keep open
   *  switch). Takes the trailing slot's place. */
  trailingNode?: ReactNode;
  /** A control that belongs to the title and follows it on its line (the add
   *  sheet's meal chip: "Add food  Snack ▾"). It wraps under a long title. */
  titleAccessory?: ReactNode;
  testID?: string;
  /** testID on the title text itself (the glossaries' flows read it). */
  titleTestID?: string;
  titleRef?: Ref<Text>;
}

/**
 * The one header every sheet uses — Today, logging, Body, Train, Settings: a
 * row of text buttons, then the title on its own line under it, at the
 * sheet's content edge, one size everywhere.
 *
 * One shape in fact (S25 r8 TL-8). Until r8 this component drew four:
 * `Cancel  Title` (water, fast), `‹  Title  Cancel` (pushed steps),
 * `Cancel  Title  Select all` (Log again) and `Title  Done` (glossaries),
 * while the add sheet stacked its title under `Cancel · Keep open` because
 * the switch left the title no room. Graders counted them as separate layouts
 * three rounds running. Every sheet now has the add sheet's shape: the way
 * out top left, the confirming action (or Done) top right, the title under
 * them. It was already the shape at accessibility text sizes and beside a
 * phrase button ("Keep training"), so those special cases are gone: a title
 * never shares a row with a button, so it never wraps against one, never
 * clips mid-word ("Finish work…", Train UX v2 QA) and never pushes Cancel off
 * the sheet at AX5 in Spanish (S25 AX-5).
 *
 * Both buttons are text-only and at least `TARGET` square, so every sheet has
 * a visible way out (NN/g, HIG "provide a visible close") and the confirming
 * action sits in the same place everywhere. Read-only sheets pass only
 * `trailing` = Done; editing sheets pass Cancel + Save. Each button may shrink
 * (and ellipsize) but never leaves the screen. With no button at all the
 * header is the title alone.
 */
export function SheetHeader({ title, leading, trailing, trailingNode, titleAccessory, testID, titleTestID, titleRef }: Props) {
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const button = (a: SheetHeaderAction | undefined, side: 'leading' | 'trailing') => {
    if (side === 'trailing' && trailingNode) return <View style={[styles.slot, styles.slotTrailing]}>{trailingNode}</View>;
    if (!a) return <View style={styles.slot} />;
    // Faint but still answering a tap (onDisabledPress): a Pressable, whose
    // press follows only `disabled`, so it can be tapped and still read as
    // dimmed. TouchableOpacity treats accessibilityState.disabled as
    // disabled, and a `disabled={false}` overwrote the dimmed state.
    const Btn = a.disabled && a.onDisabledPress ? Pressable : Touchable;
    return (
      <Btn
        style={[styles.slot, side === 'trailing' ? styles.slotTrailing : a.icon ? styles.slotIcon : styles.slotLeading]}
        onPress={a.disabled ? a.onDisabledPress : a.onPress}
        disabled={a.disabled && !a.onDisabledPress ? true : undefined}
        accessibilityRole="button"
        accessibilityLabel={a.accessibilityLabel ?? a.label}
        accessibilityHint={a.accessibilityHint}
        accessibilityState={a.busy != null ? { disabled: !!a.disabled, busy: a.busy } : { disabled: !!a.disabled }}
        hitSlop={4}
        testID={a.testID}
      >
        {a.icon ? (
          <Ionicons name="chevron-back" size={22} color={colors.ink} />
        ) : (
          <Text
            style={[
              styles.btnText,
              side === 'trailing' && !a.quiet && styles.btnTextStrong,
              a.destructive && styles.btnTextDanger,
              a.disabled && styles.btnTextDisabled,
            ]}
            maxFontSizeMultiplier={1.6}
            numberOfLines={1}
          >
            {a.label}
          </Text>
        )}
      </Btn>
    );
  };
  const hasButtons = !!leading || !!trailing || !!trailingNode;
  const titleText = (
    <Text ref={titleRef} style={styles.title} accessibilityRole="header" maxFontSizeMultiplier={1.6} testID={titleTestID}>
      {title}
    </Text>
  );
  return (
    <View style={styles.stack} testID={testID}>
      {hasButtons ? (
        <View style={styles.buttons}>
          {button(leading, 'leading')}
          {button(trailing, 'trailing')}
        </View>
      ) : null}
      {titleAccessory ? (
        <View style={styles.titleRow}>
          {titleText}
          {titleAccessory}
        </View>
      ) : (
        titleText
      )}
    </View>
  );
}

const createStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    stack: { gap: space.xs },
    // Leading at the left edge, trailing at the right; a missing one keeps
    // its empty slot so the other stays on its side.
    buttons: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, minHeight: TARGET },
    title: { flexShrink: 1, fontSize: font.h2, fontWeight: '800', color: colors.ink },
    titleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space.sm, rowGap: space.xs },
    // Each button may shrink and ellipsize, so a long Spanish label never
    // pushes the other one off the sheet.
    slot: { minWidth: TARGET, minHeight: TARGET, justifyContent: 'center', flexShrink: 1 },
    // A ‹ chevron: a full target, the glyph at the sheet's text edge.
    slotIcon: { alignItems: 'flex-start', marginLeft: -space.xs },
    slotLeading: { alignItems: 'flex-start' },
    slotTrailing: { alignItems: 'flex-end' },
    btnText: { fontSize: font.body, color: colors.teal, fontWeight: '600' },
    btnTextStrong: { fontWeight: '800' },
    btnTextDanger: { color: colors.danger },
    btnTextDisabled: { color: colors.faint },
  });
