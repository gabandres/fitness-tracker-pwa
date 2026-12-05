import { type ComponentProps, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  FadeInUp,
  LinearTransition,
  ReduceMotion,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
  ZoomIn,
} from 'react-native-reanimated';
import { useLocale } from '@/i18n';
import { numberSeparators } from '@/lib/date-format';
import * as haptics from '@/lib/haptics';
import { motion } from '@/theme';

/**
 * Motion primitives — the ONLY place components should get animation behavior
 * from. Everything here derives its timing from the `motion` tokens in
 * `theme.ts` and honors the OS reduce-motion setting, so a component that uses
 * these is accessible and on-system by construction.
 *
 * Reanimated works in this Expo SDK 54 setup with zero config: babel-preset-expo
 * auto-loads `react-native-worklets/plugin` when `react-native-worklets` is
 * installed (it is). If animations ever silently no-op, clear the Metro cache
 * (`expo start -c`) before suspecting the code.
 */

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const AnimatedTextInput = Animated.createAnimatedComponent(TextInput);

/** Staggered fade+rise entrance for the Nth card/row of a screen or list. */
export function enterUp(index = 0) {
  return FadeInUp.duration(motion.dur.base)
    .delay(index * motion.stagger)
    .easing(Easing.out(Easing.cubic))
    .reduceMotion(ReduceMotion.System);
}

/**
 * Entrance for the lines of a hero moment (the welcome intro). Same shape as
 * {@link enterUp} on the `motion.hero` tokens: slower, ~100 ms apart, eased —
 * never sprung. The one element with weight on that screen is the mark, and it
 * springs on its own; four things with weight read as a toy.
 */
export function heroEnter(index = 0) {
  return FadeInUp.duration(motion.hero.dur)
    .delay(motion.hero.lead + index * motion.hero.stagger)
    .easing(Easing.out(Easing.cubic))
    .reduceMotion(ReduceMotion.System);
}

/**
 * A small confirmation popping into place — the "Targets saved" tick that
 * replaces a Save button's label for a beat before the screen closes (S25 R3
 * delight). The `press` spring from a slight shrink, so it lands with one
 * settle and no wobble. Under Reduce Motion it simply appears: the tick, the
 * words and the success haptic still say it worked.
 */
export const popIn = ZoomIn.springify()
  .damping(motion.spring.press.damping)
  .stiffness(motion.spring.press.stiffness)
  .mass(motion.spring.press.mass)
  .reduceMotion(ReduceMotion.System);

/** Spring layout transition for rows that move when siblings are added/removed. */
export const springLayout = LinearTransition.springify()
  .damping(motion.spring.gentle.damping)
  .stiffness(motion.spring.gentle.stiffness)
  .reduceMotion(ReduceMotion.System);

/** Non-bouncy layout transition — for size changes that should settle cleanly
 *  (e.g. an accordion expanding) where a spring's overshoot reads as "jumpy". */
export const smoothLayout = LinearTransition.duration(motion.dur.base)
  .easing(Easing.out(Easing.cubic))
  .reduceMotion(ReduceMotion.System);

/**
 * `smoothLayout` for a CARD whose own contents change height — an exercise
 * card in a workout, a row in the template editor. iOS only.
 *
 * On Android (OnePlus 8T, reanimated 4.5.5, Fabric) the transition left the
 * card's frame at its OLD height while its children laid out at the new one:
 * in a workout "+ Add set" sat below the card's border once a set row's
 * stepper row opened (2026-11-20), and in the editor an expanded exercise drew
 * its whole body outside the collapsed card (2026-11-21). A card that is the
 * wrong size is worse than one that resizes at once, so Android gets no
 * transition; it also loses the glide when rows reorder.
 */
export const cardLayout = Platform.OS === 'android' ? undefined : smoothLayout;

type PressScaleProps = Omit<ComponentProps<typeof Pressable>, 'style'> & {
  style?: StyleProp<ViewStyle>;
  /** Scale while pressed. Default 0.96; use ~0.9 for small pills/chips. */
  scaleTo?: number;
  /** Fire haptics.tap() on press (skip when the handler already does). */
  haptic?: boolean;
  /** The Android ink ripple (UX_AUDIT Today review P8). On by default; `false`
   *  for a control whose own fill change already says "pressed". */
  ripple?: boolean;
};

/**
 * The Material press ripple, drawn in the foreground so it shows over a filled
 * chip as well as over a card. A neutral grey at low alpha rather than a theme
 * colour: it has to read on coral, ink, card and paper in both themes, and a
 * hook here would make every `PressScale` depend on `ThemeProvider` (tests
 * render some of them bare). Clipped to the control's `borderRadius` by RN.
 */
const RIPPLE = { color: 'rgba(128, 128, 128, 0.22)', foreground: true } as const;

const RIPPLE_CLIP = { overflow: 'hidden' } as const;

/**
 * `overflow: 'hidden'` for a rippling control with rounded corners, on
 * Android — or nothing. RN 0.86 Fabric draws `android_ripple` (foreground AND
 * background) as a square over a rounded control; the clip is what rounds it
 * (measured on the emulator 2026-10-07, UX_AUDIT S22). Only when a radius is
 * set: a square row needs no clip, and some controls let a child hang outside
 * their box on purpose.
 */
export function rippleClip(style: StyleProp<ViewStyle>): typeof RIPPLE_CLIP | null {
  if (Platform.OS !== 'android') return null;
  const s = StyleSheet.flatten(style);
  if (!s) return null;
  const rounded =
    s.borderRadius ||
    s.borderTopLeftRadius ||
    s.borderTopRightRadius ||
    s.borderBottomLeftRadius ||
    s.borderBottomRightRadius;
  return rounded ? RIPPLE_CLIP : null;
}

/** Pressable that springs down while pressed — the app's standard tactile CTA.
 *  On Android it also ripples, which is what a Material user reads as "this
 *  is a button"; the scale alone is an iOS idiom. */
export function PressScale({
  style,
  scaleTo = 0.96,
  haptic = false,
  ripple = true,
  onPress,
  onPressIn,
  onPressOut,
  ...rest
}: PressScaleProps) {
  const reduce = useReducedMotion();
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  // `.set()`, not `scale.value =`: the React Compiler treats a hook's return as
  // immutable and bailed out of this component (and every screen inherits that
  // — this is the app's one button). Reanimated 4 added `set`/`get` for exactly
  // this; same write, compiler-visible.
  return (
    <AnimatedPressable
      android_ripple={Platform.OS === 'android' && ripple ? RIPPLE : undefined}
      {...rest}
      style={[style, ripple && rippleClip(style), animatedStyle]}
      onPressIn={(e) => {
        if (!reduce) scale.set(withSpring(scaleTo, motion.spring.press));
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        scale.set(withSpring(1, motion.spring.press));
        onPressOut?.(e);
      }}
      onPress={(e) => {
        if (haptic) haptics.tap();
        onPress?.(e);
      }}
    />
  );
}

/**
 * Celebration pulse: returns an animated style and a `trigger()` that bounces
 * the element once (scale up, spring back). No-op under reduce motion — pair
 * the trigger with a haptic so the reward still lands.
 */
export function usePulse(scaleTo = 1.25) {
  const reduce = useReducedMotion();
  const scale = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const trigger = useCallback(() => {
    if (reduce) return;
    scale.set(withSequence(withSpring(scaleTo, motion.spring.press), withSpring(1, motion.spring.gentle)));
  }, [reduce, scaleTo, scale]);
  return [style, trigger] as const;
}

/**
 * Format with grouping and fixed decimals ("12345.67", 1 → "12,345.7").
 * Worklet — runs on the UI thread.
 *
 * The separators are PARAMETERS, not literals. A worklet runs in its own JS
 * runtime and has no `Intl`, so it cannot ask what a locale groups with; it
 * used to assume a comma, which was correct for `en` and `es-PR` and wrong
 * the moment pt-BR shipped — Brazil writes 1.974, and the big number on Today
 * is rendered through here. `numberSeparators()` resolves them on the JS
 * thread and the two characters are captured as plain strings.
 */
function formatNumber(n: number, decimals: number, group: string, decimal: string): string {
  'worklet';
  const fixed = Math.abs(n).toFixed(decimals);
  const [int, frac] = fixed.split('.');
  let out = '';
  for (let i = 0; i < int.length; i++) {
    out += int[i];
    const fromEnd = int.length - 1 - i;
    if (fromEnd > 0 && fromEnd % 3 === 0) out += group;
  }
  return (n < 0 ? '−' : '') + out + (frac ? decimal + frac : '');
}

type CountUpProps = {
  value: number;
  /**
   * The width the number must fit in, in dp. When the widest string the
   * animation shows would overflow it at the style's font size, the font
   * shrinks to fit ({@link fitCountUpFontSize}). The Today hero passes its
   * ring's clear width: from r6 the ring is 204 dp and "2,328" at 44 pt
   * needed ~118 dp of a 112 dp centre, and read "2,32" (S25 r8 TODAY-1).
   */
  fitWidth?: number;
  /** Fraction digits to render (default 0 — integers). */
  decimals?: number;
  /** Unit appended after the number (e.g. "g"). */
  suffix?: string;
  style?: StyleProp<TextStyle>;
  testID?: string;
  /**
   * What a screen reader says for this number. Defaults to the formatted
   * TARGET value (plus `suffix`) — the number the animation lands on, not a
   * frame of it. Pass the sentence when the numeral is only half the story
   * ("3 workouts"); pass nothing when a labelled parent hides its descendants
   * (`HeroRings`, the Body hero button) — the input is then never reached.
   */
  accessibilityLabel?: string;
  /**
   * Cap on Dynamic Type / font-scale growth. Default 1.4: the 72-pt hero
   * numerals clip their box at the OS's larger settings, and a display number
   * cut off at the edge is worse than one that scales less. Applied to the
   * ghost too, so the measured width and the drawn text always agree.
   */
  maxFontSizeMultiplier?: number;
  /**
   * A labelled parent says this number in its sentence: take the input out of
   * the accessibility tree outright. On Android a TextInput escapes the
   * parent's `importantForAccessibility="no-hide-descendants"` and TalkBack
   * reached it as a second, "Unlabelled" stop inside the Today rings (S25 r17
   * TB-1, from a real TalkBack pass).
   */
  hidden?: boolean;
};

/**
 * The widest string this animation will render, given where it starts and where
 * it lands. Exported for test — it is the whole input to {@link CountUpText}'s
 * sizing, and the layout defect it fixes cannot be caught any other way here.
 *
 * Longest by CHARACTER COUNT, not by measured pixels, which is an approximation
 * and a deliberate one: a proportional face makes "1" narrower than "8", so the
 * ghost can be a few points wider than strictly needed. Wider is the safe
 * direction — the text is centred inside it — while narrower is the bug.
 */
/** Approximate advance of the display face's glyphs, in em: Manrope's
 *  figures are ~0.6 em at 800, separators and signs about half that. An
 *  estimate on purpose (no layout pass on the JS thread), and rounded UP so
 *  the result errs small — a number a point smaller than it could be is
 *  invisible; one a glyph too wide is clipped. */
const DIGIT_EM = 0.64;
const MARK_EM = 0.32;

/**
 * The font size at which `text` fits `width` dp, never above `fontSize`.
 * `scale` is the font scale the text will actually render at (the system's,
 * capped by the component's `maxFontSizeMultiplier`). Exported for test.
 */
export function fitCountUpFontSize(text: string, fontSize: number, width: number, scale: number): number {
  let em = 0;
  for (const ch of text) em += ch >= '0' && ch <= '9' ? DIGIT_EM : MARK_EM;
  if (em <= 0 || width <= 0) return fontSize;
  const fits = width / (em * Math.max(scale, 1));
  return Math.min(fontSize, Math.floor(fits * 2) / 2);
}

export function widestCountUpText(
  from: number,
  to: number,
  decimals: number,
  group: string,
  decimal: string,
  suffix: string,
): string {
  const a = formatNumber(from, decimals, group, decimal) + suffix;
  const b = formatNumber(to, decimals, group, decimal) + suffix;
  return b.length >= a.length ? b : a;
}

/**
 * Number that counts to `value` when it changes (jumps under reduce motion).
 * Rendered through a read-only TextInput — the standard Reanimated trick for
 * updating text from the UI thread without re-rendering React.
 *
 * ## Why there is a hidden `<Text>` behind it
 *
 * That trick has a cost that is easy to miss: **Yoga measures this box on the
 * JS pass, from React-visible props, while `animatedProps` writes `text` on the
 * UI thread.** Layout never re-runs, so the width is frozen at whatever string
 * React last rendered — and every wider string the animation passes through is
 * CLIPPED at that width.
 *
 * Reported 2026-08-28 from the Today hero, which is the worst place for it: the
 * ring read **"1,14"** with the last glyph gone. The box had been measured for a
 * three-digit remaining and the number animated up through four digits on its
 * way to a new value. Nothing about it looks like clipping — it looks like a
 * formatter dropping a digit, which sent the first diagnosis at `formatNumber`.
 *
 * **No test in this repo could have caught it, and that is structural:**
 * `AGENTS.md` records that RNTL never runs a Yoga layout pass, which is the same
 * reason the F-series layout defects and OTA 74's unflexed row reached devices
 * with green suites. Hence {@link widestCountUpText} is extracted as a pure
 * function and tested directly.
 *
 * So a hidden `<Text>` carrying the widest string the animation will show does
 * the measuring, and the TextInput is laid over it. The ghost is the only thing
 * Yoga sees; it cannot be clipped, because it is what defines the width.
 *
 * The alternative — a fixed `minWidth` — was rejected: the right value depends
 * on the font, the locale's separators and the magnitude, and a wrong one is
 * invisible until a user crosses a digit boundary, which is exactly how this
 * defect survived.
 */
export function CountUpText({
  value,
  decimals = 0,
  suffix = '',
  style,
  testID,
  accessibilityLabel,
  maxFontSizeMultiplier = 1.4,
  fitWidth,
  hidden = false,
}: CountUpProps) {
  const { fontScale } = useWindowDimensions();
  const reduce = useReducedMotion();
  // Resolved on the JS thread; the worklet below only ever sees two strings.
  const { group, decimal } = numberSeparators(useLocale());
  const sv = useSharedValue(value);
  // The value the animation is LEAVING, held in state and advanced during
  // render (React's "adjust state when a prop changes" pattern). It used to be
  // a ref read during render, which made the React Compiler skip this
  // component — and the Today hero renders it on every snapshot. The ghost
  // below is sized from `from` → `value`, the whole span being animated.
  const [shown, setShown] = useState(value);
  const [from, setFrom] = useState(value);
  if (shown !== value) {
    setFrom(shown);
    setShown(value);
  }
  const widest = useMemo(
    () => widestCountUpText(from, value, decimals, group, decimal, suffix),
    [from, value, decimals, group, decimal, suffix],
  );
  // Shrink-to-fit, from the widest string the animation will show — the same
  // string the ghost measures — so the font never changes mid-count.
  const baseSize = StyleSheet.flatten(style)?.fontSize;
  const fitted =
    fitWidth != null && typeof baseSize === 'number'
      ? fitCountUpFontSize(widest, baseSize, fitWidth, Math.min(fontScale, maxFontSizeMultiplier))
      : null;
  const fitStyle = fitted != null && fitted < (baseSize as number) ? { fontSize: fitted } : null;
  useEffect(() => {
    sv.set(
      reduce ? value : withTiming(value, { duration: motion.dur.slow, easing: Easing.out(Easing.cubic) }),
    );
  }, [value, reduce, sv]);
  const animatedProps = useAnimatedProps(() => {
    const text = formatNumber(sv.value, decimals, group, decimal) + suffix;
    return { text, defaultValue: text };
  });
  // The read-only TextInput is announced as an EDIT BOX by VoiceOver/TalkBack
  // (UX_AUDIT S18-5 named the Today hero, the Trends maintenance number and
  // the plan numerals). `role="text"` plus a label makes it a static number:
  // the label is the landing value, computed here on the JS thread, because
  // the animated frames are never visible to the accessibility tree anyway.
  const a11yLabel = accessibilityLabel ?? formatNumber(value, decimals, group, decimal) + suffix;
  // `pointerEvents="none"` on the whole wrap: a TextInput — even
  // `editable={false}` — is a first-class touch target on iOS and swallows the
  // tap before any parent Touchable sees it. Measured 2026-09-11 on the
  // simulator: the Body hero wrapped in a TouchableOpacity did nothing when the
  // number itself was tapped, which is exactly where a thumb lands. The number
  // is display-only, so nothing needs its touches.
  return (
    // Keyed on the ghost's LENGTH (S25 r8 TRN-9): the hero read "2,32" after the
    // day rolled over while Today was a frozen tab (`freezeOnBlur`) — 867 left
    // the night before, 2,328 after midnight. The ghost's text changed while the
    // screen was frozen, and Fabric kept the box it had measured for "867" (the
    // same stale-text-layout family as `RelayoutBoundary` and the r7 font fix).
    // A new key gives the ghost a NEW text node whenever the number gains or
    // loses a character, and a new node is always measured. Same length means
    // same box, so the common case never remounts; the animation's shared value
    // lives above this view and carries on.
    <View
      key={widest.length}
      style={styles.countUpWrap}
      pointerEvents="none"
      {...(hidden ? { importantForAccessibility: 'no-hide-descendants' as const, accessibilityElementsHidden: true } : null)}
    >
      {/* Sizes the box and is never seen. `accessible={false}` keeps it out of
          the a11y tree, which would otherwise read every number twice. */}
      <Text
        style={[style, fitStyle, styles.countUpGhost]}
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        numberOfLines={1}
        maxFontSizeMultiplier={maxFontSizeMultiplier}
        testID={testID ? `${testID}-ghost` : undefined}
      >
        {widest}
      </Text>
      <AnimatedTextInput
        editable={false}
        underlineColorAndroid="transparent"
        style={[styles.countUp, style, fitStyle, styles.countUpOverlay]}
        animatedProps={animatedProps}
        {...(hidden
          ? { accessible: false, focusable: false, importantForAccessibility: 'no' as const, accessibilityElementsHidden: true }
          : { accessibilityRole: 'text' as const, accessibilityLabel: a11yLabel })}
        maxFontSizeMultiplier={maxFontSizeMultiplier}
        testID={testID}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // Kill TextInput's platform padding so it lays out like a <Text>.
  countUp: { padding: 0, paddingVertical: 0, textAlign: 'center' },
  countUpWrap: { position: 'relative' },
  // `opacity` rather than `display: none` — a hidden box measures nothing.
  countUpGhost: { opacity: 0 },
  // Spelled out rather than `absoluteFill`, which is a registered style ID and
  // cannot be merged with the caller's `style` in the same array reliably.
  // `textAlignVertical` is the Android half of centring; iOS single-line
  // TextInputs centre themselves.
  countUpOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    textAlignVertical: 'center',
  },
});
