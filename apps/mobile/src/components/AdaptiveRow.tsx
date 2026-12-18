import type { ReactNode } from 'react';
import { type StyleProp, View, type ViewStyle } from 'react-native';
import { useStacked } from '@/lib/font-scale';

/**
 * A row that becomes a column at large text sizes (S25-AX). Use it wherever a
 * label sits beside a value, a number beside a unit column, or a title beside
 * a link or button: at AX sizes two phrases side by side truncate ("Chicke n
 * thig…", "610 k…") or break one letter per line, and WCAG 1.4.4 / 1.4.10 ask
 * that they reflow instead.
 *
 * Inline: `flexDirection: 'row'`, children vertically centred, `gap` between.
 * Stacked: a column, children start-aligned, the same `gap`. Children that
 * carried `flex: 1` keep working in both (a column gives them the full width).
 * Never put `numberOfLines` on a child that must stay readable when stacked —
 * the column gives it room; truncating it there defeats the point.
 */
export function AdaptiveRow({
  children,
  style,
  stackedStyle,
  gap = 8,
  threshold,
  accessibilityLabel,
  testID,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Extra style applied only when stacked (e.g. a different padding). */
  stackedStyle?: StyleProp<ViewStyle>;
  gap?: number;
  /** Font scale to stack at; defaults to `STACK_FONT_SCALE` (1.35). */
  threshold?: number;
  /** Reads the row as one stop, with this name. */
  accessibilityLabel?: string;
  testID?: string;
}) {
  const stacked = useStacked(threshold);
  return (
    <View
      testID={testID}
      {...(accessibilityLabel != null ? { accessible: true, accessibilityLabel } : {})}
      style={[
        stacked
          ? { flexDirection: 'column', alignItems: 'flex-start', gap }
          : { flexDirection: 'row', alignItems: 'center', gap },
        style,
        // The direction is the component's job, so it is applied LAST: a
        // caller style that says `flexDirection: 'row'` (trends `kv`) used to
        // win and the row never stacked (S25X-AX-1).
        stacked ? [{ flexDirection: 'column', alignItems: 'flex-start' }, stackedStyle] : null,
      ]}
    >
      {children}
    </View>
  );
}
