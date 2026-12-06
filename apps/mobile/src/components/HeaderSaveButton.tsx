import Ionicons from '@/components/Icon';
import { useLayoutEffect, useRef } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';
import Animated from 'react-native-reanimated';
import { useNavigation } from 'expo-router/react-navigation';
import { Touchable } from './Touchable';
import { popIn } from '@/lib/motion';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { font, TARGET } from '@/theme';

export interface HeaderSaveProps {
  /** The visible word ("Save"). */
  label: string;
  /** Its spoken name, when it says more than the label ("Save targets"). */
  accessibilityLabel?: string;
  onPress: () => void;
  /** Faint: nothing to save yet, or a field to fix. */
  disabled?: boolean;
  /** Pressed while faint: the button stays dimmed and disabled to a screen
   *  reader, but a tap says why (S25 r20 DT-6), as `SheetHeader`'s does. */
  onDisabledPress?: () => void;
  /** What the faint button waits for, to a screen reader. */
  accessibilityHint?: string;
  busy?: boolean;
  /** The beat after a save lands: a tick and this text, then the screen closes. */
  savedLabel?: string;
  testID?: string;
}

/**
 * The confirming action of a pushed form, in the native header's right slot
 * (S25 r21 SAVE-1 / FORM-1, owner pick): Daily targets and About you had a
 * pinned footer Save while every logging sheet confirms top right. One place
 * for "save" everywhere, drawn like `SheetHeader`'s trailing button: teal,
 * bold, faint until there is something to save, and a faint tap answers.
 */
export function HeaderSaveButton({
  label,
  accessibilityLabel,
  onPress,
  disabled,
  onDisabledPress,
  accessibilityHint,
  busy,
  savedLabel,
  testID,
}: HeaderSaveProps) {
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const faint = !!disabled && !busy && !savedLabel;
  // A Pressable while faint: TouchableOpacity drops a press while
  // accessibilityState says disabled (as in SheetHeader).
  const Btn = faint && onDisabledPress ? Pressable : Touchable;
  return (
    <Btn
      style={styles.slot}
      onPress={faint ? onDisabledPress : onPress}
      disabled={busy || !!savedLabel || (faint && !onDisabledPress) ? true : undefined}
      accessibilityRole="button"
      accessibilityLabel={savedLabel ?? accessibilityLabel ?? label}
      accessibilityHint={faint ? accessibilityHint : undefined}
      accessibilityState={{ disabled: !!disabled || !!busy || !!savedLabel, busy: !!busy }}
      hitSlop={4}
      testID={testID}
    >
      {savedLabel ? (
        <Animated.View entering={popIn} style={styles.savedRow} testID={testID ? `${testID}-done` : undefined}>
          <Ionicons
            name="checkmark-circle"
            size={20}
            color={colors.teal}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          />
          <Text style={styles.text} maxFontSizeMultiplier={1.6} numberOfLines={1}>
            {savedLabel}
          </Text>
        </Animated.View>
      ) : busy ? (
        <ActivityIndicator color={colors.teal} />
      ) : (
        <Text style={[styles.text, faint && styles.textFaint]} maxFontSizeMultiplier={1.6} numberOfLines={1}>
          {label}
        </Text>
      )}
    </Btn>
  );
}

/**
 * Puts a {@link HeaderSaveButton} in this screen's native header. The press
 * handlers are read through a ref, so the header always runs the CURRENT
 * form's save without re-setting the options on every keystroke; the options
 * change only when what the button shows does.
 */
export function useHeaderSave(props: HeaderSaveProps) {
  const navigation = useNavigation();
  const handlers = useRef({ onPress: props.onPress, onDisabledPress: props.onDisabledPress });
  useLayoutEffect(() => {
    handlers.current = { onPress: props.onPress, onDisabledPress: props.onDisabledPress };
  });
  const { label, accessibilityLabel, disabled, accessibilityHint, busy, savedLabel, testID } = props;
  const hasDisabledPress = props.onDisabledPress != null;
  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <HeaderSaveButton
          label={label}
          accessibilityLabel={accessibilityLabel}
          onPress={() => handlers.current.onPress()}
          onDisabledPress={hasDisabledPress ? () => handlers.current.onDisabledPress?.() : undefined}
          disabled={disabled}
          accessibilityHint={accessibilityHint}
          busy={busy}
          savedLabel={savedLabel}
          testID={testID}
        />
      ),
    });
  }, [navigation, label, accessibilityLabel, disabled, accessibilityHint, busy, savedLabel, testID, hasDisabledPress]);
}

const createStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    slot: { minWidth: TARGET, minHeight: TARGET, justifyContent: 'center', alignItems: 'flex-end' },
    text: { fontSize: font.body, color: colors.teal, fontWeight: '800' },
    textFaint: { color: colors.faint },
    savedRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  });
