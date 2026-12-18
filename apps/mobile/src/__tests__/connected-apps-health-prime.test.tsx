/**
 * Connected apps — the Health Connect / HealthKit rationale sheet (S18
 * "priming"). Flipping the switch on explains what is read and written and
 * where it goes BEFORE the OS prompt; Continue runs the connect, Not now
 * leaves everything as it was. A reconnect for wider scopes skips the sheet.
 */
import React from 'react';
import { Platform } from 'react-native';
import { fireEvent, renderWithProviders as render, waitFor } from '@/test-utils';

const mockConnect = jest.fn().mockResolvedValue(true);
const mockDisconnect = jest.fn().mockResolvedValue(undefined);
let mockHealth = {
  available: true,
  connected: false,
  syncing: false,
  needsReauth: false,
  connect: mockConnect,
  disconnect: mockDisconnect,
  syncNow: jest.fn().mockResolvedValue(0),
};

jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: null }) }));
// The rationale is a native `fit` sheet on iOS (Body review P1); draw it in place.
jest.mock('@/components/BottomSheet', () => require('./js-sheet').jsSheetModule());
// The screen sets its native header through `Stack.Screen`, which needs a
// navigator this test does not mount; its header-left fallback is drawn in place.
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
  Stack: { Screen: ({ options }: { options?: { headerLeft?: () => unknown } }) => options?.headerLeft?.() ?? null },
}));
jest.mock('@/lib/health-sync', () => ({ useHealthSync: () => mockHealth }));
jest.mock('@/lib/oura', () => ({
  useOura: () => ({
    status: { connected: false },
    ready: true,
    busy: false,
    result: null,
    daily: null,
    failed: false,
    needsScopeUpgrade: false,
    connect: jest.fn(),
    disconnect: jest.fn(),
    syncNow: jest.fn(),
  }),
}));

import ConnectedAppsScreen from '@/app/connected-apps';

beforeEach(() => {
  jest.clearAllMocks();
  mockHealth = { ...mockHealth, connected: false, needsReauth: false };
});

it('shows the rationale before asking, and Continue runs the connect', async () => {
  const ui = await render(<ConnectedAppsScreen />);
  expect(ui.queryByTestId('health-prime')).toBeNull();
  await fireEvent.press(ui.getByTestId('health-toggle'));
  await waitFor(() => expect(ui.getByTestId('health-prime')).toBeTruthy());
  expect(mockConnect).not.toHaveBeenCalled();

  const go = ui.getByTestId('health-prime-continue');
  expect(go.props.accessibilityRole).toBe('button');
  await fireEvent.press(go);
  await waitFor(() => expect(mockConnect).toHaveBeenCalledTimes(1));
});

it('Not now asks nothing and changes nothing', async () => {
  const ui = await render(<ConnectedAppsScreen />);
  await fireEvent.press(ui.getByTestId('health-toggle'));
  await waitFor(() => expect(ui.getByTestId('health-prime')).toBeTruthy());
  const notNow = ui.getByTestId('health-prime-not-now');
  expect(notNow.props.accessibilityRole).toBe('button');
  await fireEvent.press(notNow);
  expect(mockConnect).not.toHaveBeenCalled();
  expect(mockDisconnect).not.toHaveBeenCalled();
});

it('Disconnect disconnects without a sheet', async () => {
  mockHealth = { ...mockHealth, connected: true };
  const ui = await render(<ConnectedAppsScreen />);
  await fireEvent.press(ui.getByTestId('health-toggle'));
  await waitFor(() => expect(mockDisconnect).toHaveBeenCalledTimes(1));
  expect(ui.queryByTestId('health-prime')).toBeNull();
});

describe('a failed connect (IGNIA-MOBILE-19)', () => {
  const { captureError } = jest.requireMock('@/lib/sentry') as { captureError: jest.Mock };

  async function connectVia(ui: Awaited<ReturnType<typeof render>>) {
    await fireEvent.press(ui.getByTestId('health-toggle'));
    await waitFor(() => expect(ui.getByTestId('health-prime')).toBeTruthy());
    await fireEvent.press(ui.getByTestId('health-prime-continue'));
    await waitFor(() => expect(mockConnect).toHaveBeenCalledTimes(1));
  }

  it('HealthKit Code=5 (sheet left unanswered) is not reported', async () => {
    mockConnect.mockRejectedValueOnce(new Error('Error Domain=com.apple.healthkit Code=5 "(null)"'));
    const ui = await render(<ConnectedAppsScreen />);
    await connectVia(ui);
    // The catch ran: the user is told, and Health stays not connected.
    await waitFor(() => expect(ui.getByText(/^Permission denied\./)).toBeTruthy());
    expect(ui.getByTestId('health-row-status')).toHaveTextContent('Not connected');
    expect(captureError).not.toHaveBeenCalled();
  });

  it('an unexpected failure is still reported', async () => {
    mockConnect.mockRejectedValueOnce(new Error('boom'));
    const ui = await render(<ConnectedAppsScreen />);
    await connectVia(ui);
    await waitFor(() => expect(captureError).toHaveBeenCalledWith(
      expect.any(Error), { where: 'connectedApps.toggleHealth' },
    ));
  });
});

it('a reconnect for wider scopes goes straight to the OS — the explanation was already given', async () => {
  mockHealth = { ...mockHealth, connected: true, needsReauth: true };
  const ui = await render(<ConnectedAppsScreen />);
  await fireEvent.press(ui.getByTestId('health-sync-now'));
  await waitFor(() => expect(mockConnect).toHaveBeenCalledTimes(1));
  expect(ui.queryByTestId('health-prime')).toBeNull();
});

describe('the sheet lists what this platform is asked for', () => {
  afterEach(() => jest.restoreAllMocks());

  it('iOS: steps and distance are read, workouts are not written', async () => {
    const ui = await render(<ConnectedAppsScreen />);
    await fireEvent.press(ui.getByTestId('health-toggle'));
    await waitFor(() => expect(ui.getByTestId('health-prime')).toBeTruthy());
    expect(ui.getByText(/^Reads: .*steps, walking and running distance.*heart rate/)).toBeTruthy();
    expect(ui.getByText('Writes: your weigh-ins, body fat, sleep, water and meals.')).toBeTruthy();
    expect(ui.getByText(/never sold.*Google Gemini/)).toBeTruthy();
  });

  it('Android: no steps, and finished workouts are written', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const ui = await render(<ConnectedAppsScreen />);
    await fireEvent.press(ui.getByTestId('health-toggle'));
    await waitFor(() => expect(ui.getByTestId('health-prime')).toBeTruthy());
    expect(ui.getByText('Reads: weight, sleep, water, active energy and workouts.')).toBeTruthy();
    expect(ui.getByText(/^Writes: .*finished workouts\.$/)).toBeTruthy();
    expect(ui.queryByText(/steps/)).toBeNull();
  });
});
