import { fireEvent, renderWithProviders as render, waitFor } from '@/test-utils';
import React from 'react';

/**
 * S25 (AND-2, AND-14, and the lead's iOS run): an empty submit said "That
 * email looks invalid." under the PASSWORD on Android and nothing at all on
 * iOS; the button was named "busy" by TalkBack after a failed submit; Return
 * on the password did not read as submitting. Each empty field is now said at
 * that field, the button keeps its words, and Return is "Go".
 */

const mockSignIn = jest.fn();
const mockReset = jest.fn();

const mockAuthValue = {
  signIn: (...a: unknown[]) => mockSignIn(...a),
  signUp: jest.fn(),
  resetPassword: (...a: unknown[]) => mockReset(...a),
  signInWithGoogle: jest.fn(),
  googleAvailable: true,
  signInWithApple: jest.fn(),
  appleAvailable: false,
  signInWithMicrosoft: jest.fn(),
  microsoftAvailable: false,
  pendingLink: null,
  clearPendingLink: jest.fn(),
};

jest.mock('@/lib/auth', () => ({ useAuth: () => mockAuthValue }));
jest.mock('@/components/WelcomeIntro', () => {
  const React = require('react');
  const { Pressable, Text } = require('react-native');
  return {
    WelcomeIntro: ({ onContinue }: { onContinue: (m: 'signin' | 'signup') => void }) =>
      React.createElement(
        Pressable,
        { testID: 'welcome-signin', onPress: () => onContinue('signin') },
        React.createElement(Text, null, 'sign in'),
      ),
  };
});
jest.mock('@/lib/haptics', () => ({ tap: jest.fn(), success: jest.fn(), warn: jest.fn() }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
}));

import SignIn from '@/app/sign-in';

type Screen = Awaited<ReturnType<typeof render>>;
async function openForm(screen: Screen) {
  await fireEvent.press(screen.getByTestId('welcome-signin'));
}

beforeEach(() => {
  mockSignIn.mockReset();
  mockReset.mockReset();
});

it('an empty email is said at the email field, and nothing is sent', async () => {
  const screen = await render(<SignIn />);
  await openForm(screen);
  await fireEvent.press(screen.getByTestId('signin-submit'));
  expect(screen.getByTestId('email-error')).toHaveTextContent('Enter your email');
  expect(screen.queryByTestId('password-error')).toBeNull();
  expect(screen.queryByTestId('signin-error')).toBeNull();
  expect(mockSignIn).not.toHaveBeenCalled();
});

it('an empty password is said at the password field', async () => {
  const screen = await render(<SignIn />);
  await openForm(screen);
  await fireEvent.changeText(screen.getByTestId('email'), 'a@b.co');
  await fireEvent.press(screen.getByTestId('signin-submit'));
  expect(screen.getByTestId('password-error')).toHaveTextContent('Enter your password');
  expect(screen.queryByTestId('email-error')).toBeNull();
  expect(mockSignIn).not.toHaveBeenCalled();
});

it('typing clears the field error', async () => {
  const screen = await render(<SignIn />);
  await openForm(screen);
  await fireEvent.press(screen.getByTestId('signin-submit'));
  await fireEvent.changeText(screen.getByTestId('email'), 'a');
  await waitFor(() => expect(screen.queryByTestId('email-error')).toBeNull());
});

it('Forgot password with no email asks for it at the field', async () => {
  const screen = await render(<SignIn />);
  await openForm(screen);
  await fireEvent.press(screen.getByTestId('signin-forgot'));
  expect(screen.getByTestId('email-error')).toHaveTextContent('Enter your email');
  expect(mockReset).not.toHaveBeenCalled();
});

it('Return on the password submits, and says so', async () => {
  mockSignIn.mockResolvedValue(undefined);
  const screen = await render(<SignIn />);
  await openForm(screen);
  await fireEvent.changeText(screen.getByTestId('email'), 'a@b.co');
  await fireEvent.changeText(screen.getByTestId('password'), 'Secret123x');
  const pw = screen.getByTestId('password');
  expect(pw.props.returnKeyType).toBe('go');
  await fireEvent(pw, 'submitEditing');
  expect(mockSignIn).toHaveBeenCalledWith('a@b.co', 'Secret123x');
});

it('the button keeps its name while busy (AND-2)', async () => {
  let fail: (e: unknown) => void = () => {};
  mockSignIn.mockReturnValue(new Promise((_, reject) => { fail = reject; }));
  const screen = await render(<SignIn />);
  await openForm(screen);
  await fireEvent.changeText(screen.getByTestId('email'), 'a@b.co');
  await fireEvent.changeText(screen.getByTestId('password'), 'Secret123x');
  // Not awaited: the press's handler is waiting on the sign-in above.
  void fireEvent.press(screen.getByTestId('signin-submit'));
  await waitFor(() => expect(screen.getByTestId('signin-submit').props.accessibilityState).toMatchObject({ busy: true }));
  expect(screen.getByTestId('signin-submit').props.accessibilityLabel).toBe('Sign in');
  // And after the failure that TalkBack used to name "busy".
  fail({ code: 'auth/invalid-credential' });
  await waitFor(() => expect(screen.getByTestId('signin-error')).toBeTruthy());
  expect(screen.getByTestId('signin-submit').props.accessibilityLabel).toBe('Sign in');
});
