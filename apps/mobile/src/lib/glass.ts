import { Platform } from 'react-native';
import { FAB_BAND, space } from '@/theme';

/**
 * Whether this phone draws iOS 26 Liquid Glass. `expo-glass-effect` is in
 * every binary since the scaffold (and in 1.2.5's), so this is a runtime
 * question — the OS version — not a build one. Guarded: a module that throws
 * on an older runtime must cost the tab bar its glass, never the app.
 */
function liquidGlass(): boolean {
  if (Platform.OS !== 'ios') return false;
  try {
    // Required lazily so jest and Android never load the native module.
    const { isLiquidGlassAvailable } = require('expo-glass-effect') as typeof import('expo-glass-effect');
    return isLiquidGlassAvailable();
  } catch {
    return false;
  }
}

/** The tab bar floats as a Liquid Glass capsule over the content (owner-
 *  approved 2026-10-05). Elsewhere it is the opaque bar under the content. */
export const GLASS_TAB_BAR = liquidGlass();

/**
 * How far a tab's scroll content must stop short of the screen's bottom edge.
 *
 * `FAB_BAND` clears the raised + over an opaque bar that sat BELOW the content.
 * A floating glass bar sits OVER it, so the content now runs to the screen's
 * edge and must also clear the capsule and the home indicator (64 + ~34 pt).
 * One constant, used by every tab, for the same reason `FAB_BAND` is one.
 */
export const TAB_SCROLL_BAND = FAB_BAND + (GLASS_TAB_BAR ? 100 : 0);

/** The glass capsule's height. */
export const GLASS_BAR_HEIGHT = 64;

/** How far the capsule floats above the screen's bottom edge: tucked 8 pt
 *  into the home-indicator inset, never closer than `space.sm`. */
export function glassBarGap(insetBottom: number): number {
  return Math.max(insetBottom - 8, space.sm);
}

/**
 * How much of a tab's bottom edge the bar covers. 0 under the opaque bar,
 * which takes its own layout space; the capsule and its gap under glass,
 * which floats over the tab. Anything pinned to a tab's bottom adds this: the
 * rest bar kept its old `bottom` and sat under the capsule, with Skip over
 * the Body tab (Impeccable native audit, 2026-10-05).
 */
export function tabBarOverlap(insetBottom: number): number {
  return GLASS_TAB_BAR ? glassBarGap(insetBottom) + GLASS_BAR_HEIGHT : 0;
}

/** How far the raised + stands above the tab bar (`_layout`'s
 *  `TAB_FAB_PROUD`). */
const FAB_PROUD = 26;

/**
 * The bottom inset under a tab's LAST card: the tab bar's own height, the
 * raised + standing above it, and one gap (UX r3 M-LEN-2: Trends, Body and
 * Train ended in ~200 pt of empty canvas under `TAB_SCROLL_BAND`, which pads
 * for the home indicator on top of a capsule that already clears it). Under
 * glass the bar floats over the content, so the band is its overlap; under the
 * opaque bar, which takes its own layout space, only the + overhangs.
 */
export function tabTailBand(insetBottom: number): number {
  return tabBarOverlap(insetBottom) + FAB_PROUD + space.lg;
}

/** How far above the floating capsule its backing fade starts (S25 R4
 *  SHELL-1; 28 until r5). `_layout`'s `TabBarFade` draws from here. */
export const TAB_FADE_ABOVE = 48;

/**
 * How much of a tab's bottom edge nothing can be READ through: the capsule
 * and the fade that rises above it (glass), or the + that overhangs the
 * opaque bar. A row brought into view for the user to read (Today's first
 * log) clears this, not just {@link tabTailBand}, which ends inside the
 * fade's ramp (UX r5 ignia-f-30-U-EMPTY-3-1: "Banana, raw" scrolled up with
 * its time and kcal still under the fade).
 */
export function tabReadableBottom(insetBottom: number): number {
  return Math.max(tabTailBand(insetBottom), GLASS_TAB_BAR ? tabBarOverlap(insetBottom) + TAB_FADE_ABOVE + space.sm : 0);
}

/**
 * How opaque the selected-tab capsule is over the glass. iOS 26's own tab bar
 * draws a capsule behind the selected item for the same reason: glass takes
 * its tone from whatever scrolls under it, so a tab bar in LIGHT mode over the
 * dark hero card turns dark while the focused glyph stays `ink` — and vanished
 * (S21 simulator QA, `zz-ax5-tabbar.png`). Over a `paper` capsule this opaque
 * the focused glyph keeps its contrast whatever the backdrop is
 * (`theme-contrast.test.ts` composites it over black and white).
 */
export const TAB_PILL_ALPHA = 0.9;

/**
 * How opaque the canvas-tone tint over the whole capsule is (S25 DK-1 /
 * SHELL-8). The bare glass took its tone from whatever scrolled under it: the
 * inactive labels measured 3.69:1 in dark and 2.5:1 over the cream workout
 * pill, and text under the capsule showed through mirrored. A LIGHT tint was
 * worse than none (40% paper over black pulled the bar to mid-grey, ~1.2:1),
 * so this one is heavy: at 85% the `muted` labels keep ≥ 5:1 over black,
 * white or cream in both themes (`theme-contrast.test.ts`), and the glass is
 * left as the capsule's material edge rather than a window.
 */
export const GLASS_BAR_TINT_ALPHA = 0.85;

/** `#rrggbb` at `alpha` as an `rgba()` string. */
export function withAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1, 7), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}
