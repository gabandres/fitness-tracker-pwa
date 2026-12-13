/**
 * The third Today re-score (2026-10-05): water taps that no longer lose an
 * increment to a stale prop (B3), the + menu's Scan waiting out the menu's
 * dismissal (B1), and the History day's target line, Magic Tap Undo and
 * loading shape (Usability 4, Accessibility 8, Visual 14).
 */
import React from 'react';
import { act, fireEvent, renderWithProviders as render } from '@/test-utils';
import { type DailyLog, dayBoundaryOf } from '@macrolog/core';

const mockNavigate = jest.fn();
const mockSetParams = jest.fn();
const mockAct = jest.fn(() => true);
let mockProfile: Record<string, unknown> | null = null;
let mockLoading = false;
let mockMenuActions: { key: string; onPress: () => void }[] = [];
let mockDateParam = '2026-09-20';

// The per-day target record hooks (2026-10-08) open their own focus-gated
// listeners; these screens are tested without a navigator, so they read none.
jest.mock('@/hooks/useTargetHistory', () => ({
  useTargetHistory: () => ({ notice: null, ack: jest.fn() }),
}));
jest.mock('@/hooks/useDayTargetRecord', () => ({ useDayTargetRecord: () => null }));

jest.mock('@/components/BottomSheet', () => require('./js-sheet').jsSheetModule());
jest.mock('@/components/Toast', () => ({
  ToastSheetHost: () => null,
  useToast: () => ({ show: jest.fn(), act: mockAct }),
  ToastProvider: ({ children }: { children: React.ReactNode }) => children,
}));
// The + button's iOS branch: the native menu, reduced to its actions.
jest.mock('@/components/ContextMenu', () => ({
  CONTEXT_MENUS: true,
  ContextMenu: ({ children, actions }: { children: React.ReactNode; actions: { key: string; onPress: () => void }[] }) => {
    mockMenuActions = actions;
    return children;
  },
}));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  router: { navigate: (...a: unknown[]) => mockNavigate(...a) },
  usePathname: () => '/',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn(), setParams: mockSetParams }),
  useLocalSearchParams: () => ({ date: mockDateParam }),
  Stack: { Screen: ({ options }: { options?: { headerTitle?: () => React.ReactNode } }) => options?.headerTitle?.() ?? null },
}));
jest.mock('@/lib/auth', () => ({
  useAuth: () => ({ user: { uid: 'u1' }, profile: mockProfile }),
}));
jest.mock('@/lib/ledger', () => ({
  addLogWithId: jest.fn(),
  recordMilestone: jest.fn(),
  subscribeMilestones: () => () => {},
}));
jest.mock('@/lib/pending-logs', () => ({ undoAdds: jest.fn(), addLogDurably: jest.fn() }));
jest.mock('@/lib/haptics', () => ({ tap: jest.fn(), success: jest.fn(), warning: jest.fn(), selection: jest.fn(), tapThenOutcome: jest.fn(), removed: jest.fn() }));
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
  mealLabel: 'Chicken bowl',
  mealType: 'lunch',
  date: new Date(2026, 8, 20, 12, 30),
};
const mockBoundary = dayBoundaryOf(null);
jest.mock('@/hooks/useHistory', () => ({
  useHistory: () => ({
    loading: mockLoading,
    error: null,
    days: [],
    logs: [mockLunch],
    weights: {},
    presets: [],
    customFoods: [],
    boundary: mockBoundary,
    ensureMonthLoaded: jest.fn(),
    olderMonths: { loading: false, error: null },
    addEntry: jest.fn(),
    updateEntry: jest.fn(),
    deleteEntry: jest.fn(),
    addPreset: jest.fn(),
    deletePreset: jest.fn(),
    addCustomFood: jest.fn(),
    deleteCustomFood: jest.fn(),
  }),
}));

import DayDetail from '@/app/history/[date]';
import { DailyMetrics, nextPendingWater, waterBase } from '@/components/DailyMetrics';
import { LogSpeedDial } from '@/components/LogSpeedDial';

beforeEach(() => {
  mockNavigate.mockClear();
  mockAct.mockClear();
  mockProfile = null;
  mockLoading = false;
  mockDateParam = '2026-09-20';
});

describe('waterBase — a tap adds to the newest total written (B3)', () => {
  it('uses the prop when nothing is pending, or the pending record has expired', () => {
    expect(waterBase(16, null, 0)).toBe(16);
    expect(waterBase(16, { stale: [16], latest: 24, at: 0 }, 10_000)).toBe(16);
  });

  it('builds on the pending total while the prop still shows a value it wrote over', () => {
    // 16 → +8 written; the snapshot has not re-rendered yet.
    const p1 = nextPendingWater(16, null, 16, 24, 0);
    expect(p1).toEqual({ stale: [16], latest: 24, at: 0 });
    expect(waterBase(16, p1, 100)).toBe(24);
    // A second tap before any snapshot: 24 → 32, and 24 joins the stale set,
    // so the echo of the FIRST write cannot become the base either.
    const p2 = nextPendingWater(16, p1, 24, 32, 100);
    expect(p2.stale).toEqual([16, 24]);
    expect(waterBase(24, p2, 200)).toBe(32);
  });

  it('lets the prop win once it moves anywhere the component did not write', () => {
    const p = { stale: [16], latest: 24, at: 0 };
    // Another device set 40.
    expect(waterBase(40, p, 100)).toBe(40);
    expect(nextPendingWater(40, p, 40, 48, 100)).toEqual({ stale: [40], latest: 48, at: 100 });
  });

  it('two quick taps on the same stale prop both land', async () => {
    const onAddWater = jest.fn();
    const view = await render(
      <DailyMetrics
        water={16}
        sleep={null}
        fastStartedAt={null}
        onAddWater={onAddWater}
        onSetSleep={() => {}}
        onStartFast={() => {}}
        onBreakFast={() => {}}
      />,
    );
    await fireEvent.press(view.getByTestId('water-plus-8'));
    await fireEvent.press(view.getByTestId('water-plus-8'));
    expect(onAddWater.mock.calls.map((c) => c[0])).toEqual([24, 32]);
  });
});

describe('History day — re-score 3', () => {
  it('holds the calorie total against the target, read in the same stop', async () => {
    mockProfile = { targetMode: 'custom', manualCaloriesTarget: 2100, manualProteinTarget: 145, profileCompleted: true };
    const view = await render(<DayDetail />);
    expect(view.getByTestId('day-calorie-target')).toHaveTextContent('of 2,100 kcal');
    // S25 r4 DAY-1: one stop per goal — name, total, target, and where the
    // day ended against it, in Today's left/over words.
    // A closed day says it is closed (S25 r5 DAY-2), in Today's word "left" (r8 NAME-1).
    expect(view.getByLabelText("Calories, 640 of 2,100 kcal, 1,460 kcal under target")).toBeTruthy();
    // Protein against its own target too (S25 r3 DAY-1), in its own column.
    expect(view.getByTestId('day-protein-target')).toHaveTextContent(/^of \d[\d,]* g$/);
    expect(view.getByTestId('day-protein-status')).toHaveTextContent(/g short of target|Target met/);
  });

  it('says when the day went over the calorie target (S25 r4 DAY-1)', async () => {
    mockProfile = { targetMode: 'custom', manualCaloriesTarget: 2100, manualProteinTarget: 145, profileCompleted: true };
    const lunch = mockLunch as { calories: number; protein?: number };
    lunch.calories = 2400;
    lunch.protein = 160;
    try {
      const view = await render(<DayDetail />);
      expect(view.getByTestId('day-kcal-status')).toHaveTextContent('300 kcal over');
      expect(view.getByTestId('day-protein-status')).toHaveTextContent('Target met');
    } finally {
      lunch.calories = 640;
      lunch.protein = 42;
    }
  });

  // 2026-12-11: a floor/ceiling range with a protein minimum. Under the floor
  // and over the ceiling are said in those words; protein between the minimum
  // and the target is a good day, only under the minimum is flagged.
  it.each([
    // UX r2 U-HIER-3: the range is the line above; the status says only "In range".
    [1900, 125, 'In range', '122 g minimum met'],
    [2100, 110, '100 kcal over the 2,000 ceiling', '12 g under the 122 g minimum'],
    [640, 42, '1,210 kcal under the 1,850 floor', '80 g under the 122 g minimum'],
    [1950, 140, 'In range', 'Target met'],
  ])('a range day at %i kcal / %i g reads "%s" and "%s"', async (kcal, protein, kcalText, proteinText) => {
    mockProfile = {
      targetMode: 'custom', manualCaloriesTarget: 1850, manualProteinTarget: 135, profileCompleted: true,
      homePlan: { nutrition: [{ from: '2026-09-01', to: '2026-09-30', kcalMin: 1850, kcalMax: 2000, proteinTarget: 135, proteinFloor: 122 }] },
    };
    const lunch = mockLunch as { calories: number; protein?: number };
    lunch.calories = kcal;
    lunch.protein = protein;
    try {
      const view = await render(<DayDetail />);
      expect(view.getByTestId('day-kcal-status')).toHaveTextContent(kcalText);
      expect(view.getByTestId('day-protein-status')).toHaveTextContent(proteinText);
    } finally {
      lunch.calories = 640;
      lunch.protein = 42;
    }
  });

  // UX r1 N-FIGURE-1/-2: a range day's references are the plan's — the range
  // for calories, the window's own protein target (165) over the usual one (145).
  it('a range day holds calories against the range and protein against the plan target', async () => {
    mockProfile = {
      targetMode: 'custom', manualCaloriesTarget: 2331, manualProteinTarget: 145, profileCompleted: true,
      homePlan: { nutrition: [{ from: '2026-09-01', to: '2026-09-30', kcalMin: 2050, kcalMax: 2300, proteinTarget: 165, proteinFloor: 150 }] },
    };
    const lunch = mockLunch as { calories: number; protein?: number };
    lunch.calories = 2008;
    lunch.protein = 150;
    try {
      const view = await render(<DayDetail />);
      // Joined either side of the dash: the range never breaks inside (UX r3 ignia-s-yesterday-U-OTHER-1).
      expect(view.getByTestId('day-calorie-target')).toHaveTextContent('range 2,050\u2060–\u20602,300 kcal');
      expect(view.getByTestId('day-kcal-status')).toHaveTextContent('42 kcal under the 2,050 floor');
      expect(view.getByTestId('day-protein-target')).toHaveTextContent('of 165 g');
      expect(view.getByTestId('day-protein-status')).toHaveTextContent('150 g minimum met');
    } finally {
      lunch.calories = 640;
      lunch.protein = 42;
    }
  });

  it('shows no target before the profile is there — never the seed', async () => {
    const view = await render(<DayDetail />);
    expect(view.queryByTestId('day-calorie-target')).toBeNull();
    expect(view.queryByTestId('day-protein-target')).toBeNull();
    expect(view.getByLabelText('Calories, 640 kcal')).toBeTruthy();
  });

  // S25 r23 DAY-3: a past day with nothing logged is not a deficit. The
  // calendar ("no mark: nothing logged"), Trends' shading and the glossary
  // ("counted at target") all treat it as unlogged; so does the day card.
  describe('a past day with nothing logged (S25 r23 DAY-3)', () => {
    const profile = { targetMode: 'custom', manualCaloriesTarget: 2100, manualProteinTarget: 145, profileCompleted: true };
    afterEach(() => jest.useRealTimers());

    it('says "Nothing logged" in both columns and that the week counts it at target', async () => {
      // Wednesday Sep 23; Monday Sep 21 is earlier this week and empty.
      jest.useFakeTimers({ advanceTimers: true, now: new Date(2026, 8, 23, 10) });
      mockProfile = profile;
      mockDateParam = '2026-09-21';
      const view = await render(<DayDetail />);
      expect(view.getByTestId('day-kcal-status')).toHaveTextContent('Nothing logged');
      expect(view.getByTestId('day-protein-status')).toHaveTextContent('Nothing logged');
      expect(view.queryByText(/under target|short of target/)).toBeNull();
      expect(view.getByTestId('day-counted-at-target')).toHaveTextContent("Counted at target in this week's budget");
      expect(view.queryByTestId('day-carbs-fat')).toBeNull();
      // S25 r24 HIS-5: no reconstructed "of 2,100 kcal" / "of 145 g" over an
      // empty day; Trends draws that day at today's target.
      expect(view.queryByTestId('day-calorie-target')).toBeNull();
      expect(view.queryByTestId('day-protein-target')).toBeNull();
      expect(view.queryByText(/^of 2,100/)).toBeNull();
      // S25 r25 DAY-4: "0 kcal" on one line, as Protein's "0 g"; no lone "kcal".
      expect(view.getByText('0\u00a0kcal')).toBeTruthy();
      expect(view.queryByText(/^kcal$/)).toBeNull();
      expect(view.getByText('0 g')).toBeTruthy();
    });

    it('a past week says "Nothing logged" with no budget line', async () => {
      jest.useFakeTimers({ advanceTimers: true, now: new Date(2026, 8, 23, 10) });
      mockProfile = profile;
      mockDateParam = '2026-09-14';
      const view = await render(<DayDetail />);
      expect(view.getByTestId('day-kcal-status')).toHaveTextContent('Nothing logged');
      expect(view.queryByTestId('day-counted-at-target')).toBeNull();
    });

    it('a logged day keeps its under-target line', async () => {
      jest.useFakeTimers({ advanceTimers: true, now: new Date(2026, 8, 23, 10) });
      mockProfile = profile;
      const view = await render(<DayDetail />);
      expect(view.getByTestId('day-kcal-status')).toHaveTextContent('1,460 kcal under target');
      expect(view.getByTestId('day-carbs-fat')).toBeTruthy();
      expect(view.getByTestId('day-calorie-target')).toHaveTextContent('of 2,100 kcal');
    });
  });

  it('runs the live toast action on Magic Tap', async () => {
    const view = await render(<DayDetail />);
    await fireEvent(view.getByTestId('day-detail'), 'magicTap');
    expect(mockAct).toHaveBeenCalledTimes(1);
  });

  it('loads into the day’s shape, announced once, not a bare spinner', async () => {
    mockLoading = true;
    const view = await render(<DayDetail />);
    const skeleton = view.getByTestId('day-skeleton');
    expect(skeleton.props.accessibilityLabel).toBe('Loading this day');
    expect(skeleton.props.accessibilityState).toEqual({ busy: true });
  });
});

// Last in the file: its fake timers outlive `useRealTimers` for the
// provider-wrapped renders that follow.
describe('LogSpeedDial — the native menu (B1)', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('Scan waits for the menu to finish closing before presenting /scan', async () => {
    await render(<LogSpeedDial />);
    const scan = mockMenuActions.find((a) => a.key === 'scan');
    expect(scan).toBeTruthy();
    scan!.onPress();
    expect(mockNavigate).not.toHaveBeenCalled();
    act(() => {
      jest.advanceTimersByTime(300);
    });
    expect(mockNavigate).toHaveBeenCalledWith('/scan');
  });
});
