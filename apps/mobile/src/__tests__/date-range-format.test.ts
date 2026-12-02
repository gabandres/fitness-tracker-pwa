// `@/i18n` pulls in the auth stack; the formatter needs only the locale table.
jest.mock('@/i18n', () => ({ LOCALE_DEFS: jest.requireActual('@/i18n/registry').LOCALE_DEFS }));

import { formatDayRange } from '@/lib/date-format';

// S25 r7 TR-10: one card printed "Nov 24–Nov 30" and the next "Nov 30 – Dec 6".
describe('formatDayRange — every printed span of days, one way', () => {
  const d = (m: number, day: number, y = 2026) => new Date(y, m, day, 12);

  it('writes the month once inside one month', () => {
    expect(formatDayRange(d(10, 24), d(10, 30), 'en')).toBe('Nov 24–30');
    expect(formatDayRange(d(10, 24), d(10, 30), 'es-PR')).toMatch(/^24–30 nov/);
  });

  it('spaces the dash across months', () => {
    expect(formatDayRange(d(10, 30), d(11, 6), 'en')).toBe('Nov 30 – Dec 6');
  });

  it('closes up single-word ends, and collapses one day', () => {
    expect(formatDayRange(d(11, 2), d(11, 6), 'en', { weekday: 'short' })).toBe('Wed–Sun');
    expect(formatDayRange(d(11, 2), d(11, 2), 'en')).toBe('Dec 2');
  });
});
