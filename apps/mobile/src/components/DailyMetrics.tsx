import Ionicons from '@/components/Icon';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import {
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SheetTextInput } from '@/components/SheetTextInput';
import { NativeDateField, hasNativeDateField } from '@/components/NativeDatePicker';
import { HUNGER_MAX, HUNGER_MIN, clampWaterFlOz, fastHoursParts, formatSleepDuration, normalizeClockTime, type UnitSystem } from '@macrolog/core';
import { BottomSheet } from '@/components/BottomSheet';
import { SheetHeader } from '@/components/SheetHeader';
import { AdaptiveRow } from '@/components/AdaptiveRow';
import { useDoneKeyProps } from '@/components/KeyboardBar';
import { type Locale, type TFn, useLocale, useT } from '@/i18n';
import { formatNumber, formatTime } from '@/lib/date-format';
import { type HabitMetric, habitColor } from '@/lib/habit-identity';
import type { DailyActivity } from '@/lib/ledger';
import * as haptics from '@/lib/haptics';
import { PressScale } from '@/lib/motion';
import { announce } from '@/lib/a11y';
import { useDeferredFocus } from '@/lib/use-deferred-focus';
import { useUnitSystem } from '@/lib/use-unit-system';
import { useStacked } from '@/lib/font-scale';
import {
  WATER_PILLS,
  displayWater,
  toFlOz,
  waterMaxDisplay,
  waterStep,
  waterUnitFor,
} from '@/components/water-display';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { font, radius, space, TARGET } from '@/theme';
import { ALL_TRACKERS_ON, type TrackerPrefs } from '@/lib/tracker-prefs';

interface Props {
  water: number;
  sleep: number | null;
  /** Today's optional bedtime / wake time ("HH:MM"), for the sleep sheet. */
  sleepTimes?: { bedtime?: string; wakeTime?: string };
  /** Today's imported activity, or undefined when Health isn't connected. */
  activity?: DailyActivity;
  /** The user's usual daily steps (core `usualSteps`, a 28-day median), shown
   *  beside today's count. Activity only — never a target. */
  usualSteps?: number | null;
  fastStartedAt: Date | null;
  onAddWater: (flOz: number) => void;
  /** Hours slept; with the bedtime / wake time when the sheet shows them
   *  (`null` clears one the user emptied). */
  onSetSleep: (hours: number, times?: { bedtime: string | null; wakeTime: string | null }) => void;
  /** Today's evening hunger, 0 (full) – 10 (starving), or null when unrated. */
  hunger?: number | null;
  /** Save or edit today's rating. The row renders only when this is given. */
  onSetHunger?: (level: number) => void;
  /** Today's "Day fully logged?" answer: true / false, or null when unset
   *  (`complete-day.ts`, 2026-10-24). */
  dayLogged?: boolean | null;
  /** Answer it, change it, or — with `null` — take the answer back. The row
   *  renders only when this is given. */
  onSetDayLogged?: (complete: boolean | null) => void;
  /** Hunger and "logged everything?" are about YESTERDAY (just after the day
   *  turns, S25 r8 TODAY-3): their rows say "last night" / "yesterday". */
  eveningIsYesterday?: boolean;
  /** The day asked about is a trip day: its maintenance is held, so the
   *  "logged everything?" reason names the weekly pace instead (S25 r14 F5). */
  travelDay?: boolean;
  /** The day being asked about holds an estimated meal (S25 r19 V18-1): the
   *  unanswered note then says estimates count, so "everything" has a rule. */
  estimatedDay?: boolean;
  onStartFast: () => void;
  onBreakFast: () => void;
  /** Open the fasting editor: correct a running fast's start, edit the one
   *  that ended today, or log one nobody timed. Optional so a caller that has
   *  no editor still renders. */
  onEditFast?: () => void;
  /**
   * Total hours of the fasts that ENDED today, or null when none did.
   *
   * Today used to say only "Not fasting", which is true and was still the
   * wrong thing to show: a user who logged a completed fast from this very row
   * got no acknowledgement anywhere on the screen, concluded it had not saved,
   * and logged it again — landing on an overlap warning against their own
   * record. Reported from a device with a screenshot. A row that reports one
   * state of a two-state thing is a row that lies by omission.
   */
  fastedTodayHours?: number | null;
  /** Which tracker rows to draw (`lib/tracker-prefs.ts`, 2026-11-19). Absent =
   *  all of them, the behaviour before the switches existed. A running fast
   *  shows its row whatever this says, so nothing live is ever orphaned; the
   *  activity row is not a tracker pref and keeps its own condition. When no
   *  row is left the card renders nothing at all. */
  shown?: TrackerPrefs;
}

/**
 * Formats elapsed time as `14h 03m`, `42m`, or "just started".
 *
 * ## Why it is not simply `Xh YYm`
 *
 * It used to be, and it read as broken. Flooring to whole minutes means a fast
 * in its first 60 seconds renders a literal **`0h 00m`**, and the row only
 * re-renders every 30s — so someone who has just tapped Start sees a zero that
 * sits there. Reported from a device 2026-08-08, next to a Dynamic Island
 * counting `0:05`, which is what made the mismatch obvious: the system timer
 * ticks seconds while this one floors to minutes.
 *
 * The fix is presentational on purpose. Matching the island's granularity would
 * mean a one-second interval on the Today screen for a number nobody watches
 * that closely, and this app should not spend battery to look busy.
 *
 * `0h 42m` is also just noise — under an hour the hours field carries nothing.
 *
 * The hours-and-minutes form comes from the string table like the other two.
 * It was a template literal, so English's `14h 03m` sat next to a Spanish
 * `42 min` on the same row a minute later (UX_AUDIT Today review, Copy).
 */
function elapsedLabel(since: Date, now: number, t: TFn, locale: Locale): string {
  const mins = Math.max(0, Math.floor((now - since.getTime()) / 60000));
  if (mins < 1) return t('metrics.fastJustStarted');
  if (mins < 60) return t('metrics.fastMinutes', { m: formatNumber(mins, locale) });
  return t('metrics.fastElapsed', {
    h: formatNumber(Math.floor(mins / 60), locale),
    m: String(mins % 60).padStart(2, '0'),
  });
}

/**
 * What the fasting row says, in the three states it actually has.
 *
 * The third one — not fasting now, but a fast ended today — was missing, and
 * that omission is what made the feature read as broken: "Not fasting" is a
 * true sentence that erases a record the user just created. Today's total is
 * `completedFastHours`, so it follows the same end-day attribution as History
 * and Trends and cannot disagree with them.
 */
function fastingValue(
  since: Date | null,
  todayHours: number | null | undefined,
  t: TFn,
  locale: Locale,
  now: number,
): string {
  if (since) return elapsedLabel(since, now, t, locale);
  if (todayHours != null && todayHours > 0) {
    const parts = fastHoursParts(todayHours);
    return t('metrics.fastedToday', {
      h: formatNumber(parts.hours, locale),
      m: formatNumber(parts.minutes, locale),
    });
  }
  return t('metrics.notFasting');
}

/** Each habit's own glyph, leading its row in the habit's identity colour
 *  (S21). All three rows used to lead with the same "trending-up" — the
 *  Trends shortcut — where a row's identity belongs, so the three looked like
 *  one thing three times. */
const HABIT_ICON: Record<HabitMetric, keyof typeof Ionicons.glyphMap> = {
  fasting: 'hourglass-outline',
  water: 'water-outline',
  sleep: 'moon-outline',
};

/** The row's identity mark: decorative — the row's label already names it. */
function HabitIcon({ metric }: { metric: HabitMetric }) {
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  return (
    <View
      style={styles.habitIcon}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      testID={`metric-icon-${metric}`}
    >
      <Ionicons name={HABIT_ICON[metric]} size={16} color={habitColor(colors, metric)} />
    </View>
  );
}

/**
 * The Today → Trends shortcut a user asked for in as many words: *"Instead of
 * taping Trends > and scrolling … can we make somewhat a shortcut from
 * 'Today', I tap the icon and quickly goes to Trends and the appropriate
 * graph?"* (in-app feedback, 2026-08-30).
 *
 * ONE link at the foot of the card since S25 r7 TL-15: a captioned "Trend"
 * button on each of the fasting, water and sleep rows was three of the same
 * control in one card. It lands on the Trends Habits strip (`?habits=` nonce:
 * Trends stays mounted across visits, so only a changing value re-fires its
 * scroll-to-strip effect, UX_AUDIT S16-6), on the face last viewed there —
 * the strip's own tabs pick the habit. `router.replace`: a pushed tab route
 * stacks a second screen over the tab bar.
 *
 * Touch target: a full platform height; the words are the control.
 */
function HabitsTrendsLink() {
  const t = useT();
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const router = useRouter();
  return (
    <PressScale
      scaleTo={0.96}
      style={styles.trendsLink}
      accessibilityRole="link"
      accessibilityLabel={t('metrics.seeTrends')}
      accessibilityHint={t('metrics.trendHint')}
      testID="metric-trends"
      onPress={() => {
        haptics.tap();
        router.replace(`/(app)/trends?habits=${Date.now()}`);
      }}
    >
      <Ionicons name="stats-chart-outline" size={16} color={colors.teal} />
      <Text style={styles.trendsLinkText} maxFontSizeMultiplier={2.2}>
        {t('metrics.seeTrends')}
      </Text>
      <Ionicons name="chevron-forward" size={14} color={colors.teal} />
    </PressScale>
  );
}

/**
 * The keypad props for a one-field sheet's number: Android's Done return key,
 * and on iOS nothing (S25 LOG-3). On iOS any `returnKeyType` on a number pad
 * makes RN draw its own toolbar, which iOS 26 renders as a lone floating
 * "Done" bubble over the sheet; the sheet's Save sits right above the keypad
 * already, and is the one action that field has.
 */
function usePadDoneProps() {
  const done = useDoneKeyProps();
  return Platform.OS === 'ios' ? {} : done;
}

/**
 * A stored "HH:MM" in the app locale's own clock — "11:30 PM" in English,
 * "11:30 p. m." in es-PR, "23:30" in pt-BR (S25 LOG-2: the sheet showed 24 h
 * while every other time in the app is 12 h). `normalizeClockTime` reads any
 * of these back. Exported for test.
 */
/**
 * Bedtime / wake time as the app's time pill (S25 r14 SLEEP-1): they were
 * typed boxes under a number pad with no colon or AM/PM, where every other
 * time in the app is the system picker. Optional, so it starts as "Add"; a
 * tap fills a typical time and opens the pill, and the × empties it again.
 * The value stays the display string the typed field kept, so saving and
 * validation are unchanged.
 */
function SleepClockPill({
  value,
  onChange,
  start,
  label,
  testID,
}: {
  value: string;
  onChange: (next: string) => void;
  start: string;
  label: string;
  testID: string;
}) {
  const t = useT();
  const locale = useLocale();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const hhmm = value.trim() === '' ? null : normalizeClockTime(value);
  if (!hhmm) {
    return (
      <TouchableOpacity
        style={[styles.input, styles.clockAdd]}
        onPress={() => {
          haptics.tap();
          onChange(clockExample(start, locale));
        }}
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${t('metrics.clockAdd')}`}
        testID={`${testID}-add`}
      >
        <Ionicons name="add" size={18} color={colors.teal} />
        <Text style={styles.clockAddText}>{t('metrics.clockAdd')}</Text>
      </TouchableOpacity>
    );
  }
  const [h, m] = hhmm.split(':').map(Number);
  return (
    <View style={styles.clockRow}>
      <NativeDateField
        mode="time"
        value={new Date(2000, 0, 1, h, m)}
        onChange={(d) => onChange(clockExample(`${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`, locale))}
        accessibilityLabel={label}
        testID={testID}
      />
      <TouchableOpacity
        onPress={() => onChange('')}
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        accessibilityRole="button"
        accessibilityLabel={t('metrics.clockClear', { field: label })}
        testID={`${testID}-clear`}
      >
        <Ionicons name="close-circle" size={20} color={colors.muted} />
      </TouchableOpacity>
    </View>
  );
}

export function clockExample(hhmm: string, locale: Locale): string {
  const [h, m] = hhmm.split(':').map(Number);
  return formatTime(new Date(2000, 0, 1, h, m), locale, { hour: 'numeric', minute: '2-digit' });
}

/** Vertical slop that lifts a 36pt pill / action (S25 r3 TODAY-3: they were
 *  ~26 tall, a target only by slop) to the 44pt target — and on Android to
 *  Material's 48dp. Vertical only: the pills' WIDTH is a real `minWidth:
 *  TARGET` since S21, and they sit 4dp apart. The habit rows' label+value
 *  buttons (Fasting, Water, Sleep, Evening hunger) are ~36 tall too and take
 *  the same slop (S25 r10): the row's own 8dp padding holds it. */
const PILL_SLOP = Platform.select({
  android: { top: 6, bottom: 6 },
  default: { top: 4, bottom: 4 },
});

/** From this long, a running fast is more likely a forgotten End than a
 *  fast (S21 — the simulator showed "329h 33m" counting on). Past three
 *  days the row asks rather than just counting. Exported for test. */
export const FAST_CHECK_HOURS = 72;

/** Whether a fast that started at `since` has run long enough to ask about. */
export function fastNeedsCheck(since: Date | null, now: number = Date.now()): boolean {
  return since != null && now - since.getTime() >= FAST_CHECK_HOURS * 3_600_000;
}

/** How long a water total this component wrote stays the base for the next
 *  tap while the snapshot catches up. Longer than any latency-compensated
 *  echo; short enough that a refused write cannot haunt a later tap. */
const WATER_PENDING_MS = 3000;

/** The totals this component has written that the `water` prop may not show
 *  yet: `stale` are values the prop can still be on, `latest` is the newest. */
export interface PendingWater {
  stale: number[];
  latest: number;
  at: number;
}

/**
 * The total a water tap adds to (Today re-score 3, B3). Each tap writes an
 * ABSOLUTE total computed from the `water` prop, so two taps landing before
 * the snapshot re-renders both added to the same stale number and one
 * increment was lost. While the prop still shows a value this component
 * wrote over (or the one it started from), the base is the newest total it
 * wrote instead; once the prop moves anywhere else — caught up, or changed
 * by another device — the prop wins. Exported for test.
 */
export function waterBase(water: number, pending: PendingWater | null, now: number): number {
  if (!pending || now - pending.at > WATER_PENDING_MS) return water;
  return pending.stale.includes(water) ? pending.latest : water;
}

/** The pending record after a tap from `base` to `next`. */
export function nextPendingWater(
  water: number,
  pending: PendingWater | null,
  base: number,
  next: number,
  now: number,
): PendingWater {
  // A tap that built on the pending total keeps the values the prop can still
  // echo, plus the total it just superseded; one that built on the prop
  // starts over from it.
  const stale = base !== water && pending ? [...pending.stale, pending.latest] : [water];
  return { stale, latest: next, at: now };
}

/** From this local hour "Did you log everything today?" is asked (S25 r20
 *  TODAY-3). */
export const DAY_LOGGED_FROM_HOUR = 17;

/**
 * Whether Today asks "Did you log everything today?" now (S25 r20 TODAY-3):
 * one card held fasting, water, sleep, hunger, that question and a link, and
 * the question cannot be answered at breakfast. Asked from the evening on;
 * after midnight it is about yesterday (`eveningIsYesterday`), so it stays;
 * an answer already given always shows, so it can be changed.
 */
export function askDayLoggedNow(input: { now: Date; eveningIsYesterday: boolean; answered: boolean }): boolean {
  return input.answered || input.eveningIsYesterday || input.now.getHours() >= DAY_LOGGED_FROM_HOUR;
}

/**
 * The two evening questions, gated alike (S25 r22 HUNG-5): at 5:58 AM Today
 * asked "How hungry are you tonight?", a question nobody can answer at
 * breakfast. Hunger now follows TODAY-3's rule: from the evening on, after
 * midnight about last night, and always once answered (so it can be changed).
 */
export function eveningAsks(input: {
  now: Date;
  eveningIsYesterday: boolean;
  hunger: number | null;
  dayLogged: boolean | null;
}): { hunger: boolean; dayLogged: boolean } {
  const { now, eveningIsYesterday } = input;
  return {
    hunger: askDayLoggedNow({ now, eveningIsYesterday, answered: input.hunger != null }),
    dayLogged: askDayLoggedNow({ now, eveningIsYesterday, answered: input.dayLogged != null }),
  };
}

/** The clock {@link askDayLoggedNow} reads: re-read when the day changes and
 *  once more at {@link DAY_LOGGED_FROM_HOUR}, so the question appears at 5 PM
 *  on a Today left open, without a per-minute tick. */
export function useDayLoggedClock(dayKey: string): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    setNow(new Date());
  }, [dayKey]);
  const before = now.getHours() < DAY_LOGGED_FROM_HOUR;
  useEffect(() => {
    if (!before) return;
    const at = new Date(now);
    at.setHours(DAY_LOGGED_FROM_HOUR, 0, 0, 0);
    const id = setTimeout(() => setNow(new Date()), Math.max(0, at.getTime() - Date.now()) + 1000);
    return () => clearTimeout(id);
  }, [before, now]);
  return now;
}

/**
 * Which rows of the metrics card draw (2026-11-19, `lib/tracker-prefs.ts`).
 * Pure and exported so Today can drop the card's wrapper when nothing is left.
 * A running fast always shows its row: a hidden switch must never orphan
 * something live. The activity row is not a tracker pref.
 */
export function metricRows(input: {
  shown: TrackerPrefs;
  fastStartedAt: Date | null;
  activity?: DailyActivity;
  hasHunger: boolean;
  hasDayLogged: boolean;
}): { fast: boolean; water: boolean; sleep: boolean; hunger: boolean; dayLogged: boolean; activity: boolean; any: boolean } {
  const { shown, activity } = input;
  const r = {
    fast: shown.fasting || !!input.fastStartedAt,
    water: shown.water,
    sleep: shown.sleep,
    hunger: input.hasHunger && shown.hunger,
    dayLogged: input.hasDayLogged && shown.dayLogged,
    activity: !!activity && (activity.steps != null || activity.activeKcal != null),
  };
  return { ...r, any: Object.values(r).some(Boolean) };
}

/** Today's daily-metric strip: fasting timer, water quick-add, sleep. The
 *  fasting row re-renders every 30s while a fast is running so the elapsed
 *  clock stays live without a global timer. */
export function DailyMetrics({ water, sleep, sleepTimes, hunger = null, onSetHunger, dayLogged = null, onSetDayLogged, eveningIsYesterday = false, travelDay = false, estimatedDay = false, activity, usualSteps, fastStartedAt, onAddWater, onSetSleep, onStartFast, onBreakFast, onEditFast, fastedTodayHours, shown = ALL_TRACKERS_ON }: Props) {
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const stacked = useStacked();
  // At 12:05 AM "Evening hunger" and "Did you log everything today?" asked
  // about a new, empty day (S25 r8 TODAY-3); until 4 AM they are last night's.
  const hungerLabel = t(eveningIsYesterday ? 'metrics.hungerLastNight' : 'metrics.hunger');
  const dayLoggedLabel = t(eveningIsYesterday ? 'metrics.dayLoggedYesterday' : 'metrics.dayLogged');
  // Water is STORED in fl oz and SHOWN in the profile's unit (S18-8): a pt-BR
  // user reads ml and taps +250, and the store never notices. All of the
  // conversion is `water-display.ts`; this component only ever hands
  // `onAddWater` a fl-oz total.
  const unitSystem = useUnitSystem();
  const waterUnit = t(unitSystem === 'metric' ? 'water.unitMl' : 'water.unit');
  const waterShown = displayWater(water, unitSystem);
  const step = waterStep(unitSystem);
  // The totals written that the prop may not show yet (`waterBase`). Read and
  // written in the tap handler and the effect below — never during render.
  const pendingWater = useRef<PendingWater | null>(null);
  useEffect(() => {
    // Caught up: the prop now shows the newest total written.
    if (pendingWater.current && water === pendingWater.current.latest) pendingWater.current = null;
  }, [water]);
  const addWater = (deltaDisplay: number) => {
    // A stepper moves through values; it is not a button press (review P6).
    haptics.selection();
    const now = Date.now();
    const base = waterBase(water, pendingWater.current, now);
    const next = Math.max(0, base + toFlOz(deltaDisplay, unitSystem));
    pendingWater.current = nextPendingWater(water, pendingWater.current, base, next, now);
    onAddWater(next);
    // The pill's label says what a tap ADDS; nothing said what the total
    // became, so a screen-reader user tapped +250 and heard silence.
    announce(t('metrics.waterNowA11y', { n: displayWater(next, unitSystem), unit: waterUnit }));
  };
  // `now` is STATE, advanced by the row's 30 s tick below, and passed in —
  // never read inside the helpers. The React Compiler caches a call on its
  // arguments, so `fastingValue(...)` reading `Date.now()` itself was computed
  // once per fast and the running label sat at its first value while the
  // timer re-rendered the row for nothing (found 2026-10-21, confirmed in the
  // compiled output). The floor at the fast's start covers the render between
  // starting a fast and the tick effect re-arming.
  const [nowTick, setNowTick] = useState(() => Date.now());
  const now = Math.max(nowTick, fastStartedAt?.getTime() ?? 0);
  const fastValue = fastingValue(fastStartedAt, fastedTodayHours, t, locale, now);
  const longFast = fastNeedsCheck(fastStartedAt, now);
  // "7h 42m" — the one sleep format, core's, the same as Trends' "7h 9m"
  // (S25 r3 TR-6): "7.7 h" here beside it read as a different kind of number.
  // Digits through the locale, as before.
  const sleepValue =
    sleep != null ? formatSleepDuration(sleep, t('trends.sleepHeadline'), (n) => formatNumber(n, locale)) : null;
  const activityValue = activity
    ? [
        activity.steps != null
          ? usualSteps
            ? t('metrics.stepsVsUsual', { n: formatNumber(activity.steps, locale), usual: formatNumber(usualSteps, locale) })
            : t('metrics.steps', { n: formatNumber(activity.steps, locale) })
          : null,
        activity.activeKcal != null
          ? t('metrics.activeKcal', { n: formatNumber(activity.activeKcal, locale) })
          : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : '';
  const [sleepOpen, setSleepOpen] = useState(false);
  const [hungerOpen, setHungerOpen] = useState(false);
  const hungerValue = hunger != null ? t('metrics.hungerValue', { n: hunger }) : null;
  const [waterOpen, setWaterOpen] = useState(false);
  useEffect(() => {
    if (!fastStartedAt) return;
    setNowTick(Date.now());
    const id = setInterval(() => setNowTick(Date.now()), 30000);
    return () => clearInterval(id);
  }, [fastStartedAt]);

  // Which rows draw, in order; a divider goes above every row but the first
  // one drawn. All hooks above run first — this may return null.
  const rows = metricRows({ shown, fastStartedAt, activity, hasHunger: !!onSetHunger, hasDayLogged: !!onSetDayLogged });
  const { fast: showFast, water: showWater, sleep: showSleep, hunger: showHunger, dayLogged: showDayLogged, activity: showActivity } = rows;
  const order = [showFast, showWater, showSleep, showHunger, showDayLogged, showActivity];
  const firstShown = order.indexOf(true);
  if (firstShown === -1) return null;
  const divider = (i: number) => (firstShown < i ? <View style={styles.divider} /> : null);

  return (
    <View style={styles.card} testID="daily-metrics">
      {/* Fasting. The VALUE is the way in to the editor and the button stays
          the timer — the same split the Water row below uses, and for the same
          reason: starting and ending a fast is the daily action, correcting one
          is a rare repair, and a repair that shares a control with the common
          action gets hit by accident. The pencil is what says the number is
          touchable at all; without it this row looks inert. Wraps like the
          Water row: at large text "Fasting · 14 h 03 min" and the End button
          cannot share a line at 360dp (review A1). */}
      {showFast ? (
      <>
      <View style={[styles.row, styles.rowWrap]} testID="fast-row">
        <View style={styles.leadGroup}>
          <HabitIcon metric="fasting" />
          <PressScale
            scaleTo={onEditFast ? 0.96 : 1}
            style={styles.left}
            hitSlop={PILL_SLOP}
            onPress={onEditFast ? () => { haptics.tap(); onEditFast(); } : undefined}
            disabled={!onEditFast}
            accessibilityRole={onEditFast ? 'button' : undefined}
            // Name AND value: an `accessibilityLabel` replaces the children, so
            // the label alone meant the elapsed time was never read at all.
            accessibilityLabel={`${t('metrics.fasting')}, ${fastValue}`}
            accessibilityHint={t('fast.editHint')}
            testID="fast-open"
          >
            <Text style={styles.label}>{t('metrics.fasting')}</Text>
            <View style={styles.waterValueRow}>
              <Text style={styles.value}>{fastValue}</Text>
              {/* The pencil marks a number to correct; "Not fasting" is not
                  one (S25 r2 TODAY-2) — but it still opens the sheet (to log a
                  fast after the fact), so it carries a chevron, the mark of a
                  row that goes somewhere (S25 r3 FAST-1). */}
              {onEditFast ? (
                <Ionicons
                  name={fastStartedAt ? 'pencil' : 'chevron-forward'}
                  size={fastStartedAt ? 12 : 16}
                  color={colors.faint}
                  testID={fastStartedAt ? undefined : 'fast-open-chevron'}
                />
              ) : null}
            </View>
          </PressScale>
        </View>
        <View style={styles.trailGroup}>
          <PressScale
            scaleTo={0.92}
            style={[styles.action, fastStartedAt ? styles.actionStop : null]}
            onPress={() => {
              haptics.tap();
              fastStartedAt ? onBreakFast() : onStartFast();
            }}
            hitSlop={PILL_SLOP}
            accessibilityRole="button"
            // "End" alone does not say what ends; the visible word is short for
            // the row's width, the spoken one need not be.
            accessibilityLabel={fastStartedAt ? t('metrics.endFastA11y') : t('metrics.startFast')}
            testID="fast-toggle"
          >
            <Text style={[styles.actionText, fastStartedAt && styles.actionTextStop]}>
              {fastStartedAt ? t('metrics.end') : t('metrics.startFast')}
            </Text>
          </PressScale>
        </View>
      </View>
      {/* A fast past three days is far more often a forgotten End than a
          fast, and a counter reading "329h 33m" just keeps counting it (S21).
          The row asks instead, gently — no colour of alarm, and both ways out
          are the controls right above it: End, or tap the time to fix the
          start. */}
      {longFast ? (
        <Text style={styles.fastCheck} testID="fast-check">
          {t('metrics.fastCheck')}
        </Text>
      ) : null}
      </>
      ) : null}

      {/* Water. The quick pills are the fast path and stay; the VALUE is the
          way in to an exact amount. A user asked for this in as many words —
          "solo se pueden anotar las opciones q estan puestas … no hay un opcion
          customizada cmo poner 5oz" (2026-08-22, in-app feedback) — and he was
          right: +8/+16/+24 cover the common glass and nothing else. Same shape
          as the Sleep row directly below, so it is one interaction to learn
          rather than two. */}
      {/* Two lines, always: label/value + Trends shortcut, then a tray of
          four equal pills that starts under the label and ends under the
          shortcut. Four 44pt pills, the shortcut and "48 fl oz" do not fit
          one line on a 402pt iPhone; the row used to wrap the moment −8
          appeared, and its first fix (5abbcea7) right-aligned the pills on
          their own line, which still read as a stray fragment (owner, 10/07).
          −8 is always in its slot and disabled at 0, so no pill moves or
          resizes under a repeat tap — +8 cannot become −8 on the second tap. */}
      {showWater ? (
      <>
      {divider(1)}
      <View style={styles.waterRow} testID="water-row">
        <View style={styles.waterHead}>
          <View style={styles.leadGroup}>
            <HabitIcon metric="water" />
            <PressScale
              scaleTo={0.96}
              style={styles.left}
              hitSlop={PILL_SLOP}
              onPress={() => { haptics.tap(); setWaterOpen(true); }}
              accessibilityRole="button"
              accessibilityLabel={`${t('water.title')}, ${waterShown} ${waterUnit}`}
              accessibilityHint={t('water.amount')}
              testID="water-open"
            >
              <Text style={styles.label}>{t('metrics.water')}</Text>
              <View style={styles.waterValueRow}>
                <Text style={styles.value}>{waterShown} {waterUnit}</Text>
                <Ionicons name="pencil" size={12} color={colors.faint} />
              </View>
            </PressScale>
          </View>
        </View>
        <View style={[styles.waterBtns, stacked && styles.waterBtnsStacked]} testID="water-pills">
          {/* The pill text is a bare number; the label says what it is and in
              what unit, or a screen reader hears "plus eight". `hitSlop` lifts
              the 26dp pill to the 44pt target without widening the row
              (S18-15) — vertical only, the pills sit 4dp apart. testIDs keep
              the US numbers: four flows drive the row by them. */}
          <PressScale
            scaleTo={0.88}
            // Neutral (S25 r6 TL-14): taking water away drawn like the add
            // pills read as a fourth way to add. Filled like them, in the
            // secondary fill (S25 r12 TODAY-3): outlined, it was the one chip
            // of another kind.
            style={[styles.pill, styles.pillMinus, styles.trayPill, stacked && styles.trayPillStacked, water <= 0 && styles.pillDisabled]}
            hitSlop={PILL_SLOP}
            disabled={water <= 0}
            accessibilityRole="button"
            accessibilityState={{ disabled: water <= 0 }}
            accessibilityLabel={t('water.removeA11y', { n: step, unit: waterUnit })}
            onPress={() => addWater(-step)}
            testID="water-minus"
          >
            <Text style={[styles.pillText, styles.pillMinusText]}>−{step}</Text>
            <Text style={[styles.pillUnit, styles.pillMinusUnit]}>{waterUnit}</Text>
          </PressScale>
          {WATER_PILLS[unitSystem].map((n, i) => (
            <PressScale
              key={n}
              scaleTo={0.88}
              style={[styles.pill, styles.trayPill, stacked && styles.trayPillStacked]}
              hitSlop={PILL_SLOP}
              accessibilityRole="button"
              accessibilityLabel={t('water.addA11y', { n, unit: waterUnit })}
              onPress={() => addWater(n)}
              testID={`water-plus-${WATER_PILLS.us[i]}`}
            >
              <Text style={styles.pillText}>+{n}</Text>
              {/* The unit on every pill (S25 r4 TODAY-3): "+8" alone did not
                  say ounces or millilitres. Under the number, so four pills
                  still fit a 360 dp row. */}
              <Text style={styles.pillUnit}>{waterUnit}</Text>
            </PressScale>
          ))}
        </View>
      </View>
      </>
      ) : null}

      {/* Sleep. The value opens the editor like Fasting's and Water's do —
          it was the one row whose number did nothing when tapped (review U5),
          and one label/value node for a reader: "Sleep, not logged" rather
          than "Sleep" then a bare dash (review A4). It is the row's ONE
          control (S25 r2 TODAY-2): a "—" with a pencil beside a Log button
          was two controls for one action. Unlogged, the value says "Log". */}
      {showSleep ? (
      <>
      {divider(2)}
      <View style={[styles.row, styles.rowWrap]} testID="sleep-row">
        <View style={styles.leadGroup}>
          <HabitIcon metric="sleep" />
          <PressScale
            scaleTo={0.96}
            style={styles.left}
            hitSlop={PILL_SLOP}
            onPress={() => { haptics.tap(); setSleepOpen(true); }}
            accessibilityRole="button"
            accessibilityLabel={`${t('metrics.sleep')}, ${sleepValue ?? t('metrics.notLogged')}`}
            accessibilityHint={sleep != null ? t('metrics.sleepEditA11y') : t('metrics.sleepLogA11y')}
            testID="sleep-value"
          >
            <Text style={styles.label}>{t('metrics.sleep')}</Text>
            <View style={styles.waterValueRow}>
              {sleepValue != null ? (
                <>
                  <Text style={styles.value}>{sleepValue}</Text>
                  <Ionicons name="pencil" size={12} color={colors.faint} />
                </>
              ) : (
                <Text style={[styles.value, styles.valueMuted]}>{t('metrics.notLoggedValue')}</Text>
              )}
            </View>
          </PressScale>
        </View>
        <View style={styles.trailGroup}>
          {sleepValue == null ? (
            // Unlogged: the value says so, and the one action is a Log button
            // (S25 r4 TODAY-3) — "Log" as the VALUE read as a verb in a noun's
            // slot.
            <PressScale
              scaleTo={0.92}
              style={styles.action}
              hitSlop={PILL_SLOP}
              onPress={() => { haptics.tap(); setSleepOpen(true); }}
              accessibilityRole="button"
              accessibilityLabel={`${t('metrics.log')}, ${t('metrics.sleep')}`}
              testID="sleep-log"
            >
              <Text style={styles.actionText}>{t('metrics.log')}</Text>
            </PressScale>
          ) : null}
        </View>
      </View>
      </>
      ) : null}

      {/* Evening hunger, beside Sleep: one 0–10 rating per day (0 = full,
          10 = starving), editable. Display only — Trends averages it over 7
          days and nothing reads it into a target. */}
      {showHunger ? (
        <>
          {divider(3)}
          <View style={[styles.row, styles.rowWrap]} testID="hunger-row">
            <View style={styles.leadGroup}>
              <View style={styles.habitIcon} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                <Ionicons name="restaurant-outline" size={16} color={colors.muted} />
              </View>
              <PressScale
                scaleTo={0.96}
                style={styles.left}
                hitSlop={PILL_SLOP}
                onPress={() => { haptics.tap(); setHungerOpen(true); }}
                accessibilityRole="button"
                accessibilityLabel={`${hungerLabel}, ${hungerValue ?? t('metrics.notLogged')}`}
                accessibilityHint={t('metrics.hungerScale')}
                testID="hunger-value"
              >
                <Text style={styles.label}>{hungerLabel}</Text>
                {/* One control, as Sleep (S25 r2 TODAY-2). */}
                <View style={styles.waterValueRow}>
                  {hungerValue != null ? (
                    <>
                      <Text style={styles.value}>{hungerValue}</Text>
                      <Ionicons name="pencil" size={12} color={colors.faint} />
                    </>
                  ) : (
                    <Text style={[styles.value, styles.valueMuted]}>{t('metrics.notLoggedValue')}</Text>
                  )}
                </View>
              </PressScale>
            </View>
            <View style={styles.trailGroup}>
            {hungerValue == null ? (
              // Unlogged: the value says so, and the one action is a Log button
              // (S25 r4 TODAY-3) — "Log" as the VALUE read as a verb in a noun's
              // slot.
              <PressScale
                scaleTo={0.92}
                style={styles.action}
                hitSlop={PILL_SLOP}
                onPress={() => { haptics.tap(); setHungerOpen(true); }}
                accessibilityRole="button"
                accessibilityLabel={`${t('metrics.log')}, ${hungerLabel}`}
                testID="hunger-log"
              >
                <Text style={styles.actionText}>{t('metrics.log')}</Text>
              </PressScale>
            ) : null}
            </View>
          </View>
        </>
      ) : null}

      {/* "Day fully logged?" — tri-state (2026-10-24, `complete-day.ts`). The
          maintenance estimate only counts a day under 1,000 kcal when it is
          marked Yes, and never counts one marked No; unset leaves it to the
          1,000 kcal rule. Two chips, the chosen one filled; tapping the chosen
          one again takes the answer back. Lives with the other one-per-day
          answers rather than in the diary, which is a list of entries. */}
      {showDayLogged && onSetDayLogged ? (
        <>
          {divider(4)}
          <View style={[styles.row, styles.rowWrap]} testID="day-logged-row">
            <View style={styles.leadGroup}>
              <View style={styles.habitIcon} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                <Ionicons name="checkmark-done-outline" size={16} color={colors.muted} />
              </View>
              <View style={styles.left}>
                <Text style={styles.label} nativeID="day-logged-label">{dayLoggedLabel}</Text>
                <Text style={styles.dayLoggedNote} testID="day-logged-state">
                  {dayLogged === true
                    ? t(travelDay ? 'metrics.dayLoggedYesNoteTrip' : 'metrics.dayLoggedYesNote')
                    : dayLogged === false
                      ? t(travelDay ? 'metrics.dayLoggedNoNoteTrip' : 'metrics.dayLoggedNoNote')
                      : estimatedDay
                        ? t('metrics.dayLoggedUnsetNoteEstimated')
                        : t(travelDay ? 'metrics.dayLoggedUnsetNoteTrip' : 'metrics.dayLoggedUnsetNote')}
                </Text>
              </View>
            </View>
            <View style={styles.trailGroup} accessibilityRole="radiogroup" accessibilityLabel={dayLoggedLabel}>
              {([true, false] as const).map((answer) => {
                const on = dayLogged === answer;
                return (
                  <PressScale
                    key={String(answer)}
                    scaleTo={0.92}
                    style={[styles.action, on && styles.dayLoggedChipOn]}
                    hitSlop={PILL_SLOP}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={answer ? t('metrics.dayLoggedYes') : t('metrics.dayLoggedNo')}
                    accessibilityHint={on ? t('metrics.dayLoggedClearHint') : undefined}
                    onPress={() => {
                      haptics.selection();
                      onSetDayLogged(on ? null : answer);
                    }}
                    testID={answer ? 'day-logged-yes' : 'day-logged-no'}
                  >
                    <Text style={[styles.actionText, on && styles.dayLoggedChipTextOn]}>
                      {answer ? t('metrics.dayLoggedYes') : t('metrics.dayLoggedNo')}
                    </Text>
                  </PressScale>
                );
              })}
            </View>
          </View>
        </>
      ) : null}

      {/* Activity — imported from Apple Health / Health Connect, so there's no
          action button: the app can't produce these and never writes them back.
          The whole row is hidden unless a value actually arrived, so anyone
          without Health connected sees no permanently-empty strip. */}
      {showActivity ? (
        <>
          {divider(5)}
          <View style={styles.row}>
            {/* One node, label and value together (review A4). */}
            <View
              style={styles.left}
              accessible
              accessibilityLabel={`${t('metrics.activity')}, ${activityValue}`}
            >
              <Text style={styles.label}>{t('metrics.activity')}</Text>
              <Text style={styles.value} testID="activity-value">
                {activityValue}
              </Text>
            </View>
          </View>
        </>
      ) : null}

      <WaterModal
        visible={waterOpen}
        current={water}
        unitSystem={unitSystem}
        onClose={() => setWaterOpen(false)}
        onSave={(next) => {
          onAddWater(next);
          haptics.success();
          setWaterOpen(false);
        }}
      />

      {onSetHunger ? (
        <HungerModal
          title={hungerLabel}
          lastNight={eveningIsYesterday}
          visible={hungerOpen}
          initial={hunger}
          onClose={() => setHungerOpen(false)}
          onSave={(level) => {
            onSetHunger(level);
            haptics.success();
            setHungerOpen(false);
          }}
        />
      ) : null}

      <SleepModal
        visible={sleepOpen}
        initial={sleep}
        initialTimes={sleepTimes}
        onClose={() => setSleepOpen(false)}
        onSave={(h, times) => {
          onSetSleep(h, times);
          haptics.success();
          setSleepOpen(false);
        }}
      />
      {showFast || showWater || showSleep ? (
        <>
          <View style={styles.divider} />
          <HabitsTrendsLink />
        </>
      ) : null}
    </View>
  );
}

/**
 * Water entry.
 *
 * ## What a user asked for, and what that does NOT mean
 *
 * *"no hay un opcion customizada cmo poner 5oz"* (in-app feedback,
 * 2026-08-22). The row's pills answer "I drank a glass"; this answers "I drank
 * five ounces". That is the whole requirement.
 *
 * **The first build of this sheet had a segmented Add/Set control, a row of
 * quick chips, and the field — three ways to choose a number stacked above one
 * another, for logging water.** It was rebuilt the same day: the chips
 * duplicated the +8/+16/+24 already on the row two inches above, the segmented
 * pair implied the two modes were equally likely when one is a daily action and
 * the other is a rare repair, and on a 360dp screen the extra rows pushed Save
 * under the keyboard. Adding controls because they are easy to add is how a
 * one-field sheet becomes a form.
 *
 * What is left is a field, the total it will produce, and one quiet way out to
 * the rare case. `Add` is the default and never carries state between opens —
 * a common action must not depend on what was done last time.
 */
function WaterModal({
  visible,
  current,
  unitSystem,
  onSave,
  onClose,
}: {
  visible: boolean;
  /** Today's total, in stored fl oz. */
  current: number;
  unitSystem: UnitSystem;
  /** Receives the next total in fl oz — the store's unit, whatever is shown. */
  onSave: (nextTotal: number) => void;
  onClose: () => void;
}) {
  const t = useT();
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const inputRef = useDeferredFocus(visible);
  const padDoneProps = usePadDoneProps();
  const [mode, setMode] = useState<'add' | 'set'>('add');
  const [value, setValue] = useState('');
  // The faint Add was tapped with no amount (owner, 2026-12-05): say so.
  const [asked, setAsked] = useState(false);
  const unit = t(unitSystem === 'metric' ? 'water.unitMl' : 'water.unit');
  const currentShown = displayWater(current, unitSystem);
  const maxShown = waterMaxDisplay(unitSystem);

  useEffect(() => {
    if (visible) {
      setMode('add');
      setValue('');
    }
  }, [visible]);

  // Comma accepted as the decimal point (pt-BR keyboards) — see EntrySheet.
  const n = Number(value.trim().replace(',', '.'));
  const parsed = value.trim() !== '' && Number.isFinite(n) && n >= 0;
  // Arithmetic in the DISPLAY unit (what the user is reasoning in), converted
  // to fl oz once, at the save boundary.
  const nextShown = parsed ? Math.round(mode === 'add' ? currentShown + n : n) : currentShown;
  const nextTotal = parsed ? toFlOz(nextShown, unitSystem) : current;
  const over = nextShown > maxShown;
  const valid = parsed && !over;

  function toggleMode() {
    haptics.tap();
    const next = mode === 'add' ? 'set' : 'add';
    setMode(next);
    // Set total starts from what is on screen, so correcting 16 to 15 is one
    // keystroke. Add stays empty — prefilling it would read as "add 16 more".
    setValue(next === 'set' ? String(currentShown) : '');
  }

  return (
    <BottomSheet native detents="fit" visible={visible} onClose={onClose}>
            {/* Cancel, top left, as on every sheet (S25 r5 SHEET-1): the
                grabber was the only way out drawn. */}
            <View style={styles.sheetHead}>
              <SheetHeader
                title={t(mode === 'add' ? 'water.addTitle' : 'water.setTitle')}
                leading={{ label: t('common.cancel'), onPress: onClose, testID: 'water-cancel' }}
                // Save in the header, as Log weight and Add measurement have it
                // (S25 r17 SHEET-1, the BD-1 pattern): one place to confirm, the
                // one the keypad cannot cover; faint until there is an amount.
                // Named for what it does (S25 r6 TL-16): "Add" in add mode,
                // "Save" when it replaces the total.
                trailing={{
                  label: t(mode === 'add' ? 'common.add' : 'common.save'),
                  onPress: () => valid && onSave(clampWaterFlOz(nextTotal)),
                  disabled: !valid,
                  // A tap on the faint Add with no amount marks the field and
                  // puts the cursor there, instead of doing nothing.
                  onDisabledPress: !parsed
                    ? () => {
                        setAsked(true);
                        haptics.warning();
                        inputRef.current?.focus();
                        announce(t('water.enterAmount'));
                      }
                    : undefined,
                  // What an empty button waits for, to a reader (S25 r2 ADD-6).
                  accessibilityHint: !parsed ? t('water.enterAmount') : undefined,
                  testID: 'water-save',
                }}
                testID="water-head"
              />
            </View>

            <View style={styles.inputRow}>
              <SheetTextInput
                ref={inputRef}
                style={[styles.input, asked && !parsed && styles.inputBad]}
                // Words, never a digit (S25 LOG-1): a grey "5" read as an
                // amount already typed. No unit (S25 r6 TL-16): "Amount in
                // fl oz" repeated the unit drawn beside the field.
                placeholder={t('water.amount')}
                placeholderTextColor={colors.faint}
                keyboardType="number-pad"
                value={value}
                onChangeText={setValue}
                selectTextOnFocus
                {...padDoneProps}
                onSubmitEditing={() => valid && onSave(clampWaterFlOz(nextTotal))}
                accessibilityLabel={t(mode === 'add' ? 'water.addTitle' : 'water.setTitle')}
                testID="water-input"
              />
              <Text style={styles.inputUnit}>{unit}</Text>
            </View>

            {/* The total is what is actually being changed, so the total is
                what this line shows — which is why nobody has to do the sum. */}
            {/* The mode switch sits beside this line, under the field, because
                the keyboard opens with the sheet: anything lower is behind it.
                (It shared the title row until Cancel took the header's lead,
                S25 r5 SHEET-1; Save is in the header since S25 r17 SHEET-1.) */}
            <AdaptiveRow style={styles.waterNoteRow} gap={space.sm}>
              <Text
                style={[styles.sheetNote, styles.waterNote, (over || (asked && !parsed)) && styles.sheetNoteBad]}
                testID="water-preview"
              >
                {over
                  ? t('water.tooMuch', { n: maxShown, unit })
                  : asked && !parsed
                    ? t('water.enterAmount')
                  : mode === 'set'
                    ? t('water.setHint')
                    : parsed
                      ? t('water.preview', { from: currentShown, to: nextShown, unit })
                      : t('water.today', { n: currentShown, unit })}
              </Text>
              {/* A real TARGET box (`sheetLinkBtn`), not a hitSlop TalkBack ignores. */}
              <TouchableOpacity onPress={toggleMode} style={styles.sheetLinkBtn} accessibilityRole="button" testID="water-mode-toggle">
                <Text style={styles.sheetLink}>
                  {t(mode === 'add' ? 'water.switchToSet' : 'water.switchToAdd')}
                </Text>
              </TouchableOpacity>
            </AdaptiveRow>
    </BottomSheet>
  );
}

function SleepModal({
  visible,
  initial,
  initialTimes,
  onSave,
  onClose,
}: {
  visible: boolean;
  initial: number | null;
  initialTimes?: { bedtime?: string; wakeTime?: string };
  onSave: (hours: number, times: { bedtime: string | null; wakeTime: string | null }) => void;
  onClose: () => void;
}) {
  const t = useT();
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const locale = useLocale();
  const inputRef = useDeferredFocus(visible);
  const doneKeyProps = useDoneKeyProps();
  const padDoneProps = usePadDoneProps();
  const [value, setValue] = useState('');
  // The faint Save was tapped with the hours empty: say so.
  const [asked, setAsked] = useState(false);
  // …or on an untouched night: say why (shown only while still untouched).
  const [askedNoChange, setAskedNoChange] = useState(false);
  // Hours AND minutes (S25 r4 SLEEP-2): the sheet said "7.7 h" over a row
  // that says "7h 42m" — one night, two formats. The minutes field is the
  // row's format; a decimal typed into hours still works, and clears it.
  const [minutes, setMinutes] = useState('');
  const stackedHM = useStacked();
  // Program v2: optional bedtime / wake time, "HH:MM". Hours are what counts —
  // actual sleep, not time in bed — so these never compute the hours.
  const [bed, setBed] = useState('');
  const [wake, setWake] = useState('');

  useEffect(() => {
    if (visible) {
      const parts = initial != null ? sleepHM(initial) : null;
      setValue(parts ? String(parts.h) : '');
      setMinutes(parts && parts.m > 0 ? String(parts.m) : '');
      setBed(initialTimes?.bedtime ? clockExample(initialTimes.bedtime, locale) : '');
      setWake(initialTimes?.wakeTime ? clockExample(initialTimes.wakeTime, locale) : '');
      setAskedNoChange(false);
    }
  }, [visible, initial, initialTimes, locale]);

  // Comma accepted as the decimal point (pt-BR keyboards) — see EntrySheet.
  const hoursN = Number(value.trim().replace(',', '.'));
  const minN = minutes.trim() === '' ? 0 : Number(minutes.trim());
  const minutesValid = Number.isInteger(minN) && minN >= 0 && minN <= 59;
  // Two decimals when minutes are in it: 7 h 10 min is 7.17, which reads back
  // as 7h 10m. A typed decimal is kept exactly as typed.
  const n = minN > 0 ? Math.round((hoursN + minN / 60) * 100) / 100 : hoursN;
  const bedTime = bed.trim() === '' ? null : normalizeClockTime(bed);
  const wakeTime = wake.trim() === '' ? null : normalizeClockTime(wake);
  const timesValid = bedTime !== undefined && wakeTime !== undefined;
  // Said, not only enforced: past 24 Save just went grey with no reason.
  const hoursOutOfRange = value.trim() !== '' && Number.isFinite(n) && (n < 0 || n > 24);
  const valid = value.trim() !== '' && Number.isFinite(n) && n >= 0 && n <= 24 && minutesValid && timesValid;
  // Tonight's logged sleep, untouched: saving it would write the same night
  // again. Faint, as Edit entry is until something changes (S25 r22 SAVE-2,
  // the one Save rule). Half a minute of slack: h + m/60 round-trips to 2 dp.
  const unchanged =
    valid &&
    initial != null &&
    Math.abs(n - initial) < 1 / 120 &&
    (bedTime ?? null) === (initialTimes?.bedtime ?? null) &&
    (wakeTime ?? null) === (initialTimes?.wakeTime ?? null);
  const canSave = valid && !unchanged;
  const save = () => canSave && onSave(n, { bedtime: bedTime ?? null, wakeTime: wakeTime ?? null });
  // Asleep longer than in bed (S25 r2 SLEEP-1): 7.7 h against an 11:30 PM →
  // 6:45 AM window saved without a word. Said, not blocked — one of the two
  // numbers is wrong and only the user knows which.
  const window = bedTime && wakeTime ? sleepWindowMinutes(bedTime, wakeTime) : null;
  const overWindow = window != null && valid && n * 60 > window + 1;

  return (
    <BottomSheet native detents="fit" visible={visible} onClose={onClose}>
      <View style={styles.sheetHead}>
        <SheetHeader
          title={t('metrics.hoursSlept')}
          leading={{ label: t('common.cancel'), onPress: onClose, testID: 'sleep-cancel' }}
          // Save in the header, as Log weight and Add measurement have it
          // (S25 r17 SHEET-1, the BD-1 pattern): the bottom button sat under
          // two optional clock fields and the keypad; faint until it can save.
          trailing={{
            label: t('common.save'),
            onPress: save,
            disabled: !canSave,
            // Empty hours: a tap marks the field instead of doing nothing.
            // Untouched: a tap says a change is what it waits for. Other
            // reasons already have their red line under the fields.
            onDisabledPress:
              value.trim() === ''
                ? () => {
                    setAsked(true);
                    haptics.warning();
                    inputRef.current?.focus();
                    announce(t('metrics.sleepEnterHours'));
                  }
                : unchanged
                  ? () => {
                      setAskedNoChange(true);
                      haptics.warning();
                      announce(t('entry.saveHintNoChange'));
                    }
                  : undefined,
            accessibilityHint:
              value.trim() === '' ? t('metrics.sleepEnterHours') : unchanged ? t('entry.saveHintNoChange') : undefined,
            testID: 'sleep-save',
          }}
          testID="sleep-head"
        />
      </View>
      {/* Hours and minutes side by side; stacked at large text, where four
          items in one row would squeeze both fields to a digit. */}
      <View style={[styles.inputRow, stackedHM && styles.hmStacked]}>
        <View style={styles.hmPair}>
          <SheetTextInput
            ref={inputRef}
            style={[styles.input, asked && value.trim() === '' && styles.inputBad]}
            placeholder="8"
            placeholderTextColor={colors.faint}
            // Hours take a decimal (7.5): the numeric pad has no point on iOS.
            keyboardType="decimal-pad"
            value={value}
            // Prefilled with last night's value, so the first keystroke must
            // REPLACE it rather than append to it — 7 becoming 78 is not an
            // edit anybody meant. Same rule as the water and weight sheets.
            selectTextOnFocus
            {...padDoneProps}
            onChangeText={(v) => {
              setValue(v);
              // "7.7" is a whole answer; the minutes beside it would add to it.
              if (/[.,]/.test(v)) setMinutes('');
            }}
            onSubmitEditing={save}
            accessibilityLabel={t('metrics.hoursSlept')}
            testID="sleep-input"
          />
          <Text style={styles.inputUnit}>{t('metrics.hoursUnit')}</Text>
        </View>
        <View style={styles.hmPair}>
          <SheetTextInput
            style={styles.input}
            placeholder="0"
            placeholderTextColor={colors.faint}
            keyboardType="number-pad"
            maxLength={2}
            value={minutes}
            selectTextOnFocus
            {...padDoneProps}
            onChangeText={(v) => setMinutes(v.replace(/[^0-9]/g, ''))}
            onSubmitEditing={save}
            accessibilityLabel={t('metrics.minutesSlept')}
            testID="sleep-minutes"
          />
          <Text style={styles.inputUnit}>{t('metrics.minutesUnit')}</Text>
        </View>
      </View>
      {asked && value.trim() === '' ? (
        <Text style={[styles.sheetNote, styles.sheetNoteBad]} accessibilityLiveRegion="polite" testID="sleep-hours-empty">
          {t('metrics.sleepEnterHours')}
        </Text>
      ) : null}
      {askedNoChange && unchanged ? (
        <Text style={styles.sheetNote} accessibilityLiveRegion="polite" testID="sleep-no-change">
          {t('entry.saveHintNoChange')}
        </Text>
      ) : null}
      {!minutesValid ? (
        <Text style={[styles.sheetNote, styles.sheetNoteBad]} accessibilityLiveRegion="polite" testID="sleep-minutes-invalid">
          {t('metrics.sleepMinutesRange')}
        </Text>
      ) : null}
      {hoursOutOfRange ? (
        <Text
          style={[styles.sheetNote, styles.sheetNoteBad]}
          accessibilityLiveRegion="polite"
          testID="sleep-hours-invalid"
        >
          {t('metrics.sleepHoursRange')}
        </Text>
      ) : null}
      {/* The hours' own caption: under them, at their left edge, with room
          before the times (S25 r7 TL-29 — centred and tight above the
          Bedtime / Wake labels it read as THEIR caption). */}
      <Text style={[styles.sheetNote, styles.sleepHint]} testID="sleep-actual-hint">{t('metrics.sleepActualHint')}</Text>
      {/* Visible labels (WCAG 3.3.2): the placeholders were the only ones,
          and they went the moment a time was typed. */}
      <View style={styles.inputRow}>
        <View style={styles.timeField}>
          <Text style={styles.fieldLabel}>{t('metrics.bedtimeOptional')}</Text>
          {hasNativeDateField ? (
            <SleepClockPill value={bed} onChange={setBed} start="23:00" label={t('metrics.bedtimeOptional')} testID="sleep-bedtime" />
          ) : (
          <SheetTextInput
            style={styles.input}
            // An example, marked as one (S25 r5 SLEEP-1): "Optional" alone
            // said nothing of what to type. "e.g." keeps it from reading as a
            // value (S25 r3: a bare 11:30 PM sat under a typed 7.7 h as if the
            // two disagreed); optional is said in the label.
            placeholder={t('metrics.timeExample', { time: clockExample('23:00', locale) })}
            placeholderTextColor={colors.faint}
            keyboardType="numbers-and-punctuation"
            value={bed}
            onChangeText={setBed}
            {...doneKeyProps}
            accessibilityLabel={t('metrics.bedtimeOptional')}
            testID="sleep-bedtime"
          />
          )}
        </View>
        <View style={styles.timeField}>
          <Text style={styles.fieldLabel}>{t('metrics.wakeTimeOptional')}</Text>
          {hasNativeDateField ? (
            <SleepClockPill value={wake} onChange={setWake} start="07:00" label={t('metrics.wakeTimeOptional')} testID="sleep-wake" />
          ) : (
          <SheetTextInput
            style={styles.input}
            placeholder={t('metrics.timeExample', { time: clockExample('07:00', locale) })}
            placeholderTextColor={colors.faint}
            keyboardType="numbers-and-punctuation"
            value={wake}
            onChangeText={setWake}
            {...doneKeyProps}
            accessibilityLabel={t('metrics.wakeTimeOptional')}
            testID="sleep-wake"
          />
          )}
        </View>
      </View>
      {!timesValid ? <Text style={[styles.sheetNote, styles.sheetNoteBad]} testID="sleep-times-invalid">{t('metrics.clockInvalid')}</Text> : null}
      {overWindow && window != null ? (
        <Text style={styles.sheetNote} accessibilityLiveRegion="polite" testID="sleep-over-window">
          {t('metrics.sleepOverWindow', {
            h: formatNumber(Math.floor(window / 60), locale),
            m: formatNumber(window % 60, locale),
          })}
        </Text>
      ) : null}
    </BottomSheet>
  );
}

/** Hours slept as whole hours and minutes — the row's "7h 42m", so the sheet
 *  opens on the same reading (SLEEP-2). Exported for test. */
export function sleepHM(hours: number): { h: number; m: number } {
  const total = Math.round(Math.max(0, hours) * 60);
  return { h: Math.floor(total / 60), m: total % 60 };
}

/** Minutes from bedtime to wake time, both "HH:MM", across midnight when the
 *  wake time is earlier on the clock. Exported for test. */
export function sleepWindowMinutes(bedtime: string, wakeTime: string): number {
  const mins = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
  const d = mins(wakeTime) - mins(bedtime);
  return d > 0 ? d : d + 24 * 60;
}

/** The hunger scale's two rows, inclusive bounds (S25 r20 HUNG-3). */
const HUNGER_ROWS: readonly (readonly [number, number])[] = [[HUNGER_MIN, 5], [6, HUNGER_MAX]];

/** The evening hunger sheet: eleven chips, 0–10, the current one selected.
 *  A tap on a number saves it (S25 r13 HUNG-1: pick then Save was two taps
 *  for one value). A chip grid rather than a field — the scale is eleven
 *  whole numbers, and a keyboard for one digit is a detour. */
function HungerModal({
  title,
  lastNight = false,
  visible,
  initial,
  onSave,
  onClose,
}: {
  title: string;
  /** Before 4 AM the sheet is about last night (S25 r8 TODAY-3); its question
   *  says so too (r9 HUNG-1: "Last night's hunger" over "…tonight?"). */
  lastNight?: boolean;
  visible: boolean;
  initial: number | null;
  onSave: (level: number) => void;
  onClose: () => void;
}) {
  const t = useT();
  const styles = useThemedStyles(createStyles);
  const [picked, setPicked] = useState<number | null>(initial);
  useEffect(() => {
    if (visible) setPicked(initial);
  }, [visible, initial]);
  const levels = Array.from({ length: HUNGER_MAX - HUNGER_MIN + 1 }, (_, i) => HUNGER_MIN + i);
  return (
    <BottomSheet native detents="fit" visible={visible} onClose={onClose}>
      <View style={styles.sheetHead}>
        <SheetHeader
          title={title}
          leading={{ label: t('common.cancel'), onPress: onClose, testID: 'hunger-cancel' }}
        />
      </View>
      {/* Why rate it at all (S25 r4 HUN-1) — the sheet asked for a number and
          never said what it was for. */}
      <Text style={styles.hungerWhy} testID="hunger-why">{t(lastNight ? 'metrics.hungerWhyLastNight' : 'metrics.hungerWhy')}</Text>
      {/* Two rows, 0–5 over 6–10 (S25 r20 HUNG-3): one row of 11 left each
          segment ≈28 pt wide, under the 44 pt floor. Each end's word sits by
          its number: "0 · Full" over 0, "10 · Starving" under 10 (r18 HUNG-2
          was the two words under different rows). */}
      <View style={styles.hungerEnds} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden testID="hunger-end-full">
        <Text style={styles.hungerEnd}>{t('metrics.hungerFull')}</Text>
      </View>
      <View style={styles.hungerGrid} accessibilityRole="radiogroup">
        {HUNGER_ROWS.map((row, r) => (
        <View key={r} style={styles.hungerRow} testID={`hunger-row-${r}`}>
        {/* Six equal columns on both rows (S25 r21 HUNG-4): the five chips of
            6–10 grew wider than 0–5's six, and the columns did not line up.
            The empty slot is the LAST one (S25 r24 HUN-6): first, it pushed
            6–10 to the right, out of line with where 0–5 starts. */}
        {levels.filter((n) => n >= row[0] && n <= row[1]).map((n) => {
          const on = picked === n;
          return (
            <PressScale
              key={n}
              scaleTo={0.9}
              style={[styles.hungerChip, on && styles.hungerChipOn]}
              onPress={() => {
                setPicked(n);
                onSave(n);
              }}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              // "3 of 10", and the meaning at the two ends the legend below
              // names (0 = full, 10 = starving): a bare "3" said nothing.
              accessibilityLabel={t(
                n === HUNGER_MIN ? 'metrics.hungerChipFullA11y' : n === HUNGER_MAX ? 'metrics.hungerChipStarvingA11y' : 'metrics.hungerChipA11y',
                { n },
              )}
              testID={`hunger-chip-${n}`}
            >
              <Text style={[styles.hungerChipText, on && styles.hungerChipTextOn]} maxFontSizeMultiplier={1.3} numberOfLines={1}>{n}</Text>
            </PressScale>
          );
        })}
        {r === 1 ? <View style={styles.hungerSlot} testID="hunger-row-spacer" /> : null}
        </View>
        ))}
      </View>
      {/* The two ends in readable words, by their ends of the scale
          (HUN-1): "0 = full · 10 = starving" was a tiny caption. Each chip
          speaks its own meaning already; these are for the eye. "10 ·
          Starving" ends under 10, the fifth column (HUN-6): the same six
          slots as the grid, the word right-aligned in 10's. */}
      <View style={[styles.hungerRow, styles.hungerEndsRow]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden testID="hunger-end-starving">
        {[0, 1, 2, 3, 4, 5].map((c) => (
          <View key={c} style={styles.hungerSlot}>
            {c === 4 ? (
              <Text style={[styles.hungerEnd, styles.hungerEndUnder]} numberOfLines={1} testID="hunger-end-starving-text">
                {t('metrics.hungerStarving')}
              </Text>
            ) : null}
          </View>
        ))}
      </View>
      {/* A tap saves; nothing said so (HUNG-4). */}
      <Text style={styles.hungerWhy} testID="hunger-tap-hint">{t('metrics.hungerTapToSave')}</Text>
    </BottomSheet>
  );
}

const createStyles = ({ colors, shadow }: Theme) => StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    ...shadow.e1,
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: space.sm },
  rowWrap: { flexWrap: 'wrap', rowGap: space.sm, columnGap: space.sm },
  // `flexShrink` so a long note ("Counts toward maintenance at 1,000 kcal or
  // more") wraps inside the card instead of running past its edge (S25 TODAY-3).
  left: { gap: 2, flexShrink: 1 },
  // The habit's identity mark + the row's label/value, as one leading cluster.
  leadGroup: { flexDirection: 'row', alignItems: 'center', gap: space.md, flexShrink: 1 },
  // The row's action(s) and its Trends shortcut, kept on one line together.
  trailGroup: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginLeft: 'auto' },
  // The identity mark: a soft circle with the habit-coloured glyph — the only
  // colour the row adds, an accent rather than a repaint. Borderless, so it
  // reads as a mark and not as a button.
  habitIcon: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.inputBg,
  },
  // The Trends shortcut, trailing: a full platform target, a muted chart
  // glyph — secondary to the row's action beside it.
  // The one Trends link at the card's foot (S25 r7 TL-15).
  trendsLink: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: TARGET, alignSelf: 'flex-start' },
  trendsLinkText: { fontSize: font.small, color: colors.teal, fontWeight: '700' },
  fastCheck: { fontSize: font.small, color: colors.muted, marginTop: -space.xs, marginBottom: space.xs },
  label: { fontSize: font.tiny, color: colors.muted, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 },
  value: { fontSize: font.body, color: colors.ink, fontWeight: '700' },
  // An unlogged Sleep/Hunger value: the word that opens the sheet, in the
  // action colour, where a dash and a separate Log button were (TODAY-2).
  valueLog: { color: colors.teal },
  valueMuted: { color: colors.muted, fontWeight: '600' },
  divider: { height: 1, backgroundColor: colors.line },
  action: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.ink,
  },
  actionStop: { borderColor: colors.danger },
  actionText: { fontSize: font.small, color: colors.ink, fontWeight: '700' },
  actionTextStop: { color: colors.danger },
  // `gap: md`, not `sm`: the shortcut's target hangs 6dp below its line and a
  // pill's vertical slop reaches 9-11dp above its own, so a tighter gap lets
  // a tap near +24's top edge land on the chart.
  waterRow: { paddingVertical: space.sm, gap: space.md },
  waterHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  // Indented by the habit icon (32) + the lead group's gap, so the tray
  // lines up under the label; each pill takes an equal share of the rest.
  waterBtns: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginLeft: 32 + space.md },
  trayPill: { flexGrow: 1, flexBasis: 0, paddingVertical: space.xs },
  pillUnit: { fontSize: font.tiny, color: colors.teal, fontWeight: '600' },
  // Large text (S25 AX-3): four pills in a row broke "+16" one digit per line.
  // Two columns, and the row gives up its icon indent to the full card width.
  waterBtnsStacked: { flexWrap: 'wrap', marginLeft: 0, rowGap: space.sm },
  trayPillStacked: { flexBasis: '45%' },
  pillDisabled: { opacity: 0.4 },
  waterValueRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  sheetNote: { fontSize: font.small, color: colors.muted, marginTop: space.xs, textAlign: 'center' },
  sleepHint: { textAlign: 'left', marginBottom: space.md },
  sheetNoteBad: { color: colors.danger },
  inputBad: { borderColor: colors.danger, borderWidth: 2 },
  sheetTitleRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  // The shared sheet header (S25 r5 SHEET-1), spaced as the old title was.
  sheetHead: { marginBottom: space.sm },
  // Muted and small on purpose: it is a way out, not a second primary action.
  // A teal text button, as every sheet's secondary action (S25 r21 WAT-2):
  // an underlined grey link read as a web page's.
  sheetLink: { fontSize: font.small, color: colors.teal, fontWeight: '700' },
  sheetLinkBtn: { minHeight: TARGET, minWidth: TARGET, justifyContent: 'center', alignItems: 'flex-end' },
  waterNoteRow: { justifyContent: 'space-between', marginTop: space.xs },
  waterNote: { flex: 1, textAlign: 'left', marginTop: 0 },
  timeField: { flex: 1, gap: space.xs },
  fieldLabel: { fontSize: font.small, color: colors.muted, fontWeight: '600' },
  pill: {
    minWidth: TARGET,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.tealSoft,
    backgroundColor: colors.tealSoft,
  },
  pillText: { fontSize: font.small, color: colors.teal, fontWeight: '700' },
  // A neutral TINT, as the add pills are a teal one (S25 r23 WAT-3): white
  // (`inputBg`) beside teal-filled pills read as the selected chip.
  pillMinus: { backgroundColor: colors.line, borderColor: colors.line },
  pillMinusText: { color: colors.ink },
  pillMinusUnit: { color: colors.muted },
  // NB: no backdrop / sheetWrap / sheet / handle styles here any more. Water
  // and Sleep render inside the shared `<BottomSheet>`, which owns all four —
  // and owns the two behaviours this file's hand-rolled copy never had: a
  // backdrop that fades IN PLACE (RN's `animationType="slide"` slides the dim
  // rectangle up the screen with the panel, which is the "weird backdrop" the
  // meal EntrySheet was rebuilt to avoid) and drag-to-dismiss on the handle.
  // The keyboard-grows padding moves with it.
  sheetTitle: { fontSize: font.h2, fontWeight: '800', color: colors.ink, marginBottom: space.md },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  hmPair: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm },
  hmStacked: { flexDirection: 'column', alignItems: 'stretch' },
  input: {
    flex: 1,
    backgroundColor: colors.inputBg,
    borderWidth: 1,
    // `lineStrong`: `line` measured 1.19:1 (light) / 1.27:1 (dark) against
    // the sheet — under WCAG 1.4.11's 3:1 for a field's boundary (S20).
    borderColor: colors.lineStrong,
    borderRadius: radius.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    fontSize: font.h2,
    color: colors.ink,
  },
  inputUnit: { fontSize: font.h3, color: colors.muted },
  // The sleep times' pill and its empty "Add" (S25 r14 SLEEP-1).
  clockAdd: { flex: 0, flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: TARGET },
  clockAddText: { fontSize: font.body, color: colors.teal, fontWeight: '600' },
  clockRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: TARGET },
  // Two rows, 0–5 and 6–10 (S25 r20 HUNG-3): one row of 11 measured ≈28 pt
  // a segment. Six across leaves ≈52 pt each on a 390 pt phone; every
  // segment keeps a 44 pt floor and a full-height target.
  hungerGrid: { gap: space.sm },
  hungerRow: { flexDirection: 'row', gap: space.sm },
  hungerSlot: { flex: 1, minWidth: TARGET },
  hungerWhy: { fontSize: font.body, color: colors.muted, marginTop: -space.sm, marginBottom: space.md },
  hungerEnds: { flexDirection: 'row', marginVertical: space.sm },
  hungerEnd: { flex: 1, fontSize: font.body, fontWeight: '600', color: colors.ink },
  // Its text is absolute (below), so the row keeps a line's height itself.
  hungerEndsRow: { marginVertical: space.sm, minHeight: 24 },
  // Wider than its column: anchored at 10's right edge, it runs left.
  hungerEndUnder: { position: 'absolute', right: 0, top: 0, width: 240, textAlign: 'right' },
  hungerChip: {
    flex: 1,
    minWidth: TARGET,
    minHeight: TARGET + 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    backgroundColor: colors.inputBg,
  },
  hungerChipOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  // The chosen "Day fully logged?" answer: the action pill, filled.
  dayLoggedChipOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  dayLoggedChipTextOn: { color: colors.onInk },
  dayLoggedNote: { fontSize: font.small, color: colors.muted },
  hungerChipText: { fontSize: font.body, color: colors.ink, fontWeight: '700' },
  hungerChipTextOn: { color: colors.onInk },
  save: { backgroundColor: colors.ink, borderRadius: radius.md, paddingVertical: space.lg, alignItems: 'center', marginTop: space.lg },
  saveDisabled: { opacity: 0.4 },
  saveText: { color: colors.onInk, fontWeight: '700', fontSize: font.h3 },
});
