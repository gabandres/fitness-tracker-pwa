import Ionicons from '@/components/Icon';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  addDays,
  calendarDateKey,
  calorieRangeState,
  dailyTargetsOn,
  type Fast,
  fastHoursParts,
  fastLengthHours,
  formatBodyWeight,
  dayKeyAt,
  homePlanOf,
  isoWeek,
  nutritionWindowToday,
  parseYmd,
  summarizeDay,
} from '@macrolog/core';
import { HeaderBack, useDetailHeaderOptions } from '@/components/DetailHeader';
import { confirm } from '@/components/ConfirmSheet';
import { SkeletonRows, SkeletonTotals } from '@/components/DaySkeleton';
import { EntrySheet } from '@/components/EntrySheet';
import { FastSheet, type FastSheetMode } from '@/components/FastSheet';
import { AdaptiveRow } from '@/components/AdaptiveRow';
import { MealEntries } from '@/components/MealEntries';
import { RelogSheet } from '@/components/RelogSheet';
import { useToast } from '@/components/Toast';
import { useDayFasts } from '@/hooks/useDayFasts';
import { useDayTargetRecord } from '@/hooks/useDayTargetRecord';
import { copyForToday, useDiaryActions } from '@/hooks/useDiaryActions';
import { useHistory } from '@/hooks/useHistory';
import { useUnitSystem } from '@/lib/use-unit-system';
import { useAuth } from '@/lib/auth';
import { useStacked } from '@/lib/font-scale';
import { type Locale, useLocale, useT } from '@/i18n';
import * as haptics from '@/lib/haptics';
import { captureError } from '@/lib/sentry';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { contentColumn, font, radius, space, TARGET } from '@/theme';
import { formatDate, formatNumber, formatTime } from '@/lib/date-format';
import { Touchable } from '@/components/Touchable';

// Re-exported: the helper moved to `lib/` (Today imported it from this route),
// and the undo tests still reach it here.
export { entryFromLog } from '@/lib/entry-from-log';

/**
 * "Sun, Sep 20" — and "Sun, Sep 20, 2025" only when the year is not this one
 * (review, Copy). The title was the long form with the year always on
 * ("Sunday, September 20, 2026"), which ellipsized in the header on a 360dp
 * phone and spent its width on the one part a user already knew. Exported
 * for test.
 */
export function dayTitle(dateKey: string, locale: Locale, now: Date = new Date()): string {
  const d = parseYmd(dateKey);
  return formatDate(d, locale, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' as const } : {}),
  });
}

/** The header's text-size ceiling: a 36 pt capsule holds one line of it. */
export const DAY_TITLE_MAX_FONT_SCALE = 1.6;

/**
 * The ◀ day ▶ capsule's widest: the window less the Back (a target plus the
 * bar's inset) and the capsule's own margin on the left, the bar's inset on
 * the right. Exported for test.
 */
export function dayStepperMaxWidth(windowWidth: number): number {
  return Math.max(0, windowWidth - (TARGET + space.lg + space.md) - space.lg);
}

/** "Dec 2" (the year only when not this one): the add sheet's "Add to …"
 *  on a past day (S25 r13 PAST-2). */
function dayShort(dateKey: string, locale: Locale, now: Date = new Date()): string {
  const d = parseYmd(dateKey);
  return formatDate(d, locale, {
    month: 'short',
    day: 'numeric',
    ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' as const } : {}),
  });
}

/**
 * The days either side of `dateKey`, for the header's arrows — `next` is null
 * once `dateKey` is today or later: a future day has nothing to log against
 * and nothing to look back at. Exported for test.
 */
export function adjacentDays(dateKey: string, todayKey: string): { prev: string; next: string | null } {
  const d = parseYmd(dateKey);
  return {
    prev: calendarDateKey(addDays(d, -1)),
    next: dateKey < todayKey ? calendarDateKey(addDays(d, 1)) : null,
  };
}

/**
 * The day's back button: one step back — to the calendar when the day was
 * opened from it, to Today when it was opened from Today's "‹ yesterday" —
 * and Today itself when nothing is beneath (a cold deep link), the same
 * fallback as the calendar's own back. Exported for test.
 */
export function leaveDay(router: Pick<ReturnType<typeof useRouter>, 'back' | 'canGoBack' | 'replace'>): void {
  if (router.canGoBack()) router.back();
  else router.replace('/(app)');
}

/**
 * Remount boundary for Retry — the same mechanism as Today and the calendar
 * (UX_AUDIT S18-7): the feed hooks expose no reload, so a `key` bump closes
 * and reopens every listener with `error` back at null.
 */
export default function DayDetail() {
  const [attempt, setAttempt] = useState(0);
  return <DayDetailScreen key={attempt} onRetry={() => setAttempt((a) => a + 1)} />;
}

/**
 * One day of the diary. Since UX_AUDIT Today review U2 it is the SAME diary as
 * Today — the same `MealEntries` with swipe-delete, Save to Quick add and the
 * per-meal "+ Add", and the same `useDiaryActions` behind it — for a
 * different date. It used to be a read-mostly copy whose save/delete/Undo
 * had been pasted from Today and had drifted.
 */
function DayDetailScreen({ onRetry }: { onRetry: () => void }) {
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const stacked = useStacked();
  const toast = useToast();
  const { profile } = useAuth();
  const { date } = useLocalSearchParams<{ date: string }>();
  const dateKey = String(date);
  const router = useRouter();
  const detailHeader = useDetailHeaderOptions();
  // A deep link can carry anything here. `parseYmd('foo')` is an Invalid Date,
  // which titled the screen "Invalid Date" and stamped a new entry with a
  // timestamp Firestore rejects — so a malformed key goes back to the list.
  const validKey = /^\d{4}-\d{2}-\d{2}$/.test(dateKey) && !Number.isNaN(parseYmd(dateKey).getTime());
  useEffect(() => {
    if (!validKey) router.replace('/history');
  }, [validKey, router]);
  const { loading, error, logs, weights, dayComplete, presets, customFoods, boundary, addEntry, updateEntry, deleteEntry, addPreset, deletePreset, addCustomFood, deleteCustomFood, ensureMonthLoaded, olderMonths } = useHistory();
  // A day behind the 400-row window (a tap-through from a paged-back month, or
  // a deep link) fetches its month once, the same way the calendar does
  // (S18-13). This route mounts its own `useHistory`, so the calendar's fetched
  // rows are not here — one bounded read is the price of not sharing state.
  useEffect(() => {
    if (validKey) ensureMonthLoaded(parseYmd(dateKey));
  }, [validKey, dateKey, ensureMonthLoaded]);
  const unitSystem = useUnitSystem();
  // Fasting is its own listener rather than a widening of `useHistory`
  // (ADR-0016): the day list needs a few days EITHER SIDE of this one so the
  // editor can see the neighbours a proposed interval might collide with, and
  // `useHistory`'s window is a different shape entirely.
  const {
    dayFasts,
    fasts,
    addFast,
    updateFast,
    deleteFast,
  } = useDayFasts(dateKey, boundary);
  const [fastSheet, setFastSheet] = useState<{ mode: FastSheetMode; fast: Fast | null } | null>(null);
  // "Log again…": several of this day's entries, added to today (S24-16).
  const [relogOpen, setRelogOpen] = useState(false);

  // Memoised on their inputs (review, Performance): both walk the whole
  // window — up to 400 rows plus any fetched months — and ran on every render,
  // including every keystroke-driven re-render under an open sheet.
  const summary = useMemo(
    () => summarizeDay(dateKey, logs, weights, boundary),
    [dateKey, logs, weights, boundary],
  );
  const dayLogs = useMemo(
    () =>
      logs
        .filter((l) => dayKeyAt(l.date, boundary) === dateKey && l.calories > 0)
        .sort((a, b) => a.date.getTime() - b.date.getTime()),
    [logs, boundary, dateKey],
  );

  /**
   * The calorie target under the day's total — "of 2,100" (Today re-score 3,
   * Usability 4: a past day read as bare totals with nothing to hold them
   * against; MyFitnessPal shows the goal on every day).
   *
   * The target IN EFFECT THAT DAY when a record was stored for it (since
   * 2026-10-08, `useDayTargetRecord`); before then there was no per-day
   * record, so a day without one falls back to the `dailyTargets` chain
   * REPLAYED as of that day (`dailyTargetsOn`, 2026-10-15 audit — it used to
   * be today's target on every past day): only rows and weigh-ins up to the
   * day, with the day itself complete. The profile is still today's, so it is
   * a reconstruction, which is why a stored record wins. Null until
   * the profile is there: with no profile `dailyTargets` returns a plausible
   * SEED target, which is the number `useDailyTargets` exists to keep off
   * screen.
   */
  const dayRecord = useDayTargetRecord(validKey ? dateKey : null);
  // Protein beside kcal, from the same source (S25 r3 DAY-1): "115 g" with no
  // target said nothing about the day the hero had called "115 / 145 g".
  const dayTargets = useMemo(() => {
    if (dayRecord) return { kcal: dayRecord.kcalTarget, protein: dayRecord.proteinTarget };
    if (!profile) return null;
    const d = dailyTargetsOn(profile, logs, weights, dateKey, undefined, dayComplete);
    return { kcal: d.calorieTarget, protein: d.proteinTarget };
  }, [dayRecord, profile, logs, weights, dateKey, dayComplete]);
  const calorieTarget = dayTargets?.kcal ?? null;

  // A failed load is said, not drawn as an empty day (UX_AUDIT S21): the
  // diary below used to render its four empty meal slots under "0" totals
  // when the feed or this day's month fetch failed, which reads as a real,
  // empty day. With rows from the disk cache the day still renders under
  // the message — those rows are true, just possibly not the newest.
  const failed = error ?? olderMonths.error;
  const blank = !!failed && dayLogs.length === 0;

  const diary = useDiaryActions({
    where: 'history',
    dateKey,
    dayLogs,
    presets,
    addEntry,
    updateEntry,
    deleteEntry,
    deletePreset,
  });

  const g = (n: number) => t('unit.grams', { n: formatNumber(n, locale) });

  /** Where a hand-logged fast is anchored when there is nothing to copy.
   *  Local noon on the day being viewed: a fast that ends around midday and
   *  started the evening before is the ordinary shape, so the prefill lands one
   *  nudge away from what most people mean instead of at a day boundary. */
  function noonOfDay(): Date {
    const d = parseYmd(dateKey);
    d.setHours(12, 0, 0, 0);
    return d;
  }

  function confirmDeleteFast(fast: Fast) {
    confirm({
      title: t('fast.deleteTitle'),
      body: t('fast.deleteBody'),
      confirmText: t('common.remove'),
      destructive: true,
      onConfirm: () => {
        if (fast.id) {
          deleteFast(fast.id).catch((e) => {
            haptics.warning();
            captureError(e, { where: 'history.deleteFast' });
          });
        }
        setFastSheet(null);
      },
    });
  }

  // Today by the day boundary — the arrows stop here, and a row on any other
  // day can be copied to it.
  const todayKey = dayKeyAt(new Date(), boundary);
  // A finished day inside a plan calorie RANGE (`homePlan.nutrition`) is read
  // against the range, as History's mark is (owner, 2026-12-09): under it is
  // "below range", said plainly, never "under target" as if a deficit counted.
  const range = useMemo(() => {
    if (!validKey || dateKey >= todayKey) return null;
    const w = nutritionWindowToday(homePlanOf(profile as { homePlan?: unknown } | null), dateKey);
    return w && w.kcalMin < w.kcalMax ? w : null;
  }, [validKey, dateKey, todayKey, profile]);
  // "Yesterday · Thu, Dec 3" (S25 r17 PAST-1): the date alone did not say which
  // day the "+ Add" rows log to when it is the day before today.
  const isYesterday = calendarDateKey(addDays(parseYmd(todayKey), -1)) === dateKey;
  const title = isYesterday
    ? t('history.titleYesterday', { date: dayTitle(dateKey, locale) })
    : dayTitle(dateKey, locale);
  // At large text the capsule says "Yesterday" alone (UX r3
  // ignia-s-yesterday-P-MOB-A11-1): at AX5 "Yesterday · Sat, Dec 12" ran
  // under the Back and off the right edge, the ▶ gone. The full title is
  // still what a screen reader hears.
  const shownTitle = stacked && isYesterday ? t('today.openYesterday') : title;
  // The capsule never wider than the room right of the Back (same r3
  // finding): unbounded, iOS sized the title view to its text, so
  // `adjustsFontSizeToFit` had nothing to fit into.
  const { width: windowWidth } = useWindowDimensions();
  const stepperMaxW = dayStepperMaxWidth(windowWidth);
  const days = adjacentDays(dateKey, todayKey);
  // A past day with no calories logged is UNLOGGED (S25 r23 DAY-3), by the
  // same test as the calendar's "no mark" and the weekly budget's assumed day
  // (`dayLogs` keeps only rows with calories). It read "2,180 kcal under
  // target", a deficit nobody ate, while the legend, Trends' shading and the
  // glossary all treat it as not logged. In the current week the budget
  // counts it at target, and the card says so.
  const unlogged = dateKey < todayKey && dayLogs.length === 0;
  // No "of 2,180 kcal" on a day with nothing logged (S25 r24 HIS-5): that
  // figure is reconstructed (`dailyTargetsOn`), and Trends draws the same day
  // at today's target, so the two screens gave one day two targets. With
  // nothing to hold against it, "Nothing logged" says all there is.
  // A plan window with its own protein target is the day's protein target, as
  // it is Today's (UX r1 ignia-s-budget-day-N-FIGURE-2): the reconstructed usual
  // 145 g read "150 g of 145 g · Target met" on a day the plan set 165 g with a
  // 150 g minimum, and the minimum line could never show.
  const proteinTarget = range?.proteinTarget ?? dayTargets?.protein ?? null;
  const showKcalTarget = !!calorieTarget && !unlogged;
  const proteinLogged = summary.totalProtein > 0;
  const showProteinTarget = !!proteinTarget && (!unlogged || proteinLogged);
  const countedAtTarget = unlogged && isoWeek(new Date(), boundary).keys.includes(dateKey);
  /** Step a day without stacking a screen per step: the route's own param
   *  changes, so back still goes to the calendar (Today re-score — every
   *  diary competitor has previous/next day; here it was back, find, tap). */
  function goToDay(key: string) {
    haptics.selection();
    router.setParams({ date: key });
  }

  return (
    <View
      style={styles.screen}
      testID="day-detail"
      // VoiceOver's Magic Tap runs the live toast's action, as on Today (Today
      // re-score 3, Accessibility 8): this diary posts the same receipts —
      // "Deleted · Undo", "Moved · Undo" — and the Undo was a hunt here.
      onMagicTap={() => {
        toast.act();
      }}
    >
      {/* The native stack header since the Today re-score (Platform). The
          title is flanked by the day arrows, the diary convention
          (MyFitnessPal, Cronometer), so they never sit beside the back
          chevron and read as a second one.

          The back button is DRAWN (`headerLeft`), not the system one. The
          system button only appears when a screen sits beneath the day in
          History's own stack — true from the calendar, false from Today's
          "‹ yesterday", which pushes the day as that stack's FIRST screen
          (`initialRouteName` is not applied to a push). So a day opened from
          Today had no back at all and the owner was stranded on it
          (2026-10-07). `router.back()` is right from both: it pops to the
          calendar when the calendar is beneath, and bubbles to the root stack
          — back to Today — when it is not. The edge swipe and Android's
          hardware back are the navigator's and are unchanged. */}
      {/* The shared pushed-screen header and back (S25 r3 SHELL-1,
          `DetailHeader`), as the calendar under it and Settings wear. */}
      <Stack.Screen
        options={{
          ...detailHeader,
          headerLeft: () => <HeaderBack testID="day-back" onPress={() => leaveDay(router)} />,
          // No header + (S25 r12 PAST-2): it opened the same Add food sheet
          // as each meal's "+ Add" — three ways to add on one past day, and
          // the meal's own button also files into the right slot.
          title,
          headerTitle: () => (
            // One capsule, ◀ day ▶ (S25 r27 DAY-5): two round ◀ and ‹
            // buttons side by side, both pointing left, read as two Backs.
            // The stepper is now one control holding its date, set apart from
            // the round Back.
            <View style={[styles.headerTitleRow, { maxWidth: stepperMaxW }]} testID="day-stepper">
              <TouchableOpacity
                onPress={() => goToDay(days.prev)}
                style={styles.dayArrow}
                hitSlop={4}
                accessibilityRole="button"
                accessibilityLabel={t('history.prevDay')}
                testID="day-prev"
              >
                {/* Carets, not chevrons (S25 r7 TL-27): beside the Back ‹ a
                    chevron pair read as two Backs. A day STEPPER's mark. */}
                <Ionicons name="caret-back" size={16} color={colors.ink} />
              </TouchableOpacity>
              <Text
                style={styles.headerTitle}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.6}
                maxFontSizeMultiplier={DAY_TITLE_MAX_FONT_SCALE}
                accessibilityRole="header"
                accessibilityLabel={title}
                testID="day-title"
              >
                {shownTitle}
              </Text>
              <TouchableOpacity
                onPress={() => days.next && goToDay(days.next)}
                disabled={!days.next}
                style={[styles.dayArrow, !days.next && styles.dayArrowOff]}
                hitSlop={4}
                accessibilityRole="button"
                accessibilityLabel={t('history.nextDay')}
                accessibilityState={{ disabled: !days.next }}
                testID="day-next"
              >
                <Ionicons importantForAccessibility="no-hide-descendants" accessibilityElementsHidden name="caret-forward" size={16} color={colors.ink} />
              </TouchableOpacity>
            </View>
          ),
        }}
      />

      {/* The month fetch counts as loading here: a day behind the window would
          otherwise read "no entries" for the beat before its rows land. It
          loads into the day's own shape — the totals card and diary rows —
          rather than a centred spinner, so a step into a month not yet
          fetched changes the numbers instead of blanking the screen (Today
          re-score 3, Visual 14). One "loading" node for the reader. */}
      {loading || olderMonths.loading ? (
        <View
          style={styles.body}
          accessible
          accessibilityLabel={t('a11y.loadingDay')}
          accessibilityState={{ busy: true }}
          testID="day-skeleton"
        >
          <SkeletonTotals />
          <SkeletonRows count={3} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={[styles.body, { paddingBottom: space.xl + insets.bottom }]}>
          {failed ? (
            <View style={styles.errorRow} accessibilityRole="alert" accessibilityLiveRegion="polite" testID="day-error">
              <Text style={styles.error}>{t('history.dayLoadErr')}</Text>
              <Touchable
                onPress={() => {
                  haptics.tap();
                  onRetry();
                }}
                style={styles.retryBtn}
                accessibilityRole="button"
                accessibilityLabel={t('common.retry')}
                testID="day-retry"
              >
                <Text style={styles.retryText}>{t('common.retry')}</Text>
              </Touchable>
            </View>
          ) : null}
          {blank ? (
            // The day's shape, inert — a placeholder for rows that did not
            // arrive, not an announcement that the day is empty.
            <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
              <SkeletonTotals />
              <SkeletonRows count={3} />
            </View>
          ) : (
          <>
          {/* Two goals, two columns (S25 r4 DAY-1): four equal totals ran
              "of 2,332 kcal" into "of 145 g protein", and 155 of 145 g said
              nothing about being over. Calories and protein each get their
              number, their target and Today's left/over line; carbs and fat
              are one secondary line, as on Today's hero. */}
          <View style={styles.totals} testID="day-totals">
            <View style={[styles.goals, stacked && styles.goalsStacked]}>
              <Goal
                name={t('today.calories')}
                // Without a target under it the unit rides the number, "0 kcal",
                // as Protein's "0 g" does beside it (S25 r25 DAY-4 / HIS-6):
                // "kcal" stood alone on its own line.
                value={
                  showKcalTarget
                    ? formatNumber(summary.totalCalories, locale)
                    : `${formatNumber(summary.totalCalories, locale)}\u00a0${t('today.kcal')}`
                }
                // A plan-range day is read against the range, so the range is its
                // reference too (UX r1 ignia-s-budget-day-N-FIGURE-1): "of 2,334 kcal"
                // beside "42 kcal under the 2,050 floor" gave the day two references,
                // one of them above the 2,300 ceiling.
                of={
                  showKcalTarget
                    ? range
                      ? // Word joiners either side of the dash (UX r3
                        // ignia-s-yesterday-U-OTHER-1): "range 2,050–" /
                        // "2,300 kcal" broke the range inside itself; as
                        // trend-copy and the glossary already join theirs.
                        t('history.ofRange', { min: `${formatNumber(range.kcalMin, locale)}\u2060`, max: `\u2060${formatNumber(range.kcalMax, locale)}` })
                      : t('history.ofTarget', { n: formatNumber(calorieTarget!, locale) })
                    : null
                }
                ofTestID={showKcalTarget ? 'day-calorie-target' : undefined}
                status={
                  calorieTarget && unlogged
                    ? { text: t('history.nothingLogged'), tone: 'left' }
                    : range
                    ? (() => {
                        const n = (v: number) => formatNumber(v, locale);
                        const state = calorieRangeState(summary.totalCalories, range);
                        return state === 'below'
                          ? { text: t('history.kcalBelowRange', { n: n(range.kcalMin - summary.totalCalories), min: n(range.kcalMin), max: n(range.kcalMax) }), tone: 'left' as const }
                          : state === 'above'
                          ? { text: t('history.kcalAboveRange', { n: n(summary.totalCalories - range.kcalMax), min: n(range.kcalMin), max: n(range.kcalMax) }), tone: 'over' as const }
                          : // The range is already the line above ("range 2,050–2,300
                            // kcal") whenever it is shown (UX r2 ignia-s-yesterday-U-HIER-3-1):
                            // the status says only that the day is in it.
                            showKcalTarget
                            ? { text: t('history.kcalInRangeShort'), tone: 'left' as const }
                            : { text: t('history.kcalInRange', { min: `${n(range.kcalMin)}\u2060`, max: `\u2060${n(range.kcalMax)}` }), tone: 'left' as const };
                      })()
                    : calorieTarget
                    ? summary.totalCalories > calorieTarget
                      ? { text: t('history.kcalOver', { n: formatNumber(summary.totalCalories - calorieTarget, locale) }), tone: 'over' }
                      : {
                          // A closed day says so (S25 r5 DAY-2: nothing is
                          // left to eat on a day that is over), in Today's
                          // word for the number (r8 NAME-1: "867 kcal left" on
                          // Today read as a different figure from "867 kcal
                          // under target" the next morning).
                          text: t(dateKey < todayKey ? 'history.kcalLeftAtEnd' : 'history.kcalLeft', {
                            n: formatNumber(calorieTarget - summary.totalCalories, locale),
                          }),
                          tone: 'left',
                        }
                    : null
                }
                testID="day-kcal"
              />
              <Goal
                name={t('history.protein')}
                value={g(summary.totalProtein)}
                of={showProteinTarget ? t('history.ofGrams', { n: formatNumber(proteinTarget!, locale) }) : null}
                ofTestID={showProteinTarget ? 'day-protein-target' : undefined}
                status={
                  // A 0-kcal row with protein still logged protein: only a
                  // truly empty column says "Nothing logged" (r23 review).
                  proteinTarget && unlogged && !(summary.totalProtein > 0)
                    ? { text: t('history.nothingLogged'), tone: 'left' }
                    : proteinTarget
                    ? summary.totalProtein >= proteinTarget
                      ? { text: t('history.proteinMet'), tone: 'met' }
                      : // A range day with a protein minimum (owner, 2026-12-11:
                        // "flag only days under 122"): between the minimum and
                        // the target is a good day, under it is the one flag.
                        range?.proteinFloor != null && range.proteinFloor < proteinTarget
                      ? summary.totalProtein >= range.proteinFloor
                        ? { text: t('history.proteinFloorMet', { floor: formatNumber(range.proteinFloor, locale) }), tone: 'met' }
                        : {
                            text: t('history.proteinUnderFloor', {
                              n: formatNumber(range.proteinFloor - summary.totalProtein, locale),
                              floor: formatNumber(range.proteinFloor, locale),
                            }),
                            tone: 'over',
                          }
                      : {
                          text: t(dateKey < todayKey ? 'history.proteinLeftAtEnd' : 'history.proteinLeft', {
                            n: formatNumber(proteinTarget - summary.totalProtein, locale),
                          }),
                          tone: 'left',
                        }
                    : null
                }
                testID="day-protein"
              />
            </View>
            {countedAtTarget ? (
              <Text style={styles.secondary} testID="day-counted-at-target">
                {t('history.countedAtTarget')}
              </Text>
            ) : unlogged ? null : (
              <Text style={styles.secondary} testID="day-carbs-fat">
                {`${t('today.carbs')} ${g(summary.totalCarbs)}  ·  ${t('today.fat')} ${g(summary.totalFat)}`}
              </Text>
            )}
            {/* The day's weigh-in, inside the card with the day's other
                numbers (S25 r6 TL-9): under it, it sat loose on the page. */}
            {summary.weightLb != null ? (
              <Text style={styles.secondary} testID="day-weight">
                {t('history.weightLine', { w: formatBodyWeight(summary.weightLb, unitSystem) })}
              </Text>
            ) : null}
          </View>

          <AdaptiveRow style={styles.entriesHead} gap={space.md}>
            <Text style={styles.sectionTitle} accessibilityRole="header">{t('today.entries')}</Text>
            {/* Only on a past day with something to copy: on today itself it
                would duplicate the day. */}
            {dateKey !== todayKey && dayLogs.length > 0 ? (
              <Touchable
                onPress={() => {
                  haptics.tap();
                  setRelogOpen(true);
                }}
                style={styles.relogBtn}
                accessibilityRole="button"
                testID="history-relog"
              >
                <Text style={styles.relogText}>{t('relog.open')}</Text>
              </Touchable>
            ) : null}
          </AdaptiveRow>
          {/* Today's diary, for this date: four meal slots each with "+ Add",
              swipe to delete or save to Quick add (review U2/U3). */}
          <MealEntries
            logs={dayLogs}
            onPress={(log) => {
              haptics.tap();
              diary.openEdit(log);
            }}
            onSavePreset={diary.savePresetFromLog}
            onDelete={diary.deleteFromList}
            onAddToSlot={diary.openSlot}
            onMove={diary.moveToSlot}
            // A past day's row can be logged again now — the "same lunch as
            // Tuesday" case. Not on today itself, where it would be a duplicate.
            onCopyToToday={dateKey !== todayKey ? diary.copyToToday : undefined}
          />

          {/* Fasting. Below the meals because meals are what this screen is
              for, and a fast is the thing you come back to CORRECT — the case
              ADR-0032 decision 3 exists for. The rows are the fasts that ENDED
              on this day, which is the same attribution the headline number
              uses; an overnight fast therefore appears on the day it was
              broken and on no other, so editing it is unambiguous. */}
          <View style={styles.fastHead}>
            <Text style={styles.sectionTitle} accessibilityRole="header">{t('fast.sectionTitle')}</Text>
            <Touchable
              onPress={() => {
                haptics.tap();
                setFastSheet({ mode: 'add', fast: null });
              }}
              style={styles.fastAddBtn}
              accessibilityRole="button"
              testID="fast-add"
            >
              <Text style={styles.fastAdd}>{t('fast.add')}</Text>
            </Touchable>
          </View>
          {dayFasts.length === 0 ? (
            <Text style={styles.empty}>{t('fast.none')}</Text>
          ) : (
            <View style={styles.list}>
              {dayFasts.map((f) => (
                <Touchable
                  key={f.id}
                  style={styles.entry}
                  onPress={() => {
                    haptics.tap();
                    setFastSheet({ mode: 'edit', fast: f });
                  }}
                  accessibilityRole="button"
                  accessibilityHint={t('fast.editHint')}
                  testID={`fast-row-${f.id}`}
                >
                  <View style={styles.entryMain}>
                    <Text style={styles.entryLabel}>
                      {t('fast.length', {
                        h: formatNumber(fastHoursParts(fastLengthHours(f)).hours, locale),
                        m: formatNumber(fastHoursParts(fastLengthHours(f)).minutes, locale),
                      })}
                    </Text>
                    <Text style={styles.entryMacros}>
                      {t('fast.range', {
                        from: formatTime(f.startedAt, locale),
                        to: formatTime(f.endedAt, locale),
                      })}
                      {/* The source is shown only when it is `manual`. A timer
                          fast needs no label — it is the default story — and
                          tagging both would be noise on every row. */}
                      {f.source === 'manual' ? ` · ${t('fast.byHand')}` : ''}
                    </Text>
                  </View>
                  <Ionicons importantForAccessibility="no-hide-descendants" accessibilityElementsHidden name="chevron-forward" size={18} color={colors.faint} />
                </Touchable>
              ))}
            </View>
          )}
          </>
          )}
        </ScrollView>
      )}


      <RelogSheet
        visible={relogOpen}
        logs={dayLogs}
        onClose={() => setRelogOpen(false)}
        onConfirm={(picked) => {
          setRelogOpen(false);
          // One receipt and one Undo for the lot, each row stamped now and in
          // its own meal (`copyForToday`).
          void diary.onSaveMany(picked.map((log) => copyForToday(log)));
        }}
      />
      <EntrySheet
        visible={diary.sheetOpen}
        editing={diary.editing}
        onSaveMany={diary.onSaveMany}
        dateKey={dateKey}
        dayLabel={dateKey !== todayKey ? dayShort(dateKey, locale) : undefined}
        presets={presets}
        onSave={diary.onSave}
        onDelete={diary.editing ? diary.onDelete : undefined}
        // Undo is offered here, so the sheet's delete fires at once (S18-6).
        deleteUndoable
        onClose={diary.closeSheet}
        initialPrefill={diary.prefill}
        onSavePreset={addPreset}
        onDeletePreset={deletePreset}
        customFoods={customFoods}
        onSaveCustomFood={addCustomFood}
        onDeleteCustomFood={deleteCustomFood}
      />

      <FastSheet
        visible={fastSheet != null}
        mode={fastSheet?.mode ?? 'add'}
        editing={fastSheet?.fast ?? null}
        // The WHOLE window, not `dayFasts` — the neighbour a new interval is
        // most likely to collide with is the fast that ended yesterday.
        fasts={fasts}
        anchorEnd={noonOfDay()}
        onSave={async (startedAt, endedAt) => {
          if (fastSheet?.mode === 'edit' && fastSheet.fast?.id) {
            await updateFast(fastSheet.fast.id, startedAt, endedAt);
          } else {
            await addFast(startedAt, endedAt);
          }
        }}
        onDelete={
          fastSheet?.mode === 'edit' && fastSheet.fast
            ? () => confirmDeleteFast(fastSheet.fast as Fast)
            : undefined
        }
        onClose={() => setFastSheet(null)}
      />
    </View>
  );
}

/** One total, read as ONE stop — "Protein, 42 g" — where the number and its
 *  label were two (Today re-score, Accessibility). `valueFirst` reads the
 *  calories as a phrase instead: "640 of 2,100 kcal". */
type GoalTone = 'left' | 'over' | 'met';

/** One goal column of the day card: the name, the total, its target, and
 *  where the day ended against it (S25 r4 DAY-1). One stop for a reader:
 *  "Calories, 1,464 of 2,331 kcal, 867 kcal left". */
function Goal({
  name,
  value,
  of,
  ofTestID,
  status,
  testID,
}: {
  name: string;
  value: string;
  of: string | null;
  ofTestID?: string;
  status: { text: string; tone: GoalTone } | null;
  testID: string;
}) {
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const toneColor = status?.tone === 'over' ? colors.warn : status?.tone === 'met' ? colors.teal : colors.muted;
  return (
    <View
      style={styles.goal}
      accessible
      accessibilityLabel={[name, of ? `${value} ${of}` : value, status?.text].filter(Boolean).join(', ')}
      testID={testID}
    >
      <Text style={styles.goalName}>{name}</Text>
      <Text style={styles.goalValue}>{value}</Text>
      {of ? (
        <Text style={styles.goalOf} testID={ofTestID}>
          {of}
        </Text>
      ) : null}
      {status ? (
        <View style={styles.goalStatus}>
          {status.tone === 'left' ? null : (
            <Ionicons
              importantForAccessibility="no-hide-descendants"
              accessibilityElementsHidden
              name={status.tone === 'over' ? 'arrow-up' : 'checkmark'}
              size={13}
              color={toneColor}
            />
          )}
          <Text style={[styles.goalStatusText, { color: toneColor }]} testID={`${testID}-status`}>
            {status.text}
          </Text>
        </View>
      ) : null}
    </View>
  );
}


const createStyles = ({ colors }: Theme) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  // The native header's title slot: one bordered capsule, arrow · day · arrow
  // (S25 r27 DAY-5), a space away from the round Back. Drawn, so the arrows
  // still read as buttons (S25 r20 BD-13): bare carets beside a 44 pt back
  // read as too small to tap. 36 pt drawn, 44 pt with the slop.
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: TARGET - 8,
    marginLeft: space.md,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    // No `overflow: 'hidden'`: the arrows draw no fill to clip, and on Android
    // it would cut their 4 pt slop above and below the 36 pt capsule, leaving
    // a 36 pt target, not 44.
  },
  headerTitle: { flexShrink: 1, textAlign: 'center', fontSize: font.body, fontWeight: '700', color: colors.ink },
  // A segment of the capsule, not a circle of its own.
  dayArrow: {
    flexShrink: 0,
    width: TARGET - 4,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
  },
  error: { color: colors.danger, fontSize: font.small, flex: 1 },
  errorRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  retryBtn: { borderWidth: 1, borderColor: colors.ink, borderRadius: radius.pill, paddingHorizontal: space.md, minHeight: TARGET, justifyContent: 'center' },
  retryText: { fontSize: font.small, fontWeight: '700', color: colors.ink },
  dayArrowOff: { opacity: 0.35 },
  body: { ...contentColumn, padding: space.xl, gap: space.lg },
  totals: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: space.lg,
    gap: space.md,
  },
  goals: { flexDirection: 'row', gap: space.lg },
  // Large text (S25 AX-2): the two goals stack, each the card's width.
  goalsStacked: { flexDirection: 'column', gap: space.md },
  goal: { flex: 1, gap: 2 },
  goalName: { fontSize: font.tiny, color: colors.muted, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  goalValue: { fontSize: font.h2, fontWeight: '800', color: colors.ink },
  goalOf: { fontSize: font.small, color: colors.muted },
  goalStatus: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  goalStatusText: { fontSize: font.small, fontWeight: '700', flexShrink: 1 },
  secondary: {
    fontSize: font.small,
    color: colors.muted,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
    paddingTop: space.sm,
  },
  sectionTitle: { fontSize: font.h3, fontWeight: '700', color: colors.ink },
  entriesHead: { justifyContent: 'space-between' },
  relogBtn: { minHeight: TARGET, justifyContent: 'center', paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.lineStrong },
  relogText: { fontSize: font.small, fontWeight: '700', color: colors.ink },
  // Left-aligned beside its heading (S25 DAY-1): at the right edge it sat
  // under the floating + whenever the Fasting section rested at the bottom.
  fastHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space.md },
  fastAdd: { fontSize: font.small, color: colors.teal, fontWeight: '700' },
  // A real TARGET box around the short word, not slop around it.
  fastAddBtn: { minWidth: TARGET, minHeight: TARGET, alignItems: 'flex-start', justifyContent: 'center' },
  empty: { fontSize: font.body, color: colors.muted },
  list: { gap: space.sm },
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.card,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  entryMain: { flex: 1, gap: 2 },
  entryLabel: { fontSize: font.body, fontWeight: '600', color: colors.ink },
  entryMacros: { fontSize: font.small, color: colors.muted },
  entryKcal: { fontSize: font.body, fontWeight: '700', color: colors.ink, marginLeft: space.md },
});
