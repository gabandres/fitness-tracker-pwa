import { describe, expect, it } from 'vitest';
import { PACE_BALANCE_MIN_DAYS, paceBalance } from './pace-balance';
import { PACE_WINDOW_DAYS, weightPace } from './weight-pace';

const nov = (d: number) => `2026-11-${String(d).padStart(2, '0')}`;
const dec = (d: number) => `2026-12-${String(d).padStart(2, '0')}`;
/** Nov 1..30 plus Dec 1 (today), one total each. */
const days = (kcal: (i: number) => number) =>
  [...Array.from({ length: 30 }, (_, i) => nov(i + 1)), dec(1)].map((dateKey, i) => ({ dateKey, totalCalories: kcal(i) }));
const PACE = { lbPerWeek: -1.4, windowDays: PACE_WINDOW_DAYS };

describe('paceBalance (S25 r5 TR-1: the breakdown uses the headline\'s pace and window)', () => {
  it('averages the complete days of the 28-day window, today excluded, and adds the pace\'s energy', () => {
    // The window is Nov 4..Dec 1. Today (Dec 1) is a half day at 900 and must
    // not count; Nov 1–3 sit outside it at 9,999.
    const b = paceBalance(days((i) => (i < 3 ? 9999 : i === 30 ? 900 : 2100)), {}, PACE, dec(1))!;
    expect(b.windowDays).toBe(28);
    expect(b.intakeDays).toBe(27); // Nov 4..30
    expect(b.avgIntake).toBe(2100);
    // 1.4 lb a week × 3,500 ÷ 7 = 700 a day on top of what was eaten.
    expect(b.burn).toBeCloseTo(2800, 6);
    expect(b.lbPerWeek).toBe(-1.4);
  });

  it('leaves out a day marked not fully logged and an unmarked day under 1,000', () => {
    const b = paceBalance(
      days((i) => (i === 10 ? 600 : i === 11 ? 3000 : 2000)),
      { [nov(12)]: false },
      PACE,
      dec(1),
    )!;
    expect(b.avgIntake).toBe(2000);
    expect(b.intakeDays).toBe(25);
  });

  it('counts a low day the user marked complete', () => {
    const b = paceBalance(days((i) => (i === 10 ? 800 : 2000)), { [nov(11)]: true }, PACE, dec(1))!;
    expect(b.intakeDays).toBe(27);
  });

  it('gains reduce the burn', () => {
    const b = paceBalance(days(() => 2500), {}, { lbPerWeek: 0.7, windowDays: 28 }, dec(1))!;
    expect(b.burn).toBeCloseTo(2150, 6);
  });

  it('is null without a pace or under a week of complete days', () => {
    expect(paceBalance(days(() => 2000), {}, null, dec(1))).toBeNull();
    const few = days((i) => (i >= 30 - (PACE_BALANCE_MIN_DAYS - 1) ? 2000 : 0));
    expect(paceBalance(few, {}, PACE, dec(1))).toBeNull();
  });

  it('takes the rate from weightPace unchanged', () => {
    const weights = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [nov(i + 1), 184 - 0.2 * i]));
    const pace = weightPace(weights, nov(30))!;
    const b = paceBalance(days(() => 2000), {}, pace, nov(30))!;
    expect(b.lbPerWeek).toBe(pace.lbPerWeek);
  });
});
