import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Keyboard, Platform, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  FadeInDown,
  FadeOutDown,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useT } from '@/i18n';
import { announce, primeScreenReaderState, recommendedTimeoutMs } from '@/lib/a11y';
import * as haptics from '@/lib/haptics';
import { PressScale } from '@/lib/motion';
import { isClosing } from '@/lib/sheet-portal';
import { useThemedStyles, type Theme } from '@/lib/theme-context';
import { FAB_BAND, font, motion, radius, space, TARGET } from '@/theme';

/**
 * A bottom toast with one optional action (UX_AUDIT S18-6 / S18-12).
 *
 * Two jobs, one surface: a **receipt** ("Saved offline — syncs when you
 * reconnect", `offline.queued`) and an **undo** ("Entry deleted · Undo") for
 * the destructive taps that are cheap to reverse. Anything that needs a
 * decision before the fact is `ConfirmSheet`; anything that is an error the
 * user must act on is an inline error slot, not a toast.
 *
 * ## API
 *
 * ```tsx
 * <ToastProvider>{app}</ToastProvider>                 // once, in the root layout
 * const toast = useToast();
 * toast.show(t('offline.queued'));
 * toast.show(t('entry.deleted'), {
 *   durationMs: 5000,
 *   action: { label: t('common.undo'), onPress: () => readd() },
 * });
 * toast.hide();
 * ```
 *
 * `showToast(message, opts)` is the same call for code with no hook access (a
 * write helper, a ledger op). It is a no-op until a provider mounts — a
 * receipt nobody can see is not worth throwing over.
 *
 * ## Behaviour
 *
 * One toast at a time; a new `show` replaces the old (the newest fact wins).
 * Auto-dismisses after `durationMs` (default 4 s; 5 s when there is an
 * action — the WCAG "enough time" floor for a timed control; at least 10 s for
 * an actionable toast while a screen reader is on, and never shorter than
 * Android's "time to take action" setting — `lib/a11y.ts`). The action fires
 * once and dismisses. Enter/exit through Reanimated with `ReduceMotion.System`,
 * so a reduce-motion user gets a plain appear/disappear — same rule as every
 * primitive in `lib/motion.tsx`. Announced once through
 * `announceForAccessibility` on both platforms (no live region: the toast can
 * move from a sheet's host to the root host, and a live region re-reads on
 * every remount), so a screen-reader user hears the receipt without it
 * stealing focus. Inside a sheet it draws at the top of the panel — the bottom
 * there is the keyboard and the sheet's action row — and drops "Edit".
 *
 * The announcement waits {@link ANNOUNCE_AFTER_SHEET_MS} when a sheet is open
 * or has just closed: the receipt is usually raised in the same tick the add
 * sheet is dismissed, and VoiceOver drops an announcement that lands while it
 * is moving focus back to the screen underneath.
 *
 * On the four tabs the bottom toast has a reserved slot (S25 r7 TRN-2): the
 * tab bar mounts {@link ToastTabSlot}, and the toast is laid out IN the bar's
 * stack, above the capsule and the workout pill, on the bar's own canvas —
 * never floating over a screen's content, where the discard receipt covered
 * Train's "Templates · Starters · + New". A plain receipt there has no button:
 * nothing sits under it to be uncovered, it goes by itself, and a swipe or a
 * screen reader's dismiss action takes it sooner. Elsewhere (a pushed screen,
 * a sheet) it keeps its Dismiss.
 *
 * The bottom toast swipes away (sideways or down) — the Material snackbar
 * gesture and the one iOS users try on any banner. From 1.35× text the
 * actions take their own row under the message, so neither is squeezed into
 * a sliver (UX_AUDIT Today review A7).
 */
/**
 * How long an UNDO stays on screen: 10 s, for anything that took a logged
 * record away (a set, an exercise, a cardio block mid-workout). 5 s — the
 * floor for any timed control — was too short for a lifter between sets with
 * chalk on their hands (Train re-score L-N14 / J-N6, R28). `recommendedTimeoutMs`
 * still lengthens it for a screen reader and for Android's "time to take
 * action" setting; it never shortens it. Pass as `durationMs`.
 */
export const UNDO_TOAST_MS = 10_000;

export interface ToastAction {
  label: string;
  onPress: () => void;
}

export interface ToastOptions {
  /** The main button. Omit for a plain receipt (which gets Dismiss). */
  action?: ToastAction;
  /** An optional second button, drawn before `action` — the add receipt's
   *  "Edit" beside its "Undo". Ignored without `action`. */
  secondaryAction?: ToastAction;
  /** Auto-dismiss after this long. Default 4000; 5000 when `action` is set. */
  durationMs?: number;
  testID?: string;
  /** Runs once when the toast leaves WITHOUT its `action` having run: timed
   *  out, swiped, dismissed, replaced by a newer toast, or the provider
   *  unmounted. For an undo whose destructive half waits on the toast — the
   *  discarded workout is deleted only here (S25 r8 SHELL-6). */
  onGone?: () => void;
}

interface ToastApi {
  show: (message: string, opts?: ToastOptions) => void;
  hide: () => void;
  /** Run the live toast's action (and dismiss it). False when there is no
   *  toast or it has no action — the Magic Tap handler's answer. */
  act: () => boolean;
}

/** How long an announcement waits around a sheet dismissal — see Behaviour. */
export const ANNOUNCE_AFTER_SHEET_MS = 400;
/** Text scale from which the toast stacks its actions under the message. */
const STACK_AT_FONT_SCALE = 1.35;
/** A swipe past either distance dismisses; shorter springs back. */
const SWIPE_DISMISS_X = 80;
const SWIPE_DISMISS_Y = 36;

/** What the in-modal host needs: the live toast and the portal stack. */
interface ToastStateApi {
  current: ActiveToast | null;
  hide: () => void;
  /** Ids of mounted `ToastSheetHost`s, newest last — only the newest draws. */
  portals: readonly number[];
  register: (id: number) => () => void;
  /** Ids of mounted, active `ToastTabSlot`s — while one is, it draws the
   *  screen toast instead of the root host. */
  slots: readonly number[];
  registerSlot: (id: number) => () => void;
}

interface ActiveToast extends ToastOptions {
  message: string;
  key: number;
  /** Settles `onGone` once: `acted` when the action ran. */
  settle?: (acted: boolean) => void;
}

/**
 * The live toast, with `onGone` wired: its action marks it acted, so leaving
 * no longer counts as "gone". Both the card and `act` hide BEFORE they run
 * the action (the action may raise a new toast, which a later hide would take
 * down), so a hide settles on the next tick, after the action has had its say.
 */
function armToast(opts: ToastOptions, message: string, key: number): ActiveToast {
  const entry: ActiveToast = { ...opts, message, key };
  const gone = opts.onGone;
  if (!gone) return entry;
  let done = false;
  entry.settle = (acted) => {
    if (done) return;
    done = true;
    if (!acted) gone();
  };
  if (opts.action) {
    const run = opts.action.onPress;
    entry.action = {
      ...opts.action,
      onPress: () => {
        entry.settle?.(true);
        run();
      },
    };
  }
  return entry;
}

/** Leaving: settle on the next tick, so an action run right after the hide
 *  counts (see `armToast`). */
function retire(entry: ActiveToast | null): void {
  const settle = entry?.settle;
  if (settle) setTimeout(() => settle(false), 0);
}

/** Two actions side by side: full vertical slop, but horizontal slop under
 *  half the gap between them, so their targets cannot overlap. */
const ACTION_SLOP = { top: 12, bottom: 12, left: 5, right: 5 } as const;

/** The card's entrance and exit, built once. Inline, every render of the card
 *  (a new toast, the keyboard moving it) built two fresh Reanimated builders
 *  for the same config. */
const TOAST_ENTER = FadeInDown.duration(motion.dur.base).reduceMotion(ReduceMotion.System);
const TOAST_EXIT = FadeOutDown.duration(motion.dur.fast).reduceMotion(ReduceMotion.System);

const ToastContext = createContext<ToastApi | null>(null);
const ToastStateContext = createContext<ToastStateApi | null>(null);
let portalSeq = 0;
/** Module-scope, so `useState(nextPortalId)` mints one id per host without the
 *  React Compiler seeing a global mutated during render. */
const nextPortalId = () => ++portalSeq;

let notify: ((message: string, opts?: ToastOptions) => void) | null = null;
let hideById: ((testID: string) => void) | null = null;

/** Imperative form for non-component code. No provider mounted → nothing shown. */
export function showToast(message: string, opts?: ToastOptions): void {
  notify?.(message, opts);
}

/** Dismiss the live toast only if it is the one shown with this `testID` —
 *  for a surface whose Undo stops meaning anything when it closes (the
 *  template editor), without taking down a receipt someone else raised. */
export function hideToast(testID: string): void {
  hideById?.(testID);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<ActiveToast | null>(null);
  const seq = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Read by `act` and `show` from event handlers only — never during render.
  const currentRef = useRef<ActiveToast | null>(null);
  const portalCount = useRef(0);
  const lastSheetCloseAt = useRef(0);

  useEffect(() => {
    currentRef.current = current;
  }, [current]);

  // The toast on screen, kept in step synchronously (unlike `currentRef`,
  // which follows a render): what `onGone` settles against.
  const liveRef = useRef<ActiveToast | null>(null);

  const hide = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    retire(liveRef.current);
    liveRef.current = null;
    setCurrent(null);
  }, []);

  const show = useCallback(
    (message: string, opts: ToastOptions = {}) => {
      if (timer.current) clearTimeout(timer.current);
      const key = ++seq.current;
      // Replaced: the old toast's Undo is gone with it.
      retire(liveRef.current);
      const entry = armToast(opts, message, key);
      liveRef.current = entry;
      setCurrent(entry);
      // Spoken on iOS too: the live region below is Android-only, and
      // `role="alert"` is silent under VoiceOver. The action label rides along
      // so a screen-reader user knows there is something to reach for.
      const actions = [opts.action && opts.secondaryAction?.label, opts.action?.label]
        .filter(Boolean)
        .join(', ');
      // Spoken once, here, on both platforms — not through a live region:
      // the toast can move from a sheet's host to the root host as the sheet
      // closes, and a live region re-announces on every remount.
      const spoken = actions ? `${message}. ${actions}` : message;
      const nearSheet =
        portalCount.current > 0 || Date.now() - lastSheetCloseAt.current < ANNOUNCE_AFTER_SHEET_MS;
      if (nearSheet) {
        setTimeout(() => {
          // Superseded while it waited: the newer toast speaks for itself.
          if (seq.current === key) announce(spoken);
        }, ANNOUNCE_AFTER_SHEET_MS);
      } else {
        announce(spoken);
      }
      const base = opts.durationMs ?? (opts.action ? 5000 : 4000);
      void recommendedTimeoutMs(base, !!opts.action).then((ms) => {
        // A newer toast already replaced this one while the timeout resolved.
        if (seq.current !== key) return;
        timer.current = setTimeout(() => {
          // Only the toast that armed this timer may clear it — a newer one has
          // its own.
          if (liveRef.current?.key === key) {
            retire(liveRef.current);
            liveRef.current = null;
          }
          setCurrent((c) => (c?.key === key ? null : c));
          timer.current = null;
        }, ms);
      });
    },
    [],
  );

  const act = useCallback(() => {
    const action = currentRef.current?.action;
    if (!action) return false;
    hide();
    action.onPress();
    return true;
  }, [hide]);

  useEffect(() => {
    primeScreenReaderState();
    notify = show;
    hideById = (testID) => {
      if (currentRef.current?.testID === testID) hide();
    };
    return () => {
      notify = null;
      hideById = null;
      if (timer.current) clearTimeout(timer.current);
      liveRef.current?.settle?.(false);
      liveRef.current = null;
    };
  }, [show, hide]);

  const api = useMemo<ToastApi>(() => ({ show, hide, act }), [show, hide, act]);

  const [portals, setPortals] = useState<number[]>([]);
  const register = useCallback((id: number) => {
    portalCount.current += 1;
    setPortals((p) => [...p, id]);
    return () => {
      portalCount.current -= 1;
      lastSheetCloseAt.current = Date.now();
      setPortals((p) => p.filter((x) => x !== id));
    };
  }, []);
  const [slots, setSlots] = useState<number[]>([]);
  const registerSlot = useCallback((id: number) => {
    setSlots((p) => [...p, id]);
    return () => setSlots((p) => p.filter((x) => x !== id));
  }, []);
  const state = useMemo<ToastStateApi>(
    () => ({ current, hide, portals, register, slots, registerSlot }),
    [current, hide, portals, register, slots, registerSlot],
  );

  return (
    <ToastContext.Provider value={api}>
      <ToastStateContext.Provider value={state}>
        {children}
        {/* While a sheet is open its own host draws the toast: a native Modal
            sits above everything in this tree, so a receipt raised from inside
            a sheet ("Saved to My Foods") was spoken but never seen. */}
        {portals.length === 0 && slots.length === 0 ? <ToastHost toast={current} onHide={hide} /> : null}
      </ToastStateContext.Provider>
    </ToastContext.Provider>
  );
}

/**
 * The toast, drawn inside a modal. `BottomSheet` mounts one in its `Modal`, so
 * a toast shown while a sheet is up lands above the sheet rather than behind
 * it. Stacked sheets (a confirm over the food sheet) each register; only the
 * newest draws. Outside a `ToastProvider` it renders nothing.
 *
 * `sheetId` is the native sheet route's portal id (`lib/sheet-portal.ts`).
 * While that sheet is dismissing, this host stays registered (the route has
 * not unmounted yet) but draws nothing: the add receipt is raised in the same
 * moment the sheet closes, and it used to fade in at the top of the closing
 * sheet and then AGAIN at the bottom once the root host took over — one
 * receipt, two entrances (Today re-score, Visual). Holding it back for the
 * ~300 ms of dismissal means it appears once, where it will stay. The JS
 * sheet gets the same result by unmounting this host as `visible` drops.
 */
export function ToastSheetHost({ sheetId, at = 'top' }: { sheetId?: string; at?: 'top' | 'bottom' } = {}) {
  const ctx = useContext(ToastStateContext);
  const [id] = useState(nextPortalId);
  const register = ctx?.register;
  useEffect(() => register?.(id), [register, id]);
  if (!ctx || ctx.portals[ctx.portals.length - 1] !== id) return null;
  if (sheetId && isClosing(sheetId)) return null;
  return <ToastHost toast={ctx.current} onHide={ctx.hide} placement="sheet" sheetAt={at} />;
}

/**
 * The tabs' reserved toast slot (S25 r7 TRN-2), mounted in the tab bar's
 * stack above the capsule. `active` is whether the tabs are the screen on top:
 * under a pushed route the bar stays mounted, and the toast must go back to
 * the root host there. Draws in flow, so the bar grows to hold it; a sheet's
 * host still wins while one is open.
 */
export function ToastTabSlot({ active }: { active: boolean }) {
  const ctx = useContext(ToastStateContext);
  const [id] = useState(nextPortalId);
  const registerSlot = ctx?.registerSlot;
  useEffect(() => (active ? registerSlot?.(id) : undefined), [registerSlot, id, active]);
  if (!ctx || !active || ctx.portals.length > 0 || ctx.slots[ctx.slots.length - 1] !== id) return null;
  return <ToastHost toast={ctx.current} onHide={ctx.hide} placement="slot" />;
}

/** Whether a toast is on screen now. Today holds the first log's milestone
 *  line until the first-log toast is gone (UX round 2, U-HIER-3): four
 *  notices on one screen said the same moment four times. */
export function useToastShowing(): boolean {
  return useContext(ToastStateContext)?.current != null;
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>');
  return ctx;
}

/**
 * The keyboard's height while it is up, else 0 — for a toast pinned to a
 * sheet's BOTTOM, which the keyboard otherwise covers. A sheet at a height
 * detent stays put for the keyboard (its content pads instead), so the toast
 * has to climb by itself. Read at mount too: the toast this is for is raised
 * while a field is focused. The reported frame includes iOS 26's floating
 * Done band, so the toast clears that as well.
 */
function useKeyboardHeight(active: boolean): number {
  const [height, setHeight] = useState(() => Keyboard.metrics?.()?.height ?? 0);
  useEffect(() => {
    if (!active) return;
    const ios = Platform.OS === 'ios';
    const subs = [
      Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (e) => setHeight(e.endCoordinates.height)),
      Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setHeight(0)),
    ];
    return () => subs.forEach((s) => s.remove());
  }, [active]);
  return active ? height : 0;
}

function ToastHost({
  toast,
  onHide,
  placement = 'bottom',
  sheetAt = 'top',
}: {
  toast: ActiveToast | null;
  onHide: () => void;
  /** `sheet`: drawn at the top of an open sheet's panel — the bottom there is
   *  the keyboard and the sheet's own action row, and a toast over either is
   *  covered or covering. `slot`: in flow, in the tab bar's reserved slot. */
  placement?: 'bottom' | 'sheet' | 'slot';
  /** In a sheet: its top (default) or bottom — per host, `BottomSheet toastAt`. */
  sheetAt?: 'top' | 'bottom';
}) {
  const insets = useSafeAreaInsets();
  const inSheet = placement === 'sheet';
  const keyboard = useKeyboardHeight(inSheet && sheetAt === 'bottom');
  if (!toast) return null;
  if (placement === 'slot') {
    return <ToastCard key={toast.key} toast={toast} onHide={onHide} inSheet={false} slot at={SLOT_AT} />;
  }
  // In a sheet the wrapper sits beside the panel (elevation 6 on Android); a
  // higher elevation keeps it drawn above the panel if Fabric keeps the node.
  const at = inSheet
    ? sheetAt === 'bottom'
      // Above the keyboard while it is up: the template editor raises its
      // Undo while you type, and the number pad covered it (v3 QA).
      ? { bottom: (keyboard > 0 ? keyboard : insets.bottom) + space.md, elevation: 8 }
      : { top: space.sm, elevation: 8 }
    // The screen toast is drawn at the root, outside every route's
    // `HorizontalSafeArea`, so it clears the side insets itself — an iPhone
    // Duo's closed display has the status bar down its right edge.
    : { bottom: insets.bottom + FAB_BAND, left: space.lg + insets.left, right: space.lg + insets.right };
  return (
    // Keyed by the toast, so a replacement starts from rest rather than
    // inheriting a half-finished swipe.
    <ToastCard key={toast.key} toast={toast} onHide={onHide} inSheet={inSheet} at={at} />
  );
}

/** The slot's layer: in flow, full width, the card centred in it. Inset by
 *  the screens' content gutter (`space.xl`), not the capsule's `space.lg`
 *  (S25 r8 SHELL-7): as wide as the bar, it read as part of the bar. */
export const SLOT_GUTTER = space.xl;
const SLOT_AT = { position: 'relative', left: 0, right: 0, paddingHorizontal: SLOT_GUTTER, paddingBottom: space.sm } as const;

function ToastCard({
  toast,
  onHide,
  inSheet,
  slot = false,
  at,
}: {
  toast: ActiveToast;
  onHide: () => void;
  inSheet: boolean;
  /** In the tabs' reserved slot: a plain receipt draws no Dismiss. */
  slot?: boolean;
  at: object;
}) {
  const t = useT();
  const styles = useThemedStyles(createStyles);
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale >= STACK_AT_FONT_SCALE;
  // No "Edit" inside a sheet: it would open an editor over the one already
  // open. The receipt is usually raised while the add sheet is closing, and
  // the root host draws the full toast, Edit included, once it has.
  const secondary = inSheet ? undefined : toast.secondaryAction;

  // Swipe to dismiss. Only the bottom toast: inside a sheet's Modal the
  // gesture would compete with the sheet's own drag-to-dismiss.
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const swipe = Gesture.Pan()
    .enabled(!inSheet)
    .minDistance(8)
    .onUpdate((e) => {
      tx.set(e.translationX);
      // Down only: the toast sits above the tab bar and has nowhere to go up.
      ty.set(Math.max(0, e.translationY));
    })
    .onEnd((e) => {
      const gone =
        Math.abs(e.translationX) > SWIPE_DISMISS_X ||
        e.translationY > SWIPE_DISMISS_Y ||
        Math.abs(e.velocityX) > 800 ||
        e.velocityY > 600;
      if (gone) {
        scheduleOnRN(onHide);
        return;
      }
      tx.set(withTiming(0, { duration: motion.dur.fast }));
      ty.set(withTiming(0, { duration: motion.dur.fast }));
    });
  const dragStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }, { translateY: ty.value }],
    opacity: 1 - Math.min(0.6, Math.abs(tx.value) / 300),
  }));

  // In the reserved slot a plain receipt has no button (TRN-2): it covers
  // nothing, and goes by itself. A screen reader dismisses it with an action.
  const bare = slot && !toast.action;
  const buttons = bare ? null : (
    <>
      {toast.action && secondary ? (
        <PressScale
          scaleTo={0.94}
          style={styles.actionHit}
          onPress={() => {
            haptics.tap();
            onHide();
            secondary.onPress();
          }}
          hitSlop={ACTION_SLOP}
          accessibilityRole="button"
          testID="toast-secondary-action"
        >
          <Text style={styles.action}>{secondary.label}</Text>
        </PressScale>
      ) : null}
      {toast.action ? (
        <PressScale
          scaleTo={0.94}
          style={styles.actionHit}
          onPress={() => {
            haptics.tap();
            onHide();
            toast.action?.onPress();
          }}
          hitSlop={secondary ? ACTION_SLOP : 10}
          accessibilityRole="button"
          testID="toast-action"
        >
          <Text style={styles.action}>{toast.action.label}</Text>
        </PressScale>
      ) : (
        <PressScale
          scaleTo={0.94}
          style={styles.actionHit}
          onPress={onHide}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={t('common.dismiss')}
          testID="toast-dismiss"
        >
          <Text style={styles.action}>{t('common.dismiss')}</Text>
        </PressScale>
      )}
    </>
  );

  return (
    <View style={[styles.layer, at]} pointerEvents="box-none">
      <GestureDetector gesture={swipe}>
        <Animated.View
          entering={TOAST_ENTER}
          exiting={TOAST_EXIT}
          style={[styles.toast, stacked && styles.toastStacked, dragStyle]}
          accessibilityRole="alert"
          {...(bare
            ? {
                accessible: true,
                accessibilityLabel: toast.message,
                accessibilityActions: [{ name: 'escape' }, { name: 'dismiss', label: t('common.dismiss') }],
                onAccessibilityAction: onHide,
                onAccessibilityEscape: onHide,
              }
            : {})}
          testID={toast.testID ?? 'toast'}
        >
          {/* Uncapped lines when stacked: the message has the full width then,
              and two lines at 2× text cut most receipts mid-word. */}
          <Text style={[styles.message, stacked && styles.messageStacked]} numberOfLines={stacked ? undefined : 2}>
            {toast.message}
          </Text>
          {buttons == null ? null : stacked ? <View style={styles.actionsRow}>{buttons}</View> : buttons}
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const createStyles = ({ colors, shadow }: Theme) =>
  StyleSheet.create({
    layer: {
      position: 'absolute',
      left: space.lg,
      right: space.lg,
      alignItems: 'center',
    },
    toast: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.md,
      // `center` + full width, not `stretch`: a stretched child clamped by
      // `maxWidth` sits at the start edge, so on a window wider than 480 (an
      // iPhone Duo's inner display) the toast hugged the left side.
      width: '100%',
      maxWidth: 480,
      alignSelf: 'center',
      minHeight: 48,
      paddingVertical: space.md,
      paddingHorizontal: space.lg,
      borderRadius: radius.md,
      backgroundColor: colors.ink,
      ...shadow.e3,
    },
    // Message over a right-aligned row of actions — see STACK_AT_FONT_SCALE.
    toastStacked: { flexDirection: 'column', alignItems: 'stretch', gap: space.sm },
    actionsRow: { flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: space.lg },
    message: { flex: 1, fontSize: font.small, color: colors.onInk, fontWeight: '600' },
    messageStacked: { flex: 0 },
    // `onInk`, not `accent`: accent is tuned for the CANVAS and lands near 2:1
    // on an ink fill in both themes. Weight + underline carry "this is the
    // button" instead of hue.
    // The action's pressable box: `PressScale` gives it the press-in scale on
    // both platforms and, on Android, the Material ripple these buttons never
    // had (S21) — clipped to this radius.
    actionHit: { borderRadius: radius.sm },
    action: {
      fontSize: font.small,
      fontWeight: '800',
      color: colors.onInk,
      textDecorationLine: 'underline',
      paddingVertical: space.xs,
      // A 44pt target even for a short word ("Edit", "Undo") — the text box
      // alone measured ~40pt wide, under the floor.
      minWidth: TARGET,
      textAlign: 'center',
    },
  });
