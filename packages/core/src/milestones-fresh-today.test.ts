import { describe, expect, it } from 'vitest';
import { freshToday, SAME_PASS_MS, type MilestoneKey } from './milestones';

/**
 * S25 r2 TODAY-1: a 21-day account whose record started empty had its whole
 * past recorded on one open, and Today announced "First weigh-in and 3 more".
 * The archive keeps those; Today's note shows only what happened today.
 */

const T = new Date('2026-11-30T15:00:00Z');
const at = (msAfter: number) => new Date(T.getTime() + msAfter);
const rec = (key: MilestoneKey, ms = 0) => ({ key, at: at(ms) });

describe('freshToday', () => {
  it('drops a backfilled pass: streak thresholds already passed, a weigh-in from before today, and whatever was written beside them', () => {
    const todays = [rec('first-weigh-in'), rec('first-workout', 400), rec('streak-7', 800), rec('streak-14', 1200)];
    expect(freshToday(todays, { streak: 21, weighedInBeforeToday: true })).toEqual([]);
  });

  it('keeps a streak milestone crossed today', () => {
    expect(freshToday([rec('streak-7')], { streak: 7, weighedInBeforeToday: true })).toEqual(['streak-7']);
  });

  it("keeps a first weigh-in that was today's", () => {
    expect(freshToday([rec('first-weigh-in')], { streak: 2, weighedInBeforeToday: false })).toEqual(['first-weigh-in']);
  });

  it('keeps an undated first (fast, workout, scan) recorded on its own', () => {
    const todays = [rec('streak-7'), rec('first-fast', SAME_PASS_MS + 60_000)];
    expect(freshToday(todays, { streak: 9, weighedInBeforeToday: true })).toEqual(['first-fast']);
  });

  it('never adds a key', () => {
    expect(freshToday([], { streak: 30, weighedInBeforeToday: false })).toEqual([]);
  });
});
