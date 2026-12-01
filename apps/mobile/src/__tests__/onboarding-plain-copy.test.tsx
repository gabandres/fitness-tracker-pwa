import { fireEvent, renderWithProviders as render } from '@/test-utils';
import { attestIfAsked } from '@/test-support/onboarding';
import type { Profile } from '@macrolog/core';
import { en } from '@/i18n/en';

/**
 * Plain-language onboarding (2026-11-19). Only 33% of signups ever logged a
 * food, and the copy assumed a calorie-counting vocabulary. Pinned here:
 *  - every activity level carries an example line under its label;
 *  - the plan step says what the calorie number is FOR, in the goal's words,
 *    on a first run with the suggested numbers (not once the user types their
 *    own, and not on a redo, which has its own basis line);
 *  - the plan step says why protein is there.
 * Asserted by testID and key, so the copy itself can change without this file.
 */

let mockProfile: Partial<Profile> | null = null;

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
  saveOnboardingV2: async () => undefined,
  getLatestDailyWeight: async () => null,
  getRecentLogs: async () => [],
  getAllDailyWeights: async () => ({}),
  setUnitSystem: async () => undefined,
}));
jest.mock('@/lib/ledger-ops', () => ({ writeDailyMetric: async () => undefined }));
jest.mock('@/lib/analytics', () => ({ track: jest.fn() }));
jest.mock('@/lib/tracker-prefs', () => ({ initTrackerPrefsForNewAccount: async () => undefined }));
jest.mock('@/lib/firebase', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({
  doc: () => ({}),
  updateDoc: async () => undefined,
  serverTimestamp: () => ({ __serverTimestamp: true }),
}));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
  useLocalSearchParams: () => ({}),
}));

import Onboarding from '@/app/onboarding';
import { MEASURED_MIN_DAYS } from '@macrolog/core';

beforeEach(() => {
  mockProfile = { profileCompleted: false };
});

type Screen = Awaited<ReturnType<typeof render>>;

async function toActivity(screen: Screen, goal: 'lose' | 'maintain' | 'gain') {
  const { getByTestId } = screen;
  await fireEvent.press(getByTestId(`onboarding-goal-${goal}`));
  await fireEvent.press(getByTestId('onboarding-next'));
  await fireEvent.changeText(getByTestId('onboarding-weight'), '180');
  await fireEvent.press(getByTestId('onboarding-next'));
  await fireEvent.press(getByTestId('onboarding-sex-female'));
  await fireEvent.changeText(getByTestId('onboarding-feet'), '5');
  await fireEvent.changeText(getByTestId('onboarding-inches'), '6');
  await fireEvent.changeText(getByTestId('onboarding-age'), '30');
  await fireEvent.press(getByTestId('onboarding-next'));
}

async function toPlan(screen: Screen, goal: 'lose' | 'maintain' | 'gain') {
  await toActivity(screen, goal);
  await fireEvent.press(screen.getByTestId('onboarding-activity-light'));
  await fireEvent.press(screen.getByTestId('onboarding-next'));
}

describe('activity step', () => {
  it('shows an example line under each of the five levels', async () => {
    const screen = await render(<Onboarding />);
    await toActivity(screen, 'lose');
    for (const level of ['sedentary', 'light', 'moderate', 'active', 'very_active']) {
      const hint = screen.getByTestId(`onboarding-activity-hint-${level}`);
      expect(hint).toBeTruthy();
      // A real line, not an empty or missing-key render.
      expect(String(hint.props.children).length).toBeGreaterThan(5);
    }
  });
});

const text = (el: { props: Record<string, unknown> }) => String(([] as unknown[]).concat(el.props.children).join(''));

describe('plan step: three lines (S25 FR-3)', () => {
  it.each([
    ['lose', /^Losing about \d\.\d\slb a week$/],
    ['maintain', /^Holding your weight steady$/],
    ['gain', /^Gaining about \d\.\d\slb a week$/],
  ] as const)('says the weekly pace the targets give when the goal is %s', async (goal, re) => {
    const screen = await render(<Onboarding />);
    await toPlan(screen, goal);
    expect(text(screen.getByTestId('onboarding-plan-pace'))).toMatch(re);
  });

  it('says what happens next, with the measured-days threshold from core', async () => {
    const screen = await render(<Onboarding />);
    await toPlan(screen, 'lose');
    expect(text(screen.getByTestId('onboarding-plan-next'))).toBe(
      en['onboarding.planLearn'].replace('{n}', String(MEASURED_MIN_DAYS)),
    );
  });

  it('folds the basis and why-protein under "How we got this"', async () => {
    const screen = await render(<Onboarding />);
    await toPlan(screen, 'lose');
    expect(screen.queryByTestId('onboarding-plan-basis')).toBeNull();
    expect(screen.queryByTestId('onboarding-plan-protein-why')).toBeNull();
    const how = screen.getByTestId('onboarding-plan-how');
    expect(how.props.accessibilityRole).toBe('button');
    expect(how.props.accessibilityState).toEqual({ expanded: false });
    await fireEvent.press(how);
    expect(screen.getByTestId('onboarding-plan-how').props.accessibilityState).toEqual({ expanded: true });
    expect(screen.getByTestId('onboarding-plan-basis')).toBeTruthy();
    expect(screen.getByTestId('onboarding-plan-protein-why')).toBeTruthy();
  });

  it('a typed number is the user\'s own: the next line says so, and the pace follows it', async () => {
    const screen = await render(<Onboarding />);
    await toPlan(screen, 'lose');
    const before = text(screen.getByTestId('onboarding-plan-pace'));
    await fireEvent.press(screen.getByTestId('onboarding-kcal'));
    await fireEvent.changeText(screen.getByTestId('onboarding-kcal-input'), '1600');
    expect(text(screen.getByTestId('onboarding-plan-next'))).toBe(en['onboarding.planBasisOwn']);
    expect(text(screen.getByTestId('onboarding-plan-pace'))).not.toBe(before);
  });

  it('a redo keeps its own basis line, under "How we got this"', async () => {
    mockProfile = { profileCompleted: true, goalDirection: 'maintain' };
    const screen = await render(<Onboarding />);
    await fireEvent.press(screen.getByTestId('onboarding-goal-maintain'));
    await fireEvent.press(screen.getByTestId('onboarding-next'));
    await fireEvent.changeText(screen.getByTestId('onboarding-weight'), '180');
    await fireEvent.press(screen.getByTestId('onboarding-next'));
    await fireEvent.press(screen.getByTestId('onboarding-skip-body'));
    await attestIfAsked(screen);
    await fireEvent.press(screen.getByTestId('onboarding-plan-how'));
    expect(screen.getByTestId('onboarding-plan-basis')).toBeTruthy();
  });
});
