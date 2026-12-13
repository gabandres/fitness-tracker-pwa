import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { router, useLocalSearchParams, useScrollToTop } from 'expo-router';
import { Platform, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  type Measurement,
  type UnitSystem,
  type WeightPace,
  bodyWeightUnit,
  addDays,
  calendarDateKey,
  extremeSince,
  parseYmd,
  toDisplayMeasure,
  toDisplayWeight,
  trendMilestoneCrossed,
  trendStepLb,
  withUnit,
} from '@macrolog/core';
import { BodyFatCard, fieldList } from '@/components/body/BodyFatCard';
import { type BodyChartTerm, BodyGlossary } from '@/components/body/BodyGlossary';
import { Glyph } from '@/components/charts/Glyph';
import { paceText } from '@/components/charts/trend-copy';
import { BodyIcon } from '@/components/body/BodyIcon';
import { BodySkeleton } from '@/components/body/BodySkeleton';
import { HealthFooter } from '@/components/body/HealthFooter';
import { HistoryRow } from '@/components/body/HistoryRow';
import { type HistorySection, HistorySheet } from '@/components/body/HistorySheet';
import { MEASURE_FIELDS, type MeasureKey, MeasurementSheet, measureLine } from '@/components/body/MeasurementSheet';
import { MeasurementSiteSheet } from '@/components/body/MeasurementSiteSheet';
import { MeasurementTrends, measurementSeries } from '@/components/body/MeasurementTrends';
import { ROW_PREVIEW_WIDTH, RowPreview, rowPreviewHeight } from '@/components/body/RowPreview';
import { WeightChart } from '@/components/body/WeightChart';
import { WeightSheet } from '@/components/body/WeightSheet';
import { HomeCheckInCard } from '@/components/HomePlanCards';
import { GoalMilestonePrompt } from '@/components/GoalMilestonePrompt';
import { MaintenanceSwitchCard } from '@/components/MaintenanceSwitchCard';
import { HeaderAvatar } from '@/components/HeaderAvatar';
import { HeaderIconButton } from '@/components/HeaderIconButton';
import { OfflineBanner } from '@/components/OfflineBanner';
import { showToast } from '@/components/Toast';
import { type WeighIn, useBody } from '@/hooks/useBody';
import { useMilestoneRecord } from '@/hooks/useMilestones';
import { useAuth } from '@/lib/auth';
import { FEATURES, isFeatureOn } from '@/lib/features';
import { recordMilestone, switchToMaintenance } from '@/lib/ledger';
import { type I18nKey, type Locale, type TFn, useLocale, useT } from '@/i18n';
import { checkInToday, dayBoundaryOf, homePlanOf, isMaintaining, isTravelDay, travelPeriodsOf, travelWeightNoteTrip, weightRangesWithData } from '@macrolog/core';
import * as haptics from '@/lib/haptics';
import { captureError } from '@/lib/sentry';
import { isAnySheetActive, onSheetsIdle } from '@/lib/sheet-portal';
import { announce } from '@/lib/a11y';
import { track } from '@/lib/analytics';
import { useUnitSystem } from '@/lib/use-unit-system';
import { measureUnitLabel } from '@/lib/unit-labels';
import { useSetParamsWhenReady } from '@/lib/route-params';
import { CountUpText, enterUp, usePulse } from '@/lib/motion';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { contentColumn, font, radius, space, TARGET, type } from '@/theme';
import { formatDate, formatDayRange, formatNumber, localeTag } from '@/lib/date-format';
import { tabTailBand } from '@/lib/glass';
import { HERO_TEXT_MAX_SCALE, useLargeTitle, useStacked } from '@/lib/font-scale';
import { Touchable } from '@/components/Touchable';
import { AdaptiveRow } from '@/components/AdaptiveRow';
import { Heading } from '@/components/Heading';

/**
 * Formatters cached per locale (Body review, Pf2). `toLocaleDateString` builds
 * an `Intl.DateTimeFormat` on every call, and the history renders one per row
 * per render.
 */
const DAY_FORMATS = new Map<Locale, Intl.DateTimeFormat>();

/** Tape values at one fixed decimal, so a column reads 41.0 / 41.2, never 41 /
 *  41.2 (S25 TB-13). */
const ONE_DECIMAL = { minimumFractionDigits: 1, maximumFractionDigits: 1 } as const;

/** Scroll distance over which the header's bottom hairline fades in (Trends'). */
const HEADER_EDGE_FADE = 12;
/** The Measurements heading shares its row with a chevron: the 2 × 24 gutter,
 *  the chevron and its gap (S25 AX-3, "Measure / ments"). */
const MEASURE_HEAD_INSET = 104;
function dayLabel(dateKey: string, locale: Locale): string {
  let f = DAY_FORMATS.get(locale);
  if (!f) {
    try {
      f = new Intl.DateTimeFormat(localeTag(locale), {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      });
      DAY_FORMATS.set(locale, f);
    } catch {
      return formatDate(parseYmd(dateKey), locale, { weekday: 'short', month: 'short', day: 'numeric' });
    }
  }
  return f.format(parseYmd(dateKey));
}

/** One decimal in the user's locale — "180.4", "81,8" (bug 13 / C2). Every
 *  number on this screen goes through here or `formatNumber`; the rows, the
 *  goal rail, the trend chip and the sheet preview used `toFixed` or the raw
 *  number and wrote a point where Brazil writes a comma. */
function wt(lb: number, unitSystem: UnitSystem, locale: Locale): string {
  return formatNumber(toDisplayWeight(lb, unitSystem), locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/** The spoken direction of a series, for a chart's text alternative. The
 *  0.1 lb deadband is Body's "holding steady" band. */
export function trendKey(series: readonly (number | null | undefined)[]): I18nKey {
  const nums = series.filter((v): v is number => typeof v === 'number');
  if (nums.length < 2) return 'a11y.trend.flat';
  const d = nums[nums.length - 1] - nums[0];
  return d < -0.1 ? 'a11y.trend.down' : d > 0.1 ? 'a11y.trend.up' : 'a11y.trend.flat';
}

/**
 * The hero's one sentence: "Losing 1.4 lb a week (last 4 weeks). At this
 * pace: 172 lb around Jan 3." Since S25 r2 (TB-1) it states THE pace — core's
 * `weightPace`, the number Trends states too, in `paceText`'s words — where
 * it used to state the trend line's change over 28 days ("Down 4.9 lb in 4
 * weeks"), a fifth figure for the same question. The goal date comes from the
 * same fit, and is named only when the pace heads toward the goal.
 */
/** The day the pace reaches the goal, only when it heads toward it: the
 *  hero's sentence names it, and the chart's dash ends there (S25 r6 BD-1).
 *
 *  Counted from `fromLb` — the trend weight the "N lb to go from your trend"
 *  line counts from — when the caller has one, so "7.2 lb to go" at 1.4 lb a
 *  week and the date agree on screen (S25 r7 BD-5: the fit's own current value
 *  sat lower than the trend shown, and the date came two days early). The fit
 *  still gates it: no date when the fit itself names none (too far, diverging). */
export function goalEtaKey(
  pace: WeightPace | null | undefined,
  goalLb: number | null,
  fromLb?: number | null,
): string | null {
  const goalKey = pace?.projection.goalDateKey ?? null;
  if (pace == null || goalLb == null || goalKey == null) return null;
  const from = fromLb ?? pace.projection.currentFittedLb;
  const toward = (pace.direction === 'down' && goalLb < from) || (pace.direction === 'up' && goalLb > from);
  if (!toward) return null;
  if (fromLb == null || pace.lbPerWeek === 0) return goalKey;
  const days = Math.ceil((Math.abs(from - goalLb) / Math.abs(pace.lbPerWeek)) * 7);
  return calendarDateKey(addDays(parseYmd(pace.projection.lastDateKey), days));
}

function takeawayText(
  pace: WeightPace,
  goalLb: number | null,
  fromLb: number | null,
  unitSystem: UnitSystem,
  t: TFn,
  locale: Locale,
): string {
  const lead = `${paceText(pace.lbPerWeek, unitSystem, t, locale)}.`;
  const goalKey = goalEtaKey(pace, goalLb, fromLb);
  if (goalLb == null || goalKey == null) return lead;
  return `${lead} ${t('pace.goal', {
    // A goal reads as a round target ("172 lb"), not "172.0".
    goal: formatNumber(toDisplayWeight(goalLb, unitSystem), locale, { maximumFractionDigits: 1 }),
    unit: bodyWeightUnit(unitSystem),
    date: formatDate(parseYmd(goalKey), locale, { month: 'short', day: 'numeric' }),
  })}`;
}

/** "Nov 30" that never breaks between the month and the day (S25 r2 TB-8:
 *  "No change since Nov ↵ 3"). */
function shortDateKeep(d: Date, locale: Locale): string {
  return formatDate(d, locale, { month: 'short', day: 'numeric' }).replace(/ /g, '\u00a0');
}

/**
 * The collapsed Measurements line (S25 r2 structural): the last tape's day
 * and the one change that matters — the first site, in the sheet's order
 * (waist leads), with two readings to compare. "Last taped Nov 30 · Waist
 * 33.3 in, −1.2 in since Nov 3". Null with nothing saved.
 */
export function measurementSummary(
  measurements: readonly Measurement[],
  unitSystem: UnitSystem,
  t: TFn,
  locale: Locale,
): string | null {
  if (measurements.length === 0) return null;
  const newest = measurements.reduce((a, b) => (b.date.getTime() > a.date.getTime() ? b : a));
  const date = shortDateKeep(newest.date, locale);
  const unit = measureUnitLabel(unitSystem, t);
  for (const f of MEASURE_FIELDS) {
    const series = measurementSeries(measurements, f.key);
    if (series.length < 2) continue;
    const first = toDisplayMeasure(series[0].weightLb, unitSystem);
    const last = toDisplayMeasure(series[series.length - 1].weightLb, unitSystem);
    const d = last - first;
    const n = formatNumber(Math.abs(d), locale, ONE_DECIMAL);
    // "Waist 33.3 in (−1.2 since Nov 5)" (S25 r12 BD-5): with "Last taped
    // Dec 2 ·" in front it wrapped to a lone "Nov 5".
    return t('body.measureSummaryChange', {
      site: t(f.labelKey),
      value: formatNumber(last, locale, ONE_DECIMAL),
      unit,
      delta: Math.abs(d) < 0.05 ? '±0' : `${d < 0 ? '−' : '+'}${n}`,
      since: shortDateKeep(parseYmd(series[0].dateKey), locale),
    });
  }
  return t('body.measureSummary', { date });
}

/** "September 2026" — the history sheet's month headers. */
function monthLabel(dateKey: string, locale: Locale): string {
  return formatDate(parseYmd(dateKey), locale, { month: 'long', year: 'numeric' });
}

function groupByMonth<T>(items: readonly T[], keyOf: (item: T) => string, locale: Locale): HistorySection<T>[] {
  const out: HistorySection<T>[] = [];
  let current: { ym: string; section: HistorySection<T> } | null = null;
  for (const item of items) {
    const key = keyOf(item);
    const ym = key.slice(0, 7);
    if (!current || current.ym !== ym) {
      current = { ym, section: { title: monthLabel(key, locale), data: [] } };
      out.push(current.section);
    }
    current.section.data.push(item);
  }
  return out;
}

/** Wait at most `ms` for a best-effort fact; the receipt must not hang on it. */
function within<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([p, new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);
}

/** A stable stand-in for a missing `loadAllHistory` (stale mocks, partial
 *  cached state), so the chart's memo is not defeated by a fresh closure. */
const NO_OP = () => {};
const NO_WEIGH_INS: WeighIn[] = [];

/** The longest a history-sheet → editor hand-off waits for the first sheet to
 *  finish dismissing before opening anyway (see `fromSheet`). */
const SHEET_HANDOFF_MAX_MS = 1200;

/** Rows shown before "Show all". */
const MEASURE_PREVIEW = 4;
// 1 (UX r1 8 → 5, r2 5 → 3, r3 3 → 2, r5 2 → 1, ignia-t-body-M-LEN-2-1,
// M-LEN-1): the chart above already plots every weigh-in and "Show all (n)"
// on the heading opens the list; at 2 rows Body was still ~1.62 screens, and
// the owner's bar is 1.5. The newest row stays: it is the one a user edits.
const WEIGH_PREVIEW = 1;

/** Remount boundary for Retry — see Today for why a `key` bump is the
 *  mechanism (the feed hooks expose no reload; UX_AUDIT S18-7). */
export default function Body() {
  const [attempt, setAttempt] = useState(0);
  return <BodyScreen key={attempt} onRetry={() => setAttempt((a) => a + 1)} />;
}

function BodyScreen({ onRetry }: { onRetry: () => void }) {
  const body = useBody();
  const {
    loading,
    error,
    currentWeight,
    todayWeight,
    setWeight,
    measurements,
    bodyFat,
    bodyFatGap,
    bodyFatMissing,
    bodyFatShown: bodyFatShownAny,
    addMeasurement,
    updateMeasurement,
    deleteMeasurement,
    projection,
    goalProgress,
    goalCrossed,
  } = body;
  // Defaults for every field added by the 2026-10-04 review, so a stale mock or
  // a partial cached state renders the old screen rather than throwing.
  // A module constant, not a fresh `[]`: React Compiler reads a new array
  // as one that may still be mutated, and then could not keep the
  // `weighInSections` memo below — it skipped the whole screen.
  const weighIns = body.weighIns ?? NO_WEIGH_INS;
  const insets = useSafeAreaInsets();
  const weights = body.weights ?? {};
  const weightPoints = body.weightPoints ?? [];
  const trendPoints = body.trendPoints ?? [];
  const trendWeight = body.trendWeight ?? null;
  const consistency = body.consistency ?? null;
  const todayKey = body.todayKey ?? weighIns[0]?.dateKey ?? '';
  const latestKey = body.currentWeightDateKey ?? weighIns[0]?.dateKey ?? null;
  // Only the flag is read now: Body's sleep chip went with S25 TB-4 (S24-11) —
  // sleep lives on Trends and Today, and its average beside the weight read as
  // one more weight fact.
  const sleepWeek = body.sleepWeek ?? { nights: 0, flag: false };
  // The chart is memoized; an inline `() => body.loadAllHistory?.()` was a new
  // prop every render and rebuilt its labels and audio graph each time a sheet
  // opened (Body re-score, bug 5).
  const loadAllHistory = body.loadAllHistory ?? NO_OP;

  const { user, profile, isAdmin } = useAuth();
  // The home plan's tape check-in (core `home-plan.ts`, 2026-11-18): due on
  // its day, shown for a week, against the plan's baseline.
  const checkIn = useMemo(() => checkInToday(homePlanOf(profile as { homePlan?: unknown } | null), todayKey), [profile, todayKey]);
  // A trip under way or just ended (S25 r13 VAC-12): its weigh-ins are dots
  // but not the trend (`useBody`'s `homeWeights`). Trends' maintenance line
  // said so; the weight card itself did not.
  const travelNoteTrip = useMemo(() => (todayKey ? travelWeightNoteTrip(todayKey, travelPeriodsOf(profile)) : null), [profile, todayKey]);
  // ADR-0043: the measured body-fat field ships with composition maintenance.
  const showBodyFat = isFeatureOn(FEATURES.compositionMaintenance, { isAdmin });
  // Flag off → the card is what it was before ADR-0043: the Navy estimate
  // only, even when a measured value is stored on a row.
  // The Navy estimate keeps its date and change when it is what
  // `bodyFatToShow` found (S25 r2 TB-7).
  const bodyFatShown = showBodyFat
    ? bodyFatShownAny
    : bodyFatShownAny?.source === 'navy'
      ? bodyFatShownAny
      : bodyFat != null
        ? ({ source: 'navy', pct: bodyFat } as const)
        : null;
  const milestones = useMilestoneRecord(user?.uid);
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  // Header wraps at accessibility sizes (`lib/font-scale.ts`, S21).
  const largeTitle = useLargeTitle();
  const unitSystem = useUnitSystem();
  const unit = bodyWeightUnit(unitSystem);
  const store = t(Platform.OS === 'ios' ? 'health.storeIos' : 'health.storeAndroid');
  // The hero's lead sentence: THE pace (S25 r2 TB-1), the one Trends states.
  const goalLb = body.goalWeight ?? null;
  const pace = body.pace ?? null;
  const lead = pace ? takeawayText(pace, goalLb, body.trendWeight ?? null, unitSystem, t, locale) : null;
  // When the trend and the scale print the same number, the trend line says
  // so in words instead of repeating it (review 2026-10-06).
  const trendSame =
    trendWeight != null && currentWeight != null && wt(trendWeight, unitSystem, locale) === wt(currentWeight, unitSystem, locale);

  // The weigh-in sheet: which day it opens on. A tapped row's day, or today.
  const [weightOpen, setWeightOpen] = useState(false);
  const [weightDay, setWeightDay] = useState<string>(todayKey);
  /** Text typed into the sheet on open — only Siri's "Log weight" sets it. */
  const [weighPrefill, setWeighPrefill] = useState<string | null>(null);
  const [measureOpen, setMeasureOpen] = useState(false);
  // Which saved row the sheet is editing; null = adding a new one. The sheet
  // reads its initial values from this, so add and edit stay one component.
  const [editing, setEditing] = useState<Measurement | null>(null);
  const [howOpen, setHowOpen] = useState(false);
  // Body fat and tape measurements are optional, and until 2026-11-19 they took
  // a third of the screen from an account that had never used either (UX_AUDIT
  // S24-11). With no measurement and no body-fat figure they are one row; it
  // opens for the session, and stays open for good once a measurement exists.
  const [measuresShown, setMeasuresShown] = useState(false);
  // The saved tapes collapse to one summary line until tapped (S25 r2).
  const [measuresOpen, setMeasuresOpen] = useState(false);
  const measureSummary = useMemo(() => measurementSummary(measurements, unitSystem, t, locale), [measurements, unitSystem, t, locale]);
  /** The tape site whose chart is open (`MeasurementSiteSheet`); null = none. */
  const [site, setSite] = useState<MeasureKey | null>(null);
  const { fontScale } = useWindowDimensions();
  // Large text (S25 AX-5): a history row's date, weight and delta each take
  // their own line instead of clipping to "179.1 l".
  const stackedRows = useStacked();
  const [allWeighIns, setAllWeighIns] = useState(false);
  const [allMeasures, setAllMeasures] = useState(false);
  const [glossaryOpen, setGlossaryOpen] = useState(false);

  // Re-tapping the focused Body tab scrolls back to the top, as Today and
  // Trends do (review 2026-10-06).
  const scrollRef = useRef<ScrollView>(null);
  useScrollToTop(scrollRef);
  // The scroll-edge hairline Today and Trends draw under their fixed header —
  // the cue a native large-title bar gives when content passes under it, on
  // the UI thread so the scroll never round-trips through JS.
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });
  const headerEdge = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [0, HEADER_EDGE_FADE], [0, 1], Extrapolation.CLAMP),
  }));
  // Pull-to-refresh: the listeners are live, so this re-runs only what is not
  // — the parked queue, a Health import, the goal's start line — and the
  // spinner holds until those settle.
  const [pulling, setPulling] = useState(false);
  const bodyRefresh = body.refresh;
  const onPullRefresh = useCallback(() => {
    setPulling(true);
    void (bodyRefresh ? bodyRefresh() : Promise.resolve())
      .catch(() => {})
      .finally(() => {
        setPulling(false);
        // A screen reader heard nothing when the spinner went away.
        announce(t('body.refreshed'));
      });
  }, [bodyRefresh, t]);

  function openMeasure(m: Measurement | null) {
    haptics.tap();
    setEditing(m);
    setMeasureOpen(true);
  }

  function openWeighIn(dateKey: string | null) {
    haptics.tap();
    setWeighPrefill(null);
    setWeightDay(dateKey ?? todayKey);
    setWeightOpen(true);
  }

  // Siri / Shortcuts "Log weight" (`targets/_shared/AppActionIntents.swift`,
  // routed here by Today's `useIntentInbox`): open today's weigh-in sheet,
  // prefilled with the spoken number when there was one. `weigh` is a nonce;
  // both params are cleared once handled so a later visit does not reopen it.
  // The number is in the unit Body displays, the same unit the field is in.
  const { weigh: weighParam, weighValue: weighValueParam } = useLocalSearchParams<{
    weigh?: string;
    weighValue?: string;
  }>();
  const setParamsWhenReady = useSetParamsWhenReady();
  // Held until the first paint (re-score, bug 10): on a Siri cold start the
  // profile has not landed, and `todayKey` under the default boundary is
  // tomorrow's-yesterday between midnight and a 3 AM day start.
  useEffect(() => {
    if (!weighParam || loading) return;
    const n = Number(weighValueParam);
    // In the user's decimal mark, like every other prefill on this screen.
    // The number is already in the display unit, so it is not converted.
    setWeighPrefill(
      weighValueParam && Number.isFinite(n) && n > 0
        ? formatNumber(n, locale, { useGrouping: false, maximumFractionDigits: 1 })
        : null,
    );
    setWeightDay(todayKey);
    setWeightOpen(true);
    setParamsWhenReady({ weigh: undefined, weighValue: undefined });
  }, [weighParam, weighValueParam, todayKey, loading, locale, setParamsWhenReady]);

  /**
   * From inside a history sheet: close it first, then open the editor, so two
   * native sheets never race to present. It waited a fixed 350 ms, and a slow
   * dismissal (ProMotion off, a context menu still closing) let the push land
   * mid-transition, where iOS drops it — `weightOpen` true and no sheet
   * (re-score, bug 6). Now it opens when the portal says the last sheet has
   * actually gone, with a ceiling so a stuck dismissal cannot swallow the tap.
   * The JS sheet (Android) never registers with the portal; it keeps the delay.
   */
  function fromSheet(close: () => void, open: () => void) {
    close();
    if (!isAnySheetActive()) {
      setTimeout(open, 350);
      return;
    }
    let done = false;
    const once = () => {
      if (done) return;
      done = true;
      off();
      clearTimeout(timer);
      open();
    };
    const off = onSheetsIdle(once);
    const timer = setTimeout(once, SHEET_HANDOFF_MAX_MS);
  }

  // Celebration (ADR-0014): crossing the goal weight bounces the hero panel
  // once with a success haptic. Crossing-only (null-first ref, seeded once the
  // screen has data), so an already-reached goal doesn't celebrate every
  // visit. On the TREND crossing (`goalCrossed`), the same fact the milestone
  // prompt asks about — it fired on one light scale reading, and the next
  // morning said "0.6 lb to go" (re-score 3, bug 3).
  const [goalPulse, triggerGoalPulse] = usePulse(1.05);
  const prevCrossed = useRef<boolean | null>(null);
  useEffect(() => {
    if (loading) return;
    if (prevCrossed.current === false && goalCrossed) {
      haptics.success();
      triggerGoalPulse();
    }
    prevCrossed.current = goalCrossed;
  }, [loading, goalCrossed, triggerGoalPulse]);

  /** "Saved · trend −0.2 lb", the milestone it crossed (D2 + D3), or "lowest
   *  since Mar 4" (re-score 3, Delight) — in that order. */
  function weighInReceipt(
    before: number | null,
    after: number | null,
    extreme: { sinceKey: string | null } | null = null,
  ): string {
    if (before != null && after != null) {
      // The start goal progress measures from (bug 4) — it was the oldest
      // reading in a window that slides a day at a time.
      const start = body.startLb ?? trendPoints[0]?.weightLb ?? null;
      const dir = profile?.goalDirection === 'lose' || profile?.goalDirection === 'gain' ? profile.goalDirection : null;
      const step = trendStepLb(unitSystem);
      const crossed = start != null ? trendMilestoneCrossed(start, before, after, step, dir) : null;
      if (crossed != null) {
        // The pulse, not a second success haptic: the save already gave one
        // when the sheet closed, and two in a row read as a stutter (re-score
        // 3, Delight).
        triggerGoalPulse();
        const down = start != null && after < start;
        return t(down ? 'body.trendMilestoneDown' : 'body.trendMilestoneUp', {
          n: formatNumber(Math.round(toDisplayWeight(crossed * step, unitSystem)), locale),
          unit,
        });
      }
      if (extreme) {
        const gain = profile?.goalDirection === 'gain';
        if (extreme.sinceKey == null) return t(gain ? 'body.newHigh' : 'body.newLow');
        const date = formatDate(parseYmd(extreme.sinceKey), locale, { month: 'short', day: 'numeric' });
        return t(gain ? 'body.highestSince' : 'body.lowestSince', { date });
      }
      const d = toDisplayWeight(after, unitSystem) - toDisplayWeight(before, unitSystem);
      if (Math.abs(d) >= 0.05) {
        const sign = d < 0 ? '−' : '+';
        return t('body.savedTrend', {
          delta: `${sign}${formatNumber(Math.abs(d), locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`,
          unit,
        });
      }
      return t('body.savedTrendFlat');
    }
    return t('body.weightSaved');
  }

  /**
   * `restore` is the Undo of a delete: the value goes back without a "lowest
   * since" claim, and `health` says whether to mirror it to Health — false
   * when the deleted value was a scale's, whose own sample never left Health
   * (re-score 3, bug 6; `setWeight`).
   */
  async function saveWeight(lb: number, dateKey: string, opts: { restore?: boolean; health?: boolean } = {}) {
    // A new low is judged against the map BEFORE this write, and only claimed
    // when the map is the whole history (an unloaded older year might hold a
    // lower reading).
    const dir = profile?.goalDirection === 'lose' || profile?.goalDirection === 'gain' ? profile.goalDirection : null;
    const found = opts.restore ? null : extremeSince(weights, dateKey, lb, dir);
    const extreme = found && (found.sinceKey != null || !body.hasOlderHistory) ? found : null;
    // Resolves once the weigh-in is parked on disk (bug 2); a throw here means
    // nothing was recorded and the sheet keeps the value.
    const receipt = opts.health === false ? await setWeight(lb, dateKey, { health: false }) : await setWeight(lb, dateKey);
    haptics.success();
    setWeightOpen(false);
    const landed = receipt?.landed ?? Promise.resolve('saved' as const);
    void landed.then((outcome) => {
      if (outcome === 'rejected') {
        haptics.warning();
        showToast(t('body.saveRejected'), { testID: 'body-toast' });
      } else if (outcome === 'queued') {
        showToast(t('offline.queued'), { testID: 'body-toast' });
      } else {
        showToast(weighInReceipt(receipt?.trend?.beforeLb ?? null, receipt?.trend?.afterLb ?? null, extreme), {
          testID: 'body-toast',
        });
      }
    });
  }

  /** `removeWeighIn`'s receipt and Undo. A function of its own, called inside
   *  the `try`, because React Compiler cannot lower a conditional inside a try
   *  block and skipped the whole screen; a throw here still lands in the
   *  caller's catch. */
  function weighInRemoved(w: WeighIn, r: Awaited<ReturnType<typeof body.deleteWeighIn>>, fromHealth: boolean) {
    showToast(fromHealth ? t('body.weighInDeletedHealth', { store }) : t('body.weighInDeleted'), {
      action: {
        label: t('common.undo'),
        onPress: () => {
          // Back into Health only if it came out of Health: when the delete
          // removed no Ignia sample, the value was a scale's and its own
          // sample is still there — re-exporting would duplicate it.
          void r.fromHealth
            .catch(() => false)
            .then((removed) => saveWeight(w.weight, w.dateKey, { restore: true, health: removed }))
            .catch((e) => captureError(e, { where: 'body.undoDeleteWeighIn' }));
        },
      },
      testID: 'body-toast',
    });
    void r.landed.then((o) => {
      if (o === 'rejected') {
        haptics.warning();
        showToast(t('body.deleteFailed'), { testID: 'body-toast' });
      }
    });
  }

  /**
   * Delete, then offer Undo (U5) — no confirm in front of it. A weigh-in is
   * one number; the receipt says what was removed and from where (C4:
   * "Removed · also from Apple Health"), and Undo puts the same value back on
   * the same day.
   */
  async function removeWeighIn(w: WeighIn) {
    haptics.tap();
    try {
      const r = await body.deleteWeighIn(w.dateKey);
      const fromHealth = await within(r.fromHealth, 800, false);
      weighInRemoved(w, r, fromHealth);
    } catch (e) {
      // Bug 10: this failed silently.
      haptics.warning();
      showToast(t('body.deleteFailed'), { testID: 'body-toast' });
      captureError(e, { where: 'body.deleteWeighIn' });
    }
  }

  /** `removeMeasurement`'s receipt and Undo — out of the `try` for the same
   *  reason as {@link weighInRemoved}. */
  function measurementRemoved(m: Measurement, r: Awaited<ReturnType<typeof deleteMeasurement>>) {
    showToast(t('body.measurementDeleted'), {
      action: {
        label: t('common.undo'),
        onPress: () => {
          void body.restoreMeasurement?.(m).catch((e) => captureError(e, { where: 'body.undoDeleteMeasurement' }));
        },
      },
      testID: 'body-toast',
    });
    void r?.landed?.then((o) => {
      if (o === 'rejected') {
        haptics.warning();
        showToast(t('body.deleteFailed'), { testID: 'body-toast' });
      }
    });
  }

  async function removeMeasurement(m: Measurement) {
    if (!m.id) return;
    haptics.tap();
    try {
      const r = await deleteMeasurement(m.id);
      measurementRemoved(m, r);
    } catch (e) {
      haptics.warning();
      showToast(t('body.deleteFailed'), { testID: 'body-toast' });
      captureError(e, { where: 'body.deleteMeasurement' });
    }
  }

  // ── Derived copy ──
  // The glossary's chart entry names only what the chart draws (S25 r12
  // BD-1): the range chips show with two ranges of data, the dash with a pace.
  const olderHistory = body.hasOlderHistory ?? false;
  const glossaryChart = useMemo<BodyChartTerm>(
    () =>
      projection?.slopeLbPerWeek == null
        ? 'chartPlain'
        : weightRangesWithData(weightPoints, todayKey, olderHistory).length > 1
          ? 'chart'
          : 'chartOne',
    [projection?.slopeLbPerWeek, weightPoints, todayKey, olderHistory],
  );
  // A trip-day reading is shown but kept out of the trend (travel mode): the
  // hero says so in place (S25 r14 F13), not only in the chart's footnote.
  const tripPeriods = useMemo(() => travelPeriodsOf(profile), [profile]);
  const tripScale = (key: string | null | undefined) => key != null && isTravelDay(key, tripPeriods);
  const heroCaption =
    currentWeight == null
      ? t('body.noWeightYet')
      : todayWeight != null
        ? tripScale(todayKey) ? t('body.todayWeighInTrip') : t('body.todayWeighIn')
        : latestKey
          ? // The date never splits (S25 r8 BD-7: "Most recent · Dec" / "1").
            t('body.recentWeightOn', { date: formatDate(parseYmd(latestKey), locale, { month: 'short', day: 'numeric' }).replace(/ /g, '\u00a0') })
          : t('body.recentWeight');

  const weighInSections = useMemo(
    () => (allWeighIns ? groupByMonth(weighIns, (w) => w.dateKey, locale) : []),
    [allWeighIns, weighIns, locale],
  );
  const measureSections = useMemo(
    () =>
      allMeasures
        ? groupByMonth(measurements, (m) => `${m.date.getFullYear()}-${String(m.date.getMonth() + 1).padStart(2, '0')}-01`, locale)
        : [],
    [allMeasures, measurements, locale],
  );

  function deltaText(d: number | null | undefined): { short: string; spoken: string } | null {
    if (d == null) return null;
    const shown = toDisplayWeight(Math.abs(d), unitSystem);
    if (shown < 0.05) return { short: '±0', spoken: t('body.deltaSame') };
    const n = formatNumber(shown, locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    return d < 0
      ? { short: `−${n}`, spoken: t('body.deltaDown', { n, unit }) }
      : { short: `+${n}`, spoken: t('body.deltaUp', { n, unit }) };
  }

  function weighInRow(w: WeighIn, inSheet: boolean) {
    const delta = deltaText(w.deltaLb);
    // One fixed decimal, like the hero and the deltas: "181 lb" over
    // "180.4 lb" was a ragged column (re-score).
    const weight = withUnit(wt(w.weight, unitSystem, locale), unit);
    const previewLines = delta ? [t('body.previewDelta', { delta: delta.short, unit })] : [];
    return (
      <HistoryRow
        key={w.dateKey}
        label={t('body.weighInRowA11y', { date: dayLabel(w.dateKey, locale) })}
        value={delta ? `${weight}, ${delta.spoken}` : weight}
        preview={<RowPreview caption={dayLabel(w.dateKey, locale)} value={wt(w.weight, unitSystem, locale)} unit={unit} lines={previewLines} />}
        previewSize={{ width: ROW_PREVIEW_WIDTH, height: rowPreviewHeight(true, previewLines.length, fontScale) }}
        onEdit={() => (inSheet ? fromSheet(() => setAllWeighIns(false), () => openWeighIn(w.dateKey)) : openWeighIn(w.dateKey))}
        onDelete={() => void removeWeighIn(w)}
        testID={`weighin-${w.dateKey}`}
        deleteTestID={`weighin-delete-${w.dateKey}`}
      >
        <Text style={styles.rowDate}>{dayLabel(w.dateKey, locale)}</Text>
        {stackedRows ? (
          // Large text: the weight, then its delta under it (S25 AX-5).
          <View style={styles.rowRightStacked}>
            <Text style={styles.rowWeight}>{weight}</Text>
            {delta ? <Text style={styles.rowDelta}>{withUnit(delta.short, unit)}</Text> : null}
          </View>
        ) : (
          <View style={styles.rowRight}>
            {/* Neutral, not green-for-down: whether a drop is good depends on
                the goal, and a colour that praises the wrong direction is worse
                than none. */}
            {/* With its unit (S25 TB-13): a bare "−0.6" beside "178.5 lb". */}
            {delta ? <Text style={styles.rowDelta}>{withUnit(delta.short, unit)}</Text> : null}
            <Text style={styles.rowWeight}>{weight}</Text>
          </View>
        )}
      </HistoryRow>
    );
  }

  /** One line per site on a tape row — the preview's body. */
  function measurePreviewLines(m: Measurement): string[] {
    const lines = MEASURE_FIELDS.flatMap((f) => {
      const v = m[f.key];
      return v == null ? [] : [`${t(f.labelKey)}  ${formatNumber(toDisplayMeasure(v, unitSystem), locale, ONE_DECIMAL)} ${measureUnitLabel(unitSystem, t)}`];
    });
    if (showBodyFat && m.bodyFatPct != null) lines.push(`${t('measure.bodyFat')}  ${formatNumber(m.bodyFatPct, locale)}%`);
    return lines.length ? lines : ['—'];
  }

  function measurementRow(m: Measurement, inSheet: boolean) {
    const date = formatDate(m.date, locale, { month: 'short', day: 'numeric' });
    const line = measureLine(m, t, unitSystem, showBodyFat, locale);
    const previewLines = measurePreviewLines(m);
    return (
      <HistoryRow
        key={m.id}
        label={t('body.measurementRowA11y', { date })}
        value={line}
        preview={<RowPreview caption={formatDate(m.date, locale, { weekday: 'short', month: 'short', day: 'numeric' })} lines={previewLines} />}
        previewSize={{ width: ROW_PREVIEW_WIDTH, height: rowPreviewHeight(false, previewLines.length, fontScale) }}
        onEdit={() => (inSheet ? fromSheet(() => setAllMeasures(false), () => openMeasure(m)) : openMeasure(m))}
        onDelete={() => void removeMeasurement(m)}
        testID={`measurement-${m.id}`}
        deleteTestID={`measurement-delete-${m.id}`}
      >
        <Text style={styles.rowDate}>{date}</Text>
        <Text style={[styles.rowMeasure, stackedRows && styles.rowMeasureStacked]}>{line}</Text>
      </HistoryRow>
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={[styles.headerRow, largeTitle.rowStyle]}>
        {/* Capped like Today's title (A11): the display face at `font.h1`
            clips rather than wraps past this scale — until the accessibility
            sizes, where the title takes the row and shrinks to fit. */}
        <Text style={[styles.title, largeTitle.titleStyle]} accessibilityRole="header" {...largeTitle.titleProps}>
          {t('nav.body')}
        </Text>
        {/* The "?" Today, Trends and Train carry — same icon, same place —
            defining "Trend" and why it is not the latest weigh-in. */}
        <HeaderIconButton
          ios="questionmark.circle"
          android="help-circle-outline"
          label={t('body.glossaryOpen')}
          onPress={() => {
            haptics.tap();
            setGlossaryOpen(true);
          }}
          style={styles.headerHelp}
          testID="body-glossary-open"
        />
        <HeaderAvatar />
        <Animated.View style={[styles.headerEdge, headerEdge]} />
      </View>
      <BodyGlossary
        visible={glossaryOpen}
        onClose={() => setGlossaryOpen(false)}
        // "14 of the last 14 days" — out of the hero, into the definitions
        // (S25 TB-4). D1 still holds: a count, never a streak.
        consistency={
          consistency && consistency.logged > 0
            ? { logged: formatNumber(consistency.logged, locale), days: formatNumber(consistency.days, locale) }
            : null
        }
        unitSystem={unitSystem}
        // "40% there · 7.2 lb to go" reads the TREND (S25 r3 BD-3); the line
        // lost its "(from trend)" and the definition says it here.
        goal={goalProgress != null}
        weighedToday={todayWeight != null}
        chart={glossaryChart}
      />
      {loading ? (
        <BodySkeleton />
      ) : (
        <Animated.ScrollView
          ref={scrollRef}
          testID="body-scroll"
          onScroll={onScroll}
          scrollEventThrottle={16}
          contentContainerStyle={[styles.body, { paddingBottom: tabTailBand(insets.bottom) }]}
          refreshControl={<RefreshControl refreshing={pulling} onRefresh={onPullRefresh} tintColor={colors.muted} colors={[colors.accent]} />}
        >
          {error ? (
            <View style={styles.errorRow} accessibilityRole="alert" accessibilityLiveRegion="polite">
              <Text style={styles.error}>{t('body.loadErr')}</Text>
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

          <Animated.View entering={enterUp(0)}>
            <Animated.View style={[styles.heroPanel, goalPulse]} testID="body-hero">
              {/* The number is the thing people try to tap (2026-09-11), so it
                  opens the same sheet the button does; the counter says how
                  often that route is taken. */}
              {/* The caption rides the number's line (S25 r5 BD-3): six lines
                  of text stood above the button — the sentence, the number,
                  "Today's weigh-in", the trend, the goal line — and the
                  caption is a label for the number, not a line of its own.
                  Outside the button, so the button's name stays the number
                  and its action; it wraps under the number when it must. */}
              <View style={styles.heroRow}>
              <Touchable
                style={styles.hero}
                onPress={() => {
                  track('body_hero_tap');
                  openWeighIn(null);
                }}
                accessibilityRole="button"
                // `CountUpText` is a TextInput under the hood, which VoiceOver
                // reads as an edit box, so the name carries the number (UX_AUDIT
                // S18-5). It LEADS with the visible "177.5 lb", unit spoken, so
                // a voice-control user can say what they see (WCAG 2.5.3).
                accessibilityLabel={
                  currentWeight != null
                    ? t('body.heroA11y', {
                        weight: wt(currentWeight, unitSystem, locale),
                        unit: t(unit === 'kg' ? 'body.unitKgLong' : 'body.unitLbLong'),
                        action: todayWeight != null ? t('body.updateWeight') : t('body.logWeight'),
                      })
                    : t('body.logWeight')
                }
                accessibilityValue={currentWeight != null ? undefined : { text: t('body.noWeightYet') }}
                testID="body-hero-tap"
              >
                {currentWeight != null ? (
                  <CountUpText
                    value={toDisplayWeight(currentWeight, unitSystem)}
                    decimals={1}
                    style={styles.heroValue}
                    // The hero button's label says it (S25 r17 TB-1).
                    hidden
                    testID="current-weight"
                  />
                ) : (
                  // Same style AND the same font-scale cap as `CountUpText`
                  // (A11), so the dash sits where the number will.
                  <Text style={styles.heroValue} maxFontSizeMultiplier={1.4} testID="current-weight">
                    —
                  </Text>
                )}
                <Text style={styles.heroUnit} maxFontSizeMultiplier={1.4}>{unit}</Text>
              </Touchable>
              {/* Capped with the pace sentence under it (UX r2
                  ignia-t-trends-P-MOB-A14-1): uncapped, the label grew ~3×
                  over a pace line held at the hero cap. */}
              <Text style={[styles.heroCaption, stackedRows && styles.heroCaptionStacked]} maxFontSizeMultiplier={HERO_TEXT_MAX_SCALE} testID="hero-caption">
                {heroCaption}
              </Text>
              </View>

              {/* What the numbers add up to, in one sentence (S25 TB-4) — UNDER
                  the number since S25 r11 TB-6: above it, two lines of pace
                  stood between the card's top and the weight it is about. */}
              {lead ? (
                <Text style={styles.takeaway} maxFontSizeMultiplier={HERO_TEXT_MAX_SCALE} testID="body-takeaway">
                  {lead}
                </Text>
              ) : null}

              {/* The trend weight beside the scale weight (U3): the scale says
                  what the water did overnight, the trend says what the body
                  did. Needs two readings before it says anything new. When the
                  two print the same number, it says so in words instead of
                  repeating it (review 2026-10-06). The 7-day average that rode
                  on this line went in S25 r2 (TB-3): 179.3 beside a 179.2 trend
                  was a third weight a tenth apart, and nothing on the screen
                  is computed from it. */}
              {trendWeight != null && weightPoints.length >= 2 ? (
                <Text
                  style={styles.trendHeadline}
                  accessibilityLabel={trendSame ? t('body.trendSame') : t('body.trendWeightA11y', { n: wt(trendWeight, unitSystem, locale), unit })}
                  testID="trend-weight"
                >
                  {trendSame ? (
                    t('body.trendSame')
                  ) : (
                    <>
                      {t('body.trend')} <Text style={styles.trendHeadlineValue}>{wt(trendWeight, unitSystem, locale)} {unit}</Text>
                    </>
                  )}
                </Text>
              ) : null}

              {/* Above the button and the chart since S25 r4 (TB-6): at the
                  hero's foot it was the line a running workout's pill cut
                  off at rest, and under "Trend" it reads as what it is,
                  the distance left from that trend (BD-1). */}
              {/* One line and the bar (S25 TB-4): start and goal weights were
                  two more numbers either side of the percentage, and the goal
                  is already drawn on the chart and named in the sentence. The
                  weigh-in count moved to the "?" sheet. */}
              {goalProgress ? (
                <View style={styles.goalWrap} testID="goal-card">
                  <Text style={styles.goalPct} testID="goal-line">
                    {/* "To go" is measured from the TREND (useBody), so when
                        the trend and the big weigh-in differ the line says
                        which one it counts from (S25 r4 BD-1): 178.5 above
                        and "7.2 lb to go" to a 172 goal did not add up. The
                        trend's number is the line just above. */}
                    {goalProgress.remaining > 0
                      ? trendWeight != null && weightPoints.length >= 2 && !trendSame
                        ? t('body.goalLineTrend', {
                            pct: formatNumber(goalProgress.pct, locale),
                            n: wt(goalProgress.remaining, unitSystem, locale),
                            unit,
                          })
                        : t('body.goalLine', {
                            pct: formatNumber(goalProgress.pct, locale),
                            n: wt(goalProgress.remaining, unitSystem, locale),
                            unit,
                          })
                      : t('body.goalReached')}
                  </Text>
                  {/* A real progress bar to assistive tech (A10), not two
                      unlabelled boxes. The element is a 44pt band around the
                      8pt track (S25 r10: Apple's audit called the bare track
                      "hit area is too small"); the negative margin keeps the
                      layout where it was. */}
                  <View
                    style={styles.goalTrackA11y}
                    accessible
                    accessibilityRole="progressbar"
                    accessibilityLabel={t('body.goalProgressA11y')}
                    // The range only, no `text`: TalkBack spoke the text AND the
                    // range ("40%", then "40.", S25 r17 TB-6). Both readers say a
                    // 0–100 range as a percentage.
                    accessibilityValue={{ min: 0, max: 100, now: goalProgress.pct }}
                    testID="goal-progress"
                  >
                    <View style={styles.goalTrack}>
                      <View style={[styles.goalFill, { width: `${goalProgress.pct}%` }]} />
                    </View>
                  </View>
                </View>
              ) : null}

              {/* In the first screen (S25 TB-4): it sat under a 700-pt hero,
                  behind the tab bar. Inside the hero it takes the hero's own
                  surface — a track-toned button with a hairline, never the
                  inverse slab that outshone the hero in dark (DK-3). */}
              <Touchable
                style={styles.logBtn}
                onPress={() => openWeighIn(null)}
                accessibilityRole="button"
                testID="log-weight"
              >
                <Text style={styles.logBtnText}>{todayWeight != null ? t('body.updateWeight') : t('body.logWeight')}</Text>
              </Touchable>

              {weightPoints.length >= 2 ? (
                <View style={styles.chartWrap} testID="weight-chart">
                  <WeightChart
                    points={weightPoints}
                    trend={trendPoints}
                    todayKey={todayKey}
                    goalLb={body.goalWeight ?? null}
                    slopeLbPerWeek={projection?.slopeLbPerWeek ?? null}
                    goalDateKey={goalEtaKey(body.pace ?? null, body.goalWeight ?? null, body.trendWeight ?? null)}
                    unitSystem={unitSystem}
                    hasOlderHistory={body.hasOlderHistory ?? false}
                    onNeedAll={loadAllHistory}
                    tripPeriods={tripPeriods}
                    testID="weight-chart-plot"
                  />
                  {/* The caption explaining the dash lives in the chart now,
                      which knows when the dash is drawn (re-score 3, bug 4). */}
                  {travelNoteTrip ? (
                    <Text style={styles.consistency} testID="weight-travel-note">
                      {/* "Dec 3–10", the app's one range form (S25 r14 F13). */}
                      {t('body.travelWeighIns', {
                        range: formatDayRange(parseYmd(travelNoteTrip.start), parseYmd(travelNoteTrip.end), locale),
                      })}
                    </Text>
                  ) : null}
                </View>
              ) : null}

              {/* Program v2's sleep warning stays — a sentence, shown only when
                  it applies. The sleep CHIP went (S25 TB-4 / S24-11). */}
              {sleepWeek.flag ? (
                <Text style={styles.consistency} testID="week-sleep-flag">{t('body.sleepFlag')}</Text>
              ) : null}

            </Animated.View>
          </Animated.View>

          {/* The `goal-reached` milestone needs a human, because the schema
              cannot supply one: `dailyWeights` carries no `source` (#110). */}
          <GoalMilestonePrompt
            visible={goalCrossed && !milestones.earned['goal-reached']}
            onConfirm={() => {
              if (user?.uid) void recordMilestone(user.uid, 'goal-reached');
            }}
          />

          {/* Only once the milestone is on record — see `maintenance-mode.ts`. */}
          <MaintenanceSwitchCard
            visible={goalCrossed && !!milestones.earned['goal-reached'] && !isMaintaining(profile) && goalProgress != null}
            onSwitch={async () => {
              if (!user?.uid || !profile || !goalProgress) return;
              await switchToMaintenance(user.uid, profile, goalProgress.currentWeight);
            }}
          />

          {checkIn ? (
            <HomeCheckInCard
              checkIn={checkIn}
              todayKey={todayKey}
              weights={weights}
              measurements={measurements}
              boundary={dayBoundaryOf(profile)}
            />
          ) : null}

          {measurements.length === 0 && !bodyFatShown && !measuresShown ? (
            <Touchable
              style={styles.optionalRow}
              onPress={() => {
                haptics.tap();
                setMeasuresShown(true);
              }}
              accessibilityRole="button"
              accessibilityState={{ expanded: false }}
              testID="measurements-optional"
            >
              <View style={styles.optionalText}>
                <Text style={styles.optionalTitle}>{t('body.measureOptional')}</Text>
                <Text style={styles.sectionHint}>{t('body.measureOptionalSub')}</Text>
              </View>
              <BodyIcon sf="chevron.down" ion="chevron-down" size={16} color={colors.muted} />
            </Touchable>
          ) : (
          <>
          <BodyFatCard shown={bodyFatShown} navyPct={bodyFat} gap={bodyFatGap} missing={bodyFatMissing ?? []} measuredEnabled={showBodyFat} todayKey={todayKey} />

          {/* Measurements as ONE line until asked for (S25 r2 structural):
              three tiles, a four-line paragraph, a disclosure and three
              dated rows took two screens under the hero for a check done
              every two weeks. The line names the last tape and the change
              that matters; a tap opens the tiles, the rows and the how-to.
              With nothing saved yet there is nothing to summarise, so it
              opens straight onto the empty state. */}
          {/* One target per job (S25 r6 BD-3): the header line carries the
              heading and Add; the summary under it is the whole expand
              row, its chevron at the end. The chevron sat beside Add —
              two controls side by side for one header. */}
          <AdaptiveRow style={styles.sectionHeader}>
            <Heading level="h3" inset={MEASURE_HEAD_INSET} style={[styles.sectionTitleInline, styles.grow]}>{t('body.measurements')}</Heading>
            {/* A real bordered button with a 44 pt target (V3 / A7), not a
                teal word with an 8 pt slop. */}
            <Touchable
              onPress={() => openMeasure(null)}
              style={styles.addBtn}
              accessibilityRole="button"
              accessibilityLabel={t('body.addMeasurement')}
              testID="add-measurement"
            >
              <BodyIcon sf="plus" ion="add" size={16} color={colors.ink} />
              <Text style={styles.addBtnText}>{t('body.add')}</Text>
            </Touchable>
          </AdaptiveRow>
          {measurements.length > 0 ? (
            <Touchable
              style={styles.measureSummary}
              onPress={() => {
                haptics.tap();
                setMeasuresOpen((v) => !v);
              }}
              accessibilityRole="button"
              accessibilityState={{ expanded: measuresOpen }}
              accessibilityLabel={measureSummary ? `${t('body.measurements')}, ${measureSummary}` : t('body.measurements')}
              testID="measurements-toggle"
            >
              <Text style={[styles.sectionHint, styles.measureSummaryText]} testID="measurements-summary">
                {measureSummary ?? t('body.measurements')}
              </Text>
              <BodyIcon sf={measuresOpen ? 'chevron.up' : 'chevron.down'} ion={measuresOpen ? 'chevron-up' : 'chevron-down'} size={16} color={colors.muted} />
            </Touchable>
          ) : null}
          {measuresOpen || measurements.length === 0 ? (
            <>
              {/* Per-site trends once a site has two readings (re-score). */}
              <MeasurementTrends
                measurements={measurements}
                unitSystem={unitSystem}
                onOpen={(k) => {
                  haptics.tap();
                  setSite(k);
                }}
              />
              {measurements.length === 0 ? (
                <Text style={styles.empty} testID="no-measurements">
                  {t('body.noMeasurements', {
                    unit: t(unitSystem === 'metric' ? 'body.unitCmLong' : 'body.unitInLong'),
                    // Bug 8: named from the formula's real inputs for THIS user —
                    // a woman's estimate also needs hip.
                    fields: fieldList(bodyFatMissing?.length ? bodyFatMissing : ['waist', 'neck'], t),
                  })}
                </Text>
              ) : (
                <View style={styles.list}>
                  {measurements.slice(0, MEASURE_PREVIEW).map((m) => measurementRow(m, false))}
                  {measurements.length > MEASURE_PREVIEW ? (
                    <TouchableOpacity
                      onPress={() => setAllMeasures(true)}
                      style={styles.showMore}
                      accessibilityRole="button"
                      testID="measurements-show-all"
                    >
                      <Text style={styles.link}>{t('body.showAllCount', { n: formatNumber(measurements.length, locale) })}</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              )}
              {/* What a tape is FOR and how to take one, behind one link
                  (S25 r2 TB-20): the four-line paragraph sat open above the
                  rows on every visit. */}
              <TouchableOpacity
                onPress={() => setHowOpen((v) => !v)}
                style={styles.disclosure}
                accessibilityRole="button"
                accessibilityState={{ expanded: howOpen }}
                testID="measure-how-toggle"
              >
                <Text style={styles.link}>{howOpen ? t('body.howToMeasureHide') : t('body.howToMeasure')}</Text>
                <BodyIcon sf={howOpen ? 'chevron.up' : 'chevron.down'} ion={howOpen ? 'chevron-up' : 'chevron-down'} size={14} color={colors.teal} />
              </TouchableOpacity>
              {howOpen ? (
                <View style={styles.howBox} testID="measure-how">
                  <Text style={styles.howLine}>{t('body.measureIntro')}</Text>
                  <Text style={styles.howLine}>{t('body.howWaist')}</Text>
                  <Text style={styles.howLine}>{t('body.howNeck')}</Text>
                  <Text style={styles.howLine}>{t('body.howHip')}</Text>
                  <Text style={styles.howLine}>{t('body.howChest')}</Text>
                  <Text style={styles.howLine}>{t('body.howBicep')}</Text>
                  <Text style={styles.howFoot}>{t('body.howConsistency')}</Text>
                </View>
              ) : null}
            </>
          ) : null}
          </>
          )}

          {/* "Show all" rides the heading's row, as Measurements' Add does
              (UX r3 ignia-t-body-M-LEN-2-1): on a line of its own under the
              rows it cost Body ~50 pt for one link. */}
          <AdaptiveRow style={styles.sectionHeader}>
            <Heading level="h3" inset={48} style={[styles.sectionTitleInline, styles.grow]}>{t('body.history')}</Heading>
            {weighIns.length > WEIGH_PREVIEW ? (
              <TouchableOpacity
                onPress={() => setAllWeighIns(true)}
                style={styles.showMore}
                accessibilityRole="button"
                testID="weighins-show-all"
              >
                <Text style={styles.link}>{t('body.showAllCount', { n: formatNumber(weighIns.length, locale) })}</Text>
              </TouchableOpacity>
            ) : null}
          </AdaptiveRow>
          {weighIns.length === 0 ? (
            <Text style={styles.empty}>{t('body.noWeighIns')}</Text>
          ) : (
            <View style={styles.list}>
              {weighIns.slice(0, WEIGH_PREVIEW).map((w) => weighInRow(w, false))}
            </View>
          )}

          <HealthFooter />
        </Animated.ScrollView>
      )}

      <WeightSheet
        visible={weightOpen}
        initialDateKey={weightDay || todayKey}
        todayKey={todayKey}
        weights={weights}
        unitSystem={unitSystem}
        initialText={weighPrefill}
        trendLb={trendWeight}
        onClose={() => setWeightOpen(false)}
        onSave={(lb, key) => saveWeight(lb, key)}
        onDelete={(key) => {
          const lb = weights[key];
          setWeightOpen(false);
          if (lb != null) void removeWeighIn({ dateKey: key, weight: lb });
        }}
      />

      <MeasurementSheet
        visible={measureOpen}
        unitSystem={unitSystem}
        showBodyFat={showBodyFat}
        sex={profile?.sex === 'male' || profile?.sex === 'female' ? profile.sex : null}
        initial={editing}
        latest={measurements}
        todayKey={todayKey}
        onClose={() => setMeasureOpen(false)}
        onDelete={(m) => {
          setMeasureOpen(false);
          void removeMeasurement(m);
        }}
        onSave={async (entry, date) => {
          // `date` only when the stepper moved the row: an edit that did not
          // must not restate the row's timestamp.
          const r = editing?.id
            ? date
              ? await updateMeasurement(editing.id, entry, date)
              : await updateMeasurement(editing.id, entry)
            : await addMeasurement(entry, date);
          haptics.success();
          setMeasureOpen(false);
          void r?.landed?.then((o) => {
            if (o === 'rejected') {
              haptics.warning();
              showToast(t('body.saveRejected'), { testID: 'body-toast' });
            } else {
              showToast(o === 'queued' ? t('offline.queued') : t('body.measurementSaved'), { testID: 'body-toast' });
            }
          });
        }}
      />

      <MeasurementSiteSheet site={site} measurements={measurements} unitSystem={unitSystem} onClose={() => setSite(null)} />

      <HistorySheet
        visible={allWeighIns}
        onClose={() => setAllWeighIns(false)}
        title={t('body.historyTitle')}
        sections={weighInSections}
        keyOf={(w) => w.dateKey}
        renderItem={(w) => weighInRow(w, true)}
        testID="weighins-all"
      />
      <HistorySheet
        visible={allMeasures}
        onClose={() => setAllMeasures(false)}
        title={t('body.measurementsTitle')}
        sections={measureSections}
        keyOf={(m) => m.id ?? String(m.date.getTime())}
        renderItem={(m) => measurementRow(m, true)}
        testID="measurements-all"
      />
    </SafeAreaView>
  );
}

const createStyles = ({ colors, shadow }: Theme) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  title: { fontFamily: type.display, fontSize: font.h1, color: colors.ink, paddingHorizontal: space.xl },
  // The top padding is the ROW's, not the title's: on the title it pushed the
  // text's centre 6 pt below the icons' (`alignItems: 'center'`), where
  // Today's sit on the title line (S21 simulator QA).
  // `paddingBottom` holds the descender of "Body" (and "Corpo") clear of the
  // list scrolling under the header — it reached the edge and the cards cut
  // its tail (Android QA, UX_AUDIT S22). Today's header carries the same.
  headerRow: { ...contentColumn, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingRight: space.xl, paddingTop: space.md, paddingBottom: space.sm },
  // Pushed against the avatar, as on Trends; a real 44/48 target rather than
  // a 24 pt glyph with slop.
  headerEdge: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 1, backgroundColor: colors.line, pointerEvents: 'none' },
  headerHelp: { marginLeft: 'auto', marginRight: space.xs, minWidth: TARGET, minHeight: TARGET, alignItems: 'center', justifyContent: 'center' },
  showMore: { minHeight: TARGET, alignItems: 'center', justifyContent: 'center' },
  // See FAB_BAND — the + button overhangs every tab's scroll area.
  // `paddingBottom` is `tabTailBand`, set at the ScrollView (it needs the
  // safe-area inset; UX r3 trimmed the old ~200 pt tail to the tab bar).
  body: { ...contentColumn, padding: space.xl, gap: space.md },
  error: { color: colors.danger, fontSize: font.small, flex: 1 },
  errorRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  retryBtn: { borderWidth: 1, borderColor: colors.ink, borderRadius: radius.pill, paddingHorizontal: space.md, minHeight: TARGET, justifyContent: 'center' },
  retryText: { fontSize: font.small, fontWeight: '700', color: colors.ink },
  // Hero panel — the Today skeleton (ADR-0014 §7): shared dark canvas so the
  // trend line (`heroTrend`, the Trends teal — S25 TB-6) glows identically in
  // both themes.
  heroPanel: {
    backgroundColor: colors.heroPanel,
    // S25 DK-4: the panel is the dark canvas's own colour; its edge is `heroEdge`.
    borderWidth: 1,
    borderColor: colors.heroEdge,
    borderRadius: radius.xl,
    paddingVertical: space.xl,
    paddingHorizontal: space.lg,
    alignItems: 'center',
    gap: space.sm,
    ...shadow.e2,
  },
  hero: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: space.xs },
  heroValue: { fontFamily: type.display, fontSize: 56, color: colors.heroText, lineHeight: 60 },
  heroUnit: { fontSize: font.h2, color: colors.heroMuted, marginBottom: space.sm },
  // The display face draws its digits above a 60-pt line box, so the number
  // sat ~15 pt under the panel's top edge against ~35 pt at its sides (S25 r12
  // BD-4); the margin evens them out.
  heroRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'center', columnGap: space.sm, marginTop: space.md },
  // Beside the unit, at the unit's foot; two short lines at most.
  heroCaption: { textAlign: 'left', color: colors.heroMuted, fontSize: font.small, maxWidth: 120, marginBottom: space.sm },
  // At accessibility sizes it takes its own centred line under the number.
  heroCaptionStacked: { maxWidth: '100%', width: '100%', textAlign: 'center', marginBottom: 0 },
  // The lead sentence: the hero's heading, in the heading face at body size —
  // the number under it stays the largest thing on the panel.
  // Air under it (S25 r2 TB-3): the sentence sat on the numeral's cap height.
  takeaway: { textAlign: 'center', color: colors.heroText, fontFamily: type.heading, fontSize: font.body, lineHeight: font.body * 1.35, marginVertical: space.xs },
  trendHeadline: { textAlign: 'center', color: colors.heroMuted, fontSize: font.body },
  trendHeadlineValue: { color: colors.heroText, fontFamily: type.heading },
  chartWrap: { alignSelf: 'stretch', marginTop: space.xs },
  consistency: { textAlign: 'center', color: colors.heroMuted, fontSize: font.small },
  goalWrap: { alignSelf: 'stretch', gap: space.sm, marginTop: space.xs },
  // On the hero's own canvas (shared dark in both themes): track fill, a
  // `heroMuted` hairline for the 3:1 control edge (WCAG 1.4.11), hero text.
  logBtn: {
    alignSelf: 'stretch',
    backgroundColor: colors.heroTrack,
    borderWidth: 1,
    borderColor: colors.heroMuted,
    borderRadius: radius.md,
    paddingVertical: space.md,
    paddingHorizontal: space.md,
    minHeight: TARGET,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space.xs,
  },
  logBtnText: { color: colors.heroText, fontWeight: '700', fontSize: font.body, textAlign: 'center' },
  goalPct: { fontSize: font.body, color: colors.heroText, fontFamily: type.heading, textAlign: 'center' },
  goalTrackA11y: { paddingVertical: (TARGET - 8) / 2, marginVertical: -(TARGET - 8) / 2 },
  goalTrack: { height: 8, borderRadius: radius.pill, backgroundColor: colors.heroTrack, overflow: 'hidden' },
  // The trend's teal, not the ring's orange (S25 r5 BD-3): the bar measures
  // the distance along the teal trend line drawn under it, and orange on the
  // hero read as a second accent beside it.
  goalFill: { height: '100%', borderRadius: radius.pill, backgroundColor: colors.heroTrend },
  sectionTitle: { fontFamily: type.heading, fontSize: font.h3, color: colors.ink, marginTop: space.md },
  sectionTitleInline: { fontFamily: type.heading, fontSize: font.h3, color: colors.ink },
  grow: { flex: 1, marginTop: space.md },
  // The collapsed Measurements line: title, summary and chevron as one target.
  measureSummary: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: TARGET },
  measureSummaryText: { flex: 1 },
  // An `AdaptiveRow`: side by side, or the button under the title at large
  // text (S25 AX-9).
  sectionHeader: { justifyContent: 'space-between', marginTop: space.md },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    minHeight: TARGET,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    marginTop: space.md,
  },
  addBtnText: { fontSize: font.small, color: colors.ink, fontWeight: '700' },
  empty: { fontSize: font.small, color: colors.muted },
  link: { fontSize: font.small, color: colors.teal, fontWeight: '700' },
  disclosure: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: TARGET, alignSelf: 'flex-start' },
  optionalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: TARGET,
    marginTop: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
  },
  optionalText: { flex: 1, gap: 2 },
  optionalTitle: { fontSize: font.body, color: colors.ink, fontWeight: '700' },
  sectionHint: { fontSize: font.small, color: colors.muted, lineHeight: font.small * 1.5 },
  howBox: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: space.md,
    gap: space.xs,
  },
  howLine: { fontSize: font.small, color: colors.ink, lineHeight: font.small * 1.5 },
  howFoot: { fontSize: font.tiny, color: colors.muted, lineHeight: font.tiny * 1.5, marginTop: space.xs },
  list: { gap: space.sm },
  rowDate: { fontSize: font.body, color: colors.muted },
  rowRight: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm, flexShrink: 1 },
  rowRightStacked: { gap: 2 },
  rowWeight: { fontSize: font.body, fontWeight: '700', color: colors.ink },
  rowDelta: { fontSize: font.small, color: colors.muted, fontWeight: '600' },
  rowMeasure: { fontSize: font.small, fontWeight: '600', color: colors.ink, flexShrink: 1, textAlign: 'right' },
  rowMeasureStacked: { textAlign: 'left' },
});
