/**
 * Connected apps — the Body re-score (S20, 2026-10-04): Health leads the
 * screen (it is where weigh-ins come from, and Body's footer sends people
 * here), and disconnecting Oura asks first, because coming back means the
 * whole Oura sign-in again.
 */
import React from 'react';
import { fireEvent, renderWithProviders as render } from '@/test-utils';

jest.mock('@/components/BottomSheet', () => require('./js-sheet').jsSheetModule());
// The screen sets its native header through `Stack.Screen`, which needs a
// navigator this test does not mount; its header-left fallback is drawn in place.
const mockHeader: { options: Record<string, unknown> | null } = { options: null };
let mockCanGoBack = true;
const mockReplace = jest.fn();
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useRouter: () => ({ push: jest.fn(), replace: mockReplace, back: jest.fn(), canGoBack: () => mockCanGoBack }),
  Stack: {
    Screen: ({ options }: { options?: { headerLeft?: () => unknown } }) => {
      mockHeader.options = options ?? null;
      return options?.headerLeft?.() ?? null;
    },
  },
}));
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: null }) }));
const mockConfirm = jest.fn();
jest.mock('@/components/ConfirmSheet', () => ({
  confirm: (o: unknown) => mockConfirm(o),
  ConfirmHost: () => null,
}));

const mockHealth = {
  available: true,
  connected: true,
  syncing: false,
  needsReauth: false,
  lastSync: null,
  connect: jest.fn(),
  disconnect: jest.fn(),
  syncNow: jest.fn(),
};
jest.mock('@/lib/health-sync', () => ({
  useHealthSync: () => mockHealth,
  openHealthPermissions: jest.fn(),
}));

const mockDisconnect = jest.fn();
const mockOura = {
  status: { connected: true, lastSyncedAt: null, lastRecordCount: null },
  ready: true,
  busy: false,
  action: null,
  result: null,
  daily: null,
  failed: false,
  needsScopeUpgrade: false,
  connect: jest.fn(),
  disconnect: mockDisconnect,
  syncNow: jest.fn(),
};
jest.mock('@/lib/oura', () => ({ useOura: () => mockOura }));

import ConnectedAppsScreen from '@/app/connected-apps';

beforeEach(() => {
  mockConfirm.mockClear();
  mockDisconnect.mockClear();
  mockReplace.mockClear();
  mockCanGoBack = true;
});

it('uses the shared native stack header, not a drawn chevron (re-score 3, Platform; S21-9)', async () => {
  const ui = await render(<ConnectedAppsScreen />);
  // The header's look and title come from the root layout's shared detail
  // header now (S21-9) — the large title this screen alone had is gone, so
  // every pushed screen wears one header. Only the cold-open escape is local.
  expect(mockHeader.options).not.toHaveProperty('headerLargeTitle');
  // Pushed from Settings or Body: the system back button, nothing drawn.
  expect(mockHeader.options?.headerLeft).toBeUndefined();
  expect(ui.queryByTestId('connected-apps-back')).toBeNull();
});

it('a cold deep link, with nothing to go back to, still has a way out', async () => {
  mockCanGoBack = false;
  const ui = await render(<ConnectedAppsScreen />);
  await fireEvent.press(ui.getByTestId('connected-apps-back'));
  expect(mockReplace).toHaveBeenCalledWith('/settings');
});

it('Health is the first provider card', async () => {
  const ui = await render(<ConnectedAppsScreen />);
  // Render order is tree order: the first card in the JSON is the first on screen.
  const tree = JSON.stringify(ui.toJSON());
  const health = tree.indexOf('"provider-health"');
  const oura = tree.indexOf('"provider-oura"');
  expect(health).toBeGreaterThan(-1);
  expect(oura).toBeGreaterThan(health);
});

it('Disconnect asks first and says reconnecting means signing in again', async () => {
  const ui = await render(<ConnectedAppsScreen />);
  await fireEvent.press(ui.getByTestId('oura-toggle'));
  expect(mockDisconnect).not.toHaveBeenCalled();
  expect(mockConfirm).toHaveBeenCalledTimes(1);
  const opts = mockConfirm.mock.calls[0][0] as { title: string; body: string; confirmText: string; destructive: boolean; onConfirm: () => void };
  expect(opts.title).toBe('Disconnect Oura?');
  expect(opts.body).toContain('signing in to Oura again');
  expect(opts.confirmText).toBe('Disconnect');
  expect(opts.destructive).toBe(true);
  opts.onConfirm();
  expect(mockDisconnect).toHaveBeenCalledTimes(1);
});

// S25 R3 SET-6: both cards have the same "What Ignia reads", and the intro
// names the store in two sentences.
it('Health and Oura each have their own "What Ignia reads"', async () => {
  const ui = await render(<ConnectedAppsScreen />);
  for (const id of ['health-details', 'oura-details']) {
    const toggle = ui.getByTestId(`${id}-toggle`);
    expect(toggle).toHaveTextContent(/What Ignia reads/);
    expect(toggle.props.accessibilityState).toMatchObject({ expanded: false });
    expect(ui.queryByTestId(id)).toBeNull();
    await fireEvent.press(toggle);
    expect(ui.getByTestId(id)).toBeTruthy();
  }
  expect(ui.getByText(/^Reads: weight, sleep, water/)).toBeTruthy();
  expect(ui.getByText(/Apps that bring your data into Ignia\. You approve each one/)).toBeTruthy();
  expect(ui.queryByText(/plus steps and workouts in/)).toBeNull();
});
