import Ionicons from '@/components/Icon';
import { type ComponentProps, useMemo } from 'react';
import { Platform, StyleSheet, TouchableOpacity, View } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { useT } from '@/i18n';
import { useTheme } from '@/lib/theme-context';
import { space, TARGET, type } from '@/theme';

/**
 * The ONE header every pushed screen wears (S21-9, S25 R2 SHELL-1).
 *
 * The root stack set it for Settings and the screens it opens, Coach,
 * Milestones and Connected apps, but History drew its own — a bare chevron
 * beside a large title — so two back buttons looked different one push apart.
 * The pattern lives here so a nested stack (History's calendar and its day)
 * can wear the same one instead of re-drawing it:
 *
 *   const base = useDetailHeaderOptions();
 *   <Stack.Screen options={{ ...base, title, headerLeft: () => <HeaderBack testID="history-back" onPress={…} /> }} />
 *
 * The system header: the platform's back button with its swipe and long-press
 * history, the iOS 26 glass, a centred title on iOS and a leading one on
 * Android. `minimal` drops the back title beside the chevron; `headerBackTitle`
 * is still what VoiceOver reads — without it the button announces the
 * previous route's NAME ("(app)", "index"). Manrope for the title, without a
 * weight (ADR-0014).
 */
export function useDetailHeaderOptions() {
  const t = useT();
  const { colors } = useTheme();
  return useMemo(
    () => ({
      headerShown: true,
      animation: 'default' as const,
      gestureEnabled: true,
      headerBackButtonDisplayMode: 'minimal' as const,
      headerBackTitle: t('common.back'),
      headerShadowVisible: false,
      headerStyle: { backgroundColor: colors.paper },
      headerTintColor: colors.ink,
      headerTitleStyle: { color: colors.ink, fontFamily: type.heading },
    }),
    [t, colors],
  );
}

/**
 * The header's back button, where the platform's own will not do (a screen
 * opened cold with nothing beneath it; Android always — its toolbar's button
 * is named in the SYSTEM locale, S25 AND-15/AND-17). The platform's glyph —
 * Material's ← on Android, the chevron on iOS — at a full target, named in the
 * app's language. Drawn into `headerLeft`, so on iOS 26 it sits in the same
 * glass the system button does.
 */
export function HeaderBack({ testID, onPress }: { testID: string; onPress: () => void }) {
  const t = useT();
  const { colors } = useTheme();
  return (
    <TouchableOpacity
      onPress={onPress}
      hitSlop={10}
      style={styles.back}
      accessibilityRole="button"
      accessibilityLabel={t('common.back')}
      testID={testID}
    >
      <Ionicons
        name={Platform.OS === 'android' ? 'arrow-back' : 'chevron-back'}
        size={Platform.OS === 'android' ? 24 : 26}
        color={colors.ink}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
    </TouchableOpacity>
  );
}

/** Whether a screen needs `HeaderBack` drawn: Android always, iOS only when
 *  the stack has nothing beneath it (the system button is absent then). */
export function needsDrawnBack(canGoBack: boolean): boolean {
  return !canGoBack || Platform.OS === 'android';
}

/** Scroll distance over which the edge fades in — Today's `HEADER_EDGE_FADE`. */
const EDGE_FADE = 12;

/**
 * A pushed screen's scrolling body with the header's scroll-edge cue (S25 r5
 * SET-7): a hairline under the header that fades in once content passes
 * under it, as Today's does. The header itself keeps
 * `headerShadowVisible: false`, so at rest the page and the bar are one
 * surface; scrolled, the line says where the bar ends. Driven on the UI
 * thread; opacity only, so Reduce Motion has nothing to stop.
 */
export function DetailScrollView({ children, ...props }: ComponentProps<typeof Animated.ScrollView>) {
  const { colors } = useTheme();
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });
  const edge = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [0, EDGE_FADE], [0, 1], Extrapolation.CLAMP),
  }));
  return (
    <View style={styles.scrollFrame}>
      <Animated.ScrollView {...props} onScroll={onScroll} scrollEventThrottle={16}>
        {children}
      </Animated.ScrollView>
      <Animated.View pointerEvents="none" style={[styles.edge, { backgroundColor: colors.line }, edge]} testID="detail-scroll-edge" />
    </View>
  );
}

const styles = StyleSheet.create({
  // iOS 26 wraps a drawn header item in glass with its own side insets, so a
  // TARGET-wide box came out an oval beside the system back's circle (S25 r12
  // SHL-2, History). Narrower and centred there; `hitSlop` keeps the target.
  back:
    Platform.OS === 'ios'
      ? { width: TARGET - space.sm - 1, minHeight: TARGET, alignItems: 'center', justifyContent: 'center' }
      : { minWidth: TARGET, minHeight: TARGET, justifyContent: 'center' },
  scrollFrame: { flex: 1 },
  edge: { position: 'absolute', left: 0, right: 0, top: 0, height: 1 },
});
