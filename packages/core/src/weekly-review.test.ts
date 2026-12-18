import { describe, expect, it } from 'vitest';
import { MIDNIGHT, dayKeyAt } from './day-boundary';
import { dayOfWeek, previousWeek, weeklyReview } from './weekly-review';
import { DERIVED_MILESTONES, MILESTONE_ORDER, firstMeasuredDay, sortMilestones } from './milestones';
import type { WorkoutSession } from './workout';

const keyOf = (d: Date) => dayKeyAt(d, MIDNIGHT);
const at = (key: string, hh = 12) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, hh);
};

// 2026-12-21 is a Monday; the reviewed week is Mon 12-14 .. Sun 12-20.
const MONDAY = '2026-12-21';

function session(key: string, status: WorkoutSession['status'] = 'completed', logged = true) {
  return {
    status,
    date: at(key, 18),
    exercises: [
      {
        sets: logged ? [{ weight: 100, reps: 5, completed: true }] : [],
      },
    ],
    cardio: [],
  } as unknown as Pick<WorkoutSession, 'status' | 'date' | 'exercises' | 'cardio'>;
}

const base = {
  todayKey: MONDAY,
  weekStartsOn: 1 as const,
  dayKeyOf: keyOf,
  proteinTargetOn: () => 150,
  weights: {},
  sessions: [],
};

describe('previousWeek / dayOfWeek', () => {
  it('is the full Monday–Sunday before this week, from any day of it', () => {
    expect(previousWeek(MONDAY, 1)).toEqual({ from: '2026-12-14', to: '2026-12-20' });
    expect(previousWeek('2026-12-22', 1)).toEqual({ from: '2026-12-14', to: '2026-12-20' });
    expect(previousWeek('2026-12-27', 1)).toEqual({ from: '2026-12-14', to: '2026-12-20' });
  });

  it('counts days into the week from 0', () => {
    expect(dayOfWeek(MONDAY, 1)).toBe(0);
    expect(dayOfWeek('2026-12-22', 1)).toBe(1);
    expect(dayOfWeek('2026-12-27', 1)).toBe(6);
  });
});

describe('weeklyReview', () => {
  it('is null for a week with nothing logged — no card, never a zero', () => {
    expect(weeklyReview({ ...base, logs: [] })).toBeNull();
    // A row from THIS week does not make last week a logged one.
    expect(weeklyReview({ ...base, logs: [{ date: at(MONDAY, 8), calories: 400, protein: 30 }] })).toBeNull();
  });

  it('counts distinct food days inside the week only', () => {
    const r = weeklyReview({
      ...base,
      logs: [
        { date: at('2026-12-13'), calories: 500, protein: 40 }, // the week before
        { date: at('2026-12-14', 8), calories: 500, protein: 40 },
        { date: at('2026-12-14', 13), calories: 700, protein: 60 },
        { date: at('2026-12-16'), calories: 0, protein: 0 }, // a 0-kcal row is not a logged day
        { date: at('2026-12-20'), calories: 600, protein: 160 },
        { date: at(MONDAY), calories: 600, protein: 160 }, // this week
      ],
    });
    expect(r?.daysLogged).toBe(2);
    expect(r?.from).toBe('2026-12-14');
    expect(r?.to).toBe('2026-12-20');
  });

  it('counts protein days against each day’s own target', () => {
    const r = weeklyReview({
      ...base,
      proteinTargetOn: (k) => (k === '2026-12-15' ? 200 : 150),
      logs: [
        { date: at('2026-12-14', 8), calories: 500, protein: 80 },
        { date: at('2026-12-14', 19), calories: 700, protein: 80 }, // 160 ≥ 150
        { date: at('2026-12-15'), calories: 900, protein: 160 }, // 160 < 200
        { date: at('2026-12-17'), calories: 900, protein: 149 }, // under
      ],
    });
    expect(r?.daysLogged).toBe(3);
    expect(r?.proteinDays).toBe(1);
  });

  it('says nothing about protein when no day had a target', () => {
    const r = weeklyReview({ ...base, proteinTargetOn: () => null, logs: [{ date: at('2026-12-15'), calories: 900, protein: 160 }] });
    expect(r?.proteinDays).toBeNull();
  });

  it('reads the weight TREND over the week’s own days, and only past the fit’s gate', () => {
    const logs = [{ date: at('2026-12-15'), calories: 900, protein: 100 }];
    // Two weigh-ins: no trend.
    expect(weeklyReview({ ...base, logs, weights: { '2026-12-14': 180, '2026-12-20': 179 } })?.weight).toBeNull();
    // Weigh-ins outside the week do not count toward it.
    expect(
      weeklyReview({ ...base, logs, weights: { '2026-12-01': 185, '2026-12-14': 180, '2026-12-20': 179 } })?.weight,
    ).toBeNull();
    const r = weeklyReview({ ...base, logs, weights: { '2026-12-14': 180, '2026-12-17': 179.5, '2026-12-20': 179 } });
    expect(r?.weight?.direction).toBe('down');
    expect(r?.weight?.lbPerWeek).toBeCloseTo(-7 / 6, 5);
    expect(r?.weight?.readings).toBe(3);
  });

  it('counts finished workouts with logged work in the week', () => {
    const r = weeklyReview({
      ...base,
      logs: [{ date: at('2026-12-15'), calories: 900, protein: 100 }],
      sessions: [
        session('2026-12-14'),
        session('2026-12-16'),
        session('2026-12-17', 'completed', false), // nothing logged
        session('2026-12-18', 'active'),
        session('2026-12-13'), // the week before
        session(MONDAY), // this week
      ],
    });
    expect(r?.workouts).toBe(2);
  });

  it('respects a Sunday-first week when asked', () => {
    // Sun 2026-12-20 starts the week; the previous one is Sun 12-13 .. Sat 12-19.
    expect(previousWeek('2026-12-20', 0)).toEqual({ from: '2026-12-13', to: '2026-12-19' });
  });
});

describe('first-measured — a derived milestone', () => {
  it('is the earliest measured record, whatever order they arrive in', () => {
    expect(
      firstMeasuredDay([
        { date: '2026-12-10', maintenanceSource: 'measured' },
        { date: '2026-12-01', maintenanceSource: 'formula' },
        { date: '2026-12-08', maintenanceSource: 'measured' },
        { date: '2026-12-05' },
      ]),
    ).toBe('2026-12-08');
  });

  it('is null until a record says measured', () => {
    expect(firstMeasuredDay([])).toBeNull();
    expect(firstMeasuredDay([{ date: '2026-12-01', maintenanceSource: 'formula' }, { date: '2026-12-02', maintenanceSource: null }])).toBeNull();
  });

  it('sits in the archive order and is never a stored key', () => {
    expect(MILESTONE_ORDER).toContain('first-measured');
    expect(sortMilestones(['first-measured', 'streak-30', 'streak-14'])).toEqual(['streak-14', 'first-measured', 'streak-30']);
    expect(DERIVED_MILESTONES).toEqual(['first-measured']);
  });
});
