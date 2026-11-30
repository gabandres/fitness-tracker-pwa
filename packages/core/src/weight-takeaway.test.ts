import { describe, expect, it } from 'vitest';
import { takeawaySpan, weightTakeaway } from './weight-takeaway';

const day = (d: number) => `2026-11-${String(d).padStart(2, '0')}`;
const series = (from: number, to: number, start: number, perDay: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => ({ dateKey: day(from + i), weightLb: start + perDay * i }));

describe('weightTakeaway (S25 TB-4)', () => {
  it('reads the trend change over the trailing window', () => {
    const t = weightTakeaway(series(3, 30, 184, -0.2), day(30));
    expect(t).not.toBeNull();
    expect(t!.direction).toBe('down');
    expect(t!.days).toBe(27);
    expect(t!.deltaLb).toBeCloseTo(5.4, 5);
    expect(t!.goal).toBeNull();
  });

  it('ignores points older than the window', () => {
    const t = weightTakeaway([{ dateKey: '2026-09-01', weightLb: 200 }, ...series(20, 30, 180, -0.1)], day(30));
    expect(t!.days).toBe(10);
    expect(t!.deltaLb).toBeCloseTo(1, 5);
  });

  it('names the goal only when the trend heads toward it', () => {
    const down = series(3, 30, 184, -0.2);
    expect(weightTakeaway(down, day(30), { goalLb: 172, goalDateKey: '2027-01-03' })!.goal).toEqual({ lb: 172, dateKey: '2027-01-03' });
    // A goal ABOVE a falling trend is not "on pace".
    expect(weightTakeaway(down, day(30), { goalLb: 190, goalDateKey: '2027-01-03' })!.goal).toBeNull();
  });

  it('calls a change inside the band steady, and never attaches a goal to it', () => {
    const flat = series(3, 30, 180, 0.01);
    const t = weightTakeaway(flat, day(30), { goalLb: 172, goalDateKey: '2027-01-03' });
    expect(t!.direction).toBe('steady');
    expect(t!.goal).toBeNull();
  });

  it('says nothing with under two points or a one-day span', () => {
    expect(weightTakeaway([{ dateKey: day(30), weightLb: 180 }], day(30))).toBeNull();
    expect(weightTakeaway(series(29, 30, 180, -1), day(30))).toBeNull();
  });
});

describe('takeawaySpan', () => {
  it('says days under two weeks, then whole weeks', () => {
    expect(takeawaySpan(9)).toEqual({ unit: 'days', n: 9 });
    expect(takeawaySpan(14)).toEqual({ unit: 'weeks', n: 2 });
    expect(takeawaySpan(27)).toEqual({ unit: 'weeks', n: 4 });
  });
});
