import { describe, expect, it } from 'vitest';
import { PAST_FAST_DEFAULT_MS, pastFastPrefill } from './fasting-history';

/** S25 LOG-1: "Log a past fast" opens on the gap between meals, never across them. */
const at = (day: number, h: number, m = 0) => new Date(2026, 10, day, h, m);
const now = at(30, 23, 15);

describe('pastFastPrefill', () => {
  it('the overnight gap: yesterday’s last meal → today’s first', () => {
    const meals = [at(29, 8), at(29, 13), at(29, 20, 30), at(30, 7, 15), at(30, 12, 30), at(30, 16, 10)];
    const w = pastFastPrefill(meals, now);
    expect(w.startedAt).toEqual(at(29, 20, 30));
    expect(w.endedAt).toEqual(at(30, 7, 15));
  });

  it('nothing eaten yet today: last night’s meal → now', () => {
    const morning = at(30, 11, 0);
    const w = pastFastPrefill([at(29, 13), at(29, 19, 45)], morning);
    expect(w.startedAt).toEqual(at(29, 19, 45));
    expect(w.endedAt).toEqual(morning);
  });

  it('never spans a logged meal', () => {
    const meals = [at(30, 7, 15), at(30, 12, 30), at(30, 16, 10)];
    const w = pastFastPrefill(meals, now);
    for (const m of meals) {
      expect(m.getTime() <= w.startedAt.getTime() || m.getTime() >= w.endedAt.getTime()).toBe(true);
    }
  });

  it('skips a gap that is already a stored fast', () => {
    const meals = [at(29, 20, 30), at(30, 7, 15), at(30, 12, 30)];
    const stored = [{ id: 'f', startedAt: at(29, 21), endedAt: at(30, 7) }];
    const w = pastFastPrefill(meals, now, stored);
    expect(w.startedAt).toEqual(at(30, 12, 30));
    expect(w.endedAt).toEqual(now);
  });

  it('no meals in the last two days: the 16 h fallback ending now', () => {
    const w = pastFastPrefill([at(20, 12)], now);
    expect(w.endedAt).toEqual(now);
    expect(now.getTime() - w.startedAt.getTime()).toBe(PAST_FAST_DEFAULT_MS);
  });

  // S25 r5 FAST-1: the longest gap of two days was two nights ago.
  it('prefers last night over a longer fast two nights ago', () => {
    const meals = [at(28, 19, 40), at(29, 7, 15), at(29, 13), at(29, 21), at(30, 6, 30), at(30, 12)];
    const w = pastFastPrefill(meals, at(30, 14));
    expect(w.startedAt).toEqual(at(29, 21));
    expect(w.endedAt).toEqual(at(30, 6, 30));
  });

  it('a short gap across midnight is not last night’s fast', () => {
    const meals = [at(29, 13), at(29, 23, 30), at(30, 0, 30)];
    const w = pastFastPrefill(meals, at(30, 1));
    expect(w.startedAt).toEqual(at(29, 13));
    expect(w.endedAt).toEqual(at(29, 23, 30));
  });

  it('ignores a meal timestamped in the future', () => {
    const w = pastFastPrefill([at(30, 20), at(31, 9)], now);
    expect(w.startedAt).toEqual(at(30, 20));
    expect(w.endedAt).toEqual(now);
  });
});
