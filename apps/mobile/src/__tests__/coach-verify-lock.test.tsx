import React from 'react';
import { fireEvent, renderWithProviders as render, waitFor } from '@/test-utils';

/**
 * The coach waits for a confirmed email (2026-11-19): every answer is a paid
 * model call. Unverified, the screen is a locked state with Verify and Back —
 * no composer, no quota read. The server's `EMAIL_NOT_VERIFIED` (the coach
 * stream's own `{ code }`) lands in the same state.
 */

let mockVerified: boolean = false;
const mockReload = jest.fn();
jest.mock('@/lib/auth', () => ({
  useAuth: () => ({
    user: { uid: 'u1', getIdToken: async () => 'tok' },
    emailVerified: mockVerified,
    sessionPresumed: false,
    reloadUser: () => mockReload(),
  }),
}));
const mockPush = jest.fn();
const mockBack = jest.fn();
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: mockBack, replace: jest.fn(), canGoBack: () => true }),
  useLocalSearchParams: () => mockParams,
}));
jest.mock('@/hooks/useCoach', () => ({
  useCoach: () => ({ loading: false, logs: [], tdee: {}, profile: null, dailyWeights: {} }),
}));
jest.mock('@macrolog/core', () => ({
  ...jest.requireActual('@macrolog/core'),
  buildCoachRequest: () => ({ v: 2 }),
}));
const mockQuota = jest.fn();
jest.mock('@/lib/ledger', () => ({ getConsultationQuota: (...a: unknown[]) => mockQuota(...a) }));
jest.mock('@/lib/connectivity', () => ({ isOffline: () => false, useIsOffline: () => false }));
jest.mock('@/lib/analytics', () => ({ track: jest.fn() }));
const mockStream = jest.fn();
jest.mock('@/lib/coach', () => ({
  ...jest.requireActual('@/lib/coach'),
  streamCoach: (...a: unknown[]) => mockStream(...a),
}));

import Coach from '@/app/coach';

beforeEach(() => {
  mockVerified = false;
  mockReload.mockReset().mockResolvedValue(false);
  mockQuota.mockReset().mockResolvedValue({ remaining: 3, limit: 3 });
  mockStream.mockReset();
  mockPush.mockReset();
  mockBack.mockReset();
  mockParams = {};
});

it('unverified: the locked state, with no composer and no quota read', async () => {
  const screen = await render(<Coach />);
  expect(screen.getByTestId('coach-locked')).toBeTruthy();
  expect(screen.queryByTestId('coach-input')).toBeNull();
  expect(mockQuota).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByTestId('locked-verify'));
  expect(mockPush).toHaveBeenCalledWith('/verify-email');
  await fireEvent.press(screen.getByTestId('locked-secondary'));
  expect(mockBack).toHaveBeenCalled();
});

it("verified: a server EMAIL_NOT_VERIFIED locks the screen when Firebase agrees", async () => {
  mockVerified = true;
  mockStream.mockRejectedValue(Object.assign(new Error('EMAIL_NOT_VERIFIED'), { code: 'EMAIL_NOT_VERIFIED' }));
  const screen = await render(<Coach />);
  expect(screen.queryByTestId('coach-locked')).toBeNull();
  await fireEvent.changeText(screen.getByTestId('coach-input'), 'How am I doing?');
  await fireEvent.press(screen.getByTestId('coach-ask'));
  await waitFor(() => expect(screen.getByTestId('coach-locked')).toBeTruthy());
});

it('verified: a stale-token refusal says try again instead of locking', async () => {
  mockVerified = true;
  mockReload.mockResolvedValue(true);
  mockStream.mockRejectedValue(Object.assign(new Error('EMAIL_NOT_VERIFIED'), { code: 'EMAIL_NOT_VERIFIED' }));
  const screen = await render(<Coach />);
  await fireEvent.changeText(screen.getByTestId('coach-input'), 'How am I doing?');
  await fireEvent.press(screen.getByTestId('coach-ask'));
  await waitFor(() => expect(screen.getByTestId('coach-reply')).toHaveTextContent(/verify\.nowConfirmed|confirmed now/));
  expect(screen.queryByTestId('coach-locked')).toBeNull();
});

it('the composer has a visible label, and a question passed in is typed but not sent (S25 TB-15)', async () => {
  mockVerified = true;
  mockParams = { q: 'About my trends: "You\'re losing about 1.4 lb a week." What should I focus on next?' };
  const screen = await render(<Coach />);
  expect(screen.getByTestId('coach-input-label')).toHaveTextContent('Your question for the coach');
  expect(screen.getByTestId('coach-input').props.value).toBe(mockParams.q);
  // Prefilled only: an ask spends a consultation, so nothing went out.
  expect(mockStream).not.toHaveBeenCalled();
  // The intro names what the coach is sent, so a weekly rate in the
  // prefilled question is not outside it (S25 r6 CO-1b): 14 days of meals
  // and weigh-ins, and the estimator's longer weight trend.
  expect(screen.getByText(/last 14 days of meals and weigh-ins, plus the weight trend, maintenance and target Trends shows you/)).toBeTruthy();
  // It says the text is a suggestion while untouched (S25 r21 CO-3), and not
  // once the user changes it.
  expect(screen.getByTestId('coach-suggested')).toHaveTextContent('Suggested question: edit it, or tap Ask.');
  await fireEvent.changeText(screen.getByTestId('coach-input'), 'Is my protein enough?');
  expect(screen.queryByTestId('coach-suggested')).toBeNull();
});

it('says how many QUESTIONS are left, and why Ask is greyed (S25 r2 TB-14)', async () => {
  mockVerified = true;
  const screen = await render(<Coach />);
  await waitFor(() => expect(screen.getByTestId('coach-remaining')).toHaveTextContent('3 of 3 questions left today'));
  expect(screen.getByTestId('coach-ask').props.accessibilityState).toMatchObject({ disabled: true });
  expect(screen.getByTestId('coach-ask-hint')).toHaveTextContent('Type a question, or tap one above');
  await fireEvent.changeText(screen.getByTestId('coach-input'), 'Am I eating enough protein?');
  expect(screen.queryByTestId('coach-ask-hint')).toBeNull();
});
