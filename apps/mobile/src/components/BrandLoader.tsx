import { useEffect, type ComponentProps } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { Flame } from '@/components/Flame';
import { useT } from '@/i18n';
import { useTheme } from '@/lib/theme-context';
import { font, space, type } from '@/theme';

const SIZE = 104;
/** The loader's flame size — the welcome intro starts its flame at exactly
 *  this, in exactly this wrap, so the handoff from splash to intro is one
 *  fire and not two. */
export const BRAND_LOADER_SIZE = SIZE;
// Ember spawn points around the flame base (x offset from center, start delay).
const EMBERS = [
  { x: -18, delay: 0, drift: -10, dur: 1600 },
  { x: 14, delay: 260, drift: 8, dur: 1900 },
  { x: -6, delay: 520, drift: -4, dur: 1500 },
  { x: 22, delay: 780, drift: 12, dur: 2000 },
  { x: -22, delay: 1040, drift: -14, dur: 1750 },
  { x: 4, delay: 1300, drift: 6, dur: 1650 },
];

/** A single spark that rises off the fire, drifting and fading as it cools. */
function Ember({ x, delay, drift, dur, color }: { x: number; delay: number; drift: number; dur: number; color: string }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withDelay(delay, withRepeat(withTiming(1, { duration: dur, easing: Easing.out(Easing.cubic) }), -1));
  }, [t, delay, dur]);
  const style = useAnimatedStyle(() => ({
    // Fade in fast, then cool to nothing over the rise.
    opacity: t.value < 0.1 ? t.value * 8 : (1 - t.value) * 0.85,
    transform: [
      { translateX: x + drift * t.value },
      { translateY: -t.value * (SIZE * 0.85) },
      { scale: 1 - t.value * 0.6 },
    ],
  }));
  return <Animated.View style={[styles.ember, { backgroundColor: color }, style]} />;
}

/**
 * Branded loading / splash: the {@link Flame} ember burns while sparks rise off
 * it and the "Ignia" wordmark settles below. Rendered by the root layout for
 * BOTH the boot splash and every in-app loading state, so the fire is the same
 * moment everywhere (not a static system splash). Exports to web → Playwright.
 */
export function BrandLoader() {
  const { colors } = useTheme();
  const t = useT();
  const reduce = useReducedMotion();

  // Wordmark rises + fades in under the flame.
  const enter = useSharedValue(reduce ? 1 : 0);
  useEffect(() => {
    if (!reduce) enter.value = withDelay(160, withTiming(1, { duration: 460, easing: Easing.out(Easing.cubic) }));
  }, [enter, reduce]);
  const wordStyle = useAnimatedStyle(() => ({
    opacity: enter.value,
    transform: [{ translateY: (1 - enter.value) * 10 }],
  }));

  return (
    // One element for a screen reader: "Loading, progress bar" — the flame and
    // embers are decoration, and the wordmark alone said nothing of waiting.
    <View
      style={styles.wrap}
      testID="brand-loader"
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t('common.loading')}
    >
      <View style={{ width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center' }}>
        {!reduce &&
          EMBERS.map((e, i) => (
            <Ember key={i} x={e.x} delay={e.delay} drift={e.drift} dur={e.dur} color={i % 2 ? colors.carbs : colors.ring} />
          ))}
        <Flame size={SIZE} flicker />
      </View>
      <BrandWordmark style={wordStyle} />
    </View>
  );
}

/**
 * The "Ignia" wordmark exactly as the loader sets it. Shared with the welcome
 * intro rather than copied there, so the two can never drift apart by a point
 * of letter-spacing — the intro's whole trick is being pixel-identical to the
 * loader at the instant the overlay lifts.
 */
export function BrandWordmark({ style }: { style?: ComponentProps<typeof Animated.Text>['style'] }) {
  const { colors } = useTheme();
  // Brand chrome, capped (S25 FR-10): at the largest text sizes the box's
  // `minWidth` was outgrown and the welcome screen read "Igni". 1.3 is the
  // floor the app allows for a chrome cap; the loader and the welcome twin
  // share this one element, so the handoff geometry stays identical.
  return <Animated.Text maxFontSizeMultiplier={1.3} style={[styles.word, { color: colors.ink }, style]}>Ignia</Animated.Text>;
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: space.lg },
  ember: { position: 'absolute', bottom: SIZE * 0.34, width: 5, height: 5, borderRadius: 3 },
  // The wordmark must NOT depend on RN measuring it correctly. letterSpacing on
  // a custom display font makes RN under-measure the text width and the view
  // clips whatever overflows — on Android that swallowed the trailing "a"
  // ENTIRELY, so every cold start read "Igni" (caught by the Maestro suite's
  // first collected Android capture, 2026-08-09; an earlier iOS-only fix added
  // paddingHorizontal, which was not enough here).
  //
  // minWidth is the fix that cannot regress: the box is wider than the word can
  // ever be, so centered text has room on both sides no matter what measurement
  // returns. lineHeight + paddingVertical do the same job vertically, for the
  // "g" descender.
  word: {
    fontFamily: type.display,
    fontSize: font.h1,
    lineHeight: Math.round(font.h1 * 1.4),
    letterSpacing: 1.5,
    minWidth: 240,
    paddingHorizontal: 8,
    paddingVertical: 4,
    textAlign: 'center',
  },
});

/** The loader's column (flame over wordmark) — the geometry the intro mirrors. */
export const BRAND_LOADER_WRAP = styles.wrap;
