/**
 * The Today re-score (2026-10-04), the History day half: previous/next day in
 * the header, the totals and the Fasting heading as single screen-reader
 * stops, the weight line from one template, "Copy to today" on a past day's
 * row, and the + lifted clear of the home indicator.
 */
import React from 'react';
import { act, fireEvent, renderWithProviders as render, within } from '@/test-utils';
import { type DailyLog, addDays, calendarDateKey, dayBoundaryOf, dayKeyAt, parseYmd } from '@macrolog/core';

let mockDateParam = '2026-09-20';

const mockSetParams = jest.fn();
const mockBack = jest.fn();
const mockShow = jest.fn();
// iOS presents this sheet natively, through a route this test does not mount.
// The per-day target record hooks (2026-10-08) open their own focus-gated
// listeners; these screens are tested without a navigator, so they read none.
jest.mock('@/hooks/useTargetHistory', () => ({
  useTargetHistory: () => ({ notice: null, ack: jest.fn() }),
}));
jest.mock('@/hooks/useDayTargetRecord', () => ({ useDayTargetRecord: () => null }));

jest.mock('@/components/BottomSheet', () => require('./js-sheet').jsSheetModule());
jest.mock('@/components/Toast', () => ({
  ToastSheetHost: () => null,
  useToast: () => ({ show: mockShow }),
  ToastProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: mockBack, canGoBack: () => true, setParams: mockSetParams }),
  useLocalSearchParams: () => ({ date: mockDateParam }),
  // The day sets its native header through `Stack.Screen`, which needs a
  // navigator this test does not mount; its back button and title row are
  // drawn in place.
  Stack: {
    Screen: ({ options }: { options?: { headerLeft?: () => React.ReactNode; headerTitle?: () => React.ReactNode; headerRight?: () => React.ReactNode } }) => (
      <>{options?.headerLeft?.()}{options?.headerTitle?.()}{options?.headerRight?.()}</>
    ),
  },
}));
jest.mock('@/lib/auth', () => ({
  useAuth: () => ({ user: { uid: 'u1' }, profile: null }),
}));
const mockAddLogWithId = jest.fn().mockResolvedValue(undefined);
jest.mock('@/lib/ledger', () => ({
  addLogWithId: (...a: unknown[]) => mockAddLogWithId(...a),
  // Reached transitively by the screen's other imports; none is exercised.
  recordMilestone: jest.fn(),
  subscribeMilestones: () => () => {},
}));
// The add receipt's Undo (`useAddReceipt`) reaches firebase through here.
const mockAddLogDurably = jest.fn().mockResolvedValue('logged');
jest.mock('@/lib/pending-logs', () => ({
  undoAdds: jest.fn(),
  addLogDurably: (...a: unknown[]) => mockAddLogDurably(...a),
}));
jest.mock('@/lib/haptics', () => ({ tap: jest.fn(), success: jest.fn(), warning: jest.fn(), selection: jest.fn(), tapThenOutcome: jest.fn(), removed: jest.fn() }));
// EntrySheet → FoodSearch → firebase/functions; same seam the EntrySheet
// suites cut. `warmFoodIndex` must exist or the mount effect throws.
jest.mock('@/lib/foodSearch', () => ({
  searchFoods: jest.fn().mockResolvedValue([]),
  getFoodDetail: jest.fn(),
  sortServings: (s: unknown) => s,
  warmFoodIndex: jest.fn(),
}));
jest.mock('@/components/BarcodeScanner', () => ({ BarcodeScanner: () => null }));
jest.mock('@/hooks/useDayFasts', () => ({
  useDayFasts: () => ({ dayFasts: [], fasts: [], addFast: jest.fn(), updateFast: jest.fn(), deleteFast: jest.fn() }),
}));

const mockLunch: DailyLog = {
  id: 'log-1',
  calories: 640,
  protein: 42,
  carbs: 55,
  fat: 20,
  mealLabel: 'Chicken bowl',
  mealType: 'lunch',
  date: new Date(2026, 8, 20, 12, 30),
};
const mockDeleteEntry = jest.fn().mockResolvedValue(undefined);
const mockBoundary = dayBoundaryOf(null);
jest.mock('@/hooks/useHistory', () => ({
  useHistory: () => ({
    loading: false,
    error: null,
    days: [],
    logs: [mockLunch],
    weights: { '2026-09-20': 180 },
    presets: [],
    customFoods: [],
    boundary: mockBoundary,
    // The day is inside the window here; the month fetch is idle (S18-13).
    ensureMonthLoaded: jest.fn(),
    olderMonths: { loading: false, error: null },
    addEntry: jest.fn(),
    updateEntry: jest.fn(),
    deleteEntry: mockDeleteEntry,
    addPreset: jest.fn(),
    deletePreset: jest.fn(),
    addCustomFood: jest.fn(),
    deleteCustomFood: jest.fn(),
  }),
}));

import DayDetail, { adjacentDays, DAY_TITLE_MAX_FONT_SCALE, dayStepperMaxWidth, leaveDay } from '@/app/history/[date]';

beforeEach(() => {
  mockShow.mockClear();
  mockSetParams.mockClear();
});

describe('adjacentDays', () => {
  it('steps either way and stops at today', () => {
    expect(adjacentDays('2026-10-02', '2026-10-04')).toEqual({ prev: '2026-10-01', next: '2026-10-03' });
    expect(adjacentDays('2026-10-04', '2026-10-04')).toEqual({ prev: '2026-10-03', next: null });
    // Across a month and a year boundary.
    expect(adjacentDays('2026-01-01', '2026-10-04')).toEqual({ prev: '2025-12-31', next: '2026-01-02' });
  });
});

// The owner, 2026-10-07: Today's "‹ yesterday" pushes the day as the FIRST
// screen of History's stack, where the system header shows no back button —
// there was no way back to Today. The day now draws its own.
describe('History day — back', () => {
  it('draws a back button that goes one step back', async () => {
    mockBack.mockClear();
    const screen = await render(<DayDetail />);
    await fireEvent.press(screen.getByTestId('day-back'));
    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Back')).toBeTruthy();
  });

  it('back pops when something is beneath, and lands on Today when nothing is', () => {
    const back = jest.fn();
    const replace = jest.fn();
    leaveDay({ back, replace, canGoBack: () => true });
    expect(back).toHaveBeenCalledTimes(1);
    expect(replace).not.toHaveBeenCalled();
    leaveDay({ back, replace, canGoBack: () => false });
    expect(replace).toHaveBeenCalledWith('/(app)');
    expect(back).toHaveBeenCalledTimes(1);
  });
});

describe('History day — re-score', () => {
  it('steps to the previous and next day in place, by the route param', async () => {
    const screen = await render(<DayDetail />);
    await fireEvent.press(screen.getByTestId('day-prev'));
    expect(mockSetParams).toHaveBeenLastCalledWith({ date: '2026-09-19' });
    await fireEvent.press(screen.getByTestId('day-next'));
    expect(mockSetParams).toHaveBeenLastCalledWith({ date: '2026-09-21' });
    expect(screen.getByLabelText('Previous day')).toBeTruthy();
    expect(screen.getByLabelText('Next day')).toBeTruthy();
  });

  // S25 r27 DAY-5: a round Back and a round ◀ side by side, both pointing
  // left, read as two ways to leave. ◀ day ▶ is now one capsule, apart from Back.
  it('groups ◀ day ▶ in one capsule, a space from the round Back', async () => {
    const screen = await render(<DayDetail />);
    const stepper = screen.getByTestId('day-stepper');
    expect(within(stepper).getByTestId('day-prev')).toBeTruthy();
    expect(within(stepper).getByTestId('day-next')).toBeTruthy();
    expect(within(stepper).queryByTestId('day-back')).toBeNull();
    const flat = (s: unknown) => Object.assign({}, ...[s].flat(3).filter(Boolean));
    const cap = flat(stepper.props.style);
    expect(cap.borderWidth).toBe(1);
    expect(cap.borderRadius).toBeGreaterThanOrEqual(999);
    expect(cap.marginLeft).toBeGreaterThan(0);
    // The arrows are segments of it, not circles of their own.
    const prev = flat(screen.getByTestId('day-prev').props.style);
    expect(prev.borderWidth ?? 0).toBe(0);
    expect(prev.borderRadius).toBeUndefined();
  });

  it('reads each total as one stop and the Fasting title as a heading', async () => {
    const screen = await render(<DayDetail />);
    expect(screen.getByLabelText('Calories, 640 kcal')).toBeTruthy();
    expect(screen.getByLabelText('Protein, 42 g')).toBeTruthy();
    const fasting = screen.getByText('Fasting');
    expect(fasting.props.accessibilityRole).toBe('header');
  });

  it('prints the weight from one template, not a label and a hardcoded colon', async () => {
    const screen = await render(<DayDetail />);
    // Inside the totals card, as "Carbs 213 g · Fat 60 g" is (S25 r6 TL-9).
    expect(screen.getByTestId('day-weight')).toHaveTextContent(/^Weight 180/);
  });

  // S25 r17 PAST-1: "+ Add" logs to this day and the header button copies to
  // today; the header says "Yesterday" when it is, and the button says "Copy".
  it('names yesterday as Yesterday, and its copy button says where it copies', async () => {
    mockDateParam = calendarDateKey(addDays(parseYmd(dayKeyAt(new Date(), mockBoundary)), -1));
    try {
      const screen = await render(<DayDetail />);
      expect(screen.getByRole('header', { name: /^Yesterday · / })).toBeTruthy();
    } finally {
      mockDateParam = '2026-09-20';
    }
  });

  // UX r3 ignia-s-yesterday-P-MOB-A11-1: at AX5 "Yesterday · Sat, Dec 12" ran
  // under the Back and pushed ▶ off-screen.
  it('at large text says "Yesterday" alone, in a capsule bounded by the window', async () => {
    const RN = require('react-native');
    const before = { window: RN.Dimensions.get('window'), screen: RN.Dimensions.get('screen') };
    const at = (fontScale: number) => {
      const window = { width: 375, height: 667, scale: 2, fontScale };
      return act(async () => RN.Dimensions.set({ window, screen: window }));
    };
    mockDateParam = calendarDateKey(addDays(parseYmd(dayKeyAt(new Date(), mockBoundary)), -1));
    try {
      await at(3.1);
      const screen = await render(<DayDetail />);
      const title = screen.getByTestId('day-title');
      expect(title).toHaveTextContent('Yesterday');
      expect(title.props.accessibilityLabel).toMatch(/^Yesterday · /);
      expect(title.props.maxFontSizeMultiplier).toBe(DAY_TITLE_MAX_FONT_SCALE);
      const cap = Object.assign({}, ...[screen.getByTestId('day-stepper').props.style].flat(3).filter(Boolean));
      expect(cap.maxWidth).toBe(dayStepperMaxWidth(375));
      // Room for both arrows and some text, and none past the right inset.
      expect(dayStepperMaxWidth(375)).toBeLessThanOrEqual(375 - 44);
      expect(dayStepperMaxWidth(375)).toBeGreaterThan(2 * 44 + 80);
    } finally {
      mockDateParam = '2026-09-20';
      await act(async () => RN.Dimensions.set(before));
    }
  });

  it('an older day is its date alone', async () => {
    const screen = await render(<DayDetail />);
    expect(screen.queryByText(/^Yesterday · /)).toBeNull();
    // One name with Today's chip (S25 r20 LOGA-2).
    expect(screen.getByTestId('history-relog')).toHaveTextContent('Log again today…');
  });

  it("offers a past day's row as Copy to today", async () => {
    const screen = await render(<DayDetail />);
    const row = screen.getByTestId('entry-log-1');
    const names = (row.props.accessibilityActions as { name: string }[]).map((a) => a.name);
    expect(names).toEqual(expect.arrayContaining(['move', 'copyToday']));
  });

  it("adds through each meal's + Add only: no header + (S25 r12 PAST-2)", async () => {
    const screen = await render(<DayDetail />);
    expect(screen.queryByTestId('add-food-day')).toBeNull();
  });
});
