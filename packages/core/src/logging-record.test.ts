import { describe, expect, it } from 'vitest';
import {
  daysLoggedThisWeek,
  foodDayKeys,
  measurementSoFar,
  missedDaysBeforeToday,
  SO_FAR_MIN_DAYS,
  weekStartKey,
} from './logging-record';
import type { MeasurementProgress } from './measurement-progress';
import { calendarDateKey } from './date';
import { MIDNIGHT, dayKeyAt } from './day-boundary';
import {
  askedMeal,
  DEFAULT_MEAL_REMINDERS,
  isDefaultMealReminders,
  mealRemindersFromLogs,
  reminderTimeFor,
  tailTimeFor,
} from './reminder-plan';

const keyOf = (d: Date) => dayKeyAt(d, MIDNIGHT);
const at = (key: string, hh = 12, mm = 0) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, hh, mm);
};

function progress(loggedDays: number): MeasurementProgress {
  return {
    loggedDays,
    neededDays: 14,
    daysToGo: 14 - loggedDays,
    weighIns: 0,
    neededWeighIns: 2,
    weighInsToGo: 2,
    fraction: loggedDays / 14,
    notEnoughCompleteDays: false,
  };
}

describe('foodDayKeys', () => {
  it('distinct food days, oldest first; 0-kcal rows are not food', () => {
    const logs = [
      { date: at('2026-12-16', 8), calories: 300 },
      { date: at('2026-12-14', 8), calories: 200 },
      { date: at('2026-12-16', 13), calories: 500 },
      { date: at('2026-12-15', 9), calories: 0 },
    ];
    expect(foodDayKeys(logs, keyOf)).toEqual(['2026-12-14', '2026-12-16']);
  });
});

describe('daysLoggedThisWeek — a record that resets each week', () => {
  // 2026-12-17 is a Thursday.
  it('Monday-first week: counts Mon..today, ignores last week and the future', () => {
    expect(weekStartKey('2026-12-17', 1)).toBe('2026-12-14');
    const keys = ['2026-12-12', '2026-12-13', '2026-12-14', '2026-12-16', '2026-12-17', '2026-12-18'];
    expect(daysLoggedThisWeek(keys, '2026-12-17', 1)).toBe(3);
  });

  it('Sunday-first week starts the day before', () => {
    expect(weekStartKey('2026-12-17', 0)).toBe('2026-12-13');
    expect(daysLoggedThisWeek(['2026-12-13', '2026-12-14'], '2026-12-17', 0)).toBe(2);
  });

  it('a new week starts at 0 — nothing carried, nothing lost', () => {
    expect(daysLoggedThisWeek(['2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'], '2026-12-21', 1)).toBe(0);
  });

  it('one missed day does not reset the count', () => {
    expect(daysLoggedThisWeek(['2026-12-14', '2026-12-16', '2026-12-17'], '2026-12-17', 1)).toBe(3);
  });

  it('duplicates count once', () => {
    expect(daysLoggedThisWeek(['2026-12-17', '2026-12-17'], '2026-12-17', 1)).toBe(1);
  });
});

describe('missedDaysBeforeToday', () => {
  it('null when nothing before today was logged (today alone is not a lapse)', () => {
    expect(missedDaysBeforeToday([], '2026-12-17')).toBeNull();
    expect(missedDaysBeforeToday(['2026-12-17'], '2026-12-17')).toBeNull();
  });

  it('yesterday → 0; Friday to Tuesday → 3 whole days missed', () => {
    expect(missedDaysBeforeToday(['2026-12-16'], '2026-12-17')).toBe(0);
    expect(missedDaysBeforeToday(['2026-12-01', '2026-12-11'], '2026-12-15')).toBe(3);
  });

  it('counts calendar days across a DST change', () => {
    expect(missedDaysBeforeToday(['2026-03-06'], '2026-03-10')).toBe(3);
    expect(missedDaysBeforeToday(['2026-10-30'], '2026-11-03')).toBe(3);
  });
});

describe('measurementSoFar — the day-7 readout, never a maintenance number', () => {
  const today = '2026-12-17';
  function days(n: number, kcal = 2000) {
    const out: { date: Date; calories: number }[] = [];
    for (let i = 1; i <= n; i++) {
      const d = new Date(2026, 11, 17 - i, 12);
      out.push({ date: d, calories: kcal });
    }
    return out;
  }

  it('silent before day 7 and once measured mode is open', () => {
    expect(measurementSoFar({ progress: progress(SO_FAR_MIN_DAYS - 1), logs: days(6), weights: {}, todayKey: today, dayKeyOf: keyOf })).toBeNull();
    expect(measurementSoFar({ progress: null, logs: days(20), weights: {}, todayKey: today, dayKeyOf: keyOf })).toBeNull();
  });

  it('averages complete finished days only; today never counts', () => {
    const logs = [...days(7, 2000), { date: at(today, 9), calories: 4000 }, { date: new Date(2026, 11, 10, 18), calories: 400 }];
    // Dec 10 already has 2,000 from days(); +400 → 2,400 is still one day.
    const r = measurementSoFar({ progress: progress(8), logs, weights: {}, todayKey: today, dayKeyOf: keyOf });
    expect(r).toEqual({ avgKcal: Math.round((2000 * 6 + 2400) / 7), days: 7, weight: null });
  });

  it('a day under the complete-day floor is left out unless marked complete', () => {
    const logs = [...days(6, 2000), { date: new Date(2026, 11, 3, 12), calories: 500 }];
    const r = measurementSoFar({ progress: progress(7), logs, weights: {}, todayKey: today, dayKeyOf: keyOf });
    expect(r?.days).toBe(6);
    expect(r?.avgKcal).toBe(2000);
    const marked = measurementSoFar({ progress: progress(7), logs, weights: {}, todayKey: today, dayKeyOf: keyOf, dayComplete: { '2026-12-03': true } });
    expect(marked?.days).toBe(7);
  });

  it('null with fewer than 3 complete days to average', () => {
    expect(measurementSoFar({ progress: progress(7), logs: days(2), weights: {}, todayKey: today, dayKeyOf: keyOf })).toBeNull();
  });

  it('weight direction comes from the shared pace (down / steady), null below its gate', () => {
    const down: Record<string, number> = {};
    for (let i = 0; i < 10; i++) down[calendarDateKey(new Date(2026, 11, 7 + i))] = 200 - i * 0.2;
    expect(measurementSoFar({ progress: progress(9), logs: days(9), weights: down, todayKey: today, dayKeyOf: keyOf })?.weight).toBe('down');
    const flat: Record<string, number> = {};
    for (let i = 0; i < 10; i++) flat[calendarDateKey(new Date(2026, 11, 7 + i))] = 180;
    expect(measurementSoFar({ progress: progress(9), logs: days(9), weights: flat, todayKey: today, dayKeyOf: keyOf })?.weight).toBe('steady');
    expect(measurementSoFar({ progress: progress(9), logs: days(9), weights: { [today]: 180 }, todayKey: today, dayKeyOf: keyOf })?.weight).toBeNull();
  });

  it('carries no field that could be read as a burn', () => {
    const r = measurementSoFar({ progress: progress(9), logs: days(9), weights: {}, todayKey: today, dayKeyOf: keyOf });
    expect(Object.keys(r ?? {}).sort()).toEqual(['avgKcal', 'days', 'weight']);
  });
});

describe('reminder defaults from the meals just logged (lever 3)', () => {
  it('tail time: +30 min rounded up to the quarter hour, capped at 23:45', () => {
    expect(tailTimeFor(at('2026-12-17', 12, 40))).toEqual({ hour: 13, minute: 15 });
    expect(tailTimeFor(at('2026-12-17', 12, 30))).toEqual({ hour: 13, minute: 0 });
    expect(tailTimeFor(at('2026-12-17', 23, 50))).toEqual({ hour: 23, minute: 45 });
  });

  it('turns on the logged meals at their own times, the rest off', () => {
    const r = mealRemindersFromLogs(DEFAULT_MEAL_REMINDERS, [
      { date: at('2026-12-17', 7, 50), mealType: 'breakfast' },
      { date: at('2026-12-17', 12, 10), mealType: 'lunch' },
      { date: at('2026-12-17', 12, 55), mealType: 'lunch' },
      { date: at('2026-12-17', 15, 0), mealType: 'snack' },
    ]);
    expect(r).toEqual({
      breakfast: { enabled: true, hour: 8, minute: 30 },
      lunch: { enabled: true, hour: 13, minute: 30 },
      dinner: { ...DEFAULT_MEAL_REMINDERS.dinner, enabled: false },
    });
  });

  it('a time outside the meal\'s hours keeps its default (a copy filed at 00:05)', () => {
    expect(reminderTimeFor('breakfast', at('2026-12-18', 0, 5))).toEqual({ hour: 9, minute: 30 });
    expect(reminderTimeFor('dinner', at('2026-12-18', 13, 0))).toEqual({ hour: 20, minute: 0 });
    expect(reminderTimeFor('lunch', at('2026-12-18', 12, 40))).toEqual({ hour: 13, minute: 15 });
    expect(mealRemindersFromLogs(DEFAULT_MEAL_REMINDERS, [{ date: at('2026-12-18', 0, 5), mealType: 'breakfast' }]).breakfast).toEqual({ enabled: true, hour: 9, minute: 30 });
  });

  it('a schedule set in Settings is kept as is', () => {
    const own = { ...DEFAULT_MEAL_REMINDERS, lunch: { enabled: true, hour: 12, minute: 0 } };
    expect(isDefaultMealReminders(own)).toBe(false);
    expect(mealRemindersFromLogs(own, [{ date: at('2026-12-17', 19), mealType: 'dinner' }])).toBe(own);
  });

  it('no breakfast / lunch / dinner logged → the defaults', () => {
    expect(mealRemindersFromLogs(DEFAULT_MEAL_REMINDERS, [{ date: at('2026-12-17', 15), mealType: 'snack' }])).toBe(DEFAULT_MEAL_REMINDERS);
  });

  it('the ask names the last main meal logged, or none', () => {
    expect(askedMeal([
      { date: at('2026-12-17', 12), mealType: 'lunch' },
      { date: at('2026-12-17', 8), mealType: 'breakfast' },
      { date: at('2026-12-17', 16), mealType: 'snack' },
    ])?.meal).toBe('lunch');
    expect(askedMeal([{ date: at('2026-12-17', 16), mealType: 'snack' }])).toBeNull();
  });
});
