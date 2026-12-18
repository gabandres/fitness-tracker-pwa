/**
 * Retention nudge planner (ADR-0015, grilled 2026-07-04). Pure decision logic:
 * given the clock, the user's meal-reminder settings, whether they've logged
 * today, and their streak, it returns the exact set of local notifications that
 * should be scheduled right now. The `expo-notifications` layer is a dumb
 * adapter that cancels everything and schedules whatever this returns — so all
 * the behavior lives here and is unit-tested without a device.
 *
 * Every nudge is a one-shot the adapter re-plans on each log and app open, so
 * any of them can be omitted the moment it stops being true. Meal windows were
 * **daily-repeating** until 2026-10-08, on the bet that a tail-timed nudge
 * would "rarely fire after you already did" — but a repeating OS notification
 * cannot skip a day, and the owner kept being told to log a breakfast they had
 * logged. They are now one-shots for today and the next
 * {@link MEAL_REMINDER_HORIZON_DAYS} days, and today's is dropped once that
 * meal is logged ({@link ReminderInput.mealsLoggedToday}). The cost: someone
 * who never opens the app again hears the meal nudges for two weeks, not
 * forever — the lapsed nudges below already cap what a lapsed user should
 * hear from us at a week. The streak-at-risk nudge works the same way — a
 * one-shot for *today* omitted (the adapter cancels it) once you've logged.
 */

export type MealKey = 'breakfast' | 'lunch' | 'dinner';

export interface MealReminder {
  enabled: boolean;
  /** Local wall-clock fire time (already tail-timed for its window). */
  hour: number;
  minute: number;
}

export type MealReminderSettings = Record<MealKey, MealReminder>;

/** Grilled defaults: breakfast off (habitual), lunch + dinner on, tail-timed
 *  so the nudge lands after you'd normally have logged that meal. */
export const DEFAULT_MEAL_REMINDERS: MealReminderSettings = {
  breakfast: { enabled: false, hour: 9, minute: 30 },
  lunch: { enabled: true, hour: 13, minute: 30 },
  dinner: { enabled: true, hour: 20, minute: 0 },
};

/**
 * How many days AFTER today the meal windows are scheduled. Re-armed on every
 * app open, so this only bounds a user who stops opening the app. Sized under
 * iOS's 64-pending-notification cap: 3 meals × 15 days = 45, plus streak,
 * weigh-in, two lapsed, tape and the rest timer = 51.
 */
export const MEAL_REMINDER_HORIZON_DAYS = 14;

/** Streak-at-risk fires at 8:30pm, only for a streak worth protecting. */
export const STREAK_RISK_HOUR = 20;
export const STREAK_RISK_MINUTE = 30;
export const STREAK_RISK_MIN_STREAK = 3;

export const MEAL_TITLE_KEY = 'reminder.mealTitle';
export const MEAL_BODY_KEY: Record<MealKey, string> = {
  breakfast: 'reminder.breakfastBody',
  lunch: 'reminder.lunchBody',
  dinner: 'reminder.dinnerBody',
};
export const STREAK_TITLE_KEY = 'reminder.streakTitle';
export const STREAK_BODY_KEY = 'reminder.streakBody';

/** Weigh-in nudge: a smart, data-driven reminder to step on the scale when it's
 *  been a while. Keeps measured-mode TDEE + the recalibration digest reliable
 *  (both need recent weigh-ins) — the retention loop that ties back to Adaptive
 *  TDEE. Fires in the morning, one-shot for today, only when overdue. */
export const WEIGH_IN_HOUR = 8;
export const WEIGH_IN_MINUTE = 0;
export const WEIGH_IN_MIN_DAYS = 7;
export const WEIGH_IN_TITLE_KEY = 'reminder.weighInTitle';
export const WEIGH_IN_BODY_KEY = 'reminder.weighInBody';

/**
 * Lapsed-user nudges (retention plan, `STATUS.md` §3, 2026-09-02). Two
 * one-shots anchored on the LAST FOOD LOG — day +3 and day +7 — each omitted
 * the moment a log lands, because the adapter re-plans on every log and
 * cancels everything first. No server, no push token, no scheduler job: the
 * lapsed nudge is the same "smart" kind as streak-at-risk.
 *
 * Why these two days: D1→D7 is where this product loses most signups
 * (D1 20% → D7 8%, `config/retention` read 2026-09-02), and the day-1 email
 * already covers the first 24 h. A nudge later than a week is spam to
 * someone who has decided; the meal-window dailies keep running for them
 * regardless and that is already the ceiling of what a lapsed user should
 * hear from us.
 *
 * Anchor rule: a user who has been away ≥ {@link LAPSED_DAYS} days (or never
 * logged, or whose last log is outside the recent-logs window) is re-anchored
 * on *today* — they just opened the app, and a nudge relative to a log
 * weeks ago would fire in the past and reach nobody.
 *
 * Copy is deliberately not a streak or a guilt line (`UX_AUDIT.md` §S12).
 */
export const LAPSED_HOUR = 18;
export const LAPSED_MINUTE = 0;
export const LAPSED_DAYS = [3, 7] as const;
export type LapsedDay = (typeof LAPSED_DAYS)[number];
export const LAPSED_TITLE_KEY: Record<LapsedDay, string> = {
  3: 'reminder.lapsed3Title',
  7: 'reminder.lapsed7Title',
};
export const LAPSED_BODY_KEY: Record<LapsedDay, string> = {
  3: 'reminder.lapsed3Body',
  7: 'reminder.lapsed7Body',
};

export type ReminderPlan =
  | {
      id: `lapsed-${LapsedDay}`;
      kind: 'date';
      /** Absolute local time to fire once. */
      fireAt: Date;
      titleKey: string;
      bodyKey: string;
      /** Days since the anchoring log at fire time (3 or 7). */
      bodyParams: { n: number };
    }
  | {
      id: `meal-${MealKey}`;
      kind: 'dates';
      /** One-shot local times, ascending: today's (unless logged or passed)
       *  then one per day for {@link MEAL_REMINDER_HORIZON_DAYS} days. */
      fireAts: Date[];
      titleKey: string;
      bodyKey: string;
    }
  | {
      id: 'streak-risk';
      kind: 'date';
      /** Absolute local time to fire once. */
      fireAt: Date;
      titleKey: string;
      bodyKey: string;
      /** Interpolation for the body copy ("your 6-day streak…"). */
      bodyParams: { n: number };
    }
  | {
      id: 'weigh-in';
      kind: 'date';
      /** Absolute local time to fire once. */
      fireAt: Date;
      titleKey: string;
      bodyKey: string;
      /** Interpolation for the body copy ("it's been 9 days…"). */
      bodyParams: { n: number };
    };

export interface ReminderInput {
  now: Date;
  meals: MealReminderSettings;
  /** Has the user logged anything today? (Streak survives on any log.) */
  loggedToday: boolean;
  /** Meal windows already logged on today's CALENDAR date — today's nudge for
   *  each is omitted. Omitted means none. */
  mealsLoggedToday?: readonly MealKey[];
  /** Current consecutive-day logging streak. */
  streak: number;
  /** Whole days since the last recorded weigh-in, or null when never weighed /
   *  unknown. Drives the smart weigh-in nudge; omit to disable it. */
  daysSinceWeighIn?: number | null;
  /** Whole days since the newest FOOD log (0 = today), or null when there is
   *  none in the recent window. Drives the lapsed nudges; omit to disable. */
  daysSinceLastLog?: number | null;
  /**
   * The user is holding weight rather than moving it (`isMaintaining` in
   * ./maintenance-mode). Quieter plan: no streak-at-risk nudge — a streak is
   * deficit-era pressure — and only the day-7 lapsed nudge, never the day-3.
   * Meal windows and the weigh-in nudge are unchanged; the trend is the one
   * number that still matters. Omitted means the full plan, as before.
   */
  maintaining?: boolean;
}

/** The lapsed nudges a maintaining user gets: the week mark only. */
export const MAINTENANCE_LAPSED_DAYS: readonly LapsedDay[] = [7];

const MEAL_ORDER: MealKey[] = ['breakfast', 'lunch', 'dinner'];

/**
 * The full set of notifications that should be scheduled given the current
 * state. Call on app-foreground and after every log; the adapter cancels all
 * previously-scheduled nudges and (re)schedules exactly this list.
 */
export function planReminders(
  { now, meals, loggedToday, mealsLoggedToday = [], streak, daysSinceWeighIn, daysSinceLastLog, maintaining }: ReminderInput,
): ReminderPlan[] {
  const plans: ReminderPlan[] = [];

  for (const key of MEAL_ORDER) {
    const m = meals[key];
    if (m?.enabled) {
      const fireAts: Date[] = [];
      // Day 0 is today: skipped once the meal is logged or its time has passed.
      for (let day = mealsLoggedToday.includes(key) ? 1 : 0; day <= MEAL_REMINDER_HORIZON_DAYS; day++) {
        const fireAt = atToday(now, m.hour, m.minute);
        fireAt.setDate(fireAt.getDate() + day);
        if (fireAt.getTime() > now.getTime()) fireAts.push(fireAt);
      }
      plans.push({
        id: `meal-${key}`,
        kind: 'dates',
        fireAts,
        titleKey: MEAL_TITLE_KEY,
        bodyKey: MEAL_BODY_KEY[key],
      });
    }
  }

  // Streak-at-risk: only when there's a streak worth protecting, today is still
  // unlogged, and tonight's fire time hasn't already passed (can't schedule the
  // past — tomorrow's app-open will re-arm it).
  if (!maintaining && streak >= STREAK_RISK_MIN_STREAK && !loggedToday) {
    const fireAt = atToday(now, STREAK_RISK_HOUR, STREAK_RISK_MINUTE);
    if (fireAt.getTime() > now.getTime()) {
      plans.push({
        id: 'streak-risk',
        kind: 'date',
        fireAt,
        titleKey: STREAK_TITLE_KEY,
        bodyKey: STREAK_BODY_KEY,
        bodyParams: { n: streak },
      });
    }
  }

  // Weigh-in nudge: overdue by WEIGH_IN_MIN_DAYS+ and this morning's slot hasn't
  // passed. Re-armed each app-open, so a missed morning simply rolls to the next.
  if (daysSinceWeighIn != null && daysSinceWeighIn >= WEIGH_IN_MIN_DAYS) {
    const fireAt = atToday(now, WEIGH_IN_HOUR, WEIGH_IN_MINUTE);
    if (fireAt.getTime() > now.getTime()) {
      plans.push({
        id: 'weigh-in',
        kind: 'date',
        fireAt,
        titleKey: WEIGH_IN_TITLE_KEY,
        bodyKey: WEIGH_IN_BODY_KEY,
        bodyParams: { n: daysSinceWeighIn },
      });
    }
  }

  // Lapsed nudges: +3 and +7 days after the last food log, at 6pm local.
  // `undefined` means the caller opted out (a frontend that does not track
  // logs); `null` means "no log in the window", which is the re-anchor case.
  if (daysSinceLastLog !== undefined) {
    const longest = LAPSED_DAYS[LAPSED_DAYS.length - 1];
    const anchorDaysAgo =
      daysSinceLastLog == null || daysSinceLastLog >= longest || daysSinceLastLog < 0
        ? 0
        : Math.floor(daysSinceLastLog);
    for (const n of maintaining ? MAINTENANCE_LAPSED_DAYS : LAPSED_DAYS) {
      const fireAt = atToday(now, LAPSED_HOUR, LAPSED_MINUTE);
      fireAt.setDate(fireAt.getDate() + (n - anchorDaysAgo));
      if (fireAt.getTime() > now.getTime()) {
        plans.push({
          id: `lapsed-${n}`,
          kind: 'date',
          fireAt,
          titleKey: LAPSED_TITLE_KEY[n],
          bodyKey: LAPSED_BODY_KEY[n],
          bodyParams: { n },
        });
      }
    }
  }

  return plans;
}

/** A Date at today's (local) hour:minute, derived from `now`. */
function atToday(now: Date, hour: number, minute: number): Date {
  const d = new Date(now);
  d.setHours(hour, minute, 0, 0);
  return d;
}

/** Fallback evening hour when a device has no stored preference at all. */
export const DEFAULT_REMINDER_HOUR = 20;

function isMealSettings(x: unknown): x is MealReminderSettings {
  if (typeof x !== 'object' || x === null) return false;
  const o = x as Record<string, unknown>;
  return MEAL_ORDER.every((k) => {
    const m = o[k] as Record<string, unknown> | undefined;
    return (
      typeof m === 'object' &&
      m !== null &&
      typeof m['enabled'] === 'boolean' &&
      typeof m['hour'] === 'number' &&
      Number.isFinite(m['hour']) &&
      typeof m['minute'] === 'number' &&
      Number.isFinite(m['minute'])
    );
  });
}

/**
 * Decide the per-meal schedule from what a device has on disk. Pure, so the
 * upgrade path is testable without a device — the frontend adapter just hands
 * over the two raw stored values.
 *
 * **Why the legacy branch matters.** 1.0 stored a single `reminder.hour` and
 * the adapter pinned it to dinner while silently applying
 * {@link DEFAULT_MEAL_REMINDERS} for breakfast and lunch. So an upgrading user
 * is *already* receiving a 1:30pm lunch nudge that had no off switch in the UI.
 * Reconstructing that exact schedule — rather than resetting to defaults —
 * means nobody's notifications change on upgrade; what changes is that all
 * three windows become visible and editable.
 *
 * @param storedJson  the saved per-meal blob, or null before the first save
 * @param legacyHour  the 1.0 single-hour value, or null if never set
 */
export function resolveMealReminders(
  storedJson: string | null | undefined,
  legacyHour: number | null | undefined,
): MealReminderSettings {
  if (storedJson) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(storedJson);
    } catch {
      parsed = null;
    }
    // A corrupt blob falls back to defaults rather than throwing — losing a
    // custom reminder time is recoverable; a settings screen that crashes on
    // open is not.
    if (isMealSettings(parsed)) return parsed;
    return DEFAULT_MEAL_REMINDERS;
  }

  const hour =
    typeof legacyHour === 'number' && Number.isFinite(legacyHour) && legacyHour >= 0 && legacyHour <= 23
      ? legacyHour
      : DEFAULT_REMINDER_HOUR;
  return { ...DEFAULT_MEAL_REMINDERS, dinner: { enabled: true, hour, minute: 0 } };
}

// ─── Defaults from the meals a user just logged (retention lever 3) ───

/** Minutes after a logged meal its reminder lands: the defaults are
 *  tail-timed the same way (lunch 13:30 for a ~13:00 lunch). */
export const LOGGED_MEAL_TAIL_MIN = 30;

function sameMeal(a: MealReminder, b: MealReminder): boolean {
  return a.enabled === b.enabled && a.hour === b.hour && a.minute === b.minute;
}

/** Whether the schedule is still exactly {@link DEFAULT_MEAL_REMINDERS} —
 *  nobody has set a time of their own. */
export function isDefaultMealReminders(meals: MealReminderSettings): boolean {
  return MEAL_ORDER.every((k) => !!meals?.[k] && sameMeal(meals[k], DEFAULT_MEAL_REMINDERS[k]));
}

/** The reminder time for a meal eaten at `at`: {@link LOGGED_MEAL_TAIL_MIN}
 *  later, rounded up to the quarter hour, never past 23:45. */
export function tailTimeFor(at: Date): { hour: number; minute: number } {
  const mins = Math.min(23 * 60 + 45, Math.ceil((at.getHours() * 60 + at.getMinutes() + LOGGED_MEAL_TAIL_MIN) / 15) * 15);
  return { hour: Math.floor(mins / 60), minute: mins % 60 };
}

/** Hours (local, [from, to)) a logged meal's own time is believed in. A row
 *  outside them — a copy filed at 00:05, a breakfast logged at night — keeps
 *  the meal's default time instead of a nudge at an hour nobody eats it. */
export const MEAL_TIME_WINDOWS: Record<MealKey, readonly [number, number]> = {
  breakfast: [4, 11],
  lunch: [10, 16],
  dinner: [16, 23],
};

/** The reminder time a meal logged at `at` gets: its tail time when `at` is
 *  inside the meal's window, else the meal's default time. */
export function reminderTimeFor(meal: MealKey, at: Date): { hour: number; minute: number } {
  const [from, to] = MEAL_TIME_WINDOWS[meal];
  const h = at.getHours();
  if (h < from || h >= to) return { hour: DEFAULT_MEAL_REMINDERS[meal].hour, minute: DEFAULT_MEAL_REMINDERS[meal].minute };
  return tailTimeFor(at);
}

/**
 * The meal the reminder ask names ("Want a nudge at lunch tomorrow?"): the
 * breakfast / lunch / dinner row logged LAST among `logged`, or null when none
 * of them is one of those three (a snack alone asks generically).
 */
export function askedMeal(
  logged: ReadonlyArray<{ date: Date; mealType?: string | null }>,
): { meal: MealKey; at: Date } | null {
  let best: { meal: MealKey; at: Date } | null = null;
  for (const l of logged) {
    const m = l.mealType as MealKey | undefined;
    if (!m || !MEAL_ORDER.includes(m)) continue;
    if (!best || l.date.getTime() > best.at.getTime()) best = { meal: m, at: l.date };
  }
  return best;
}

/**
 * The schedule a "yes" on the reminder ask turns on: the meals the user
 * logged today, each at its own time plus the tail; the meals they did not log
 * stay off (the ask named what they ate, not three nudges a day).
 *
 * A schedule someone already set in Settings is THEIRS and comes back as is;
 * so does the default when none of today's rows is a breakfast, lunch or
 * dinner — there is no time of theirs to use. The latest row per meal wins.
 */
export function mealRemindersFromLogs(
  current: MealReminderSettings,
  logged: ReadonlyArray<{ date: Date; mealType?: string | null }>,
): MealReminderSettings {
  if (!isDefaultMealReminders(current)) return current;
  const last: Partial<Record<MealKey, Date>> = {};
  for (const l of logged) {
    const m = l.mealType as MealKey | undefined;
    if (!m || !MEAL_ORDER.includes(m)) continue;
    if (!last[m] || l.date.getTime() > last[m]!.getTime()) last[m] = l.date;
  }
  if (MEAL_ORDER.every((k) => !last[k])) return current;
  const out = {} as MealReminderSettings;
  for (const k of MEAL_ORDER) {
    const at = last[k];
    out[k] = at ? { enabled: true, ...reminderTimeFor(k, at) } : { ...DEFAULT_MEAL_REMINDERS[k], enabled: false };
  }
  return out;
}

// ─── Weekly tape reminder (ADR-0043) ────────────────────────────

export const TAPE_TITLE_KEY = 'reminder.tapeTitle';
export const TAPE_BODY_KEY = 'reminder.tapeBody';
/** Women's Navy set adds the hip (and measures the waist at its narrowest). */
export const TAPE_BODY_HIP_KEY = 'reminder.tapeBodyHip';
/** Morning, before eating — the protocol the composition estimate assumes. */
export const TAPE_HOUR = 7;
export const TAPE_MINUTE = 0;

/**
 * The weekly tape reminder's schedule. `weekday` follows expo-notifications'
 * WEEKLY trigger: 1 = Sunday … 7 = Saturday.
 */
export interface TapeReminderSetting {
  weekday: number;
  hour: number;
  minute: number;
  /** Fixed when the reminder is turned on, from the profile's sex. Absent on
   *  settings stored before 2026-10-04, which read as false. */
  hip?: boolean;
}

/**
 * Deliberately NOT a member of {@link ReminderPlan}: that list is rebuilt from
 * scratch on every sync and gated on the meal-reminder master switch, and a
 * tape reminder the user turned on from the Trends card must survive both.
 * The adapter schedules it under a fixed identifier instead.
 */
export interface TapeReminderPlan {
  id: 'tape';
  kind: 'weekly';
  weekday: number;
  hour: number;
  minute: number;
  titleKey: string;
  bodyKey: string;
}

/**
 * The default schedule: the SAME weekday as the last tape (so the series stays
 * evenly spaced — a regression over tapes bunched at one end is a worse
 * regression), else today's weekday; 07:00, before breakfast.
 */
export function defaultTapeReminder(lastTape: Date | null, now: Date, hip = false): TapeReminderSetting {
  return { weekday: (lastTape ?? now).getDay() + 1, hour: TAPE_HOUR, minute: TAPE_MINUTE, ...(hip ? { hip: true } : {}) };
}

/** The plan for a setting, or null when it is off or malformed. */
export function planTapeReminder(setting: TapeReminderSetting | null | undefined): TapeReminderPlan | null {
  if (!setting) return null;
  const { weekday, hour, minute } = setting;
  const okInt = (v: number, lo: number, hi: number) => Number.isInteger(v) && v >= lo && v <= hi;
  if (!okInt(weekday, 1, 7) || !okInt(hour, 0, 23) || !okInt(minute, 0, 59)) return null;
  const bodyKey = setting.hip === true ? TAPE_BODY_HIP_KEY : TAPE_BODY_KEY;
  return { id: 'tape', kind: 'weekly', weekday, hour, minute, titleKey: TAPE_TITLE_KEY, bodyKey };
}
