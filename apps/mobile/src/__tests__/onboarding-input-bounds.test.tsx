import { fireEvent, renderWithProviders as render } from '@/test-utils';
import React from 'react';
import type { Profile } from '@macrolog/core';

/**
 * UX_AUDIT S18-8 / S18-9 / S18-11 — the three input gates onboarding lacked.
 *
 * - The 16+ attestation on the goal step (S18-9; on a welcome step of its own until 2026-10-06): the CTA is disabled until
 *   it is checked, and `ageConfirmedAt` is written after the save — after,
 *   because `isValidProfileInitial` in `firestore.rules` does not list the
 *   field and the save is what flips the profile to the Completed branch.
 * - Metric height (S18-8): one `cm` field on a metric profile, converted to
 *   whole inches with core's `parseMeasureToIn`; the out-of-band message
 *   quotes the band in the user's own unit.
 * - Weight bounds (S18-11): `canAdvance` used to be `weightLbs != null`, so
 *   "1800" built a plan and died at the rules two steps later.
 *
 * The pure halves are pinned directly off the route file's named exports;
 * the wiring is pinned through the rendered wizard, same as the sibling
 * onboarding suites.
 */

let mockProfile: Partial<Profile> | null = null;
const mockSave = jest.fn().mockResolvedValue(undefined);
const mockUpdateDoc = jest.fn().mockResolvedValue(undefined);
const mockSignOut = jest.fn().mockResolvedValue(undefined);

jest.mock('@/lib/auth', () => ({
  useAuth: () => ({
    user: { uid: 'u1', email: 'a@b.co' },
    get profile() {
      return mockProfile;
    },
    signOut: mockSignOut,
  }),
}));
const mockGetLatestWeight = jest.fn().mockResolvedValue(null);
const mockWriteMetric = jest.fn().mockResolvedValue(undefined);
jest.mock('@/lib/ledger', () => ({ saveOnboardingV2: (...a: unknown[]) => mockSave(...a),
  // The redo's one-shot reads for the weight prefill and the plan preview.
  getLatestDailyWeight: (...a: unknown[]) => mockGetLatestWeight(...a),
  getRecentLogs: async () => [],
  getAllDailyWeights: async () => ({}),
}));
jest.mock('@/lib/ledger-ops', () => ({ writeDailyMetric: (...a: unknown[]) => mockWriteMetric(...a) }));
jest.mock('@/lib/analytics', () => ({ track: jest.fn() }));
jest.mock('@/lib/firebase', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({
  doc: (...a: unknown[]) => ({ path: (a as unknown[]).slice(1).map(String).join('/') }),
  updateDoc: (...a: unknown[]) => mockUpdateDoc(...(a as [])),
  serverTimestamp: () => ({ __serverTimestamp: true }),
}));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
}));

import Onboarding, {
  ageGateOpen,
  heightBandFor,
  heightUnfinished,
  keyboardOffsetFor,
  parseHeightInput,
  weightInBand,
} from '@/app/onboarding';

beforeEach(() => {
  mockProfile = { profileCompleted: false };
  mockSave.mockClear();
  mockUpdateDoc.mockClear();
  mockSignOut.mockClear();
});

type Screen = Awaited<ReturnType<typeof render>>;

/** goal (lose) → weight, stopping ON the weight step. */
async function walkToWeight(screen: Screen) {
  const { getByTestId } = screen;
  await fireEvent.press(getByTestId('onboarding-goal-lose'));
  await fireEvent.press(getByTestId('onboarding-next'));
}

/** …and on through goal weight to the body step. */
async function walkToBody(screen: Screen, weight: string, target: string) {
  const { getByTestId } = screen;
  await walkToWeight(screen);
  await fireEvent.changeText(getByTestId('onboarding-weight'), weight);
  await fireEvent.press(getByTestId('onboarding-next'));
}

describe('pure gates', () => {
  it('ageGateOpen: a first run needs the attestation, a redo never sees it', () => {
    expect(ageGateOpen(false, false)).toBe(false);
    expect(ageGateOpen(false, true)).toBe(true);
    expect(ageGateOpen(true, false)).toBe(true);
  });

  it('ageGateOpen: a typed age of 16+ IS the attestation (S25 FR-8)', () => {
    expect(ageGateOpen(false, false, 16)).toBe(true);
    expect(ageGateOpen(false, false, 45)).toBe(true);
    expect(ageGateOpen(false, false, 15)).toBe(false);
    expect(ageGateOpen(false, false, 200)).toBe(false);
    expect(ageGateOpen(false, false, null)).toBe(false);
  });

  it('parseHeightInput: metric cm → whole inches; US ft/in unchanged; 0 in is legal', () => {
    expect(parseHeightInput('metric', { cm: '175', feet: '', inches: '' })).toBe(69);
    expect(parseHeightInput('metric', { cm: '175,5', feet: '', inches: '' })).toBe(69);
    expect(parseHeightInput('metric', { cm: '', feet: '5', inches: '9' })).toBeNull();
    expect(parseHeightInput('metric', { cm: 'abc', feet: '', inches: '' })).toBeNull();
    expect(parseHeightInput('us', { cm: '175', feet: '5', inches: '9' })).toBe(69);
    expect(parseHeightInput('us', { cm: '', feet: '6', inches: '0' })).toBe(72);
    // UX r7 U-WALK-3-1: blank inches beside a typed feet box are 0.
    expect(parseHeightInput('us', { cm: '', feet: '5', inches: '' })).toBe(60);
    expect(parseHeightInput('us', { cm: '', feet: '', inches: '9' })).toBeNull();
    expect(parseHeightInput('us', { cm: '', feet: '5', inches: 'x' })).toBeNull();
  });

  it('heightUnfinished: a box still blank that could bring it into the band is asked for, not refused', () => {
    expect(heightUnfinished('us', { feet: '3', inches: '' })).toBe(true); // 3 ft 4 in and up is fine
    expect(heightUnfinished('us', { feet: '', inches: '9' })).toBe(true);
    expect(heightUnfinished('us', { feet: '5', inches: '' })).toBe(false); // already a height
    expect(heightUnfinished('us', { feet: '9', inches: '' })).toBe(false); // out whatever follows
    expect(heightUnfinished('us', { feet: '3', inches: '2' })).toBe(false);
    expect(heightUnfinished('metric', { feet: '', inches: '9' })).toBe(false);
  });

  it('heightBandFor: quotes HEIGHT_IN_MIN..MAX in the user\'s unit', () => {
    expect(heightBandFor('metric', { ft: 'ft', in: 'in' })).toEqual({ min: '102 cm', max: '243 cm' });
    expect(heightBandFor('us', { ft: 'ft', in: 'in' })).toEqual({ min: '3 ft 4 in', max: '8 ft 0 in' });
  });

  it('weightInBand: WEIGHT_MIN_LB..MAX_LB inclusive, null-safe', () => {
    expect(weightInBand(null)).toBe(false);
    expect(weightInBand(undefined)).toBe(false);
    expect(weightInBand(49.9)).toBe(false);
    expect(weightInBand(50)).toBe(true);
    expect(weightInBand(180)).toBe(true);
    expect(weightInBand(500)).toBe(true);
    expect(weightInBand(1800)).toBe(false);
  });
});

describe('the 16+ attestation (S18-9)', () => {
  it('is not on the goal step: a goal alone continues (S25 FR-8)', async () => {
    const screen = await render(<Onboarding />);
    // The first step IS the goal step — no separate welcome greeting.
    expect(screen.getByTestId('onboarding-goal-lose')).toBeTruthy();
    expect(screen.queryByTestId('onboarding-age-attest')).toBeNull();
    // No goal yet: the CTA says why it is grey (S25 FR-1).
    expect(screen.getByTestId('onboarding-cta-reason').props.children).toBe('Pick a goal to continue.');
    await fireEvent.press(screen.getByTestId('onboarding-goal-lose'));
    expect(screen.queryByTestId('onboarding-cta-reason')).toBeNull();
    await fireEvent.press(screen.getByTestId('onboarding-next'));
    expect(screen.getByTestId('onboarding-weight')).toBeTruthy();
  });

  it('a skipped body step asks for it on the plan step, and it gates Save', async () => {
    const screen = await render(<Onboarding />);
    await walkToBody(screen, '180', '165');
    await fireEvent.press(screen.getByTestId('onboarding-skip-body'));
    const box = screen.getByTestId('onboarding-age-attest');
    expect(box.props.accessibilityRole).toBe('checkbox');
    expect(box.props.accessibilityState).toEqual({ checked: false });
    expect(screen.getByTestId('onboarding-cta-reason').props.children).toBe(
      "Confirm you're 16 or older to save your plan.",
    );
    await fireEvent.press(screen.getByTestId('onboarding-save'));
    expect(mockSave).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('onboarding-age-attest'));
    expect(screen.getByTestId('onboarding-age-attest').props.accessibilityState).toEqual({ checked: true });
    expect(screen.queryByTestId('onboarding-cta-reason')).toBeNull();
    await fireEvent.press(screen.getByTestId('onboarding-save'));
    expect(mockSave).toHaveBeenCalledTimes(1);
  });

  it('an age of 16+ on the body step attests: no checkbox, and the stamp is written', async () => {
    const screen = await render(<Onboarding />);
    await walkToBody(screen, '180', '165');
    await fireEvent.press(screen.getByTestId('onboarding-sex-female'));
    await fireEvent.changeText(screen.getByTestId('onboarding-feet'), '5');
    await fireEvent.changeText(screen.getByTestId('onboarding-inches'), '6');
    await fireEvent.changeText(screen.getByTestId('onboarding-age'), '16');
    await fireEvent.press(screen.getByTestId('onboarding-next'));
    await fireEvent.press(screen.getByTestId('onboarding-activity-light'));
    await fireEvent.press(screen.getByTestId('onboarding-next'));
    expect(screen.queryByTestId('onboarding-age-attest')).toBeNull();
    await fireEvent.press(screen.getByTestId('onboarding-save'));
    expect(mockSave).toHaveBeenCalledTimes(1);
    expect(mockUpdateDoc).toHaveBeenCalledTimes(1);
  });

  it('an age under 16 is refused on the body step, and says why', async () => {
    const screen = await render(<Onboarding />);
    await walkToBody(screen, '180', '165');
    await fireEvent.press(screen.getByTestId('onboarding-sex-female'));
    await fireEvent.changeText(screen.getByTestId('onboarding-feet'), '5');
    await fireEvent.changeText(screen.getByTestId('onboarding-inches'), '6');
    await fireEvent.changeText(screen.getByTestId('onboarding-age'), '14');
    expect(screen.getByTestId('onboarding-age-error').props.children).toBe('You must be 16 or older to use Ignia.');
    await fireEvent.press(screen.getByTestId('onboarding-next'));
    expect(screen.getByTestId('onboarding-age')).toBeTruthy();
  });

  it('writes ageConfirmedAt AFTER the onboarding save, as a server timestamp', async () => {
    const screen = await render(<Onboarding />);
    await walkToBody(screen, '180', '165');
    await fireEvent.press(screen.getByTestId('onboarding-skip-body'));
    await fireEvent.press(screen.getByTestId('onboarding-age-attest'));
    await fireEvent.press(screen.getByTestId('onboarding-save'));

    expect(mockSave).toHaveBeenCalledTimes(1);
    expect(mockUpdateDoc).toHaveBeenCalledTimes(1);
    const [ref, patch] = mockUpdateDoc.mock.calls[0];
    expect(ref.path).toBe('users/u1');
    expect(patch).toEqual({ ageConfirmedAt: { __serverTimestamp: true } });
    // Order: the save flips the profile to Completed; only then does the
    // rules' Completed branch accept the field.
    expect(mockSave.mock.invocationCallOrder[0]).toBeLessThan(mockUpdateDoc.mock.invocationCallOrder[0]);
  });

  it('is never asked on a redo and nothing is stamped', async () => {
    mockProfile = { profileCompleted: true, goalDirection: 'lose', unitSystem: 'us' } as Partial<Profile>;
    const screen = await render(<Onboarding />);
    expect(screen.queryByTestId('onboarding-age-attest')).toBeNull();
    await fireEvent.press(screen.getByTestId('onboarding-next')); // goal, prefilled
    await fireEvent.changeText(screen.getByTestId('onboarding-weight'), '180');
    await fireEvent.press(screen.getByTestId('onboarding-next'));
    await fireEvent.press(screen.getByTestId('onboarding-skip-body'));
    await fireEvent.press(screen.getByTestId('onboarding-save'));
    expect(mockSave).toHaveBeenCalledTimes(1);
    expect(mockUpdateDoc).not.toHaveBeenCalled();
  });

  it('"Wrong account? Sign out" on the goal step asks first (S18-6, S25 FR-11)', async () => {
    const screen = await render(<Onboarding />);
    const link = screen.getByTestId('onboarding-signout');
    expect(link.props.accessibilityRole).toBe('button');
    await fireEvent.press(link);
    // The sheet is up and nothing has happened yet.
    expect(mockSignOut).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('confirm-go'));
    expect(mockSignOut).toHaveBeenCalledTimes(1);
  });

  it('the sign-out link is on the first step only', async () => {
    const screen = await render(<Onboarding />);
    await fireEvent.press(screen.getByTestId('onboarding-goal-lose'));
    await fireEvent.press(screen.getByTestId('onboarding-next'));
    expect(screen.queryByTestId('onboarding-signout')).toBeNull();
  });
});

describe('no ghost values, and a grey CTA says why (S25 FR-1)', () => {
  it('the weight field starts empty with the hint in words, and the CTA names what is missing', async () => {
    const screen = await render(<Onboarding />);
    await walkToWeight(screen);
    const field = screen.getByTestId('onboarding-weight');
    expect(field.props.placeholder).toBeUndefined();
    expect(screen.getByTestId('onboarding-weight-hint').props.children).toBe('Type it in lb — a rough number is fine.');
    expect(screen.getByTestId('onboarding-cta-reason').props.children).toBe('Enter your weight to continue.');
    await fireEvent.changeText(field, '180');
    expect(screen.queryByTestId('onboarding-cta-reason')).toBeNull();
  });

  it('body placeholders read as examples, and the CTA names the first missing answer', async () => {
    const screen = await render(<Onboarding />);
    await walkToBody(screen, '180', '165');
    expect(screen.getByTestId('onboarding-feet').props.placeholder).toBe('e.g. 5');
    expect(screen.getByTestId('onboarding-age').props.placeholder).toBe('e.g. 30');
    expect(screen.getByTestId('onboarding-cta-reason').props.children).toBe(
      'Choose male or female to continue, or skip for now.',
    );
    await fireEvent.press(screen.getByTestId('onboarding-sex-female'));
    expect(screen.getByTestId('onboarding-cta-reason').props.children).toBe(
      'Enter your height to continue, or skip for now.',
    );
  });
});

describe('the keyboard (S25 FR-2)', () => {
  it('iOS: no negative offset, so the footer CTA clears the keyboard', () => {
    // The view's frame already ends `insets.bottom` above the screen edge; a
    // -inset offset subtracted it twice and sat Continue behind the number pad.
    expect(keyboardOffsetFor('ios', 34)).toBe(0);
    expect(keyboardOffsetFor('android', 24)).toBe(-24);
  });

  it('return moves through height, then age, and the last field submits', async () => {
    const screen = await render(<Onboarding />);
    await walkToBody(screen, '180', '165');
    expect(screen.getByTestId('onboarding-feet').props.returnKeyType).toBe('next');
    expect(screen.getByTestId('onboarding-inches').props.returnKeyType).toBe('next');
    const age = screen.getByTestId('onboarding-age');
    expect(age.props.returnKeyType).toBe('done');
    await fireEvent.press(screen.getByTestId('onboarding-sex-female'));
    await fireEvent.changeText(screen.getByTestId('onboarding-feet'), '5');
    await fireEvent.changeText(screen.getByTestId('onboarding-inches'), '6');
    await fireEvent.changeText(screen.getByTestId('onboarding-age'), '30');
    await fireEvent(screen.getByTestId('onboarding-age'), 'submitEditing');
    expect(screen.getByTestId('onboarding-activity-light')).toBeTruthy();
  });

  it('the weight field submits to the next step when the number is usable', async () => {
    const screen = await render(<Onboarding />);
    await walkToWeight(screen);
    await fireEvent.changeText(screen.getByTestId('onboarding-weight'), '180');
    await fireEvent(screen.getByTestId('onboarding-weight'), 'submitEditing');
    expect(screen.getByTestId('onboarding-sex-female')).toBeTruthy();
  });
});

describe('weight bounds (S18-11)', () => {
  it('will not advance past 1800 lb, and says the band in lb', async () => {
    const screen = await render(<Onboarding />);
    await walkToWeight(screen);
    await fireEvent.changeText(screen.getByTestId('onboarding-weight'), '1800');
    expect(screen.getByTestId('onboarding-weight-error').props.children).toBe(
      'Enter a weight between 50 and 500\u00a0lb',
    );
    await fireEvent.press(screen.getByTestId('onboarding-next'));
    expect(screen.queryByTestId('onboarding-skip-body')).toBeNull();

    await fireEvent.changeText(screen.getByTestId('onboarding-weight'), '180');
    expect(screen.queryByTestId('onboarding-weight-error')).toBeNull();
    await fireEvent.press(screen.getByTestId('onboarding-next'));
    expect(screen.getByTestId('onboarding-skip-body')).toBeTruthy();
  });

  it('quotes the band in kg on a metric profile', async () => {
    mockProfile = { profileCompleted: false, unitSystem: 'metric' } as Partial<Profile>;
    const screen = await render(<Onboarding />);
    await walkToWeight(screen);
    await fireEvent.changeText(screen.getByTestId('onboarding-weight'), '800');
    expect(screen.getByTestId('onboarding-weight-error').props.children).toBe(
      'Enter a weight between 23 and 226\u00a0kg',
    );
  });
});

describe('metric height (S18-8)', () => {
  beforeEach(() => {
    mockProfile = { profileCompleted: false, unitSystem: 'metric' } as Partial<Profile>;
  });

  it('shows one cm field instead of ft/in, and saves whole inches', async () => {
    const screen = await render(<Onboarding />);
    await walkToBody(screen, '82', '75');
    expect(screen.queryByTestId('onboarding-feet')).toBeNull();
    const cm = screen.getByTestId('onboarding-height-cm');
    expect(cm.props.accessibilityLabel).toBe('Height (cm)');

    await fireEvent.press(screen.getByTestId('onboarding-sex-female'));
    await fireEvent.changeText(cm, '175');
    await fireEvent.changeText(screen.getByTestId('onboarding-age'), '30');
    await fireEvent.press(screen.getByTestId('onboarding-next'));
    await fireEvent.press(screen.getByTestId('onboarding-activity-light'));
    await fireEvent.press(screen.getByTestId('onboarding-next'));
    await fireEvent.press(screen.getByTestId('onboarding-save'));

    expect(mockSave.mock.calls[0][1].heightIn).toBe(69);
  });

  it('rejects an out-of-band cm value with the band in cm, and does not advance', async () => {
    const screen = await render(<Onboarding />);
    await walkToBody(screen, '82', '75');
    await fireEvent.press(screen.getByTestId('onboarding-sex-female'));
    await fireEvent.changeText(screen.getByTestId('onboarding-height-cm'), '17');
    await fireEvent.changeText(screen.getByTestId('onboarding-age'), '30');
    const err = screen.getByTestId('onboarding-height-error');
    expect(err.props.children).toBe('Enter a height between 102\u00a0cm and 243\u00a0cm');
    expect(err.props.accessibilityRole).toBe('alert');
    await fireEvent.press(screen.getByTestId('onboarding-next'));
    expect(screen.queryByTestId('onboarding-activity-light')).toBeNull();
  });

  it('prefills the cm field from a stored heightIn on a redo', async () => {
    mockProfile = {
      profileCompleted: true,
      unitSystem: 'metric',
      goalDirection: 'lose',
      sex: 'female',
      heightIn: 64,
      age: 45,
      activityLevel: 'light',
    } as Partial<Profile>;
    const screen = await render(<Onboarding />);
    await fireEvent.press(screen.getByTestId('onboarding-next'));
    await fireEvent.changeText(screen.getByTestId('onboarding-weight'), '82');
    await fireEvent.press(screen.getByTestId('onboarding-next'));
    // 64 in × 2.54 = 162.56 → 163
    expect(screen.getByTestId('onboarding-height-cm').props.value).toBe('163');
  });
});

describe('US height band (S18-8, the other half)', () => {
  it('says the band in feet and inches, not bare inch counts', async () => {
    const screen = await render(<Onboarding />);
    await walkToBody(screen, '180', '165');
    await fireEvent.changeText(screen.getByTestId('onboarding-feet'), '2');
    await fireEvent.changeText(screen.getByTestId('onboarding-inches'), '0');
    expect(screen.getByTestId('onboarding-height-error').props.children).toBe(
      'Enter a height between 3 ft 4\u00a0in and 8 ft 0\u00a0in',
    );
  });
});

describe('weight step under the number pad (UX r3 M-TRUNC-1)', () => {
  it('scrolls the step to its end when the keyboard arrives, so the lb/kg toggle shows whole', async () => {
    const RN = require('react-native');
    const shows: (() => void)[] = [];
    const realAdd = RN.Keyboard.addListener;
    jest.spyOn(RN.Keyboard, 'addListener').mockImplementation((...a: unknown[]) => {
      const [name, cb] = a as [string, () => void];
      if (name === 'keyboardDidShow') shows.push(cb);
      return realAdd.call(RN.Keyboard, name, cb);
    });
    const toEnd = jest.spyOn(RN.ScrollView.prototype, 'scrollToEnd').mockImplementation(() => {});
    jest.spyOn(global, 'requestAnimationFrame').mockImplementation((cb: FrameRequestCallback) => {
      cb(0);
      return 0;
    });
    const screen = await render(<Onboarding />);
    const before = shows.length;
    await walkToWeight(screen);
    expect(shows.length).toBeGreaterThan(before);
    shows[shows.length - 1]();
    expect(toEnd).toHaveBeenCalledWith({ animated: true });
    jest.restoreAllMocks();
  });
});
