import type Ionicons from '@expo/vector-icons/Ionicons';
import type { SFSymbol } from 'expo-symbols';
import type { ComponentProps, ReactNode } from 'react';
import { StyleSheet, TouchableOpacity, type GestureResponderEvent, type StyleProp, type ViewStyle } from 'react-native';
import { Glyph } from '@/components/charts/Glyph';
import { useTheme } from '@/lib/theme-context';
import { TARGET } from '@/theme';

/** One size for every tab header's icon (S25 SHELL-7). */
export const HEADER_ICON_SIZE = 24;

/**
 * One icon button in a tab's header — the "?" on all four tabs, Today's
 * calendar (S25 SHELL-7). They were four hand-built buttons: 22pt on Today and
 * 24 elsewhere, an Ionicons font glyph on two tabs and an SF Symbol on the
 * other two, and a 10pt hitSlop standing in for a target on one. Same glyph
 * set, size, colour and platform target everywhere now; the label is the
 * button's spoken name and its large-content title, so it is never only a
 * picture.
 */
export function HeaderIconButton({
  ios,
  android,
  label,
  onPress,
  testID,
  style,
  children,
  ...rest
}: {
  ios: SFSymbol;
  android: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: (e: GestureResponderEvent) => void;
  testID: string;
  style?: StyleProp<ViewStyle>;
  /** Drawn over the glyph (a badge). */
  children?: ReactNode;
} & Pick<
  ComponentProps<typeof TouchableOpacity>,
  'onLongPress' | 'accessibilityActions' | 'onAccessibilityAction' | 'accessibilityShowsLargeContentViewer'
>) {
  const { colors } = useTheme();
  return (
    <TouchableOpacity
      onPress={onPress}
      testID={testID}
      style={[styles.btn, style]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityShowsLargeContentViewer
      accessibilityLargeContentTitle={label}
      {...rest}
    >
      <Glyph ios={ios} android={android} size={HEADER_ICON_SIZE} color={colors.muted} />
      {children}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  btn: { minWidth: TARGET, minHeight: TARGET, alignItems: 'center', justifyContent: 'center' },
});
