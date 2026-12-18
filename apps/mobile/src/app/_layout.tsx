// Subpath imports, not the package barrel: the barrel re-exports all seven
// weights and Metro bundles every .ttf behind them, so importing two shipped
// eight. Same trap as `@expo/vector-icons` — see the perf-budget commit.
import { Manrope_700Bold } from '@expo-google-fonts/manrope/700Bold';
import { Manrope_800ExtraBold } from '@expo-google-fonts/manrope/800ExtraBold';
import { useFonts } from '@expo-google-fonts/manrope/useFonts';
import {
  DarkTheme,
  DefaultTheme,
  Stack,
  ThemeProvider as NavigationThemeProvider,
  useNavigationContainerRef,
  useRootNavigationState,
  useRouter,
  useSegments,
} from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useStatusBarStyle } from '@/lib/status-bar';
import { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, LogBox, Platform, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '@/lib/auth';
import { useIsOffline } from '@/lib/connectivity';
import { assessRoute, shouldShowSplash } from '@/lib/onboarding-gate';
import { DETAIL_ROUTES, reconcileRootRoutes } from '@/lib/root-stack';
import { setSplashVisible } from '@/lib/splash-state';
import { RELAYOUT_HOLD_ROUTES, RelayoutBoundary, RelayoutProvider, useRelayoutGeneration } from '@/lib/font-scale';
import { BrandLoader } from '@/components/BrandLoader';
import { UpdateRequiredGate } from '@/components/UpdateRequiredScreen';
import { type I18nKey, I18nProvider, useT } from '@/i18n';
import { registerNavigationForTracing, Sentry } from '@/lib/sentry';
import { ThemeProvider, useTheme } from '@/lib/theme-context';
import { HorizontalSafeArea } from '@/lib/content-width';
import { ToastProvider } from '@/components/Toast';
import { HeaderBack, headerTitleSize, needsDrawnBack, useDetailHeaderOptions } from '@/components/DetailHeader';
import { sheetOptions } from '@/lib/sheet-options';
import { SHORTCUTS_TITLE_KEY } from '@/lib/shortcuts-title';
import { font, space } from '@/theme';

// Silence Expo Go's expo-notifications warnings: we use LOCAL notifications
// (which work in Expo Go); remote push is deferred to a dev build (ADR-0015),
// so these "not fully supported in Expo Go" notices are expected, not bugs.
LogBox.ignoreLogs([
  'expo-notifications: Android Push notifications',
  '`expo-notifications` functionality is not fully supported in Expo Go',
]);

/**
 * How long the splash stays wordless before it admits it is waiting on
 * something. Past this the user has been looking at a logo long enough to
 * wonder whether the app is dead (#83) — and the honest answer costs one line.
 */
const SPLASH_EXPLAIN_AFTER_MS = 5000;

/** Full-screen branded loading overlay while auth/profile/fonts settle, on
 *  the active theme's canvas so the handoff has no color flash. */
function Splash() {
  const { colors } = useTheme();
  const t = useT();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => {
      setSlow(true);
      if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(t('splash.stillConnecting'));
    }, SPLASH_EXPLAIN_AFTER_MS);
    return () => clearTimeout(id);
  }, [t]);
  return (
    <View style={[styles.splash, { backgroundColor: colors.paper }]}>
      <BrandLoader />
      {/* Deliberately no Retry button. The only recovery from here is a
          restart, and a restart does not help when the cause is that the
          network is not answering — so a button would promise a fix it cannot
          deliver. Saying what is happening is the part that was missing. */}
      {/* A polite live region, so a screen-reader user hears the line when
          it appears rather than only if they go looking for it. The region is
          rendered from the start (Android announces a CHANGE inside one); iOS
          has no live regions, so the line is announced there when it lands. */}
      <View accessibilityLiveRegion="polite" testID="splash-live">
        {slow ? (
          <Text style={[styles.splashNote, { color: colors.muted }]}>{t('splash.stillConnecting')}</Text>
        ) : null}
      </View>
    </View>
  );
}

/**
 * How long the gate will hold the splash waiting for a profile the server has
 * not sent, before it concludes the server is not going to send one.
 *
 * Sized against the two real numbers around it: `connectivity.ts` needs 4 s of
 * cache-only snapshots to admit it is offline, and Firestore's own backoff can
 * take longer than that to produce any snapshot at all. 8 s is comfortably past
 * both and still an order of magnitude under the 30–40 s hangs measured in #79.
 */
const GATE_MAX_WAIT_MS = 8000;

/** True once `waiting` has been continuously true for {@link GATE_MAX_WAIT_MS}. */
function useGaveUpWaiting(waiting: boolean): boolean {
  const [gaveUp, setGaveUp] = useState(false);
  // Reset DURING RENDER rather than in an effect (React's documented "adjusting
  // state when a prop changes" pattern). An effect would be a second render
  // pass, and worse, a later wait would inherit the previous one's verdict and
  // give up instantly instead of starting its own clock.
  const [wasWaiting, setWasWaiting] = useState(waiting);
  if (wasWaiting !== waiting) {
    setWasWaiting(waiting);
    setGaveUp(false);
  }
  useEffect(() => {
    if (!waiting) return;
    const t = setTimeout(() => setGaveUp(true), GATE_MAX_WAIT_MS);
    return () => clearTimeout(t);
  }, [waiting]);
  return gaveUp;
}

/**
 * The detail routes that wear the shared native header, with their titles and
 * the testID their cold-open back button carries (Maestro taps these).
 *
 * One header for every pushed screen (S21-9): Coach and Milestones drew their
 * own chevron + centred title, Connected apps had a native large title, and
 * Settings, the targets screens and Feedback were hidden tabs with a drawn
 * header. Now each is the system header — the platform's back button with its
 * swipe and long-press history, the iOS 26 glass, a centred title on iOS and a
 * leading one on Android — set ONCE here so they cannot drift apart again.
 */
const HEADER_SCREENS: { name: string; titleKey: I18nKey; backTestID: string }[] = [
  { name: 'settings', titleKey: 'nav.settings', backTestID: 'settings-back' },
  { name: 'settings-account', titleKey: 'settings.dataAccount', backTestID: 'settings-account-back' },
  { name: 'settings-advanced', titleKey: 'settings.advanced', backTestID: 'settings-advanced-back' },
  { name: 'settings-quick-add', titleKey: SHORTCUTS_TITLE_KEY, backTestID: 'settings-quick-add-back' },
  { name: 'settings-cloud-export', titleKey: 'cloudExport.title', backTestID: 'settings-cloud-export-back' },
  { name: 'daily-targets', titleKey: 'targets.title', backTestID: 'targets-back' },
  { name: 'refine-targets', titleKey: 'refine.title', backTestID: 'refine-back' },
  { name: 'feedback', titleKey: 'feedback.title', backTestID: 'feedback-back' },
  { name: 'coach', titleKey: 'coach.title', backTestID: 'coach-back' },
  { name: 'milestones', titleKey: 'milestones.title', backTestID: 'milestones-back' },
  { name: 'connected-apps', titleKey: 'connected.title', backTestID: 'connected-apps-back' },
  { name: 'medication', titleKey: 'medication.title', backTestID: 'medication-back' },
];

/**
 * The detail header's back button, where the platform's own will not do —
 * the shared `HeaderBack` (`components/DetailHeader.tsx`, S25 R2 SHELL-1).
 *
 * - **Opened cold** (`ignia://coach`, a notification) with nothing beneath it,
 *   the native header shows no back button and the screen would be a dead
 *   end: this goes to Today.
 * - **Android, always** (S25 AND-15 / AND-17): the toolbar's own button is
 *   named by the SYSTEM locale ("Navigate up" in an app set to Spanish).
 */
function RootHeaderBack({ testID, canGoBack }: { testID: string; canGoBack: boolean }) {
  const router = useRouter();
  return <HeaderBack testID={testID} onPress={() => (canGoBack ? router.back() : router.replace('/(app)'))} />;
}

/**
 * React Navigation's theme, matched to the app's (S25 DK-2). Without one the
 * native stack took the LIGHT default and pinned every header's interface
 * style to light — so in dark mode iOS 26 drew the back button's glass in its
 * light variant, a grey disc under the cream chevron (2.90:1).
 */
function useNavigationTheme() {
  const { scheme, colors } = useTheme();
  return useMemo(() => {
    const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
    return {
      ...base,
      dark: scheme === 'dark',
      colors: {
        ...base.colors,
        primary: colors.ink,
        background: colors.paper,
        card: colors.paper,
        text: colors.ink,
        border: colors.line,
        notification: colors.accent,
      },
    };
  }, [scheme, colors]);
}

/** Redirects between the authed tab group and the sign-in screen as auth
 *  state settles. The `(app)` group holds every signed-in surface. */
function AuthGate({ fontsReady }: { fontsReady: boolean }) {
  const {
    sessionUid,
    initializing,
    profile,
    profileLoading,
    profileConfirmed,
    accountDeleting,
  } = useAuth();
  const t = useT();
  // The shared native header (S21-9) — one definition for every pushed
  // screen, nested stacks included (`components/DetailHeader.tsx`).
  const detailHeader = useDetailHeaderOptions();
  const offline = useIsOffline();
  const segments = useSegments();
  const router = useRouter();
  // Bumped when the OS font scale changes under a running app; each root
  // route's content re-keys on it (`lib/font-scale.ts` has the Fabric reason).
  const relayout = useRelayoutGeneration();

  // One `assessRoute` call feeding both the navigation and the splash — they
  // are the same question and used to be asked twice, which is how they drifted
  // apart in the first place.
  const serverGaveUp = useGaveUpWaiting(!!sessionUid && (profileLoading || !profileConfirmed));
  // `'app'` when there is nobody to route: signed out there is no profile to
  // wait for, and letting `assessRoute` answer `'wait'` off a null profile
  // would pin the splash over the sign-in screen. Verified or not makes no
  // difference here since 2026-11-19 (see the effect below).
  const decision = sessionUid
    ? // `accountDeleting`: the server erases the profile before sign-out
      // lands, and that window must not read as "never onboarded".
      assessRoute({ profile, profileConfirmed, offline, serverGaveUp, accountDeleting })
    : 'app';

  useEffect(() => {
    if (initializing) return;
    const route = segments[0];
    // Coach, Milestones, History, Settings and the screens Settings opens are
    // root routes pushed over the tabs (UX_AUDIT S18-14, Today review P1,
    // S21-1) — signed-in surfaces, so they count as "in the app" here.
    // The native sheet route (UX_AUDIT S20) is presented over the tabs too —
    // missing from this list, it was "not in the app" and replaced away the
    // moment it opened.
    // `oura` is `oura/callback`, the deep link the Oura connect flow returns
    // through (2026-10-15) — signed-in, and it must not be replaced away
    // before it has redeemed the code.
    const inApp = route === '(app)' || DETAIL_ROUTES.has(route) || route === 'sheet' || (route as string) === 'oura';
    const onOnboarding = route === 'onboarding';
    const onVerify = route === 'verify-email';
    // The guided tour is a root route so it can take the whole screen — inside
    // the tab layout the bar and the raised + button overlapped its footer and
    // clipped its last row.
    const onTour = route === 'tour';
    // What's New is a root route for the same reason.
    const onWhatsNew = route === 'whats-new';

    // `sessionUid`, not `user`: before Firebase answers this may be the session
    // read off disk (#83). Redirecting to /sign-in on a slow network would tell
    // a signed-in user they had been logged out, which is the one outcome worse
    // than waiting. When the real event lands it wins — including when it says
    // signed out, which lands here and redirects properly.
    if (!sessionUid) {
      if (inApp || onOnboarding || onVerify || onTour || onWhatsNew) router.replace('/sign-in');
      return;
    }
    // No verification wall (owner's call, 2026-11-19). Until then an
    // email/password signup was replaced onto /verify-email here and could do
    // nothing until they left the app, found the mail and came back — 33% of
    // signups ever logged, median 34 min to the first log. An unverified
    // account now routes exactly like a verified one; only the AI features
    // that cost money (photo scan, the coach) wait for a confirmed email, and
    // the server enforces that. /verify-email is a screen the user OPENS (the
    // Today banner, a locked AI screen), so it counts as "in the app" below
    // and is never replaced away.
    //
    // Signed in. Where to go is decided by `assessRoute`, which
    // carries the reasoning and is tested on its own — this effect only
    // performs the navigation.
    //
    // There used to be a `if (profileLoading) return;` above this line. It was
    // redundant *and* harmful: `profileLoading` is true exactly when
    // `matchedProfile` is null, which is exactly when `profile` is null and
    // `profileConfirmed` is false — the state `assessRoute`'s first branch
    // already handles. All the short-circuit did was reach that state's verdict
    // *without* the offline/timeout escape, so an unanswered profile pinned the
    // gate open forever (#79).
    if (decision === 'wait') return;
    if (decision === 'onboarding') {
      if (!onOnboarding) router.replace('/onboarding');
      return;
    }
    // Completed users live in (app); leave them on /onboarding when they open
    // it deliberately (Settings → Edit goals / redo), and on /verify-email
    // when they open it.
    if (!inApp && !onOnboarding && !onTour && !onWhatsNew && !onVerify) router.replace('/(app)');
  }, [sessionUid, initializing, decision, segments, router]);

  // The root is a native stack so Coach and Milestones can push over the tabs
  // with swipe-back (S18-14), but every other root navigation in this app was
  // written for `<Slot>`, whose `replace()` calls leave stale entries a stack
  // would mount. `lib/root-stack.ts` states the rule; this applies it,
  // handing back the same route objects so the survivors stay mounted.
  const rootState = useRootNavigationState();
  const navRef = useNavigationContainerRef();
  useEffect(() => {
    if (!rootState?.routes || rootState.stale) return;
    const keep = reconcileRootRoutes(rootState.routes, rootState.index);
    if (!keep || !navRef.isReady()) return;
    navRef.resetRoot({ ...rootState, routes: keep, index: keep.length - 1 });
  }, [rootState, navRef]);

  // Screen-level performance spans (`lib/sentry.ts`). Once: the container ref
  // is stable for the app's lifetime.
  useEffect(() => {
    registerNavigationForTracing(navRef);
  }, [navRef]);

  const { width: windowWidth, fontScale } = useWindowDimensions();

  /** Header options for one detail route: the shared header, its title, and
   *  a back button of our own only when the stack has nothing beneath it. */
  function headerOptions(name: string) {
    const screen = HEADER_SCREENS.find((s) => s.name === name)!;
    // Android, large text: the whole title on the toolbar's one line.
    const fontSize = headerTitleSize(t(screen.titleKey), windowWidth, fontScale);
    return ({ navigation }: { navigation: { canGoBack: () => boolean } }) => {
      const canGoBack = navigation.canGoBack();
      return {
        ...detailHeader,
        title: t(screen.titleKey),
        ...(fontSize != null ? { headerTitleStyle: { ...detailHeader.headerTitleStyle, fontSize } } : {}),
        headerLeft: needsDrawnBack(canGoBack)
          ? () => <RootHeaderBack testID={screen.backTestID} canGoBack={canGoBack} />
          : undefined,
      };
    };
  }
  const navTheme = useNavigationTheme();

  // Always mount the stack so the navigator exists when the redirect effect
  // fires; cover it with the splash while auth/profile/fonts settle. (Its
  // routes' content waits for the fonts: `screenLayout` below.)
  const gateSettled = !initializing && fontsReady && decision !== 'wait';

  // The latch, and the reasoning behind it, live in `onboarding-gate.ts` so the
  // decision can be tested without a router, a navigator or a Firebase session
  // — same split as `assessRoute`.
  const uid = sessionUid;
  const [settledUid, setSettledUid] = useState<string | null>(null);
  // Latched during render, not in an effect: an effect runs a frame later, and
  // that frame is exactly when a flap would slip a full-screen overlay in. The
  // assignment is idempotent for a given (uid, gateSettled), so a double render
  // computes the same thing.
  const nextSettledUid = !uid ? null : gateSettled ? uid : settledUid;
  if (nextSettledUid !== settledUid) setSettledUid(nextSettledUid);
  const showSplash = shouldShowSplash({ gateSettled, uid, settledUid: nextSettledUid });
  // Tell the welcome intro when the overlay lifts, so its choreography starts
  // in front of the user rather than under the loader (`lib/splash-state.ts`).
  useEffect(() => {
    setSplashVisible(showSplash);
  }, [showSplash]);
  return (
    <>
      {/* `animation: 'none'` + no gesture is the `<Slot>` behaviour every root
          route had until 2026-09-28 (sign-in ⇄ app ⇄ onboarding are `replace`
          swaps, and the tour/what's-new leave with one too). Only the detail
          routes get the native push, the swipe-back and the hardware back —
          that is the whole point of the stack (UX_AUDIT S18-14, S21-1). */}
      <NavigationThemeProvider value={navTheme}>
      <ToastProvider>
      {/* `screenLayout` remounts each route's CONTENT when the font scale
          changes — below the navigator, so the stack and its params survive
          (`lib/font-scale.ts`: a Fabric text-layout staleness that otherwise
          lasts until a cold start). Held routes keep their unsaved input. */}
      <Stack
        screenOptions={{ headerShown: false, animation: 'none', gestureEnabled: false }}
        screenLayout={({ route, navigation, children }) => (
          <RelayoutBoundary
            generation={relayout}
            hold={RELAYOUT_HOLD_ROUTES.has(route.name)}
            focused={navigation.isFocused()}
          >
            {/* No route CONTENT before the display fonts (S25 r7 SHELL-5). The
                navigator itself is mounted (the redirect effect needs it), but
                a screen laid out before Manrope registers keeps the system
                face: Fabric reuses an unchanged text node's measured layout,
                so loading the font later never redraws it — on a cold start
                Today, the one screen mounted that early, drew "Today" and
                "Meals" in the fallback while every lazily mounted tab had
                Manrope. Nothing is lost: the splash covers every frame until
                `fontsReady` (`gateSettled` requires it), and the fonts only
                ever go from not-ready to ready. */}
            {!fontsReady ? null : route.name === 'sheet' ? (
              children
            ) : (
              <HorizontalSafeArea covered={Platform.OS === 'android' && !navigation.isFocused()}>{children}</HorizontalSafeArea>
            )}
          </RelayoutBoundary>
        )}
      >
        {/* Written out one per line rather than mapped: `root-stack.test.ts`
            reads this file for a `<Stack.Screen name="…"` per detail route. */}
        <Stack.Screen name="settings" options={headerOptions('settings')} />
        <Stack.Screen name="settings-account" options={headerOptions('settings-account')} />
        <Stack.Screen name="settings-advanced" options={headerOptions('settings-advanced')} />
        <Stack.Screen name="settings-quick-add" options={headerOptions('settings-quick-add')} />
        <Stack.Screen name="settings-cloud-export" options={headerOptions('settings-cloud-export')} />
        <Stack.Screen name="daily-targets" options={headerOptions('daily-targets')} />
        <Stack.Screen name="refine-targets" options={headerOptions('refine-targets')} />
        <Stack.Screen name="feedback" options={headerOptions('feedback')} />
        <Stack.Screen name="coach" options={headerOptions('coach')} />
        <Stack.Screen name="milestones" options={headerOptions('milestones')} />
        <Stack.Screen name="connected-apps" options={headerOptions('connected-apps')} />
        <Stack.Screen name="medication" options={headerOptions('medication')} />
        <Stack.Screen name="history" options={{ animation: 'default', gestureEnabled: true }} />
        {/* Meal-photo scan: a camera takes the whole screen, so it is presented
            as one — no tab bar, no raised + over the viewfinder, a modal's
            slide-up and Android back to leave. */}
        <Stack.Screen name="scan" options={{ presentation: 'fullScreenModal', animation: 'default', gestureEnabled: false }} />
        {/* `BottomSheet native` (UX_AUDIT S20, `lib/sheet-portal.ts`): the
            system sheet — detents, grabber, swipe-down, Liquid Glass on iOS 26. */}
        <Stack.Screen name="sheet" options={sheetOptions} />
        {/* Opened on purpose since 2026-11-19 (it was the forced wall before),
            so it arrives with a push and leaves with a swipe or its Close. */}
        <Stack.Screen name="verify-email" options={{ animation: 'default', gestureEnabled: true }} />
      </Stack>
      </ToastProvider>
      </NavigationThemeProvider>
      {showSplash ? <Splash /> : null}
    </>
  );
}

function ThemedStatusBar() {
  const { scheme, preference } = useTheme();
  const style = scheme === 'dark' ? 'light' : 'dark';
  useStatusBarStyle(style, preference);
  return <StatusBar style={style} />;
}

const styles = StyleSheet.create({
  splash: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    // Sit above the tab bar's raised Log FAB (zIndex 30 / elevation) so the
    // branded loader fully covers it instead of the "+" peeking through.
    zIndex: 100,
    elevation: 100,
  },
  // Sits under the loader rather than replacing it: the brand mark is what
  // says "this is still Ignia", the line is what says "and it is still trying".
  splashNote: {
    marginTop: space.lg,
    fontSize: font.small,
  },
});

function RootLayout() {
  // Display faces only (ADR-0014); body text stays system. If loading ever
  // errors (bad asset on an OTA update), ship system fonts over a blank app.
  const [fontsLoaded, fontsError] = useFonts({ Manrope_700Bold, Manrope_800ExtraBold });
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      {/* `preload={false}`: the default makes a hidden UITextField take first
          responder at launch to warm the keyboard, and that remote-keyboard
          XPC handshake ran on the main thread — IGNIA-MOBILE-J, a 2 s+ App
          Hang at startup on an iPhone SE (2nd gen), iOS 18, build 64, inside
          `UIResponder.preloadKeyboardIfNeeded`. The warm-up now happens on
          the first real focus, where the user is already waiting for a
          keyboard, instead of blocking a launch they did not ask to type in. */}
      <KeyboardProvider preload={false}>
        <SafeAreaProvider>
          <ThemeProvider>
          <ThemedStatusBar />
          <AuthProvider>
            <I18nProvider>
              <RelayoutProvider>
                {/* "Update required" covers EVERYTHING, sign-in included: a
                    binary below the server's minimum is retired, whoever is
                    or is not signed in (`lib/update-required.ts`). Inside
                    I18n/Theme because the screen reads both; around AuthGate
                    so the navigator stays mounted underneath it. */}
                <UpdateRequiredGate>
                  <AuthGate fontsReady={fontsLoaded || !!fontsError} />
                </UpdateRequiredGate>
              </RelayoutProvider>
            </I18nProvider>
          </AuthProvider>
          </ThemeProvider>
        </SafeAreaProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}

// `Sentry.wrap` installs the error boundary and touch/navigation breadcrumbs
// around the whole tree. It is a no-op when Sentry.init() never ran (no DSN).
export default Sentry.wrap(RootLayout);
