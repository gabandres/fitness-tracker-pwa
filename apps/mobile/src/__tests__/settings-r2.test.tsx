import React from 'react';
import { act, fireEvent, renderWithProviders as render } from '@/test-utils';

/**
 * S25 round 2, Settings & shell — the behaviour each fix promises:
 *
 *  - SET-6: the two Today trackers whose names do not explain themselves
 *    carry one sub-line each; the three that do, none.
 *  - SET-7: Sign out says what stays (every log) and, when this phone holds a
 *    medication log — a medicine OR only doses — that it goes.
 *  - Settings discovery: the avatar's spoken name is "Settings" with a hint,
 *    and at accessibility text sizes the word is on screen under it.
 *  - SET-4: the connect row — name, status line, and one button whose spoken
 *    name holds the visible verb and the thing.
 */

const mockConfirm = jest.fn();
let mockMedication = { medications: [] as unknown[], doses: [] as unknown[] };
let mockStacked = false;

jest.mock('@/lib/auth', () => ({
  useAuth: () => ({
    user: { uid: 'u1', email: 'a@example.com', displayName: 'Ana Ruiz', photoURL: null },
    profile: { profileCompleted: true },
    signOut: jest.fn().mockResolvedValue(undefined),
    deleteAccount: jest.fn(),
  }),
}));
jest.mock('firebase/firestore', () => require('@/test-support/memory-firestore').firestoreModule);
jest.mock('@/lib/firebase', () => ({ db: {}, auth: {} }));
jest.mock('@/lib/medication', () => ({ useMedicationLog: () => ({ log: mockMedication }) }));
jest.mock('@/components/ConfirmSheet', () => ({
  ConfirmHost: () => null,
  confirm: (o: unknown) => mockConfirm(o),
}));
jest.mock('@/lib/font-scale', () => ({
  ...jest.requireActual('@/lib/font-scale'),
  useStacked: () => mockStacked,
}));
jest.mock('@/hooks/useDailyTargets', () => ({ useDailyTargets: () => ({ loaded: false, error: null }) }));
jest.mock('@/lib/connectivity', () => ({ useIsOffline: () => false, isOffline: () => false }));
jest.mock('@/lib/reminders', () => ({
  getReminderSettings: jest.fn().mockResolvedValue({ enabled: false, meals: undefined }),
  setMealReminders: jest.fn(),
  setRemindersEnabled: jest.fn(),
  syncReminders: jest.fn(),
}));
jest.mock('@/lib/subscription', () => ({
  PRO_ENABLED: false,
  useSubscription: () => ({ isPro: true, proPreview: false, setProPreview: jest.fn() }),
}));
jest.mock('@/lib/purchases', () => ({ isTipIapAvailable: () => false }));
jest.mock('@/lib/dataExport', () => ({ exportDataCsv: jest.fn() }));
jest.mock('@/components/QuickAddCard', () => ({ QuickAddCard: () => null }));
jest.mock('@/components/WatchDiagnosticsCard', () => ({
  WatchDiagnosticsCard: () => null,
  watchDiagnosticsAvailable: false,
}));
jest.mock('@/components/SignInMethodsCard', () => ({ SignInMethodsCard: () => null }));
jest.mock('@/components/TipSheet', () => ({ TipSheet: () => null }));
jest.mock('@/components/OfflineBanner', () => ({ OfflineBanner: () => null }));
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
  router: { push: jest.fn() },
}));

import Settings from '@/app/settings';
import SettingsAccount from '@/app/settings-account';
import { HeaderAvatar } from '@/components/HeaderAvatar';
import { ConnectRow } from '@/components/ConnectRow';

beforeEach(() => {
  mockConfirm.mockClear();
  mockMedication = { medications: [], doses: [] };
  mockStacked = false;
});

async function renderPage(Page: React.ComponentType) {
  const ui = await render(<Page />);
  await act(async () => {});
  return ui;
}

describe('SET-6 — the Today trackers say what they are', () => {
  it('gives Evening hunger and the fully-logged check one sub-line each, and the rest none', async () => {
    const ui = await renderPage(Settings);
    expect(ui.getByText('How hungry you are each evening, 0 (full) to 10 (starving)')).toBeTruthy();
    expect(ui.getByText('Mark a day complete or not, so maintenance counts only full days')).toBeTruthy();
    expect(ui.getByTestId('settings-tracker-hunger-row').props.accessibilityHint).toMatch(/0 \(full\)/);
    expect(ui.getByTestId('settings-tracker-water-row').props.accessibilityHint).toBeUndefined();
  });
});

describe('SET-7 — Sign out says what stays and what goes', () => {
  async function signOutBody() {
    const ui = await renderPage(SettingsAccount);
    await fireEvent.press(ui.getByTestId('settings-signout'));
    return (mockConfirm.mock.calls[0][0] as { body: string }).body;
  }

  it('says every log stays in the account', async () => {
    // Which account first (S25 r18), then what stays.
    expect(await signOutBody()).toBe('Signed in as a@example.com.\nEverything you logged stays in your account. Sign back in to pick up where you left off.');
  });

  it('names the medication log when only doses are on this phone', async () => {
    mockMedication = { medications: [], doses: [{ id: 'd1' }] };
    expect(await signOutBody()).toMatch(/medication log: it is kept on this phone only, and signing out removes it/);
  });
});

describe('Settings discovery — the avatar', () => {
  it('is spoken as Settings with a hint, and shows no word at default text size', async () => {
    const ui = await render(<HeaderAvatar />);
    const btn = ui.getByTestId('settings-open');
    expect(btn.props.accessibilityLabel).toBe('Settings');
    expect(btn.props.accessibilityHint).toBe('Targets, preferences and your account');
    expect(ui.queryByTestId('settings-open-word')).toBeNull();
  });

  it('shows the word "Settings" under the gear at accessibility text sizes', async () => {
    mockStacked = true;
    const ui = await render(<HeaderAvatar />);
    expect(ui.getByTestId('settings-open-word')).toHaveTextContent('Settings');
  });
});

describe('SET-4 — one connect row', () => {
  it('reads name, status, then a button named with its verb and the thing', async () => {
    const onPress = jest.fn();
    const ui = await render(
      <ConnectRow name="Oura" connected={false} onPress={onPress} testID="row" actionTestID="go" />,
    );
    expect(ui.getByTestId('row-status')).toHaveTextContent('Not connected');
    expect(ui.getByTestId('go').props.accessibilityLabel).toBe('Connect Oura');
    expect(ui.getByTestId('go')).toHaveTextContent('Connect');
    await fireEvent.press(ui.getByTestId('go'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('offers Disconnect once connected, and holds it while disabled', async () => {
    const onPress = jest.fn();
    const ui = await render(
      <ConnectRow name="Google" connected onPress={onPress} disabled testID="row" actionTestID="go" />,
    );
    expect(ui.getByTestId('row-status')).toHaveTextContent('Connected');
    expect(ui.getByTestId('go').props.accessibilityLabel).toBe('Disconnect Google');
    await fireEvent.press(ui.getByTestId('go'));
    expect(onPress).not.toHaveBeenCalled();
  });
});
