import { describe, expect, it } from 'vitest';
import { summarizeDay, summarizeDays } from './day-summary';
import { trainedDayRows } from './train-view';
import type { DailyLog } from './types';
import type { WorkoutSession } from './workout';

/**
 * S25 HIST-1: History read "Nov 29 · 5 entries · trained" for a day with four
 * food rows — the zero-calorie workout marker (stored before 2026-10-15, or
 * synthesised from a finished session by `trainedDayRows`) was counted as an
 * entry. `mealCount` counts FOOD rows only; the marker still sets `exercised`.
 */
const at = (h: number) => new Date(2026, 10, 29, h);
const food = (h: number, calories: number, extra: Partial<DailyLog> = {}): DailyLog =>
  ({ date: at(h), calories, protein: 20, ...extra }) as DailyLog;
const marker = (h: number): DailyLog => ({ date: at(h), calories: 0, exerciseCompleted: true }) as DailyLog;

const fourMeals = [food(8, 400), food(12, 650), food(16, 200), food(19, 700)];

describe('HIST-1 — the day count is food rows, not the workout marker', () => {
  it('a stored marker row does not count as an entry, but the day is trained', () => {
    const s = summarizeDay('2026-11-29', [...fourMeals, marker(18)]);
    expect(s.mealCount).toBe(4);
    expect(s.exercised).toBe(true);
    expect(s.totalCalories).toBe(1950);
  });

  it('a finished session (trainedDayRows) does not count either — the History path', () => {
    const session = {
      status: 'completed',
      date: at(18),
      exercises: [{ sets: [{ weight: 50, reps: 8, done: true }] }],
      cardio: undefined,
    } as unknown as WorkoutSession;
    const rows = [...fourMeals, ...(trainedDayRows([session]) as DailyLog[])];
    const [d] = summarizeDays(['2026-11-29'], rows);
    expect(d.mealCount).toBe(4);
    expect(d.exercised).toBe(true);
  });

  it('a trained-only day has zero entries', () => {
    const [d] = summarizeDays(['2026-11-29'], [marker(18)]);
    expect(d.mealCount).toBe(0);
    expect(d.exercised).toBe(true);
  });

  it('a pre-ADR-0007 meal carrying the lift flag is still a meal', () => {
    const s = summarizeDay('2026-11-29', [food(12, 500, { liftCompleted: true })]);
    expect(s.mealCount).toBe(1);
    expect(s.exercised).toBe(true);
  });

  it('a logged zero-calorie food (water, black coffee) still counts', () => {
    const s = summarizeDay('2026-11-29', [food(9, 0, { protein: 0, mealLabel: 'Black coffee' } as Partial<DailyLog>)]);
    expect(s.mealCount).toBe(1);
  });
});
