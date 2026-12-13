import { useEffect, useRef, useState, type ComponentProps } from 'react';
import Ionicons from '@/components/Icon';
import { Tabs, useIsFocused, useRouter, useSegments } from 'expo-router';
import { Platform, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { announce } from '@/lib/a11y';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ConfirmHost } from '@/components/ConfirmSheet';
import { LogSpeedDial } from '@/components/LogSpeedDial';
import { ToastTabSlot } from '@/components/Toast';
import { ActiveWorkoutPill, PILL_TAB_CLEARANCE, pillSceneInset } from '@/components/train/ActiveWorkoutPill';
import { useT } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { useAutoApplyOta } from '@/lib/app-update';
import { useOtaPushListener, useRegisterPushToken } from '@/lib/push-token';
import { loadTourSeen, useTourHeld } from '@/lib/tour';
import { getWhatsNewSeen, markWhatsNewSeen, shouldAutoOpenWhatsNew } from '@/lib/whatsNew';
import { useHealthAutoImport } from '@/lib/health-sync';
import { hydrateActiveWorkout, useActiveWorkout } from '@/lib/active-workout-signal';
import { useOuraAutoImport } from '@/lib/oura';
import { track } from '@/lib/analytics';
import { PressScale } from '@/lib/motion';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { font, space, TARGET } from '@/theme';
import { useWorkoutIntentRouter } from '@/hooks/useStartNextWorkoutIntent';
import { useSessionIdleRouter } from '@/hooks/useSessionIdleRouter';
import { sweepOrphans } from '@/lib/rest-timer-activity';
import { GLASS_BAR_HEIGHT, GLASS_BAR_TINT_ALPHA, GLASS_TAB_BAR, TAB_FADE_ABOVE, TAB_PILL_ALPHA, glassBarGap, withAlpha } from '@/lib/glass';
import { ACCESSIBILITY_FONT_SCALE, RelayoutBoundary, useRelayoutGeneration } from '@/lib/font-scale';
import { useColumnGutter } from '@/lib/content-width';

/** The glass material, loaded only where it is drawn (iOS 26). */
const GlassBackground = GLASS_TAB_BAR
  ? (require('expo-glass-effect') as typeof import('expo-glass-effect')).GlassView
  : null;

/** The four tab destinations, in bar order. History is deliberately NOT here
 *  (ADR-0014): it's a lookup surface, reached from Today's calendar icon —
 *  and since 2026-10-04 a root stack route, not a hidden tab (review P1). */
const TAB_ICONS: Record<string, { outline: keyof typeof Ionicons.glyphMap; filled: keyof typeof Ionicons.glyphMap }> = {
  index: { outline: 'today-outline', filled: 'today' },
  train: { outline: 'barbell-outline', filled: 'barbell' },
  // A pair whose filled face differs (S25 r6 SHELL-2): 'trending-up' is a
  // stroke either way, so a selected Trends looked unselected.
  trends: { outline: 'stats-chart-outline', filled: 'stats-chart' },
  body: { outline: 'body-outline', filled: 'body' },
};
const LEFT_TABS = ['index', 'train'];
const RIGHT_TABS = ['trends', 'body'];
const TAB_ROUTES = [...LEFT_TABS, ...RIGHT_TABS];

/** Tab labels grow with Dynamic Type this far (S21: was 1.2, which left the
 *  bar's words smaller than the body text from the second Larger Text step).
 *  Four labels and the raised + share ~360dp, so past ~1.2× the long ones
 *  ("Entrenar", "Tendências") would ellipsize — they shrink to fit their cell
 *  instead (`TAB_LABEL_MIN_FIT`), which keeps the whole word. Each tab also
 *  offers the large-content viewer (review A2). */
const TAB_LABEL_MAX_SCALE = 1.4;
/** How far a long label may shrink to fit its cell before it would ellipsize. */
const TAB_LABEL_MIN_FIT = 0.75;
/** At accessibility sizes a label cannot be both legible and inside a ~70dp
 *  cell, so the bar shows larger icons alone — what the system tab bar does —
 *  and the name stays on each tab's accessibility label, spoken and shown in
 *  the large-content viewer. */
const TAB_ICON_SIZE = 23;
const TAB_ICON_SIZE_LARGE = 28;

// TAB_FADE_ABOVE (how far above the capsule the fade starts) lives in
// `lib/glass`: Today's first-log scroll clears it too (UX r5).
/** How far the raised + stands above the capsule (`pillSlot`'s note). The
 *  fade is near-opaque from here down (S25 r5 SHELL-1): at 28 with a
 *  proportional ramp, a line of text ("Used this week …") still read in full
 *  beside the + , where the ramp had barely begun. */
const TAB_FAB_PROUD = 26;
/** The fade's opacity at the + 's top. From the capsule's top down it is
 *  solid (S25 r6 SHELL-1): at 0.96 a row under the bar ("Greek yogurt…",
 *  "9,775 lb") still read in the strip beneath it. */
const TAB_FADE_AT_FAB = 0.9;

/**
 * The soft backing under the floating glass capsule (S25 R4 SHELL-1): the
 * canvas colour, clear at the top and near-solid from the capsule's middle
 * down. Without it the rows that scroll under the bar showed in full on
 * both sides of it and in the strip beneath it — "Not fasting" and a
 * button peeking out under the tabs — which read as clutter, where iOS's
 * own tab bar fades the content it floats over. Static: nothing moves, so
 * there is nothing for Reduce Motion to stop. It takes no touches.
 */
function TabBarFade({ color }: { color: string }) {
  // Two pieces with fixed heights, not one gradient in fractions of the
  // stack: the stack is taller with the workout pill in it, and a fraction
  // put the ramp's end somewhere different each time. The ramp ends at the
  // + 's top whatever is below it.
  return (
    <View pointerEvents="none" style={fadeStyle} testID="tab-bar-fade">
      <View style={fadeRampStyle}>
        <Svg width="100%" height="100%" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id="tabBarFadeRamp" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={color} stopOpacity={0} />
              <Stop offset="1" stopColor={color} stopOpacity={TAB_FADE_AT_FAB} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#tabBarFadeRamp)" />
        </Svg>
      </View>
      <View style={fadeProudStyle}>
        <Svg width="100%" height="100%" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id="tabBarFadeProud" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={color} stopOpacity={TAB_FADE_AT_FAB} />
              <Stop offset="1" stopColor={color} stopOpacity={1} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#tabBarFadeProud)" />
        </Svg>
      </View>
      {/* The capsule's top down: the canvas itself, nothing reads through. */}
      <View style={[fadeBodyStyle, { backgroundColor: color }]} testID="tab-bar-fade-solid" />
    </View>
  );
}
const TAB_FADE_RAMP = TAB_FADE_ABOVE - TAB_FAB_PROUD;
const fadeStyle = { position: 'absolute', left: 0, right: 0, bottom: 0, top: -TAB_FADE_ABOVE } as const;
const fadeRampStyle = { height: TAB_FADE_RAMP } as const;
const fadeProudStyle = { height: TAB_FAB_PROUD } as const;
const fadeBodyStyle = { flex: 1 } as const;

/** Material 3's active indicator — the pill behind the focused tab's icon —
 *  on Android only. iOS's tab bar marks the focused tab by tint and a filled
 *  glyph alone, which this bar already does on both. */
const TAB_INDICATOR = Platform.OS === 'android';

/**
 * expo-router 57 vendored react-navigation and dropped its `@react-navigation/*`
 * dependencies, so `BottomTabBarProps` is no longer importable from there. Derive
 * the props from what `<Tabs>` actually hands its `tabBar` — that stays correct
 * across expo-router patches, where a deep import into `expo-router/build/…`
 * would not.
 */
type AppTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

/**
 * Custom tab bar: 4 destinations split around the raised coral **Log
 * button** — the one-thumb log action from anywhere. It navigates to Today
 * with an `openAdd` nonce; Today opens the EntrySheet, so every log ends
 * with the hero ring re-sweeping to the new total (the built-in
 * celebration).
 */
function AppTabBar({
  state,
  descriptors,
  navigation,
  onPillBand,
}: AppTabBarProps & {
  /** The floating stack's height (pill + capsule) as laid out while the pill
   *  shows — what the tabs' content is inset by under glass. */
  onPillBand: (height: number) => void;
}) {
  const t = useT();
  const styles = useThemedStyles(createStyles);
  const { colors, scheme } = useTheme();
  const insets = useSafeAreaInsets();
  // On a wide window (an iPhone Duo's inner display, a foldable) the bar sits
  // under the content column rather than spreading four tabs across ~8".
  const gutter = useColumnGutter();
  // (The History day detail's "no second + over my own" spacer, UX_AUDIT
  // S16-3, went with History's move to the root stack: no tab bar is drawn
  // over a pushed route at all.)
  // A workout left open is invisible from every tab but Train — and the raised
  // Log button actively pulls you to Today mid-session. One dot, from a signal
  // that opens no listener (`active-workout-signal.ts`).
  const workout = useActiveWorkout();
  const iconsOnly = useWindowDimensions().fontScale >= ACCESSIBILITY_FONT_SCALE;
  // iOS 26: a Liquid Glass capsule floating over the content, the way the
  // system tab bar sits (owner-approved 2026-10-05). The content runs under
  // it — every tab pads by `TAB_SCROLL_BAND`. Only on the four tabs: Settings,
  // the targets screens and Feedback were hidden routes in this navigator
  // until S21-1, none padded for a floating bar, and it covered their Save /
  // Send / Delete account (Impeccable native audit, 2026-10-05). They are
  // root stack routes now; the check stays so a route added here later gets
  // the opaque bar until it pads for the capsule. Elsewhere: the opaque bar.
  const current = state.routes[state.index]?.name;
  const floating = GLASS_TAB_BAR && current != null && TAB_ROUTES.includes(current);

  function tab(name: string) {
    const route = state.routes.find((r) => r.name === name);
    if (!route) return null;
    const { options } = descriptors[route.key];
    const focused = state.index === state.routes.indexOf(route);
    const icons = TAB_ICONS[name];
    const label = typeof options.title === 'string' ? options.title : name;
    const inProgress = name === 'train' && workout.active;
    const spoken = inProgress ? `${label}, ${t('train.inProgress')}` : label;
    return (
      <PressScale
        key={route.key}
        style={styles.tab}
        scaleTo={0.9}
        // Borderless (overrides PressScale's bounded one): a bounded ripple on
        // a cell this wide reads as a stripe.
        android_ripple={{ color: 'rgba(128, 128, 128, 0.22)', borderless: true, radius: 32 }}
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        accessibilityLabel={spoken}
        accessibilityShowsLargeContentViewer
        accessibilityLargeContentTitle={label}
        testID={`tab-${name}`}
        // No haptic: switching tabs is navigation, and neither platform's own
        // tab bar buzzes for it (review P6).
        onPress={() => {
          const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) navigation.navigate(route.name, route.params);
          // Re-tapping the tab you are on scrolls it to the top (Today wires
          // `useScrollToTop` to this same event). A sighted user sees the jump;
          // a screen-reader user is told (review A9).
          if (focused && !event.defaultPrevented) announce(t('a11y.scrolledToTop', { screen: label }));
        }}
      >
        {/* On the glass capsule the focused tab sits on its own opaque
            capsule, as iOS 26's tab bar draws it: glass takes its tone from
            what scrolls under it, and an `ink` glyph over the dark hero card
            vanished in light mode (S21 QA). Static — nothing to animate, so
            nothing for Reduce Motion to stop. */}
        <View
          style={floating ? [styles.glassItem, focused && styles.glassItemOn] : styles.plainItem}
          testID={floating && focused ? `tab-${name}-selected-pill` : undefined}
        >
          {/* The pill is drawn behind the icon on Android (`TAB_INDICATOR`,
              Today re-score, Platform); the dot stays pinned to the glyph. */}
          <View style={TAB_INDICATOR ? styles.indicator : undefined}>
            {TAB_INDICATOR ? <View style={[styles.indicatorPill, focused && styles.indicatorOn]} /> : null}
            <View>
              <Ionicons
                name={focused ? icons.filled : icons.outline}
                size={iconsOnly ? TAB_ICON_SIZE_LARGE : TAB_ICON_SIZE}
                // `muted`, not `faint` (S25 DK-1): on the glass `faint` fell
                // to 3.69:1 in dark; `muted` keeps AA on the tinted capsule.
                color={focused ? colors.ink : colors.muted}
              />
              {inProgress ? <View style={styles.tabDot} testID="tab-train-active" /> : null}
            </View>
          </View>
          {iconsOnly ? null : (
            <Text
              style={[styles.tabLabel, { color: focused ? colors.ink : colors.muted }]}
              maxFontSizeMultiplier={TAB_LABEL_MAX_SCALE}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={TAB_LABEL_MIN_FIT}
            >
              {label}
            </Text>
          )}
        </View>
      </PressScale>
    );
  }

  // A workout left running is one tap from every tab but its own (Train
  // review U11) — the dot on the Train icon says it exists, this says how long
  // and takes you back.
  const onTrain = current === 'train';
  const pillShown = !onTrain && workout.active;
  // The toast's reserved slot is this stack's while the tabs are on top
  // (S25 r7 TRN-2); under a pushed route the root host draws it.
  const tabsFocused = useIsFocused();
  return (
    <View
      // The opaque bar's canvas still spans the window under the gutters.
      style={[floating ? styles.floatWrap : undefined, gutter > 0 && { paddingHorizontal: gutter, backgroundColor: floating ? undefined : colors.paper }]}
      pointerEvents="box-none"
      // Measured only with the pill in it: on Train the stack is the capsule
      // alone, and the other tabs keep the inset they will need on return.
      onLayout={floating && pillShown ? (e) => onPillBand(e.nativeEvent.layout.height) : undefined}
    >
      {/* With the pill up the content already stops at the stack's top
          (`pillSceneInset`): a fade above it only greyed out the row the pill
          sits under — the first meal's kcal on Today (S25 r7 TRN-13). */}
      {floating && !pillShown ? <TabBarFade color={colors.paper} /> : null}
      {/* The toast's reserved slot (S25 r7 TRN-2): in the stack, above the
          pill and the capsule, on the bar's canvas — never over content. */}
      <View style={floating ? undefined : { backgroundColor: colors.paper }} pointerEvents="box-none">
        <ToastTabSlot active={tabsFocused} />
      </View>
      {pillShown ? (
        <View style={[styles.pillSlot, floating && styles.pillSlotFloating]}>
          <ActiveWorkoutPill onResume={() => navigation.navigate('train')} />
        </View>
      ) : null}
      {/* `tablist` is what makes the four `tab` roles a group: VoiceOver says
          "tab, 1 of 4" only inside one, and TalkBack announces the bar (review #8). */}
      <View
        style={
          floating
            ? [styles.barGlass, { marginBottom: glassBarGap(insets.bottom) }]
            : [styles.bar, { paddingBottom: Math.max(insets.bottom, space.sm) }]
        }
        accessibilityRole="tablist"
      >
        {floating && GlassBackground ? (
          <GlassBackground
            style={styles.glass}
            glassEffectStyle="regular"
            colorScheme={scheme}
            isInteractive
          />
        ) : null}
        {/* The canvas-tone tint over the glass (S25 DK-1 / SHELL-8): what
            scrolls under the capsule no longer shows through it, mirrored. */}
        {floating ? <View style={styles.glassTint} pointerEvents="none" /> : null}
        {LEFT_TABS.map(tab)}
        <LogSpeedDial />
        {RIGHT_TABS.map(tab)}
      </View>
    </View>
  );
}

/**
 * Open What's New once per release, on the first Today after an update lands.
 * `shouldAutoOpenWhatsNew` holds the reasoning (and the fresh-install rule)
 * and is tested on its own; this hook reads the two flags and navigates. The
 * tour flag it reads is false until the tour has been through (or Today's
 * "How Ignia works" card dismissed — the tour no longer opens by itself,
 * S25 FR-5, `lib/tour.ts`), so a first-run user meets the tour first and the
 * next release's notes another day.
 */
function useWhatsNewOnce() {
  const { profile } = useAuth();
  const segments = useSegments();
  const router = useRouter();
  const [seen, setSeen] = useState<string | null | undefined>(undefined);
  const [tourSeen, setTourSeen] = useState<boolean | null>(null);
  const held = useTourHeld();
  const decided = useRef(false);

  useEffect(() => {
    void getWhatsNewSeen().then(setSeen, () => setSeen(null));
    void loadTourSeen().then(setTourSeen);
  }, []);

  useEffect(() => {
    if (decided.current) return;
    const verdict = shouldAutoOpenWhatsNew({
      seen,
      profileCompleted: profile?.profileCompleted === true,
      route: segments[0] === '(app)' ? (segments[1] ?? 'index') : segments[0],
      tourSeen,
      held,
    });
    if (verdict === 'none') return;
    decided.current = true;
    if (verdict === 'mark') {
      void markWhatsNewSeen();
      return;
    }
    router.push('/whats-new');
  }, [seen, tourSeen, profile?.profileCompleted, segments, router, held]);
}

export default function AppTabsLayout() {
  const t = useT();
  const { user } = useAuth();
  // Font-scale relayout (`lib/font-scale.ts`): each tab's content re-keys on
  // this, below the navigator, so the selected tab survives. Train holds off
  // while a workout runs — a remount would cancel the live rest timer.
  const relayout = useRelayoutGeneration();
  const workoutActive = useActiveWorkout().active;
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  // While a workout is open the "Workout · Resume" pill sits above the tab bar
  // on every tab but Train. Under glass it floats, so those tabs' content
  // stops at its top instead of running under it (`pillSceneInset`); the
  // padded strip is painted the canvas, not the navigator's default grey.
  const [pillBand, setPillBand] = useState<number | null>(null);
  const pillInset = workoutActive ? pillSceneInset(GLASS_TAB_BAR, pillBand, insets.bottom) : 0;
  useWhatsNewOnce();
  // Pull weight/sleep/water from Apple Health / Health Connect on app-open and
  // on foreground, throttled to one run per 15 min (no-op unless the user
  // connected Health in Settings). See `useHealthAutoImport`.
  useHealthAutoImport(user?.uid);
  // Oura imports itself on foreground too — an import you have to ask for is
  // one most people ask for once. Throttled and silent; see the hook.
  useOuraAutoImport(user?.uid);
  // Apply a downloaded OTA bundle on its own — at cold start, or on the next
  // foreground for one that arrived mid-session. Mounted here rather than in
  // UpdateBanner so it does not depend on Today being the visible tab.
  useAutoApplyOta();
  // A "Start my next workout" waiting from Siri sends the user to Train.
  useWorkoutIntentRouter();
  // "Still training?" taps, and a workout left open over 2 h, go to Train
  // (the timer's auto-stop, core `session-idle.ts`).
  useSessionIdleRouter();
  // A rest countdown left on the Lock Screen by a killed session is ended.
  useEffect(() => {
    void sweepOrphans();
  }, []);
  // Push-token registration + the silent OTA pre-download listener (#114).
  // Both are inert on today's binaries (no FCM config / push entitlement /
  // background modes) and silently no-op — see push-token.ts.
  useRegisterPushToken(user?.uid);
  useOtaPushListener();
  // One `app_open` per mount of the authed shell, which is once per cold start
  // — not per foreground. Counting foregrounds would make a user who checks
  // their rings at every red light look like ten users, and the question this
  // answers is retention: how many DAYS did someone come back on.
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current || !user?.uid) return;
    opened.current = true;
    track('app_open');
  }, [user?.uid]);
  // Restore the "workout open" dot before Train has ever mounted — quitting
  // mid-workout and reopening on Today is exactly the case the dot is for.
  // A HINT only; `useTrain` overwrites it with the truth on load, and it
  // never overwrites a live value (see the module).
  useEffect(() => {
    void hydrateActiveWorkout(user?.uid);
  }, [user?.uid]);
  // `ToastProvider` is in the root layout since S20: the native sheet route
  // sits on the root stack, above this navigator, and hosts toasts too.
  return (
    <>
    <Tabs
      // `freezeOnBlur`: a tab you have visited stays mounted, and without this
      // every tab switch re-rendered all of them, not just the one shown — and
      // Body, Train and the closed sheets they hold are not memoized. A blurred
      // tab has already closed its listeners (ADR-0016), so there is nothing
      // for it to show; its state updates apply when it is focused again.
      // Timers keep running while frozen (the rest-over buzz fires from its
      // interval, not from a render — `useRestTimer`).
      screenOptions={({ route }) => ({
        headerShown: false,
        freezeOnBlur: true,
        // Style only — no remount, so a frozen tab keeps its state and Train
        // (never inset: it shows the session, not the pill) is untouched.
        ...(pillInset > 0 && route.name !== 'train'
          ? { sceneStyle: { paddingBottom: pillInset, backgroundColor: colors.paper } }
          : {}),
      })}
      screenLayout={({ route, navigation, children }) => (
        <RelayoutBoundary
          generation={relayout}
          hold={route.name === 'train' && workoutActive}
          focused={navigation.isFocused()}
        >
          {children}
        </RelayoutBoundary>
      )}
      tabBar={(props) => <AppTabBar key={relayout} {...props} onPillBand={setPillBand} />}
    >
      <Tabs.Screen name="index" options={{ title: t('nav.today') }} />
      <Tabs.Screen name="train" options={{ title: t('nav.train') }} />
      <Tabs.Screen name="trends" options={{ title: t('nav.trends') }} />
      <Tabs.Screen name="body" options={{ title: t('nav.body') }} />
      {/* No hidden tabs. Coach, Milestones, History — and since S21-1
          Settings, Daily targets, Refine targets and Feedback — are root
          stack routes pushed over this navigator (UX_AUDIT S18-14, Today
          review P1, `lib/root-stack.ts`), so the tab bar and the raised +
          never cover them, swipe-back works, and back returns to the screen
          that opened them instead of the tab navigator's first route. */}
    </Tabs>
    {/* Branded confirm dialogs (UX_AUDIT S16-10) — one host for every
        `confirm()` call in the authed shell. */}
    <ConfirmHost />
    </>
  );
}

function createStyles({ colors }: Theme) {
  return StyleSheet.create({
    bar: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      backgroundColor: colors.paper,
      borderTopWidth: 1,
      borderTopColor: colors.line,
      paddingTop: space.sm,
      paddingHorizontal: space.sm,
    },
    floatWrap: { position: 'absolute', left: 0, right: 0, bottom: 0 },
    barGlass: {
      flexDirection: 'row',
      alignItems: 'center',
      marginHorizontal: space.lg,
      minHeight: GLASS_BAR_HEIGHT,
      borderRadius: 32,
      paddingHorizontal: space.sm,
    },
    // Behind the tabs, the capsule's own shape. Not `overflow: hidden` on the
    // bar: that would clip the raised + .
    glass: { ...StyleSheet.absoluteFill, borderRadius: 32 },
    glassTint: { ...StyleSheet.absoluteFill, borderRadius: 32, backgroundColor: withAlpha(colors.paper, GLASS_BAR_TINT_ALPHA) },
    // Clears the raised Log button, which stands ~26dp proud of the bar.
    pillSlot: { paddingBottom: PILL_TAB_CLEARANCE },
    // Under glass the content ends at the stack's top: a strip of canvas
    // keeps the last row off the pill's edge (S25 r7 TRN-13).
    pillSlotFloating: { paddingTop: space.sm },
    // `minHeight`: at accessibility sizes the labels go and the icons-only
    // cell measured 34 dp (Android QA, UX_AUDIT S22).
    tab: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 2, minHeight: TARGET },
    plainItem: { alignItems: 'center', gap: 2 },
    // The selected capsule's box is on every glass tab, so the focused one
    // does not shift its neighbours; only the fill marks it.
    glassItem: {
      alignItems: 'center',
      justifyContent: 'center',
      gap: 2,
      alignSelf: 'stretch',
      marginHorizontal: 2,
      paddingVertical: space.xs,
      borderRadius: 999,
    },
    // `tabPill` near-opaque: `ink` on it is ≥ 12:1 in both themes whatever the
    // glass shows (`theme-contrast.test.ts`). A step darker than paper in
    // light, or the capsule vanished over light content (S25 R3 SHELL-3).
    glassItemOn: { backgroundColor: withAlpha(colors.tabPill, TAB_PILL_ALPHA) },
    tabLabel: { fontSize: font.tiny, fontWeight: '600' },
    // 56×30 rather than M3's 64×32: a cell is ~71dp wide at 360dp, and the
    // pill must not touch its neighbour's. `line` is the palette's quiet fill
    // that still reads on the canvas in both themes.
    // The pill is ALWAYS painted and only its opacity changes. On Android
    // (Fabric) a background colour that changes after mount was redrawn with
    // square corners — the pill was round right after a mount, then a hard
    // rectangle after any tab switch, and a transparent base colour did not
    // help (Android emulator QA, 2026-10-06).
    indicator: { width: 56, height: 30, alignItems: 'center', justifyContent: 'center' },
    indicatorPill: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, borderRadius: 15, backgroundColor: colors.line, opacity: 0 },
    indicatorOn: { opacity: 1 },
    // Sits on the icon, not beside the label: the label is already the widest
    // thing in the cell and a dot after it reads as punctuation.
    tabDot: {
      position: 'absolute',
      top: -1,
      right: -3,
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.good,
      borderWidth: 1.5,
      borderColor: colors.paper,
    },
  });
}
