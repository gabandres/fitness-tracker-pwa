import { useCallback, useEffect, useMemo, useState } from 'react';
import { useCachedState, useStableState } from '@/hooks/useCachedState';
import { useTargetWeights } from '@/hooks/useTargetWeights';
import { useCalendarToday, useDayKey, useEveningKey } from '@/hooks/useDayKey';
import { feedChannel, useLedgerFeed } from '@/hooks/useLedgerFeed';
import { onPendingLogsChanged, pendingLogsAsRows } from '@/lib/pending-logs';
import { closeExpiredPauses, repeatYesterday as repeatYesterdayOp, writeDailyMetric } from '@/lib/ledger-ops';
import {
  type CustomFood,
  type DailyLog,
  type DailyTargets,
  type DaySummary,
  type MealPreset,
  type MealSlot,
  type Profile,
  type ShareStats,
  STREAK_FREEZE_MAX_GAP_PRO,
  computeStreak,
  currentWeight as coreCurrentWeight,
  dailyTargets,
  type DayBoundary,
  type DateKey,
  dayBoundaryOf,
  dayKeyAt,
  addDays,
  calendarDateKey,
  parseYmd,
  LOG_WINDOW_ROWS,
  summarizeDay,
  trainedDayRows,
  TRAINED_DAYS_SESSIONS,
  measurementProgress,
  type MeasurementProgress,
  isWorkoutMarkerRow,
  trailingKcalAverage,
  foodDayKeys,
  measurementSoFar,
  type MeasurementSoFar,
} from '@macrolog/core';
import { useSubscription } from '@/lib/subscription';

/** Diary order, as `groupByMealSlot` draws it. */
const SLOT_ORDER: readonly MealSlot[] = ['breakfast', 'lunch', 'dinner', 'snack', 'other'];
import { useAuth } from '@/lib/auth';
import type { WorkoutSession } from '@/lib/workout';
import { type LogWrites, useLogWrites } from '@/hooks/useLogWrites';
import {
  type BreakFastReceipt,
  breakFast as breakFastDoc,
  setHiddenRecentLabels,
  startFast as startFastDoc,
  subscribeCustomFoods,
  undoBreakFast as undoBreakFastDoc,
  type SleepNight,
  subscribeDailyActivityDay,
  subscribeDailySleepDay,
  updateSleepTimes,
  subscribeDailyHunger,
  setDailyHunger,
  subscribeDailyLogged,
  setDailyLogged,
  clearDailyLogged,
  subscribeDailyWaterDay,
  subscribeRecentSessions,
  subscribePresets,
  subscribeProfile,
  subscribeRecentLogs,
  type DailyActivity,
} from '@/lib/ledger';
import { isTodayLoading } from '@/lib/today-gate';



/** Reads are this hook's own (ADR-0016); the writes are the shared set every
 *  logging surface uses — see `useLogWrites`. */
export interface TodayState extends LogWrites {
  /** The recent sessions Today already holds for the trained-day rows. */
  recentSessions: WorkoutSession[];
  loading: boolean;
  error: Error | null;
  /** `targets` came from server answers for logs, weights AND the profile —
   *  the only state a per-day target record may be written from. */
  targetsAuthoritative: boolean;
  /** The profile the targets were computed from. */
  profile: Profile | null;
  /**
   * Whether the day's rows came from SOMEWHERE — the server or the disk cache.
   * `loading` also releases when the feed fails with neither (so the error can
   * show), and in that state every number below is built from zero rows: a
   * hero reading "0 kcal" and a diary saying "No entries yet" would both be
   * false. Today draws its skeleton plus the error then (review #4).
   */
  hasData: boolean;
  summary: DaySummary;
  targets: DailyTargets;
  /** The user's day boundary and today's key under it (ADR-0030). Exposed so
   *  a second surface on this screen cannot derive "which day is it" a second
   *  way — Trends keyed two cards to two calendars once by doing exactly that. */
  boundary: DayBoundary;
  todayKey: DateKey;
  /** Today's food rows (calories > 0), newest first for the list. */
  todayLogs: DailyLog[];
  /** User-saved quick-add templates. */
  presets: MealPreset[];
  /** Distinct recent meals (deduped by label, newest first, capped at 5,
   *  minus the user's hidden labels) for one-tap re-logging. */
  recentEntries: DailyLog[];
  /** User's saved food library (My Foods, ADR-0013). */
  customFoods: CustomFood[];
  /** Suppress a label from the recents row (does NOT delete log rows). */
  hideRecent: (label: string) => Promise<void>;
  /** Portion-display preference for the food-search serving sort. */
  unitSystem: 'us' | 'metric';
  /** Today's daily metrics + setters. */
  water: number;
  sleep: number | null;
  activity: DailyActivity | undefined;
  setWater: (flOz: number) => Promise<void>;
  /** Hours slept, and optionally the night's bedtime / wake time ("HH:MM";
   *  `null` clears one). */
  setSleep: (hours: number, times?: { bedtime?: string | null; wakeTime?: string | null }) => Promise<void>;
  /** Tonight's — today's — bedtime / wake time, for the sleep sheet. */
  sleepTimes: { bedtime?: string; wakeTime?: string };
  /** Today's evening hunger, 0 (full) – 10 (starving), or null when unrated.
   *  Display only — nothing reads it into a target. */
  hunger: number | null;
  /** Save or edit today's rating (one per day). */
  setHunger: (level: number) => Promise<void>;
  /** Today's "Day fully logged?" answer — true / false, or null when unset
   *  (`complete-day.ts`, 2026-10-24). Read off the same answers map the
   *  targets above are computed with. */
  dayLogged: boolean | null;
  /** Answer it (true / false) or take the answer back (null). */
  setDayLogged: (complete: boolean | null) => Promise<void>;
  /** The hunger rating and the "logged everything?" answer are YESTERDAY's
   *  (the first hours after the day turns, S25 r8 TODAY-3): the rows say so. */
  eveningIsYesterday: boolean;
  /** Fast start time (Date) or null when not fasting. */
  fastStartedAt: Date | null;
  /** Omit `startedAt` to begin now; pass one to correct a running fast. */
  startFast: (startedAt?: Date) => Promise<void>;
  /** End the running fast — at `endedAt` when given (the instant the user
   *  tapped End on the Lock Screen or spoke to Siri), else now. Resolves with
   *  what `undoBreakFast` needs to put it back, or null when nothing was
   *  running (or there is no session). */
  breakFast: (endedAt?: Date) => Promise<BreakFastReceipt | null>;
  /** Reverse a `breakFast` — the Undo on Today's "Fast ended" toast. */
  undoBreakFast: (receipt: BreakFastReceipt) => Promise<void>;
  /** Consecutive logged-day streak ending today (or yesterday). */
  streak: number;
  /** Copy yesterday's food entries onto today (time-of-day preserved).
   *  Resolves with the ids of the rows copied (empty when yesterday had none). */
  /** `slot` copies one meal ("yesterday's breakfast") on a day already begun. */
  repeatYesterday: (slot?: MealSlot) => Promise<string[]>;
  /** How many food rows yesterday has — what `repeatYesterday` would copy. The
   *  button hides at 0 rather than buzzing success and doing nothing (day 1). */
  yesterdayCount: number;
  /** Meal slots yesterday had and today does not yet — what the "Copy from
   *  yesterday" chips offer once today has entries (fixed slot order). */
  yesterdaySlots: MealSlot[];
  /** What each of `yesterdaySlots` came to yesterday — exactly what copying
   *  it adds (same rows as the op), for the "Same as yesterday · 764 kcal"
   *  row (S25 r7 TL-22). */
  yesterdaySlotKcal: Partial<Record<MealSlot, number>>;
  /** The foods each of `yesterdaySlots` held yesterday (their labels, in
   *  diary order), so the one-tap chip names what it logs (S25 r21 LOGA-3). */
  yesterdaySlotNames: Partial<Record<MealSlot, string[]>>;
  /** Numbers-only progress stats for the share card (streak, logged days,
   *  weight change). */
  shareStats: ShareStats;
  /** Days toward the first measured burn, or null once measured mode is
   *  open (core `measurementProgress`). The hero footer before maintenance. */
  measurement: MeasurementProgress | null;
  /** Whether a body weight has ever been recorded, from either source —
   *  `dailyWeights` or a weight riding on a `DailyLog`. Evidence for the
   *  `first-weigh-in` milestone; see the return site for why both count. */
  hasWeighIn: boolean;
  /** Whether a photo-scanned row is visible in the window this hook already
   *  holds. Evidence for `first-scan`, and SUFFICIENT ONLY — see the return
   *  site. */
  hasPhotoScan: boolean;
  /** Whether any food row from an EARLIER day is in the window this hook
   *  holds — picks the returning-user empty-state copy. Window-bound like
   *  `hasPhotoScan` (ADR-0004), which is fine for a line of copy. */
  hasPriorLogs: boolean;
  /** When each FOOD row in the window was eaten, oldest first — what the
   *  fast sheet reads its "Log a past fast" window from (core
   *  `pastFastPrefill`, S25 LOG-1). Window-bound (ADR-0004): a two-day look
   *  back is all it needs. */
  mealTimes: Date[];
  /** Distinct days with food in the window (bounded like `hasPriorLogs`) —
   *  the tour offer stops once a user has logged a few (S25 r2 TODAY-1). */
  loggedDays: number;
  /** The days with food in the window, oldest first (core `foodDayKeys`) —
   *  the week record, the welcome-back gap and the widget ask read them
   *  (retention levers 5, 8, 9). Window-bound like `loggedDays`. */
  loggedDayKeys: string[];
  /** From the 7th logged day until measured mode opens: the average intake of
   *  the complete days so far and the weigh-in direction (core
   *  `measurementSoFar`) — NOT a maintenance estimate (ADR-0024). */
  soFar: MeasurementSoFar | null;
  /** Average intake of the logged days among the 7 before today (core
   *  `trailingKcalAverage`), or null. Today shows it beside a plan's weekly
   *  guide. The 400-row window covers a week of logging many times over. */
  kcalWeekAvg: { avg: number; days: number } | null;
  /** A weigh-in on a day before today, from either source. Evidence for
   *  `freshToday`: a first weigh-in recorded today but made earlier. */
  weighedInBeforeToday: boolean;
  /** Today's weigh-in in pounds (the daily weight, else the newest weight
   *  riding on today's rows), or null. The home-plan check-in ticks it off
   *  (S25 r15 N7). */
  todayWeightLb: number | null;
}

export function useToday(): TodayState {
  const { user, paintUid } = useAuth();
  const uid = user?.uid;
  // Listeners and writes key on `uid` — a confirmed Firebase user, nothing
  // else. The disk PAINT keys on `paintUid`, which before auth answers is the
  // session Firebase persisted on this device (`auth.tsx` states the
  // trade-off): Today renders its last-session frame under the splash instead
  // of waiting ~771 ms for `onAuthStateChanged` to even start the disk read.
  // `?? uid` for a context without the field (tests' `useAuth` mocks).
  const cacheUid = paintUid ?? uid;
  // Every read slice is cached to disk on the way in, so a cold start with no
  // signal paints the last online session instead of an empty day
  // (`offline-cache.ts`). The setters are the same ones `onSnapshot` already
  // called — the write-through is invisible from here.
  const [liveLogs, setLogs, logsFromCache] = useCachedState<DailyLog[]>(cacheUid, 'logs', []);
  const [profile, setProfile, profileFromCache] = useCachedState<Profile | null>(
    cacheUid,
    'profile',
    null,
  );
  const [presets, setPresets] = useCachedState<MealPreset[]>(cacheUid, 'presets', []);
  const [customFoods, setCustomFoods] = useCachedState<CustomFood[]>(cacheUid, 'customFoods', []);
  // "Day fully logged?" answers, every answered day (2026-10-24): an input to
  // the maintenance estimate (`complete-day.ts`), and today's entry is the
  // Today toggle's state. Cached like the logs it qualifies, so the first
  // frame computes the estimate under the same rule as the next one.
  const [dayComplete, setDayComplete] = useCachedState<Record<string, boolean>>(cacheUid, 'dayLogged', {});
  // One-entry `dateKey → value` maps since 2026-10-21 (`subscribeDayDoc`): the
  // slices stay keyed by day, so a cold start on a new morning cannot paint
  // yesterday's glasses as today's.
  const [water, setWaterMap] = useCachedState<Record<string, number>>(cacheUid, 'water', {});
  const [sleep, setSleepMap] = useCachedState<Record<string, number>>(cacheUid, 'sleep', {});
  const [sleepTimes, setSleepTimes] = useStableState<{ bedtime?: string; wakeTime?: string }>({});
  // Tagged with the day it was read for, so a rollover never shows
  // yesterday's rating as today's in the frame before the new doc answers.
  const [hungerRead, setHungerRead] = useStableState<{ dateKey: string; level: number | null } | null>(null);
  const [activity, setActivityMap] = useCachedState<Record<string, DailyActivity>>(
    cacheUid,
    'activity',
    {},
  );
  /** Rows parked on disk by an offline add, not yet in Firestore. */
  const [pending, setPending] = useState<DailyLog[]>([]);
  // Whether the profile has answered from the SERVER this session. It does not
  // gate the spinner (see below), but a per-day target record
  // (`useTargetHistory`) must never be written from a cache-only answer. The
  // weights half of the same rule is `useTargetWeights`' `authoritative`.
  const [profileServer, setProfileServer] = useState(false);
  useEffect(() => {
    setProfileServer(false);
  }, [uid]);

  // Focus-gated (not mount-gated): the tab detaches its Firestore listeners
  // when it blurs, so background tabs stop holding live onSnapshot channels
  // awake (battery/network). Re-subscribes from cache on refocus — no spinner
  // flash, because `useLedgerFeed` keys readiness to the ACCOUNT, not to the
  // subscription cycle — and no re-render either when the re-opened listeners
  // answer with what is already shown (`useCachedState`'s equality skip). The
  // `subscribe*` calls stay this hook's own (ADR-0016); only the wiring around
  // them is the feed's.
  const feed = useLedgerFeed({
    uid,
    label: 'Today',
    gate: 'focus',
    channels: () =>
      uid
        ? [
            // Every slice below honours snapshot PROVENANCE, which the feed now
            // hands each `apply` rather than leaving to eight call sites to
            // remember. Firestore runs memory-only here (RN has no IndexedDB),
            // so an offline listener fires immediately with an EMPTY result
            // carrying `fromCache: true`. Treating that as real data discarded
            // the disk hydration, wrote the empty value through — poisoning the
            // cache for the next cold start — and then clobbered whatever had
            // already been painted. Measured on Train, which took three
            // publishes to get right; this is the same defect on the screen
            // `offline-cache.ts` was actually written for.
            feedChannel({
              key: 'logs',
              // Only a SERVER answer ends the spinner on its own; the disk
              // cache and `feed.failed` below cover the offline cases.
              settles: 'server',
              open: (deliver, fail) => subscribeRecentLogs(uid, LOG_WINDOW_ROWS, deliver, fail),
              apply: setLogs,
            }),
            feedChannel<Profile | null, 'profile'>({
              key: 'profile',
              // Any answer settles it — see the `loading` note. Requiring a
              // server answer here would hang a cold-cache offline start.
              settles: 'any',
              open: (deliver) => subscribeProfile(uid, deliver),
              apply: (v: Profile | null, p) => {
                setProfile(v, p);
                if (p.authoritative) setProfileServer(true);
              },
            }),
            // The two below feed the screen but nothing waits on them, and
            // neither wires `fail` — exactly as before, because a dropped
            // presets listener must not put Today into the error state that
            // belongs to the logs channel. (Weights moved to
            // `useTargetWeights`, the day's scalars to the day feed below.)
            feedChannel({
              key: 'presets',
              settles: 'none',
              open: (deliver) => subscribePresets(uid, deliver),
              apply: setPresets,
            }),
            feedChannel({
              key: 'customFoods',
              settles: 'none',
              open: (deliver) => subscribeCustomFoods(uid, deliver),
              apply: setCustomFoods,
            }),
            // Never waited on and no `fail`, like the two above: no answers is
            // the 1,000 kcal rule alone, a correct estimate, not an error.
            feedChannel({
              key: 'dayComplete',
              settles: 'none',
              open: (deliver) => subscribeDailyLogged(uid, deliver),
              apply: setDayComplete,
            }),
          ]
        : [],
    deps: [uid],
  });
  const error = feed.error;

  // The rule lives in `today-gate.ts` — pure, dependency-free and tested there,
  // because it decides whether a user is shown someone else's calorie target.
  // Every clause is a bug that has actually happened; `isTodayLoading`'s doc
  // comment carries which, including why the profile half deliberately accepts a
  // cache-only answer where the logs half does not.
  const logsReady = feed.answered.logs || logsFromCache;
  const profileReady = feed.answered.profile || profileFromCache;
  const loading = isTodayLoading({ logsReady, profileReady, failed: feed.failed });

  // Re-read the parked queue when it changes (a park, or a flush that emptied
  // it) and whenever the account does. Cheap: one AsyncStorage read of a list
  // capped at PENDING_LOGS_MAX.
  useEffect(() => {
    if (!uid) {
      setPending([]);
      return;
    }
    let cancelled = false;
    const reload = () => {
      void pendingLogsAsRows(uid).then((rows) => {
        if (!cancelled) setPending(rows);
      });
    };
    reload();
    const off = onPendingLogsChanged(reload);
    return () => {
      cancelled = true;
      off();
    };
  }, [uid]);

  /**
   * Live rows, with anything still parked laid over the top.
   *
   * Deduped by id, live wins. A parked row carries the id its flush will write
   * to, so the moment the real document arrives the two collapse into one with
   * no flicker and no double-counted calories — which is the entire reason the
   * id is minted before the attempt (ADR-0020).
   */
  const logs = useMemo(() => {
    if (pending.length === 0) return liveLogs;
    const live = new Set(liveLogs.map((l) => l.id).filter(Boolean));
    const extra = pending.filter((p) => !live.has(p.id));
    if (extra.length === 0) return liveLogs;
    // `logs` is oldest-first by contract (the ledger seam) and every consumer
    // below relies on it, so the merge re-sorts rather than appending.
    return [...liveLogs, ...extra].sort((a, b) => a.date.getTime() - b.date.getTime());
  }, [liveLogs, pending]);

  // ADR-0030: which day "today" IS, and which day each row belongs to, both
  // come from the profile's boundary. An empty boundary is the calendar date,
  // which is every account until the Settings row is used.
  const boundary = useMemo(() => dayBoundaryOf(profile), [profile]);
  // NOT `dayKeyAt(new Date(), boundary)` inline: that only moved when something
  // re-rendered, so an app resumed the next morning kept showing yesterday as
  // "Today". `useDayKey` re-keys at the boundary instant and on foreground.
  const todayKey = useDayKey(boundary);
  // The day the evening questions are about: yesterday for the first hours
  // after the day turns (S25 r8 TODAY-3), today otherwise.
  const eveningKey = useEveningKey(boundary, todayKey);

  // Daily weights, date-bounded to what the estimator can use: from the oldest
  // row of `logs` on, plus the first and newest readings before it — the same
  // answers `dailyTargets`, `measurementProgress`, `currentWeight` and the
  // share stats got from the WHOLE collection (`weightsWindowStart` has the
  // proof). Its own listener, its own feed (ADR-0016).
  const targetWeights = useTargetWeights({ uid, cacheUid, logs, todayKey, label: 'Today' });
  const weights = targetWeights.weights;

  // TODAY's documents, one each, re-keyed when the day rolls over (2026-10-21).
  // Water, sleep and activity used to be three WHOLE-collection listeners —
  // ~700 documents each on a two-year account, converted on every focus and
  // written through to disk — for the one key this screen reads; sleep held a
  // second listener on the same night's document for its bedtime / wake time.
  // Nothing on Today reads another day of any of them (Trends owns the
  // windowed readers), so each is now a document listener on `todayKey`,
  // keyed by `useDayKey` exactly as the hunger row always was.
  useLedgerFeed({
    uid,
    label: 'Today day',
    gate: 'focus',
    channels: () =>
      uid
        ? [
            feedChannel({
              key: 'water',
              settles: 'none',
              open: (deliver) => subscribeDailyWaterDay(uid, todayKey, deliver),
              apply: setWaterMap,
            }),
            feedChannel<SleepNight, 'sleep'>({
              key: 'sleep',
              settles: 'none',
              open: (deliver) => subscribeDailySleepDay(uid, todayKey, deliver),
              apply: (night, p) => {
                setSleepMap(night.sleep, p);
                setSleepTimes(night.times);
              },
            }),
            // Health-imported steps / active energy. Read-only here — the
            // device measures these and the app never writes them back.
            feedChannel({
              key: 'activity',
              settles: 'none',
              open: (deliver) => subscribeDailyActivityDay(uid, todayKey, deliver),
              apply: setActivityMap,
            }),
            // The evening's hunger: one doc, `eveningKey`'s (yesterday's
            // until 4 AM, S25 r8 TODAY-3).
            feedChannel({
              key: 'hunger',
              settles: 'none',
              open: (deliver) => subscribeDailyHunger(uid, eveningKey, deliver),
              apply: (level: number | null) => setHungerRead({ dateKey: eveningKey, level }),
            }),
          ]
        : [],
    deps: [uid, todayKey, eveningKey],
  });
  // Finished workouts, as trained days (core `trainedDayRows`). A finish no
  // longer writes a marker row into `dailyLogs` (2026-10-15, owner bug C), so
  // the streak and the day's "trained" read the sessions themselves. Its own
  // focus-gated feed, per ADR-0016; the newest 60 cover any streak a session
  // alone could carry. NOT date-bounded to the log window (2026-10-21, weighed
  // and declined): with streak-freeze on for everyone in v1, a lifter's
  // sessions carry the streak PAST the 400-row window, and a bound there would
  // cut the streak of exactly the most engaged users. The identical
  // `useReminderSync` query shares this one's server target, so the second
  // listener costs conversion only, which `onChangedData` now does per changed
  // session rather than for all sixty.
  const [recentSessions, setRecentSessions] = useStableState<WorkoutSession[]>([]);
  useLedgerFeed({
    uid,
    label: 'Today sessions',
    gate: 'focus',
    channels: () =>
      uid
        ? [feedChannel({ key: 'sessions', settles: 'none', open: (deliver) => subscribeRecentSessions(uid, TRAINED_DAYS_SESSIONS, deliver), apply: setRecentSessions })]
        : [],
    deps: [uid],
  });
  // A paused workout past its window closes as partial here too
  // (`closeExpiredPauses`) — Today is the screen most likely to see it first.
  useEffect(() => {
    if (!uid || !recentSessions.some((s) => s.status === 'paused')) return;
    void closeExpiredPauses(uid, recentSessions, boundary);
  }, [uid, recentSessions, boundary]);
  const logsWithTraining = useMemo(() => {
    const trained = trainedDayRows(recentSessions);
    return trained.length ? [...logs, ...trained] : logs;
  }, [logs, recentSessions]);
  const summary = useMemo(
    () => summarizeDay(todayKey, logsWithTraining, weights, boundary),
    [todayKey, logsWithTraining, weights, boundary],
  );
  // `calendarToday`, not the default clock read: see `useCalendarToday`.
  const calendarToday = useCalendarToday();
  const targets = useMemo(
    () => dailyTargets(profile, logs, weights, calendarToday, dayComplete),
    [profile, logs, weights, calendarToday, dayComplete],
  );
  // The hero footer before measured mode opens: how many of the 14 logged
  // days the estimator needs are there. Null once `targets.tdee` is measured,
  // so it hands the slot to `maintenanceView` on the same render. Counted
  // over the same rows and weights the targets are — one derivation, one
  // answer (2026-09-10, retention: the daily habit).
  const measurement = useMemo(
    () => measurementProgress(targets.tdee, logs, weights),
    [targets.tdee, logs, weights],
  );
  const todayLogs = useMemo(
    () =>
      logs
        .filter((l) => dayKeyAt(l.date, boundary) === todayKey && l.calories > 0)
        .sort((a, b) => b.date.getTime() - a.date.getTime()),
    [logs, todayKey, boundary],
  );

  // Distinct recent meals for one-tap re-logging. Mirrors the PWA's
  // FitnessStore.recentEntries: walk newest-first, dedupe case-insensitively
  // by label, skip empty (weight-only / training-marker) rows and any the
  // user suppressed via `hiddenRecentLabels`. `logs` is oldest-first.
  //
  // Cap raised 5 -> 12 (2026-08-08): recents used to be one of four competing
  // sections in the add sheet, so a short list was mercy. It is now the single
  // ranked list that sheet opens on, and 5 was leaving the surface empty-looking.
  const recentEntries = useMemo(() => {
    const hidden = new Set((profile?.hiddenRecentLabels ?? []).map((l) => l.toLowerCase()));
    const seen = new Set<string>();
    const out: DailyLog[] = [];
    for (let i = logs.length - 1; i >= 0 && out.length < 12; i--) {
      const label = logs[i].mealLabel?.trim();
      if (!label) continue;
      const key = label.toLowerCase();
      if (seen.has(key) || hidden.has(key)) continue;
      seen.add(key);
      out.push(logs[i]);
    }
    return out;
  }, [logs, profile]);

  const { isPro } = useSubscription();
  const streak = useMemo(
    () =>
      computeStreak(logsWithTraining, { freezeMaxGap: isPro ? STREAK_FREEZE_MAX_GAP_PRO : 0, boundary })
        .streak,
    [logsWithTraining, isPro, boundary],
  );

  const shareStats = useMemo<ShareStats>(() => {
    const loggedDays = new Set(
      logs.filter((l) => l.calories > 0).map((l) => dayKeyAt(l.date, boundary)),
    ).size;
    const current = coreCurrentWeight(logs, weights);
    const wKeys = Object.keys(weights).sort();
    let start: number | null = wKeys.length > 0 ? weights[wKeys[0]] : null;
    if (start == null) {
      for (const l of logs) {
        if (l.weight != null) {
          start = l.weight;
          break;
        }
      }
    }
    const weightDeltaLb = start != null && current != null ? +(start - current).toFixed(1) : null;
    return { streak, loggedDays, weightDeltaLb };
  }, [logs, weights, streak, boundary]);

  // The multi-row copy is `ledger-ops.repeatYesterday` — which day counts as
  // yesterday under the user's boundary, the rebuilt timestamps and the
  // count-once-per-use event are asserted there, not through a renderer. The
  // merged `logs` (live + parked) are handed down rather than re-read, so the
  // rows copied are exactly the rows the user is looking at.
  const repeatYesterday = useCallback(
    async (slot?: MealSlot) => {
      if (!uid) return [];
      return repeatYesterdayOp(uid, logs, boundary, slot);
    },
    [uid, logs, boundary],
  );
  // Same filter as the op, so the button's presence and the copy agree.
  const { yesterdayCount, yesterdaySlots, yesterdaySlotKcal, yesterdaySlotNames } = useMemo(() => {
    const yKey = calendarDateKey(addDays(parseYmd(todayKey), -1));
    const yRows = logs.filter((l) => l.calories > 0 && dayKeyAt(l.date, boundary) === yKey);
    const todaySlots = new Set(
      logs
        .filter((l) => l.calories > 0 && dayKeyAt(l.date, boundary) === todayKey)
        .map((l) => l.mealType ?? 'other'),
    );
    const ySlots = new Set(yRows.map((l) => l.mealType ?? 'other'));
    const kcal: Partial<Record<MealSlot, number>> = {};
    const names: Partial<Record<MealSlot, string[]>> = {};
    for (const l of [...yRows].sort((a, b) => a.date.getTime() - b.date.getTime())) {
      const s = l.mealType ?? 'other';
      kcal[s] = (kcal[s] ?? 0) + l.calories;
      const label = l.mealLabel?.trim();
      if (label) names[s] = [...(names[s] ?? []), label];
    }
    return {
      yesterdayCount: yRows.length,
      yesterdaySlots: SLOT_ORDER.filter((s) => ySlots.has(s) && !todaySlots.has(s)),
      yesterdaySlotKcal: kcal,
      yesterdaySlotNames: names,
    };
  }, [logs, boundary, todayKey]);

  const mealTimes = useMemo(
    () => logs.filter((l) => !isWorkoutMarkerRow(l)).map((l) => l.date),
    [logs],
  );
  const hasPriorLogs = useMemo(
    () => logs.some((l) => l.calories > 0 && dayKeyAt(l.date, boundary) < todayKey),
    [logs, boundary, todayKey],
  );
  const loggedDayKeys = useMemo(() => foodDayKeys(logs, (at) => dayKeyAt(at, boundary)), [logs, boundary]);
  const loggedDays = loggedDayKeys.length;
  const soFar = useMemo(
    () =>
      measurementSoFar({ progress: measurement, logs, weights, todayKey, dayKeyOf: (at) => dayKeyAt(at, boundary), dayComplete }),
    [measurement, logs, weights, todayKey, boundary, dayComplete],
  );
  const kcalWeekAvg = useMemo(
    () => trailingKcalAverage(logs, (at) => dayKeyAt(at, boundary), todayKey),
    [logs, boundary, todayKey],
  );
  const weighedInBeforeToday = useMemo(
    () =>
      Object.keys(weights).some((k) => k < todayKey) ||
      logs.some((l) => l.weight != null && dayKeyAt(l.date, boundary) < todayKey),
    [weights, logs, boundary, todayKey],
  );
  const todayWeightLb = useMemo(() => {
    if (weights[todayKey] != null) return weights[todayKey];
    let lb: number | null = null;
    let at = -Infinity;
    for (const l of logs) {
      if (l.weight == null || dayKeyAt(l.date, boundary) !== todayKey) continue;
      if (l.date.getTime() > at) {
        at = l.date.getTime();
        lb = l.weight;
      }
    }
    return lb;
  }, [weights, logs, boundary, todayKey]);

  // Every logging surface's writes, shared with History so the two cannot
  // drift again (`useLogWrites`). The meal-slot default sits below even that,
  // at the ledger write.
  const writes = useLogWrites();

  const hideRecent = useCallback(
    async (label: string) => {
      const norm = label.trim().toLowerCase();
      if (!uid || !norm) return;
      const current = profile?.hiddenRecentLabels ?? [];
      if (current.includes(norm)) return;
      await setHiddenRecentLabels(uid, [...current, norm]);
    },
    [uid, profile],
  );
  // Write, then mirror to Health — one operation (`ledger-ops.writeDailyMetric`)
  // rather than the three hand-written copies these two and Body's weigh-in
  // used to be. Neither counts an analytics event, which is why neither passes
  // one.
  const setWater = useCallback(
    async (flOz: number) => {
      if (!uid) return;
      await writeDailyMetric(uid, 'water', todayKey, flOz);
    },
    [uid, todayKey],
  );
  const setSleep = useCallback(
    async (hours: number, times?: { bedtime?: string | null; wakeTime?: string | null }) => {
      if (!uid) return;
      await writeDailyMetric(uid, 'sleep', todayKey, hours);
      if (times) await updateSleepTimes(uid, todayKey, times);
    },
    [uid, todayKey],
  );
  const setHunger = useCallback(
    async (level: number) => {
      if (!uid) return;
      await setDailyHunger(uid, eveningKey, level);
    },
    [uid, eveningKey],
  );
  // Keyed by `todayKey`, the user's day under their boundary — the day the
  // diary on this screen is showing — like the hunger rating above.
  const setDayLogged = useCallback(
    async (complete: boolean | null) => {
      if (!uid) return;
      if (complete == null) await clearDailyLogged(uid, eveningKey);
      else await setDailyLogged(uid, eveningKey, complete);
    },
    [uid, eveningKey],
  );
  /**
   * Start a fast, or CORRECT the start of the one already running.
   *
   * `startedAt` is the whole of ADR-0032 decision 3's first item: the adapters
   * have always accepted it and no UI ever passed one, so a fast begun an hour
   * late could never be fixed. Writing the same field again is what a
   * correction IS — the running fast is one scalar on the profile, not a
   * document — so there is no separate update path and no second verb.
   */
  const startFast = useCallback(async (startedAt?: Date) => {
    if (uid) await startFastDoc(uid, startedAt);
  }, [uid]);
  const knownFastStart = profile?.fastStartedAt ?? null;
  const breakFast = useCallback(
    // The listener's start, so ending works offline (no read before the write).
    async (endedAt?: Date) => (uid ? breakFastDoc(uid, endedAt, knownFastStart) : null),
    [uid, knownFastStart],
  );
  const undoBreakFast = useCallback(
    async (receipt: BreakFastReceipt) => {
      if (uid) await undoBreakFastDoc(uid, receipt);
    },
    [uid],
  );

  return {
    recentSessions,
    loading,
    error,
    hasData: logsReady,
    summary,
    targets,
    /** `targets` was computed from server answers for logs, weights and the
     *  profile — the only state a per-day target record may be written from. */
    targetsAuthoritative: feed.answered.logs === true && targetWeights.authoritative && profileServer && !!profile,
    profile,
    // Exposed so Today can open a day-scoped fasting editor without deriving
    // the boundary a second time — two derivations of "which day is it" on one
    // screen is how Trends ended up keying two cards to two calendars.
    boundary,
    todayKey,
    todayLogs,
    presets,
    recentEntries,
    customFoods,
    ...writes,
    hideRecent,
    unitSystem: profile?.unitSystem === 'metric' ? 'metric' : 'us',
    water: water[todayKey] ?? 0,
    sleep: sleep[todayKey] ?? null,
    sleepTimes,
    hunger: hungerRead?.dateKey === eveningKey ? hungerRead.level : null,
    setHunger,
    dayLogged: typeof dayComplete[eveningKey] === 'boolean' ? dayComplete[eveningKey] : null,
    eveningIsYesterday: eveningKey !== todayKey,
    setDayLogged,
    activity: activity[todayKey],
    setWater,
    setSleep,
    fastStartedAt: profile?.fastStartedAt ?? null,
    startFast,
    breakFast,
    undoBreakFast,
    streak,
    repeatYesterday,
    yesterdayCount,
    yesterdaySlots,
    yesterdaySlotKcal,
    yesterdaySlotNames,
    shareStats,
    measurement,
    /**
     * Whether this account has ever recorded a body weight — the evidence for
     * the `first-weigh-in` milestone.
     *
     * Both sources count. `dailyWeights` is where the weigh-in sheet writes,
     * but a weight can also ride on a `DailyLog` (the workout-finish mirror
     * does exactly that), and a milestone that ignored the second would tell a
     * lifter who has weighed in for months that they never have.
     */
    hasWeighIn:
      Object.keys(weights).length > 0 || logs.some((l) => l.weight != null),
    /**
     * A photo-scanned row inside the window this hook already subscribes — the
     * RECOVERY half of the `first-scan` award (#109).
     *
     * The primary award happens at the write (`lib/first-scan.ts`), which is
     * where `earnedAt` can be honest. This exists for the one case that cannot
     * reach: the milestone write failing after the meal succeeded — the signal
     * dropping in the seconds between the two. It costs **nothing**: `logs` is
     * already here, and the pending overlay is already merged into it, so a
     * scan parked offline counts before it has reached Firestore.
     *
     * **Sufficient, never necessary, and that asymmetry is deliberate.**
     * `subscribeRecentLogs` is a bounded rolling window (ADR-0004 — the three
     * windows are typed and mixing them is a documented footgun), so `false`
     * means "no scan in the last `LOG_WINDOW_ROWS` rows", NOT "never scanned".
     * Reading it as a lifetime answer is exactly the mistake `meals-100` is
     * still parked on. It only ever ADDS a candidate; `newlyEarned` and the
     * write-once rule decide whether anything is recorded, and nothing here can
     * take a milestone away.
     */
    hasPhotoScan: logs.some((l) => l.source === 'photo'),
    hasPriorLogs,
    mealTimes,
    loggedDays,
    loggedDayKeys,
    soFar,
    kcalWeekAvg,
    weighedInBeforeToday,
    todayWeightLb,
  };
}
