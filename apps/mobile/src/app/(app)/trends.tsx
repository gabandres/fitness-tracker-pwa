import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type Href, useLocalSearchParams, useRouter, useScrollToTop } from 'expo-router';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Svg, { Line as SvgLine } from 'react-native-svg';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
} from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  type ProteinFirstView,
  type TdeeResult,
  type WeeklyBudget,
  type WeeklyInsights,
  MIN_INSIGHT_DAYS,
  PACE_WINDOW_DAYS,
  TARGET_STREAK_MIN_DAYS,
  TDEE_SERIES_MAX_DAYS,
  TDEE_SERIES_PRO_MAX_DAYS,
  activityMultiplier as activityMultiplierFor,
  balanceVerdict,
  parseYmd,
  displayKcalRange,
  homePlanOf,
  travelWeightNoteTrip,
} from '@macrolog/core';
import { HeaderAvatar } from '@/components/HeaderAvatar';
import { HeaderIconButton } from '@/components/HeaderIconButton';
import { OfflineBanner } from '@/components/OfflineBanner';
import { NumbersGlossary, glossaryPlanOf } from '@/components/NumbersGlossary';
import { SleepTrendsCard } from '@/components/SleepTrendsCard';
import { FastingTrendsCard } from '@/components/FastingTrendsCard';
import { WaterTrendsCard } from '@/components/WaterTrendsCard';
import { HungerTrendsCard } from '@/components/HungerTrendsCard';
import { Zone2TrendsCard } from '@/components/Zone2TrendsCard';
import { TravelMaintenanceCard } from '@/components/TravelMaintenanceCard';
import { WeeklyReportCard } from '@/components/WeeklyReportCard';
import { ContextMenu, CONTEXT_MENUS } from '@/components/ContextMenu';
import { Glyph } from '@/components/charts/Glyph';
import { MedianLine, useStripAudioGraph } from '@/components/charts/StripParts';
import { AccessibleChart } from '@/components/charts/AccessibleChart';
import {
  ExpenditureCard,
  ProteinTrendCard,
  RangeChips,
  TREND_RANGES,
  type TrendRange,
  WeightTrendRow,
  fitsAllRange,
  rangeDays,
  rangesFor,
} from '@/components/charts/TrendsCharts';
import { SegmentedControl } from '@/components/charts/SegmentedControl';
import { TrendsSkeleton } from '@/components/charts/TrendsSkeleton';
import { keepUnitsTogether, maintenanceBreakdown, maintenanceLine, thisWeekLine, trendsAnswer } from '@/components/charts/trend-copy';
import { TrendsAnswerCard } from '@/components/TrendsAnswerCard';
import { useAdjustableDays } from '@/components/charts/useAdjustableDays';
import { useTrends } from '@/hooks/useTrends';
import { usePersistedTab } from '@/hooks/usePersistedTab';
import { HABIT_TABS, TRENDS_HABITS_OPEN_KEY, TRENDS_HABIT_TAB_KEY, habitColor } from '@/lib/habit-identity';
import { useActivitySuggestion } from '@/lib/activity-suggestion';
import { useAuth } from '@/lib/auth';
import { maintenanceStatusText } from '@/lib/maintenance-status';
import { useSubscription, PRO_ENABLED } from '@/lib/subscription';
import { type I18nKey, type Locale, type TFn, useLocale, useT } from '@/i18n';
import { plural } from '@/i18n/grammar';
import * as haptics from '@/lib/haptics';
import { announce } from '@/lib/a11y';
import { CountUpText, enterUp, PressScale, usePulse } from '@/lib/motion';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { contentColumn, font, radius, space, TARGET, type } from '@/theme';
import { formatDate, formatDayRange, formatNumber } from '@/lib/date-format';
import { CompositionLine, RecompCard } from '@/components/CompositionCards';
import { StepsTrendCard } from '@/components/StepsTrendCard';
import { useUnitSystem } from '@/lib/use-unit-system';
import { useCountViewPerFocus } from '@/hooks/useCountViewPerFocus';
import { tabTailBand } from '@/lib/glass';
import { ACCESSIBILITY_FONT_SCALE, HERO_TEXT_MAX_SCALE, useLargeTitle, useStacked } from '@/lib/font-scale';
import { Touchable } from '@/components/Touchable';
import { AdaptiveRow } from '@/components/AdaptiveRow';

function dayLabel(dateKey: string | undefined, locale: Locale): string {
  // A missing day reads as a dash, never as "Invalid Date".
  if (!dateKey) return '—';
  return formatDate(parseYmd(dateKey), locale, { weekday: 'short', month: 'short', day: 'numeric' });
}

function weekdayShort(dateKey: string, locale: Locale): string {
  return formatDate(parseYmd(dateKey), locale, { weekday: 'short' });
}

const WEEKDAY_SHORT: Intl.DateTimeFormatOptions = { weekday: 'short' };

/** Every range on this screen through the one formatter (S25 r7 TR-10). */
function dayRange(fromKey: string, toKey: string, locale: Locale, options?: Intl.DateTimeFormatOptions): string {
  return formatDayRange(parseYmd(fromKey), parseYmd(toKey), locale, options);
}

/** Scroll distance over which the header's bottom hairline fades in. */
const HEADER_EDGE_FADE = 12;

/** The maintenance numeral is 52 pt; at 1.4× it is 73 pt, which "2,450 kcal"
 *  still fits a phone's hero at. Uncapped, the unit alone reached ~70 pt at
 *  the largest accessibility size and pushed the row past the panel. */
const HERO_MAX_SCALE = 1.4;
/** Axis numerals and day letters are glyphs in a fixed-size chart, not prose —
 *  they scale, but only this far, or they overrun the columns they name. */
const CHART_TEXT_MAX_SCALE = 1.3;
/** The weekly budget's bar track height; the target line sits 70% up it. */
const BAR_TRACK_H = 64;

// seed/formula both read as "Estimate" to the user; measured is "Adaptive".
/** Bucket → the label the activity-correction card names it by (shared with
 *  the Refine Targets picker, so both surfaces say the same word). */
const TDEE_MODE: Record<TdeeResult['source'], { badgeKey: I18nKey; hintKey: I18nKey }> = {
  measured: { badgeKey: 'trends.measured', hintKey: 'trends.measuredHint' },
  formula: { badgeKey: 'trends.estimate', hintKey: 'trends.formulaHint' },
  seed: { badgeKey: 'trends.estimate', hintKey: 'trends.seedHint' },
};

/** Remount boundary for Retry — see Today for why a `key` bump is the
 *  mechanism (the feed hooks expose no reload; UX_AUDIT S18-7). Pull-to-
 *  refresh is NOT a remount any more (review S20): a remount replayed every
 *  entry animation and threw away the scroll position, for listeners that are
 *  live anyway. It re-fetches the older rows and re-runs the replay instead —
 *  the only two things on this screen that are not already live. */
export default function Trends() {
  const [attempt, setAttempt] = useState(0);
  return <TrendsScreen key={attempt} onRetry={() => setAttempt((a) => a + 1)} />;
}

function TrendsScreen({ onRetry }: { onRetry: () => void }) {
  const [glossaryOpen, setGlossaryOpen] = useState(false);
  // The hero's method lines — the arithmetic, the smoothing note, logging
  // completeness, ignored weigh-ins — sit behind one disclosure (UX_AUDIT
  // S24-5): the number and its range are the answer, the rest is how it was
  // reached. States that ask something of the user (not enough complete days,
  // travel, holding, days to go) are never hidden.
  const [methodOpen, setMethodOpen] = useState(false);
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createStyles);
  const { colors, scheme } = useTheme();
  // Header wraps at accessibility sizes (`lib/font-scale.ts`, S21).
  const largeTitle = useLargeTitle();
  const stacked = useStacked();
  // From AX1 the hero's badge wraps, and a capsule's round ends left its first
  // and last lines outside it (UX r3 ignia-t-trends-P-IOS-01-1): the Train
  // chips' rule, a square-cornered block.
  const blockBadge = useStacked(ACCESSIBILITY_FONT_SCALE);
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const { isPro } = useSubscription();
  // The chart cap: `CHART_HISTORY_DAYS_FREE` says "Pro sees all-time", and v1
  // forces `isPro` true — yet every chart stopped at 90 days, so 3M and All
  // were usually the same chart while Body offered 1Y (review S20). A year is
  // Body's reach.
  const cap = isPro ? TDEE_SERIES_PRO_MAX_DAYS : TDEE_SERIES_MAX_DAYS;
  // The expenditure/weight range, remembered like the panel tabs below. A
  // stored 6M/1Y under a 90-day cap falls back to 3M rather than selecting a
  // chip that is not drawn.
  const [rangeRaw, setRangeStored] = usePersistedTab('trends.range', TREND_RANGES, '1m');
  const storedRange: TrendRange = rangesFor(cap).includes(rangeRaw as TrendRange) ? (rangeRaw as TrendRange) : '3m';
  // A chip tapped THIS session is honoured as tapped; until then a young
  // account sees "All" (below).
  const [rangePicked, setRangePicked] = useState(false);
  const setRange = useCallback(
    (r: TrendRange) => {
      setRangePicked(true);
      setRangeStored(r);
    },
    [setRangeStored],
  );
  // `historyDays` is only known after the first pass; the hook clamps, so
  // asking for the cap on "All" and trimming at render is equivalent. Every
  // fixed range is ≥ a young account's "All", so asking for the stored one
  // covers both.
  const requestedDays = rangeDays(storedRange, cap, cap);
  // Pull-to-refresh: a generation number the hook re-fetches and re-replays
  // on, and the spinner holds until it reports that generation settled.
  const [refreshKey, setRefreshKey] = useState(0);
  const [pulling, setPulling] = useState(false);
  const {
    loading, error, insights, leadInsights, loggedThisWeek, proteinTarget, tdee, targetCalories, budget, budgetBasis, budgetCapBy, basalKcal,
    activityLevel, sleep, fasting, water, composition, chartKeys, weightSeries, intakeSeries,
    proteinSeries, proteinTargetSeries, proteinFloorSeries, rangeFrom, carbsSeries, fatSeries, todayKey, historyClip, insightWindow, streak, settledKey,
    expenditure, historyDays, milestones, progress, zone2, hunger, travelCheck, display, travelPeriods, proteinFirst, pace, paceBalance,
  } = useTrends(requestedDays, { maxDays: cap, refreshKey });
  // A new account opened on "1M" and saw 27 blank days of a 30-day axis (sim
  // review 2026-10-06). Under a month of history every fixed range is mostly
  // empty, so the default is the range that fits the data — "All", which is
  // what Body already does — until the user picks one.
  // Chips longer than the account's history are not offered (S25 r2 TB-9), so
  // a stored one of those reads as "All" — the same chart it would have drawn.
  const ranges = loading ? rangesFor(cap) : rangesFor(cap, historyDays);
  const range: TrendRange =
    (!rangePicked && !loading && fitsAllRange(historyDays)) || !ranges.includes(storedRange) ? 'all' : storedRange;
  // Clipped to the days the cache covers in full when the older rows could
  // not be fetched — "nothing logged" over logged days is worse than a
  // shorter chart that says why.
  const fullDays = rangeDays(range, historyDays, cap);
  // ONE window for the three charts (S25 r5 TR-6): at least the pace's own 4
  // weeks once there is a pace, so a young account's "All" reads "Last 28
  // days" on maintenance, weight and protein alike — the weight card was
  // already held there (r4 TB-3) while the other two said "Last 21 days".
  const windowDays = pace && chartKeys.length > 0 ? Math.min(chartKeys.length, Math.max(fullDays, PACE_WINDOW_DAYS)) : fullDays;
  const shownDays = historyClip ? Math.min(windowDays, historyClip.days) : windowDays;
  useEffect(() => {
    if (!pulling || settledKey !== refreshKey) return;
    setPulling(false);
    // A screen reader heard nothing when the spinner went away.
    announce(t('trends.refreshed'));
  }, [pulling, settledKey, refreshKey, t]);
  const onPullRefresh = useCallback(() => {
    setPulling(true);
    setRefreshKey((k) => k + 1);
  }, []);
  const compUnits = useUnitSystem();
  // One `composition_view` per Trends focus in which the composition line is
  // actually on screen (ADR-0043) — the number that says whether anyone reads
  // it before the flag goes past the owner. Nothing is counted for anyone else.
  useCountViewPerFocus('composition_view', !loading && composition.enabled && composition.composition != null);
  // A Today habit chip lands here with `?habits=<nonce>` — scroll the strip
  // into view so the user sees what they tapped for instead of the hero
  // (UX_AUDIT S16-6). A nonce, not a flag: expo-router keeps a visited Trends
  // MOUNTED and `router.replace` re-focuses the live instance, so only a
  // changing value re-fires (the same contract as Today's `openAdd`).
  const scrollRef = useRef<ScrollView>(null);
  // Re-tapping the focused Trends tab scrolls back to the top, and the fixed
  // header gets the scroll-edge hairline Today has — the cue a native large-
  // title bar gives when content passes under it (re-score 3, P2), on the UI
  // thread so the scroll never round-trips through JS.
  useScrollToTop(scrollRef);
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });
  const headerEdge = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [0, HEADER_EDGE_FADE], [0, 1], Extrapolation.CLAMP),
  }));
  const habitsY = useRef(0);
  const pendingHabitsScroll = useRef<string | null>(null);
  const { habits: habitsNonce } = useLocalSearchParams<{ habits?: string }>();
  const insets = useSafeAreaInsets();
  // Sleep, water and fasting share ONE section at the foot of the screen,
  // collapsed by default (UX r3 ignia-t-trends-M-LEN-2-1, owner decision:
  // Trends in about two screens). Open or closed is remembered per device,
  // the same AsyncStorage cache as the strip's face and the range.
  const [habitsOpenRaw, setHabitsOpenRaw] = usePersistedTab(TRENDS_HABITS_OPEN_KEY, HABITS_OPEN_STATES, 'closed');
  const habitsOpen = habitsOpenRaw === 'open';
  // Two-sided handshake, because the two arrival orders are both real
  // (device-found 2026-08-31: a rAF-next-frame version scrolled to y=0 on a
  // fresh mount — the param lands while `loading` still shows the spinner, so
  // no ScrollView exists and no layout has happened):
  //  - LIVE instance: the effect fires with the layout already measured → go.
  //  - FRESH mount: park the nonce; the panel's onLayout completes it.
  // Reduce Motion jumps instead of gliding — a long programmatic scroll is
  // exactly the kind of large movement the setting exists to stop.
  //  - CLOSED section (UX r3): the chip opens it, and the opened body's
  //    onLayout completes the scroll once the cards have height, since a
  //    scroll to the foot of a still-short page clamps short of the section.
  const handledHabitsNonce = useRef<string | null>(null);
  useEffect(() => {
    if (!habitsNonce || handledHabitsNonce.current === habitsNonce) return;
    handledHabitsNonce.current = habitsNonce;
    pendingHabitsScroll.current = habitsNonce;
    if (!habitsOpen) {
      setHabitsOpenRaw('open');
      return;
    }
    if (habitsY.current > 0 && scrollRef.current) {
      scrollRef.current.scrollTo({ y: habitsY.current, animated: !reduceMotion });
      pendingHabitsScroll.current = null;
    }
  }, [habitsNonce, habitsOpen, reduceMotion, setHabitsOpenRaw]);
  function finishHabitsScroll() {
    if (habitsOpen && pendingHabitsScroll.current && habitsY.current > 0) {
      scrollRef.current?.scrollTo({ y: habitsY.current, animated: !reduceMotion });
      pendingHabitsScroll.current = null;
    }
  }
  function onHabitsLayout(y: number) {
    habitsY.current = y;
    finishHabitsScroll();
  }
  // The habits strip's face, remembered per device in AsyncStorage — a cache,
  // not a setting (no profile field, so no `firestore.rules` change; ADR-0034).
  // `HABIT_TABS` — the full list, not the faces present right now — is what the
  // stored value is validated against, deliberately. A tab you were on last week
  // whose card has since gone quiet is still a *valid preference*; forgetting it
  // because today's data is thin would silently move you every time a card came
  // and went. Presence is handled at the render site instead, by `activeHabit`.
  // The key and tab list live in `lib/habit-identity` because the Today
  // shortcut writes this same key (`setPersistedTab`) to land on a face.
  const [habitTab, setHabitTab] = usePersistedTab(TRENDS_HABIT_TAB_KEY, HABIT_TABS, 'sleep');
  // Which habit faces actually have a card right now, in a fixed order so the
  // strip does not reshuffle under the user's thumb as data arrives.
  const habitFaces = useMemo(
    () =>
      HABIT_TABS.filter((k) =>
        (k === 'sleep' ? sleep.kind : k === 'fasting' ? fasting.kind : water.kind) === 'card',
      ),
    [sleep.kind, fasting.kind, water.kind],
  );
  // The stored tab may name a face that has no card today — and `usePersistedTab`
  // keeps a module-level memo, so it cannot re-validate on its own once seeded.
  // Falling back to the first present face is what stops the panel rendering an
  // empty body under a strip that does not contain the active key.
  const activeHabit = habitFaces.includes(habitTab as (typeof HABIT_TABS)[number])
    ? habitTab
    : habitFaces[0];
  const { user, profile } = useAuth();
  const tripNote = useMemo(() => (todayKey ? travelWeightNoteTrip(todayKey, travelPeriods ?? []) : null), [todayKey, travelPeriods]);
  // The home plan's own name for the Trends sentence (S25 r18 V17-1).
  const planLabel = useMemo(() => homePlanOf(profile as { homePlan?: unknown } | null)?.label ?? undefined, [profile]);
  const mode = TDEE_MODE[tdee.source];
  // The complete-day rule left this account short of 14 complete days
  // (2026-10-24): the hero says that INSTEAD of a number. The formula figure
  // the target falls back to is not this user's maintenance, and printing it
  // in the hero's 52 pt numeral would read as one.
  const incomplete = tdee.source !== 'measured' ? (tdee.notEnoughCompleteDays ?? null) : null;
  // Ends on the hero's own figure (S25 r5 TR-1): the smoothed one when the
  // hero shows it.
  const heroKcal = display?.displayed ?? tdee.trueTdee;
  const breakdown = useMemo(
    () => maintenanceBreakdown(tdee, paceBalance ?? null, heroKcal, compUnits, t, locale),
    [tdee, paceBalance, heroKcal, compUnits, t, locale],
  );

  // The range's own days (S25 r25 V23-3): a trip's or a plan's range set
  // against a 4-week average mostly from before it. The finished days from
  // its first day (today's running total left out), at most the 4 weeks.
  const rangeSince = useMemo(() => {
    if (!rangeFrom) return null;
    const end = chartKeys.lastIndexOf(todayKey);
    const start = chartKeys.indexOf(rangeFrom);
    if (start < 0 || end < 0) return null;
    const vals = intakeSeries.slice(Math.max(start, end - 28), end).filter((v): v is number => v != null && v > 0);
    return { from: rangeFrom, avgCalories: vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : null };
  }, [rangeFrom, chartKeys, todayKey, intakeSeries]);

  // The answer before the method (UX_AUDIT S24-5): which way the weight is
  // going and how the eating compares with the target, or — below the insight
  // gate — the two things that produce that sentence.
  const answer = useMemo(
    () =>
      trendsAnswer({
        insights,
        leadInsights,
        loggedThisWeek,
        todayLogged: (intakeSeries[chartKeys.indexOf(todayKey)] ?? 0) > 0,
        weighIns: weightSeries.reduce((n, p) => (p.scale != null && !p.onTrip ? n + 1 : n), 0),
        hasTarget: targetCalories > 0,
        proteinFirst,
        planLabel,
        usualProteinTarget: proteinTarget,
        rangeSince,
        unitSystem: compUnits,
        t,
        locale,
      }),
    [insights, leadInsights, loggedThisWeek, intakeSeries, chartKeys, todayKey, weightSeries, targetCalories, proteinFirst, planLabel, proteinTarget, rangeSince, compUnits, t, locale],
  );
  // This week, in one sentence under the answer (UX r2 U-WALK-3-1): the
  // budget's Monday-start week, its finished days against the same daily
  // figure the budget card uses.
  const weekLine = useMemo(() => thisWeekLine(budget, budgetBasis, t, locale), [budget, budgetBasis, t, locale]);
  // Whether the answer card draws its "Ask the Coach about this" (its one
  // action once the weight direction is known) — mirrors `TrendsAnswerCard`.
  const answerHasCoach = answer.kind === 'sentence' && !answer.needsWeighIns && (answer.weight != null || answer.eating != null);

  // Activity-level correction.
  //
  // Historically pre-measured ONLY: in measured mode energy balance already
  // contains every training calorie, so folding activity in would double-count
  // it (`docs/activity-informed-tdee-spec.md`).
  //
  // **That reasoning expired on 2026-08-19.** `measuredConfidence` now blends a
  // thin measured estimate toward the Mifflin x activity anchor, so the bucket
  // moves the number for measured-mode users too — and this card, the only
  // surface that corrects the bucket, is hidden from exactly them. It is not a
  // double-count: the anchor SUBSTITUTES for measurement in proportion to how
  // little of it there is, rather than being added to it.
  //
  // It was held behind a dark flag while the suggestion was worse than the
  // setting it replaced (-17.9% against a 2,385 benchmark, versus +6.1% for
  // the stored bucket). The continuous multiplier fixed that: the stored value
  // is now 1.40 (-4.2%) and the label names that value rather than the raw
  // one, so the card says "light" and produces a target consistent with it.
  const { suggestion, guidance, decline, evidence } = useActivitySuggestion({
    uid: user?.uid,
    basalKcal,
    currentBucket: activityLevel,
    // Measured mode INCLUDED since 2026-08-20. The old exclusion was right
    // while the bucket did not touch measured targets; `measuredConfidence`
    // made it touch them, so hiding the only corrective surface from measured
    // users became the bug rather than the safeguard.
    enabled: activityLevel != null,
  });

  /**
   * The daily burn the card promises, computed from the SAME clamped
   * multiplier the accept flow would store — so the number shown and the
   * number saved cannot drift apart. Null when there is no window to compute
   * from, which is also when the card has nothing to claim.
   */
  const suggestedBurn = (() => {
    if (!evidence?.meanActiveKcal || !(basalKcal > 0)) return null;
    const m = activityMultiplierFor(evidence.meanActiveKcal, basalKcal);
    return m == null ? null : Math.round(basalKcal * m);
  })();

  // Body is a sibling TAB: `navigate`, not `push` — pushing a tab route stacks
  // a second copy of it (the reasoning `FastingTrendsCard` records for Today).
  // Both are stable: they go into the `memo`'d chart cards, and a fresh
  // function per render re-rendered both charts on every Trends render.
  const openBody = useCallback(() => router.navigate('/body' as Href), [router]);
  // The empty charts' next actions: Body's `weigh` nonce opens its weigh-in
  // sheet (the Siri route), Today's `openAdd` nonce opens the EntrySheet (the
  // tab bar's Log button).
  const logWeight = useCallback(
    () => router.navigate({ pathname: '/body', params: { weigh: String(Date.now()) } } as Href),
    [router],
  );
  const logFood = useCallback(
    () => router.navigate({ pathname: '/(app)', params: { openAdd: String(Date.now()) } } as Href),
    [router],
  );
  const openDay = useCallback(
    (dateKey: string) => {
      haptics.tap();
      router.push(`/history/${dateKey}` as Href);
    },
    [router],
  );

  // The hero's uncertainty, in the words Today already uses for the same
  // states (`HeroRings`), so the two screens cannot describe one estimate two
  // ways. `holding` first: it subsumes the softer caveats.
  const ci95 = tdee.source === 'measured' && tdee.ci95Tdee != null ? tdee.ci95Tdee : null;
  // The 95% band as the two numbers it spans (S25 TB-10): "Likely 2,607–2,855
  // kcal", not "±124 kcal, 95% range" — a reader should not have to do the
  // arithmetic, or know what a 95% range is, to use it.
  const likely =
    ci95 != null ? { low: formatNumber(Math.round(heroKcal - ci95), locale), high: formatNumber(Math.round(heroKcal + ci95), locale) } : null;
  const holding = tdee.source === 'measured' && tdee.estimateState === 'holding';
  const outliers = tdee.source === 'measured' ? tdee.outliersDropped : 0;
  const smoothedNote = display != null && display.displayed !== display.raw;
  // The range the hero shows, for the glossary's example (S25 r12 TR-5).
  const heroRange = display
    ? display.range
      ? { low: formatNumber(display.range.low, locale), high: formatNumber(display.range.high, locale) }
      : null
    : likely;
  // "Still settling" said nothing in place (S25 r12 TR-3): the badge says
  // what is still settling — the days missing from the record. The one
  // phrase Today and Daily targets print too (S25 r13 SET-3).
  // A trip holds the number (S25 r14 N1): "Measured · improves as you log"
  // sat over "Held at its value from Dec 2 while you travel", and the held
  // number does not improve as you log. The badge says the hold, as Today's
  // hero does; the sentence under it keeps the date.
  // The chart draws the held stretch too (S25 r25 V24-2), from the trip's
  // first day, at the hero's held number.
  const heldFrom = tdee.travelHold?.state === 'frozen' ? tdee.travelHold.start : null;
  const heldForTravel = useMemo(
    () => (heldFrom && heroKcal > 0 ? { from: heldFrom, kcal: Math.round(heroKcal) } : null),
    [heldFrom, heroKcal],
  );
  const statusText =
    tdee.travelHold?.state === 'frozen'
      ? t('trends.statusHeldTravel')
      : tdee.travelHold?.state === 'rebuilding'
        ? t('today.maintenanceShortRebuilding', { valid: tdee.travelHold.valid, needed: tdee.travelHold.needed })
        : maintenanceStatusText(tdee, t);
  const heroA11y = incomplete
    ? t('today.maintenanceIncomplete', { n: incomplete.valid, needed: incomplete.needed })
    : tdee.trueTdee > 0
      ? ci95 != null
        ? t('trends.heroA11yRange', { mode: t(mode.badgeKey), kcal: formatNumber(tdee.trueTdee, locale), low: likely?.low ?? '', high: likely?.high ?? '' })
        : t('trends.heroA11y', { mode: t(mode.badgeKey), kcal: formatNumber(tdee.trueTdee, locale) })
      : t('trends.maintenance');

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={[styles.headerRow, largeTitle.rowStyle]}>
        <Text style={[styles.title, largeTitle.titleStyle]} accessibilityRole="header" {...largeTitle.titleProps}>{t('nav.trends')}</Text>
        {/* UX_AUDIT F6. Same icon, same place, same sheet as the Train tab's
            "?" — this screen leads with a MEASURED badge, a maintenance
            estimate and a completeness percentage, and defined none of them. */}
        <HeaderIconButton
          ios="questionmark.circle"
          android="help-circle-outline"
          label={t('numbers.glossaryOpen')}
          onPress={() => { haptics.tap(); setGlossaryOpen(true); }}
          style={styles.headerHelp}
          testID="trends-glossary-open"
        />
        <HeaderAvatar />
        <Animated.View style={[styles.headerEdge, headerEdge]} />
      </View>
      <NumbersGlossary
        visible={glossaryOpen}
        onClose={() => setGlossaryOpen(false)}
        composition={composition.enabled}
        from="trends"
        range={heroRange}
        plan={proteinFirst ? glossaryPlanOf(proteinFirst, proteinTarget, locale) : null}
      />
      {loading ? (
        <TrendsSkeleton />
      ) : (
        <Animated.ScrollView
          ref={scrollRef}
          testID="trends-scroll"
          onScroll={onScroll}
          scrollEventThrottle={16}
          contentContainerStyle={[styles.body, { paddingBottom: tabTailBand(insets.bottom) }]}
          refreshControl={<RefreshControl refreshing={pulling} onRefresh={onPullRefresh} tintColor={colors.muted} colors={[colors.accent]} />}
        >
          {error ? (
            <View style={styles.errorRow} accessibilityRole="alert" accessibilityLiveRegion="polite">
              <Text style={styles.error}>{t('trends.loadErr')}</Text>
              <Touchable
                onPress={onRetry}
                style={styles.retryBtn}
                accessibilityRole="button"
                accessibilityLabel={t('common.retry')}
                testID="retry"
              >
                <Text style={styles.retryText}>{t('common.retry')}</Text>
              </Touchable>
            </View>
          ) : null}

          {/* A state readout, same slot it has on Today (UX_AUDIT S18-12). */}
          <OfflineBanner />

          {/* 0. The answer, then the method (UX_AUDIT S24-5). Since S25 r2 the
              week's numbers live IN this card: the "Last 7 days" stats card
              at the foot of the screen restated the same week a second time,
              with "241 under target" beside this card's "about 240". */}
          <TrendsAnswerCard
            answer={answer}
            weekLine={weekLine}
            onLogFood={logFood}
            onLogWeight={logWeight}
            // The Coach from the answer it would be asked about (S25 TB-15 /
            // S24-11) — it was reachable only from the foot of this screen.
            // The question is prefilled, never sent: an ask costs a
            // consultation, so the user still presses Ask.
            onAskCoach={isPro ? (q) => router.push({ pathname: '/coach', params: { q } } as Href) : undefined}
          >
            {insights ? (
              <ThisWeek
                insights={insights}
                // The 7-day window is named inside "More about the last 7
                // days" (S25 r15 TR-3): above the fold it was a third window
                // beside the lead's 4 weeks.
                windowLabel={insightWindow?.from ? t('trends.answer.titleWindow', { range: dayRange(insightWindow.from, insightWindow.to, locale) }) : t('trends.answer.week')}
                streak={streak}
                proteinTarget={proteinTarget}
                proteinFirst={proteinFirst}
                isPro={isPro}
                onUpsell={() => router.push('/coach' as Href)}
                styles={styles}
                colors={colors}
                t={t}
                locale={locale}
              />
            ) : null}
          </TrendsAnswerCard>

          {/* 0a. WEEKLY BUDGET — the Mon–Sun week, because banking only means
              something inside a fixed week. Right under the answer since UX r4
              (ignia-t-trends-M-LEN-2-1): it answers "am I on track this
              week?", and as the last card it sat past the second screen. */}
          <Animated.View entering={enterUp(0)} style={styles.budgetBlock}>
            <Budget budget={budget} basis={budgetBasis} capBy={budgetCapBy} onOpenDay={openDay} styles={styles} colors={colors} t={t} locale={locale} />
          </Animated.View>

          {/* 1. Maintenance hero — the anchor, always populated with at least
              a formula estimate (never a dash once onboarding is done). */}
          <Animated.View style={styles.heroPanel} entering={enterUp(0)} testID="tdee-card">
            {/* One element for a screen reader — "Maintenance estimate,
                measured, 2,450 kcal, plus or minus 180" — instead of four
                fragments, and a door to Body, where the weight behind it
                lives. */}
            <PressScale
              style={styles.heroTop}
              accessibilityRole="button"
              accessibilityLabel={heroA11y}
              accessibilityHint={t('a11y.opensBody')}
              onPress={() => { haptics.tap(); openBody(); }}
              testID="tdee-open-body"
            >
              <View style={[styles.badge, blockBadge && styles.badgeBlock]} testID="tdee-badge">
                <Text style={styles.badgeText} testID="tdee-status">{statusText}</Text>
              </View>
              {/* "Your maintenance" under a MEASURED badge — "estimate" there
                  contradicted the badge above it (S25 TB-1). */}
              <Text style={styles.heroCaption} testID="tdee-caption">{t(tdee.source === 'measured' ? 'trends.maintenanceMeasured' : 'trends.maintenance')}</Text>
              <View style={styles.hero}>
                {/* Capped like every display numeral (`CountUpText` holds
                    its own at 1.4×, on one line), and the row wraps the
                    UNIT under the number rather than splitting "2,450" at
                    the largest text sizes (re-score 3, A3). */}
                {tdee.trueTdee > 0 && !incomplete ? (
                  <CountUpText value={display?.displayed ?? tdee.trueTdee} style={styles.heroValue} maxFontSizeMultiplier={HERO_MAX_SCALE} testID="tdee-value" />
                ) : (
                  <Text style={styles.heroValue} maxFontSizeMultiplier={HERO_MAX_SCALE} numberOfLines={1} testID="tdee-value">—</Text>
                )}
                <Text style={styles.heroUnit} maxFontSizeMultiplier={HERO_MAX_SCALE} numberOfLines={1}>{t('trends.kcalUnit')}</Text>
              </View>
              {display ? (
                <Text style={styles.heroCi} testID="tdee-range">
                  {display.range
                    ? t('today.maintenanceRange', { low: formatNumber(display.range.low, locale), high: formatNumber(display.range.high, locale), n: display.validDays })
                    : t('today.maintenanceValidDays', { n: display.validDays })}
                </Text>
              ) : likely ? (
                <Text style={styles.heroCi} testID="tdee-ci">{t('trends.likelyRange', likely)}</Text>
              ) : null}
            </PressScale>
            {/* The target right under the range (S25 r4 TB-6): at the
                hero's foot, under the method link, it was what a running
                workout's pill cut off at rest. */}
            <View style={styles.heroChips}>
              {/* Label and value are two Texts in a row, not one string with
                  two spaces glued between them; the row reads as one sentence
                  to a screen reader. */}
              {/* Never wider than the screen (S25 AX-8): at the largest
                  sizes label and value stack inside the chip instead of
                  running one line off both edges. */}
              {/* On a protein-first day the chip is the range Today shows
                  (S25 r13 VAC-2): "Daily target 2,331" beside Today's
                  "range 2,000–2,400" read as two different numbers. */}
              {proteinFirst && proteinFirst.kcalMin < proteinFirst.kcalMax ? (
                <View
                  style={[styles.trendChip, stacked && styles.trendChipStacked]}
                  accessible
                  accessibilityLabel={t('trends.calorieRangeA11y', { min: formatNumber(displayKcalRange(proteinFirst).min, locale), max: formatNumber(displayKcalRange(proteinFirst).max, locale) })}
                  testID="tdee-target-chip"
                >
                  <Text style={styles.trendChipLabel}>{t('trends.calorieRange')}</Text>
                  <Text style={styles.trendChipValue}>
                    {`${formatNumber(displayKcalRange(proteinFirst).min, locale)}–${formatNumber(displayKcalRange(proteinFirst).max, locale)} ${t('trends.kcalUnit')}`}
                  </Text>
                </View>
              ) : (
                <View
                  style={[styles.trendChip, stacked && styles.trendChipStacked]}
                  accessible
                  accessibilityLabel={targetCalories > 0 ? t('trends.dailyTargetA11y', { kcal: formatNumber(targetCalories, locale) }) : t('trends.dailyTarget')}
                  testID="tdee-target-chip"
                >
                  <Text style={styles.trendChipLabel}>{t('trends.dailyTarget')}</Text>
                  <Text style={styles.trendChipValue}>
                    {targetCalories > 0 ? `${formatNumber(targetCalories, locale)} ${t('trends.kcalUnit')}` : '—'}
                  </Text>
                </View>
              )}
            </View>
            {/* Why the number is what it is — the arithmetic, from fields the
                estimator already produced (sim review 2026-10-06: the hint
                named the inputs and showed neither). Formula/seed keep the
                one-line hint. */}
            {methodOpen && display && smoothedNote ? (
              <Text style={styles.heroSub} testID="tdee-smoothed">
                {t('trends.maintenanceSmoothed', { raw: formatNumber(display.raw, locale) })}
              </Text>
            ) : null}
            {tdee.travelHold ? (
              <Text style={styles.heroSub} testID="tdee-travel-hold">
                {tdee.travelHold.state === 'frozen'
                  ? t('today.maintenanceTravelFrozen', { date: formatDate(parseYmd(tdee.travelHold.frozenAsOf), locale, { month: 'short', day: 'numeric' }) })
                  : t('today.maintenanceTravelRebuilding', { valid: tdee.travelHold.valid, needed: tdee.travelHold.needed })}
              </Text>
            ) : null}
            {incomplete ? (
              <View testID="tdee-incomplete">
                <Text style={styles.heroHint}>
                  {t('today.maintenanceIncomplete', { n: incomplete.valid, needed: incomplete.needed })}
                </Text>
                <Text style={styles.heroSub}>{t('today.maintenanceIncompleteHint')}</Text>
              </View>
            ) : breakdown ? (
              methodOpen ? (
                // The working as an equation, left-aligned (S25 r7 TR-12):
                // eaten + the weight's kcal = burned, then the blend that
                // lands on the hero. A screen reader hears the one sentence.
                <View
                  style={styles.breakdown}
                  accessible
                  accessibilityLabel={
                    breakdown.blended
                      ? // The blend is a row before the final one (S25 r11 TB-3); the
                        // spoken label carries the final row's number with it.
                        `${breakdown.line} ${breakdown.blended}. ${breakdown.working.final ? `${breakdown.working.final.label} ${breakdown.working.final.value}` : ''}`.trim()
                      : breakdown.line
                  }
                  testID="tdee-breakdown"
                >
                  <Text style={styles.workIntro}>{breakdown.working.intro}</Text>
                  {breakdown.working.rows.map((r) => (
                    <AdaptiveRow key={r.key} style={[styles.workRow, r.total ? styles.workRowTotal : null]} gap={space.sm} testID={`tdee-work-${r.key}`}>
                      <Text style={[styles.workLabel, r.total ? styles.workStrong : null]}>{r.label}</Text>
                      <Text style={[styles.workValue, r.total ? styles.workStrong : null]}>{r.value}</Text>
                    </AdaptiveRow>
                  ))}
                  {breakdown.working.final ? (
                    <AdaptiveRow style={[styles.workRow, styles.workRowTotal]} gap={space.sm} testID="tdee-work-maintenance">
                      <Text style={[styles.workLabel, styles.workStrong]}>{breakdown.working.final.label}</Text>
                      <Text style={[styles.workValue, styles.workStrong]}>{breakdown.working.final.value}</Text>
                    </AdaptiveRow>
                  ) : null}
                </View>
              ) : null
            ) : (
              <Text style={styles.heroHint}>{t(mode.hintKey)}</Text>
            )}
            {holding ? (
              <Text style={styles.heroSub} testID="tdee-holding">{t('today.maintenanceHolding')}</Text>
            ) : methodOpen && tdee.source === 'measured' && breakdown ? (
              // The breakdown already names the logged days in ITS window
              // ("the 20 days you logged in the last 28"); the estimator's
              // percentage is over a different, longer span, and printed
              // "100%" under it (S25 r6 TR-2). Only the advice stays.
              !tdee.reliable ? (
                <Text style={styles.heroSub} testID="tdee-completeness">{t('trends.completenessThinHint')}</Text>
              ) : null
            ) : methodOpen && tdee.source === 'measured' && tdee.loggingCompletenessPct != null ? (
              <Text style={styles.heroSub} testID="tdee-completeness">
                {tdee.reliable
                  ? t('trends.completeness', { pct: Math.round(tdee.loggingCompletenessPct) })
                  : t('trends.completenessThin', { pct: Math.round(tdee.loggingCompletenessPct) })}
              </Text>
            ) : null}
            {methodOpen && outliers > 0 ? (
              <Text style={styles.heroSub} testID="tdee-outliers">
                {outliers === 1 ? t('today.maintenanceOutlier') : t('today.maintenanceOutliers', { n: outliers })}
              </Text>
            ) : null}
            {/* Always offered: the maintenance history lives behind it (UX r4
                ignia-t-trends-M-LEN-2-1), so there is always something to open. */}
            <TouchableOpacity
              onPress={() => { haptics.tap(); setMethodOpen((v) => !v); }}
              style={styles.methodToggle}
              accessibilityRole="button"
              accessibilityState={{ expanded: methodOpen }}
              testID="tdee-method-toggle"
            >
              <Text style={styles.methodToggleText}>{t(methodOpen ? 'trends.methodHide' : 'trends.methodShow')}</Text>
              <Glyph ios={methodOpen ? 'chevron.up' : 'chevron.down'} android={methodOpen ? 'chevron-up' : 'chevron-down'} size={14} color={colors.heroText} />
            </TouchableOpacity>
            {/* Formula mode: how far the measured burn is — the same readout
                as Today's hero footer, off the same thresholds. */}
            {progress && tdee.source === 'formula' && !incomplete ? (
              <Text style={styles.heroSub} testID="tdee-progress">
                {progress.daysToGo > 0
                  ? plural(t, locale, 'today.measureNext', progress.daysToGo)
                  : plural(t, locale, 'today.measureWeighIns', progress.weighInsToGo)}
              </Text>
            ) : null}
            {/* ADR-0043: UNDER the maintenance number, never instead of it,
                and display-only — `targetCalories` above never reads it. */}
            {composition.enabled && composition.composition ? (
              <CompositionLine result={composition.composition} unitSystem={compUnits} female={composition.female} />
            ) : null}
          </Animated.View>

          {/* ONE time range for the charts below (maintenance history, protein) (S25 TB-6/TB-11):
              it sat inside the maintenance card while the weight and protein
              cards each carried a pull-down of their own — two picker styles
              for one setting, and a reader counted six windows on the page.
              Each card still names its window in words. */}
          {/* Only when there is a choice (S25 r2 TB-9): under a month of
              history every chip drew the same chart, so the control goes and
              each card names its window ("Last 21 days") on its own. */}
          {ranges.length > 1 ? (
            <Animated.View entering={enterUp(1)} style={styles.rangeBlock} testID="trends-range-block">
              <Text style={styles.rangeHeading} accessibilityRole="header">{t('trends.chart.rangeHeading')}</Text>
              <RangeChips range={range} onChange={setRange} cap={cap} historyDays={historyDays} t={t} />
            </Animated.View>
          ) : null}
          {/* 1a. The hero's HISTORY — what the estimate said each day, with
              intake and the target against it. Inside the hero's "How this
              number is worked out" since UX r4 (ignia-t-trends-M-LEN-2-1,
              owner decision): collapsed by default, it is the working behind
              the number, not a card of its own. */}
          {methodOpen ? (
            <Animated.View entering={enterUp(1)}>
              <ExpenditureCard
                keys={chartKeys}
                intake={intakeSeries}
                series={expenditure}
                days={shownDays}
                target={targetCalories}
                calorieRange={proteinFirst}
                rangeFrom={rangeFrom}
                held={heldForTravel}
                milestones={milestones}
                onOpenDay={openDay}
                todayKey={todayKey}
                t={t}
                locale={locale}
              />
              {historyClip && shownDays < windowDays ? (
                <Text style={styles.clipNote} testID="trends-history-clip">
                  {t('trends.chart.clipped', { n: historyClip.days })}
                </Text>
              ) : null}
            </Animated.View>
          ) : null}

          {composition.enabled && composition.recomp ? (
            <RecompCard signal={composition.recomp} unitSystem={compUnits} lastTapeAt={composition.lastTapeAt} female={composition.female} />
          ) : null}

          {/* 1b. Activity correction — sits under the hero and its history
              because it changes the number above it. Distinct from
              RecalibrationCard (measured mode only): this one corrects the
              self-reported activity bucket the FORMULA estimate rests on.
              Confirm-not-silent — tapping opens Refine Targets pre-filled; the
              user still saves. */}
          {suggestion ? (
            <Animated.View style={styles.correctionCard} entering={enterUp(1)} testID="activity-correction">
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.correctionTitle} accessibilityRole="header">{t('trends.activityCorrectionTitle')}</Text>
                {/* Leads with the BURN, not the bucket. Naming a bucket was
                    the copy bug: accepting stores a continuous multiplier the
                    ladder cannot express, so "switch to sedentary" described
                    neither the value stored nor the target produced. The kcal
                    figure is the thing the user can check against their own
                    sense of themselves, and it is what the target is built
                    on. */}
                <Text style={styles.correctionBody}>
                  {t('trends.activityCorrectionBody', {
                    burn: suggestedBurn != null ? formatNumber(suggestedBurn, locale) : '—',
                  })}
                </Text>
                {/* The window behind the suggestion, so it can be argued with
                    rather than only obeyed — a card that states a number and no
                    evidence gives the user no way to spot a fortnight of watch
                    downtime. */}
                {evidence ? (
                  <Text style={styles.correctionEvidence} testID="activity-correction-evidence">
                    {t('trends.activityCorrectionEvidence', {
                      kcal: formatNumber(evidence.meanActiveKcal, locale),
                      steps: formatNumber(evidence.meanSteps, locale),
                      days: String(evidence.usableDays),
                      window: String(evidence.windowDays),
                    })}
                  </Text>
                ) : null}
                <View style={styles.correctionActions}>
                  <PressScale
                    style={styles.correctionPrimary}
                    accessibilityRole="button"
                    onPress={() => {
                      haptics.tap();
                      // `from=trends` is how Refine Targets knows where "back"
                      // and "save" return to — it is a hidden TAB route, and a
                      // tab navigator's back goes to its first route (Today),
                      // not to the screen that opened it.
                      router.push(`/refine-targets?suggested=${suggestion}&from=trends` as Href);
                    }}
                    testID="activity-correction-review"
                  >
                    <Text style={styles.correctionPrimaryText}>{t('trends.activityCorrectionCta')}</Text>
                  </PressScale>
                  <PressScale
                    style={styles.correctionDismiss}
                    accessibilityRole="button"
                    onPress={() => { haptics.tap(); decline(); }}
                    testID="activity-correction-dismiss"
                  >
                    <Text style={styles.correctionDismissText}>{t('trends.activityCorrectionDismiss')}</Text>
                  </PressScale>
                </View>
              </View>
            </Animated.View>
          ) : null}

          {/* 1c. Accrual line — a four-week wait with no visible progress reads
              as "nothing happened", which is how a Health connection gets
              revoked. Deliberately NOT a connect prompt: that ask belongs in
              Refine Targets, where the user is actually asking the question it
              answers. Here it would be an abstraction with no context. */}
          {guidance.kind === 'progress' ? (
            <Text style={styles.activityProgress} testID="activity-progress">
              {t('activity.windowProgress', {
                days: String(guidance.usableDays),
                needed: String(guidance.needed),
              })}
            </Text>
          ) : null}

          {/* 1d. Weight — the trend line through the scale readings. The
              estimate above is built from this line's slope; showing the two
              together is what makes the maintenance number checkable. */}
          <Animated.View entering={enterUp(2)}>
            {/* One line that opens Body (UX r4 ignia-t-trends-M-LEN-2-1): the
                chart is Body's; Trends keeps where the trend stands now. */}
            <WeightTrendRow
              series={weightSeries}
              unitSystem={compUnits}
              onOpenBody={openBody}
              onLogWeight={logWeight}
              t={t}
              locale={locale}
            />
            {/* On a trip, the same footnote Body gives (S25 r18 V16-5): the
                line flattened while the trip's dots kept falling, and the
                reason was only on Body. */}
            {tripNote ? (
              <Text style={[styles.sub, { marginTop: space.sm, paddingHorizontal: space.xs }]} testID="trends-travel-note">
                {t('body.travelWeighIns', { range: formatDayRange(parseYmd(tripNote.start), parseYmd(tripNote.end), locale) })}
              </Text>
            ) : null}
          </Animated.View>

          {/* 1e. Macros over time, on the same range — protein first, the half
              of the macro story the calorie line cannot tell (review S20);
              carbs and fat behind a selector (re-score 3, U3). */}
          <Animated.View entering={enterUp(2)}>
            <ProteinTrendCard
              keys={chartKeys}
              protein={proteinSeries}
              carbs={carbsSeries}
              fat={fatSeries}
              days={shownDays}
              target={proteinFirst?.proteinTarget || proteinTarget}
              dayTargets={proteinTargetSeries}
              dayFloors={proteinFloorSeries}
              milestones={milestones}
              onOpenDay={openDay}
              onLogFood={logFood}
              todayKey={todayKey}
              t={t}
              locale={locale}
            />
          </Animated.View>

          {/* Below the main chart the less-used cards start folded, each
              remembering whether it was opened (`TrendsFold`, owner
              2026-12-18, M-LEN-2-1). */}
          {/* Steps (2026-11-06): activity only, so not among the maintenance
              cards above. Self-gates on a week with any count. */}
          <StepsTrendCard uid={user?.uid} todayKey={todayKey} periods={travelPeriods} refreshKey={refreshKey} />

          {/* Evening hunger: the 7-day average and the rule it is read
              against. Self-gates on a rated day; display only. */}
          {/* Each self-gated card's wrapper is drawn only with its card: an
              empty wrapper still took the column's gap, three of them a blank
              band above "Sleep, water and fasting" (UX r5 M-LEN-2-1). The
              gates repeat the cards' own. */}
          {hunger?.average != null ? (
            <Animated.View entering={enterUp(6)}>
              <HungerTrendsCard week={hunger} targetKcal={targetCalories} />
            </Animated.View>
          ) : null}

          {/* Travel mode: is the trip's training keeping what was built?
              Self-gates to an active trip. */}
          {travelCheck && travelCheck.check.rows.length > 0 ? (
            <Animated.View entering={enterUp(6)}>
              <TravelMaintenanceCard data={travelCheck} />
            </Animated.View>
          ) : null}

          {/* Zone 2 (Program v2.1): in band, n of the last 6. Self-gates. */}
          {zone2 && zone2.sessions.length > 0 ? (
            <Animated.View entering={enterUp(6)}>
              <Zone2TrendsCard summary={zone2} />
            </Animated.View>
          ) : null}

          {/* 3. SLEEP, WATER AND FASTING — one section at the foot, collapsed
              by default (UX r3 ignia-t-trends-M-LEN-2-1, owner decision): the
              three habit cards were the bulk of Trends' third screen. Drawn
              only when at least one has a card; with none, the stub rows
              render on their own, as before. Inside, the panel rules below
              are unchanged. */}
          {habitFaces.length >= 1 ? (
            <View onLayout={(e) => onHabitsLayout(e.nativeEvent.layout.y)} testID="trends-habits-section">
              <Touchable
                onPress={() => { haptics.tap(); setHabitsOpenRaw(habitsOpen ? 'closed' : 'open'); }}
                style={styles.habitsToggle}
                accessibilityRole="button"
                accessibilityState={{ expanded: habitsOpen }}
                accessibilityLabel={t('trends.habitsSection')}
                testID="trends-habits-toggle"
              >
                <Text style={styles.habitsToggleText} accessibilityRole="header">{t('trends.habitsSection')}</Text>
                <Glyph ios={habitsOpen ? 'chevron.up' : 'chevron.down'} android={habitsOpen ? 'chevron-up' : 'chevron-down'} size={16} color={colors.muted} />
              </Touchable>
              {habitsOpen ? (
                <View onLayout={finishHabitsScroll} testID="trends-habits-body">
                  {habitFaces.length >= 2 ? (
                  <>
                    <View>
                      <PanelTabs
                        // Each face carries its identity dot — the same hue that
                        // tints the habit's shortcut chip on Today and its chart
                        // bars below, so the colour follows the metric across
                        // screens (user-requested, 2026-08-30).
                        tabs={habitFaces.map((key) => ({
                          key,
                          label: t(HABIT_TAB_LABEL[key]),
                          dot: habitColor(colors, key),
                        }))}
                        active={activeHabit}
                        onSelect={setHabitTab}
                      />
                      {activeHabit === 'sleep' ? (
                        <SleepTrendsCard sleep={sleep} hideHeader />
                      ) : activeHabit === 'fasting' ? (
                        <FastingTrendsCard fasting={fasting} hideHeader />
                      ) : (
                        <WaterTrendsCard water={water} hideHeader />
                      )}
                    </View>
                    {/* Each card self-gates, so these render a stub row or nothing.
                        Guarded on `kind` anyway rather than relying on that: a face
                        already drawn inside the panel above must not also appear
                        below it, and `hideHeader` is not what decides that. */}
                    {sleep.kind !== 'card' ? <SleepTrendsCard sleep={sleep} /> : null}
                    {fasting.kind !== 'card' ? <FastingTrendsCard fasting={fasting} /> : null}
                    {water.kind !== 'card' ? <WaterTrendsCard water={water} /> : null}
                  </>
                ) : (
                  // One card: no strip; the section row already names the group,
                  // so the card drops its own header.
                  <>
                    <SleepTrendsCard sleep={sleep} hideHeader={sleep.kind === 'card'} />
                    <FastingTrendsCard fasting={fasting} hideHeader={fasting.kind === 'card'} />
                    <WaterTrendsCard water={water} hideHeader={water.kind === 'card'} />
                  </>
                  )}
                </View>
              ) : null}
            </View>
          ) : (
            <>
              <SleepTrendsCard sleep={sleep} />
              <FastingTrendsCard fasting={fasting} />
              <WaterTrendsCard water={water} />
            </>
          )}

          {/* 6. Coach — the Pro AI action. Not repeated at the foot when the
              answer card at the top already offers it (S25 r2: one action,
              one place). */}
          <Animated.View entering={enterUp(6)}>
            {isPro && answerHasCoach ? null : isPro ? (
              <PressScale
                style={styles.coachBtn}
                accessibilityRole="button"
                accessibilityLabel={t('coach.entry')}
                onPress={() => { haptics.tap(); router.push('/coach' as Href); }}
                testID="coach-entry"
              >
                <Glyph ios="sparkles" android="sparkles-outline" size={18} color={scheme === 'dark' ? colors.ink : colors.onInk} />
                <Text style={styles.coachBtnText}>{t('coach.entry')}</Text>
              </PressScale>
            ) : (
              <PressScale
                style={styles.proCard}
                accessibilityRole="button"
                onPress={() => { haptics.tap(); router.push('/coach' as Href); }}
                testID="coach-locked"
              >
                <View style={styles.proIcon}>
                  <Glyph ios="sparkles" android="sparkles" size={18} color={colors.onSlab} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.proCardTitle}>{t('coach.entry')}</Text>
                  <Text style={styles.proCardSub}>{t('trends.coachPro')}</Text>
                </View>
                <View style={styles.proPill}>
                  <Glyph ios="lock.fill" android="lock-closed" size={11} color={colors.onInk} />
                  <Text style={styles.proPillText}>{t('pro.badge')}</Text>
                </View>
              </PressScale>
            )}
          </Animated.View>

          {/* 6. Weekly report — Pro + server-entitled AI feature; hidden in
              the free v1 (no IAP → its "PRO" tag + generate would dead-end). */}
          {PRO_ENABLED ? (
            <Animated.View entering={enterUp(6)}>
              <WeeklyReportCard />
            </Animated.View>
          ) : null}
        </Animated.ScrollView>
      )}
    </SafeAreaView>
  );
}

// ─── Panel tabs ─────────────────────────────────────────────────
/**
 * The consolidated-panel tab strip (ADR-0034 decision 4).
 *
 * It sits in the slot the uppercase section label used to occupy, and that is
 * the whole trick: the label named the card beneath it, and so does this. Two
 * labelled cards become one labelled card with two faces, and the page rhythm
 * is unchanged — nothing new is introduced above the fold, one thing is
 * removed.
 *
 * **Ephemeral by design.** `useState`, nothing persisted, nothing synced, no
 * profile field and therefore no `firestore.rules` change. That is what makes
 * consolidation the cheap lever ADR-0034 says to reach for BEFORE a settings
 * screen: option C needs a rules deploy that would reject the frozen web's
 * profile writes if it were got wrong, and this needs none of it.
 */
// The weekly panel's tab strip (Last 7 days ⇄ Budget) went in S25 r2: the
// 7-day face moved into the answer card. HABIT_TABS moved to `lib/habit-identity` — the Today shortcut needs the same
// list and storage key, and two copies is how they drift.

/** The strip's label per face. A map rather than a ternary chain because the
 *  tabs are now built from a filtered list, and a chain that has to stay in
 *  step with `HABIT_TABS` is the thing that goes stale when a fourth face
 *  arrives. */
/** The Sleep, water and fasting section's two persisted states. */
const HABITS_OPEN_STATES = ['open', 'closed'] as const;

const HABIT_TAB_LABEL: Record<(typeof HABIT_TABS)[number], I18nKey> = {
  sleep: 'trends.sleepTitle',
  fasting: 'trends.fastingTitle',
  water: 'trends.waterTitle',
};

function PanelTabs({
  tabs,
  active,
  onSelect,
}: {
  /** `dot` — an optional identity colour rendered as a small disc before the
   *  label (the Habits strip passes it; Weekly has no identities). Colour is
   *  identity here, never state: the dot keeps its hue whether or not the tab
   *  is active, because it names the metric, not the selection. */
  tabs: readonly { key: string; label: string; dot?: string }[];
  active: string;
  onSelect: (key: string) => void;
}) {
  // The one segmented control (`charts/SegmentedControl`) — this strip, the
  // range chips, the macro selector and Body's range were four styles of one
  // control (sim review 2026-10-06).
  const segments = useMemo(
    () => tabs.map((tab) => ({ key: tab.key, label: tab.label, dot: tab.dot, testID: `panel-tab-${tab.key}` })),
    [tabs],
  );
  return (
    <View style={panelTabsWrap}>
      {/* Full width like the range and macro controls (S25 r2 TB-11): the
          habit dots keep this on the JS control, which sized to its labels
          and read as a chip beside the native ones. */}
      <SegmentedControl segments={segments} value={active} onChange={onSelect} stretch testID="panel-tabs" />
    </View>
  );
}

/** The strip sits in the slot the uppercase section label used to occupy. */
const panelTabsWrap = { marginTop: space.lg, marginBottom: space.xs } as const;

// ─── Last-7-days adherence ──────────────────────────────────────
/**
 * The week's numbers, drawn INSIDE the answer card (S25 r2 structural): the
 * card above already says which way the weight is going and how the eating
 * compares with the target, so this face only adds what that sentence does
 * not — the two averages, the logged-day count, the on-target run, and the
 * best and off day. It used to be a second card at the foot of the screen
 * with its own window caption, its own "241 kcal under target" beside the
 * answer's "about 240", and a "Weight trend −1.4 lb/wk" row that restated the
 * answer's first sentence.
 *
 * Below the insight gate the answer card is a checklist and this face is not
 * drawn at all — the checklist already says what the week is waiting for.
 */
function ThisWeek({
  insights,
  windowLabel,
  streak,
  proteinTarget,
  proteinFirst,
  isPro,
  onUpsell,
  styles,
  colors,
  t,
  locale,
}: {
  /** Protein-first mode: protein leads, and calories are placed in a range
   *  instead of being scored against the target. */
  proteinFirst?: ProteinFirstView | null;
  insights: WeeklyInsights;
  /** "Last 7 days · Nov 27 – Dec 3": the first line of the expanded detail. */
  windowLabel: string;
  /** Complete days in a row at or under target (`targetStreak`). */
  streak: number;
  proteinTarget: number;
  isPro: boolean;
  onUpsell: () => void;
  styles: ReturnType<typeof createStyles>;
  colors: Theme['colors'];
  t: TFn;
  locale: Locale;
}) {
  // The two stat tiles stack at the app's one threshold (S25 AX; was a local 1.5).
  const stacked = useStacked();
  // One level of disclosure (S25 r3 TR-2): the card printed about eleven
  // numbers — the sentence, two averages, the gap to maintenance, the logged
  // days, the on-target run and the best and off day. The sentence is the
  // answer; since S25 r6 TR-6 the two averages are behind "More about the
  // last 7 days" too (about ten numbers sat above the fold, and the headline
  // already says the gap to target).
  const [moreOpen, setMoreOpen] = useState(false);

  // The deficit is against the MEASURED maintenance (the hero's number) when
  // there is one. The vs-TARGET verdict is the answer sentence's ("about 240
  // kcal a day under your target"), so the tile no longer prints it a second
  // time as "241 kcal under target" (S25 r2: one number per concept).
  const vsMaint = insights.avgUnderMaintenance != null ? balanceVerdict(insights.avgUnderMaintenance) : null;
  // Protein first: the range placement is the answer's sentence too.
  const maintText = !proteinFirst && vsMaint ? maintenanceLine(vsMaint, t, locale) : null;
  const showRun = streak >= TARGET_STREAK_MIN_DAYS && !proteinFirst;
  const showDays = isPro && !proteinFirst;
  const intakeTile = (
    <StatTile
      label={t('trends.avgIntake')}
      value={formatNumber(insights.avgCalories, locale)}
      unit={t('trends.kcalUnit')}
      testID="insights-intake"
      styles={styles}
    />
  );
  const proteinTile = (
    <StatTile
      label={t('trends.avgProtein')}
      value={formatNumber(insights.avgProtein, locale)}
      unit="g"
      sub={
        proteinFirst
          ? t('trends.pfProteinTarget', { n: formatNumber(proteinFirst.proteinTarget, locale) })
          : proteinTarget > 0
            ? t('trends.proteinDays', { hit: insights.proteinGoalDays, days: insights.loggedDays })
            : undefined
      }
      // `good`, not `protein`: the macro green is a DATA colour tuned for
      // fills and measures 2.72:1 as text on light paper (UX_AUDIT S18-2).
      subColor={proteinFirst ? colors.ink : colors.good}
      testID="insights-protein"
      styles={styles}
    />
  );
  return (
    <View style={styles.weekFace} testID="insights-card">
      <TouchableOpacity
        onPress={() => { haptics.tap(); setMoreOpen((v) => !v); }}
        style={styles.weekMore}
        accessibilityRole="button"
        accessibilityState={{ expanded: moreOpen }}
        testID="insights-more"
      >
        {/* Capped with the answer above it (UX r2 ignia-t-trends-P-MOB-A14-1). */}
        <Text style={styles.weekMoreText} maxFontSizeMultiplier={HERO_TEXT_MAX_SCALE}>{t(moreOpen ? 'trends.weekLess' : 'trends.weekMore')}</Text>
        <Glyph ios={moreOpen ? 'chevron.up' : 'chevron.down'} android={moreOpen ? 'chevron-up' : 'chevron-down'} size={14} color={colors.teal} />
      </TouchableOpacity>
      {moreOpen ? (
        <View style={styles.weekFace} testID="insights-more-body">
          <Text style={styles.sub} testID="trends-answer-window">{windowLabel}</Text>
          <View style={[styles.tileRow, stacked && styles.tileRowStacked]}>
            {proteinFirst ? proteinTile : intakeTile}
            <View style={stacked ? styles.divider : styles.tileDivider} />
            {proteinFirst ? intakeTile : proteinTile}
          </View>
          {maintText ? <Text style={styles.weekLine} testID="insights-maintenance">{maintText}</Text> : null}
          <Text style={styles.sub}>{t('trends.daysLogged', { n: insights.loggedDays })}</Text>
          {/* Only when there is something to celebrate — a run that ended
              says nothing (UX_AUDIT §S12). Not in protein-first mode: "at or
              under your target" is a calorie verdict. A target, not a flame
              (S25 r2 TB-2): the flame is Today's LOGGING streak. */}
          {showRun ? (
            <View style={styles.streakRow} testID="insights-streak" accessible accessibilityLabel={t('trends.targetStreak', { n: formatNumber(streak, locale) })}>
              <Glyph ios="scope" android="locate-outline" size={15} color={colors.good} />
              <Text style={styles.streakText}>{t('trends.targetStreak', { n: formatNumber(streak, locale) })}</Text>
            </View>
          ) : null}
          {/* Best and off day rank the week by distance from the CALORIE
              target — verdicts protein-first mode does not give. */}
          {showDays ? (
          <View style={styles.dayPair}>
            {/* Each says what it ranks by, in place (S25 TB-10). */}
            <AdaptiveRow style={styles.kv} testID="insights-best-day">
              <View style={styles.kvLabelBlock}>
                <Text style={styles.kvLabel}>{t('trends.bestDay')}</Text>
                <Text style={styles.kvHint}>{t('trends.bestDayHint')}</Text>
              </View>
              <Text style={styles.kvValue}>{dayLabel(insights.bestDay.dateKey, locale)}</Text>
            </AdaptiveRow>
            <AdaptiveRow style={styles.kv} testID="insights-off-day">
              <View style={styles.kvLabelBlock}>
                <Text style={styles.kvLabel}>{t('trends.offDay')}</Text>
                <Text style={styles.kvHint}>{t('trends.offDayHint')}</Text>
              </View>
              <Text style={styles.kvValue}>{dayLabel(insights.worstDay.dateKey, locale)}</Text>
            </AdaptiveRow>
          </View>
          ) : null}
        </View>
      ) : null}
      {isPro ? null : (
        <PressScale
          style={styles.proRow}
          accessibilityRole="button"
          onPress={() => { haptics.tap(); onUpsell(); }}
          testID="deeper-pro"
        >
          <Glyph ios="lock.fill" android="lock-closed" size={13} color={colors.muted} />
          <Text style={styles.proRowText}>{t('trends.deeperPro')}</Text>
          <View style={styles.proPill}>
            <Text style={styles.proPillText}>{t('pro.badge')}</Text>
          </View>
        </PressScale>
      )}
    </View>
  );
}

function StatTile({
  label,
  value,
  unit,
  sub,
  subColor,
  sub2,
  sub2Color,
  locked,
  testID,
  styles,
}: {
  label: string;
  value?: string;
  unit?: string;
  sub?: string;
  subColor?: string;
  /** A second, independent line (the vs-target line under vs-maintenance). */
  sub2?: string;
  sub2Color?: string;
  /** The unlock condition, when the tile has no value yet ("Unlocks after
   *  2 more logged days"). */
  locked?: string;
  testID?: string;
  styles: ReturnType<typeof createStyles>;
}) {
  // One stop for a screen reader — "Avg intake, 1,849 kcal, 168 kcal/day
  // under maintenance, On target" — not four or five fragments (re-score 3,
  // A1).
  const a11yLabel = [label, value != null ? (unit ? `${value} ${unit}` : value) : null, locked, sub, sub2].filter(Boolean).join(', ');
  return (
    <View style={styles.tile} testID={testID} accessible accessibilityLabel={a11yLabel}>
      <Text style={styles.tileLabel}>{label}</Text>
      {locked ? (
        <View style={styles.tileLocked} testID="insights-locked">
          <Text style={styles.tileLockedText}>{locked}</Text>
        </View>
      ) : (
        <View style={styles.tileValueRow}>
          {/* One line, shrinking to fit rather than wrapping a numeral in
              half — at the largest text sizes "2,450" stays one number. */}
          <Text style={styles.tileValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{value}</Text>
          {unit ? <Text style={styles.tileUnit}>{unit}</Text> : null}
        </View>
      )}
      {sub ? <Text style={[styles.tileSub, subColor ? { color: subColor } : null]}>{sub}</Text> : null}
      {sub2 ? <Text style={[styles.tileSub, sub2Color ? { color: sub2Color } : null]}>{sub2}</Text> : null}
    </View>
  );
}

// ─── Weekly budget ──────────────────────────────────────────────
function Budget({
  budget,
  basis = 'target',
  capBy = 'maintenance',
  onOpenDay,
  styles,
  colors,
  t,
  locale,
}: {
  budget: WeeklyBudget | null;
  /** The daily share's source: the usual target, or a plan's guide or ceiling. */
  basis?: 'target' | 'guide' | 'ceiling';
  /** What caps a day's share: maintenance, or a plan's lower ceiling (UX r2). */
  capBy?: 'maintenance' | 'plan';
  onOpenDay: (dateKey: string) => void;
  styles: ReturnType<typeof createStyles>;
  colors: Theme['colors'];
  t: TFn;
  locale: Locale;
}) {
  const stacked = useStacked();
  const [menuKey, setMenuKey] = useState<string | null>(null);
  const menuLabel = menuKey ? t('trends.chart.openDay', { date: dayLabel(menuKey, locale) }) : null;
  // The pill, announced — the same rule as the line charts' pill.
  useEffect(() => {
    if (menuLabel) announce(menuLabel);
  }, [menuLabel]);
  const bars = budget?.bars ?? [];
  const todayIdx = budget ? budget.daysElapsed - 1 : -1;
  // Memoised with the sentences it is built from — rebuilt per render, it
  // re-ran the audio-graph descriptor every time anything on Trends changed.
  const budgetLabels = useMemo(
    () =>
      bars.map((b, i) => {
        if (!budget) return '';
        const date = dayLabel(b.dateKey, locale);
        const kcal = formatNumber(Math.round(b.calories), locale);
        if (b.preAccount) return t('trends.chart.budgetPointBefore', { date });
        if (!b.elapsed) return t('trends.chart.budgetPointFuture', { date });
        if (b.assumed) return t('trends.chart.budgetPointAssumed', { date });
        if (i === todayIdx) return t('trends.chart.budgetPointToday', { date, kcal });
        return b.calories > budget.dailyTarget
          ? t('trends.chart.budgetPointOver', { date, kcal })
          : t('trends.chart.budgetPoint', { date, kcal });
      }),
    [bars, budget, todayIdx, t, locale],
  );
  const labelAt = (i: number) => budgetLabels[i] ?? '';
  const stepper = useAdjustableDays(
    bars.length,
    budget
      ? t('a11y.chart.budget', {
          logged: bars.filter((b) => b.calories > 0).length,
          over: bars.filter((b) => b.calories > budget.dailyTarget).length,
          target: formatNumber(budget.dailyTarget, locale),
        })
      : '',
    labelAt,
    {
      actions: [
        { name: 'openDay', label: t('trends.chart.openDayAction'), run: (i) => bars[i] && onOpenDay(bars[i].dateKey) },
      ],
    },
  );

  // The audio graph the line charts have (iOS VoiceOver's rotor), from the
  // stepper's own sentences. An assumed or future day is silence, not the
  // target and not a zero — it was never eaten.
  const budgetKeys = useMemo(() => bars.map((b) => b.dateKey), [bars]);
  const budgetValues = useMemo(() => bars.map((b) => (b.elapsed && !b.assumed && !b.preAccount ? Math.round(b.calories) : null)), [bars]);
  const descriptor = useStripAudioGraph({
    title: t('trends.budgetTitle'),
    summary: typeof stepper.a11y.accessibilityLabel === 'string' ? stepper.a11y.accessibilityLabel : '',
    xTitle: t('entry.date'),
    unit: t('trends.kcalUnit'),
    dateKeys: budgetKeys,
    values: budgetValues,
    pointLabels: budgetLabels,
    locale,
  });

  // No target/logs yet: seven EMPTY slots — dashed outlines in `lineStrong`
  // on an open track. They were `line` bars on a `line` track (1:1, sim
  // review 2026-10-06): invisible, or a loading skeleton that never finished.
  if (!budget) {
    return (
      <View style={styles.card} testID="budget-card">
        <Text style={styles.budgetTitle} accessibilityRole="header">{t('trends.budgetTitle')}</Text>
        <View style={styles.barStrip} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {Array.from({ length: 7 }).map((_, i) => (
            <View key={i} style={styles.barCol}>
              <View style={[styles.barTrack, styles.barTrackEmpty]}>
                <View style={[styles.barPlaceholder, { height: `${30 + (i % 3) * 14}%` }]} testID="budget-placeholder-bar" />
              </View>
            </View>
          ))}
        </View>
        <Text style={styles.weekNudge}>{t('trends.budgetEmpty')}</Text>
      </View>
    );
  }

  // "Used" names the assumed days too, so it and "Remaining" visibly add up
  // to the week (re-score 3, C1): remaining already subtracts every unlogged
  // day at the target, and "4,500 of 12,950" beside "6,600 remaining" did not
  // sum.
  const used =
    budget.unloggedDays > 0
      ? t('trends.budgetUsedAssumedValue', {
          used: formatNumber(Math.round(budget.consumed), locale),
          assumed: formatNumber(budget.unloggedDays * budget.dailyTarget, locale),
          total: formatNumber(budget.weeklyBudget, locale),
        })
      : t('trends.budgetUsedValue', {
          used: formatNumber(Math.round(budget.consumed), locale),
          total: formatNumber(budget.weeklyBudget, locale),
        });
  // The card's takeaway, first (S25 r3 TR-3): the bars and the four figures
  // under them said nothing about whether the week was going well. One
  // sentence, from the same per-day figure the last row prints. Below the
  // calorie floor the figure is the floor, and the arithmetic is said rather
  // than offered as a plan (audit 2026-10-15) — that note IS the takeaway.
  // The sentence states the week's STATE only (S25 r11 TB-2): it printed
  // "about 2,440 a day" and the last row printed it again.
  // The card's numbers add up and agree with Today (S25 r6 TR-1): today keeps
  // exactly the "left" Today prints (one helper, `kcalLeft`), and the days
  // after it share the rest — Remaining = Left today + days × Then. The old
  // single "daily average from today" (2,363) left 899 for today beside
  // Today's 867 and divided out of nothing on the card.
  const over = budget.remaining < 0;
  const remainingText = formatNumber(Math.abs(Math.round(budget.remaining)), locale);
  const leftTodayText = formatNumber(Math.abs(Math.round(budget.leftToday)), locale);
  const after = budget.perDayAfterToday;
  // The week has less left than today does: eating to Today's target would
  // put it over, so there is no per-day plan to offer after today.
  const short = !over && after != null && after < 0;
  const perDay = budget.perDaySuggested != null ? formatNumber(budget.perDaySuggested, locale) : '';
  // "2,200 kcal guide" / "ceiling": what today's "left" is measured to while a
  // plan range runs; '' on the usual target, which Today prints as "left".
  const planRef =
    basis === 'target'
      ? ''
      : t(basis === 'guide' ? 'trends.answer.weekRefGuide' : 'trends.answer.weekRefCeiling', {
          kcal: formatNumber(budget.dailyTarget, locale),
        });
  const onTrack =
    !over && !short && !budget.perDayBelowFloor && (after == null ? budget.remaining >= budget.leftToday : after >= budget.dailyTarget);
  const takeaway = over
    ? t('trends.budgetTakeOver', { kcal: remainingText })
    : short
      ? t('trends.budgetTakeShort', { kcal: remainingText, left: leftTodayText })
      : after == null
        ? // The last day (S25 r21 TR-19): the week's leftover and Today's
          // "left" are different numbers (2,314 vs 867: the earlier days'
          // savings), and the card printed both as "left". One sentence
          // names both; the Remaining row is not drawn. Display only.
          // S25 r22 TR-19b: "Eating up to 2,314 kcal more today" read as
          // permission to eat 1,447 over the target. It leads with today's
          // number (Today's own) and gives the earlier days' saving as the
          // reason the week is on budget, never as an amount to eat.
          // While a plan range covers today the "left" is the gap to its
          // guide or ceiling, and Today prints a range with no "left" — so
          // the sentence names the figure it is left of (UX r3 W-UNIT-1).
          budget.remaining < budget.leftToday
          ? t('trends.budgetTakeShort', { kcal: remainingText, left: leftTodayText })
          : budget.leftToday < 0
            ? planRef
              ? t('trends.budgetTakeLastOverPlan', { kcal: remainingText, left: leftTodayText, ref: planRef })
              : t('trends.budgetTakeLastOver', { kcal: remainingText, left: leftTodayText })
            : Math.round(budget.remaining - budget.leftToday) <= 0
              ? // Earlier days exactly on target (or unlogged, counted at
                // it): no "came in 0 kcal under" (S25 r22 review).
                planRef
                ? t('trends.budgetTakeLastEvenPlan', { left: leftTodayText, ref: planRef })
                : t('trends.budgetTakeLastEven', { left: leftTodayText })
              : t(planRef ? 'trends.budgetTakeLastPlan' : 'trends.budgetTakeLast', {
                  left: leftTodayText,
                  saved: formatNumber(Math.round(budget.remaining - budget.leftToday), locale),
                  ref: planRef,
                })
        : budget.perDayBelowFloor
          ? t('trends.budgetBelowFloor', { kcal: formatNumber(after, locale), floor: perDay })
          : t(onTrack ? 'trends.budgetTakeOnTrack' : 'trends.budgetTakeTighter', { kcal: perDay });
  // "Wed – Sun" (or "Sun"): the days the per-day figure covers.
  const afterKeys = bars.slice(budget.daysElapsed).map((b) => b.dateKey);
  const thenLabel =
    afterKeys.length > 1
      ? t('trends.budgetThenRange', { range: dayRange(afterKeys[0], afterKeys[afterKeys.length - 1], locale, WEEKDAY_SHORT) })
      : afterKeys.length === 1
        ? t('trends.budgetThenOne', { day: weekdayShort(afterKeys[0], locale) })
        : '';
  const leftTodayLabel = t(budget.leftToday < 0 ? 'trends.budgetOverToday' : 'trends.budgetLeftToday');
  // No day's share passes maintenance (TR-1c, owner decision A, 2026-12-06):
  // core caps it and says when the cap binds. Then the card says, once, that
  // the rest of the week's room is not one day's to eat — never an amount.
  // This replaces r20 TR-15b's "Still a loss… Why?" above-maintenance copy:
  // the share can no longer pass maintenance.
  const capped = budget.capped && budget.maintenanceCap != null;
  // On the last day "the rest of the week" is nonsense, and the line gave no
  // number for today (S25 r23 TR-24). It says how much more today can take:
  // maintenance less what today already holds (target − left, Today's own
  // figures). Display only; the cap maths is core's (owner decision A).
  // Only once today is past its target (S25 r24 TR-24b): on an on-pace last
  // day it was a fourth number ("1,267 more at most") beside "867 left
  // today", and a first-timer could not tell which one to eat to.
  const capLine = !capped
    ? null
    : after == null
      ? budget.leftToday >= 0
        ? null
        : (() => {
          const room = Math.max(0, Math.round(budget.maintenanceCap! - (budget.dailyTarget - budget.leftToday)));
          const maintenance = formatNumber(budget.maintenanceCap!, locale);
          return room > 0
            ? t(capBy === 'plan' ? 'trends.budgetCappedLastPlan' : 'trends.budgetCappedLast', { maintenance, n: formatNumber(room, locale) })
            : t(capBy === 'plan' ? 'trends.budgetCappedLastReachedPlan' : 'trends.budgetCappedLastReached', { maintenance });
        })()
      : t(capBy === 'plan' ? 'trends.budgetCappedPlan' : 'trends.budgetCapped', { maintenance: formatNumber(budget.maintenanceCap!, locale) });
  // Where a share above the target comes from (S25 r14 TR-1, r17 TR-1b).
  const aboveTarget =
    after != null &&
    !over &&
    !short &&
    !capped &&
    !budget.perDayBelowFloor &&
    budget.perDaySuggested != null &&
    budget.perDaySuggested > budget.dailyTarget;
  // The budget's days: the week, or from day one in the account's first week
  // (UX r5 ignia-f-43-trends-new-OQ-1) — "Sun · 1 × 1,720", not 7 ×.
  const firstBudgetKey = (bars.find((b) => !b.preAccount) ?? bars[0]).dateKey;
  const weekRange = dayRange(firstBudgetKey, bars[bars.length - 1].dateKey, locale);
  return (
    <View style={styles.card} testID="budget-card">
      {/* The title INSIDE its card (S25 r3 TR-3), like every other card on
          the screen; it sat above the card as a section label. */}
      <Text style={styles.budgetTitle} accessibilityRole="header">{t('trends.budgetTitle')}</Text>
      {takeaway ? (
        <View style={styles.budgetTakeRow} testID={budget.perDayBelowFloor ? 'budget-below-floor' : 'budget-takeaway'}>
          {/* The earned moment (S25 r3 delight): a check that pops once when
              the week is on track. `usePulse` is still under Reduce Motion;
              the check and the sentence carry it without the bounce. */}
          {onTrack ? <OnTrackCheck color={colors.good} /> : null}
          <Text style={styles.budgetTake}>{keepUnitsTogether(takeaway)}</Text>
        </View>
      ) : null}
      {/* Right under the takeaway (TR-1c): on the last day there is no row
          below to carry it, and mid-week it must come before the capped
          "up to" figure is read as a goal. */}
      {capLine ? (
        <Text style={styles.sub} testID="budget-capped">
          {keepUnitsTogether(capLine)}
        </Text>
      ) : null}
      {/* Names the window: the Mon–Sun week, not the trailing seven days the
          card at the top reads — and where the week's total comes from
          ("7 × 2,331 kcal", S25 r6 TR-1). */}
      <Text
        style={styles.sub}
        accessibilityLabel={t(basis === 'target' ? 'trends.budgetWeekA11y' : basis === 'guide' ? 'trends.budgetWeekGuideA11y' : 'trends.budgetWeekCeilingA11y', {
          range: weekRange,
          total: formatNumber(budget.weeklyBudget, locale),
          target: formatNumber(budget.dailyTarget, locale),
        })}
        testID="budget-week"
      >
        {keepUnitsTogether(
          t(basis === 'target' ? 'trends.budgetWeek' : basis === 'guide' ? 'trends.budgetWeekGuide' : 'trends.budgetWeekCeiling', {
            range: weekRange,
            n: budget.budgetDays,
            target: formatNumber(budget.dailyTarget, locale),
          }),
        )}
      </Text>
      <AdaptiveRow style={[styles.kv, styles.kvWrap]} gap={2} accessibilityLabel={`${t('trends.budgetUsed')}, ${used}`} testID="budget-used-row">
        <Text style={[styles.kvLabel, styles.kvLabelNoSqueeze]}>{t('trends.budgetUsed')}</Text>
        {/* Label and figure each keep their line (UX r2 ignia-t-trends-U-HIER-2-1)
            and neither squeezes the other (UX r5 ignia-f-43-trends-new-M-TRUNC-1-1:
            "122 + 10,320 assumed of 12,040 kcal" left "Used this week" one
            letter per line). When the two do not fit side by side the row
            wraps: the label above, the figure under it, wrapping if it must. */}
        <Text style={[styles.kvValue, styles.kvValueWrap, stacked && styles.kvValueStacked]} testID="budget-used">{keepUnitsTogether(used)}</Text>
      </AdaptiveRow>
      {/* What "assumed" means, in the same group as the figure that says it
          (UX r5 ignia-t-trends-U-OTHER-1): it sat under the bars, a screen
          lower. */}
      {budget.unloggedDays > 0 ? (
        <Text style={styles.sub} testID="budget-assumed">
          {plural(t, locale, 'trends.budgetAssumed', budget.unloggedDays)}
        </Text>
      ) : null}
      {/* One adjustable element, not seven bars — a reader hears the week in a
          sentence and can step a day at a time (UX_AUDIT S18-5 made it one
          image; the review asked for the days back). The hairline is the
          target height (the bars scale so that target = 70% of the track),
          and its value is printed at the right end. An over-target day carries
          an outline and an underlined day letter as well as the red, so the
          cue survives colour-blindness; an unlogged past day is a dashed
          outline AT the target, because that is what the arithmetic assumed.
          Tap a day to open it in History (it was long-press only, and nothing
          said so); long-press is the system context menu on iOS. */}
      {/* A plain View with an id for the capture flow (S25 r25 CAP-2): the
          r24 scroll to 'budget-strip', which sits on the native
          accessible-chart view, never arrived (the frame was the Protein
          card) and its tap went nowhere. A plain View's id is what every
          other capture step finds. Not flattened, so the id exists. */}
      <View style={styles.barArea} collapsable={false} testID="budget-bar-area">
        {/* The target, named once at the top of the bar area (S25 r11 TB-2):
            in a gutter beside Sunday it wrapped to "Target / 2,331", its top
            line clipped above the strip, with the gutter's tick left as a
            stray dash. A key reads as a key: the line's own mark, then
            "Target 2,331" on one line, over the empty top of the tracks. */}
        <View style={styles.barKey} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <View style={styles.barKeyMark} />
          <Text style={styles.barTargetLabel} maxFontSizeMultiplier={CHART_TEXT_MAX_SCALE} numberOfLines={1} testID="budget-target-label">
            {t(basis === 'target' ? 'trends.chart.targetLabel' : basis === 'guide' ? 'trends.chart.guideLabel' : 'trends.chart.ceilingLabel', { kcal: formatNumber(budget.dailyTarget, locale) })}
          </Text>
        </View>
        <AccessibleChart {...stepper.a11y} descriptor={descriptor} style={[styles.barStrip, styles.barStripFlex]} testID="budget-strip">
          {bars.map((b, i) => {
            const h = b.calories > 0 && budget.dailyTarget > 0 ? Math.max(6, Math.min(100, (b.calories / budget.dailyTarget) * 70)) : 0;
            const over = b.calories > budget.dailyTarget;
            const column = (
              <Pressable
                key={b.dateKey}
                style={styles.barCol}
                onPress={() => onOpenDay(b.dateKey)}
                onLongPress={CONTEXT_MENUS ? undefined : () => { haptics.tap(); setMenuKey(b.dateKey); }}
                // Inside the adjustable element above, so never a separate stop.
                // `accessible={false}` alone is not enough on Android: a
                // pressable column stays focusable and TalkBack read MON…SUN as
                // seven stops with only the day name (S25 r17 TB-3). The
                // strip's own sentence and stepper carry each day.
                accessible={false}
                focusable={false}
                importantForAccessibility="no-hide-descendants"
                accessibilityElementsHidden
                testID={`budget-bar-${b.dateKey}`}
              >
                {b.preAccount ? (
                  // Before day one (UX r5 ignia-f-43-trends-new-OQ-1): no
                  // track, no target — the day is outside the budget.
                  <View style={[styles.barTrack, styles.barTrackEmpty]} testID={`budget-bar-before-${b.dateKey}`} />
                ) : (
                <View style={styles.barTrack}>
                  {b.assumed ? (
                    <View style={styles.barAssumed} testID={`budget-bar-assumed-${b.dateKey}`} />
                  ) : (
                    <View
                      style={[
                        styles.barFill,
                        // `good` on the track instead of the bright `ring`:
                        // light `ring` on the track measured 2.26:1, under the
                        // 3:1 a graphical object needs (WCAG 1.4.11).
                        { height: `${h}%`, backgroundColor: over ? colors.danger : colors.good, opacity: b.elapsed ? 1 : 0.3 },
                        over && styles.barFillOver,
                      ]}
                      testID={over ? `budget-bar-over-${b.dateKey}` : undefined}
                    />
                  )}
                  {/* The target, as the habit strips draw their median: a full-
                      strength ink line over a card-colour halo. `ink` at 55%
                      measured 2.07:1 over a `good` bar — gone exactly where
                      it mattered (WCAG 1.4.11). */}
                  <MedianLine bottomPct={70} />
                </View>
                )}
                {/* Short names, not letters (S25 r13 TR-5): "T T" and "S S"
                    named no day. */}
                {/* Today's bar says "Today" (S25 r20 TR-18): a partial day
                    under its weekday read as an under-eaten one. */}
                <Text
                  style={[styles.barDay, over && styles.barDayOver, i === budget.daysElapsed - 1 && styles.barDayToday, b.preAccount && styles.barDayBefore]}
                  maxFontSizeMultiplier={CHART_TEXT_MAX_SCALE}
                  numberOfLines={1}
                  // Shrinks to fit a narrow column rather than cutting "TOD…"
                  // (UX r2 ignia-t-trends-M-TRUNC-1-1, iPhone SE).
                  adjustsFontSizeToFit
                  minimumFontScale={0.7}
                  testID={i === budget.daysElapsed - 1 ? 'budget-bar-today' : undefined}
                >
                  {i === budget.daysElapsed - 1 ? t('trends.budgetTodayBar') : weekdayShort(b.dateKey, locale)}
                </Text>
              </Pressable>
            );
            if (!CONTEXT_MENUS) return column;
            // iOS: the system menu, the day's sentence as its preview. The
            // outer View keeps the column's share of the row — the menu's
            // native wrapper would otherwise size to its content.
            return (
              <View key={b.dateKey} style={styles.barSlot}>
                <ContextMenu
                  title={dayLabel(b.dateKey, locale)}
                  actions={[{ key: 'open', title: t('trends.chart.openDayAction'), icon: 'calendar', onPress: () => onOpenDay(b.dateKey) }]}
                  preview={
                    <View style={styles.menuPreview}>
                      <Text style={styles.menuPreviewText}>{labelAt(i)}</Text>
                    </View>
                  }
                  previewSize={{ width: 300, height: 88 }}
                  onPreviewPress={() => onOpenDay(b.dateKey)}
                >
                  {column}
                </ContextMenu>
              </View>
            );
          })}
        </AccessibleChart>
      </View>
      {/* The bars open a day; nothing said so (S25 r5 TR-5) — the same line
          the maintenance chart carries. */}
      <Text style={styles.weekHint} testID="budget-tap-hint">{t('trends.chart.budgetTapHint')}</Text>
      {menuKey && !CONTEXT_MENUS ? (
        <View style={styles.menu}>
          <PressScale
            style={styles.menuBtn}
            accessibilityRole="button"
            onPress={() => { const k = menuKey; setMenuKey(null); onOpenDay(k); }}
            testID="budget-open-day"
          >
            <Text style={styles.menuText}>{menuLabel}</Text>
          </PressScale>
          <PressScale style={styles.menuClose} accessibilityRole="button" accessibilityLabel={t('a11y.close')} onPress={() => setMenuKey(null)}>
            <Svg width={12} height={12}>
              <SvgLine x1={1} y1={1} x2={11} y2={11} stroke={colors.muted} strokeWidth={1.5} />
              <SvgLine x1={11} y1={1} x2={1} y2={11} stroke={colors.muted} strokeWidth={1.5} />
            </Svg>
          </PressScale>
        </View>
      ) : null}
      {/* The last day, within budget (S25 r22 TR-19b): the sentence above
          already leads with today's number, so no row repeats it and the
          card ends at the bars. */}
      {after == null && !over ? null : <View style={styles.divider} />}
      {after == null && !over ? null : (
      <AdaptiveRow style={styles.kv} testID="budget-remaining-row">
        <Text style={[styles.kvLabel, styles.kvLabelBlock]}>{t('trends.budgetRemaining')}</Text>
        {/* Same pair as the insights tile: `good`, not `accent`, against
            `danger` — the sign glyph below is the non-colour cue. */}
        <Text style={[styles.kvValue, styles.kvValueKeep, { color: budget.remaining < 0 ? colors.danger : colors.good }]}>
          {budget.remaining < 0 ? '−' : ''}
          {formatNumber(Math.abs(Math.round(budget.remaining)), locale)}{' '}{t('trends.kcalUnit')}
        </Text>
      </AdaptiveRow>
      )}
      {/* Remaining splits into the two rows below, and they add back up
          (S25 r6 TR-1): today's "left" exactly as Today prints it, then the
          per-day figure for each day after today. The value keeps its width
          and a long label wraps (S25 r5 TR-4). */}
      {after == null && !over ? null : (
        <AdaptiveRow style={styles.kv} testID="budget-left-today-row">
          <Text style={[styles.kvLabel, styles.kvLabelBlock]}>{leftTodayLabel}</Text>
          <Text style={[styles.kvValue, styles.kvValueKeep]} testID="budget-left-today">
            {`${leftTodayText} ${t('trends.kcalUnit')}`}
          </Text>
        </AdaptiveRow>
      )}
      {after != null ? (
        <AdaptiveRow style={styles.kv} testID="budget-per-day-row">
          <Text style={[styles.kvLabel, styles.kvLabelBlock]}>{thenLabel}</Text>
          <Text style={[styles.kvValue, styles.kvValueKeep, capped && styles.kvValueQuiet]} testID="budget-per-day">
            {/* "about" when the share is rounded (S25 r7 TR-11): 867 + 5 × 2,370
                is 12,717 against Remaining's 12,716. "up to", muted, when it is
                capped at maintenance (TR-1c): a ceiling, not a goal. */}
            {over || short
              ? t('trends.budgetOver')
              : capped
                ? t('trends.budgetUpTo', { value: `${perDay} ${t('trends.kcalUnit')}` })
                : budget.perDayRounded
                  ? t('trends.budgetAbout', { value: `${perDay} ${t('trends.kcalUnit')}` })
                  : `${perDay} ${t('trends.kcalUnit')}`}
          </Text>
        </AdaptiveRow>
      ) : null}
      {/* A per-day share above the daily target says where it came from (S25
          r14 TR-1): "Each day, Sat–Sun 2,783 kcal" sat under a 2,731
          maintenance with no word on why, and read as "eat above maintenance". */}
      {/* Above MAINTENANCE it was "eat at a surplus" to a user who is losing
          (S25 r17 TR-1b … r20 TR-15b); since TR-1c the share stops at
          maintenance and the capped line above says so instead. */}
      {aboveTarget ? (
        <Text style={styles.sub} testID="budget-above-target-why">
          {keepUnitsTogether(t(basis === 'target' ? 'trends.budgetAboveTargetWhy' : basis === 'guide' ? 'trends.budgetAboveGuideWhy' : 'trends.budgetAboveCeilingWhy', { target: formatNumber(budget.dailyTarget, locale) }))}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * The weekly budget's earned moment (S25 r3): a check that pops once, on
 * arrival, beside "On track". `usePulse` does nothing under Reduce Motion, so
 * the check simply sits there; no haptic, because nothing was pressed. Hidden
 * from a screen reader — the sentence beside it says "On track".
 */
function OnTrackCheck({ color }: { color: string }) {
  const [style, pulse] = usePulse(1.35);
  useEffect(() => {
    pulse();
  }, [pulse]);
  return (
    <Animated.View style={[{ paddingTop: 1 }, style]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="budget-on-track">
      <Glyph ios="checkmark.circle.fill" android="checkmark-circle" size={18} color={color} />
    </Animated.View>
  );
}

const createStyles = ({ colors, shadow, scheme }: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.paper },
    // The top padding is the ROW's, not the title's: on the title it pushed the
    // text's centre 6 pt below the icons' (`alignItems: 'center'`), where
    // Today's sit on the title line (S21 simulator QA).
    headerRow: { ...contentColumn, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingRight: space.xl, paddingTop: space.md, paddingBottom: space.xs },
    // Pinned to the header's foot; its opacity follows the scroll.
    headerEdge: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 1, backgroundColor: colors.line, pointerEvents: 'none' },
    // Pushes the "?" up against the avatar instead of leaving it stranded in
    // the middle of the row, which `space-between` would otherwise do.
    // A real TARGET box around the 24 pt glyph, not slop — Body's header button.
    headerHelp: { marginLeft: 'auto', marginRight: space.xs, minWidth: TARGET, minHeight: TARGET, alignItems: 'center', justifyContent: 'center' },
    title: { fontFamily: type.display, fontSize: font.h1, color: colors.ink, paddingHorizontal: space.xl },
    // `paddingBottom` is FAB_BAND, not `space.xl`: the floating + button
    // overhangs the scroll area, and 24 dp left the last element under it.
    // That is #96 — the Coach row was untappable — and it caught the fasting
    // card's footer too once #98 added a sixth element below Coach.
    // `paddingBottom` is set at the ScrollView: `tabTailBand` needs the
    // safe-area inset (UX r3: the old band left ~200 pt under the last card).
    body: { ...contentColumn, padding: space.xl, gap: space.sm },
    error: { color: colors.danger, fontSize: font.small, flex: 1 },
    errorRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
    retryBtn: { borderWidth: 1, borderColor: colors.ink, borderRadius: radius.pill, paddingHorizontal: space.md, minHeight: TARGET, justifyContent: 'center' },
    retryText: { fontSize: font.small, fontWeight: '700', color: colors.ink },
    // Hero
    heroPanel: { backgroundColor: colors.heroPanel, borderWidth: 1, borderColor: colors.heroEdge, borderRadius: radius.xl, paddingVertical: space.xl, paddingHorizontal: space.lg, alignItems: 'center', gap: space.xs, ...shadow.e2 },
    heroTop: { alignItems: 'center', gap: space.xs, alignSelf: 'stretch' },
    hero: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'center', gap: space.xs, marginTop: space.xs },
    heroValue: { fontFamily: type.display, fontSize: 52, color: colors.heroText, lineHeight: 56 },
    heroUnit: { fontSize: font.h2, color: colors.heroMuted, marginBottom: space.sm },
    heroCi: { textAlign: 'center', color: colors.heroMuted, fontSize: font.small, fontVariant: ['tabular-nums'] },
    heroCaption: { textAlign: 'center', color: colors.heroMuted, fontSize: font.small },
    heroHint: { textAlign: 'center', color: colors.heroMuted, fontSize: font.small, marginTop: space.xs },
    // `small`, not `tiny` — 12 pt is the theme's eyebrow size, and these are
    // sentences (sim review 2026-10-06). Full `heroMuted`, no extra fade: at
    // 0.8 it dropped under AA on the panel.
    heroSub: { textAlign: 'center', color: colors.heroMuted, fontSize: font.small },
    breakdown: { alignSelf: 'stretch', gap: 2, marginTop: space.sm },
    workIntro: { color: colors.heroMuted, fontSize: font.small, marginBottom: space.xs },
    workRow: { justifyContent: 'space-between', paddingVertical: 2 },
    // The "= burned" row sits under a rule, as a sum does.
    workRowTotal: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.heroMuted, paddingTop: space.xs, marginTop: 2 },
    workLabel: { color: colors.heroMuted, fontSize: font.small, flexShrink: 1 },
    workValue: { color: colors.heroText, fontSize: font.small, fontVariant: ['tabular-nums'], textAlign: 'right', flexShrink: 0 },
    workStrong: { color: colors.heroText, fontWeight: '700' },
    methodToggle: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: TARGET, paddingHorizontal: space.md },
    methodToggleText: { color: colors.heroText, fontSize: font.small, fontWeight: '700', textDecorationLine: 'underline' },
    heroChips: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap', justifyContent: 'center', marginTop: space.sm },
    trendChip: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm, maxWidth: '100%', flexShrink: 1, backgroundColor: colors.heroTrack, borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: space.xs },
    // Large text: label over value, a rounded box rather than a pill.
    trendChipStacked: { flexDirection: 'column', alignItems: 'center', gap: 2, borderRadius: radius.md },
    trendChipLabel: { fontSize: font.small, color: colors.heroMuted },
    trendChipValue: { fontSize: font.small, color: colors.heroText, fontFamily: type.heading },
    badge: { backgroundColor: colors.heroTrack, borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: 3 },
    // Sentence case, as Today writes the same status (S25 r6 TR-7).
    badgeBlock: { borderRadius: radius.sm, paddingVertical: space.xs, marginBottom: space.xs },
    badgeText: { color: colors.heroText, fontSize: font.small, fontWeight: '600' },
    section: { fontSize: font.small, color: colors.muted, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, marginTop: space.lg, marginBottom: space.xs },
    card: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: space.lg, gap: space.sm },
    // Stat tiles
    tileRow: { flexDirection: 'row', alignItems: 'stretch' },
    tileRowStacked: { flexDirection: 'column', gap: space.sm },
    tileDivider: { width: 1, backgroundColor: colors.line, marginHorizontal: space.md },
    tile: { flex: 1, gap: space.xs },
    tileLabel: { fontSize: font.small, color: colors.muted, fontWeight: '600' },
    tileValueRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 3 },
    tileValue: { fontFamily: type.display, fontSize: font.h1, color: colors.ink, flexShrink: 1 },
    tileUnit: { fontSize: font.small, color: colors.muted, marginBottom: 4 },
    tileSub: { fontSize: font.small, color: colors.muted },
    // A locked tile: a dashed outline in `lineStrong` (3.3:1 on card) with the
    // unlock condition inside — never a filled bar that reads as loading.
    tileLocked: { minHeight: TARGET, justifyContent: 'center', borderRadius: radius.sm, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.lineStrong, paddingHorizontal: space.sm, paddingVertical: space.xs, marginVertical: 2 },
    tileLockedText: { fontSize: font.small, color: colors.muted },
    weekNudge: { fontSize: font.body, color: colors.ink, fontWeight: '600' },
    weekHint: { fontSize: font.small, color: colors.muted },
    divider: { height: 1, backgroundColor: colors.line, marginVertical: space.xs },
    // The week's numbers inside the answer card (S25 r2): no card of their own.
    weekFace: { gap: space.sm },
    // A real target, left-aligned under the numbers it opens.
    weekMore: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: space.xs, minHeight: TARGET },
    weekMoreText: { fontSize: font.small, color: colors.teal, fontWeight: '700' },
    weekLine: { fontSize: font.small, color: colors.ink },
    dayPair: { gap: space.xs, marginTop: space.xs },
    budgetBlock: { gap: space.xs, marginTop: space.lg },
    // The Sleep, water and fasting disclosure row: a full-width target, the
    // section label's size so it reads as one more heading, not a card.
    habitsToggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, minHeight: TARGET, marginTop: space.lg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
    habitsToggleText: { flex: 1, fontSize: font.body, color: colors.ink, fontWeight: '700' },
    // The chart cards' title and readout styles (`TrendsCharts`), so the
    // budget reads as one of them.
    budgetTitle: { fontFamily: type.heading, fontSize: font.body, color: colors.ink },
    budgetTakeRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.xs },
    budgetTake: { flex: 1, fontSize: font.small, color: colors.ink, fontWeight: '600' },
    kv: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
    kvLabel: { fontSize: font.body, color: colors.muted, flexShrink: 1 },
    kvLabelBlock: { flexShrink: 1, gap: 1 },
    kvHint: { fontSize: font.small, color: colors.faint },
    kvValue: { fontSize: font.body, color: colors.ink, fontWeight: '700', flexShrink: 1, textAlign: 'right' },
    kvValueKeep: { flexShrink: 0 },
    // A row that wraps rather than squeezes (UX r5 M-TRUNC-1-1): line breaks
    // are decided on each side's one-line width, so a value too long to sit
    // beside its label drops under it, right-aligned, and may wrap there.
    kvWrap: { flexWrap: 'wrap', rowGap: 2 },
    kvLabelNoSqueeze: { flexShrink: 0, maxWidth: '100%' },
    kvValueWrap: { flexGrow: 1, flexShrink: 1, maxWidth: '100%' },
    // Under its label it starts where the label does.
    kvValueStacked: { textAlign: 'left' },
    // A ceiling, not a goal (S25 r18 TR-1c): regular weight, muted.
    kvValueQuiet: { color: colors.muted, fontWeight: '400' },
    sub: { fontSize: font.small, color: colors.faint },
    // Pro row / cards
    proRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: TARGET },
    proRowText: { flex: 1, fontSize: font.small, color: colors.muted, fontWeight: '600' },
    activityProgress: { fontSize: font.small, color: colors.muted, marginTop: space.sm, paddingHorizontal: space.xs },
    // Activity-level correction card (sits directly under the hero it changes)
    correctionCard: { flexDirection: 'row', gap: space.md, marginTop: space.md, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg, padding: space.lg },
    correctionTitle: { fontSize: font.body, fontWeight: '700', color: colors.ink },
    correctionBody: { fontSize: font.small, color: colors.muted },
    correctionEvidence: { fontSize: font.small, color: colors.muted, marginTop: space.xs },
    correctionActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm, marginTop: space.md },
    // Both 44pt — they were ~33.
    correctionPrimary: { backgroundColor: colors.slab, borderWidth: 1, borderColor: colors.slabLine, borderRadius: radius.md, minHeight: TARGET, justifyContent: 'center', paddingHorizontal: space.lg },
    correctionPrimaryText: { color: colors.onSlab, fontSize: font.small, fontWeight: '700' },
    correctionDismiss: { minHeight: TARGET, justifyContent: 'center', paddingHorizontal: space.md },
    correctionDismissText: { color: colors.muted, fontSize: font.small, fontWeight: '600' },
    proCard: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.lg, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg, padding: space.lg },
    proIcon: { width: 38, height: 38, borderRadius: radius.md, backgroundColor: colors.slab, alignItems: 'center', justifyContent: 'center' },
    proCardTitle: { fontSize: font.body, fontWeight: '700', color: colors.ink },
    proCardSub: { fontSize: font.small, color: colors.muted, marginTop: 1 },
    proPill: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: colors.accent, borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: 3 },
    // Uppercase by style, not by a literal "PRO" in the JSX: the word is `pro.badge`.
    proPillText: { color: colors.onInk, fontSize: font.tiny, fontWeight: '800', letterSpacing: 0.5, textTransform: 'uppercase' },
    // Coach button
    // Light: the ink button. Dark: `ink` is cream there, and a cream slab at
    // the foot of the page outshone the hero (S25 DK-3) — a card-toned fill
    // with an ink border carries the same weight without the glare.
    coachBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: space.sm,
      marginTop: space.lg,
      backgroundColor: colors.slab,
      borderWidth: 1,
      borderColor: colors.slabLine,
      borderRadius: radius.md,
      paddingVertical: space.md,
      minHeight: TARGET,
    },
    coachBtnText: { color: colors.onSlab, fontSize: font.body, fontWeight: '700' },
    // The page's one range control, above the charts it sets.
    rangeBlock: { gap: space.xs, marginTop: space.md },
    rangeHeading: { fontSize: font.small, color: colors.muted, fontWeight: '700' },
    // Budget bars. The strip grows with its day letters (no fixed outer
    // height) so a larger text size cannot clip them; the TRACK stays fixed,
    // because the bar heights are fractions of it.
    barArea: { marginVertical: space.xs, gap: space.xs },
    barStripFlex: { alignSelf: 'stretch' },
    // The target's key: the bars' own target mark (an ink hairline), then
    // its name and value, right-aligned over the tracks.
    barKey: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: space.xs },
    barKeyMark: { width: 14, height: 1.5, backgroundColor: colors.ink },
    barStrip: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
    barCol: { flex: 1, alignItems: 'center', gap: 4 },
    barTrack: { width: '55%', height: BAR_TRACK_H, borderRadius: radius.sm, backgroundColor: colors.line, justifyContent: 'flex-end', overflow: 'hidden' },
    barFill: { width: '100%', borderRadius: radius.sm },
    barTrackEmpty: { backgroundColor: 'transparent' },
    barPlaceholder: { width: '100%', borderRadius: radius.sm, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.lineStrong },
    barFillOver: { borderWidth: 1.5, borderColor: colors.ink },
    // An unlogged past day: an outline at the target height (70%), dashed —
    // "assumed", drawn as exactly what the arithmetic assumed.
    barAssumed: { width: '100%', height: '70%', borderRadius: radius.sm, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.lineStrong },
    // A column's share of the row when it is wrapped in a native context menu.
    barSlot: { flex: 1 },
    barTargetLabel: { fontSize: font.tiny, color: colors.muted, fontWeight: '700' },
    barDayOver: { textDecorationLine: 'underline', fontWeight: '800', color: colors.ink },
    barDay: { fontSize: font.tiny, color: colors.faint, textTransform: 'uppercase' },
    barDayToday: { color: colors.ink, fontWeight: '800' },
    // A day before the account (UX r5 OQ-1): greyed, outside the budget.
    barDayBefore: { opacity: 0.55 },
    menu: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: space.xs },
    menuBtn: { minHeight: TARGET, justifyContent: 'center', paddingHorizontal: space.md, borderRadius: radius.pill, backgroundColor: colors.slab, borderWidth: 1, borderColor: colors.slabLine },
    menuText: { color: colors.onSlab, fontSize: font.small, fontWeight: '700' },
    menuClose: { minHeight: TARGET, minWidth: TARGET, alignItems: 'center', justifyContent: 'center' },
    menuPreview: { flex: 1, justifyContent: 'center', padding: space.md, backgroundColor: colors.card },
    menuPreviewText: { fontSize: font.small, color: colors.ink, fontWeight: '600' },
    clipNote: { fontSize: font.small, color: colors.muted, marginTop: space.xs, paddingHorizontal: space.xs },
    streakRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
    streakText: { fontSize: font.small, color: colors.ink, fontWeight: '600', flexShrink: 1 },
  });
