import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Touchable } from './Touchable';
import { ACCESSIBILITY_FONT_SCALE, useStacked } from '@/lib/font-scale';
import { useThemedStyles, type Theme } from '@/lib/theme-context';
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
}

interface Props {
  title: string;
  /** Leading slot — Cancel / Close / Back. iOS puts dismissal here (HIG sheets). */
  leading?: SheetHeaderAction;
  /** Trailing slot — Save / Done, the confirming action, drawn bold. */
  trailing?: SheetHeaderAction;
  testID?: string;
  /** testID on the title text itself (the glossaries' flows read it). */
  titleTestID?: string;
}

/**
 * The one header every Train sheet uses (train-ux review J6, 2026-10-11):
 * `[leading] [title] [trailing]`, both buttons text-only and at least
 * `TARGET` square, so every sheet has a visible way out (NN/g, HIG "provide a
 * visible close") and the confirming action sits in the same place everywhere.
 *
 * Read-only sheets pass only `trailing` = Done. Editing sheets pass Cancel +
 * Save. With no leading button the title starts at the sheet's content edge:
 * an empty leading slot kept its 44pt, so a wrapping title ("Myo-rep
 * clusters by muscle") hung indented over the body text it heads (v3 QA). An
 * empty TRAILING slot keeps its width, so a title never runs to the edge.
 *
 * At accessibility text sizes (font scale ≥ `ACCESSIBILITY_FONT_SCALE`, 1.5 —
 * the app's one AX threshold, S25 AX-5) the buttons take their own row and
 * the title the full width under them, with no line cap: beside "Keep
 * training" a two-word title had a quarter of the row and clipped mid-word
 * ("Finish work…", Train UX v2 QA), and at AX5 in Spanish a title pushed
 * Cancel off the sheet. In that row each button may shrink (and ellipsize)
 * but never leaves the screen.
 *
 * A leading button that is a PHRASE ("Keep training") with nothing trailing
 * (the Finish sheet, owner 2026-11-21: "looks cramped"): the empty trailing
 * slot is dropped so the title has the row to its edge, and a title that
 * still wraps beside it stacks the same way — "Finish / workout" broken over
 * two lines against the button read as one run-on line. es-PR and pt-BR
 * always stack there ("Seguir entrenando" + "Terminar entrenamiento").
 */
export function SheetHeader({ title, leading, trailing, testID, titleTestID }: Props) {
  const styles = useThemedStyles(createStyles);
  const phraseLeading = !!leading && !trailing && leading.label.length > PHRASE_LABEL_CHARS;
  // Set once the title is seen on two lines beside a phrase button, and kept:
  // stacked, the title is on one line again and must not flip back.
  const [wraps, setWraps] = useState(false);
  const stacked = useStacked(ACCESSIBILITY_FONT_SCALE) || (phraseLeading && wraps);
  const button = (a: SheetHeaderAction | undefined, side: 'leading' | 'trailing') => {
    if (!a) return <View style={styles.slot} />;
    return (
      <Touchable
        style={[styles.slot, side === 'trailing' ? styles.slotTrailing : styles.slotLeading, stacked && styles.slotStacked]}
        onPress={a.onPress}
        disabled={a.disabled}
        accessibilityRole="button"
        accessibilityLabel={a.accessibilityLabel ?? a.label}
        accessibilityState={{ disabled: !!a.disabled }}
        hitSlop={4}
        testID={a.testID}
      >
        <Text
          style={[
            styles.btnText,
            side === 'trailing' && styles.btnTextStrong,
            a.destructive && styles.btnTextDanger,
            a.disabled && styles.btnTextDisabled,
          ]}
          maxFontSizeMultiplier={1.6}
          numberOfLines={1}
        >
          {a.label}
        </Text>
      </Touchable>
    );
  };
  if (stacked) {
    return (
      <View style={styles.stack} testID={testID}>
        {leading || trailing ? (
          <View style={[styles.row, styles.stackButtons]}>
            {button(leading, 'leading')}
            {button(trailing, 'trailing')}
          </View>
        ) : null}
        <Text style={[styles.title, styles.titleStacked]} accessibilityRole="header" maxFontSizeMultiplier={1.6} testID={titleTestID}>
          {title}
        </Text>
      </View>
    );
  }
  return (
    <View style={styles.row} testID={testID}>
      {leading ? button(leading, 'leading') : null}
      <Text
        style={styles.title}
        testID={titleTestID}
        accessibilityRole="header"
        maxFontSizeMultiplier={1.6}
        numberOfLines={2}
        onTextLayout={phraseLeading ? (e) => setWraps((w) => w || e.nativeEvent.lines.length > 1) : undefined}
      >
        {title}
      </Text>
      {phraseLeading ? null : button(trailing, 'trailing')}
    </View>
  );
}

/** A leading label longer than this is a phrase, not Cancel / Close / Back
 *  ("Cancelar" is 8). */
const PHRASE_LABEL_CHARS = 8;

const createStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: TARGET },
    stack: { gap: space.xs },
    stackButtons: { justifyContent: 'space-between' },
    titleStacked: { flex: 0 },
    title: { flex: 1, fontSize: font.h2, fontWeight: '800', color: colors.ink },
    slot: { minWidth: TARGET, minHeight: TARGET, justifyContent: 'center' },
    // A second gap after Cancel: at 8pt the title read as its continuation
    // ("Cancel Edit template", train-ux F11). Rows stay 8pt everywhere else.
    slotLeading: { alignItems: 'flex-start', marginRight: space.sm },
    slotTrailing: { alignItems: 'flex-end' },
    // Stacked, the two buttons share a row: each may shrink and ellipsize, so
    // a long Spanish label never pushes the other one off the sheet.
    slotStacked: { flexShrink: 1 },
    btnText: { fontSize: font.body, color: colors.teal, fontWeight: '600' },
    btnTextStrong: { fontWeight: '800' },
    btnTextDanger: { color: colors.danger },
    btnTextDisabled: { color: colors.faint },
  });
