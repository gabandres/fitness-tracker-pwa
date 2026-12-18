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
 *
 * Every read failure reads as "already done": a broken read must never nag.
 */

export const welcomeBackKey = (uid: string) => `welcomeBack.v1.${uid}`;
export const widgetAskKey = (uid: string) => `widgetAsk.v1.${uid}`;
export const answeredDayKey = (uid: string) => `retentionCard.answered.v1.${uid}`;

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
