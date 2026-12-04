import Ionicons from '@/components/Icon';
import { useEffect } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { motion } from '@/theme';

/**
 * A disclosure chevron that turns as its row opens (S25 r15 TRN-4): down when
 * closed, up when open. Decoration only: it is hidden from screen readers,
 * because the row it sits in carries `accessibilityState.expanded`. Under
 * Reduce Motion it flips without turning.
 */
export function DisclosureChevron({ open, color, size = 18, testID, style: outer }: { open: boolean; color: string; size?: number; testID?: string; style?: StyleProp<ViewStyle> }) {
  const reduce = useReducedMotion();
  const turn = useSharedValue(open ? 1 : 0);
  useEffect(() => {
    const to = open ? 1 : 0;
    turn.set(reduce ? to : withTiming(to, { duration: motion.dur.fast }));
  }, [open, reduce, turn]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get() * 180}deg` }] }));
  return (
    <Animated.View
      style={[outer, style]}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      testID={testID}
    >
      <Ionicons name="chevron-down" size={size} color={color} />
    </Animated.View>
  );
}
