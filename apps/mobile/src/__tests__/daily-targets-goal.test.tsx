import React from 'react';
import { act, fireEvent, renderWithProviders as render } from '@/test-utils';
import type { TdeeResult } from '@macrolog/core';

/**
 * The goal and its pace live on Daily targets since S25 (SET-3). The Settings
 * row that opens this screen said "Goal: Lose fat", and the screen could not
 * change it — the goal sat on Refine, below height, age and activity.
 *
 * Moved from `refine-goal.test.tsx` and `refine-pace-floor.test.tsx` with the
 * fields (same testIDs), plus what is new here: an unchanged goal writes
 * nothing, and the doctor line (A73, SET-12).
 */
const mockSaveTargetMode = jest.fn().mockResolvedValue(undefined);
let mockProfile: Record<string, unknown> = {};

const mockGuard: { on: boolean } = { on: false };
jest.mock('@/components/ConfirmSheet', () => ({ ConfirmHost: () => null, confirm: jest.fn() }));
jest.mock('expo-router/react-navigation', () => ({
  useNavigation: () => ({ dispatch: jest.fn(), setOptions: (o: object) => require('@/test-support/native-header').setHeaderOptions(o) }),
  usePreventRemove: (on: boolean) => {
    mockGuard.on = on;
  },
}));
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), push: jest.fn(), replace: jest.fn(), canGoBack: () => true }),
  usePathname: () => '/daily-targets',
}));
jest.mock('@/lib/auth', () => ({
  useAuth: () => ({ user: { uid: 'u1' }, profile: mockProfile }),
}));
jest.mock('@/lib/ledger', () => ({
  saveTargetMode: (...args: unknown[]) => mockSaveTargetMode(...args),
}));

const tdee: TdeeResult = {
  trueTdee: 1870,
  newDailyTarget: 1850,
  weightChangeTrend: -0.1,
  source: 'measured',
  reliable: true,
  loggingCompletenessPct: 82,
  windowDays: 23,
  intakeDays: 23,
  spanDays: 28,
  outliersDropped: 0,
  measuredTdee: 1870,
  confidence: 1,
  avgDailyIntake: 1700,
  weightSlopeLbsPerDay: -0.0486,
  dailyDeficitAchieved: 170,
};

jest.mock('@/hooks/useDailyTargets', () => ({
  useDailyTargets: () => ({
    loaded: true,
    error: null,
    targets: { calorieTarget: 1850, proteinTarget: 150, proteinMinTarget: 150, currentWeight: 182, tdee },
  }),
}));

import DailyTargetsScreen from '@/app/daily-targets';
import { HeaderSlot, resetHeaderOptions } from '@/test-support/native-header';

// Save is in the native header since S25 r21 FORM-1: rendered by HeaderSlot.
beforeEach(() => resetHeaderOptions());

beforeEach(() => {
  mockSaveTargetMode.mockClear();
  mockProfile = { goalDirection: 'maintain', targetPaceLbsPerWeek: 0.8, calorieFloor: 1200 };
});

async function save(ui: Awaited<ReturnType<typeof render>>) {
  await act(async () => {
    await fireEvent.press(ui.getByTestId('targets-save'));
  });
}

describe('Daily targets — the goal and its pace', () => {
  it('opens on the stored goal; Maintain has no pace to set', async () => {
    const ui = await render(<><DailyTargetsScreen /><HeaderSlot /></>);
    expect(ui.getByTestId('refine-goal-maintain').props.accessibilityState.selected).toBe(true);
    expect(ui.getByTestId('refine-pace-maintain')).toBeTruthy();
    expect(ui.queryByTestId('refine-pace')).toBeNull();
    // No goal weight for a goal that has none.
    expect(ui.queryByTestId('targets-goal-weight')).toBeNull();
  });

  it('an untouched form has nothing to save (S25 r13 SET-6)', async () => {
    const ui = await render(<><DailyTargetsScreen /><HeaderSlot /></>);
    expect(mockGuard.on).toBe(false);
    expect(ui.getByTestId('targets-save').props.accessibilityState?.disabled).toBe(true);
    await save(ui);
    expect(mockSaveTargetMode).not.toHaveBeenCalled();
  });

  it('Lose brings back the stored pace, signed, and saves the goal with it', async () => {
    const ui = await render(<><DailyTargetsScreen /><HeaderSlot /></>);
    await fireEvent.press(ui.getByTestId('refine-goal-lose'));
    expect(mockGuard.on).toBe(true);
    expect(ui.getByTestId('refine-pace').props.children).toBe('Lose 0.8\u00a0lb a week');
    // A goal weight field appears for a goal that has one.
    expect(ui.getByTestId('targets-goal-weight')).toBeTruthy();
    await save(ui);
    expect(mockSaveTargetMode.mock.calls[0][2]).toEqual({ goalDirection: 'lose', paceLbsPerWeek: 0.8 });
  });

  it('a Lose pace cannot step down to 0 — that is Maintain, the button beside it', async () => {
    const ui = await render(<><DailyTargetsScreen /><HeaderSlot /></>);
    await fireEvent.press(ui.getByTestId('refine-goal-lose'));
    for (let i = 0; i < 5; i++) await fireEvent.press(ui.getByTestId('refine-pace-minus'));
    expect(ui.getByTestId('refine-pace').props.children).toBe('Lose 0.3\u00a0lb a week');
  });

  it('back to Maintain saves the goal; the ledger stores pace 0 for it', async () => {
    mockProfile = { goalDirection: 'lose', targetPaceLbsPerWeek: 0.8, calorieFloor: 1200 };
    const ui = await render(<><DailyTargetsScreen /><HeaderSlot /></>);
    await fireEvent.press(ui.getByTestId('refine-goal-maintain'));
    await save(ui);
    expect(mockSaveTargetMode.mock.calls[0][2]).toEqual({ goalDirection: 'maintain', paceLbsPerWeek: 0 });
  });

  it('says it is not medical advice, where the number is set (A73)', async () => {
    const ui = await render(<><DailyTargetsScreen /><HeaderSlot /></>);
    expect(ui.getByTestId('targets-doctor-note')).toHaveTextContent(/not medical advice/);
  });
});

/**
 * The pace stepper is a promise the target math is free to break: the target
 * is clamped at `calorieFloor`, so a floor near maintenance turns 0.75 lb/wk
 * into 0.04 and the screen used to say nothing. The note reads the LIVE
 * stepper and stays away when the floor costs nothing. The arithmetic itself
 * is `packages/core/src/pace-reality.test.ts`.
 */
describe('Daily targets — the floor-vs-pace conflict', () => {
  beforeEach(() => {
    mockProfile = { goalDirection: 'lose', targetPaceLbsPerWeek: 0.75, calorieFloor: 1850 };
  });

  it('names the pace the floor actually leaves', async () => {
    const ui = await render(<><DailyTargetsScreen /><HeaderSlot /></>);
    expect(ui.getByTestId('refine-pace-floor').props.children).toContain('0.04');
  });

  it('tracks the stepper, not the saved profile', async () => {
    const ui = await render(<><DailyTargetsScreen /><HeaderSlot /></>);
    await fireEvent.press(ui.getByTestId('refine-pace-minus'));
    await fireEvent.press(ui.getByTestId('refine-pace-minus'));
    expect(ui.getByTestId('refine-pace-floor').props.children).toContain('0.04');
  });

  it('says nothing when the floor is not costing anything', async () => {
    mockProfile = { goalDirection: 'lose', targetPaceLbsPerWeek: 0.75, calorieFloor: 1200 };
    const ui = await render(<><DailyTargetsScreen /><HeaderSlot /></>);
    expect(ui.queryByTestId('refine-pace-floor')).toBeNull();
  });

  it('calls out a floor at or above maintenance as no deficit at all', async () => {
    mockProfile = { goalDirection: 'lose', targetPaceLbsPerWeek: 0.75, calorieFloor: 2100 };
    const ui = await render(<><DailyTargetsScreen /><HeaderSlot /></>);
    expect(ui.getByTestId('refine-pace-floor').props.children).toContain('deficit');
  });
});
