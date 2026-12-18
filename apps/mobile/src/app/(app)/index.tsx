import Ionicons from '@/components/Icon';
import { type Href, router, useFocusEffect, useLocalSearchParams, useScrollToTop } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type LayoutChangeEvent, Platform, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { firstLogScrollTarget } from '@/lib/first-log-scroll';
import { captureAndShare } from '@/lib/shareCapture';
import type { DateKey, MealSlot, MealType } from '@macrolog/core';
import { activeTravel, addDays, formatBodyWeight, calendarDateKey, checkInToday, dayBefore, dayBoundaryOf, isTravelDay, estimatedMealDone, estimatedMealToday, estimatedMealType, fastLengthHours, homePlanOf, pastFastPrefill, maintenanceView, missedDaysBeforeToday, daysLoggedThisWeek, DIARY_WEEK_STARTS_ON, dayOfWeek, previousWeek, parseYmd, proteinFirstForDay, type ProteinFirstProfile, travelPeriodsOf, usualSteps, USUAL_STEPS_WINDOW_DAYS } from '@macrolog/core';
import { HomePlanTodayCard } from '@/components/HomePlanCards';
import { MedicationTodayCard } from '@/components/MedicationTodayCard';
import { useActivityRange } from '@/hooks/useActivityRange';
import { refreshStepsSoon } from '@/lib/steps-background';
import { confirmNative } from '@/components/ConfirmSheet';
import { onPendingLogsRejected } from '@/lib/pending-logs';
import { CONTEXT_MENUS, ContextMenu } from '@/components/ContextMenu';
import { Flame } from '@/components/Flame';
import { useToast, useToastShowing } from '@/components/Toast';
import { useAddReceipt } from '@/hooks/useAddReceipt';
import { useSetParamsWhenReady } from '@/lib/route-params';
import { DailyMetrics, eveningAsks, metricRows, useDayLoggedClock } from '@/components/DailyMetrics';
import { SkeletonMetricsCard, SkeletonRows } from '@/components/DaySkeleton';
import { HeaderAvatar } from '@/components/HeaderAvatar';
import { HeaderIconButton } from '@/components/HeaderIconButton';
import { NumbersGlossary, glossaryPlanOf } from '@/components/NumbersGlossary';
import { PlusHint } from '@/components/PlusHint';
import { LogWeightRow, showLogWeightRow } from '@/components/LogWeightRow';
import { noteStreak } from '@/lib/known-streak';
import { EntrySheet } from '@/components/EntrySheet';
import { FastSheet } from '@/components/FastSheet';
import { HeroRings, HeroRingsSkeleton } from '@/components/HeroRings';
import { MealEntries } from '@/components/MealEntries';
import { TravelCard } from '@/components/TravelCard';
import { TravelPlanCard } from '@/components/TravelPlanCard';
import { PausedSessionCard } from '@/components/train/PausedSessionCard';
import { EyeballMealSheet } from '@/components/EyeballMealSheet';
import { OfflineBanner } from '@/components/OfflineBanner';
import { track } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { TodayNote } from '@/components/TodayNote';
import { HealthReconnectCard } from '@/components/HealthReconnectCard';
import { useHealthReconnect } from '@/hooks/useHealthReconnect';
import { TargetChangeNotice } from '@/components/TargetChangeNotice';
import { ShareCard } from '@/components/ShareCard';
import { UpdateBanner } from '@/components/UpdateBanner';
import { VerifyEmailBanner } from '@/components/VerifyEmailBanner';
import { FirstMealCard, HowIgniaWorksCard } from '@/components/FirstMealCard';
import { ReminderAskCard, useReminderAsk } from '@/components/ReminderAskCard';
import { everLoggedFood, MEASURED_READY_DAYS, showFirstMealCard, wantsMeasuredReady, wantsReminderAsk, wantsWeeklyReview, wantsWelcomeBack, wantsWidgetAsk, weeklyReviewOpen } from '@/lib/today-gate';
import { useMeasuredReadyMemory, useWeeklyReviewMemory, useWelcomeBackMemory, useWidgetAskMemory } from '@/lib/retention-cards';
import { MeasuredReadyCard, WeeklyReviewCard, WelcomeBackCard, WidgetAskCard } from '@/components/RetentionCards';
import { useFirstMeasuredDay } from '@/hooks/useFirstMeasuredDay';
import { useWeeklyReview } from '@/hooks/useWeeklyReview';
import { ALL_TRACKERS_ON, useTrackerPrefs } from '@/lib/tracker-prefs';
import { syncReminders } from '@/lib/reminders';
import { type I18nKey, type Locale, useLocale, useT } from '@/i18n';
import { capitalizeFirst } from '@/i18n/grammar';
import { remainingAfterAdd, willCelebrate } from '@/lib/celebration';
import * as haptics from '@/lib/haptics';
import { captureError } from '@/lib/sentry';
import { markTourSeen, releaseTour, shouldOfferTour, useTourSeen } from '@/lib/tour';
import { parseEntryPrefill } from '@/lib/entry-prefill';
import { refreshImports } from '@/lib/today-refresh';
import { warmFoodIndex } from '@/lib/foodSearch';
import { useDayFasts } from '@/hooks/useDayFasts';
import { useDiaryActions } from '@/hooks/useDiaryActions';
import { useFastActivity } from '@/hooks/useFastActivity';
import { useIntentInbox } from '@/hooks/useIntentInbox';
import { useReminderSync } from '@/hooks/useReminderSync';
import { performQuickAdd } from '@/lib/quick-add';
import { useMilestones } from '@/hooks/useMilestones';
import { useToday } from '@/hooks/useToday';
import { useTodayNudge } from '@/hooks/useTodayNudge';
import { useRecalibration } from '@/hooks/useRecalibration';
import { useTargetHistory } from '@/hooks/useTargetHistory';
import { useWidgetSync } from '@/hooks/useWidgetSync';
import { enterUp, PressScale, usePulse } from '@/lib/motion';
import { recordPositiveMoment } from '@/lib/reviewPrompt';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { contentColumn, font, headerTitle, radius, space, TARGET, type } from '@/theme';
import { formatDate, formatNumber } from '@/lib/date-format';
import { TAB_SCROLL_BAND, tabReadableBottom } from '@/lib/glass';
import { useActiveWorkout } from '@/lib/active-workout-signal';
import { PILL_TAB_CLEARANCE } from '@/components/train/ActiveWorkoutPill';
import { useLargeTitle } from '@/lib/font-scale';

/** After Today mounts, before the food index starts building in idle time —
 *  long enough for the first paint and the listeners' first answers to land. */
const FOOD_INDEX_WARM_DELAY_MS = 2500;
/** After the first log's sheet closes: its slide-out and the new row's layout. */
const FIRST_LOG_SCROLL_DELAY_MS = 450;
/** How long after that scroll a re-layout of the meals block (the new row
 *  landing late) scrolls again (UX r5 ignia-f-30-U-EMPTY-3-1). */
const FIRST_LOG_FOLLOW_MS = 1500;
/** The live-workout pill's height plus its clearance over the tab bar: what
 *  Today's scroll adds at its foot while a workout runs (`ActiveWorkoutPill`). */
const PILL_BAND = TARGET + space.xs + PILL_TAB_CLEARANCE;

/** Streak length below which a streak extension is too early to read as
 *  "this app is working for me" — see reviewPrompt.ts for the full policy. */
const MIN_STREAK_FOR_REVIEW = 3;

/** Vertical-only slop that lifts a 40–44dp control to Android's 48dp target.
 *  Vertical only, because horizontally these controls have neighbours. */
const ICON_SLOP = { top: 4, bottom: 4 } as const;

/** The streak chip is 26dp tall (an 18dp flame, 3+3 padding, the border), so
 *  `ICON_SLOP` left it a ~34dp target (Today re-score 3, Accessibility 6).
 *  This lifts it to 44pt on iOS and 48dp on Android; the header row is 44 tall
 *  with nothing above or below the chip, so the slop overlaps nothing. */
const STREAK_SLOP = Platform.select({
  android: { top: 11, bottom: 11 },
  default: { top: 9, bottom: 9 },
});

/** The previous-day chevron beside the date (`prevDayBtn`): a 16dp glyph
 *  centred in a 24dp-wide box stretched to the ~20dp date line. Slop makes
 *  up the rest of the platform target in BOTH directions — it measured
 *  ~36x44 when the box was the bare glyph (Impeccable audit, S20). The
 *  vertical reach goes up over the title, which is not interactive; the
 *  horizontal reach goes left into the screen's margin and right over the
 *  start of the date, whose text does nothing on a tap. */
const PREV_DAY_W = 24;
const PREV_DAY_H = 20;
const PREV_DAY_SLOP = {
  top: Math.ceil((TARGET - PREV_DAY_H) * 0.6),
  bottom: Math.floor((TARGET - PREV_DAY_H) * 0.4),
  left: (TARGET - PREV_DAY_W) / 2,
  right: (TARGET - PREV_DAY_W) / 2,
};

/** The History button beside the date: 32 tall, slop to the platform target. */
const HISTORY_H = 32;
const HISTORY_SLOP = { top: (TARGET - HISTORY_H) / 2, bottom: (TARGET - HISTORY_H) / 2, left: 4, right: 4 };

/** Scroll distance over which the header's hairline fades in — the iOS
 *  scroll-edge cue that content is passing under a fixed bar. */
const HEADER_EDGE_FADE = 12;

/** The date line under the title grows with text size only this far — past
 *  it, it ellipsizes rather than pushing the header's controls off the row. */
const HEADER_DATE_MAX_SCALE = 1.35;

/** Slot names for the copy-from-yesterday chips — the diary's own words. */
const SLOT_LABEL: Record<MealSlot, I18nKey> = {
  breakfast: 'meal.breakfast',
  lunch: 'meal.lunch',
  dinner: 'meal.dinner',
  snack: 'meal.snack',
  other: 'meal.other',
};

/**
 * "Fri, Sep 4" — abbreviated on purpose.
 *
 * The long form ("Friday, September 4") measured **448px of a 1,080px screen**
 * on a OnePlus 8T, which is what pushed the header over its width and clipped
 * the avatar off the right edge. `flexShrink` on the title block stops the
 * clipping, but with the long form still in place it simply moved the damage
 * to the date, which rendered as "Friday, Septe…".
 *
 * So the shrink is the SAFETY NET and this is the actual fix: at ~190px the
 * row has slack again and nothing truncates. `short` also degrades better
 * across locales than `long` does — es-PR's "viernes, 4 de septiembre" is
 * wider than the English it was tuned against, and Intl handles the
 * abbreviation per locale rather than us guessing at one.
 *
 * Nothing is lost: the screen is titled "Today", so the year and the full
 * weekday were never carrying information the user needed here.
 *
 * Formatted from the day KEY, not `new Date()`: the key is what re-renders at
 * rollover (`useDayKey`), and under a day boundary at 01:00 it is still
 * yesterday — which is the day the ring below is describing.
 */
/** The present, out of the component so the React Compiler does not read a
 *  clock call during render as impure (the FastSheet pattern). */
function nowInstant(): Date {
  return new Date();
}

function todayLabel(dayKey: DateKey, locale: Locale): string {
  return formatDate(parseYmd(dayKey), locale, { weekday: 'short', month: 'short', day: 'numeric' });
}

/** The History day route for the day before `dayKey` — the calendar icon's
 *  "Yesterday" shortcut. From the day KEY, so under a 01:00 boundary it is the
 *  day before the one the ring describes. Exported for test. */
export function yesterdayHref(dayKey: DateKey): Href {
  return `/history/${calendarDateKey(addDays(parseYmd(dayKey), -1))}` as Href;
}

/**
 * Remount boundary for Retry (UX_AUDIT S18-7).
 *
 * The feed hooks expose no reload — `useLedgerFeed` re-opens on focus and
 * resets its error only for a NEW account — so the honest retry is a fresh
 * mount: every listener closes and reopens, `error` starts null, and the
 * spinner/cached-paint logic runs exactly as on a cold open. A `key` bump is
 * the whole mechanism; nothing about the hooks changes (ADR-0016).
 */
export default function Today() {
  const [attempt, setAttempt] = useState(0);
  return <TodayScreen key={attempt} onRetry={() => setAttempt((a) => a + 1)} />;
}

/**
 * The cold-start placeholder: the hero's empty rings, the metrics card's
 * three rows and two diary rows, in the shapes they will fill (review V5).
 * It used to be the hero alone, so the first real frame still pushed
 * everything below it into place. Hidden from the reader as one busy node —
 * the hero skeleton carries the "Loading today" label.
 */
function TodaySkeleton({ inline = false }: { inline?: boolean }) {
  const styles = useThemedStyles(createStyles);
  return (
    <View
      style={inline ? styles.skeletonInline : styles.skeletonBody}
      testID="today-skeleton"
      // Under a load error it is a placeholder for content that is NOT
      // coming, so it does not announce itself as loading.
      importantForAccessibility={inline ? 'no-hide-descendants' : 'auto'}
      accessibilityElementsHidden={inline}
    >
      <HeroRingsSkeleton />
      <SkeletonMetricsCard />
      <SkeletonRows count={2} />
    </View>
  );
}

/** One stable empty list for a held milestone line (no new array per render). */
const NO_MILESTONES: readonly never[] = [];

function TodayScreen({ onRetry }: { onRetry: () => void }) {
  const t = useT();
  const toast = useToast();
  const toastShowing = useToastShowing();
  // Water and sleep are fire-and-forget taps; a refused write (rules, a bad
  // value) said nothing and surfaced as an unhandled rejection (Body review 12).
  function metricFailed(e: unknown, where: string) {
    haptics.warning();
    toast.show(t('metrics.saveFailed'));
    captureError(e, { where });
  }
  const receipt = useAddReceipt();
  const locale = useLocale();
  const styles = useThemedStyles(createStyles);
  const { colors, scheme } = useTheme();
  // At accessibility sizes the header wraps: the title takes the first line
  // at up to 2.1x, the icons the next (`lib/font-scale.ts`, S21).
  const largeTitle = useLargeTitle();
  const { user } = useAuth();
  const {
    loading,
    error,
    hasData,
    summary,
    targets,
    activity,
    todayLogs,
    presets,
    recentEntries,
    addEntry,
    updateEntry,
    deleteEntry,
    addPreset,
    deletePreset,
    customFoods,
    addCustomFood,
    deleteCustomFood,
    hideRecent,
    recentSessions,
    unitSystem,
    water,
    sleep,
    setWater,
    setSleep,
    sleepTimes,
    hunger,
    setHunger,
    dayLogged,
    setDayLogged,
    eveningIsYesterday,
    fastStartedAt,
    startFast,
    breakFast,
    undoBreakFast,
    boundary,
    todayKey,
    streak,
    repeatYesterday,
    yesterdayCount,
    yesterdaySlots,
    yesterdaySlotKcal,
    yesterdaySlotNames,
    shareStats,
    hasWeighIn,
    hasPhotoScan,
    measurement,
    targetsAuthoritative,
    profile: todayProfile,
    hasPriorLogs,
    loggedDays,
    loggedDayKeys,
    soFar,
    kcalWeekAvg,
    weighedInBeforeToday,
    todayWeightLb,
    mealTimes,
  } = useToday();
  // "Did you log everything today?" from the evening on (S25 r20 TODAY-3),
  // and hunger with it (S25 r22 HUNG-5: "How hungry are you tonight?" at 6 AM).
  const dayLoggedClock = useDayLoggedClock(todayKey);
  const asks = eveningAsks({ now: dayLoggedClock, eveningIsYesterday, hunger, dayLogged });
  const askDayLogged = asks.dayLogged;
  // Activation (2026-11-19). "Never logged" is keyed on the log window this
  // screen already holds — a food row today or on an earlier day — and is
  // unknown (null) until the rows are in, so neither card below can flash for
  // a returning user while the feed loads (`lib/today-gate.ts`). This screen
  // only ever shows today; History owns past days.
  const isToday = true;
  const everLogged = everLoggedFood({
    dataReady: !loading && hasData,
    todayEntries: todayLogs.length,
    hasPriorEntries: hasPriorLogs,
  });
  const firstMeal = showFirstMealCard({ isToday, todayEntries: todayLogs.length, everLogged });
  // The tour is offered here once food is logged, never pushed (S25 FR-5).
  const tourSeen = useTourSeen();
  const offerTour = shouldOfferTour({ seen: tourSeen, isToday, everLogged, loggedDays });
  // Lever 3 (2026-12-17): the ask names today's meal and a yes uses its time;
  // a "Not now" comes back once from the 3rd logged day.
  const todayMeals = useMemo(() => todayLogs.filter((l) => l.calories > 0), [todayLogs]);
  const reminderAsk = useReminderAsk(user?.uid, { loggedDays, todayKey, todayMeals });
  const reminderAskWanted = wantsReminderAsk({
    isToday,
    everLogged,
    remindersOn: reminderAsk.remindersOn,
    answered: reminderAsk.answered,
    todayEntries: todayLogs.length,
  });
  // Which secondary trackers the metrics card draws. Until the device read
  // lands, everything — what Today drew before the switches existed.
  const trackers = useTrackerPrefs();
  const shownTrackers = trackers.ready ? trackers.prefs : ALL_TRACKERS_ON;
  // What the targets were each day and why they moved: records today's, and
  // surfaces any automatic change the user has not dismissed (2026-10-08).
  const targetHistory = useTargetHistory({
    todayKey,
    targets,
    profile: todayProfile,
    authoritative: targetsAuthoritative,
  });
  // The single Nudge slot this screen is allowed to fill. One digest feeds both
  // the slot and the note line (`TodayNote`).
  const recalibration = useRecalibration();
  const healthReconnect = useHealthReconnect(user?.uid);
  // Retention levers 5 and 8 (2026-12-17): the calm welcome back after 3+
  // days away, and the one-time widget ask on the 2nd–7th logged day. Both
  // take the single Nudge slot, so at most one card shows (5 > 3 > 8).
  const lapseKey = useMemo(() => {
    for (let i = loggedDayKeys.length - 1; i >= 0; i--) if (loggedDayKeys[i] < todayKey) return loggedDayKeys[i];
    return null;
  }, [loggedDayKeys, todayKey]);
  const welcomeBack = useWelcomeBackMemory(user?.uid, todayKey);
  const weekLogged = daysLoggedThisWeek(loggedDayKeys, todayKey, DIARY_WEEK_STARTS_ON);
  const missedDays = missedDaysBeforeToday(loggedDayKeys, todayKey);
  const welcomeBackWanted = wantsWelcomeBack({
    isToday,
    todayEntries: todayLogs.length,
    missedDays,
    lapseKey,
    dismissedFor: welcomeBack.dismissedFor,
  });
  // The day-14 moment (2026-12-18): "your maintenance is measured", once, in
  // the week after the first measured day (the target history's first
  // measured record — core `first-measured`, a derived milestone). Read only
  // while it could still show; an older measurement retires it for good, so
  // an account measured before this shipped never sees it.
  const measuredNow = targetsAuthoritative && targets.tdee.source === 'measured';
  const measuredReady = useMeasuredReadyMemory(user?.uid, todayKey);
  const firstMeasured = useFirstMeasuredDay(user?.uid, measuredNow && measuredReady.done === false);
  // No measured record yet while measured now: today's record is still being
  // written, so today is the first day.
  const firstMeasuredKey = firstMeasured === undefined ? null : (firstMeasured ?? todayKey);
  const measuredDaysAgo =
    measuredNow && firstMeasuredKey
      ? Math.round((parseYmd(todayKey).getTime() - parseYmd(firstMeasuredKey).getTime()) / 86_400_000)
      : null;
  const retireMeasuredReady = measuredReady.retire;
  useEffect(() => {
    if (measuredReady.done === false && measuredDaysAgo != null && measuredDaysAgo > MEASURED_READY_DAYS) retireMeasuredReady();
  }, [measuredReady.done, measuredDaysAgo, retireMeasuredReady]);
  const measuredReadyWanted = wantsMeasuredReady({
    isToday,
    measured: measuredNow,
    daysAgo: measuredDaysAgo,
    done: measuredReady.done,
  });
  // Last week read back (2026-12-18): Monday, and Tuesday for a Monday that
  // went unopened; once per week; never for a lapser (welcome back's open).
  // The week's rows come from a DATE window of its own (`useWeeklyReview`),
  // opened only on those two days and only until closed.
  const weeklyReviewMemory = useWeeklyReviewMemory(user?.uid, todayKey);
  const reviewWeek = previousWeek(todayKey, DIARY_WEEK_STARTS_ON);
  const reviewDay = dayOfWeek(todayKey, DIARY_WEEK_STARTS_ON);
  const reviewWindow = {
    isToday,
    dayOfWeek: reviewDay,
    weekFrom: reviewWeek.from,
    reviewedWeek: weeklyReviewMemory.reviewedWeek,
    missedDays,
  };
  const reviewMayShow = weeklyReviewOpen(reviewWindow);
  const weeklyReviewData = useWeeklyReview({
    uid: user?.uid,
    todayKey,
    boundary,
    enabled: reviewMayShow,
    fallbackProtein: targets.proteinTarget > 0 ? targets.proteinTarget : null,
  });
  const weeklyReviewWanted = wantsWeeklyReview({ ...reviewWindow, daysLogged: weeklyReviewData?.daysLogged ?? 0 });
  const widgetAsk = useWidgetAskMemory(user?.uid, todayKey);
  const widgetAskWanted =
    widgetAsk.expanded ||
    wantsWidgetAsk({
      isToday,
      todayEntries: todayLogs.length,
      loggedDays,
      seen: widgetAsk.seen,
      otherAnsweredToday: widgetAsk.otherAnsweredToday,
    });
  const nudge = useTodayNudge(
    recalibration.digest.shouldSurface,
    healthReconnect.visible,
    reminderAskWanted,
    offerTour,
    welcomeBackWanted,
    widgetAskWanted,
    measuredReadyWanted,
    weeklyReviewWanted,
  );
  // Milestones are evaluated here because this is where the streak already
  // exists. Deliberately NOT part of `useTodayNudge`'s union — the note asks
  // for nothing, so it is a state readout and does not compete for that slot.
  // See TodayNote.tsx for why that classification is honest.
  const { todays: todaysMilestones } = useMilestones({
    uid: user?.uid,
    streak,
    hasWeighIn,
    hasPhotoScan,
    weighedInBeforeToday,
    boundary,
  });

  // Every diary action — the sheet's state, save/edit/delete with their
  // receipts and Undo, Save to Quick add — is shared with the History day
  // (review U2). Today adds the two things only it can know: what is left of
  // the day after an add, and whether the add is a moment.
  const diary = useDiaryActions({
    where: 'today',
    dateKey: todayKey,
    dayLogs: todayLogs,
    presets,
    addEntry,
    updateEntry,
    deleteEntry,
    deletePreset,
    remainingAfter: (entry) =>
      remainingAfterAdd({
        kcal: entry.calories,
        timestamp: entry.timestamp,
        todayKey,
        boundary,
        consumed: summary.totalCalories,
        target: targets.calorieTarget,
      }),
    celebrates: (entry) =>
      willCelebrate({
        entry,
        todayKey,
        boundary,
        todayFoodRows: todayLogs.length,
        proteinSoFar: summary.totalProtein,
        proteinTarget: targets.proteinTarget,
      }),
    // The guided tour is held while onboarding's first-log sheet is up, and
    // every close of the sheet is its release.
    onClose: releaseTour,
  });

  const [glossaryOpen, setGlossaryOpen] = useState(false);
  // Opened from the hero: the sheet leads with what the big number is (S25 r13 GLOS-2).
  const [glossaryFromHero, setGlossaryFromHero] = useState(false);
  // Travel mode (core `travel.ts`): the trip today is inside, if any. Ends on
  // its own after the last day — nothing writes "travel over".
  const trip = useMemo(() => activeTravel(todayKey, travelPeriodsOf(todayProfile)), [todayKey, todayProfile]);
  // Steps against the usual count (2026-11-06): the 28 days before today, read
  // once per day. Activity only — nothing here reaches a target.
  const usualRange = useMemo(() => {
    const today = parseYmd(todayKey);
    return [calendarDateKey(addDays(today, -USUAL_STEPS_WINDOW_DAYS)), calendarDateKey(addDays(today, -1))] as const;
  }, [todayKey]);
  const pastActivity = useActivityRange(user?.uid, usualRange[0], usualRange[1]);
  const usual = useMemo(
    () => (pastActivity ? usualSteps(pastActivity, todayKey, travelPeriodsOf(todayProfile)) : null),
    [pastActivity, todayKey, todayProfile],
  );
  // Today appearing refreshes today's steps from Apple Health (iOS; skipped
  // when a run landed in the last few minutes) — `steps-background.ts`.
  useFocusEffect(
    useCallback(() => {
      refreshStepsSoon();
    }, []),
  );
  const [eyeballOpen, setEyeballOpen] = useState(false);
  // The home plan (core `home-plan.ts`, 2026-11-18): a due check-in, and days
  // a meal may be logged as an estimate (the eyeballed-meal sheet, off-trip).
  const homePlan = useMemo(() => homePlanOf(todayProfile as { homePlan?: unknown } | null), [todayProfile]);
  const estimatedMeal = estimatedMealToday(homePlan, todayKey);
  // Protein-first mode (core `protein-first.ts`, 2026-11-20): a dated plan
  // window, or the Settings switch. Presentation only — the targets, the
  // widget and every stored number are untouched.
  const proteinFirst = useMemo(
    () =>
      proteinFirstForDay(todayProfile as ProteinFirstProfile | null, todayKey, {
        calorieTarget: targets.calorieTarget,
        proteinTarget: targets.proteinTarget,
        proteinMin: targets.proteinMinTarget,
      }),
    [todayKey, todayProfile, targets.calorieTarget, targets.proteinTarget, targets.proteinMinTarget],
  );
  const [eyeballName, setEyeballName] = useState('');
  // The trip button's slot, the clock's at the tap (S25 r14 N3): the sheet says
  // "Logs into Lunch" on a trip as it does for the home plan.
  const [tripSlot, setTripSlot] = useState<MealType | null>(null);
  const [fastSheetOpen, setFastSheetOpen] = useState(false);
  /**
   * **Always subscribed, reversing the gating this shipped with.**
   *
   * It was gated on the sheet being open, to keep one more listener off the
   * app's most visited tab for a guard that fires almost never. That reasoning
   * was sound about COST and wrong about the product: with no fasts on Today,
   * the row could only ever say "Not fasting", so a user who logged a completed
   * fast from this very row saw no acknowledgement, decided it had not saved,
   * and logged it again — straight into an overlap warning against their own
   * record. Reported from a device with a screenshot.
   *
   * The listener is bounded on `endedAt` to a few days either side of today, so
   * this is a handful of documents per focus, not an open read. That is the
   * price of the row telling the truth.
   */
  const {
    dayFasts: todayFasts,
    fasts: nearbyFasts,
    addFast,
    updateFast,
    deleteFast,
  } = useDayFasts(todayKey, boundary);
  /** The fast the row is describing, and therefore the one a tap edits. */
  const editableFast = todayFasts[0] ?? null;
  const fastedTodayHours = useMemo(
    () => todayFasts.reduce((sum, f) => sum + fastLengthHours(f), 0),
    [todayFasts],
  );
  // Memoised so its identity cannot churn: `FastSheet` seeds its fields from
  // this, and an inline object rebuilt every render is what silently discarded
  // a typed correction before the seed effect was keyed on instants instead.
  const runningFast = useMemo(
    () => (fastStartedAt ? { startedAt: fastStartedAt, endedAt: fastStartedAt } : null),
    [fastStartedAt],
  );
  // "Log a past fast" opens on the gap between the user's own meals — last
  // night's last meal to this morning's first — never 16 h back from now
  // straight through the day's diary (S25 LOG-1). Taken when the sheet opens.
  const fastPrefill = useMemo(
    () =>
      fastSheetOpen && !fastStartedAt && !editableFast
        ? pastFastPrefill(mealTimes, nowInstant(), nearbyFasts)
        : null,
    [fastSheetOpen, fastStartedAt, editableFast, mealTimes, nearbyFasts],
  );
  // Built once per change of its two inputs rather than inline in the hero's
  // props on every render (review, Performance).
  const maintenance = useMemo(
    () => maintenanceView(targets.tdee, summary.totalCalories, targetHistory.display),
    [targets.tdee, summary.totalCalories, targetHistory.display],
  );
  const [repeating, setRepeating] = useState(false);
  const shareRef = useRef<View>(null);
  const scrollRef = useRef<ScrollView>(null);
  const workoutLive = useActiveWorkout().active;
  // Re-tapping the focused Today tab scrolls back to the top — the platform
  // convention on both OSes (review A9). The tab bar announces it.
  useScrollToTop(scrollRef);
  // The header is fixed and drawn here, not a native large-title bar, so the
  // scroll-edge cue is ours to give (Today re-score 3, Platform 11): a
  // hairline that fades in once the diary passes under the header, on the UI
  // thread — the scroll never round-trips through JS.
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });
  // The FIRST-ever log (UX r4 ignia-f-30-U-EMPTY-3-1): once its sheet closes,
  // bring the meals up above the tab bar — the new row sat under the one-time
  // cards, below the fold. Only on the false → true flip of `everLogged`, so a
  // returning user's load (null → true) and every later log never scroll.
  const insets = useSafeAreaInsets();
  const mealsBox = useRef<{ y: number; h: number } | null>(null);
  const viewportH = useRef(0);
  const prevEverLogged = useRef(everLogged);
  const firstLogPending = useRef(false);
  // Open while the first log's scroll may still follow the meals block: a
  // re-layout in this window (the new row landing after the delay) scrolls
  // again to the block's NEW bottom (UX r5 ignia-f-30-U-EMPTY-3-1: the block
  // was measured before the row laid out, and the row stopped half under the
  // tab bar's fade).
  const firstLogFollow = useRef(false);
  const scrollToMeals = useCallback(() => {
    const box = mealsBox.current;
    if (!box) return;
    const y = firstLogScrollTarget({
      blockY: box.y,
      blockH: box.h,
      viewportH: viewportH.current,
      // The capsule AND the fade above it: the whole new row — name, time,
      // kcal, protein — is readable, not just above the capsule.
      coveredBottom: tabReadableBottom(insets.bottom),
      currentY: scrollY.value,
      topClear: space.lg,
    });
    if (y != null) scrollRef.current?.scrollTo({ y, animated: true });
  }, [insets.bottom, scrollY]);
  const onMealsLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const { y, height } = e.nativeEvent.layout;
      const prev = mealsBox.current;
      mealsBox.current = { y, h: height };
      if (firstLogFollow.current && (!prev || prev.y !== y || prev.h !== height)) scrollToMeals();
    },
    [scrollToMeals],
  );
  useEffect(() => {
    if (prevEverLogged.current === false && everLogged === true) firstLogPending.current = true;
    prevEverLogged.current = everLogged;
    if (!firstLogPending.current || diary.sheetOpen) return;
    // After the sheet's close and the new row's layout; then a short window
    // in which a late re-layout of the block scrolls again.
    let stop: ReturnType<typeof setTimeout> | undefined;
    const timer = setTimeout(() => {
      firstLogPending.current = false;
      firstLogFollow.current = true;
      scrollToMeals();
      stop = setTimeout(() => { firstLogFollow.current = false; }, FIRST_LOG_FOLLOW_MS);
    }, FIRST_LOG_SCROLL_DELAY_MS);
    return () => {
      clearTimeout(timer);
      if (stop) clearTimeout(stop);
      firstLogFollow.current = false;
    };
  }, [everLogged, diary.sheetOpen, scrollToMeals]);
  const headerEdge = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [0, HEADER_EDGE_FADE], [0, 1], Extrapolation.CLAMP),
  }));

  // Keep on-device smart reminders in sync with today's state (runs on Today
  // focus + after every log). No-op unless the user enabled reminders.
  useReminderSync();

  // Push today's totals to the home-screen widget's shared storage, and land
  // anything a widget button parked while offline. No-op unless the widget's
  // native module is present (dev/production build only). `presets` rides along
  // so the widget can draw the user's quick-add buttons (ADR-0020).
  useWidgetSync(summary, targets, presets);

  // Keep the fasting Live Activity in step with the fast (N3). It reconciles
  // rather than reacts, because iOS ends an Activity at 8 hours and the user can
  // swipe it away — see the hook. iOS-only; a no-op everywhere else.
  useFastActivity(fastStartedAt);

  // The diary's latest actions, for callbacks registered once (the sheet
  // opener) or fired from a param effect. Written in an effect — a render-time
  // ref write made the React Compiler skip this whole screen (review #1).
  const diaryRef = useRef(diary);
  useEffect(() => {
    diaryRef.current = diary;
  });

  // The tab bar's Log button navigates here with a fresh `openAdd` nonce —
  // each new value opens the add sheet (see AppTabBar in the tab layout).
  const {
    openAdd: openAddParam,
    quickAddSlot: quickAddSlotParam,
    prefill: prefillParam,
    fast: fastParam,
  } = useLocalSearchParams<{
    openAdd?: string;
    quickAddSlot?: string;
    prefill?: string;
    fast?: string;
  }>();
  // Clearing a one-shot param waits for the root navigator: on a cold start
  // from the widget these effects run before it is ready (lib/route-params).
  const setParamsWhenReady = useSetParamsWhenReady();
  // A tap on the fasting Live Activity (`ignia://?fast=1`, FastActivityWidget):
  // open the fast sheet, where a running fast's start can be corrected — the
  // one thing the Lock Screen cannot do. The param is a constant, not a nonce,
  // so it is cleared once handled; otherwise a second tap would change nothing
  // and open nothing.
  useEffect(() => {
    if (!fastParam) return;
    setFastSheetOpen(true);
    setParamsWhenReady({ fast: undefined });
  }, [fastParam, setParamsWhenReady]);
  // A draft carried in beside the nonce — the scan screen's repeat suggestion
  // (ADR-0029, settled 2026-09-08). Parsed once per nonce; a bad param opens
  // the sheet empty rather than not at all.
  //
  // Cleared once handled, like `fast` above (Today re-score, bug 3): the nonce
  // stayed on the route, so Retry — which remounts this screen — and a
  // pull-to-refresh from the error state both popped the sheet open again.
  // The Log button mints a fresh nonce per tap, so clearing loses nothing.
  useEffect(() => {
    if (!openAddParam) return;
    diaryRef.current.openAdd(parseEntryPrefill(prefillParam));
    setParamsWhenReady({ openAdd: undefined, prefill: undefined });
  }, [openAddParam, prefillParam, setParamsWhenReady]);

  // The Quick Settings tile's FALLBACK path (ADR-0020). Its tap normally logs
  // without opening anything; when Android refuses the background service start
  // the tile opens the app with this param instead, so the tap still lands. Not
  // the promised experience — but a visible slower one beats a silent dead tile,
  // which is exactly how the Android widget stayed broken for a month.
  //
  // The param is cleared once handled (Today re-score, bug 2). The ref alone
  // guarded one MOUNT, but Retry remounts this screen with a new key while the
  // param is still on the route — so the remount logged the tile's food a
  // second time. Clearing it also means a later tile tap with the same slot
  // is a change of param, and lands, where the ref would have swallowed it.
  const quickAddDone = useRef<string | null>(null);
  useEffect(() => {
    if (!quickAddSlotParam) {
      quickAddDone.current = null;
      return;
    }
    if (quickAddDone.current === quickAddSlotParam) return;
    quickAddDone.current = quickAddSlotParam;
    setParamsWhenReady({ quickAddSlot: undefined });
    const slot = Number(quickAddSlotParam);
    if (!Number.isInteger(slot) || slot < 0) return;
    // Counted here and not in `performQuickAdd`, because that function's normal
    // home is a headless task with no session bound to analytics — a count
    // recorded there would be dropped. So this measures the FALLBACK path only
    // and under-counts real widget/tile use. It is still the honest number for
    // the question it answers: how often the tile has to open the app instead
    // of logging silently.
    track('quick_add');
    performQuickAdd(slot).catch((e) => captureError(e, { where: 'today.quickAddFallback' }));
  }, [quickAddSlotParam, setParamsWhenReady]);

  // Celebration: the flame chip bounces when the streak extends mid-session
  // (null-first ref so it doesn't fire on mount). The bounce is skipped under
  // reduce motion (`usePulse`); the haptic stays, and is the save's own when
  // the save caused the extension — `celebrateIfQuiet` (review #7).
  const [streakPulse, triggerStreakPulse] = usePulse(1.3);
  const prevStreak = useRef<number | null>(null);
  useEffect(() => {
    // Not while the feed is loading: `streak` is 0 until the logs land, so the
    // 0 → N step on every cold start read as an extension and fired the bounce,
    // the haptic and a review-prompt beat on mount.
    if (loading) return;
    // For Milestones opened from Settings (S25 r6 TL-11), which has no streak.
    noteStreak(streak);
    if (prevStreak.current !== null && streak > prevStreak.current) {
      haptics.celebrateIfQuiet();
      triggerStreakPulse();
      // Extending a streak is the other reliable "this is working" beat
      // (the first is finishing a workout). Held back until the streak is
      // long enough to mean something — a day-2 user has no opinion yet.
      if (streak >= MIN_STREAK_FOR_REVIEW) void recordPositiveMoment();
    }
    prevStreak.current = streak;
  }, [streak, loading, triggerStreakPulse]);

  // The share card is mounted only while a share is being captured (review,
  // Performance): it was an off-screen tree re-rendered on every snapshot for
  // a button pressed a few times a month. One frame after mounting is enough
  // for the capture to see it laid out.
  const [sharing, setSharing] = useState(false);
  function onShare() {
    if (sharing) return;
    haptics.tap();
    setSharing(true);
  }
  useEffect(() => {
    if (!sharing) return;
    const id = requestAnimationFrame(() => {
      captureAndShare(shareRef, t('today.shareCard'))
        .catch(() => {
          /* capture/share failed or user dismissed — no-op */
        })
        .then(() => setSharing(false));
    });
    return () => cancelAnimationFrame(id);
  }, [sharing, t]);

  // Build the bundled food index once Today has settled. Left to
  // `FoodSearch`'s mount it landed in the add sheet's opening frames — the
  // first add of every session paid it on the JS thread while the sheet
  // presented and the keyboard waited. Logging food is what this screen is
  // for, so the user who never searches is not the case to optimise.
  // `warmFoodIndex` schedules its own idle callbacks, one slice each: an idle
  // callback here only chose when ONE ~250 ms task started, so a tap in that
  // window still stalled. Once a slice has started, unmounting does not stop
  // the rest — the work is bounded, and the next search needs it anyway.
  useEffect(() => {
    const delay = setTimeout(warmFoodIndex, FOOD_INDEX_WARM_DELAY_MS);
    return () => clearTimeout(delay);
  }, []);

  // Pull to refresh runs the Health / Oura imports — the only part of Today
  // that is not already live (`lib/today-refresh.ts`, review U7). From the
  // error state it is also Retry: a fresh mount re-opens every listener.
  const [refreshing, setRefreshing] = useState(false);
  async function onRefresh() {
    haptics.selection();
    setRefreshing(true);
    // `refreshImports` settles every branch and never rejects; no try/finally
    // (the React Compiler cannot compile one — see `onCopySlot`).
    await refreshImports(user?.uid);
    setRefreshing(false);
    if (error) onRetry();
  }

  // Slots copied today, keyed to the day. A copied chip must go even when the
  // copy does not land in its slot: unslotted ("other") rows have no stored
  // slot and file by the clock, so the "Other" chip never cleared on its own
  // and a second tap duplicated the copy.
  const [copied, setCopied] = useState<{ day: string; slots: MealSlot[] }>({ day: '', slots: [] });
  const copiedToday = copied.day === todayKey ? copied.slots : [];
  const copySlots = yesterdaySlots.filter((s) => !copiedToday.includes(s));
  /**
   * A copy that fails says so (review #2): it used to end in `finally` with
   * no `catch`, so a refused write cleared the busy state and nothing else —
   * no rows, no message, and an unhandled rejection.
   *
   * No `finally` here at all, deliberately: the React Compiler cannot lower a
   * `try` with a finalizer and skipped this ENTIRE screen for it (review #1).
   * The `catch` handles every rejection, so the line after it always runs.
   */
  function copyFailed(e: unknown, where: string) {
    haptics.warning();
    toast.show(t('today.copyFailed'));
    captureError(e, { where });
  }
  async function onCopySlot(slot: MealSlot) {
    if (repeating) return;
    // The press is acknowledged only if the copy is slow; a quick one is a
    // single success beat (review P6).
    haptics.tapThenOutcome();
    setRepeating(true);
    try {
      const ids = await repeatYesterday(slot);
      haptics.success();
      setCopied((c) => ({ day: todayKey, slots: [...(c.day === todayKey ? c.slots : []), slot] }));
      // Undo puts the chip back: hidden until tomorrow was a mis-tap's cost.
      receipt.showCopied(ids, () =>
        setCopied((c) => ({ ...c, slots: c.slots.filter((x) => x !== slot) })),
      );
    } catch (e) {
      copyFailed(e, 'today.copySlot');
    }
    setRepeating(false);
  }
  async function onRepeatYesterday() {
    if (repeating) return;
    haptics.tapThenOutcome();
    setRepeating(true);
    try {
      const ids = await repeatYesterday();
      haptics.success();
      // Only "Other" needs marking: every slotted copy lands in its own slot,
      // which clears that chip by itself (and brings it back if the copies are
      // deleted by hand). Unslotted rows file by the clock, so the "Other" chip
      // would stay up and a tap on it copied them twice.
      setCopied({ day: todayKey, slots: ['other'] });
      // "Copied 3 entries · Undo" — the copy used to land with a bare haptic,
      // and a mis-tap meant deleting each row by hand.
      receipt.showCopied(ids, () => setCopied({ day: todayKey, slots: [] }));
    } catch (e) {
      copyFailed(e, 'today.repeatYesterday');
    }
    setRepeating(false);
  }

  /**
   * End the fast, then offer Undo — the button sits beside the water pills and
   * a mis-tap used to close a 16-hour fast for good (the only repair was
   * re-typing both instants in History).
   *
   * The start comes from the profile listener, so `breakFast` writes without
   * reading and the toast appears at once, offline too; a refused commit
   * still raises the failure toast (round-3 review B2).
   */
  function onBreakFast(endedAt?: Date) {
    return breakFast(endedAt)
      .then((fastReceipt) => {
        // Local-first since round 3: the receipt is back before the server
        // has it. A later refusal still says so.
        fastReceipt?.committed?.catch((e) => {
          haptics.warning();
          toast.show(t('metrics.fastEndFailed'));
          captureError(e, { where: 'today.breakFast.commit' });
        });
        toast.show(t('metrics.fastEnded'), {
          action: fastReceipt?.startedAt
            ? {
                label: t('common.undo'),
                onPress: () => {
                  undoBreakFast(fastReceipt).catch((e) => {
                    // Said, not only buzzed (audit #15): the fast stays ended,
                    // and a lone haptic read as "undone".
                    haptics.warning();
                    toast.show(t('metrics.fastUndoFailed'));
                    captureError(e, { where: 'today.undoBreakFast' });
                  });
                },
              }
            : undefined,
          testID: 'toast-fast-ended',
        });
      })
      .catch((e) => {
        haptics.warning();
        // `breakFast` reads the profile before it commits, and with no SDK
        // persistence that read fails offline — say so, rather than a lone buzz.
        toast.show(t('metrics.fastEndFailed'));
        captureError(e, { where: 'today.breakFast' });
      });
  }

  /** One sheet, three jobs — see the FastSheet below. `startFast` REWRITES
   *  `fastStartedAt`, which is what correcting a running fast is: the live
   *  fast is a scalar on the profile, not a document. */
  async function onSaveFast(startedAt: Date, endedAt: Date) {
    if (fastStartedAt) await startFast(startedAt);
    else if (editableFast?.id) await updateFast(editableFast.id, startedAt, endedAt);
    else await addFast(startedAt, endedAt);
  }
  function onDeleteFast() {
    const id = editableFast?.id;
    if (!id) return;
    // Asked from the fast sheet's own Delete, over a native sheet: the system
    // dialog, not a branded sheet on a sheet (R30/R31, audit #18).
    confirmNative({
      title: t('fast.deleteTitle'),
      body: t('fast.deleteBody'),
      confirmText: t('common.remove'),
      destructive: true,
      onConfirm: () => {
        deleteFast(id).catch((e) => {
          // The fast comes back when the write rolls back; say why (#15).
          haptics.warning();
          toast.show(t('fast.deleteFailed'));
          captureError(e, { where: 'today.deleteFast' });
        });
        setFastSheetOpen(false);
      },
    });
  }

  // A meal parked offline that the rules REFUSED when it finally synced
  // (audit #21): the flush drops it — it can never land — and this is where
  // the user hears it was not saved, instead of watching it vanish at the
  // queue's 7-day TTL. Today stays mounted under the tab bar, so one listener.
  useEffect(
    () =>
      onPendingLogsRejected((rows) => {
        haptics.warning();
        const label = rows.length === 1 ? rows[0].mealLabel?.trim() : undefined;
        toast.show(
          label
            ? t('offline.rejectedOnSync', { label })
            : t('offline.rejectedOnSyncMany', { n: rows.length }),
          { testID: 'toast-sync-rejected' },
        );
      }),
    [t, toast],
  );

  // What the Lock Screen and Siri left for Today: the fasting Live Activity's
  // End, and the spoken Start fast / End fast / Log weight. Each runs the same
  // path a tap here does — `onBreakFast` (archive + Undo toast), `startFast`,
  // the fast sheet, Body's weigh-in sheet. Held until the profile has loaded,
  // or a Lock Screen End would be judged against "no fast running".
  useIntentInbox({
    ready: !loading,
    fastStartedAt,
    onEndFast: onBreakFast,
    // Caught here, like the Start button's (Today re-score 3, Accessibility
    // 9): a Siri or Lock Screen start that the write refused was swallowed by
    // the inbox's own catch, so the fast the user asked for silently never
    // began.
    onStartFast: (at) => startFast(at).catch((e) => metricFailed(e, 'today.intentStartFast')),
    onShowFast: () => setFastSheetOpen(true),
    onLogWeight: (value) =>
      router.navigate({
        pathname: '/body',
        params: { weigh: String(Date.now()), ...(value != null ? { weighValue: String(value) } : {}) },
      } as Href),
  });

  // A failed feed with nothing cached has no true numbers to draw: the hero
  // would say "0 kcal" of a target nobody loaded, and the diary would say the
  // day is empty. Skeleton plus the error instead (review #4).
  const blank = !!error && !hasData;
  // Light mode: the ember hue measured 2.85:1 on the chip's card; `warn` is
  // the same amber family at 4.5:1. Dark keeps the brighter ember (review A8).
  const flameTint = scheme === 'light' ? colors.warn : colors.habitFasting;

  const errorRow = error ? (
    <View style={styles.errorRow} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <Text style={styles.error}>{t('today.loadErr')}</Text>
      <TouchableOpacity
        onPress={onRetry}
        style={styles.retryBtn}
        hitSlop={ICON_SLOP}
        accessibilityRole="button"
        accessibilityLabel={t('common.retry')}
        testID="retry"
      >
        <Text style={styles.retryText}>{t('common.retry')}</Text>
      </TouchableOpacity>
    </View>
  ) : null;

  return (
    <SafeAreaView
      style={styles.screen}
      edges={['top']}
      // VoiceOver's Magic Tap (two-finger double-tap) runs the live toast's
      // action — "Undo" from anywhere, instead of a hunt for a button that is
      // timing out (review A6). Nothing else on Today claims the gesture.
      onMagicTap={() => {
        toast.act();
      }}
    >
      <View style={styles.header}>
        <View style={[styles.headerRow, largeTitle.rowStyle]}>
          {/* Shrinkable, and the ONLY shrinkable thing in this row — see
              `headerTitleBlock`. The date used to sit in this block and made it
              wide; it has its own row below since S25 (AND-3). */}
          <View style={[styles.headerTitleBlock, largeTitle.titleStyle]}>
            {/* The title deliberately carries NO `numberOfLines`. With it, Yoga
                sized this block to the date and ellipsized the title inside it —
                "Tod…" on the LG at 360dp, while the same 81dp block fit "Today"
                on the OnePlus, because the two render the face at slightly
                different widths. The screen's own name is the last thing that
                should be abbreviated; the date already has the constraint. */}
            {/* The cap is what keeps the block's `minWidth` floor honest — the
                floor is fixed dp and the text scales, so without it the title
                outgrows the floor and hard-clips. Both numbers live in
                `theme.headerTitle` and are pinned together by
                `header-title-fit.test.ts`. At accessibility sizes the block
                takes the whole row instead and the cap rises to 2.1x
                (`useLargeTitle`), so the floor no longer binds. */}
            <Text
              style={styles.title}
              {...largeTitle.titleProps}
              accessibilityRole="header"
            >
              {t('nav.today')}
            </Text>
          </View>
          <View style={[styles.headerRight, largeTitle.trailingStyle]}>
            {streak > 0 ? (
              <Animated.View style={streakPulse}>
                {/* A button now (review U4): the streak is a milestone in the
                    making, and the milestones screen is where it is explained.
                    It stays a compact chip — the header row has ~5dp to spare at
                    360dp — so "day streak" is spoken, not printed. */}
                <PressScale
                  scaleTo={0.92}
                  style={[styles.streakChip, streak >= 100 && styles.streakChipWide]}
                  hitSlop={STREAK_SLOP}
                  onPress={() => {
                    haptics.tap();
                    router.push({ pathname: '/milestones', params: { streak: String(streak) } } as Href);
                  }}
                  testID="streak-chip"
                  accessibilityRole="button"
                  accessibilityLabel={t('today.streakA11y', { n: streak })}
                  accessibilityHint={t('today.streakHint')}
                  accessibilityShowsLargeContentViewer
                  accessibilityLargeContentTitle={t('today.streakA11y', { n: streak })}
                >
                  {/* The brand ember, not a platform emoji that renders differently
                      on every OS (UX_AUDIT S18-17). Still, so a chip does not
                      flicker in the corner of every Today; tinted in the streak/
                      fasting hue because here it is a data mark, not the logo. */}
                  <Flame size={18} flicker={false} tint={flameTint} />
                  {/* Capped like the title: the header row has ~5dp to spare at
                      360dp, and an uncapped digit at a large text size pushed the
                      avatar off the edge. The chip's spoken label is unaffected. */}
                  <Text style={styles.streakNum} maxFontSizeMultiplier={headerTitle.maxFontScale}>
                    {streak}
                  </Text>
                </PressScale>
              </Animated.View>
            ) : null}
            {/* The icon does not grow with Dynamic Type (the row has no room), so
                it offers iOS's large-content viewer instead — press and hold at
                an accessibility text size (review A2). History moved to the
                date row as a labelled button (S25, S24-11). */}
            {/* UX_AUDIT F6. The hero right below this reads `0 / 2,323 kcal` over
                `Maintenance 2,723` and the app defined neither word anywhere.
                Same icon, same place, same sheet as the Train tab's "?" — one
                affordance across three tabs rather than a third way to explain
                something. */}
            <HeaderIconButton
              ios="questionmark.circle"
              android="help-circle-outline"
              label={t('numbers.glossaryOpen')}
              onPress={() => { haptics.tap(); setGlossaryFromHero(false); setGlossaryOpen(true); }}
              testID="today-glossary-open"
            />
            <HeaderAvatar />
          </View>
        </View>
        {/* "‹ Sun, Oct 5": the step to the day before, where every diary
            puts it (Today re-score 3, Usability 1 — MyFitnessPal,
            Cronometer and MacroFactor all have it on the date). Yesterday
            was a long-press on the calendar icon, which Android gave no
            sign of. It opens the History day, whose own arrows carry on
            from there; there is no "next" on Today, which is the last day
            there is. */}
        <View style={styles.dateRow}>
          <TouchableOpacity
            onPress={() => {
              haptics.selection();
              router.push(yesterdayHref(todayKey));
            }}
            style={styles.prevDayBtn}
            hitSlop={PREV_DAY_SLOP}
            accessibilityRole="button"
            accessibilityLabel={t('history.prevDay')}
            testID="today-prev-day"
          >
            {/* A caret, not a chevron (S25 r7 TL-27): "‹ Tue, Dec 1" read as
                Back. The past day's own stepper uses the same mark. */}
            <Ionicons name="caret-back" size={14} color={colors.muted} />
          </TouchableOpacity>
          {/* Its own full-width row under the title and icons (S25 AND-3):
              inside the title's block it got whatever width the icons left, and
              Android printed "Mon, Nov …". Here it never truncates; it still
              stops growing at 1.35× (review A1). */}
          <Text style={styles.date} maxFontSizeMultiplier={HEADER_DATE_MAX_SCALE} testID="today-date">
            {todayLabel(todayKey, locale)}
          </Text>
          {/* History, as a WORD beside the date (S25, S24-11): it was a bare
              calendar glyph in the header that nothing named on screen, and
              the header row had no room for a caption. Beside the date it
              reads as what it is — the way to other days.

              It holds the "Yesterday" shortcut every diary has
              (Today re-score, Usability): a long-press opens the system menu
              on iOS (Yesterday · History), goes straight to yesterday on
              Android, and is a named action for a screen reader. */}
          <ContextMenu
            actions={[
              {
                key: 'yesterday',
                title: t('today.openYesterday'),
                icon: 'arrow.uturn.backward',
                onPress: () => router.push(yesterdayHref(todayKey)),
              },
              { key: 'history', title: t('nav.history'), icon: 'calendar', onPress: () => router.push('/history') },
            ]}
          >
            <TouchableOpacity
              onPress={() => { haptics.tap(); router.push('/history'); }}
              onLongPress={
                CONTEXT_MENUS
                  ? undefined
                  : () => {
                      haptics.tap();
                      router.push(yesterdayHref(todayKey));
                    }
              }
              testID="open-history"
              style={styles.historyBtn}
              hitSlop={HISTORY_SLOP}
              accessibilityRole="button"
              accessibilityLabel={t('nav.history')}
              accessibilityActions={[{ name: 'yesterday', label: t('today.openYesterdayA11y') }]}
              onAccessibilityAction={(e) => {
                if (e.nativeEvent.actionName === 'yesterday') router.push(yesterdayHref(todayKey));
              }}
            >
              <Ionicons name="calendar-outline" size={18} color={colors.ink} />
              <Text style={styles.historyText} maxFontSizeMultiplier={HEADER_DATE_MAX_SCALE}>
                {t('nav.history')}
              </Text>
            </TouchableOpacity>
          </ContextMenu>
        </View>
        <Animated.View style={[styles.headerEdge, headerEdge]} />
      </View>

      <NumbersGlossary
        visible={glossaryOpen}
        onClose={() => setGlossaryOpen(false)}
        // The lead names the number the hero actually shows (UX r1
        // ignia-s-hero-tap): in protein first that is grams of protein to go.
        lead={glossaryFromHero ? t(proteinFirst ? 'numbers.glossary.heroLeadProtein' : 'numbers.glossary.heroLead') : undefined}
        plan={proteinFirst ? glossaryPlanOf(proteinFirst, targets.proteinTarget, locale) : null}
      />

      {/* One sheet, three jobs, and the row's own value picks which — tapping
          a number edits the thing that number describes.

          Running: correct the start, the only part of a fast in progress that
          can be wrong yet. A fast that ended today: edit or delete THAT, which
          is the case a user reaches by logging it slightly wrong. Neither:
          log one the timer never saw. Before this, a tap always meant "add",
          so the only way to fix a fast logged from Today was to find it in
          History — and the row gave no sign it existed to be fixed. */}
      <FastSheet
        visible={fastSheetOpen}
        mode={fastStartedAt ? 'running' : editableFast ? 'edit' : 'add'}
        editing={fastStartedAt ? runningFast : editableFast}
        fasts={nearbyFasts}
        prefill={fastPrefill}
        // "Not fasting ›" can mean either: start one, or log one that is over.
        onStartNow={() => void startFast().catch((e) => metricFailed(e, 'today.startFast'))}
        onSave={onSaveFast}
        onDelete={!fastStartedAt && editableFast?.id ? onDeleteFast : undefined}
        onClose={() => setFastSheetOpen(false)}
      />

      {/* Off-screen capture target for the share card (native share only),
          mounted only while a share is in flight. */}
      {sharing ? (
        <View style={[styles.shareCapture, { pointerEvents: 'none' }]}>
          <View ref={shareRef} collapsable={false}>
            <ShareCard stats={shareStats} />
          </View>
        </View>
      ) : null}

      {/* A cold cache paints the screen's shape where the content will be,
          rather than a spinner in the middle of nothing — the first real frame
          fills it instead of replacing it. A failed feed with nothing cached
          keeps the shape and says why above it. */}
      {loading ? (
        <TodaySkeleton />
      ) : blank ? (
        <ScrollView
          contentContainerStyle={styles.body}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.muted} />}
        >
          {errorRow}
          <OfflineBanner />
          <TodaySkeleton inline />
        </ScrollView>
      ) : (
        <Animated.ScrollView
          ref={scrollRef}
          onScroll={onScroll}
          scrollEventThrottle={16}
          onLayout={(e) => { viewportH.current = e.nativeEvent.layout.height; }}
          contentContainerStyle={styles.body}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.muted} />}
        >
          {/* First inside the scroll, above everything: renders nothing for a
              verified account. */}
          <VerifyEmailBanner />

          {errorRow}

          {/* A state readout, not a Nudge — above the banners that are, and
              never competing with them for the one-at-a-time slot. */}
          <OfflineBanner />

          {/* At most ONE Nudge, ever (UX_AUDIT §S14 TD1). `useTodayNudge` owns
              the priority; each card still owns whether it has anything to say,
              so a suppressed one renders nothing rather than an empty frame. */}
          <UpdateBanner suppressed={nudge !== 'update'} />
          <HealthReconnectCard reconnect={healthReconnect} suppressed={nudge !== 'healthReconnect'} />

          {trip ? (
            <TravelCard
              period={trip}
              todayKey={todayKey}
              kcal={summary.totalCalories}
              kcalTarget={targets.calorieTarget || 0}
              range={proteinFirst}
              steps={activity?.steps}
              feet={(todayProfile?.unitSystem ?? 'us') === 'us'}
              filledSlots={todayLogs.map((l) => l.mealType)}
              onEyeballMeal={(slot) => {
                // Prefilled as the home plan's sheet is, "Lunch (estimated)"
                // (S25 r17 R2): one sheet, one default.
                setEyeballName(t('homePlan.estimatedName', { slot: capitalizeFirst(t(SLOT_LABEL[slot]), locale) }));
                setTripSlot(slot);
                setEyeballOpen(true);
              }}
            />
          ) : (
            <HomePlanTodayCard
              label={homePlan?.label}
              checkIn={checkInToday(homePlan, todayKey)}
              estimatedMeal={estimatedMeal}
              estimatedDone={estimatedMealDone(estimatedMeal, todayLogs)}
              weighedIn={todayWeightLb != null ? formatBodyWeight(todayWeightLb, unitSystem) : null}
              onOpenBody={() => router.navigate('/body' as Href)}
              onEstimatedMeal={() => {
                setEyeballName(t('homePlan.estimatedName', { slot: estimatedMeal?.slot ?? '' }));
                setEyeballOpen(true);
              }}
            />
          )}
          {/* The morning weigh-in from the screen the app opens on (UX r2
              ignia-walk-weigh-in-U-EFF-1-1): Body's sheet, on today, until
              today has one. The plan's check-in row asks for it instead. */}
          {showLogWeightRow({
            weighedInBeforeToday,
            todayWeightLb,
            planCheckIn: !trip && checkInToday(homePlan, todayKey) != null,
          }) ? (
            <LogWeightRow
              onPress={() => router.navigate({ pathname: '/body', params: { weigh: String(Date.now()) } } as Href)}
            />
          ) : null}
          {/* A dose day, a dose logged today, or a dose day with no entry —
              and nothing at all for anyone with no medication set up. */}
          <MedicationTodayCard uid={user?.uid} />
          {/* A workout paused partway (core `session-pause.ts`): resumed on
              Train, in the same record. */}
          {recentSessions.filter((s) => s.status === 'paused').map((s) => (
            <PausedSessionCard
              key={s.id}
              session={s}
              boundary={dayBoundaryOf(todayProfile)}
              onResume={() => router.navigate({ pathname: '/train', params: { resume: s.id! } })}
            />
          ))}
          {trip?.plan?.length ? (
            <TravelPlanCard plan={trip.plan} todayKey={todayKey} sessions={recentSessions} boundary={dayBoundaryOf(todayProfile)} />
          ) : null}

          <Animated.View entering={enterUp(0)}>
            <HeroRings
              calConsumed={summary.totalCalories}
              calTarget={targets.calorieTarget || 0}
              protConsumed={summary.totalProtein}
              protTarget={targets.proteinTarget || 0}
              carbs={summary.totalCarbs}
              fat={summary.totalFat}
              maintenance={maintenance}
              progress={measurement}
              // Day 7 on (lever 7): intake so far + weight direction, never a burn.
              soFar={soFar}
              // The rings explain themselves on a tap, as Apple Fitness's
              // drill in (Today re-score) — the same sheet as the header "?".
              onPress={() => {
                haptics.tap();
                setGlossaryFromHero(true);
                setGlossaryOpen(true);
              }}
              onShare={onShare}
              sharing={sharing}
              // Before the first entry the measure/maintenance line has nothing
              // to say; the card below says the one thing to do.
              hideStatusLine={firstMeal}
              proteinFirst={proteinFirst}
              weekAvg={kcalWeekAvg}
            />
          </Animated.View>

          {/* Directly under the hero and above everything else, for an account
              that has never logged (`showFirstMealCard`). Goes by itself once
              an entry exists. Opens the add sheet exactly as the + button's
              `openAdd` nonce does. */}
          {firstMeal ? (
            <FirstMealCard
              onLog={() => router.navigate({ pathname: '/(app)', params: { openAdd: String(Date.now()) } } as Href)}
            />
          ) : null}
          {/* Lever 5: back after 3+ days away. Same place as the first-meal
              card (the two are exclusive: that one needs no log ever). */}
          {nudge === 'welcomeBack' && lapseKey ? (
            <WelcomeBackCard
              onLog={() => {
                welcomeBack.dismiss(lapseKey);
                router.navigate({ pathname: '/(app)', params: { openAdd: String(Date.now()) } } as Href);
              }}
              onDismiss={() => welcomeBack.dismiss(lapseKey)}
            />
          ) : null}
          {/* The day-14 moment, once: what the measured number is and what the
              target does with it. Same place as welcome back (the slot keeps
              them apart). */}
          {nudge === 'measuredReady' && maintenance ? (
            <MeasuredReadyCard
              kcal={maintenance.maintenance}
              userTarget={targets.calorieSource === 'user'}
              onOpenTargets={() => {
                measuredReady.close();
                router.push('/daily-targets' as Href);
              }}
              onDismiss={measuredReady.close}
            />
          ) : null}
          {/* Last week's record on Monday (and Tuesday): one tap closes it for
              the week. Under the hero, where a Monday card is seen; it cannot
              reach an account that has never logged. */}
          {nudge === 'weeklyReview' && weeklyReviewData ? (
            <WeeklyReviewCard
              review={weeklyReviewData}
              unitSystem={unitSystem}
              onDismiss={() => weeklyReviewMemory.dismiss(weeklyReviewData.from)}
            />
          ) : null}
          {/* Its successor once food is logged: the tour offered in one
              dismissible line. It no longer repeats "kcal left": the hero and
              the add toast already say it (UX round 2, U-HIER-3). */}
          {nudge === 'tour' ? (
            <HowIgniaWorksCard
              onOpen={() => router.push('/tour' as Href)}
              onDismiss={() => void markTourSeen()}
            />
          ) : null}

          {/* Directly under the number it explains — not a Nudge: an automatic
              move of the target is announced, never queued behind another. */}
          <TargetChangeNotice
            record={targetHistory.notice}
            unitSystem={unitSystem}
            onAck={targetHistory.ack}
            onSetOwn={() => router.push('/daily-targets' as Href)}
          />

          {/* Milestones and a maintenance recalibration as ONE compact,
              dismissible line (S25 TODAY-2) — it was two cards above the
              diary. Below the hero: your numbers, then what they added up to.
              The recalibration half still waits for its Nudge slot. */}
          <TodayNote
            // The first log's day: the milestone line ("First weigh-in") waits
            // for the add toast to go, not a fourth notice beside it (UX
            // round 2, U-HIER-3).
            milestones={!hasPriorLogs && todayLogs.length > 0 && toastShowing ? NO_MILESTONES : todaysMilestones}
            dayKey={todayKey}
            onOpenMilestones={() => router.push({ pathname: '/milestones', params: { streak: String(streak) } } as Href)}
            recalibration={recalibration}
            recalSuppressed={nudge !== 'recalibration'}
            onOpenMaintenance={() => router.navigate('/trends' as Href)}
          />

          {/* Lever 9 (2026-12-17): the week so far as a RECORD beside the
              diary's title — "4 of 7 days logged this week". Counts up,
              starts over each Monday, never shows 0, a miss costs nothing,
              no countdown (UX_AUDIT §S13). The streak chip in the header is
              unchanged; this is the forgiving view beside it. */}
          <View style={styles.sectionRow}>
            <Animated.Text
              style={styles.sectionTitle}
              entering={enterUp(2)}
              accessibilityRole="header"
            >
              {t('today.entries')}
            </Animated.Text>
            {weekLogged > 0 ? (
              <Text style={styles.weekRecord} testID="week-record" maxFontSizeMultiplier={1.6}>
                {t('today.weekRecord', { n: formatNumber(weekLogged, locale) })}
              </Text>
            ) : null}
          </View>
          {/* "Repeat yesterday" on an empty day, one chip per meal yesterday
              had and today has not once it has begun — copied with a receipt
              and an Undo. Above the list, not under it: at the foot of a long
              day it was the one thing nobody scrolled to. Only when there is
              something to copy: on day 1 it used to buzz success and do
              nothing. */}
          {/* Since retention lever 4 (2026-12-17) each empty meal offers its
              own "Same as yesterday" row on an empty day too, so the whole-day
              button only shows when it saves more than one tap: yesterday had
              two or more meals. */}
          {todayLogs.length === 0 && yesterdayCount > 0 && yesterdaySlots.length >= 2 ? (
            <Animated.View entering={enterUp(3)}>
              <PressScale
                style={[styles.repeatBtn, repeating && styles.repeatBtnDisabled]}
                onPress={onRepeatYesterday}
                disabled={repeating}
                hitSlop={ICON_SLOP}
                accessibilityRole="button"
                accessibilityState={{ disabled: repeating, busy: repeating }}
                testID="repeat-yesterday"
              >
                <Ionicons name="refresh" size={15} color={colors.ink} />
                <Text style={styles.repeatText}>
                  {repeating ? t('common.saving') : t('today.repeatYesterday')}
                </Text>
              </PressScale>
            </Animated.View>
          ) : null}
          {/* A meal's own "Yesterday" chip sits in its header (S25 r6 TL-5);
              only yesterday's unfiled rows, which have no header to sit in,
              keep this row. */}
          {copySlots.includes('other') ? (
            <View style={styles.copyRow} testID="copy-from-yesterday">
              <Text style={styles.copyLabel}>{t('today.copyFromYesterday')}</Text>
              <View style={styles.copyChips}>
                {(['other'] as const).map((slot) => (
                  <PressScale
                    key={slot}
                    style={[styles.copyChip, repeating && styles.repeatBtnDisabled]}
                    onPress={() => onCopySlot(slot)}
                    disabled={repeating}
                    hitSlop={ICON_SLOP}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: repeating }}
                    accessibilityLabel={t('today.copySlotA11y', { slot: t(SLOT_LABEL[slot]) })}
                    accessibilityHint={slot === 'other' ? t('today.copyOtherHint') : undefined}
                    testID={`copy-slot-${slot}`}
                  >
                    <Ionicons name="refresh" size={14} color={colors.ink} />
                    {/* Sentence case per locale, not `capitalize` (review #3). */}
                    <Text style={styles.copyChipText}>{capitalizeFirst(t(SLOT_LABEL[slot]), locale)}</Text>
                  </PressScale>
                ))}
              </View>
            </View>
          ) : null}
          {/* The four meals are always on screen, each with its own "+ Add"
              (review U3) — so an empty day is the diary waiting to be filled,
              where it used to be "No entries yet" and a hint pointing at the
              + button. */}
          <Animated.View
            entering={enterUp(todayLogs.length === 0 ? 4 : 3)}
            onLayout={onMealsLayout}
            testID="today-meals-block"
          >
            <MealEntries
              logs={todayLogs}
              onPress={diary.openEdit}
              onSavePreset={diary.savePresetFromLog}
              onDelete={diary.deleteFromList}
              onAddToSlot={diary.openSlot}
              onMove={diary.moveToSlot}
              // Every empty meal yesterday had (lever 4) — on an empty day
              // too, not only once today has begun.
              copySlots={copySlots}
              copySlotKcal={yesterdaySlotKcal}
              copySlotNames={yesterdaySlotNames}
              onCopySlot={onCopySlot}
              copyBusy={repeating}
            />
          </Animated.View>
          {/* First week only: holding + is where Scan, Barcode and Write it
              in live, and a long-press shows nobody that (S25 r3 #20). Under
              the diary (S25 r6 TL-5): above it, it pushed the first meal row
              under the tab bar. One prompt at a time (S25 r7 TL-23): it waits
              while the reminders ask or the tour offer holds the slot — the
              tip, the ask and the trackers stacked three cards deep. */}
          <PlusHint suppressed={nudge !== 'plusHint'} />

          {/* After the diary (S25 TODAY-2): the meals are what Today is for, and
              the trackers used to push the first meal row to the third screen.
              Every tracker switched off and nothing live: no empty frame. */}
          {metricRows({ shown: shownTrackers, fastStartedAt, activity, hasHunger: asks.hunger, hasDayLogged: askDayLogged }).any ? (
          <Animated.View entering={enterUp(1)}>
            <DailyMetrics
              water={water}
              sleep={sleep}
              activity={activity}
              usualSteps={usual}
              fastStartedAt={fastStartedAt}
              onEditFast={() => setFastSheetOpen(true)}
              fastedTodayHours={fastedTodayHours}
              onAddWater={(v) => void setWater(v).catch((e) => metricFailed(e, 'today.water'))}
              sleepTimes={sleepTimes}
              onSetSleep={(v, times) => void setSleep(v, times).catch((e) => metricFailed(e, 'today.sleep'))}
              hunger={hunger}
              onSetHunger={asks.hunger ? (v) => void setHunger(v).catch((e) => metricFailed(e, 'today.hunger')) : undefined}
              dayLogged={dayLogged}
              eveningIsYesterday={eveningIsYesterday}
              // Estimates count toward a complete day (S25 r19 V18-1).
              estimatedDay={!eveningIsYesterday && todayLogs.some((l) => l.estimateQuality === 'eyeballed')}
              travelDay={isTravelDay(eveningIsYesterday ? dayBefore(todayKey) : todayKey, travelPeriodsOf(todayProfile))}
              // Asked from the evening on (S25 r20 TODAY-3).
              onSetDayLogged={askDayLogged ? (v) => void setDayLogged(v).catch((e) => metricFailed(e, 'today.dayLogged')) : undefined}
              // Caught like water and sleep (Today re-score, bug 5): a refused
              // write was an unhandled rejection with no word to the user.
              onStartFast={() => void startFast().catch((e) => metricFailed(e, 'today.startFast'))}
              onBreakFast={onBreakFast}
              shown={shownTrackers}
            />
          </Animated.View>
          ) : null}

          {/* The reminders ask, after a first log — LOWEST in the Nudge queue,
              and LAST on the page (S25 r11 TODAY-1): between the diary and the
              trackers it split the day's own content; between the hero and
              Meals (r4) it pushed the day's rows down for an offer. */}
          <ReminderAskCard
            ask={reminderAsk}
            // One onboarding card at a time: the tour offer first (S25 FR-5).
            suppressed={nudge !== 'reminderAsk'}
            onEnabled={() =>
              // Re-plan now: `useReminderSync` only re-plans when its inputs
              // move, and the master switch is not one of them. The same call
              // Settings makes after its switch, with what this screen knows;
              // the next snapshot re-plans with the full live state.
              void syncReminders(
                {
                  loggedToday: todayLogs.length > 0,
                  streak,
                  daysSinceWeighIn: null,
                  daysSinceLastLog: todayLogs.length > 0 ? 0 : null,
                },
                t,
              )
            }
          />

          {/* Lever 8: the widget ask, once — under the reminders ask, which
              outranks it for the same slot. */}
          {nudge === 'widgetAsk' ? (
            <WidgetAskCard expanded={widgetAsk.expanded} onExpand={widgetAsk.expand} onDone={widgetAsk.done} />
          ) : null}

          {/* Clears the + button at the foot of the list — and, while a
              workout is live, the "Workout · Resume" pill over the tab bar
              (S25 r3 pill / Train TR-7: it sat over "Log again from
              yesterday"), so the last row can always scroll clear of it. */}
          <View style={{ height: TAB_SCROLL_BAND + (workoutLive ? PILL_BAND : 0) }} testID="today-tail" />
        </Animated.ScrollView>
      )}

      {/* Two doors open this sheet: the travel card's "Eyeballed meal" AND the
          home plan's "Log {slot} (estimated)", which shows when NO trip is on.
          Gated on `trip`, the home plan's button set `eyeballOpen` on a sheet
          that was never rendered — the tap did nothing (owner, 2026-12-03). */}
      <EyeballMealSheet visible={eyeballOpen} onClose={() => setEyeballOpen(false)} onSave={diary.onSave}
        initialName={eyeballName}
        // The home plan's slot rides on the entry (S25 r14 F2); the trip's
        // button has none — the clock files it, as before.
        mealType={trip ? tripSlot : estimatedMealType(estimatedMeal)}
        slotLabel={trip ? (tripSlot ? capitalizeFirst(t(SLOT_LABEL[tripSlot]), locale) : undefined) : estimatedMeal?.slot}
      />
      <EntrySheet
        visible={diary.sheetOpen}
        editing={diary.editing}
        onSave={diary.onSave}
        onSaveMany={diary.onSaveMany}
        onDelete={diary.editing ? diary.onDelete : undefined}
        // Undo is offered here, so the sheet's delete fires at once (S18-6).
        deleteUndoable
        onClose={diary.closeSheet}
        presets={presets}
        recentEntries={recentEntries}
        onSavePreset={addPreset}
        onDeletePreset={deletePreset}
        onHideRecent={hideRecent}
        customFoods={customFoods}
        onSaveCustomFood={addCustomFood}
        onDeleteCustomFood={deleteCustomFood}
        unitSystem={unitSystem}
        initialPrefill={diary.prefill}
      />
    </SafeAreaView>
  );
}

function createStyles({ colors }: Theme) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.paper },
    skeletonBody: { ...contentColumn, paddingHorizontal: space.xl, gap: space.lg },
    skeletonInline: { gap: space.lg },
    // The card and row placeholders themselves live in `DaySkeleton`, shared
    // with the History day (Today re-score 3, Visual 14).
    header: {
      ...contentColumn,
      paddingHorizontal: space.xl,
      paddingTop: space.md,
      paddingBottom: space.sm,
    },
    headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    // Pinned to the header's foot; its opacity follows the scroll (`headerEdge`).
    // The tab bar's own top rule, so the diary scrolls between two matching
    // edges.
    headerEdge: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 1, backgroundColor: colors.line, pointerEvents: 'none' },
    title: { fontFamily: type.display, fontSize: font.h1, color: colors.ink },
    // `flex: 1`: the date takes the row up to the History button and wraps
    // there in a long locale rather than truncating (S25 AND-3).
    date: { flex: 1, fontSize: font.body, color: colors.muted },
    dateRow: { flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: 2 },
    // Pushed to the row's end; 32 tall with slop to the platform target, all of
    // it inside the header (the row sits under the title, over the padding).
    historyBtn: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: HISTORY_H, paddingHorizontal: space.sm },
    historyText: { fontSize: font.small, fontWeight: '700', color: colors.ink },
    prevDayBtn: { alignSelf: 'stretch', minWidth: PREV_DAY_W, minHeight: PREV_DAY_H, alignItems: 'center', justifyContent: 'center' },
    // paddingBottom is load-bearing, not cosmetic: without it the LAST diary
    // row ends flush with the tab bar and is clipped by the screen edge — the
    // newest entry, which is the one a user most wants to tap. Measured
    // 2026-08-18 from a Maestro hierarchy dump on the iPhone 17 simulator: the
    // row's bounds were [24,813][378,878] against an 874pt screen, so its
    // centre fell on the bar and the tap that should open the editor did
    // nothing at all. Every other tab already pads (body.tsx uses `padding`).
    // `flexGrow: 1` keeps short content filling the viewport, so pull to
    // refresh works on an empty day too. (It also served the old centred
    // empty state, UX_AUDIT F5 — that state is the four slot rows now, which
    // sit in the flow and clear the + button with the tail spacer.)
    body: { ...contentColumn, flexGrow: 1, paddingHorizontal: space.xl, paddingBottom: space.xl, gap: space.lg },
    error: { color: colors.danger, fontSize: font.small, flex: 1 },
    errorRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
    // 44pt tall (iOS); `ICON_SLOP` takes the hit area to 48dp (Android).
    retryBtn: { borderWidth: 1, borderColor: colors.ink, borderRadius: radius.pill, paddingHorizontal: space.md, minHeight: TARGET, justifyContent: 'center' },
    retryText: { fontSize: font.small, fontWeight: '700', color: colors.ink },
    sectionTitle: { fontFamily: type.heading, fontSize: font.h3, color: colors.ink },
    sectionRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', columnGap: space.md },
    weekRecord: { fontSize: font.small, color: colors.muted, fontWeight: '600' },
    // The header row overflowed and the overflow fell off the right edge,
    // taking most of the avatar with it (measured on a OnePlus 8T, 360dp:
    // 1,200px of content in 1,080px). `space-between` distributes free space
    // but does nothing when there is none — with no child allowed to shrink,
    // the last one is simply clipped.
    //
    // So exactly one child may shrink and it is this one: a shortened date is
    // recoverable, a clipped tap target is not.
    //
    // **`minWidth` is explicit and is the actual fix.** The tempting reasoning
    // is that a flex item cannot shrink below its min-content width, so the
    // word "Today" is its own floor. That is WEB flexbox (`min-width: auto`).
    // **Yoga does not implement it** — a React Native flex item shrinks below
    // its content freely — so relying on it produced three wrong fixes in a
    // row: the block took the DATE's width and the title rendered "Tod…", then
    // hard-clipped to "Toda" once the ellipsis was removed.
    //
    // The number is measured, not guessed. Ink extents off a device screenshot
    // where the title rendered intact: "Today" occupies **86.7dp**, and the
    // block was handing it 80.7dp — the width of "Fri, Sep 4". 96dp clears the
    // title with room for a heavier face, and the row still fits: 96 + 203
    // (streak + 3 icons + avatar + gaps) + 48 (padding) = 347dp of 360dp —
    // 355dp since 2026-10-04, when the icons became 38dp targets, and 325dp
    // since the re-score moved Share onto the hero and left two 44dp icons.
    //
    // `flexShrink` stays as the safety net for a locale wider than this one,
    // but it can no longer eat the title.
    // **The floor alone was not enough, and the gap was an accessibility one.**
    // It is fixed dp; the text scales with the OS setting, so at
    // `fontScale >= 96/87.15 = 1.102` the title outgrew the floor and — with no
    // `numberOfLines`, deliberately — HARD-CLIPPED. Reproduced on the LG at
    // `font_scale 1.15` on 2026-09-04: block pinned at 96dp, header read
    // "Toda". Two notches of iOS *Larger Text* reaches it. The other half of
    // the fix is `maxFontSizeMultiplier` on the title above; see
    // `theme.headerTitle` for the measurement both numbers come from.
    headerTitleBlock: { flexShrink: 1, minWidth: headerTitle.minWidth },
    // `gap` is xs, not md, because the icon buttons now carry their own 8dp of
    // side padding (`iconBtn`): visually the icons sit 12dp from the streak
    // chip and the avatar as before, and 16dp from each other.
    headerRight: { flexDirection: 'row', alignItems: 'center', gap: space.xs, flexShrink: 0 },
    // The header icons were 22dp glyphs with 10dp of slop — a 42dp target,
    // under both platforms' floor. 44 tall is iOS's; `ICON_SLOP` reaches
    // Android's 48. They were 38 WIDE while there were three of them (the row
    // had no more at 360dp); with Share moved onto the hero there are two, and
    // both are a full 44 square — 30dp under the row's budget (see
    // `headerTitleBlock`).
    // Since S21 a full platform target on its own box — 48dp square on
    // Android, where they were 44 wide with vertical-only slop. Two icons at
    // +4dp each still leave the row ~22dp under budget at 360dp.
    iconBtn: { minWidth: TARGET, minHeight: TARGET, alignItems: 'center', justifyContent: 'center' },
    shareCapture: { position: 'absolute', left: -10000, top: 0, opacity: 0 },
    streakChip: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: 3 },
    streakNum: { fontSize: font.small, fontWeight: '800', color: colors.ink },
    // A third digit costs ~8dp the header does not have at 360dp; the chip's
    // own padding and icon gap give it back.
    streakChipWide: { paddingHorizontal: 4, gap: 1 },
    // minHeight 40 + `ICON_SLOP` = a 48dp target with the pill barely taller
    // than it was (~34dp of padding and text).
    repeatBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start', gap: space.xs, borderWidth: 1, borderColor: colors.ink, borderRadius: radius.pill, paddingHorizontal: space.lg, paddingVertical: space.sm, minHeight: 40 },
    repeatBtnDisabled: { opacity: 0.5 },
    repeatText: { fontSize: font.small, fontWeight: '700', color: colors.ink },
    copyRow: { marginBottom: space.md, gap: space.xs },
    copyLabel: { fontSize: font.small, color: colors.muted, fontWeight: '600' },
    copyChips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
    copyChip: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: 40, paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.inputBg },
    copyChipText: { fontSize: font.small, fontWeight: '700', color: colors.ink },
  });
}
