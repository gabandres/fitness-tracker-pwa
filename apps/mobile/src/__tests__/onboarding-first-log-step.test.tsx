import { fireEvent, renderWithProviders as render, waitFor } from '@/test-utils';
import { attestIfAsked } from '@/test-support/onboarding';
import type { Profile } from '@macrolog/core';
import { parseEntryPrefill } from '@/lib/entry-prefill';

/**
 * The first-log step — retention lever 1 (`STATUS.md` §3, 2026-09-02).
 *
 * `config/retention` read that day: 19 of 30 signups never reached three
 * logs, and the ones who did logged less than once a day. The research is
 * one-sided — a meaningful action in session one is worth 2–3× at D30 — so
 * onboarding now ends by offering the first log before Today is ever seen
 * empty.
 *
 * Pinned here: the step is LAST, straight after the saved plan (the
 * reminders step that sat between them was removed 2026-11-19), it never appears on a redo, "Log my last meal" lands on Today
 * with the add sheet open AND holds the guided tour so the tour cannot push
 * itself over the sheet, and "I'll do it later" lands on plain Today with the
 * tour untouched.
 */

let mockProfile: Partial<Profile> | null = null;
const mockSave = jest.fn().mockResolvedValue(undefined);
const mockReplace = jest.fn();
const mockPush = jest.fn();
const mockHoldTour = jest.fn();

jest.mock('@/lib/auth', () => ({
  useAuth: () => ({
    user: { uid: 'u1', email: 'a@b.co' },
    get profile() {
      return mockProfile;
    },
    signOut: jest.fn(),
  }),
}));
const mockGetLatestWeight = jest.fn().mockResolvedValue(null);
const mockWriteMetric = jest.fn().mockResolvedValue(undefined);
jest.mock('@/lib/ledger', () => ({ saveOnboardingV2: (...args: unknown[]) => mockSave(...args),
  // The redo's one-shot reads for the weight prefill and the plan preview.
  getLatestDailyWeight: (...a: unknown[]) => mockGetLatestWeight(...a),
  getRecentLogs: async () => [],
  getAllDailyWeights: async () => ({}),
}));
jest.mock('@/lib/ledger-ops', () => ({ writeDailyMetric: (...a: unknown[]) => mockWriteMetric(...a) }));
jest.mock('@/lib/analytics', () => ({ track: jest.fn() }));

// `onboarding.tsx` stamps `ageConfirmedAt` straight through the SDK after the
// save (see `stampAgeConfirmed` there). The real package is ESM jest cannot
// parse, and `@/lib/firebase` initialises an app on import — mock both.
const mockUpdateDoc = jest.fn().mockResolvedValue(undefined);
jest.mock('@/lib/firebase', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({
  doc: (...a: unknown[]) => ({ path: (a as unknown[]).slice(1).map(String).join('/') }),
  updateDoc: (...a: unknown[]) => mockUpdateDoc(...(a as [])),
  serverTimestamp: () => ({ __serverTimestamp: true }),
}));
jest.mock('@/lib/tracker-prefs', () => ({ initTrackerPrefsForNewAccount: jest.fn().mockResolvedValue(undefined) }));
jest.mock('@/lib/tour', () => ({ holdTour: (...args: unknown[]) => mockHoldTour(...args) }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useRouter: () => ({ push: mockPush, replace: mockReplace, back: jest.fn() }),
  useLocalSearchParams: () => ({}),
}));

import Onboarding from '@/app/onboarding';

beforeEach(() => {
  mockProfile = { profileCompleted: false };
  mockSave.mockClear();
  mockReplace.mockClear();
  mockPush.mockClear();
  mockHoldTour.mockClear();
});

type Screen = Awaited<ReturnType<typeof render>>;

/** goal → weight → body (skipped) → plan → save. */
async function walkToFirstLog(screen: Screen) {
  const { getByTestId } = screen;
  await fireEvent.press(getByTestId('onboarding-goal-lose'));
  await fireEvent.press(getByTestId('onboarding-next'));
  await fireEvent.changeText(getByTestId('onboarding-weight'), '180');
  await fireEvent.press(getByTestId('onboarding-next'));
  await fireEvent.press(getByTestId('onboarding-skip-body'));
  await attestIfAsked(screen);
  await fireEvent.press(getByTestId('onboarding-save'));
}

describe('onboarding ends by offering the first log', () => {
  it('is the last step, reached straight from the saved plan, and does not leave yet', async () => {
    const screen = await render(<Onboarding />);
    await walkToFirstLog(screen);
    expect(mockSave).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('onboarding-first-log')).toBeTruthy();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockHoldTour).not.toHaveBeenCalled();
  });

  it('has Back to the plan, and no duplicate "Log my last meal" button (UX r2 P-MOB-A28, U-IA-3)', async () => {
    const screen = await render(<Onboarding />);
    await walkToFirstLog(screen);
    expect(screen.queryByTestId('onboarding-first-log-cta')).toBeNull();
    expect(screen.queryByTestId('onboarding-next')).toBeNull();
    await fireEvent.press(screen.getByTestId('onboarding-back'));
    expect(screen.getByTestId('onboarding-preview')).toBeTruthy();
  });

  it('"Search a food" lands on Today with the add sheet open and the tour held', async () => {
    const screen = await render(<Onboarding />);
    await walkToFirstLog(screen);
    await fireEvent.press(screen.getByTestId('onboarding-first-log-search'));
    expect(mockHoldTour).toHaveBeenCalledTimes(1);
    expect(mockReplace).toHaveBeenCalledTimes(1);
    const arg = mockReplace.mock.calls[0][0] as { pathname: string; params: { openAdd: string } };
    expect(arg.pathname).toBe('/(app)');
    expect(arg.params.openAdd).toMatch(/^\d+$/);
  });

  it('"I\'ll do it later" lands on plain Today and leaves the tour alone', async () => {
    const screen = await render(<Onboarding />);
    await walkToFirstLog(screen);
    await fireEvent.press(screen.getByTestId('onboarding-first-log-later'));
    expect(mockReplace).toHaveBeenCalledWith('/(app)');
    expect(mockHoldTour).not.toHaveBeenCalled();
  });

  it('never appears on a redo — an existing user editing goals returns to Settings', async () => {
    mockProfile = { profileCompleted: true, goal: 'lose', weightLbs: 180, targetWeightLbs: 165 } as Partial<Profile>;
    const screen = await render(<Onboarding />);
    // A redo starts on the goal step; walk it to the plan and save.
    const { getByTestId, queryByTestId } = screen;
    await fireEvent.press(getByTestId('onboarding-goal-lose'));
    await fireEvent.press(getByTestId('onboarding-next'));
    await fireEvent.changeText(getByTestId('onboarding-weight'), '180');
    await fireEvent.press(getByTestId('onboarding-next'));
    if (queryByTestId('onboarding-skip-body')) await fireEvent.press(getByTestId('onboarding-skip-body'));
    await attestIfAsked(screen);
    await fireEvent.press(getByTestId('onboarding-save'));
    expect(mockReplace).toHaveBeenCalledWith('/settings');
    expect(queryByTestId('onboarding-first-log')).toBeNull();
    expect(mockHoldTour).not.toHaveBeenCalled();
  });
});

describe('the three first-log options are real buttons (S25 FR-4)', () => {
  it('each is a button named by its visible text', async () => {
    const screen = await render(<Onboarding />);
    await walkToFirstLog(screen);
    for (const [how, label] of [
      ['search', 'Search a food'],
      ['scan', 'Snap a photo of the plate'],
      ['write', 'Write it in'],
    ] as const) {
      const b = screen.getByTestId(`onboarding-first-log-${how}`);
      expect(b.props.accessibilityRole).toBe('button');
      expect(b.props.accessibilityLabel).toBe(label);
    }
  });

  it('Search opens the add sheet on its search (keyboard up), tour held', async () => {
    const screen = await render(<Onboarding />);
    await walkToFirstLog(screen);
    await fireEvent.press(screen.getByTestId('onboarding-first-log-search'));
    const arg = mockReplace.mock.calls[0][0] as { pathname: string; params: Record<string, string> };
    expect(arg.pathname).toBe('/(app)');
    expect(arg.params.openAdd).toMatch(/^\d+$/);
    expect(arg.params.prefill).toBeUndefined();
    expect(mockHoldTour).toHaveBeenCalledTimes(1);
  });

  it('Write it in opens the add sheet on the blank form', async () => {
    const screen = await render(<Onboarding />);
    await walkToFirstLog(screen);
    await fireEvent.press(screen.getByTestId('onboarding-first-log-write'));
    const arg = mockReplace.mock.calls[0][0] as { pathname: string; params: Record<string, string> };
    expect(arg.params.openAdd).toMatch(/^\d+$/);
    expect(parseEntryPrefill(arg.params.prefill)).toEqual({ blank: true });
  });

  it('Photo lands on Today with the camera pushed over it', async () => {
    const screen = await render(<Onboarding />);
    await walkToFirstLog(screen);
    await fireEvent.press(screen.getByTestId('onboarding-first-log-scan'));
    expect(mockReplace).toHaveBeenCalledWith('/(app)');
    expect(mockPush).toHaveBeenCalledWith('/scan');
    expect(mockReplace.mock.invocationCallOrder[0]).toBeLessThan(mockPush.mock.invocationCallOrder[0]);
  });
});

describe('fewer taps to the first log (UX round 2, U-EFF-1 / U-HIER-2)', () => {
  it('a goal tap moves on by itself', async () => {
    const screen = await render(<Onboarding />);
    await fireEvent.press(screen.getByTestId('onboarding-goal-lose'));
    await waitFor(() => expect(screen.getByTestId('onboarding-weight')).toBeTruthy());
  });

  it('the weight step keeps the step eyebrow and has one submit on iOS (no return key pill)', async () => {
    const screen = await render(<Onboarding />);
    await fireEvent.press(screen.getByTestId('onboarding-goal-lose'));
    await waitFor(() => expect(screen.getByTestId('onboarding-weight')).toBeTruthy());
    expect(screen.getByTestId('onboarding-step-label', { includeHiddenElements: true })).toHaveTextContent(/2/);
    expect(screen.getByTestId('onboarding-weight').props.returnKeyType).toBeUndefined();
  });
});

