import Ionicons from '@/components/Icon';
import { useId } from 'react';
import { InputAccessoryView, Keyboard, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useT } from '@/i18n';
import * as haptics from '@/lib/haptics';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { font, space, TARGET } from '@/theme';

/*
 * iOS number pads have no Return key (`keyboardType="numeric"` is
 * UIKeyboardTypeDecimalPad). Two things in React Native 0.86 (Fabric) decide
 * how this file handles that — both read from its source, neither visible to
 * tsc or jest:
 *
 * 1. RN ALREADY draws a one-button UIToolbar above a number pad whenever the
 *    input sets `returnKeyType`; the button fires `onSubmitEditing` and is
 *    titled from the return key type — in hardcoded ENGLISH ("Next", "Done")
 *    unless `inputAccessoryViewButtonLabel` is passed. So es-PR and pt-BR users
 *    saw "Next"/"Done" on every number field. `useDoneKeyProps` localizes it.
 *
 * 2. `<InputAccessoryView nativeID>` links to ONE input: at its own
 *    `didMoveToWindow` it searches the window for the first TextInput whose
 *    `inputAccessoryViewID` matches, attaches, and never looks again. Sharing
 *    one id across several inputs (what the RN docs suggest) leaves every input
 *    but the first with NO bar — and an input carrying an id also loses the
 *    built-in toolbar from (1). So each input gets its OWN bar, rendered right
 *    AFTER it in the same parent, mounted and unmounted with it: the input is
 *    already in the window when the bar looks for it. An input that
 *    `autoFocus`es would take the keyboard before its bar attached, so those
 *    stay on (1) instead.
 *
 * 3. The id must be NEW ON EVERY MOUNT (`useKeyboardBarId`). Fabric recycles
 *    native views: a recycled text input has its native `inputAccessoryViewID`
 *    cleared (`prepareForRecycle`) but keeps its last props, and the id is
 *    written again only when the prop differs from those. So an input that
 *    remounts with the id it had before never gets it back, the bar finds no
 *    input, and the field shows no bar at all — what a collapsed and
 *    re-expanded exercise card did (S23-14). Read from
 *    `RCTTextInputComponentView.mm`; not seen on a device.
 */

/**
 * ‹ › Done above one iOS number pad — the form's kcal → protein → carbs → fat
 * chain, where "previous field" matters as much as "next". Renders nothing on
 * Android, whose numeric keypad has a Return key (`returnKeyType` next/done).
 * Place it immediately after the TextInput it serves (see note 2 above).
 *
 * The keyboard frame the sheet pads for includes the bar, so
 * `useKeyboardSheetPadding` lifts the pinned Save above it with no arithmetic.
 * Done only dismisses the keyboard; it never saves — Save stays the explicit
 * act, as Return does on every iOS form.
 */
export function KeyboardBar({
  nativeID,
  onPrev,
  onNext,
  done = true,
  action,
}: {
  nativeID: string;
  /** Focus the previous / next field; undefined greys the arrow out. */
  onPrev?: () => void;
  onNext?: () => void;
  /** False drops Done, for a sheet whose header Save is the one commit (the
   *  weigh-in pattern, S25 r4 BD-3): beside Save, Done read as a second. */
  done?: boolean;
  /** The sheet's commit on the bar itself, right of Done (S25 r14 F7): a
   *  sheet with no pinned CTA hid "Log it" under the pad — two taps to log. */
  action?: { label: string; onPress: () => void; disabled?: boolean; testID?: string };
}) {
  const t = useT();
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  if (Platform.OS !== 'ios') return null;
  // Test ids keep the readable part: the mount suffix differs on every run.
  const testBase = nativeID.split(BAR_ID_SEP)[0];
  const arrow = (dir: 'prev' | 'next', run: (() => void) | undefined) => (
    <TouchableOpacity
      style={styles.btn}
      onPress={() => {
        if (!run) return;
        haptics.tap();
        run();
      }}
      disabled={!run}
      accessibilityRole="button"
      accessibilityLabel={t(dir === 'prev' ? 'entry.kbPrev' : 'entry.kbNext')}
      accessibilityState={{ disabled: !run }}
      testID={`${testBase}-${dir}`}
    >
      <Ionicons
        name={dir === 'prev' ? 'chevron-back' : 'chevron-forward'}
        size={22}
        color={run ? colors.ink : colors.faint}
      />
    </TouchableOpacity>
  );
  return (
    <InputAccessoryView nativeID={nativeID} backgroundColor={colors.card}>
      <View style={styles.bar}>
        {arrow('prev', onPrev)}
        {arrow('next', onNext)}
        <View style={styles.fill} />
        {done ? (
          <TouchableOpacity
            style={[styles.btn, styles.done]}
            onPress={() => Keyboard.dismiss()}
            accessibilityRole="button"
            accessibilityLabel={t('common.done')}
            testID={`${testBase}-done`}
          >
            <Text style={styles.doneText} maxFontSizeMultiplier={1.4}>{t('common.done')}</Text>
          </TouchableOpacity>
        ) : null}
        {action ? (
          <TouchableOpacity
            style={[styles.btn, styles.done]}
            onPress={() => {
              if (action.disabled) return;
              Keyboard.dismiss();
              action.onPress();
            }}
            disabled={action.disabled}
            accessibilityRole="button"
            accessibilityLabel={action.label}
            accessibilityState={{ disabled: !!action.disabled }}
            testID={action.testID ?? `${testBase}-action`}
          >
            <Text style={[styles.doneText, action.disabled ? styles.actionOff : null]} maxFontSizeMultiplier={1.4}>{action.label}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </InputAccessoryView>
  );
}

const BAR_ID_SEP = '#';

/**
 * The accessory id for one input and its `KeyboardBar`: `base`, plus a suffix
 * no earlier mount has had (note 3 above). Pass the result to both.
 */
export function useKeyboardBarId(base: string) {
  return `${base}${BAR_ID_SEP}${useId()}`;
}

/**
 * The props a TextInput needs to show its `KeyboardBar`: the accessory id, and
 * a keyboard drawn in the app's own scheme so the bar (painted from the
 * palette) and the keys under it never disagree — the app has its own
 * light/dark setting, and the system keyboard otherwise follows the OS one.
 * Empty off iOS.
 */
export function useKeyboardBarProps(nativeID: string) {
  const { scheme } = useTheme();
  return Platform.OS === 'ios'
    ? { inputAccessoryViewID: nativeID, keyboardAppearance: scheme }
    : {};
}

/**
 * A lone number field's way off the keyboard: RN's own toolbar (note 1), with
 * its button in the user's language. Also right for a field that autoFocuses,
 * which a `KeyboardBar` cannot serve. Android gets a Done return key.
 */
export function useDoneKeyProps() {
  const t = useT();
  return {
    returnKeyType: 'done' as const,
    ...(Platform.OS === 'ios' ? { inputAccessoryViewButtonLabel: t('common.done') } : {}),
  };
}

/** {@link useDoneKeyProps} for a number field with another one after it: the
 *  same toolbar, its button reading "Next". The caller moves the focus in
 *  `onSubmitEditing`. */
export function useNextKeyProps() {
  const t = useT();
  return {
    returnKeyType: 'next' as const,
    submitBehavior: 'submit' as const,
    ...(Platform.OS === 'ios' ? { inputAccessoryViewButtonLabel: t('tour.next') } : {}),
  };
}

const createStyles = ({ colors }: Theme) => StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: TARGET,
    paddingHorizontal: space.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.lineStrong,
    backgroundColor: colors.card,
  },
  fill: { flex: 1 },
  btn: { minWidth: TARGET, minHeight: TARGET, alignItems: 'center', justifyContent: 'center' },
  done: { paddingHorizontal: space.md },
  doneText: { fontSize: font.body, fontWeight: '700', color: colors.teal },
  actionOff: { color: colors.faint },
});
