import { act, fireEvent, renderWithProviders as render } from '@/test-utils';
import React from 'react';
import { type Profile, MIDNIGHT, dayKeyAt } from '@macrolog/core';

/**
 * Settings → Redo setup, the eight flaws found on 2026-10-15 (owner's account:
 * "Maintain" with a 0.8 lb/wk pace, his own 140 g protein, a 1,850 floor).
 * The patch semantics are pinned in core (`firestore-writers.test.ts`,
 * `onboarding-preview.test.ts`); this pins what the SCREEN sends and shows.
 */

let mockProfile: Partial<Profile> | null = null;
const mockSave = jest.fn().mockResolvedValue(undefined);
const mockReplace = jest.fn();
const mockGetLatestWeight = jest.fn().mockResolvedValue(153.6);
const mockWriteMetric = jest.fn().mockResolvedValue(undefined);

jest.mock('@/lib/auth', () => ({
  useAuth: () => ({
    user: { uid: 'u1', email: 'a@b.co' },
    get profile() {
      return mockProfile;
    },
    signOut: jest.fn(),
  }),
}));
jest.mock('@/lib/ledger', () => ({
  saveOnboardingV2: (...a: unknown[]) => mockSave(...a),
  getLatestDailyWeight: (...a: unknown[]) => mockGetLatestWeight(...a),
  getRecentLogs: async () => [],
  getAllDailyWeights: async () => ({}),
}));
jest.mock('@/lib/ledger-ops', () => ({ writeDailyMetric: (...a: unknown[]) => mockWriteMetric(...a) }));
jest.mock('@/lib/analytics', () => ({ track: jest.fn() }));
jest.mock('@/lib/firebase', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({
  doc: (...a: unknown[]) => ({ path: (a as unknown[]).slice(1).map(String).join('/') }),
  updateDoc: jest.fn().mockResolvedValue(undefined),
  serverTimestamp: () => ({ __serverTimestamp: true }),
}));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useRouter: () => ({ push: jest.fn(), replace: mockReplace, back: jest.fn() }),
}));

import Onboarding from '@/app/onboarding';

const OWNER: Partial<Profile> = {
  profileCompleted: true,
  goalDirection: 'maintain',
  sex: 'male',
  heightIn: 68,
  age: 33,
  activityLevel: 'moderate',
  targetPaceLbsPerWeek: 0.8,
  calorieFloor: 1850,
  targetMode: 'custom',
  manualProteinTarget: 140,
  proteinPerKg: 1.9,
};

beforeEach(() => {
  mockProfile = { ...OWNER };
  mockSave.mockClear();
  mockWriteMetric.mockClear();
  mockGetLatestWeight.mockResolvedValue(153.6);
});

type Screen = Awaited<ReturnType<typeof render>>;
const flush = () => act(async () => {});

/** Lose → weight step, with the redo's reads landed. */
async function toWeight(screen: Screen) {
  await flush();
  await fireEvent.press(screen.getByTestId('onboarding-goal-lose'));
  await fireEvent.press(screen.getByTestId('onboarding-next'));
}
/** From the weight step to the plan, body/activity prefilled. */
async function weightToPlan(screen: Screen) {
  await fireEvent.press(screen.getByTestId('onboarding-next')); // weight
  await fireEvent.press(screen.getByTestId('onboarding-next')); // body
  await fireEvent.press(screen.getByTestId('onboarding-next')); // activity
  await flush();
}

describe('the weight step on a redo', () => {
  it('starts at the latest weigh-in and says so', async () => {
    const screen = await render(<Onboarding />);
    await toWeight(screen);
    expect(screen.getByTestId('onboarding-weight').props.value).toBe('153.6');
    expect(screen.getByTestId('onboarding-weight-prefilled')).toBeTruthy();
  });

  it('an untouched prefill is NOT written as a weigh-in (it is an old reading)', async () => {
    const screen = await render(<Onboarding />);
    await toWeight(screen);
    await weightToPlan(screen);
    await fireEvent.press(screen.getByTestId('onboarding-save'));
    expect(mockSave).toHaveBeenCalledTimes(1);
    expect(mockWriteMetric).not.toHaveBeenCalled();
  });

  it("a changed weight is saved as today's weigh-in", async () => {
    const screen = await render(<Onboarding />);
    await toWeight(screen);
    await fireEvent.changeText(screen.getByTestId('onboarding-weight'), '152.8');
    await weightToPlan(screen);
    await fireEvent.press(screen.getByTestId('onboarding-save'));
    expect(mockWriteMetric).toHaveBeenCalledWith('u1', 'weight', dayKeyAt(new Date(), MIDNIGHT), 152.8);
  });
});

// The goal weight is not asked in onboarding since 2026-11-21 (Settings →
// Daily targets). What is left here is what a redo does with a stored one.
describe('a redo and the stored goal weight', () => {
  it('saves none when none is stored', async () => {
    const screen = await render(<Onboarding />);
    await toWeight(screen);
    await weightToPlan(screen);
    await fireEvent.press(screen.getByTestId('onboarding-save'));
    expect(mockSave.mock.calls[0][1].targetWeightLbs).toBeUndefined();
    expect(mockSave.mock.calls[0][1].goalDirection).toBe('lose');
  });

  it('carries a stored goal through: the save would clear it otherwise', async () => {
    mockProfile = { ...OWNER, goalDirection: 'lose', targetWeightLbs: 148 };
    const screen = await render(<Onboarding />);
    await toWeight(screen);
    await weightToPlan(screen);
    await fireEvent.press(screen.getByTestId('onboarding-save'));
    expect(mockSave.mock.calls[0][1].targetWeightLbs).toBe(148);
  });

  it('drops a stored goal that is on the wrong side of the weight for the goal picked', async () => {
    // 160 lb stored, 153.6 lb now, and the redo picks Lose: 160 is not a loss goal.
    mockProfile = { ...OWNER, goalDirection: 'gain', targetWeightLbs: 160 };
    const screen = await render(<Onboarding />);
    await toWeight(screen);
    await weightToPlan(screen);
    await fireEvent.press(screen.getByTestId('onboarding-save'));
    expect(mockSave.mock.calls[0][1].targetWeightLbs).toBeUndefined();
  });

  it('has no goal-weight step', async () => {
    const screen = await render(<Onboarding />);
    await toWeight(screen);
    await fireEvent.press(screen.getByTestId('onboarding-next'));
    expect(screen.queryByTestId('onboarding-target-weight')).toBeNull();
    expect(screen.getByTestId('onboarding-sex-male')).toBeTruthy();
  });
});

describe('the plan step shows, and saves, what will actually apply', () => {
  it("shows the user's own 140 g, not the plan's 1.6 g/kg number", async () => {
    const screen = await render(<Onboarding />);
    await toWeight(screen);
    await weightToPlan(screen);
    // Opening the editor starts it from the number on screen.
    await fireEvent.press(screen.getByTestId('onboarding-protein'));
    expect(screen.getByTestId('onboarding-protein-input').props.value).toBe('140');
  });

  it('Save with nothing edited keeps a custom user on custom targets', async () => {
    const screen = await render(<Onboarding />);
    await toWeight(screen);
    await weightToPlan(screen);
    await fireEvent.press(screen.getByTestId('onboarding-save'));
    const sub = mockSave.mock.calls[0][1];
    expect(sub.previousTargetMode).toBe('custom');
    expect(sub.edited).toEqual({ kcal: false, protein: false });
  });

  it('editing calories alone marks ONLY calories as edited', async () => {
    const screen = await render(<Onboarding />);
    await toWeight(screen);
    await weightToPlan(screen);
    await fireEvent.press(screen.getByTestId('onboarding-kcal'));
    await fireEvent.changeText(screen.getByTestId('onboarding-kcal-input'), '1850');
    await fireEvent.press(screen.getByTestId('onboarding-save'));
    const sub = mockSave.mock.calls[0][1];
    expect(sub.edited).toEqual({ kcal: true, protein: false });
    expect(sub.manualCaloriesTarget).toBe(1850);
  });

  it('opening a number and leaving it as it was is not an edit', async () => {
    const screen = await render(<Onboarding />);
    await toWeight(screen);
    await weightToPlan(screen);
    await fireEvent.press(screen.getByTestId('onboarding-protein'));
    await fireEvent.press(screen.getByTestId('onboarding-save'));
    expect(mockSave.mock.calls[0][1].edited).toEqual({ kcal: false, protein: false });
  });
});

describe('the age on a redo (16+, owner 2026-12-18)', () => {
  async function toBody(screen: Screen) {
    await toWeight(screen);
    await fireEvent.press(screen.getByTestId('onboarding-next')); // weight
  }

  it('keeps a stored 14, and refuses a change to 15', async () => {
    mockProfile = { ...OWNER, age: 14 };
    const screen = await render(<Onboarding />);
    await toBody(screen);
    expect(screen.queryByTestId('onboarding-age-error')).toBeNull();
    await fireEvent.changeText(screen.getByTestId('onboarding-age'), '15');
    expect(screen.getByTestId('onboarding-age-error')).toHaveTextContent(/16/);
    await fireEvent.press(screen.getByTestId('onboarding-next'));
    expect(screen.getByTestId('onboarding-age')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('onboarding-age'), '14');
    await fireEvent.press(screen.getByTestId('onboarding-next')); // body
    await fireEvent.press(screen.getByTestId('onboarding-next')); // activity
    await flush();
    await fireEvent.press(screen.getByTestId('onboarding-save'));
    expect(mockSave.mock.calls[0][1].age).toBe(14);
  });
});
