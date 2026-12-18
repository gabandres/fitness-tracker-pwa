import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

/**
 * Per-device memory for Today's retention cards (levers 5 and 8,
 * `docs/research/retention-levers.md`), in AsyncStorage like `reminders.ts`
 * and the reminders ask — per account, because a shared phone has two diaries.
 * Nothing here reaches Firestore: these are "has this phone shown it" facts,
 * not the user's data.
 *
 * - `welcomeBack.v1.<uid>`: the lapse (its last logged day) the welcome-back
 *   card was last closed for — once per lapse.
 * - `widgetAsk.v1.<uid>`: '1' once the widget card was dismissed or opened.
 * - `retentionCard.answered.v1.<uid>`: the day a retention card was last
 *   answered, so the next one waits for another day (no two asks in a day).
 * - `measuredReady.v1.<uid>`: '1' once the "maintenance is measured" card was
 *   closed or opened, or found to be about an old measurement — once per
 *   account per device, and after that no read is made for it.
 * - `weeklyReview.v1.<uid>`: the first day of the last week whose review was
 *   closed — once per week.
 *
 * Every read failure reads as "already done": a broken read must never nag.
 */

export const welcomeBackKey = (uid: string) => `welcomeBack.v1.${uid}`;
export const widgetAskKey = (uid: string) => `widgetAsk.v1.${uid}`;
export const answeredDayKey = (uid: string) => `retentionCard.answered.v1.${uid}`;
export const measuredReadyKey = (uid: string) => `measuredReady.v1.${uid}`;
export const weeklyReviewKey = (uid: string) => `weeklyReview.v1.${uid}`;

async function put(key: string, value: string): Promise<void> {
  try {
    await AsyncStorage.setItem(key, value);
  } catch {
    // A lost write shows the card again some other day — harmless.
  }
}

const answeredListeners = new Set<(uid: string, dayKey: string) => void>();

/** Record that a retention card was answered today (any of them). Mounted
 *  cards hear it at once, so a second ask cannot follow the first on screen. */
export function noteCardAnswered(uid: string | undefined, dayKey: string): void {
  if (!uid || !dayKey) return;
  void put(answeredDayKey(uid), dayKey);
  for (const l of answeredListeners) l(uid, dayKey);
}

/** One stored string per uid: `undefined` until read, null when unset. */
function useStored(key: string | null, onError: string): [string | null | undefined, (v: string) => void] {
  const [value, setValue] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    setValue(undefined);
    if (!key) return;
    let alive = true;
    AsyncStorage.getItem(key)
      .then((v) => alive && setValue(v))
      .catch(() => alive && setValue(onError));
    return () => {
      alive = false;
    };
  }, [key, onError]);
  const write = useCallback(
    (v: string) => {
      setValue(v);
      if (key) void put(key, v);
    },
    [key],
  );
  return [value, write];
}

const UNREADABLE = '\u0000unreadable';

export interface WelcomeBackMemory {
  /** The lapse the card was last closed for; undefined until read. */
  dismissedFor: string | null | undefined;
  dismiss: (lapseKey: string) => void;
}

export function useWelcomeBackMemory(uid: string | undefined, todayKey: string): WelcomeBackMemory {
  // An unreadable value reads as "closed for every lapse": never shown.
  const [dismissedFor, write] = useStored(uid ? welcomeBackKey(uid) : null, UNREADABLE);
  const dismiss = useCallback(
    (lapseKey: string) => {
      write(lapseKey);
      noteCardAnswered(uid, todayKey);
    },
    [write, uid, todayKey],
  );
  // Unreadable stays unknown, and unknown never shows.
  return { dismissedFor: dismissedFor === UNREADABLE ? undefined : dismissedFor, dismiss };
}

export interface WidgetAskMemory {
  /** Shown and answered once; null until read. */
  seen: boolean | null;
  /** Another retention card was answered today; null until read. */
  otherAnsweredToday: boolean | null;
  /** The steps are open: the card stays until Done, though it is already
   *  stored as seen. */
  expanded: boolean;
  /** "How to add it": seen for good, the steps open. */
  expand: () => void;
  /** Dismiss or Done: seen for good, the card goes. */
  done: () => void;
}

export function useWidgetAskMemory(uid: string | undefined, todayKey: string): WidgetAskMemory {
  const [seen, writeSeen] = useStored(uid ? widgetAskKey(uid) : null, '1');
  // Unreadable reads as "answered today": wait.
  const [answeredDay, setAnsweredDay] = useStored(uid ? answeredDayKey(uid) : null, todayKey);
  useEffect(() => {
    if (!uid) return;
    const l = (u: string, day: string) => u === uid && setAnsweredDay(day);
    answeredListeners.add(l);
    return () => {
      answeredListeners.delete(l);
    };
  }, [uid, setAnsweredDay]);
  const [expanded, setExpanded] = useState(false);
  const expand = useCallback(() => {
    setExpanded(true);
    writeSeen('1');
    noteCardAnswered(uid, todayKey);
  }, [writeSeen, uid, todayKey]);
  const done = useCallback(() => {
    setExpanded(false);
    writeSeen('1');
    noteCardAnswered(uid, todayKey);
  }, [writeSeen, uid, todayKey]);
  return {
    seen: seen === undefined ? null : seen != null,
    otherAnsweredToday: answeredDay === undefined ? null : answeredDay === todayKey,
    expanded,
    expand,
    done,
  };
}

export interface MeasuredReadyMemory {
  /** Closed (or retired) for good; null until read. */
  done: boolean | null;
  /** Closed by the user (the cross or the link): counts as today's answer. */
  close: () => void;
  /** Never shown: the measurement is older than the card's window. Stored so
   *  the first-measured read is not made again; not an answer. */
  retire: () => void;
}

/** The one-time "Measured maintenance is ready" card. An unreadable value
 *  reads as done: a broken read must never show it twice. */
export function useMeasuredReadyMemory(uid: string | undefined, todayKey: string): MeasuredReadyMemory {
  const [stored, write] = useStored(uid ? measuredReadyKey(uid) : null, '1');
  const close = useCallback(() => {
    write('1');
    noteCardAnswered(uid, todayKey);
  }, [write, uid, todayKey]);
  const retire = useCallback(() => write('1'), [write]);
  return { done: stored === undefined ? null : stored != null, close, retire };
}

export interface WeeklyReviewMemory {
  /** The first day of the last week whose review was closed; undefined until
   *  read (unknown never shows). */
  reviewedWeek: string | null | undefined;
  dismiss: (weekFrom: string) => void;
}

export function useWeeklyReviewMemory(uid: string | undefined, todayKey: string): WeeklyReviewMemory {
  const [reviewedWeek, write] = useStored(uid ? weeklyReviewKey(uid) : null, UNREADABLE);
  const dismiss = useCallback(
    (weekFrom: string) => {
      write(weekFrom);
      noteCardAnswered(uid, todayKey);
    },
    [write, uid, todayKey],
  );
  return { reviewedWeek: reviewedWeek === UNREADABLE ? undefined : reviewedWeek, dismiss };
}
