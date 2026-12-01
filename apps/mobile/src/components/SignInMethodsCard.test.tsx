import React from 'react';
import { Alert } from 'react-native';
import { fireEvent, renderWithProviders as render, waitFor } from '@/test-utils';
import { LinkError, type LinkableProvider, toLinkError } from '@/lib/link-error';

/**
 * Sign-in methods card — the proactive half of account linking.
 *
 * The invariants worth pinning are the destructive ones: you must not be able
 * to strip your only way into the account, and a `credential-in-use` failure
 * must not be presented as "try again" (that identity is already a separate
 * account; retrying can never succeed).
 */

const mockLinkProvider = jest.fn().mockResolvedValue(undefined);
const mockLinkPassword = jest.fn().mockResolvedValue(undefined);
const mockUnlinkProvider = jest.fn().mockResolvedValue(undefined);
let mockLinked: LinkableProvider[] = ['password'];

// Disconnect confirms through the branded ConfirmSheet (UX_AUDIT S16-10),
// not Alert — capture the options so tests can invoke onConfirm.
const mockConfirm = jest.fn();
jest.mock('@/components/ConfirmSheet', () => ({
  confirm: (o: unknown) => mockConfirm(o),
}));

jest.mock('@/lib/auth', () => ({
  useAuth: () => ({
      user: { uid: 'u1', email: 'a@b.co' },
      linkedProviders: mockLinked,
      linkProvider: mockLinkProvider,
      linkPassword: mockLinkPassword,
      unlinkProvider: mockUnlinkProvider,
    appleAvailable: false,
  }),
}));

import { SignInMethodsCard } from './SignInMethodsCard';

beforeEach(() => {
  mockLinkProvider.mockClear().mockResolvedValue(undefined);
  mockLinkPassword.mockClear().mockResolvedValue(undefined);
  mockUnlinkProvider.mockClear().mockResolvedValue(undefined);
  mockLinked = ['password'];
  mockConfirm.mockClear();
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});

afterEach(() => jest.restoreAllMocks());

describe('SignInMethodsCard', () => {
  it('connects Google to the account you are already signed into', async () => {
    const screen = await render(<SignInMethodsCard />);

    await fireEvent.press(screen.getByTestId('signin-methods-connect-google.com'));

    await waitFor(() => expect(mockLinkProvider).toHaveBeenCalledWith('google.com'));
  });

  it('refuses to disconnect the only remaining method', async () => {
    mockLinked = ['password'];
    const screen = await render(<SignInMethodsCard />);

    // Password is the sole provider: no disconnect control at all (S25 r5
    // SET-3), a "Your only sign-in" tag in its place that is not a button.
    expect(screen.queryByTestId('signin-methods-disconnect-password')).toBeNull();
    const tag = screen.getByTestId('signin-methods-only-password');
    // After the lock glyph (an icon-font character, hidden from the label).
    expect(tag).toHaveTextContent(/Your only sign-in$/);
    expect(tag.props.accessibilityRole).toBeUndefined();
    expect(tag.props.accessibilityLabel).toMatch(/^Your only sign-in\. Connect another method/);
    // Nothing to press: no touchable anywhere on the row. (A fireEvent.press
    // here would walk up to ConnectRow's own `onPress` PROP, which no real
    // touch can reach once the button is not drawn.)
    expect(screen.queryByRole('button', { name: /Disconnect/ })).toBeNull();
    // The caption that explained a greyed button is gone with the button.
    expect(screen.queryByText(/only way in/)).toBeNull();
  });

  it('a second method turns the tag back into Disconnect on both rows', async () => {
    mockLinked = ['password', 'google.com'];
    const screen = await render(<SignInMethodsCard />);
    expect(screen.queryByTestId('signin-methods-only-password')).toBeNull();
    expect(screen.getByTestId('signin-methods-disconnect-password')).toBeTruthy();
    expect(screen.getByTestId('signin-methods-disconnect-google.com')).toBeTruthy();
  });

  it('allows disconnecting once a second method exists', async () => {
    mockLinked = ['password', 'google.com'];
    const screen = await render(<SignInMethodsCard />);

    await fireEvent.press(screen.getByTestId('signin-methods-disconnect-google.com'));

    // Confirmation goes through the branded ConfirmSheet; invoke its action.
    const opts = mockConfirm.mock.calls[0][0] as { destructive?: boolean; onConfirm: () => void };
    expect(opts.destructive).toBe(true);
    opts.onConfirm();

    await waitFor(() => expect(mockUnlinkProvider).toHaveBeenCalledWith('google.com'));
  });

  it('does not offer a password row as connectable when one already exists', async () => {
    mockLinked = ['password', 'google.com'];
    const screen = await render(<SignInMethodsCard />);

    expect(screen.queryByTestId('signin-methods-add-password')).toBeNull();
  });

  it('reports credential-in-use as its own message, not a retry prompt', async () => {
    mockLinkProvider.mockRejectedValueOnce(new LinkError('credential-in-use'));
    const screen = await render(<SignInMethodsCard />);

    await fireEvent.press(screen.getByTestId('signin-methods-connect-google.com'));

    await waitFor(() => expect(Alert.alert).toHaveBeenCalled());
    const [, body] = (Alert.alert as jest.Mock).mock.calls[0];
    expect(body).toMatch(/already its own separate/i);
    expect(body).not.toMatch(/try again/i);
    // **Where** the deletion happens is the load-bearing half. The first copy
    // said "or delete that account first" and stopped there; an account can
    // only be deleted from inside itself, so the reader hunts for a delete
    // control in the account they are already in, finds none, and concludes
    // the advice is impossible. Reported off a device 2026-08-29.
    expect(body).toMatch(/from inside it/i);
  });

  it('stays silent when the user cancels the provider picker', async () => {
    mockLinkProvider.mockRejectedValueOnce(new LinkError('cancelled'));
    const screen = await render(<SignInMethodsCard />);

    await fireEvent.press(screen.getByTestId('signin-methods-connect-google.com'));

    await waitFor(() => expect(mockLinkProvider).toHaveBeenCalled());
    // Backing out of a picker is a decision, not an error worth an alert.
    expect(Alert.alert).not.toHaveBeenCalled();
  });

  it('says why a password was refused instead of "try again" (weak-password)', async () => {
    mockLinked = ['google.com'];
    mockLinkPassword.mockRejectedValueOnce(toLinkError({ code: 'auth/password-does-not-meet-requirements' }));
    const screen = await render(<SignInMethodsCard />);

    await fireEvent.press(screen.getByTestId('signin-methods-add-password'));
    await fireEvent.changeText(screen.getByTestId('signin-methods-password-input'), 'short');
    await fireEvent.press(screen.getByTestId('signin-methods-password-submit'));

    await waitFor(() => expect(Alert.alert).toHaveBeenCalled());
    const [, body] = (Alert.alert as jest.Mock).mock.calls[0];
    expect(body).toMatch(/10 characters/);
  });
});

describe('toLinkError', () => {
  it('maps both password-policy codes to weak-password', () => {
    expect(toLinkError({ code: 'auth/weak-password' }).code).toBe('weak-password');
    expect(toLinkError({ code: 'auth/password-does-not-meet-requirements' }).code).toBe('weak-password');
  });

  it('keeps unknown codes as failed, with the native code attached', () => {
    const e = toLinkError({ code: 'auth/internal-error', message: 'boom' });
    expect(e.code).toBe('failed');
    expect(e.detail).toContain('auth/internal-error');
  });
});
