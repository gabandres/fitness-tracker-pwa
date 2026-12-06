import React from 'react';
import { act, fireEvent, renderWithProviders as render, waitFor } from '@/test-utils';
import type { TdeeResult } from '@macrolog/core';

/**
 * The Daily-targets editor — the screen a real user asked for by name
 * (UX_AUDIT, Abdiel Medina, 2026-08-21).
 *
 * Three things here are load-bearing and none of them are visible to `tsc`:
 *
 *  1. **Automatic does not destroy the custom numbers.** That was the old
 *     behaviour — `saveRefinedTargets` had to `deleteField()` them because
 *     presence WAS the mode — and it is the one-way door the explicit
 *     `targetMode` exists to remove.
 *  2. **A below-floor number cannot be saved.** `dailyTargets` clamps with
 *     `Math.max(calorieFloor, …)`, so accepting one would store 1,300 and
 *     display 1,850: the silent override this feature was built to end.
 *  3. **Blank protein means automatic, not zero.** Owning your calories must
 *     not freeze protein at whatever it was the day you typed a number.
 */
const mockSaveTargetMode = jest.fn().mockResolvedValue(undefined);
const mockBack = jest.fn();

let mockProfile: Record<string, unknown> = {};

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
  useRouter: () => ({ back: mockBack, push: jest.fn(), replace: jest.fn(), canGoBack: () => true }),
  usePathname: () => '/daily-targets',
}));

jest.mock('@/lib/auth', () => ({
  useAuth: () => ({ user: { uid: 'u1' }, profile: mockProfile }),
}));

jest.mock('@/lib/ledger', () => ({
  saveTargetMode: (...args: unknown[]) => mockSaveTargetMode(...args),
}));

const measured: TdeeResult = {
  trueTdee: 2600,
  newDailyTarget: 2100,
  weightChangeTrend: -0.1,
  source: 'measured',
  reliable: true,
  loggingCompletenessPct: 90,
  windowDays: 40,
  intakeDays: 40,
  spanDays: 42,
  outliersDropped: 0,
  measuredTdee: 2600,
  confidence: 1,
  avgDailyIntake: 2200,
  weightSlopeLbsPerDay: -0.05,
  dailyDeficitAchieved: 400,
};

let mockTdee: TdeeResult = measured;
let mockProteinTarget = 150;

jest.mock('@/hooks/useDailyTargets', () => ({
  useDailyTargets: () => ({
    loaded: true,
    error: null,
    targets: { calorieTarget: 2100, proteinTarget: mockProteinTarget, proteinMinTarget: 150, currentWeight: 190, tdee: mockTdee },
  }),
}));

import DailyTargetsScreen, { targetsDirty } from '@/app/daily-targets';
import { HeaderSlot, resetHeaderOptions } from '@/test-support/native-header';

// Save is in the native header since S25 r21 FORM-1: rendered by HeaderSlot.
beforeEach(() => resetHeaderOptions());

beforeEach(() => {
  mockSaveTargetMode.mockClear();
  mockBack.mockClear();
  mockProfile = {};
  mockTdee = measured;
  mockProteinTarget = 150;
});

describe('Daily targets editor', () => {
  it('Save waits for a change (S25 r13 SET-6)', async () => {
    mockProfile = { targetMode: 'custom', manualCaloriesTarget: 2000 };
    const { getByTestId } = await render(<><DailyTargetsScreen /><HeaderSlot /></>);
    expect(getByTestId('targets-save').props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(getByTestId('targets-mode-auto'));
    expect(getByTestId('targets-save').props.accessibilityState).toMatchObject({ disabled: false });
  });

  it('a tap on the faint Save says why, and saves nothing (S25 r20 DT-6)', async () => {
    mockProfile = { targetMode: 'custom', manualCaloriesTarget: 2000 };
    const { getByTestId, queryByTestId } = await render(<><DailyTargetsScreen /><HeaderSlot /></>);
    // Not before the tap (SHEET-2), but a screen reader hears it as the hint.
    expect(queryByTestId('targets-save-reason')).toBeNull();
    expect(getByTestId('targets-save').props.accessibilityHint).toBe('Change something to save.');
    await fireEvent.press(getByTestId('targets-save'));
    expect(getByTestId('targets-save-reason')).toHaveTextContent('Change something to save.');
    expect(getByTestId('targets-save').props.accessibilityState).toMatchObject({ disabled: true });
    expect(mockSaveTargetMode).not.toHaveBeenCalled();
    // A scroll clears it too (S25 r23 FORM-2b); the next faint tap says it again.
    await fireEvent(getByTestId('targets-scroll'), 'scrollBeginDrag');
    expect(queryByTestId('targets-save-reason')).toBeNull();
    await fireEvent.press(getByTestId('targets-save'));
    expect(getByTestId('targets-save-reason')).toHaveTextContent('Change something to save.');
    // The first edit clears "Change something" (S25 r22 FORM-2: it stayed
    // under the header once the user had started). One that fails a check:
    // the next faint tap points at the red number.
    await fireEvent.changeText(getByTestId('targets-kcal'), '300');
    expect(queryByTestId('targets-save-reason')).toBeNull();
    await fireEvent.press(getByTestId('targets-save'));
    expect(getByTestId('targets-save-reason')).toHaveTextContent('Fix the number marked in red to save.');
    expect(mockSaveTargetMode).not.toHaveBeenCalled();
    // A valid edit: the reason goes and Save writes.
    await fireEvent.changeText(getByTestId('targets-kcal'), '2050');
    expect(queryByTestId('targets-save-reason')).toBeNull();
    await act(async () => {
      await fireEvent.press(getByTestId('targets-save'));
    });
    expect(mockSaveTargetMode).toHaveBeenCalledTimes(1);
  });

  it('Automatic says what it does in one short caption (S25 r18 DT-4)', async () => {
    mockProfile = { targetMode: 'auto' };
    const { getByTestId } = await render(<><DailyTargetsScreen /><HeaderSlot /></>);
    expect(getByTestId('targets-mode-body')).toHaveTextContent(/^Calories and protein adjust as you log, from your weight trend\.$/);
    // A visible label over the switch (S25 r20 DT-7).
    expect(getByTestId('targets-mode-label')).toHaveTextContent('How your targets are set');
  });

  it('switching to Automatic writes the MODE and leaves the numbers alone', async () => {
    mockProfile = { targetMode: 'custom', manualCaloriesTarget: 2000 };
    const { getByTestId } = await render(<><DailyTargetsScreen /><HeaderSlot /></>);

    await fireEvent.press(getByTestId('targets-mode-auto'));
    await act(async () => {
      await fireEvent.press(getByTestId('targets-save'));
    });

    // An empty targets object: nothing is deleted, so flipping back to Custom
    // restores 2000 without the user retyping it.
    expect(mockSaveTargetMode).toHaveBeenCalledWith('u1', 'auto', {});
  });

  it('saves a custom calorie target', async () => {
    const { getByTestId } = await render(<><DailyTargetsScreen /><HeaderSlot /></>);
    await fireEvent.press(getByTestId('targets-mode-custom'));
    await fireEvent.changeText(getByTestId('targets-kcal'), '2000');
    await act(async () => {
      await fireEvent.press(getByTestId('targets-save'));
    });
    expect(mockSaveTargetMode).toHaveBeenCalledWith('u1', 'custom', { calories: 2000, protein: null });
  });

  it('blocks a below-floor number instead of clamping it silently', async () => {
    const { getByTestId } = await render(<><DailyTargetsScreen /><HeaderSlot /></>);
    await fireEvent.press(getByTestId('targets-mode-custom'));
    await fireEvent.changeText(getByTestId('targets-kcal'), '1300');

    expect(getByTestId('targets-kcal-note')).toBeTruthy();
    await act(async () => {
      await fireEvent.press(getByTestId('targets-save'));
    });
    expect(mockSaveTargetMode).not.toHaveBeenCalled();
  });

  it('warns about a steep cut but still saves it', async () => {
    const { getByTestId } = await render(<><DailyTargetsScreen /><HeaderSlot /></>);
    await fireEvent.press(getByTestId('targets-mode-custom'));
    // 1800 against a measured 2600 is 31% under — advisory, not blocking.
    await fireEvent.changeText(getByTestId('targets-kcal'), '1800');
    expect(getByTestId('targets-kcal-note')).toBeTruthy();
    await act(async () => {
      await fireEvent.press(getByTestId('targets-save'));
    });
    expect(mockSaveTargetMode).toHaveBeenCalledWith('u1', 'custom', { calories: 1800, protein: null });
  });

  it('shows the measured estimate beside the custom number, not instead of it', async () => {
    const { getByTestId } = await render(<><DailyTargetsScreen /><HeaderSlot /></>);
    await fireEvent.press(getByTestId('targets-mode-custom'));
    // The estimator keeps running in custom mode; that is what makes the
    // second opinion on screen truthful rather than a stale cache.
    expect(getByTestId('targets-measured')).toBeTruthy();
  });

  it('seeds the field from the current target rather than opening blank', async () => {
    const { getByTestId } = await render(<><DailyTargetsScreen /><HeaderSlot /></>);
    await fireEvent.press(getByTestId('targets-mode-custom'));
    expect(getByTestId('targets-kcal').props.value).toBe('2100');
  });

  it('measured but still settling says so — the state Today calls "Still settling", not "not enough data"', async () => {
    // S21 simulator QA: Trends said MEASURED, Today "Still settling — 40 of
    // 79 days logged", and this line "Not enough data to measure your
    // maintenance yet" — all about the same estimate.
    mockTdee = { ...measured, reliable: false, trueTdee: 2665, windowDays: 40, spanDays: 79, confidence: 0.8 } as TdeeResult;
    const { getByTestId } = await render(<><DailyTargetsScreen /><HeaderSlot /></>);
    expect(getByTestId('targets-measured').props.children).toBe(
      'Your logs put maintenance at about 2,665\u00a0kcal. It gets sharper as you log more: 40 of the last 79 days are logged.',
    );
  });

  it('says "not enough data" only when nothing is measured', async () => {
    mockTdee = { trueTdee: 2400, newDailyTarget: 1900, source: 'formula' } as unknown as TdeeResult;
    const { getByTestId } = await render(<><DailyTargetsScreen /><HeaderSlot /></>);
    expect(getByTestId('targets-measured').props.children).toBe('Not enough data to measure your maintenance yet.');
  });

  it('names the complete-day rule when that is why nothing is measured (2026-10-24)', async () => {
    mockTdee = {
      trueTdee: 2400,
      newDailyTarget: 1900,
      weightChangeTrend: 0,
      source: 'formula',
      notEnoughCompleteDays: { valid: 9, needed: 14 },
    } as TdeeResult;
    const { getByTestId } = await render(<><DailyTargetsScreen /><HeaderSlot /></>);
    expect(getByTestId('targets-measured').props.children).toBe('Maintenance: not enough complete days (9 of 14)');
  });
});

// ── The goal weight, moved here from onboarding (S24-4, 2026-11-21) ───────
describe('goal weight', () => {
  it('has no field for a maintain goal', async () => {
    mockProfile = { goalDirection: 'maintain' };
    const { queryByTestId } = await render(<><DailyTargetsScreen /><HeaderSlot /></>);
    expect(queryByTestId('targets-goal-weight')).toBeNull();
  });

  it('saves a typed goal weight in pounds, in either mode', async () => {
    mockProfile = { goalDirection: 'lose' };
    const { getByTestId } = await render(<><DailyTargetsScreen /><HeaderSlot /></>);
    await fireEvent.changeText(getByTestId('targets-goal-weight'), '165');
    await act(async () => {
      await fireEvent.press(getByTestId('targets-save'));
    });
    expect(mockSaveTargetMode).toHaveBeenCalledWith('u1', 'auto', { goalWeightLb: 165 });
  });

  it('converts a metric goal weight to pounds', async () => {
    mockProfile = { goalDirection: 'lose', unitSystem: 'metric' };
    const { getByTestId } = await render(<><DailyTargetsScreen /><HeaderSlot /></>);
    await fireEvent.changeText(getByTestId('targets-goal-weight'), '75');
    await act(async () => {
      await fireEvent.press(getByTestId('targets-save'));
    });
    const [, , targets] = mockSaveTargetMode.mock.calls[0];
    expect(targets.goalWeightLb).toBeCloseTo(165.35, 1);
  });

  it('clearing the field clears the stored goal weight', async () => {
    mockProfile = { goalDirection: 'lose', targetWeightLbs: 165 };
    const { getByTestId } = await render(<><DailyTargetsScreen /><HeaderSlot /></>);
    expect(getByTestId('targets-goal-weight').props.value).toBe('165');
    await fireEvent.changeText(getByTestId('targets-goal-weight'), '');
    await act(async () => {
      await fireEvent.press(getByTestId('targets-save'));
    });
    expect(mockSaveTargetMode).toHaveBeenCalledWith('u1', 'auto', { goalWeightLb: null });
  });

  it('refuses a loss goal at or above the current weight (190)', async () => {
    mockProfile = { goalDirection: 'lose' };
    const { getByTestId } = await render(<><DailyTargetsScreen /><HeaderSlot /></>);
    await fireEvent.changeText(getByTestId('targets-goal-weight'), '200');
    expect(getByTestId('targets-goal-weight-note')).toBeTruthy();
    await act(async () => {
      await fireEvent.press(getByTestId('targets-save'));
    });
    expect(mockSaveTargetMode).not.toHaveBeenCalled();
  });

  it('an untouched goal the trend has passed does not lock Save, and is not rewritten', async () => {
    // Stored 195 on a loss goal at 190 lb: stale, but not what this visit edits.
    mockProfile = { goalDirection: 'lose', targetWeightLbs: 195, targetMode: 'custom', manualCaloriesTarget: 2000 };
    const { getByTestId, queryByTestId } = await render(<><DailyTargetsScreen /><HeaderSlot /></>);
    expect(queryByTestId('targets-goal-weight-note')).toBeNull();
    await fireEvent.press(getByTestId('targets-mode-auto'));
    await act(async () => {
      await fireEvent.press(getByTestId('targets-save'));
    });
    expect(mockSaveTargetMode).toHaveBeenCalledWith('u1', 'auto', {});
  });

  it('counts as an unsaved edit in Automatic too', () => {
    const base = { mode: 'auto' as const, kcal: '', protein: '', goalWeight: '165' };
    expect(targetsDirty(base, base)).toBe(false);
    expect(targetsDirty(base, { ...base, goalWeight: '160' })).toBe(true);
    expect(targetsDirty(base, { ...base, goalWeight: '165 ' })).toBe(false);
  });
});

// ── A31: leaving with unsaved edits asks first (2026-11-19) ───────────────
describe('discard guard', () => {
  const base = { mode: 'auto' as const, kcal: '', protein: '' };

  it('targetsDirty: a mode change counts; hidden numbers in Automatic do not', () => {
    expect(targetsDirty(base, base)).toBe(false);
    expect(targetsDirty(base, { ...base, mode: 'custom' })).toBe(true);
    expect(targetsDirty(base, { ...base, kcal: '2000' })).toBe(false);
    const custom = { mode: 'custom' as const, kcal: '2000', protein: '' };
    expect(targetsDirty(custom, { ...custom, kcal: '2000 ' })).toBe(false);
    expect(targetsDirty(custom, { ...custom, kcal: '2100' })).toBe(true);
    expect(targetsDirty(custom, { ...custom, protein: '150' })).toBe(true);
  });

  it('clean on open; dirty after an edit; back asks Discard / Keep editing', async () => {
    mockConfirm.mockClear();
    mockDispatch.mockClear();
    const { getByTestId } = await render(<><DailyTargetsScreen /><HeaderSlot /></>);
    expect(mockGuard.on).toBe(false);
    await fireEvent.press(getByTestId('targets-mode-custom'));
    expect(mockGuard.on).toBe(true);
    const action = { type: 'GO_BACK' };
    mockGuard.cb?.({ data: { action } });
    expect(mockConfirm).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Discard changes?', confirmText: 'Discard', cancelText: 'Keep editing', destructive: true }),
    );
    expect(mockDispatch).not.toHaveBeenCalled();
    mockConfirm.mock.calls[0][0].onConfirm();
    expect(mockDispatch).toHaveBeenCalledWith(action);
  });

  it('a successful save leaves without asking', async () => {
    mockConfirm.mockClear();
    mockDispatch.mockClear();
    const { getByTestId } = await render(<><DailyTargetsScreen /><HeaderSlot /></>);
    await fireEvent.press(getByTestId('targets-mode-custom'));
    await fireEvent.changeText(getByTestId('targets-kcal'), '2000');
    await act(async () => {
      await fireEvent.press(getByTestId('targets-save'));
    });
    // S25 R3 delight: the button says it worked, then the screen closes. In
    // the header since S25 r21 FORM-1: a tick and "Saved" (spoken: "Targets
    // saved." is announced).
    expect(getByTestId('targets-save-done')).toHaveTextContent(/Saved$/);
    expect(getByTestId('targets-save').props.accessibilityLabel).toBe('Saved');
    expect(mockBack).not.toHaveBeenCalled();
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    // The pop the save triggers reaches the guard while the form still differs.
    const action = { type: 'GO_BACK' };
    mockGuard.cb?.({ data: { action } });
    expect(mockConfirm).not.toHaveBeenCalled();
    expect(mockDispatch).toHaveBeenCalledWith(action);
  });
});

describe('below the calorie minimum', () => {
  it('names Minimums (Settings → Advanced) and offers the way there', async () => {
    const { getByTestId } = await render(<><DailyTargetsScreen /><HeaderSlot /></>);
    await fireEvent.press(getByTestId('targets-mode-custom'));
    await fireEvent.changeText(getByTestId('targets-kcal'), '1300');
    expect(getByTestId('targets-kcal-note')).toHaveTextContent(/Settings \u2192 Advanced \u2192 Minimums/);
    expect(getByTestId('targets-open-floors').props.accessibilityRole).toBe('button');
    expect(getByTestId('targets-open-floors')).toHaveTextContent('Open Minimums');
  });

  it('says where the maintenance comes from, with the status word Today prints (S25 r14 SET-12), never "we"', async () => {
    const { getByTestId } = await render(<><DailyTargetsScreen /><HeaderSlot /></>);
    expect(getByTestId('targets-measured')).toHaveTextContent('Your logs put maintenance at 2,600 kcal. It is measured from what you log and weigh.');
  });

  // S25 r17 DT-1: Protein says where its number comes from, as Calories does
  // — core's rule (1.6 g/kg of 190 lb → 140 g), and only when it IS the number.
  it('says where the automatic protein comes from when the rule is the number shown', async () => {
    mockProteinTarget = 140;
    const view = await render(<><DailyTargetsScreen /><HeaderSlot /></>);
    expect(view.getByTestId('targets-protein-basis')).toHaveTextContent(/^About 0\.73 g per lb of body weight\.$/);
  });
  it('says nothing about a basis that is not the number shown (a floor, a saved number)', async () => {
    const view = await render(<><DailyTargetsScreen /><HeaderSlot /></>);
    expect(view.queryByTestId('targets-protein-basis')).toBeNull();
  });
});
