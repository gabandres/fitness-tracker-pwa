/**
 * History calendar — UX_AUDIT S18-7 (Retry) and S18-13 (the 400-row window).
 *
 * The calendar pages back forever while `useHistory` holds only the newest
 * `LOG_WINDOW_ROWS` rows, so an old month rendered empty whether or not
 * anything was logged. Since 2026-09-28 the screen asks the hook to fetch the
 * month on demand (`lib/history-paging.ts` owns the rules and has its own
 * test); what is pinned here is the wiring — the screen asks for the month it
 * shows, says so while the fetch runs, and keeps the "older days aren't
 * loaded" note for the failure case only.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, renderWithProviders as render, within } from '@/test-utils';
import { type DailyLog, dayBoundaryOf } from '@macrolog/core';
import { en } from '@/i18n/en';

const mockPush = jest.fn();
const mockNavigate = jest.fn();
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useRouter: () => ({ push: mockPush, navigate: mockNavigate, replace: jest.fn(), back: jest.fn() }),
  // The calendar wears the shared native header (S25 r3 SHELL-1) through
  // `Stack.Screen`, which needs a navigator this test does not mount; its
  // back and title are drawn in place.
  Stack: {
    Screen: ({ options }: { options?: { title?: string; headerLeft?: () => React.ReactNode } }) => {
      const { Text } = require('react-native');
      return (
        <>
          {options?.headerLeft?.()}
          <Text testID="history-header-title">{options?.title}</Text>
        </>
      );
    },
  },
}));
let mockAuthProfile: Record<string, unknown> | null = null;
jest.mock('@/lib/auth', () => ({
  useAuth: () => ({ user: { uid: 'u1' }, profile: mockAuthProfile }),
}));
// `useHistory` reaches `@/lib/ledger` → firebase's untranspiled ESM; the hook
// is the seam this screen reads through, so it is what gets replaced.
const mockEnsureMonthLoaded = jest.fn<void, [Date]>();
const mockHistory = {
  loading: false,
  error: null as Error | null,
  days: [] as never[],
  logs: [] as DailyLog[],
  weights: {},
  presets: [],
  customFoods: [],
  boundary: dayBoundaryOf(null),
  ensureMonthLoaded: mockEnsureMonthLoaded,
  olderMonths: { loading: false, error: null as Error | null },
};
const mockUseHistory = jest.fn(() => mockHistory);
jest.mock('@/hooks/useHistory', () => ({ useHistory: () => mockUseHistory() }));
jest.mock('@/lib/use-unit-system', () => ({ useUnitSystem: () => 'us' }));

import HistoryCalendar, { oldestLogKey, olderThanLoaded } from '@/app/history/index';

/** `n` rows, one per day, newest first, ending on `oldest` (inclusive). */
function rows(n: number, oldest: Date): DailyLog[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `l${i}`,
    calories: 500,
    date: new Date(oldest.getFullYear(), oldest.getMonth(), oldest.getDate() + (n - 1 - i), 12),
  }));
}

/** Yesterday: always in the opening five-week view (S25 r5 HIST-1), and past,
 *  so its cell carries a mark — today's does not. */
function yesterday(): Date {
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1);
}
function yesterdayKey(): string {
  const d = yesterday();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

beforeEach(() => {
  mockUseHistory.mockClear();
  mockPush.mockClear();
  mockNavigate.mockClear();
  mockEnsureMonthLoaded.mockClear();
  mockHistory.error = null;
  mockHistory.logs = [];
  mockHistory.olderMonths = { loading: false, error: null };
  mockAuthProfile = null;
});

// S25 r22 HIS-3: the calendar marked a day under / on target; its Recent-days
// row did not. The row now carries the same mark, and says it.
describe('Recent days rows carry the calendar mark', () => {
  it('marks an under-target day ▼ and speaks it', async () => {
    const key = yesterdayKey();
    mockAuthProfile = { profileCompleted: true, manualCaloriesTarget: 2100 };
    mockHistory.logs = rows(1, yesterday());
    (mockHistory as { days: unknown[] }).days = [
      { dateKey: key, totalCalories: 1500, totalProtein: 0, totalCarbs: 0, totalFat: 0, mealCount: 1, weightLb: null, exercised: false },
    ];
    const screen = await render(<HistoryCalendar />);
    expect(screen.getByTestId(`recent-mark-${key}-under`, { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId(`recent-${key}`).props.accessibilityLabel).toContain(en['history.markUnder']);
  });

  // Owner, 2026-12-09: a new phase's targets must not re-grade the old
  // phase's days, and a day inside a plan calorie range reads against it.
  it("a day with a stored record is marked against that day's target, not today's", async () => {
    const key = yesterdayKey();
    mockAuthProfile = { profileCompleted: true, manualCaloriesTarget: 2100 };
    mockHistory.logs = rows(1, yesterday());
    (mockHistory as { days: unknown[] }).days = [
      { dateKey: key, totalCalories: 1840, totalProtein: 0, totalCarbs: 0, totalFat: 0, mealCount: 1, weightLb: null, exercised: false },
    ];
    (mockHistory as { targetRecords?: unknown }).targetRecords = new Map([[key, { date: key, kcalTarget: 1850, kcalSource: 'user', proteinTarget: 140, proteinSource: 'user' }]]);
    try {
      const screen = await render(<HistoryCalendar />);
      expect(screen.getByTestId(`recent-mark-${key}-on`, { includeHiddenElements: true })).toBeTruthy();
    } finally {
      delete (mockHistory as { targetRecords?: unknown }).targetRecords;
    }
  });

  it('a day inside a plan calorie range is marked against the range, in its words', async () => {
    const key = yesterdayKey();
    mockAuthProfile = {
      profileCompleted: true,
      manualCaloriesTarget: 2100,
      homePlan: { nutrition: [{ from: key, to: '2099-12-31', kcalMin: 2000, kcalMax: 2200, proteinTarget: 135, proteinFloor: 110 }] },
    };
    mockHistory.logs = rows(1, yesterday());
    (mockHistory as { days: unknown[] }).days = [
      { dateKey: key, totalCalories: 1808, totalProtein: 0, totalCarbs: 0, totalFat: 0, mealCount: 1, weightLb: null, exercised: false },
    ];
    const screen = await render(<HistoryCalendar />);
    expect(screen.getByTestId(`recent-mark-${key}-under`, { includeHiddenElements: true })).toBeTruthy();
    const label = screen.getByTestId(`recent-${key}`).props.accessibilityLabel as string;
    expect(label).toContain(en['history.markBelowRange']);
    expect(label).not.toContain(en['history.markUnder']);
    // UX r1 W-TERM-1: only range days on screen → the range's own three marks,
    // no "on target (±25 kcal)" row that describes no day shown.
    expect(screen.getByTestId('legend-range-under')).toHaveTextContent(new RegExp(en['history.markBelowRange']));
    expect(screen.getByTestId('legend-range-over')).toHaveTextContent(new RegExp(en['history.markAboveRange']));
    expect(screen.getByTestId('legend-range-in')).toHaveTextContent(new RegExp(en['history.markInRange']));
    expect(screen.queryByText(en['history.markUnder'])).toBeNull();
  });

  it('a day with no verdict (no profile) gets no row mark', async () => {
    const key = yesterdayKey();
    mockHistory.logs = rows(1, yesterday());
    (mockHistory as { days: unknown[] }).days = [
      { dateKey: key, totalCalories: 1500, totalProtein: 0, totalCarbs: 0, totalFat: 0, mealCount: 1, weightLb: null, exercised: false },
    ];
    const screen = await render(<HistoryCalendar />);
    expect(screen.queryByTestId(`recent-mark-${key}-logged`, { includeHiddenElements: true })).toBeNull();
  });
});

describe('olderThanLoaded', () => {
  const view = (y: number, m: number) => new Date(y, m - 1, 15);

  it('is false while the window has room — everything is loaded', async () => {
    expect(olderThanLoaded(view(2020, 1), '2026-09-01', 399, 400)).toBe(false);
  });

  it('is false with nothing loaded at all', async () => {
    expect(olderThanLoaded(view(2020, 1), null, 0, 400)).toBe(false);
  });

  it('is false for a month that starts on or after the oldest loaded row', async () => {
    expect(olderThanLoaded(view(2026, 9), '2026-09-01', 400, 400)).toBe(false);
    expect(olderThanLoaded(view(2026, 10), '2026-09-01', 400, 400)).toBe(false);
  });

  it('is true when the viewed month starts before the oldest loaded row and the window is full', async () => {
    expect(olderThanLoaded(view(2026, 8), '2026-09-01', 400, 400)).toBe(true);
    // The oldest row's OWN month is partial too when it does not start on the 1st.
    expect(olderThanLoaded(view(2026, 9), '2026-09-14', 400, 400)).toBe(true);
  });
});

describe('oldestLogKey', () => {
  it('returns the earliest day key under the boundary, or null', async () => {
    expect(oldestLogKey([], dayBoundaryOf(null))).toBeNull();
    const logs = rows(3, new Date(2026, 8, 10));
    expect(oldestLogKey(logs, dayBoundaryOf(null))).toBe('2026-09-10');
  });
});

describe('History calendar', () => {
  it('asks the hook for the month on screen, on mount and on every page', async () => {
    const screen = await render(<HistoryCalendar />);
    const now = new Date();
    expect(mockEnsureMonthLoaded).toHaveBeenCalledTimes(1);
    expect(mockEnsureMonthLoaded.mock.calls[0][0].getMonth()).toBe(now.getMonth());

    await fireEvent.press(screen.getByTestId('month-prev'));
    expect(mockEnsureMonthLoaded).toHaveBeenCalledTimes(2);
    const asked = mockEnsureMonthLoaded.mock.calls[1][0];
    const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    expect([asked.getFullYear(), asked.getMonth()]).toEqual([prev.getFullYear(), prev.getMonth()]);
  });

  it('shows a loading line while an older month is fetched, and no note', async () => {
    mockHistory.olderMonths = { loading: true, error: null };
    const screen = await render(<HistoryCalendar />);
    expect(screen.getByTestId('history-older-loading')).toBeTruthy();
    expect(screen.queryByTestId('history-older-not-loaded')).toBeNull();
  });

  it('keeps the older-not-loaded note for the failure case only', async () => {
    const screen = await render(<HistoryCalendar />);
    expect(screen.queryByTestId('history-older-not-loaded')).toBeNull();

    mockHistory.olderMonths = { loading: false, error: new Error('offline') };
    // A month change re-renders with the failed state.
    await fireEvent.press(screen.getByTestId('month-prev'));
    expect(screen.getByTestId('history-older-not-loaded')).toBeTruthy();
    expect(screen.queryByTestId('history-older-loading')).toBeNull();
  });

  it('Retry remounts the screen so the feed re-opens', async () => {
    mockHistory.error = new Error('offline');
    const screen = await render(<HistoryCalendar />);
    const before = mockUseHistory.mock.calls.length;

    await fireEvent.press(screen.getByTestId('retry'));

    // A fresh mount re-runs the hook (and therefore re-opens its listeners);
    // the same instance re-rendering would not.
    expect(mockUseHistory.mock.calls.length).toBeGreaterThan(before);
    expect(screen.getByText('Retry')).toBeTruthy();
  });

  it('labels calendar cells with the date and what the dots mean', async () => {
    const key = yesterdayKey();
    mockHistory.logs = rows(1, yesterday());
    (mockHistory as { days: unknown[] }).days = [
      { dateKey: key, totalCalories: 500, totalProtein: 0, totalCarbs: 0, totalFat: 0, mealCount: 1, weightLb: 180, exercised: false },
    ];
    const screen = await render(<HistoryCalendar />);
    const cell = screen.getByTestId(`day-${key}`);
    expect(cell.props.accessibilityRole).toBe('button');
    expect(cell.props.accessibilityLabel).toContain('logged');
    expect(cell.props.accessibilityLabel).toContain('weigh-in');
  });

  // Standards sweep, 2026-11-19.
  it('draws a weigh-in as a hollow ring, not a second filled dot (WCAG 1.4.1)', async () => {
    const key = yesterdayKey();
    (mockHistory as { days: unknown[] }).days = [
      { dateKey: key, totalCalories: 500, totalProtein: 0, totalCarbs: 0, totalFat: 0, mealCount: 1, weightLb: 180, exercised: false },
    ];
    const screen = await render(<HistoryCalendar />);
    const cell = within(screen.getByTestId(`day-${key}`));
    const ring = StyleSheet.flatten(cell.getByTestId('mark-weighed', { includeHiddenElements: true }).props.style);
    const dot = StyleSheet.flatten(cell.getByTestId('mark-logged', { includeHiddenElements: true }).props.style);
    expect(ring.backgroundColor).toBe('transparent');
    expect(ring.borderWidth).toBeGreaterThan(0);
    expect(dot.borderWidth ?? 0).toBe(0);
  });

  it('the legend ring sits in its row before "weigh-in"; a cell ring sits under the number beside the verdict (S25 r11 HIST-1)', async () => {
    const key = yesterdayKey();
    (mockHistory as { days: unknown[] }).days = [
      { dateKey: key, totalCalories: 500, totalProtein: 0, totalCarbs: 0, totalFat: 0, mealCount: 1, weightLb: 180, exercised: false },
    ];
    const screen = await render(<HistoryCalendar />);
    // Absolute in the legend, the ring printed over its own label.
    expect(StyleSheet.flatten(screen.getByTestId('legend-weighed').props.style).position).toBeUndefined();
    const cell = within(screen.getByTestId(`day-${key}`));
    const ringEl = cell.getByTestId('mark-weighed', { includeHiddenElements: true });
    // In flow, not hung off the number's corner (r8-r10: it touched the next day).
    expect(StyleSheet.flatten(ringEl.props.style).position).toBeUndefined();
    // One row of marks: the ring shares the verdict's row.
    const verdict = cell.getByTestId('mark-logged', { includeHiddenElements: true });
    expect(ringEl.parent).toBe(verdict.parent);
  });

  // S25 r2 HIST-1: a logged day with no verdict (today, or no profile) used
  // the "on target" dot with no legend entry, so today read as on target.
  it('wears the shared pushed-screen header: title in the bar, the shared back (S25 r3 SHELL-1)', async () => {
    const screen = await render(<HistoryCalendar />);
    expect(screen.getByTestId('history-header-title')).toHaveTextContent('History');
    const back = screen.getByTestId('history-back');
    expect(back.props.accessibilityLabel).toBe('Back');
  });

  it('a logged day without a verdict has its own glyph, named in the legend, at 12pt', async () => {
    const key = yesterdayKey();
    (mockHistory as { days: unknown[] }).days = [
      { dateKey: key, totalCalories: 500, totalProtein: 0, totalCarbs: 0, totalFat: 0, mealCount: 1, weightLb: null, exercised: false },
    ];
    const screen = await render(<HistoryCalendar />);
    const mark = within(screen.getByTestId(`day-${key}`)).getByTestId('mark-logged', { includeHiddenElements: true });
    // An Ionicons glyph fills ~60% of its box: a 22 box draws ~13pt marks
    // (S25 r3 HIST-1 — at 12 they were 7–9pt; r5 — at 18, ~10pt).
    expect(StyleSheet.flatten(mark.props.style).fontSize).toBeGreaterThanOrEqual(22);
    // Its own glyph — the glyph map cannot give "logged" the "on target" dot.
    const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'app', 'history', 'index.tsx'), 'utf8') as string;
    const on = /\bon: '([\w-]+)'/.exec(src)?.[1];
    const logged = /\blogged: '([\w-]+)'/.exec(src)?.[1];
    expect(on).toBeTruthy();
    expect(logged).toBeTruthy();
    expect(logged).not.toBe(on);
    expect(screen.getByTestId('legend-logged')).toHaveTextContent(/logged/);
  });

  it('a recent row shows its unit and says its calories in the name', async () => {
    const key = yesterdayKey();
    (mockHistory as { days: unknown[] }).days = [
      { dateKey: key, totalCalories: 1850, totalProtein: 0, totalCarbs: 0, totalFat: 0, mealCount: 2, weightLb: null, exercised: false },
    ];
    const screen = await render(<HistoryCalendar />);
    const row = screen.getByTestId(`recent-${key}`);
    expect(row).toHaveTextContent(/1,850 kcal/);
    expect(row.props.accessibilityLabel).toMatch(/, 1,850 calories logged, 2 entries$/);
  });

  it('a recent row names everything it shows: entries, the workout and the weight, spoken (S25 r10)', async () => {
    const key = yesterdayKey();
    (mockHistory as { days: unknown[] }).days = [
      { dateKey: key, totalCalories: 1464, totalProtein: 0, totalCarbs: 0, totalFat: 0, mealCount: 3, weightLb: 178.5, exercised: true },
    ];
    const screen = await render(<HistoryCalendar />);
    const row = screen.getByTestId(`recent-${key}`);
    expect(row).toHaveTextContent(/3 entries/);
    expect(row.props.accessibilityLabel).toMatch(/, 1,464 calories logged, 3 entries, trained, weighed 178\.5 pounds$/);
  });

  // S25 r26 HIS-7: "4 entries · trained · 179.1 lb" wrapped the weight alone
  // onto a second line, so only trained days' rows grew. Weight first,
  // "trained" last, tighter dots.
  it('a recent row reads weight, entries, then trained, on one tight line', async () => {
    const key = yesterdayKey();
    (mockHistory as { days: unknown[] }).days = [
      { dateKey: key, totalCalories: 2137, totalProtein: 0, totalCarbs: 0, totalFat: 0, mealCount: 4, weightLb: 179.1, exercised: true },
    ];
    const screen = await render(<HistoryCalendar />);
    expect(screen.getByTestId(`recent-sub-${key}`)).toHaveTextContent(/^179\.1 lb · 4 entries · trained$/);
  });

  it('a trained-only day still opens with a capital', async () => {
    const key = yesterdayKey();
    (mockHistory as { days: unknown[] }).days = [
      { dateKey: key, totalCalories: 0, totalProtein: 0, totalCarbs: 0, totalFat: 0, mealCount: 0, weightLb: null, exercised: true },
    ];
    const screen = await render(<HistoryCalendar />);
    expect(screen.getByTestId(`recent-sub-${key}`)).toHaveTextContent(/^Trained$/);
  });

  it('the legend is one stop that says its marks in words, no glyph of its own (S25 r10)', async () => {
    (mockHistory as { days: unknown[] }).days = [];
    const screen = await render(<HistoryCalendar />);
    const legend = screen.getByTestId('history-legend');
    expect(legend.props.accessible).toBe(true);
    expect(legend.props.accessibilityLabel).toBe(
      'Calendar marks: over target, under target, on target, within 25 calories, weigh-in, no mark: nothing logged, or today',
    );
    // The legend's carets and dot draw from the icon font's private-use area.
    expect(screen.queryAllByText(/[\uE000-\uF8FF]/)).toHaveLength(0);
  });

  it('the empty state offers "Log food", through Today\'s openAdd route', async () => {
    (mockHistory as { days: unknown[] }).days = [];
    const screen = await render(<HistoryCalendar />);
    await fireEvent.press(screen.getByTestId('history-empty-log'));
    expect(mockNavigate).toHaveBeenCalledWith({ pathname: '/(app)', params: { openAdd: expect.any(String) } });
  });

  // S25 r5 HIST-1.
  it('opens on the last five weeks, ending this week, with nothing after it', async () => {
    const screen = await render(<HistoryCalendar />);
    expect(screen.getByText('Last 5 weeks')).toBeTruthy();
    expect(screen.getByTestId(`day-${todayKey()}`)).toBeTruthy();
    expect(screen.getByTestId(`day-${yesterdayKey()}`)).toBeTruthy();
    expect(screen.queryByTestId('month-next')).toBeNull();
    // A month back, and forward again onto the recent view.
    await fireEvent.press(screen.getByTestId('month-prev'));
    expect(screen.queryByText('Last 5 weeks')).toBeNull();
    await fireEvent.press(screen.getByTestId('month-next'));
    expect(screen.getByText('Last 5 weeks')).toBeTruthy();
  });

  // S25 r7 TL-17: the rolling view ran "1…30 then 1" with no month anywhere.
  it('names the month on the first cell and on every 1st of the rolling view', async () => {
    const screen = await render(<HistoryCalendar />);
    const first = new Date();
    first.setDate(1);
    const key = `${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, '0')}-01`;
    const label = first.toLocaleDateString('en-US', { month: 'short' });
    expect(screen.getByTestId(`day-month-${key}`)).toHaveTextContent(new RegExp(`^${label} 1$`));
    expect(screen.getAllByTestId(/^day-month-/).length).toBeGreaterThanOrEqual(1);
  });

  it('today opens Today, not a second layout of it; other days open the day screen', async () => {
    (mockHistory as { days: unknown[] }).days = [
      { dateKey: todayKey(), totalCalories: 900, totalProtein: 0, totalCarbs: 0, totalFat: 0, mealCount: 1, weightLb: null, exercised: false },
    ];
    const screen = await render(<HistoryCalendar />);
    // Today is not over: no mark, so no fifth legend symbol for it.
    expect(within(screen.getByTestId(`day-${todayKey()}`)).queryByTestId('mark-logged', { includeHiddenElements: true })).toBeNull();
    expect(screen.queryByTestId('legend-logged')).toBeNull();
    await fireEvent.press(screen.getByTestId(`day-${todayKey()}`));
    expect(mockNavigate).toHaveBeenCalledWith('/(app)');
    expect(mockPush).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId(`recent-${todayKey()}`));
    expect(mockPush).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId(`day-${yesterdayKey()}`));
    expect(mockPush).toHaveBeenCalledWith(`/history/${yesterdayKey()}`);
  });
});
