import Ionicons from '@/components/Icon';
import { useEffect, useRef, useState } from 'react';
import {
  Animated as RNAnimated,
  Easing as RNEasing,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import Animated, {
  Easing,
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { displayKcalRange, kcalLeft, parseYmd, planNoteText, type MaintenanceView, type MeasurementProgress, type MeasurementSoFar, type ProteinFirstView, withUnit } from '@macrolog/core';
import { BottomSheet } from '@/components/BottomSheet';
import { type TFn, useLocale, useT } from '@/i18n';
import { plural } from '@/i18n/grammar';
import { formatDate, formatNumber } from '@/lib/date-format';
import * as haptics from '@/lib/haptics';
import { maintenanceStatusText } from '@/lib/maintenance-status';
import { subscribeLogTick } from '@/lib/log-tick';
import { CountUpText, PressScale, usePulse } from '@/lib/motion';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { font, motion, radius, space, TARGET, type } from '@/theme';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const RNAnimatedCircle = RNAnimated.createAnimatedComponent(Circle);

/** 204, from 236 (S25 r6 TL-5): the hero took most of the first screen and
 *  the first diary row sat under the tab bar. Two rings still (recorded). */
const SIZE = 204;
const OUTER_STROKE = 15;
const INNER_STROKE = 12;
const OUTER_R = (SIZE - OUTER_STROKE) / 2;
const INNER_R = OUTER_R - OUTER_STROKE - 7;
/**
 * How wide the centre text may be and still sit INSIDE the inner ring.
 *
 * The inner track's inside edge is a circle of radius `INNER_R - INNER_STROKE/2`
 * (66.5dp, a 133dp hole). A text block ~70dp tall fits a chord of
 * 2·√(66.5² − 35²) ≈ 113dp at its top and bottom edges, so 112 keeps every
 * corner of the block off the track (the number shrinks to fit it). Before
 * this the centre was the whole square, and at large text sizes "kcal left"
 * ran across the ring (UX_AUDIT Today review #5).
 */
const CENTER_MAX_W = 112;
/**
 * The caption sits below the number, where the hole's chord is narrower: a
 * block ~96dp tall (number + two caption lines) ends 48dp below the centre,
 * where the chord is 2·√(66.5² − 48²) ≈ 92dp. 96 keeps the wrapped lines
 * (each shorter than the box) off the track. Before this the caption was one
 * line 112 wide: at AX5, on Android and in es-PR/pt-BR it ran onto the
 * protein ring or shrank under 11pt (UX round 2, t-today-01).
 */
export const CAPTION_MAX_W = 96;
/** The caption wraps to 2 lines before it shrinks, and never below 0.8 ×
 *  14 = 11.2pt (the 11pt floor). On iOS that floor is the strings', not
 *  `minimumFontScale`'s: Fabric's iOS text layout never reads the prop (only
 *  Android and the old renderer do) and clamps at 4pt, so every caption has
 *  to fit 2 lines of `CAPTION_MAX_W` at a shrink no deeper than this. Its cap is the number's 1.3 (UX r4
 *  ignia-t-today-01-P-MOB-A14-1: at 1.1 the hero's caption was the smallest
 *  text on an AX5 screen). Not the legend's 1.5: the number and two caption
 *  lines at 1.5 end ~61dp below the centre, where the hole's chord (~53dp)
 *  is narrower than "target"; at 1.3 they end ~57dp down, chord ~68dp. The
 *  ring button's spoken sentence carries the caption at any size. Exported
 *  for test. */
export const CAPTION_MIN_SCALE = 0.8;
export const CAPTION_MAX_FONT_SCALE = 1.3;
/** Text scale from which the legend stacks — the two entries no longer fit
 *  side by side in the panel at 360dp. */
const STACK_AT_FONT_SCALE = 1.35;
/** The log tick waits for the add sheet to finish closing, or it would play
 *  behind it (S25 r4 #18). Exported for test. */
export const LOG_TICK_DELAY_MS = 380;
/** How far the legend and macro chips grow with Dynamic Type. Uncapped, at
 *  AX5 "0 / 145 g" and "protein" split over two lines with the dot left
 *  floating between them (S21 simulator QA). The ring's sentence carries the
 *  same figures to the reader, and the large-content path is the a11y one. */
export const LEGEND_MAX_FONT_SCALE = 1.5;
/** The two legend lines (kcal, protein) grow further: they stack one per line
 *  from 1.35×, so each has the panel's width, and they shrink to fit no lower
 *  than 2 × 0.7 = 1.4×, about where the 1.5 cap left them (UX r4
 *  ignia-t-today-01-P-MOB-A14-1: the day's figures were its smallest text at
 *  AX5). Exported for test. */
export const LEGEND_LINE_MAX_FONT_SCALE = 2;
/** The cap on the hero's secondary text — the maintenance line and its
 *  status (S25 AX-12). Uncapped at AX5 it outgrew the ring's own number and
 *  the panel lost its hierarchy; 1.5× still reads well past the default. */
const HERO_SECONDARY_MAX_SCALE = 1.5;
/** How far a legend entry may shrink to stay on its one line. */
const LEGEND_MIN_FIT = 0.7;

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', '').slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mix(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  return [0, 1, 2].map((i) => Math.round(a[i] * (1 - t) + b[i] * t)) as [number, number, number];
}

/**
 * Track alpha. A shared `heroTrack` grey sat at 1.29:1 against the panel and
 * the empty ring all but vanished; a 22% wash of each ring's own colour reads
 * as "the rest of this ring" rather than as a separate grey circle, and keeps
 * the two rings distinguishable before either has any fill (review V2).
 */
const TRACK_ALPHA = 0.22;
/**
 * How far each hue is lifted toward white before that wash (S21). A wash of
 * the SATURATED hue on the near-black panel read as muddy brown (coral) and
 * dark bottle-green (protein) on an empty day — seen on the simulator. Lifted
 * 55% first, the tracks read as warm and cool neutrals that still tell the
 * two rings apart, and they are brighter: coral 1.39 → 1.68:1, protein
 * 1.37–1.56 → 1.66–1.77:1 against the panel. Progress keeps the full hue.
 */
const TRACK_LIFT = 0.55;

/** The empty track for a ring of `hue` on `panel`: an opaque `#rrggbb`.
 *  Exported for test. */
/**
 * The hero panel's fill. Near-black in light — the brand anchor on the
 * off-white canvas. In dark that same near-black measured 1.02:1 on the
 * canvas, and even with an edge the reviewer read the hero as "≈ canvas,
 * border only" (S25 r2). The dark `heroPanel` token is now lifted off the
 * canvas itself (#25221e, `theme-contrast.test.ts`), so Today, Trends and Body
 * all read the one token and their heroes match in both themes.
 */
export function heroPanelFill(theme: Pick<Theme, 'colors' | 'scheme'>): string {
  return theme.colors.heroPanel;
}

export function ringTrack(hue: string, panel: string): string {
  const [r, g, b] = mix(rgb(panel), mix(rgb(hue), [255, 255, 255], TRACK_LIFT), TRACK_ALPHA);
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * A ring change smaller than this (a fraction of the whole ring) jumps instead
 * of sweeping. The sweep is core Animated on the JS thread (see `Ring`), two
 * rings for ~600 ms after every add, and it ran while the add sheet was still
 * dismissing — for a 30 kcal coffee that moved the arc by a hair nobody could
 * see (Today re-score, Performance). A change you can see still sweeps.
 */
export const SWEEP_MIN_DELTA = 0.02;

/** Whether moving a ring from `prev` to `next` is worth a sweep. The first
 *  value (mount, `prev` null) always sweeps — that is the hero's entrance.
 *  Exported for test. */
export function sweeps(prev: number | null, next: number): boolean {
  return prev === null || Math.abs(next - prev) >= SWEEP_MIN_DELTA;
}

/** How close to the calorie target counts as "landed": ±5%. */
export const CALORIE_BAND = 0.05;

/**
 * Whether the calorie ring just came INTO the band around its target — the
 * outer ring's flare (Today re-score, Delight). Only the crossing: a day that
 * mounts already inside the band does not flare, and neither does a step
 * that stays inside it. From either side, deliberately — a correction down
 * into the band is the same landing as an add up into it, so the flare marks
 * arriving, not eating (UX_AUDIT "Adherence-neutral colors"). No target, no
 * band. Exported for test.
 */
export function enteredCalorieBand(prev: number | null, next: number, target: number): boolean {
  if (prev === null || !(target > 0)) return false;
  const inBand = (kcal: number) => Math.abs(kcal / target - 1) <= CALORIE_BAND;
  return !inBand(prev) && inBand(next);
}

/** What the maintenance footer says about its own certainty: one short line
 *  for the panel and every caveat that applies, in full, for the ⓘ sheet. */
export interface MaintenanceNotes {
  short: string;
  /** The short line's testID — which caveat it is naming. */
  testID: string;
  full: string[];
}

/**
 * The caveats under the maintenance number, strongest first (S21). The rules
 * are the ones the footer stacked until 2026-10-06:
 *
 * - `holding` REPLACES rough and provisional rather than stacking with them —
 *   all three describe the same worry at different strengths, and holding is
 *   the strongest (the answer is too wide to act on, patchy record or not).
 * - rough only when the cause can be named (`loggedDays`/`spanDays` known);
 *   the food count only when it differs from the row count — a weigh-in or a
 *   finished workout writes a row too (`WORKOUT_MARKER_KCAL = 0`).
 * - provisional states the blend and the direction it moves, never stasis.
 * - dropped weigh-ins are NOT gated on `reliable`: a two-week break with a
 *   real weight change drops every post-break weigh-in while the estimate
 *   still calls itself reliable, so this is the only warning for that case.
 *
 * Null when there is nothing to hedge. Exported for test.
 */
export function maintenanceNotes(
  m: MaintenanceView,
  t: TFn,
  /** How a YYYY-MM-DD day reads ("Oct 30"); the raw key when absent (tests). */
  day: (key: string) => string = (k) => k,
): MaintenanceNotes | null {
  const notes: { short: string; testID: string; full: string }[] = [];
  // A trip holds the number (travel mode, core `travel.ts`): said first,
  // because it is WHY the number is not moving.
  if (m.travelHold?.state === 'frozen') {
    notes.push({
      testID: 'maintenance-travel',
      short: t('today.maintenanceShortTravel', { date: day(m.travelHold.frozenAsOf) }),
      full: t('today.maintenanceTravelFrozen', { date: day(m.travelHold.frozenAsOf) }),
    });
  } else if (m.travelHold?.state === 'rebuilding') {
    notes.push({
      testID: 'maintenance-travel',
      short: t('today.maintenanceShortRebuilding', { valid: m.travelHold.valid, needed: m.travelHold.needed }),
      full: t('today.maintenanceTravelRebuilding', { valid: m.travelHold.valid, needed: m.travelHold.needed }),
    });
  }
  if (m.holding) {
    notes.push({ testID: 'maintenance-holding', short: t('today.maintenanceShortHolding'), full: t('today.maintenanceHolding') });
  } else if (!m.reliable && m.loggedDays != null && m.spanDays != null) {
    notes.push({
      testID: 'maintenance-rough',
      short: t('today.maintenanceShortRough', { logged: m.loggedDays, span: m.spanDays }),
      full:
        m.intakeDays != null && m.intakeDays < m.loggedDays
          ? t('today.maintenanceRoughFood', { logged: m.loggedDays, span: m.spanDays, food: m.intakeDays })
          : t('today.maintenanceRough', { logged: m.loggedDays, span: m.spanDays }),
    });
  }
  if (m.provisional && !m.holding) {
    notes.push({
      testID: 'maintenance-provisional',
      short: t('today.maintenanceShortProvisional'),
      full: t('today.maintenanceProvisional'),
    });
  }
  if (m.weighInsDropped) {
    notes.push({
      testID: 'maintenance-outliers',
      short: t('today.maintenanceShortOutliers'),
      full:
        m.weighInsDropped === 1
          ? t('today.maintenanceOutlier')
          : t('today.maintenanceOutliers', { n: String(m.weighInsDropped) }),
    });
  }
  if (notes.length === 0) return null;
  return { short: notes[0].short, testID: notes[0].testID, full: notes.map((n) => n.full) };
}

interface RingProps {
  r: number;
  stroke: number;
  trackColor: string;
  color: string;
  /** 0..1 (clamped). */
  progress: number;
  delay: number;
}

/** One hero ring: sweeps to `progress` on mount and eases to each new value.
 *  Jumps under reduce motion. */
function Ring({ r, stroke, trackColor, color, progress, delay }: RingProps) {
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
  const reduce = useReducedMotion();
  // Core Animated, NOT Reanimated. Reanimated animated-PROP updates never reach
  // react-native-svg on iOS under Fabric (measured on builds 58 and 60,
  // 2026-08-19): the first computed value lands and every update after it is
  // dropped, so strokeDashoffset stayed at `c` — a full-circumference dash
  // offset, the stroke entirely dashed away — and the ring read as EMPTY. The
  // first fix here traded the sweep away and drew a static arc; this keeps the
  // sweep AND renders, on both platforms, with no platform fork.
  //
  // Do not "fix" the original by seeding the shared value with `p`: that value
  // still has to travel the same broken update path.
  //
  // CountUpText stays on Reanimated on purpose — its target is
  // AnimatedTextInput, a core RN component, and it animates correctly there.
  // That contrast is what located the fault in react-native-svg rather than in
  // Reanimated.
  //
  // A lazy `useState`, not `useRef(...).current`: reading a ref during render
  // made the React Compiler skip this component and, with it, the hero.
  const [anim] = useState(() => new RNAnimated.Value(0));
  // The last value this ring settled toward, for `sweeps`. Read and written in
  // the effect only — never during render (React Compiler).
  const last = useRef<number | null>(null);
  useEffect(() => {
    const sweep = sweeps(last.current, p);
    last.current = p;
    if (reduce || !sweep) {
      anim.setValue(p);
      return;
    }
    const run = RNAnimated.timing(anim, {
      toValue: p,
      duration: motion.dur.slow * 2,
      delay,
      easing: RNEasing.out(RNEasing.cubic),
      // MUST stay false. The native driver only handles transform and opacity;
      // strokeDashoffset is neither, and `true` silently animates nothing.
      useNativeDriver: false,
    });
    run.start();
    return () => run.stop();
  }, [p, delay, reduce, anim]);
  const dashoffset = anim.interpolate({ inputRange: [0, 1], outputRange: [c, 0] });
  return (
    <>
      <Circle cx={SIZE / 2} cy={SIZE / 2} r={r} stroke={trackColor} strokeWidth={stroke} fill="none" />
      <RNAnimatedCircle
        cx={SIZE / 2}
        cy={SIZE / 2}
        r={r}
        stroke={color}
        strokeWidth={stroke}
        fill="none"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={dashoffset}
        transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}
      />
    </>
  );
}

interface Props {
  calConsumed: number;
  calTarget: number;
  protConsumed: number;
  protTarget: number;
  carbs: number;
  fat: number;
  /** Today's intake against MEASURED burn, or null when there is nothing
   *  honest to show. Rendered as a footer inside this panel. */
  maintenance: MaintenanceView | null;
  /** How far a NOT-yet-measured account is from its first measured burn, or
   *  null once measured mode is open. Takes the same footer slot as
   *  `maintenance`; the two are never both non-null (core guarantees it). */
  progress?: MeasurementProgress | null;
  /** A tap on the rings — Today opens the numbers glossary. */
  onPress?: () => void;
  /** Share this progress; draws the share button in the panel's corner. */
  onShare?: () => void;
  /** A share is being captured — the button is busy. */
  sharing?: boolean;
  /** Hide the footer status line (the measure-progress / maintenance line).
   *  Today sets it for an account that has never logged (2026-11-19): "Log N
   *  more days and Ignia measures…" means nothing before the first entry, and
   *  the first-meal card right below says the one thing to do. Default false. */
  hideStatusLine?: boolean;
  /** Protein-first mode (core `protein-first.ts`, 2026-11-20): the centre
   *  counts protein, the calorie ring fills toward the top of a range, and
   *  nothing says "over" or "under". Null/absent = the usual hero. */
  proteinFirst?: ProteinFirstView | null;
  /** Average intake of the logged days among the last 7 (core
   *  `trailingKcalAverage`). Shown only beside a plan's weekly guide
   *  (`ProteinFirstView.weeklyAvgMax`, 2026-12-11): a place, not a grade. */
  weekAvg?: { avg: number; days: number } | null;
  /** From the 7th logged day until measured mode opens (core
   *  `measurementSoFar`, retention lever 7): what the days so far add up to —
   *  their average intake and the weigh-in direction. One muted line under
   *  the progress track. It is NOT a maintenance figure and never says burn
   *  (ADR-0024): nothing measured exists before the 14 days. */
  soFar?: MeasurementSoFar | null;
}

/** "So far: about 1,850 kcal a day on fully logged days · weight trending
 *  down" — the intake half always, the weight half when there is a pace. */
function soFarText(t: TFn, locale: ReturnType<typeof useLocale>, soFar: MeasurementSoFar, spoken: boolean): string {
  const kcal = formatNumber(soFar.avgKcal, locale);
  const intake = t(spoken ? 'today.soFarIntakeA11y' : 'today.soFarIntake', { kcal });
  if (!soFar.weight) return intake;
  const weight = t(soFar.weight === 'down' ? 'today.soFarWeightDown' : soFar.weight === 'up' ? 'today.soFarWeightUp' : 'today.soFarWeightSteady');
  return spoken ? `${intake}. ${weight}` : `${intake} · ${weight}`;
}

/**
 * The Today hero (ADR-0014): the app icon come to life. One concentric
 * dual-ring element — calories outer, protein inner — on the shared dark
 * hero panel, remaining-kcal count-up in the center. The choreography is the
 * icon's sweep: outer first, inner ~180ms behind. Carbs/fat have no targets
 * in the domain, so they render as value chips, never progress.
 */
export function HeroRings({
  calConsumed,
  calTarget,
  protConsumed,
  protTarget,
  carbs,
  fat,
  maintenance,
  progress = null,
  onPress,
  onShare,
  sharing = false,
  hideStatusLine = false,
  proteinFirst = null,
  weekAvg = null,
  soFar = null,
}: Props) {
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createStyles);
  const { colors, scheme } = useTheme();
  const panelFill = heroPanelFill({ colors, scheme });
  const reduce = useReducedMotion();
  const { fontScale } = useWindowDimensions();
  const stackLegend = fontScale >= STACK_AT_FONT_SCALE;
  // The weekly budget's "Left today" reads the same helper (S25 r6 TR-1).
  const calRemaining = kcalLeft(calTarget, calConsumed);
  const over = calRemaining < 0;
  const g = (n: number) => t('unit.grams', { n: formatNumber(n, locale) });
  // Protein first: its own protein target (a plan window may set one), and the
  // calorie ring measured against the top of the range.
  const pf = proteinFirst;
  const protGoal = pf ? pf.proteinTarget : protTarget;
  const protRemaining = Math.max(0, Math.round(protGoal - protConsumed));
  const protMet = protGoal > 0 && protConsumed >= protGoal;
  const oneNumber = pf != null && pf.kcalMin === pf.kcalMax;
  // Under the floor, ONE line names both distances (S25 r15 N12): the centre's
  // "96 left" beside "66 to your 130 floor" read as two unnamed targets.
  const toFloor = pf?.proteinFloor != null && !protMet && protConsumed < pf.proteinFloor
    ? Math.round(pf.proteinFloor - protConsumed)
    : null;

  // Celebration: hitting the protein target flares the inner ring once —
  // a glow halo swells and fades. Fires only on the crossing (null-first ref
  // so a day that ALREADY met the target doesn't flare on mount). Reduce
  // motion skips the glow and keeps the haptic.
  //
  // The haptic is `celebrateIfQuiet`, not its own beat: the crossing is
  // almost always caused by a save, and Today plays the save's haptic as the
  // celebration when it can see the crossing coming. This one only fires for
  // a crossing nobody here caused (an edit, a widget add) — one log, one
  // haptic (review #7).
  // The earned mark (S25 r3 delight): a small check beside the legend's
  // number once a target is met, which pops once on the crossing itself.
  // `usePulse` is a no-op under Reduce Motion — the check then simply appears,
  // and the haptic still lands. No words of praise, nothing about tomorrow:
  // a record of today, as the milestones are.
  const [protCheckStyle, popProtCheck] = usePulse(1.6);
  const [calCheckStyle, popCalCheck] = usePulse(1.6);
  const flare = useSharedValue(0);
  const prevProt = useRef<number | null>(null);
  useEffect(() => {
    const p = protGoal ? protConsumed / protGoal : 0;
    if (prevProt.current !== null && prevProt.current < 1 && p >= 1) {
      haptics.celebrateIfQuiet();
      popProtCheck();
      if (!reduce) {
        flare.set(
          withSequence(
            withTiming(1, { duration: motion.dur.base, easing: Easing.out(Easing.cubic) }),
            withTiming(0, { duration: motion.dur.slow * 2, easing: Easing.out(Easing.cubic) }),
          ),
        );
      }
    }
    prevProt.current = p;
  }, [protConsumed, protGoal, reduce, flare, popProtCheck]);
  const flareProps = useAnimatedProps(() => ({ opacity: flare.value * 0.35 }));

  // The calorie ring's own, softer flare: on coming into ±5% of the target
  // (`enteredCalorieBand`). It used to be only the protein ring that marked
  // anything. No haptic of its own — the save that caused it already played
  // one, and "landed near the number" is not a moment worth a second buzz.
  const calFlare = useSharedValue(0);
  const prevCal = useRef<number | null>(null);
  useEffect(() => {
    // Not in protein-first mode: there the number to land on is a range.
    if (!pf && enteredCalorieBand(prevCal.current, calConsumed, calTarget)) popCalCheck();
    if (!pf && enteredCalorieBand(prevCal.current, calConsumed, calTarget) && !reduce) {
      calFlare.set(
        withSequence(
          withTiming(1, { duration: motion.dur.base, easing: Easing.out(Easing.cubic) }),
          withTiming(0, { duration: motion.dur.slow * 2, easing: Easing.out(Easing.cubic) }),
        ),
      );
    }
    prevCal.current = calConsumed;
  }, [calConsumed, calTarget, reduce, calFlare, pf, popCalCheck]);
  // The confirmation moment (S25 r4 #18): every successful add ticks the
  // calorie ring once — a short glow and a small bounce of the centre number
  // — after the closing sheet has cleared it. Adds only (the receipt emits;
  // edits and deletes never do). Under Reduce Motion nothing moves: the
  // receipt toast and the save's haptic are the moment.
  const [centerStyle, pulseCenter] = usePulse(1.06);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const off = subscribeLogTick(() => {
      if (reduce) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        pulseCenter();
        calFlare.set(
          withSequence(
            // Full strength and HELD a beat (S25 r5 #16): at 0.7 for 140 ms
            // it was over before a capture (or a glance) caught it.
            withTiming(1, { duration: motion.dur.fast, easing: Easing.out(Easing.cubic) }),
            withTiming(1, { duration: motion.dur.slow }),
            withTiming(0, { duration: motion.dur.slow, easing: Easing.out(Easing.cubic) }),
          ),
        );
      }, LOG_TICK_DELAY_MS);
    });
    return () => {
      off();
      if (timer) clearTimeout(timer);
    };
  }, [reduce, pulseCenter, calFlare]);
  const calMet = !pf && calTarget > 0 && Math.abs(calConsumed / calTarget - 1) <= CALORIE_BAND;
  const calFlareProps = useAnimatedProps(() => ({ opacity: calFlare.value * 0.25 }));

  const notes = maintenance
    ? maintenanceNotes(maintenance, t, (k) => formatDate(parseYmd(k), locale, { month: 'short', day: 'numeric' }))
    : null;
  // The one caveat the status word cannot carry: a trip holding the number.
  const travelNote = notes?.testID === 'maintenance-travel' ? notes : null;
  const [aboutOpen, setAboutOpen] = useState(false);

  const sentence = (pf
    ? [
        t(protMet ? 'a11y.heroPfMet' : 'a11y.heroPfLeft', {
          protein: formatNumber(protConsumed, locale),
          proteinTarget: formatNumber(protGoal, locale),
          n: formatNumber(protRemaining, locale),
        }),
        pf.proteinFloor == null
          ? null
          : toFloor != null
            ? t('a11y.heroPfToFloor', { n: formatNumber(toFloor, locale), floor: formatNumber(pf.proteinFloor, locale) })
            : t('a11y.heroPfFloor', { floor: formatNumber(pf.proteinFloor, locale) }),
        t(oneNumber ? 'a11y.heroPfKcalOne' : 'a11y.heroPfKcal', {
          kcal: formatNumber(calConsumed, locale),
          min: formatNumber(displayKcalRange(pf).min, locale),
          max: formatNumber(displayKcalRange(pf).max, locale),
        }),
        t('a11y.heroMacros', { carbs: formatNumber(carbs, locale), fat: formatNumber(fat, locale) }),
      ]
    : [
        t(over ? 'a11y.heroOver' : 'a11y.heroLeft', {
          kcal: formatNumber(calConsumed, locale),
          kcalTarget: formatNumber(calTarget, locale),
          n: formatNumber(Math.abs(calRemaining), locale),
          protein: formatNumber(protConsumed, locale),
          proteinTarget: formatNumber(protTarget, locale),
        }),
        // The check is hidden with the legend; the sentence says it.
        protMet ? t('a11y.heroProteinMet') : null,
        t('a11y.heroMacros', { carbs: formatNumber(carbs, locale), fat: formatNumber(fat, locale) }),
      ]
  )
    .filter(Boolean)
    .join(', ');

  return (
    <View style={styles.panel} testID="hero-rings">
      {/* One announcement for the whole ring element (S18-5). `CountUpText` is
          a TextInput under the hood and VoiceOver reads it as an edit box; the
          SVG arcs say nothing at all. So the wrap is the accessible node with
          the sentence, and everything inside it is hidden from the tree. */}
      {/* The remaining/over figure is the ring's headline — the big number in
          its centre — so the spoken sentence carries it too. It used to read
          only "1,200 of 2,000 kcal" and leave the subtraction to the listener.
          Carbs and fat ride on the end, so the legend and the chips below can
          be hidden: they said the same numbers again, one swipe at a time. */}
      {/* A button when Today gives it somewhere to go: tapping the rings
          explains them (Today re-score — on Apple Fitness the rings drill in;
          here they did nothing). Same node, same sentence, plus a hint. */}
      <PressScale
        style={styles.ringWrap}
        scaleTo={0.98}
        ripple={false}
        onPress={onPress}
        accessible
        accessibilityRole={onPress ? 'button' : undefined}
        accessibilityLabel={sentence}
        accessibilityHint={onPress ? t('today.heroHint') : undefined}
        importantForAccessibility="no-hide-descendants"
        testID="hero-rings-open"
      >
        <Svg width={SIZE} height={SIZE}>
          {/* The ring keeps its colour past the target. Red there was a verdict
              (UX_AUDIT "Adherence-neutral colors"): eating over a number is
              information, not a failure, and the "kcal over" caption in the
              centre already states the fact without grading it. */}
          <AnimatedCircle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={OUTER_R}
            stroke={colors.ring}
            strokeWidth={OUTER_STROKE + 10}
            fill="none"
            animatedProps={calFlareProps}
          />
          <Ring
            r={OUTER_R}
            stroke={OUTER_STROKE}
            trackColor={ringTrack(colors.ring, panelFill)}
            color={colors.ring}
            progress={pf ? (pf.kcalMax ? calConsumed / pf.kcalMax : 0) : calTarget ? calConsumed / calTarget : 0}
            delay={100}
          />
          <AnimatedCircle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={INNER_R}
            stroke={colors.protein}
            strokeWidth={INNER_STROKE + 10}
            fill="none"
            animatedProps={flareProps}
          />
          <Ring
            r={INNER_R}
            stroke={INNER_STROKE}
            trackColor={ringTrack(colors.protein, panelFill)}
            color={colors.protein}
            progress={protGoal ? protConsumed / protGoal : 0}
            delay={280}
          />
        </Svg>
        {/* Clamped to the inner ring's clear width (`CENTER_MAX_W`), and both
            lines capped below the app's 1.4 default: at the largest text
            sizes the number and its caption ran out over the ring. The
            caption fits the narrower chord below the number
            (`CAPTION_MAX_W`): it wraps to two lines first, then shrinks,
            never under 11pt. */}
        <View style={[styles.center, { pointerEvents: 'none' }]}>
          <Animated.View style={[styles.centerInner, centerStyle]} testID="hero-center">
            <CountUpText
              value={pf ? (protMet ? Math.round(protConsumed) : protRemaining) : Math.abs(calRemaining)}
              style={styles.centerValue}
              // Fits the ring's clear width (S25 r8 TODAY-1: "2,32" for 2,328).
              fitWidth={CENTER_MAX_W}
              // The ring button's sentence says it (S25 r17 TB-1).
              hidden
              testID="hero-kcal"
              // 1.3, not 1.2 (S25 r10, Apple's audit: Dynamic Type "partially
              // unsupported"): `fitWidth` already shrinks a number that would
              // overrun the ring, so the cap no longer has to.
              maxFontSizeMultiplier={1.3}
            />
            <Text
              style={styles.centerCaption}
              maxFontSizeMultiplier={CAPTION_MAX_FONT_SCALE}
              numberOfLines={2}
              adjustsFontSizeToFit
              minimumFontScale={CAPTION_MIN_SCALE}
              testID="hero-center-caption"
            >
              {pf ? t(protMet ? 'today.pf.met' : toFloor != null ? 'today.pf.toTarget' : 'today.pf.left') :`${t('today.kcal')} ${over ? t('today.over') : t('today.left')}`}
            </Text>
          </Animated.View>
        </View>
      </PressScale>

      {/* Share sits on the thing it shares (Today re-score): it was a third
          header icon, which held all three to 38dp. The panel's corner is
          clear of the outer ring at every width — the ring is a 236dp circle
          centred in the panel, and even on a 320dp phone its arc (flare included)
          stays ~5dp clear of this button's nearest corner at 44pt. Android's
          48dp square (S21) just meets the flare's outer edge at 320dp — the
          flare, for half a second, never the ring itself. */}
      {onShare ? (
        <TouchableOpacity
          onPress={onShare}
          disabled={sharing}
          style={styles.shareBtn}
          testID="share-progress"
          accessibilityRole="button"
          accessibilityLabel={t('today.shareA11y')}
          accessibilityState={{ busy: sharing }}
          accessibilityShowsLargeContentViewer
          accessibilityLargeContentTitle={t('today.shareA11y')}
        >
          <Ionicons name="share-outline" size={20} color={colors.heroMuted} />
        </TouchableOpacity>
      ) : null}

      {/* Hidden from the reader — the ring's sentence above already says all
          of it (review A5). Wraps rather than overflowing the panel, and
          stacks from 1.35× text (review #6). */}
      <View
        style={[styles.legendRow, stackLegend && styles.legendStacked]}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        testID="hero-legend"
      >
        <View style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: colors.ring }]} />
          <Text
            style={styles.legendText}
            maxFontSizeMultiplier={LEGEND_LINE_MAX_FONT_SCALE}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={LEGEND_MIN_FIT}
            testID="hero-legend-kcal"
          >
            {pf && !oneNumber
              ? t('today.pf.kcalRange', { kcal: formatNumber(calConsumed, locale), min: formatNumber(displayKcalRange(pf).min, locale), max: formatNumber(displayKcalRange(pf).max, locale) })
              : // "of", as a past day writes the same fraction (S25 r6 TL-9);
                // "target" named (S25 r12 TODAY-2), so the line cannot be read
                // as a second maintenance figure.
                t('today.ofKcalTarget', { n: formatNumber(calConsumed, locale), target: formatNumber(pf ? pf.kcalMax : calTarget, locale) })}
          </Text>
          {calMet ? (
            <Animated.View style={calCheckStyle} testID="hero-kcal-met">
              <Ionicons name="checkmark-circle" size={15} color={colors.ring} />
            </Animated.View>
          ) : null}
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: colors.protein }]} />
          <Text
            style={styles.legendText}
            maxFontSizeMultiplier={LEGEND_LINE_MAX_FONT_SCALE}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={LEGEND_MIN_FIT}
            testID="hero-legend-protein"
          >
            {/* Under the minimum: the distance to it and what it is (UX r1
                ignia-t-today-01-U-HIER-3-1): "· 50 g to target" here repeated the
                centre's "50 g protein to target" (S25 r15 N12 named both). */}
            {toFloor != null && pf?.proteinFloor != null
              ? t('today.pf.toFloor', { floor: formatNumber(toFloor, locale), min: formatNumber(pf.proteinFloor, locale) })
              : t('today.ofProtein', { n: formatNumber(protConsumed, locale), target: g(protGoal) })}
            {pf?.proteinFloor != null && !protMet && toFloor == null
              ? t('today.pf.floorMet', { floor: formatNumber(pf.proteinFloor, locale) })
              : ''}
            {/* What is left, as the day screen says it (S25 r5 TODAY-1):
                "115 / 145 g" left the subtraction to the reader. */}
            {!pf && !protMet && protGoal > 0 ? (
              <Text style={styles.legendLeft} testID="hero-protein-left">
                {` · ${t('today.proteinLeftShort', { n: formatNumber(Math.round(protGoal - protConsumed), locale) })}`}
              </Text>
            ) : null}
          </Text>
          {protMet ? (
            <Animated.View style={protCheckStyle} testID="hero-protein-met">
              <Ionicons name="checkmark-circle" size={15} color={colors.protein} />
            </Animated.View>
          ) : null}
        </View>
      </View>

      {/* Hidden for the same reason as the legend: carbs and fat are the last
          clause of the ring's sentence. "40 g", spaced, like every other
          gram figure in the app (review V3). */}
      <View
        style={styles.macroRow}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      >
        <Text style={styles.macroChip} maxFontSizeMultiplier={LEGEND_MAX_FONT_SCALE}>
          <Text style={{ color: colors.carbs }}>●</Text> {t('today.carbs')} {g(carbs)}
        </Text>
        <Text style={styles.macroChip} maxFontSizeMultiplier={LEGEND_MAX_FONT_SCALE}>
          <Text style={{ color: colors.fat }}>●</Text> {t('today.fat')} {g(fat)}
        </Text>
      </View>

      {/* Why this hero reads differently today (protein first): one muted
          line, the plan's own words when a plan turned it on. */}
      {pf?.weeklyAvgMax != null && weekAvg ? (
        <Text style={styles.pfNote} testID="hero-weekly-avg" maxFontSizeMultiplier={LEGEND_MAX_FONT_SCALE}>
          {t('today.pf.weeklyAvg', {
            days: formatNumber(weekAvg.days, locale),
            n: formatNumber(weekAvg.avg, locale),
            guide: formatNumber(pf.weeklyAvgMax, locale),
          })}
        </Text>
      ) : null}
      {pf ? (
        <Text style={styles.pfNote} testID="hero-protein-first" maxFontSizeMultiplier={LEGEND_MAX_FONT_SCALE}>
          {pf.note
            ? planNoteText(pf.note, maintenance ? withUnit(formatNumber(maintenance.maintenance, locale), t('today.kcal')) : null)
            : t('today.pf.note')}
        </Text>
      ) : null}

      {/* Before measured mode opens there is no maintenance line, and until
          2026-09-10 the footer was simply absent — so a day-0 user saw a ring
          and a formula target with nothing saying that logging 14 days is what
          turns the formula into THEIR number. This is that sentence, in the
          slot the maintenance line will take over: a state readout (asks for
          nothing, cannot be dismissed), never a Nudge. `progress` and
          `maintenance` are mutually exclusive by construction in core. */}
      {progress && !maintenance && !hideStatusLine ? (
        <View style={styles.maintenanceFooter} testID="measure-progress">
          {/* The complete-day rule (2026-10-24) left days out: the count is
              COMPLETE days, and the line says so in place of a maintenance
              number — "9 of 14 logged days" would read as if the rest were
              never logged at all. */}
          <Text
            style={styles.maintenanceLabel}
            maxFontSizeMultiplier={HERO_SECONDARY_MAX_SCALE}
            testID={progress.notEnoughCompleteDays ? 'maintenance-incomplete' : undefined}
          >
            {progress.notEnoughCompleteDays
              ? t('today.maintenanceIncomplete', { n: progress.loggedDays, needed: progress.neededDays })
              : t('today.measureProgress', { n: progress.loggedDays, needed: progress.neededDays })}
          </Text>
          {/* Announced as a progress bar WITH its value; a bare role reads as
              an empty, unnamed control. The sentence above carries the count. */}
          <View
            style={styles.progressTrack}
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={t('a11y.measureBar')}
            accessibilityValue={{ min: 0, max: progress.neededDays, now: progress.loggedDays }}
          >
            <View style={[styles.progressFill, { width: `${Math.round(progress.fraction * 100)}%` }]} />
          </View>
          <Text style={styles.maintenanceCaveat} testID="measure-progress-next" maxFontSizeMultiplier={HERO_SECONDARY_MAX_SCALE}>
            {progress.notEnoughCompleteDays && progress.daysToGo > 0
              ? t('today.maintenanceIncompleteHint')
              : progress.daysToGo > 0
                ? plural(t, locale, 'today.measureNext', progress.daysToGo)
                : plural(t, locale, 'today.measureWeighIns', progress.weighInsToGo)}
          </Text>
          {soFar ? (
            <Text
              style={styles.maintenanceCaveat}
              testID="measure-so-far"
              maxFontSizeMultiplier={HERO_SECONDARY_MAX_SCALE}
              accessibilityLabel={soFarText(t, locale, soFar, true)}
            >
              {soFarText(t, locale, soFar, false)}
            </Text>
          ) : null}
        </View>
      ) : null}

      {/* Maintenance sits INSIDE the panel, under a hairline — it is a second
          reading of the same day, not a separate concern. Two short lines
          (S25 TODAY-2/TODAY-4): the number, then its status and an ⓘ. The
          "1,267 under it so far today" gap is gone — it was a second
          "remaining" figure beside the ring's own "867 left", and two
          different remainders on one panel read as a contradiction. The range
          and every caveat sit behind the ⓘ. */}
      {maintenance && !hideStatusLine ? (
        <View style={styles.maintenanceFooter} testID="maintenance-line">
          {/* The unit written after the number ("2,665 kcal"), and spoken as
              a word, since "kcal" is read letter by letter. */}
          <Text
            style={styles.maintenanceLabel}
            maxFontSizeMultiplier={HERO_SECONDARY_MAX_SCALE}
            accessibilityLabel={`${t('today.maintenance')} ${t('entry.caloriesA11y', { n: formatNumber(maintenance.maintenance, locale) })}`}
          >
            {t('today.maintenance')}{' '}
            <Text style={styles.maintenanceValue}>
              {withUnit(formatNumber(maintenance.maintenance, locale), t('today.kcal'))}
            </Text>
          </Text>
          {/* The status is core's `maintenanceStatus` — the same word Trends'
              badge prints for the same number (S25 TODAY-1). A trip that holds
              the number says so instead: it is WHY the number is not moving. */}
          <View style={styles.caveatRow}>
            <Text
              style={[styles.maintenanceCaveat, styles.caveatText]}
              testID={travelNote ? travelNote.testID : 'maintenance-status'}
              maxFontSizeMultiplier={HERO_SECONDARY_MAX_SCALE}
            >
              {travelNote ? travelNote.short : maintenanceStatusText(maintenance, t)}
            </Text>
            <TouchableOpacity
              onPress={() => {
                haptics.tap();
                setAboutOpen(true);
              }}
              style={styles.infoBtn}
              accessibilityRole="button"
              accessibilityLabel={t('today.maintenanceAboutA11y')}
              testID="maintenance-info"
            >
              <Ionicons name="information-circle-outline" size={18} color={colors.heroMuted} />
            </TouchableOpacity>
          </View>
        </View>
      ) : null}

      {maintenance ? (
        <BottomSheet native detents="fit" visible={aboutOpen} onClose={() => setAboutOpen(false)}>
          <Text style={styles.aboutTitle} accessibilityRole="header" testID="maintenance-about-title">
            {t('today.maintenanceAboutTitle')}
          </Text>
          <ScrollView nestedScrollEnabled style={styles.aboutScroll} contentContainerStyle={styles.aboutBody}>
            <Text style={styles.aboutText}>{t('numbers.glossary.maintenanceBody')}</Text>
            {/* The range and the days behind it (`maintenance-display.ts`). */}
            {maintenance.validDays != null ? (
              <Text style={[styles.aboutText, styles.aboutNoteText]} testID="maintenance-range">
                {maintenance.range
                  ? t('today.maintenanceRange', {
                      low: formatNumber(maintenance.range.low, locale),
                      high: formatNumber(maintenance.range.high, locale),
                      n: maintenance.validDays,
                    })
                  : t('today.maintenanceValidDays', { n: maintenance.validDays })}
              </Text>
            ) : null}
            {(notes?.full ?? []).map((line) => (
              <View key={line} style={styles.aboutNote}>
                <Ionicons name="ellipse" size={6} color={colors.muted} style={styles.aboutBullet} />
                <Text style={[styles.aboutText, styles.aboutNoteText]}>{line}</Text>
              </View>
            ))}
          </ScrollView>
        </BottomSheet>
      ) : null}
    </View>
  );
}

/**
 * The hero's shape with nothing in it — two empty tracks on the panel — for a
 * cold start with no cache. Not `HeroRings` at zero: that would print
 * "0 kcal left" for a target nobody has loaded yet, which is a wrong number,
 * not a placeholder.
 */
export function HeroRingsSkeleton() {
  const t = useT();
  const styles = useThemedStyles(createStyles);
  const { colors, scheme } = useTheme();
  const panelFill = heroPanelFill({ colors, scheme });
  // The same tinted tracks as the live hero, so the first real frame fills
  // these rings rather than recolouring them.
  return (
    <View
      style={styles.panel}
      testID="hero-skeleton"
      accessible
      accessibilityLabel={t('a11y.loadingToday')}
      accessibilityState={{ busy: true }}
    >
      <Svg width={SIZE} height={SIZE}>
        <Circle cx={SIZE / 2} cy={SIZE / 2} r={OUTER_R} stroke={ringTrack(colors.ring, panelFill)} strokeWidth={OUTER_STROKE} fill="none" />
        <Circle cx={SIZE / 2} cy={SIZE / 2} r={INNER_R} stroke={ringTrack(colors.protein, panelFill)} strokeWidth={INNER_STROKE} fill="none" />
      </Svg>
    </View>
  );
}

function createStyles({ colors, shadow, scheme }: Theme) {
  return StyleSheet.create({
    maintenanceFooter: {
      alignSelf: 'stretch',
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.heroTrack,
      paddingTop: space.sm,
      alignItems: 'center',
      gap: 2,
    },
    maintenanceLabel: { fontSize: font.small, color: colors.heroMuted, textAlign: 'center' },
    // Quieter than the target line above (S25 r12 TODAY-2): a second reading,
    // not a second goal. Regular weight (S25 r13 TODAY-1): bold made it one.
    maintenanceValue: { color: colors.heroText },
    maintenanceCaveat: { fontSize: font.tiny, color: colors.heroMuted, textAlign: 'center' },
    // The short caveat and its ⓘ, centred as one line. The button is a full
    // platform target whose extra height is taken back by negative margins,
    // so the footer is no taller than one line of text plus the panel's own
    // padding — its reach falls into that padding, inside the panel.
    caveatRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', alignSelf: 'stretch' },
    caveatText: { flexShrink: 1 },
    infoBtn: {
      width: TARGET,
      height: TARGET,
      marginVertical: -(TARGET - 20) / 2,
      marginRight: -(TARGET - 18) / 2,
      alignItems: 'center',
      justifyContent: 'center',
    },
    aboutTitle: { fontSize: font.h2, fontWeight: '800', color: colors.ink, marginBottom: space.sm },
    aboutScroll: { maxHeight: 420 },
    aboutBody: { gap: space.md, paddingBottom: space.md },
    aboutText: { fontSize: font.small, color: colors.muted, lineHeight: 19 },
    aboutNote: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
    aboutBullet: { marginTop: 7 },
    aboutNoteText: { flex: 1, color: colors.ink },
    // The measured-burn progress track: the ring's own track colour under a
    // fill in the hero's text colour, so it reads as part of the panel rather
    // than as a control. Width, not a percentage label — the label above
    // already carries the count.
    progressTrack: {
      alignSelf: 'stretch',
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.heroTrack,
      marginVertical: space.xs,
      overflow: 'hidden',
    },
    progressFill: { height: '100%', borderRadius: 2, backgroundColor: colors.heroText },
    panel: {
      backgroundColor: heroPanelFill({ colors, scheme }),
      borderRadius: radius.xl,
      // Tighter by ~28pt (S25 r3 TODAY-1): the first meal row sat under the
      // tab bar on a 6.1" phone.
      paddingTop: space.lg,
      paddingBottom: space.md,
      paddingHorizontal: space.lg,
      alignItems: 'center',
      gap: space.md,
      ...shadow.e2,
      // The panel is the same near-black in both themes, which on the dark
      // canvas measured 1.02:1 — the hero had no edge at all, and the shadow
      // that defines it in light mode is invisible on near-black. A hairline
      // of 6% white (review V1) still read as no edge (S25 DK-4): `heroEdge`,
      // 1.7:1 on the canvas — the panel's own colour in light.
      ...(scheme === 'dark' ? { borderWidth: 1, borderColor: colors.heroEdge } : null),
    },
    ringWrap: { width: SIZE, height: SIZE },
    // A platform-target square (44pt iOS, 48dp Android) in the panel's
    // top-right corner, over the hero's own padding — see the render for why
    // the ring never reaches it.
    shareBtn: {
      position: 'absolute',
      top: space.xs,
      right: space.xs,
      width: TARGET,
      height: TARGET,
      alignItems: 'center',
      justifyContent: 'center',
    },
    center: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      alignItems: 'center',
      justifyContent: 'center',
    },
    centerInner: { maxWidth: CENTER_MAX_W, alignItems: 'center' },
    centerValue: { fontFamily: type.display, fontSize: font.hero, color: colors.heroText },
    centerCaption: {
      fontSize: font.small,
      // No fixed line height on iOS: with `adjustsFontSizeToFit` it drew
      // "kcal left" at 4pt on cold launches (2026-12-18, iPhone 16 Pro Max).
      // Fabric's iOS fit shrinks only the FONT, never a fixed line height, so
      // when Yoga's float rounding hands the box 16.99998pt for a 17pt line
      // (measured: y 62.333 in the hero centre) no size fits and it falls to
      // its hard 4pt clamp. The font's own line height shrinks with the font,
      // so a hair-short box costs a hair of size. Android's fit is a different
      // implementation and keeps the 17.
      ...(Platform.OS === 'android' ? { lineHeight: 17 } : null),
      color: colors.heroMuted,
      marginTop: 2,
      textAlign: 'center',
      maxWidth: CAPTION_MAX_W,
    },
    legendRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'center',
      alignItems: 'center',
      columnGap: space.xl,
      rowGap: space.xs,
    },
    legendStacked: { flexDirection: 'column', alignItems: 'flex-start' },
    // One unit each: the row wraps whole entries, never the words inside one.
    legendItem: { flexDirection: 'row', alignItems: 'center', gap: space.xs, maxWidth: '100%' },
    dot: { width: 8, height: 8, borderRadius: 4 },
    legendText: { fontSize: font.small, color: colors.heroText, fontFamily: type.heading, flexShrink: 1 },
    legendLeft: { color: colors.heroMuted },
    macroRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: space.lg, rowGap: space.xs },
    macroChip: { fontSize: font.tiny, color: colors.heroMuted },
    pfNote: { fontSize: font.tiny, color: colors.heroMuted, textAlign: 'center' },
  });
}
