import Ionicons from '@/components/Icon';
import { type ComponentProps, type ReactNode, useMemo } from 'react';
import { Platform, StyleSheet, TouchableOpacity, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { useT } from '@/i18n';
import { wordEm } from '@/lib/font-scale';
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

/** Android's toolbar title at the default text size, dp. */
const TITLE_SIZE = 20;
/** What the title may grow to, and shrink to so that it fits. */
const TITLE_MAX = 28;
const TITLE_MIN = 16;
/** dp the toolbar keeps for the back button and its edges. */
const TITLE_CHROME = 88;

/**
 * The Android title's `fontSize` (sp) at large text, or undefined to leave the
 * toolbar's own. The toolbar draws one line and grows it with the text
 * setting, so at 200 % "Your data & account" was cut to "Your data & acc…"
 * (UX r7 ignia-c-off-P-AND-05-1). Grown up to {@link TITLE_MAX}, then only as
 * far as the whole title fits. iOS's bar does not scale its title. Pure.
 */
export function headerTitleSize(title: string, width: number, fontScale: number, os: string = Platform.OS): number | undefined {
  if (os !== 'android' || fontScale <= 1) return undefined;
  const fit = (width - TITLE_CHROME) / wordEm(title);
  const dp = Math.max(TITLE_MIN, Math.min(TITLE_SIZE * fontScale, TITLE_MAX, fit));
  // `fontSize` is in sp, so the setting multiplies it again; the native prop
  // is a whole number.
  return dp < TITLE_SIZE * fontScale ? Math.floor(dp / fontScale) : undefined;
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
/** Space kept between a focused field and the keyboard: its line of help. */
const KEYBOARD_GAP = 72;

/**
 * A pushed screen's scrolling body with the header's scroll-edge cue (S25 r5
 * SET-7): a hairline under the header that fades in once content passes
 * under it, as Today's does. The header itself keeps
 * `headerShadowVisible: false`, so at rest the page and the bar are one
 * surface; scrolled, the line says where the bar ends. Driven on the UI
 * thread; opacity only, so Reduce Motion has nothing to stop.
 *
 * `keyboardAware`: a page with text fields keeps the focused one above the
 * keyboard, as sign-in does — iOS by its own insets, Android (where the window
 * does not resize under <KeyboardProvider>) by keyboard-controller's scroller
 * (UX r7 ignia-c-connected-P-MOB-A39-1).
 */
export function DetailScrollView({
  children,
  keyboardAware = false,
  ...props
}: ComponentProps<typeof Animated.ScrollView> & { keyboardAware?: boolean }) {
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
      {keyboardAware && Platform.OS === 'android' ? (
        // Its own scroller is an `Animated.ScrollView`, so the handler holds.
        // `bottomOffset` leaves room for the field's hint or error line.
        <KeyboardAwareScrollView {...(props as object)} bottomOffset={KEYBOARD_GAP} onScroll={onScroll} scrollEventThrottle={16}>
          {children as ReactNode}
        </KeyboardAwareScrollView>
      ) : (
        <Animated.ScrollView {...props} automaticallyAdjustKeyboardInsets={keyboardAware} onScroll={onScroll} scrollEventThrottle={16}>
          {children}
        </Animated.ScrollView>
      )}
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
