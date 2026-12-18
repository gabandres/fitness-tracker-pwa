import { fireEvent, renderWithProviders as render, waitFor } from '@/test-utils';
import React from 'react';
import type { TdeeResult } from '@macrolog/core';

/**
 * Refine targets is "About you" since S25 (SET-3): the goal and its pace moved
 * to Daily targets (`daily-targets-goal.test.tsx`), beside the numbers they
 * move. This screen sends neither, so a save here cannot rewrite a goal or
 * re-round a pace. It never writes `targetMode` either (2026-10-15): refining
 * a height must not drop a user off their own targets.
 */

const tdee: TdeeResult = {
  trueTdee: 2105,
  newDailyTarget: 1850,
  weightChangeTrend: -2,
  source: 'measured',
  reliable: true,
  loggingCompletenessPct: 100,
  windowDays: 42,
  intakeDays: 42,
  spanDays: 42,
  outliersDropped: 0,
  measuredTdee: 2105,
  confidence: 1,
  avgDailyIntake: 1858,
  weightSlopeLbsPerDay: -0.07,
  dailyDeficitAchieved: 247,
};

const mockSaveRefined = jest.fn().mockResolvedValue(undefined);
let mockTargetMode: 'auto' | 'custom' = 'custom';
let mockAge = 33;

jest.mock('@/lib/auth', () => ({
  useAuth: () => ({
    user: { uid: 'u1', email: 'a@b.co' },
    profile: {
      sex: 'male',
      heightIn: 68,
      get age() {
        return mockAge;
      },
      activityLevel: 'moderate',
      targetPaceLbsPerWeek: 0.8,
      goalDirection: 'maintain',
      calorieFloor: 1850,
      get targetMode() {
        return mockTargetMode;
      },
    },
  }),
}));
jest.mock('@/hooks/useDailyTargets', () => ({
  useDailyTargets: () => ({ loaded: true, error: null, targets: { tdee, calorieTarget: 1850, proteinTarget: 140 } }),
}));
jest.mock('@/lib/ledger', () => ({
  getLatestDailyWeight: jest.fn().mockResolvedValue(153.6),
  saveRefinedTargets: (...a: unknown[]) => mockSaveRefined(...a),
}));
jest.mock('@/lib/ledger-ops', () => ({ writeDailyMetric: jest.fn() }));
jest.mock('@/lib/firebase', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({
  doc: jest.fn(),
  updateDoc: jest.fn().mockResolvedValue(undefined),
  serverTimestamp: () => ({}),
}));
jest.mock('@/lib/activity-suggestion', () => ({
  useActivitySuggestion: () => ({
    suggestion: null,
    guidance: { kind: 'none' },
    decline: jest.fn(),
    accept: jest.fn(),
    connect: jest.fn(),
    connecting: false,
  }),
}));
// The discard guard (A31): capture what the screen hands `usePreventRemove`.
const mockGuard: { on: boolean; cb: ((e: { data: { action: unknown } }) => void) | null } = { on: false, cb: null };
const mockDispatch = jest.fn();
const mockConfirm = jest.fn();
jest.mock('@/components/ConfirmSheet', () => ({
  ConfirmHost: () => null,
  confirm: (o: unknown) => mockConfirm(o),
}));
jest.mock('expo-router/react-navigation', () => ({
  useNavigation: () => ({ dispatch: mockDispatch, setOptions: (o: object) => require('@/test-support/native-header').setHeaderOptions(o) }),
  usePreventRemove: (on: boolean, cb: (e: { data: { action: unknown } }) => void) => {
    mockGuard.on = on;
    mockGuard.cb = cb;
  },
}));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true }),
  useLocalSearchParams: () => ({}),
  useFocusEffect: jest.fn(),
}));

import RefineTargets, { refineDirty } from '@/app/refine-targets';
import { HeaderSlot, resetHeaderOptions } from '@/test-support/native-header';

// Save is in the native header since S25 r21 FORM-1: rendered by HeaderSlot.
beforeEach(() => resetHeaderOptions());

beforeEach(() => {
  mockSaveRefined.mockClear();
  mockTargetMode = 'custom';
  mockAge = 33;
});

describe('Refine targets — About you', () => {
  it('has no goal or pace of its own any more', async () => {
    const screen = await render(<><RefineTargets /><HeaderSlot /></>);
    expect(screen.queryByTestId('refine-goal-lose')).toBeNull();
    expect(screen.queryByTestId('refine-pace')).toBeNull();
    expect(screen.queryByTestId('refine-pace-maintain')).toBeNull();
  });

  it('a save sends neither the goal nor the pace, so both stay as stored', async () => {
    const screen = await render(<><RefineTargets /><HeaderSlot /></>);
    await fireEvent.changeText(screen.getByTestId('refine-age'), '34');
    await fireEvent.press(screen.getByTestId('refine-save'));
    expect(mockSaveRefined).toHaveBeenCalledTimes(1);
    const sent = mockSaveRefined.mock.calls[0][1] as Record<string, unknown>;
    expect(sent).toMatchObject({ age: 34, heightIn: 68, sex: 'male', activityLevel: 'moderate' });
    expect(sent).not.toHaveProperty('goalDirection');
    expect(sent).not.toHaveProperty('targetPaceLbsPerWeek');
  });

  it('refuses a new age under 16, and says why', async () => {
    const screen = await render(<><RefineTargets /><HeaderSlot /></>);
    expect(screen.queryByTestId('refine-age-error')).toBeNull();
    await fireEvent.changeText(screen.getByTestId('refine-age'), '15');
    expect(screen.getByTestId('refine-age-error')).toHaveTextContent(/16.*120/);
    await fireEvent.press(screen.getByTestId('refine-save'));
    expect(mockSaveRefined).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByTestId('refine-age'), '16');
    expect(screen.queryByTestId('refine-age-error')).toBeNull();
    await fireEvent.press(screen.getByTestId('refine-save'));
    expect(mockSaveRefined.mock.calls[0][1]).toMatchObject({ age: 16 });
  });

  it('an account that already stores 14 can still save its other fields', async () => {
    mockAge = 14;
    const screen = await render(<><RefineTargets /><HeaderSlot /></>);
    expect(screen.queryByTestId('refine-age-error')).toBeNull();
    await fireEvent.press(screen.getByTestId('refine-sex-female'));
    await fireEvent.press(screen.getByTestId('refine-save'));
    expect(mockSaveRefined.mock.calls[0][1]).toMatchObject({ age: 14, sex: 'female' });
  });

  it('Save waits for a change, as Daily targets does (S25 r14 SET-10)', async () => {
    const screen = await render(<><RefineTargets /><HeaderSlot /></>);
    expect(screen.getByTestId('refine-save').props.accessibilityState?.disabled).toBe(true);
    expect(screen.queryByTestId('refine-save-reason')).toBeNull();
    await fireEvent.press(screen.getByTestId('refine-save'));
    expect(mockSaveRefined).not.toHaveBeenCalled();
    // The faint tap says why (S25 r20 DT-6).
    expect(screen.getByTestId('refine-save-reason')).toHaveTextContent('Change something to save.');
    // A scroll clears it (S25 r23 FORM-2b); the next faint tap says it again.
    await fireEvent(screen.getByTestId('refine-scroll'), 'scrollBeginDrag');
    expect(screen.queryByTestId('refine-save-reason')).toBeNull();
    await fireEvent.press(screen.getByTestId('refine-save'));
    expect(screen.getByTestId('refine-save-reason')).toHaveTextContent('Change something to save.');
    // The first edit clears it (S25 r22 FORM-2); a faint tap after an
    // invalid one says what to fix.
    await fireEvent.changeText(screen.getByTestId('refine-age'), '3');
    expect(screen.queryByTestId('refine-save-reason')).toBeNull();
    await fireEvent.press(screen.getByTestId('refine-save'));
    expect(screen.getByTestId('refine-save-reason')).toHaveTextContent('Fill in or fix the answers above to save.');
    await fireEvent.changeText(screen.getByTestId('refine-age'), '34');
    expect(screen.getByTestId('refine-save').props.accessibilityState?.disabled).toBe(false);
    expect(screen.queryByTestId('refine-save-reason')).toBeNull();
  });

  it('says what each activity level means (S25 SET-11)', async () => {
    const screen = await render(<><RefineTargets /><HeaderSlot /></>);
    expect(screen.getByTestId('refine-activity-sedentary')).toHaveTextContent(/Desk job, little walking/);
  });

  it('tells a user on their own targets that this changes the suggestion, not their targets', async () => {
    const screen = await render(<><RefineTargets /><HeaderSlot /></>);
    expect(screen.getByTestId('refine-custom-note')).toBeTruthy();
  });

  // S25 r17 REF-2: on a measured maintenance these fields do not move the
  // calorie target (ADR-0024), so the intro does not say they "sharpen" it.
  it('on a measured maintenance, the intro says these no longer change the calorie target', async () => {
    const screen = await render(<><RefineTargets /><HeaderSlot /></>);
    expect(screen.getByTestId('refine-subtitle')).toHaveTextContent(/^Your calorie target comes from your logs\. These set the starting estimate and the body-fat estimate\.$/);
    // No "now" (S25 r18 REF-3): a new user never saw it work another way.
    expect(screen.getByTestId('refine-subtitle')).not.toHaveTextContent(/\bnow\b/);
    expect(screen.queryByText(/sharpen your calorie target/)).toBeNull();
  });

  it('says nothing of the sort to an automatic user', async () => {
    mockTargetMode = 'auto';
    const screen = await render(<><RefineTargets /><HeaderSlot /></>);
    expect(screen.queryByTestId('refine-custom-note')).toBeNull();
  });
});

// ── A31 + why sex is asked (2026-11-19) ───────────────────────────────────
describe('Refine targets — discard guard and the sex reason', () => {
  it('refineDirty: field by field against the opening values', () => {
    const base = { sex: 'male' as const, feet: '5', inches: '8', heightCm: '173', age: '33', activity: 'moderate' as const };
    expect(refineDirty(base, base)).toBe(false);
    expect(refineDirty(base, { ...base, age: '33 ' })).toBe(false);
    expect(refineDirty(base, { ...base, age: '34' })).toBe(true);
    expect(refineDirty(base, { ...base, activity: 'light' })).toBe(true);
  });

  it('clean on open, dirty after a change, and a save goes straight through', async () => {
    mockConfirm.mockClear();
    mockDispatch.mockClear();
    const screen = await render(<><RefineTargets /><HeaderSlot /></>);
    expect(mockGuard.on).toBe(false);
    await fireEvent.press(screen.getByTestId('refine-activity-light'));
    expect(mockGuard.on).toBe(true);
    mockGuard.cb?.({ data: { action: { type: 'GO_BACK' } } });
    expect(mockConfirm).toHaveBeenCalledTimes(1);
    expect(mockDispatch).not.toHaveBeenCalled();
    mockConfirm.mockClear();
    await fireEvent.press(screen.getByTestId('refine-save'));
    await waitFor(() => expect(mockSaveRefined).toHaveBeenCalled());
    const action = { type: 'GO_BACK' };
    mockGuard.cb?.({ data: { action } });
    expect(mockConfirm).not.toHaveBeenCalled();
    expect(mockDispatch).toHaveBeenCalledWith(action);
  });

  it('says why sex is asked, under the control', async () => {
    const screen = await render(<><RefineTargets /><HeaderSlot /></>);
    // Not the intro again (S25 r19 REF-4): what the field changes, in new words.
    expect(screen.getByTestId('refine-sex-why')).toHaveTextContent('The calorie and body-fat formulas differ by sex.');
  });
});
