import { describe, expect, it } from 'vitest';
import { PACE_WINDOW_DAYS, paceDirection, pacePoints, weightPace } from './weight-pace';
import { projectWeight } from './weight-projection';

const day = (d: number) => `2026-11-${String(d).padStart(2, '0')}`;
/** A daily weigh-in from Nov `from` to Nov `to`, moving `perDay` lb a day. */
const weights = (from: number, to: number, start: number, perDay: number): Record<string, number> =>
  Object.fromEntries(Array.from({ length: to - from + 1 }, (_, i) => [day(from + i), start + perDay * i]));

describe('weightPace (S25 r2 TB-1: one pace everywhere)', () => {
  it('is the lb/week slope of the last 28 days, signed', () => {
    const p = weightPace(weights(1, 30, 184, -0.2), day(30));
    expect(p).not.toBeNull();
    expect(p!.lbPerWeek).toBeCloseTo(-1.4, 5);
    expect(p!.direction).toBe('down');
    expect(p!.windowDays).toBe(PACE_WINDOW_DAYS);
    // Nov 3..30 inclusive: 28 days, Nov 1 and 2 are outside.
    expect(p!.readings).toBe(28);
  });

  it('ignores weigh-ins older than the window and after today', () => {
    const w = { ...weights(10, 30, 180, -0.1), '2026-09-01': 230, '2026-12-01': 100 };
    const p = weightPace(w, day(30));
    expect(p!.lbPerWeek).toBeCloseTo(-0.7, 5);
    expect(p!.readings).toBe(21);
  });

  it('is the SAME fit the projection and goal date come from', () => {
    const w = weights(1, 30, 184, -0.2);
    const p = weightPace(w, day(30), { goalLb: 172 });
    const direct = projectWeight(pacePoints(w, day(30)), 172);
    expect(p!.projection).toEqual(direct);
    expect(p!.lbPerWeek).toBe(direct!.slopeLbPerWeek);
    expect(p!.projection.goalDateKey).not.toBeNull();
  });

  it('is null below the fit gate (3 weigh-ins over 5 days)', () => {
    expect(weightPace({ [day(29)]: 180, [day(30)]: 179 }, day(30))).toBeNull();
    expect(weightPace({}, day(30))).toBeNull();
  });

  it('calls a slope under 0.1 lb/week steady', () => {
    expect(weightPace(weights(1, 30, 180, 0.001), day(30))!.direction).toBe('steady');
    expect(paceDirection(-0.09)).toBe('steady');
    expect(paceDirection(-0.1)).toBe('down');
    expect(paceDirection(0.3)).toBe('up');
    expect(paceDirection(Number.NaN)).toBe('steady');
  });

  it('takes the window in calendar days, crossing a month', () => {
    const pts = pacePoints({ '2026-11-30': 1, '2026-12-01': 2, '2026-11-03': 3, '2026-11-02': 4 }, '2026-11-30');
    expect(pts.map((p) => p.dateKey)).toEqual(['2026-11-03', '2026-11-30']);
  });
});
