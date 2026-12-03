import { Platform, type ViewStyle } from 'react-native';

/**
 * Ignia design tokens — DUAL THEME as of ADR-0014: **dark leads** (the
 * brand/store identity), light "Frost" is the derived daytime variant.
 * Components never import `colors` statically anymore — they read the active
 * palette through `useTheme()` / `useThemedStyles()` in `lib/theme-context`.
 * The palette discipline is unchanged: a theme tweak stays a one-file change,
 * there are just two palettes in that file now.
 *
 * DARK ("Ember"): warm near-black canvas (true black reads cold) where the
 * coral hero ring and protein green glow — the Oura/Whoop premium read.
 * LIGHT ("Frost", v2 2026-07): warm off-whites + calm teal secondary —
 * research-backed (Radix Tomato/Teal/Sand ramps).
 * Discipline in both: coral = the calorie hero + primary CTAs; teal =
 * secondary interactive; saturation is reserved for data + semantic state.
 * All text tokens are WCAG-AA (≥4.5:1) on BOTH `paper` and `card` — `faint`
 * included, which it was not until 2026-09-28 (light `#a8a29e` measured
 * 2.40:1 while this header claimed AA; UX_AUDIT S18-2). `theme-contrast.test.ts`
 * computes the ratios, so the claim is checked rather than asserted. `ring`
 * is intentionally brighter — it's a large fill, not text.
 *
 * NOTE: v1 styles with React Native StyleSheet rather than NativeWind
 * (Tailwind v3/v4 monorepo conflict — see docs/adr/0012).
 */

const light = {
  paper: '#faf9f6', // screen background — warm off-white (was true white)
  card: '#f4f2ee', // warm-gray surface (temperature-matched to the canvas)
  ink: '#1c1917', // primary text + strong CTAs/FAB — warm near-black
  muted: '#57534e', // warm secondary text
  faint: '#736c67', // warm tertiary text / placeholders — 4.9:1 paper, 4.6:1 card
  line: '#e7e5e2', // warm hairline border
  lineStrong: '#8a837c', // input / control border — 3.7:1 on inputBg, 3.3:1 on card (WCAG 1.4.11)
  accent: '#c62f27', // coral HERO — accent text/links, AA on canvas (~4.6:1)
  accentSoft: '#faf3f1', // coral section wash (tinted surface)
  // Light theme only, 2026-11-21 (S24-27b): `ring`, `protein`, `carbs` and
  // `habitFasting` were under 3:1 as non-text marks (WCAG 1.4.11) on paper and
  // on a card: 2.54, 2.72, 1.92 and 2.85 on `card`. Each kept its hue and
  // saturation and lost only the lightness it needed. Was: #ff6a3d, #0fa968,
  // #f59e0b, #d97706. Pinned by `theme-contrast.test.ts`.
  ring: '#ff4912', // coral-orange calorie ring — "energy", large fill; 3.2:1 paper, 3.0:1 card
  teal: '#0f766e', // SECONDARY accent — links/toggles, AA text (~4.9:1)
  tealSolid: '#0a776d', // teal fill — switch tracks, indicators; AA as text on `tealSoft` (4.7:1)
  tealSoft: '#e6f2f0', // teal section wash (tinted surface)
  protein: '#0e9f62', // green (macro data) — 3.2:1 paper, 3.1:1 card
  carbs: '#c17c08', // amber (macro data) — 3.2:1 paper, 3.1:1 card
  fat: '#8b5cf6', // violet (macro data)
  // Habit identity accents (user-requested, 2026-08-30): one hue per habit so
  // the three metric rows on Today and their Trends faces read as the same
  // thing across screens. Identity, never urgency — these are calm accents
  // (icon tints, chart bars, tab dots), not repaints. Hues reuse families the
  // palette already vetted: water keeps the teal it has always had, sleep
  // takes the violet the fat macro uses (night), fasting takes the amber/ember
  // family (amber-600 in light — carbs' #f59e0b is a large-fill hue and falls
  // under 3:1 as a small glyph on white; warn's #ab6400 reads brown as a bar).
  habitSleep: '#8b5cf6', // violet — shares `fat`'s vetted hue
  habitFasting: '#d27306', // ember amber — between `carbs` and `warn`, ≥3:1 on paper and card
  habitWater: '#0f766e', // teal — same as `teal`, the row's existing colour
  good: '#1e7b62', // success text (jade) — 4.9:1 paper, 4.6:1 card (was #208368, 4.4:1)
  warn: '#a25f00', // warning text (amber) — 4.8:1 paper, 4.5:1 card; bright amber fails on white
  info: '#0a66b8', // info text (blue) — 5.2:1 on card (was #0d74ce, 4.3)
  danger: '#a3173b', // danger crimson — 6.9:1 on card. Was #c42020, ΔE 4 from `accent`: "Got it" and "+ Add" read as destructive (S21, owner's call 2026-10-07)
  white: '#ffffff',
  onInk: '#ffffff', // text/icons on an `ink` surface (inverts with the theme)
  /** Text/icons on a saturated fill — `accent`, `danger`, `tealSolid`. White
   *  here; the dark canvas in dark mode, where those fills are light-toned
   *  and white measured 2.3–3.4:1 (Impeccable audit, 2026-10-05). */
  onFill: '#ffffff',
  inputBg: '#ffffff', // text-field / chip fill (white in light, card in dark)
  /** The hero panel canvas — dark in BOTH themes so the rings always glow
   *  and the brand reads identically day or night (ADR-0014). */
  heroPanel: '#161412',
  heroTrack: '#2e2a25', // ring track on the hero panel
  heroText: '#f3f1ec', // primary text on the hero panel
  heroMuted: '#a39c91', // secondary text on the hero panel
  /** A weight TREND line drawn on the hero panel (S25 TB-6): the same teal
   *  the Trends weight card draws in, at the brightness the shared dark
   *  canvas needs — dark `teal`, in both themes. */
  heroTrend: '#3fd6c0',
  /** The hero panel's edge. Light: the panel's own colour (the dark panel on
   *  the light canvas needs no line). Dark: see the dark value (S25 DK-4). */
  heroEdge: '#161412',
  /**
   * A "slab": the high-emphasis floating chip — the workout pill over the tab
   * bar, the Quick add chips (S25 DK-3). In light it is the `ink` slab it has
   * always been. In dark `ink` is cream, and a cream slab was the brightest
   * thing on the screen, louder than the hero it sits under; there it is a
   * raised warm surface with a `slabLine` edge instead. Text on it is `onSlab`.
   */
  slab: '#1c1917',
  onSlab: '#ffffff',
  /** The slab's edge — the fill itself in light (no visible line). */
  slabLine: '#1c1917',
  /** The glass tab bar's selected capsule (S25 R3 SHELL-3). It was `paper`,
   *  and on the light glass over light content a paper capsule on a paper
   *  tint was invisible. A step darker than the canvas in light; the dark
   *  canvas itself in dark, where it already reads against the lifted glass. */
  tabPill: '#e3dfd8',
} as const;

export type ColorTokens = { readonly [K in keyof typeof light]: string };

const dark: ColorTokens = {
  paper: '#131210', // warm near-black canvas (Sand-dark family)
  card: '#1d1b18', // elevated warm surface
  ink: '#f3f1ec', // primary text — warm off-white
  muted: '#b3ada3', // secondary text
  faint: '#8f887d', // tertiary text / placeholders — 5.3:1 paper, 4.9:1 card
  line: '#2b2822', // warm hairline border
  lineStrong: '#736c62', // input / control border — 3.3:1 on inputBg/card
  accent: '#ff8a5c', // coral text/links — AA on the dark canvas
  accentSoft: '#2a1712', // coral wash (deep ember surface)
  ring: '#ff6a3d', // SAME hero coral — glows on near-black
  teal: '#3fd6c0', // secondary accent text — AA on canvas
  tealSolid: '#12a594', // teal fill — 4.6:1 as text on the dark `tealSoft`
  tealSoft: '#11302b', // teal wash (deep sea surface)
  protein: '#34d399', // green (macro data) — brightened for dark
  carbs: '#fbbf24', // amber (macro data)
  fat: '#a78bfa', // violet (macro data)
  habitSleep: '#a78bfa', // violet — shares `fat`'s dark hue
  habitFasting: '#fbbf24', // ember amber — shares `carbs`' dark hue (bright enough on near-black)
  habitWater: '#3fd6c0', // teal — same as `teal`
  good: '#3dd68c', // success text
  warn: '#f0b100', // warning text
  info: '#70b8ff', // info text
  danger: '#f2555a', // danger red — distinct from the coral brand
  white: '#ffffff',
  onInk: '#131210', // `ink` is LIGHT here, so on-ink text is the dark canvas
  onFill: '#131210', // the fills are light-toned here: dark text, as Material's on-primary
  inputBg: '#1d1b18', // fields sit as card-toned wells, not glaring white
  // S25 R2: lifted off the canvas. At #161412 the panel was the canvas's own
  // near-black (1.02:1) and only its hairline said where it ended — the
  // reviewers' "hero ≈ canvas". Now a surface ABOVE the cards (1.18:1 on
  // paper, 1.09:1 on a card), still dark enough that the rings glow and the
  // brand reads as in light; its text keeps 14:1 / 5.8:1. The track moved
  // with it, so a ring's unfilled arc stays as visible as it was (1.36:1).
  heroPanel: '#302c27', // 1.35:1 on paper: the hero lifts off the dark canvas (S25 r2)
  heroTrack: '#48423b', // 1.4:1 on the dark hero panel
  heroText: '#f3f1ec',
  heroMuted: '#a39c91',
  heroTrend: '#3fd6c0',
  // The panel WAS the canvas's near-black, 1.02:1 against it: without a line
  // the hero had no edge at all (S25 DK-4; was a 6% white hairline, ~1.1:1).
  heroEdge: '#423c34', // 1.7:1 on paper — an edge, not a frame
  slab: '#34302a', // raised warm surface: `onSlab` 11.6:1 on it
  onSlab: '#f3f1ec',
  slabLine: '#736c62', // = lineStrong, 3.6:1 on paper — the slab's boundary
  tabPill: '#131210', // = paper
} as const;

/**
 * Elevation ramp, per scheme. Light: warm ink-tinted shadows (grey reads
 * dirty on the warm canvas). Dark: shadows must be near-black and stronger
 * to register at all. e1 = resting cards, e2 = raised chrome, e3 = floating
 * (FAB, sheets). Includes the Android `elevation` equivalent.
 */
export type ShadowTokens = Record<'e1' | 'e2' | 'e3', ViewStyle>;

// react-native-web deprecated the `shadow*` props in favour of `boxShadow`;
// native still wants `shadow*`/`elevation`. One helper keeps each elevation a
// single source that emits the right form per platform (silences the web warn).
function hexRgba(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}
function elev(color: string, opacity: number, radius: number, height: number, e: number): ViewStyle {
  return Platform.select<ViewStyle>({
    web: { boxShadow: `0px ${height}px ${radius}px ${hexRgba(color, opacity)}` } as ViewStyle,
    default: { shadowColor: color, shadowOpacity: opacity, shadowRadius: radius, shadowOffset: { width: 0, height }, elevation: e },
  })!;
}

const lightShadow: ShadowTokens = {
  e1: elev('#1c1917', 0.05, 8, 2, 1),
  e2: elev('#1c1917', 0.09, 14, 4, 3),
  e3: elev('#1c1917', 0.16, 20, 6, 6),
};

const darkShadow: ShadowTokens = {
  e1: elev('#000000', 0.35, 8, 2, 1),
  e2: elev('#000000', 0.45, 14, 4, 3),
  e3: elev('#000000', 0.55, 20, 6, 6),
};

export const palettes = {
  light: { colors: light, shadow: lightShadow },
  dark: { colors: dark, shadow: darkShadow },
} as const;


export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

/**
 * Where a stepped flow's heading starts under its dots — the tour and setup
 * both (S25 r13 SHL-2). Each centred its step vertically, so "Step 1 of 6"
 * sat ~100 pt higher in one than "Step 1 of 5" in the other and moved again
 * with every step's length. Top-aligned at one offset, the heading stays put.
 */
export const STEP_TOP = space.xxl + space.lg;

/**
 * Bottom padding a scrolling tab must reserve for the floating **+** button.
 *
 * `LogSpeedDial` is 58 dp and sits raised above the tab bar, so it overhangs the
 * scroll area — every tab's last element ends up underneath it unless the
 * content stops short. `space.xl` (24) is nowhere near enough, and the failure
 * is silent: the content renders, it is simply unreachable.
 *
 * **It lives here because it was a local constant in `index.tsx` and the other
 * three tabs did not have it.** Today fixed this in UX_AUDIT F5 and the fix did
 * not generalise, so Trends shipped a Coach row that could not be tapped (#96),
 * and then a fasting card whose footer sat under the button. One exported
 * constant is what makes the next tab correct by default.
 *
 * Not derived from `space`: it is the height of a specific control plus its
 * clearance, so it tracks `LogSpeedDial`, not the type scale. If that button
 * ever changes size, change this.
 */
export const FAB_BAND = 96;

/**
 * The minimum touch target: Apple HIG's 44pt on iOS, Material's 48dp on
 * Android. Every `minHeight`/`minWidth`/`width`/`height` that exists to make a
 * control hittable reads this, not a literal 44 — a literal 44 is 4dp short of
 * the Android floor (UX_AUDIT S20/S21). Was a dozen local copies until
 * 2026-10-06; one token so the next control is right by default.
 */
export const TARGET = Platform.OS === 'android' ? 48 : 44;

/**
 * Protein's one glyph (Ionicons), wherever protein is drawn as an icon rather
 * than a ring's colour key (S25 r7 SET-16): What's new drew a fish and the
 * tour an egg that read as a drop, for the same macro. The rings' legend keeps
 * its green dot — that is the ring's colour, not an icon — and so does the
 * tour's numbers card, which explains that legend (S25 r8 SET-19).
 */
export const PROTEIN_ICON = 'fish-outline' as const;

/**
 * The widest a screen's content grows. A phone never reaches it; the inner
 * display of an iPhone Duo (regular width, and it ignores the portrait lock)
 * and an Android foldable do, and without it every row, chart and card spans
 * ~8 inches. 640 rather than the 480 the form screens (sign-in, onboarding,
 * tour) cap at: those are one column of fields, these are cards and charts
 * that still read at tablet-portrait width.
 */
export const CONTENT_MAX_WIDTH = 640;

/**
 * Centre a screen's content at {@link CONTENT_MAX_WIDTH}. Goes on the scroll
 * view's `contentContainerStyle` (and on a fixed header above it), not on the
 * screen: the scroll view itself stays full width so a swipe in the margin
 * still scrolls, and the canvas still runs edge to edge.
 */
export const contentColumn: ViewStyle = { width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center' };

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  pill: 999,
} as const;

/**
 * Type scale — sized to platform readability minimums, not shrunk to fit.
 * `body` is 17 (Apple's standard body size; also keeps text inputs at/above
 * the 16px floor so iOS never zoom-jumps a focused field), `small` is 14
 * (Material body-medium), and `tiny` (12) is reserved for uppercase eyebrow
 * labels only — never body copy. Apple's absolute floor is 11; we sit above it
 * everywhere a human reads a sentence. Bump the whole scale here, not per-screen.
 */
export const font = {
  hero: 44,
  h1: 30,
  h2: 24,
  h3: 20,
  body: 17,
  small: 14,
  tiny: 12,
} as const;

/**
 * Type families (ADR-0014): Manrope for numerals + headings (the display
 * voice), system for body. IMPORTANT: never pair `fontWeight` with these —
 * the weight is baked into the family name and Android would fake-bold it.
 */
export const type = {
  display: 'Manrope_800ExtraBold',
  heading: 'Manrope_700Bold',
} as const;

/**
 * The Today header title's two numbers, which have to agree.
 *
 * The title is `type.display` at `font.h1` inside a block with a fixed
 * `minWidth` floor. The floor is in dp and does NOT scale; the text does, so
 * past some font scale the title outgrows its own floor and — with no
 * `numberOfLines` on it, deliberately — HARD-CLIPS rather than ellipsizing.
 *
 * Reproduced on the LG VS988 at `font_scale 1.15` on 2026-09-04: the block
 * stayed pinned at 384px/density 4 = 96dp while "Today" needed ~100dp, and the
 * header rendered **"Toda"** — the identical failure to publish 4 of the
 * 2026-09-04 header thrash, arriving through a door that fix did not cover. It
 * is reachable in two notches of iOS *Larger Text* (xxLarge ≈ 1.12), so it hits
 * users who turned on an accessibility setting.
 *
 * `advanceHint` is MEASURED, not guessed: CoreText — the iOS text engine — on
 * the bundled `Manrope_800ExtraBold` TTF gives "Today" an advance of 87.15pt at
 * 30pt. The Android screenshot ink measurement that produced `minWidth` read
 * 86.7dp, agreeing to 0.5%, which is expected and is the point: the face is
 * bundled, so both platforms read advances from the same file. (es-PR "Hoy"
 * 57.33, pt-BR "Hoje" 68.10 — no locale is near the limit.)
 *
 * So the cap is derived, not chosen: 96 / 87.15 = 1.1015. Capping at 1.1 makes
 * "the title cannot outgrow its floor" true by construction.
 * `header-title-fit.test.ts` fails if either number is changed without the
 * other, so they cannot drift apart again.
 */
export const headerTitle = {
  /** dp floor on the title block. */
  minWidth: 96,
  /** Ceiling on OS font scaling for the title only. */
  maxFontScale: 1.1,
  /** Measured advance of the widest title string, dp at `font.h1`. */
  advanceHint: 87.15,
} as const;

/**
 * Motion tokens — every animation in the app draws from these so timing feels
 * like one system. `spring.*` are Reanimated `withSpring` configs; `press` is
 * tight (micro-interaction), `gentle` settles slower (rings, sheets, heroes).
 * All motion must respect reduce-motion — use the helpers in `lib/motion.tsx`
 * rather than calling Reanimated directly in components.
 */
export const motion = {
  dur: { fast: 140, base: 240, slow: 450 },
  /** Per-item delay for staggered list/card entrances. */
  stagger: 55,
  /**
   * The hero moment (the welcome intro): slower and more spaced than a list
   * entrance, because the eye is meant to be LED — mark, then what the app is,
   * then the way in. `lead` is the pause after the splash lifts before the
   * first line arrives; ~100 ms between items is small enough that nobody
   * waits and large enough to read as a sequence rather than a slide.
   *
   * `lead` was 120 and is 300 because a 30 fps recording on the LG VS988
   * (2026-09-02) showed the title drawn at its resting place while the
   * flame was still travelling up through it — the mark's spring needs
   * ~250 ms to clear that band, and the copy must not arrive before it has.
   */
  hero: { dur: 520, stagger: 110, lead: 300 },
  spring: {
    press: { damping: 18, stiffness: 350, mass: 0.6 },
    gentle: { damping: 18, stiffness: 120, mass: 1 },
    /** The welcome mark's travel: `gentle`'s damping (one settle, no bounce)
     *  with more stiffness, so it clears the copy's band before the copy
     *  arrives — see `hero.lead`. */
    hero: { damping: 18, stiffness: 190, mass: 1 },
  },
} as const;
