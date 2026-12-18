import Ionicons from '@/components/Icon';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { ALL_ORIENTATIONS } from '@/lib/content-width';
import { useStacked } from '@/lib/font-scale';
import { OffLookupError, type FoodSource } from '@macrolog/core';
import { lookupProduct } from '@/lib/barcode';
import { useT, type I18nKey } from '@/i18n';
import * as haptics from '@/lib/haptics';
import { track } from '@/lib/analytics';
import { announce } from '@/lib/a11y';
import { isOffline } from '@/lib/connectivity';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { font, radius, space, TARGET } from '@/theme';

export interface BarcodeEstimate {
  calories: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  mealLabel: string;
  /** Grams-first save context (ADR-0013): lets "Save to My Foods" store a
   *  gram-weighted, barcode-deduped CustomFood instead of `serving:1`. */
  serving?: {
    grams?: number;
    source: FoodSource;
    barcode?: string;
    brand?: string;
    name?: string;
  };
}

/** Mobile has no `tError` — `t` takes a typed I18nKey, not a runtime code — so
 *  the two codes the resolver can raise map to keys here. Kept local on
 *  purpose: a general helper would have exactly one caller today (the coach
 *  path at lib/coach.ts already has its own working handling). */
const ERROR_KEYS: Record<string, I18nKey> = {
  FOOD_NOT_FOUND: 'errors.foodNotFound',
  FOOD_NO_NUTRITION: 'errors.foodNoNutrition',
};

/**
 * A lookup that failed in transit is not a product the database lacks (U8).
 * `fetch` rejects with a TypeError when there is no network at all; the
 * app-wide verdict (`connectivity.ts`) covers the slow-to-fail cases. Either
 * way the copy says "you're offline" — "not found" sent people to type in a
 * product that would have resolved one bar of signal later.
 */
function errorKeyFor(e: unknown): I18nKey {
  if (e instanceof OffLookupError) return ERROR_KEYS[e.code] ?? 'barcode.failed';
  if (e instanceof TypeError || isOffline()) return 'barcode.offline';
  // Out of time on a weak connection (audit #6) — a network miss, retried
  // after the rest, never "not in the database".
  if ((e as { name?: unknown } | null)?.name === 'TimeoutError') return 'barcode.timeout';
  return 'barcode.failed';
}

/** The modal's root: padded by hand on iOS, measured natively on Android. */
const Screen = Platform.OS === 'ios' ? View : SafeAreaView;

/** How long a code that missed for a transient reason (offline, a server
 *  error) rests before the camera may look it up again. */
const MISS_RETRY_MS = 3000;

/** The glass behind overlay text: white on it is ≥ 7:1 whatever the feed shows. */
const SCRIM = 'rgba(0,0,0,0.62)';

interface Props {
  visible: boolean;
  onClose: () => void;
  onPick: (estimate: BarcodeEstimate) => void;
  /** Camera access is permanently denied — there is no OS prompt left to show,
   *  so the scanner bows out and the caller explains it inline instead. */
  onDenied: () => void;
  /**
   * Optional next step after a miss: "Enter it from the label". Receives the
   * barcode that was not found, so the caller can open its manual form and
   * remember the code for the food it saves. The button renders only when this
   * is passed — a scanner without it still says what to do (cancel and type),
   * it just cannot do it for the user.
   */
  onEnterFromLabel?: (barcode: string) => void;
  /** Optional third way out of a miss: photograph the nutrition label and
   *  have it read (`lib/labelScan.ts`). Receives the barcode, so the food
   *  saved from the read is found by the next scan of it. Not offered for
   *  an offline miss: the read needs the network too. */
  onScanLabel?: (barcode: string) => void;
  /** Optional other next step after a miss: back to the name search (U8). A
   *  product the barcode database lacks is often in the food index by name. */
  onSearchByName?: () => void;
}

/** Full-screen barcode scanner (native only — expo-camera). Scans an EAN/UPC,
 *  looks it up on OpenFoodFacts, and emits a BarcodeEstimate that prefills
 *  the entry form. A `handled` latch makes the first scan win so the lookup
 *  fires once. */
export function BarcodeScanner({ visible, onClose, onPick, onDenied, onEnterFromLabel, onSearchByName, onScanLabel }: Props) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const edgePadding = { paddingTop: insets.top, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right };
  const stacked = useStacked();
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  /** The code behind the current miss — what "Enter it from the label" hands on. */
  const [missed, setMissed] = useState('');
  /** The torch (U8): a barcode under a restaurant table or in a dim pantry
   *  does not scan, and the phone's own flashlight is two swipes away. */
  const [torch, setTorch] = useState(false);
  // The typed fallback (S25 r2 BAR-1): a crumpled, curved or glare-washed
  // label the camera will not read still has its digits printed under it.
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState('');
  const typedCode = typed.replace(/\D/g, '');
  const typedOk = typedCode.length >= 8 && typedCode.length <= 14;
  /** Whether the current miss is the network's, not the database's — the
   *  label and name-search ways out are for a product that is not there. */
  const [offlineMiss, setOfflineMiss] = useState(false);
  const handled = useRef(false);
  const lastMiss = useRef('');
  /** Whether the last miss can never resolve this session (the database lacks
   *  the product), and until when a transient one (offline, a 5xx) rests. */
  const missFinal = useRef(false);
  const missUntil = useRef(0);
  /** The OS prompt was put up during this open — so a "denied" that comes
   *  back is the user's answer to it, not a reason to ask again. */
  const askedThisOpen = useRef(false);
  /** The same, for rendering: the retry panel answers a prompt, so it waits
   *  for one instead of flashing up before the OS dialog does. */
  const [asked, setAsked] = useState(false);
  /**
   * The lookup in flight and the open it belongs to (audit #6). Closing the
   * scanner aborts the fetch and bumps the session, so an answer — or an
   * error — that arrives after the close is dropped instead of prefilling
   * (or haunting) whatever the user moved on to.
   */
  const session = useRef(0);
  const inFlight = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!visible) {
      session.current++;
      inFlight.current?.abort();
      inFlight.current = null;
    }
  }, [visible]);
  useEffect(
    () => () => {
      session.current++;
      inFlight.current?.abort();
    },
    [],
  );

  useEffect(() => {
    if (visible) {
      askedThisOpen.current = false;
      setAsked(false);
      handled.current = false;
      setBusy(false);
      setError('');
      setMissed('');
      setOfflineMiss(false);
      setTorch(false);
      lastMiss.current = '';
      missFinal.current = false;
      missUntil.current = 0;
    }
  }, [visible]);

  // Auto-request on open — no custom pre-prompt before the OS dialog, per App
  // Review 5.1.1(iv). The scanner modal only opens after the user taps "Scan",
  // so intent is already established; fire the system prompt straight away.
  // Android after one "Deny" still can ask (`denied` + `canAskAgain`): that
  // open asks again too, once — the scanner used to wait on 'undetermined'
  // alone and sat on a spinner with no way out but hardware back (re-score
  // bug 1). iOS never reaches it: its first "Don't Allow" is final.
  useEffect(() => {
    if (!visible || !permission || askedThisOpen.current) return;
    if (permission.status === 'undetermined' || (permission.status === 'denied' && permission.canAskAgain)) {
      askedThisOpen.current = true;
      setAsked(true);
      requestPermission();
    }
  }, [visible, permission, requestPermission]);

  // Permanently denied: hand back to the caller rather than rendering our own
  // message screen here. App Review 5.1.1(iv) (submission 5ba1c7f5) read the
  // old in-modal "Open Settings / Cancel" screen as a pre-prompt with an exit
  // button, so this surface now only ever shows a spinner or the live camera.
  useEffect(() => {
    if (visible && permission && !permission.granted && !permission.canAskAgain) {
      onDenied();
    }
  }, [visible, permission, onDenied]);

  async function onScanned(barcode: string) {
    if (handled.current) return;
    // The label that just missed is usually still in frame, and the camera
    // reports it on every frame. Without this each report was a fresh lookup —
    // a haptic tap, a `barcode_scan` event and a flicker of the miss panel,
    // several times a second. A product the database lacks is not re-asked at
    // all until a different code is read; a miss the network caused rests for
    // MISS_RETRY_MS, since one bar of signal later it may resolve.
    if (barcode === lastMiss.current && (missFinal.current || Date.now() < missUntil.current)) return;
    const retry = barcode === lastMiss.current;
    handled.current = true;
    setBusy(true);
    // A retry of the same code keeps its miss on screen until it has an
    // answer — clearing it blinked the panel and its buttons away under a thumb.
    if (!retry) setError('');
    haptics.tap();
    const mine = session.current;
    const controller = new AbortController();
    inFlight.current = controller;
    // An async body with `.catch` chained on, not a try statement: the React
    // Compiler skips a component holding a conditional inside `try/catch`.
    await (async () => {
      track('barcode_scan');
      const { calories, protein, carbs, fat, productName, serving } = await lookupProduct(barcode, {
        signal: controller.signal,
      });
      // Closed while it looked: the answer belongs to an open that is over.
      if (mine !== session.current) return;
      inFlight.current = null;
      haptics.success();
      onPick({
        calories,
        protein,
        carbs: carbs ?? undefined,
        fat: fat ?? undefined,
        mealLabel: productName,
        // Assembled by the resolver so both frontends emit the same shape.
        serving,
      });
    })()
      .catch((e: unknown) => {
        // A stale lookup's error (including the abort the close itself
        // caused) says nothing about the scanner on screen now.
        if (mine !== session.current) return;
        inFlight.current = null;
        const key = errorKeyFor(e);
        const offline = key === 'barcode.offline' || key === 'barcode.timeout';
        const msg = t(key);
        const next = t(offline ? 'barcode.offlineNext' : onEnterFromLabel ? 'barcode.missRetry' : 'barcode.missNext');
        setError(msg);
        setMissed(barcode);
        setOfflineMiss(offline);
        // Spoken, not just drawn: the camera view gives VoiceOver nothing to land
        // on, so a miss was silence followed by more silence. The next step rides
        // along so the announcement is something to act on, not only a verdict.
        // The text below is an Android live region, hence the flag.
        // Once per code: the camera keeps reading after a miss, so the same
        // label in frame would otherwise repeat the whole sentence every lookup.
        if (barcode !== lastMiss.current) announce(`${msg} ${next}`, { androidHasLiveRegion: true });
        lastMiss.current = barcode;
        missFinal.current = e instanceof OffLookupError;
        missUntil.current = Date.now() + MISS_RETRY_MS;
        setBusy(false);
        // Allow another scan after a miss.
        handled.current = false;
      });
  }

  // After `onScanned`: the compiler skips a closure naming a binding declared
  // further down.
  function submitTyped() {
    if (!typedOk) return;
    haptics.tap();
    setTyping(false);
    void onScanned(typedCode);
  }

  // Large text: the ways out stay on screen, under the scrolling instruction
  // (UX r7 s-barcode-P-IOS-01-1: Cancel and "Type the number" were below the
  // fold). Not while typing, where the keyboard owns the bottom of the screen.
  const pinned = stacked && !typing;
  const controls = (
    <View style={[styles.bottomRow, pinned && styles.bottomPinned]} testID="barcode-controls">
      {/* Named on screen, not only to a reader (S25 r2 BAR-1): a bare
          flashlight glyph beside Cancel read as decoration. */}
      <TouchableOpacity
        style={[styles.torch, torch && styles.torchOn]}
        onPress={() => {
          haptics.tap();
          setTorch((v) => !v);
        }}
        accessibilityRole="switch"
        accessibilityLabel={t('barcode.torch')}
        accessibilityState={{ checked: torch }}
        testID="barcode-torch"
      >
        <Ionicons name={torch ? 'flashlight' : 'flashlight-outline'} size={20} color={torch ? '#000' : colors.white} />
        <Text style={[styles.torchText, torch && styles.torchTextOn]} maxFontSizeMultiplier={2}>{t('barcode.torch')}</Text>
      </TouchableOpacity>
      {!typing ? (
        <TouchableOpacity
          style={[styles.cancel, styles.glass]}
          onPress={() => {
            haptics.tap();
            setTyping(true);
          }}
          accessibilityRole="button"
          testID="barcode-type"
        >
          <Text style={styles.cancelText} maxFontSizeMultiplier={2}>{t('barcode.typeNumber')}</Text>
        </TouchableOpacity>
      ) : null}
      <TouchableOpacity
        style={[styles.cancel, styles.glass]}
        onPress={onClose}
        accessibilityRole="button"
        testID="barcode-cancel"
      >
        <Text style={styles.cancelText} maxFontSizeMultiplier={2}>{t('common.cancel')}</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <Modal visible={visible} animationType="slide" supportedOrientations={ALL_ORIENTATIONS} onRequestClose={onClose}>
      {/* All four edges: a `<Modal>` is its own window, outside the root's
          left/right padding (`HorizontalSafeArea`), so the side an iPhone
          Duo's camera sits on is this view's to clear. */}
      {/* iOS: the window's insets as padding. SafeAreaView measured none inside
          this modal, so at large text the title began under the clock. Android
          keeps it: its modal is laid out between the bars or under them by OS
          version, which only the native view knows. */}
      <Screen style={[styles.screen, Platform.OS === 'ios' && edgePadding]} testID="barcode-screen">
        {asked && !permission?.granted && permission?.status === 'denied' && permission.canAskAgain ? (
          // Android, denied once and asked again this open, still denied — the
          // OS will show its prompt again, but only when asked. Said plainly,
          // with the ask and the way out. Never shown BEFORE an OS prompt (App
          // Review 5.1.1(iv)): it only answers a "Deny" the user already gave.
          <View style={styles.center} testID="barcode-perm-retry">
            <Ionicons name="camera-outline" size={40} color={colors.white} />
            <Text style={styles.permText} accessibilityRole="alert" maxFontSizeMultiplier={2}>
              {t('barcode.permAsk')}
            </Text>
            <TouchableOpacity
              style={styles.label}
              onPress={() => {
                haptics.tap();
                requestPermission();
              }}
              accessibilityRole="button"
              testID="barcode-perm-allow"
            >
              <Text style={styles.labelText} maxFontSizeMultiplier={2}>{t('barcode.permAllow')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.cancel, styles.glass]}
              onPress={onClose}
              accessibilityRole="button"
              testID="barcode-cancel"
            >
              <Text style={styles.cancelText} maxFontSizeMultiplier={2}>{t('common.cancel')}</Text>
            </TouchableOpacity>
          </View>
        ) : !permission?.granted ? (
          // Loading, the OS prompt is being presented (auto-requested above), or
          // denied for good — in which case onDenied() is already closing this
          // modal. On the black camera surface in both themes (see `screen`),
          // so white, like the overlay below. Android keeps a Cancel under the
          // spinner: its permission dialog can be swiped away without an
          // answer, and the screen behind it must not be a dead end. iOS shows
          // the spinner only under its own prompt, and a button there is what
          // App Review read as a pre-prompt.
          <View style={styles.center}>
            <ActivityIndicator color={colors.white} />
            {Platform.OS === 'android' ? (
              <TouchableOpacity
                style={[styles.cancel, styles.glass]}
                onPress={onClose}
                accessibilityRole="button"
                testID="barcode-cancel"
              >
                <Text style={styles.cancelText} maxFontSizeMultiplier={2}>{t('common.cancel')}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : (
          <View style={styles.fill}>
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              enableTorch={torch}
              barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'] }}
              onBarcodeScanned={busy ? undefined : (r) => onScanned(r.data)}
            />
            {/* Everything over the feed sits on a dark glass panel (A8): white
                text straight on a camera image measured 1.3–1.5:1 over a
                bright label, which is what a barcode usually is. */}
            {/* Scrolls when it does not fit (UX r6 s-barcode-P-IOS-01-1): at
                the largest text size the centred panel ran past both ends,
                the title under the clock, "Type the number" and Cancel off
                the bottom. Centred as before whenever it fits. */}
            <ScrollView
              style={styles.fill}
              contentContainerStyle={styles.overlay}
              keyboardShouldPersistTaps="handled"
              testID="barcode-overlay"
            >
              {/* What happens after the scan, under the instruction (S25 r19
                  BAR-1): nothing said the food is shown to check first. */}
              <View style={[styles.glass, { alignItems: 'center', maxWidth: 340 }]} testID="barcode-hint">
                <Text style={styles.hint} maxFontSizeMultiplier={2}>{t('barcode.point')}</Text>
                <Text style={styles.hintNext} maxFontSizeMultiplier={2}>{t('barcode.pointNext')}</Text>
              </View>
              <View style={styles.reticle} />
              {busy ? (
                <View style={styles.glassRound}>
                  <ActivityIndicator color={colors.white} />
                </View>
              ) : null}
              {error ? (
                // A miss used to end at "isn't in the Open Food Facts database
                // yet" — a verdict with no way forward. The second line is the
                // way forward; the buttons, when the caller wires them, take it.
                <View
                  style={[styles.miss, styles.glass]}
                  accessibilityRole="alert"
                  accessibilityLiveRegion="polite"
                  testID="barcode-miss"
                >
                  <Text style={styles.err}>{error}</Text>
                  <Text style={styles.errNext}>
                    {t(offlineMiss ? 'barcode.offlineNext' : onEnterFromLabel ? 'barcode.missRetry' : 'barcode.missNext')}
                  </Text>
                </View>
              ) : null}
              {error && (onEnterFromLabel || onSearchByName) ? (
                <View style={styles.missActions}>
                  {onSearchByName ? (
                    <TouchableOpacity
                      style={styles.label}
                      onPress={onSearchByName}
                      accessibilityRole="button"
                      testID="barcode-search-name"
                    >
                      <Text style={styles.labelText}>{t('barcode.searchByName')}</Text>
                    </TouchableOpacity>
                  ) : null}
                  {onEnterFromLabel ? (
                    <TouchableOpacity
                      style={styles.label}
                      onPress={() => onEnterFromLabel(missed)}
                      accessibilityRole="button"
                      testID="barcode-enter-label"
                    >
                      <Text style={styles.labelText}>{t('barcode.enterFromLabel')}</Text>
                    </TouchableOpacity>
                  ) : null}
                  {onScanLabel && !offlineMiss ? (
                    <TouchableOpacity
                      style={styles.label}
                      onPress={() => onScanLabel(missed)}
                      accessibilityRole="button"
                      testID="barcode-scan-label"
                    >
                      <Text style={styles.labelText}>{t('barcode.scanLabel')}</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              ) : null}
              {typing ? (
                <View style={[styles.typeRow, styles.glass]}>
                  <TextInput
                    style={styles.typeInput}
                    value={typed}
                    onChangeText={setTyped}
                    keyboardType="number-pad"
                    autoFocus
                    maxLength={18}
                    placeholder="0 12345 67890 5"
                    placeholderTextColor="rgba(255,255,255,0.6)"
                    returnKeyType="search"
                    onSubmitEditing={() => typedOk && submitTyped()}
                    accessibilityLabel={t('barcode.numberLabel')}
                    testID="barcode-number"
                  />
                  <TouchableOpacity
                    style={[styles.label, !typedOk && styles.labelOff]}
                    onPress={submitTyped}
                    disabled={!typedOk}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: !typedOk }}
                    testID="barcode-number-go"
                  >
                    <Text style={styles.labelText}>{t('barcode.lookUp')}</Text>
                  </TouchableOpacity>
                </View>
              ) : null}
              {pinned ? null : controls}
            </ScrollView>
            {pinned ? controls : null}
          </View>
        )}
      </Screen>
    </Modal>
  );
}

const createStyles = ({ colors }: Theme) => StyleSheet.create({
  // Black in both themes: this is a camera surface, and `ink` is off-white in
  // dark mode — the screen flashed white before the feed arrived.
  screen: { flex: 1, backgroundColor: '#000' },
  fill: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl, gap: space.md },
  overlay: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg, paddingHorizontal: space.lg, paddingVertical: space.lg },
  // The dark glass behind anything drawn on the feed (A8). Fixed, not themed:
  // the surface underneath is a camera image in both themes.
  glass: {
    backgroundColor: SCRIM,
    borderRadius: radius.md,
    overflow: 'hidden',
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  glassRound: { backgroundColor: SCRIM, borderRadius: 24, padding: space.sm },
  hint: { color: colors.white, fontSize: font.h3, fontWeight: '700', textAlign: 'center' },
  hintNext: { color: colors.white, fontSize: font.small, textAlign: 'center', marginTop: 2 },
  permText: { color: colors.white, fontSize: font.body, textAlign: 'center', maxWidth: 320 },
  reticle: {
    width: 240,
    height: 150,
    borderWidth: 2,
    borderColor: colors.white,
    borderRadius: radius.md,
    backgroundColor: 'transparent',
  },
  miss: { alignItems: 'center', gap: space.xs, maxWidth: '100%' },
  err: { color: '#ffb4a8', fontSize: font.small, textAlign: 'center' },
  errNext: { color: colors.white, fontSize: font.small, textAlign: 'center' },
  missActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.sm },
  // Outlined in white on the glass: it sits on the camera feed, not a themed
  // surface, and the border is what sets it apart from Cancel below.
  label: {
    minHeight: TARGET,
    justifyContent: 'center',
    paddingHorizontal: space.lg,
    borderRadius: radius.md,
    borderWidth: 2,
    borderColor: colors.white,
    backgroundColor: SCRIM,
  },
  labelText: { color: colors.white, fontWeight: '700', fontSize: font.body },
  bottomPinned: { marginTop: 0, gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.md },
  bottomRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: space.md, marginTop: space.lg },
  torch: {
    minHeight: TARGET + 4,
    borderRadius: (TARGET + 4) / 2,
    backgroundColor: SCRIM,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    paddingHorizontal: space.lg,
  },
  torchOn: { backgroundColor: colors.white },
  torchText: { color: colors.white, fontWeight: '700', fontSize: font.body },
  torchTextOn: { color: '#000' },
  typeRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, alignSelf: 'stretch' },
  typeInput: { flex: 1, minHeight: TARGET, color: colors.white, fontSize: font.body, fontVariant: ['tabular-nums'] },
  labelOff: { opacity: 0.5 },
  // `minHeight` states the floor instead of leaving it to padding + line
  // height, which is how this, the only way out of the modal, ended up under it.
  cancel: { minHeight: TARGET, justifyContent: 'center', paddingHorizontal: space.xl, paddingVertical: space.md },
  cancelText: { color: colors.white, fontWeight: '700', fontSize: font.body },
});
