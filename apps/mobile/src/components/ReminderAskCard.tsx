import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { Touchable } from '@/components/Touchable';
import { useLocale, useT } from '@/i18n';
import * as haptics from '@/lib/haptics';
import { getReminderSettings, setMealReminders, setRemindersEnabled } from '@/lib/reminders';
import { reminderAskOpen } from '@/lib/today-gate';
import { noteCardAnswered } from '@/lib/retention-cards';
import { formatTime } from '@/lib/date-format';
import { askedMeal, mealRemindersFromLogs, reminderTimeFor, type MealKey } from '@macrolog/core';
import { useThemedStyles, type Theme } from '@/lib/theme-context';
import { font, radius, space, TARGET } from '@/theme';

/**
 * "Want a nudge at meal times?" on Today (2026-11-19).
 *
 * The ask used to be an onboarding step, before the user had logged anything —
 * and 0 of 43 accounts said yes there. It now waits until there is at least
 * one entry. Since 2026-12-17 (retention lever 3) it names the meal just
 * logged and a yes turns reminders on at THOSE times; a first "Not now" is
 * asked once more on a later day from the 3rd logged day, a second is final
 * (`reminderAskOpen`, per account per device, `reminderAsk.v1.<uid>`). Whether it may claim the screen is
 * `wantsReminderAsk` (`lib/today-gate.ts`); whether it GETS the screen is
 * `useTodayNudge`, where it ranks last.
 *
 * "Turn on reminders" runs the exact path onboarding's reminders step ran:
 * `setRemindersEnabled(true)` — which is where the OS permission prompt is
 * raised, so the system dialog appears only after this in-app yes, and where
 * `reminders_on` is counted. The caller re-plans the schedule after a yes
 * (`onEnabled`), because Today's `useReminderSync` only re-plans when its
 * inputs move and the master switch is not one of them.
 */

export function reminderAskKey(uid: string): string {
  return `reminderAsk.v1.${uid}`;
}

export type ReminderAskPhase = 'ask' | 'denied';

/** What the card needs to know about the account's logging. */
export interface ReminderAskContext {
  /** Distinct days with food (the re-ask waits for the 3rd). */
  loggedDays: number;
  todayKey: string;
  /** Today's food rows: the meal the card names, and the times a yes
   *  turns on (core `mealRemindersFromLogs`). */
  todayMeals: ReadonlyArray<{ date: Date; mealType?: string | null }>;
}

export interface ReminderAsk {
  /** Meal reminders are on — null until the device read lands. */
  remindersOn: boolean | null;
  /** The ask is NOT open (answered for good, or a "Not now" still waiting
   *  out its re-ask) — null until read. Stays false while the card is
   *  showing its "denied" line, even though the answer is already stored,
   *  so the line is not yanked away mid-read. */
  answered: boolean | null;
  phase: ReminderAskPhase;
  busy: boolean;
  /** The meal the card names and when it was logged, or null (generic). */
  meal: { meal: MealKey; at: Date } | null;
  /** Yes: the onboarding enable path. `onEnabled` runs after an OS yes. */
  enable: (onEnabled?: () => void) => Promise<void>;
  notNow: () => void;
  /** Close the card after the denied line. */
  close: () => void;
}

/** Store the answer. Never throws: a failed write asks again some other day,
 *  which is harmless. */
async function storeAnswer(uid: string, value: string): Promise<void> {
  try {
    await AsyncStorage.setItem(reminderAskKey(uid), value);
  } catch {
    // see above
  }
}

const NO_MEALS: ReminderAskContext['todayMeals'] = [];

export function useReminderAsk(uid: string | undefined, ctx?: ReminderAskContext): ReminderAsk {
  const loggedDays = ctx?.loggedDays ?? 0;
  const todayKey = ctx?.todayKey ?? '';
  const todayMeals = ctx?.todayMeals ?? NO_MEALS;
  const [remindersOn, setRemindersOn] = useState<boolean | null>(null);
  // `undefined` until read; null = nothing stored.
  const [stored, setStored] = useState<string | null | undefined>(undefined);
  // Answered on screen this session: the card goes at once, whatever the
  // stored value now says about a later day.
  const [closed, setClosed] = useState(false);
  const [phase, setPhase] = useState<ReminderAskPhase>('ask');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setStored(undefined);
    setClosed(false);
    setPhase('ask');
    if (!uid) return;
    let alive = true;
    AsyncStorage.getItem(reminderAskKey(uid))
      .then((v) => alive && setStored(v))
      // Unreadable: treat as answered — never nag on a broken read.
      .catch(() => alive && setStored('1'));
    return () => {
      alive = false;
    };
  }, [uid]);

  // Re-read on every focus: the switch can be turned on in Settings, and the
  // card must not then ask for something that is already on.
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      getReminderSettings()
        .then((r) => alive && setRemindersOn(r.enabled))
        .catch(() => alive && setRemindersOn(null));
      return () => {
        alive = false;
      };
    }, []),
  );

  const open = reminderAskOpen({ stored, loggedDays, todayKey });
  const answered = closed ? true : open == null ? null : !open;
  const meal = askedMeal(todayMeals);

  const enable = useCallback(
    async (onEnabled?: () => void) => {
      if (!uid || busy) return;
      setBusy(true);
      let granted = false;
      try {
        // The times they just logged, before the switch: a yes is a yes to
        // THAT ("a nudge at lunch tomorrow"). A schedule set in Settings is
        // kept (core `mealRemindersFromLogs`).
        const current = await getReminderSettings();
        await setMealReminders(mealRemindersFromLogs(current.meals, todayMeals));
      } catch {
        // The defaults stay — still a working schedule.
      }
      try {
        granted = await setRemindersEnabled(true);
      } catch {
        // A failing prompt reads as "not granted" — the honest fallback.
      }
      await storeAnswer(uid, '1');
      setStored('1');
      noteCardAnswered(uid, todayKey);
      setBusy(false);
      if (granted) {
        haptics.success();
        setRemindersOn(true);
        setClosed(true);
        onEnabled?.();
      } else {
        setPhase('denied');
      }
    },
    [uid, busy, todayMeals, todayKey],
  );

  // The first "Not now" waits for a later day (`reminderAskOpen`); the second
  // is final. Neither ever reaches the OS prompt.
  const notNow = useCallback(() => {
    if (!uid) return;
    haptics.tap();
    const value = stored == null && todayKey ? `later:${todayKey}` : '1';
    void storeAnswer(uid, value);
    setStored(value);
    noteCardAnswered(uid, todayKey);
    setClosed(true);
  }, [uid, stored, todayKey]);

  const close = useCallback(() => {
    haptics.tap();
    setClosed(true);
  }, []);

  // While the denied line shows, `answered` stays false (see the type).
  return { remindersOn, answered: phase === 'denied' && !closed ? false : answered, phase, busy, meal, enable, notNow, close };
}

export function ReminderAskCard({
  ask,
  suppressed = false,
  onEnabled,
}: {
  ask: ReminderAsk;
  suppressed?: boolean;
  onEnabled?: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createStyles);
  if (suppressed) return null;
  // Named for the meal just logged ("Want a nudge at lunch tomorrow?"), at
  // the time a yes will use; generic when today holds no main meal.
  const m = ask.meal;
  const tail = m ? reminderTimeFor(m.meal, m.at) : null;
  const when = tail ? formatTime(new Date(2000, 0, 1, tail.hour, tail.minute), locale) : '';
  const title = m ? t('reminderAsk.titleMeal', { meal: t(MEAL_WORD[m.meal]) }) : t('reminderAsk.title');
  const body = m ? t('reminderAsk.bodyMeal', { time: when }) : t('reminderAsk.body');

  if (ask.phase === 'denied') {
    return (
      <View style={styles.card} testID="reminder-ask-card" accessibilityLiveRegion="polite">
        <Text style={styles.title} accessibilityRole="header">
          {title}
        </Text>
        <Text style={styles.body} accessibilityRole="alert" testID="reminder-ask-denied">
          {t('reminderAsk.denied')}
        </Text>
        <View style={styles.actions}>
          <Touchable
            style={styles.secondary}
            onPress={() => {
              haptics.tap();
              void Linking.openSettings();
            }}
            accessibilityRole="button"
            accessibilityLabel={t('scan.openSettings')}
            testID="reminder-ask-open-settings"
          >
            <Text style={styles.secondaryText}>{t('scan.openSettings')}</Text>
          </Touchable>
          <Touchable
            style={styles.textBtn}
            onPress={ask.close}
            accessibilityRole="button"
            accessibilityLabel={t('common.done')}
            testID="reminder-ask-close"
          >
            <Text style={styles.textBtnText}>{t('common.done')}</Text>
          </Touchable>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.card} testID="reminder-ask-card">
      <Text style={styles.title} accessibilityRole="header" testID="reminder-ask-title">
        {title}
      </Text>
      <Text style={styles.body} testID="reminder-ask-body">{body}</Text>
      <View style={styles.actions}>
        {/* Secondary (outlined): Today's one filled button is the + button. */}
        <Touchable
          style={[styles.secondary, ask.busy && styles.busy]}
          disabled={ask.busy}
          onPress={() => {
            haptics.tap();
            void ask.enable(onEnabled);
          }}
          accessibilityRole="button"
          accessibilityLabel={t('reminderAsk.on')}
          accessibilityState={{ disabled: ask.busy, busy: ask.busy }}
          testID="reminder-ask-on"
        >
          <Text style={styles.secondaryText}>{t('reminderAsk.on')}</Text>
        </Touchable>
        <Touchable
          style={styles.textBtn}
          disabled={ask.busy}
          onPress={ask.notNow}
          accessibilityRole="button"
          accessibilityLabel={t('reminderAsk.notNow')}
          testID="reminder-ask-not-now"
        >
          <Text style={styles.textBtnText}>{t('reminderAsk.notNow')}</Text>
        </Touchable>
      </View>
    </View>
  );
}

const MEAL_WORD: Record<MealKey, 'meal.breakfast' | 'meal.lunch' | 'meal.dinner'> = {
  breakfast: 'meal.breakfast',
  lunch: 'meal.lunch',
  dinner: 'meal.dinner',
};

// The Today card shape (`TargetChangeNotice`'s secondary button), so it reads
// as the same system.
const createStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.card,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.line,
      paddingHorizontal: space.lg,
      paddingVertical: space.md,
      gap: space.xs,
    },
    title: { fontSize: font.body, color: colors.ink, fontWeight: '800' },
    body: { fontSize: font.small, color: colors.muted, lineHeight: 20 },
    actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm, marginTop: space.sm },
    secondary: {
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.lineStrong,
      paddingHorizontal: space.lg,
      minHeight: TARGET,
      justifyContent: 'center',
    },
    secondaryText: { fontSize: font.small, fontWeight: '700', color: colors.ink },
    busy: { opacity: 0.5 },
    textBtn: { minHeight: TARGET, paddingHorizontal: space.sm, justifyContent: 'center' },
    textBtnText: { fontSize: font.small, fontWeight: '700', color: colors.muted },
  });
