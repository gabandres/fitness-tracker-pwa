import { describe, expect, it } from 'vitest';
import { recentWeeksGrid } from './date';

describe('recentWeeksGrid (S25 r5 HIST-1)', () => {
  it('ends with the week holding today, Sunday-first, five weeks', () => {
    // Tue Dec 1 2026.
    const cells = recentWeeksGrid(new Date(2026, 11, 1, 15, 30));
    expect(cells).toHaveLength(35);
    expect(cells[0].key).toBe('2026-11-01');
    expect(cells[0].date.getDay()).toBe(0);
    expect(cells[34].key).toBe('2026-12-05');
  });

  it('dims only the days after today', () => {
    const cells = recentWeeksGrid(new Date(2026, 11, 1, 23, 59));
    const today = cells.find((c) => c.key === '2026-12-01');
    expect(today?.inMonth).toBe(true);
    expect(cells.filter((c) => !c.inMonth).map((c) => c.key)).toEqual([
      '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05',
    ]);
  });

  it('on a Saturday the whole grid is past', () => {
    const cells = recentWeeksGrid(new Date(2026, 11, 5));
    expect(cells.every((c) => c.inMonth)).toBe(true);
    expect(cells[34].key).toBe('2026-12-05');
  });
});
