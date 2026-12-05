import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as rn from 'react-native';
import { act, fireEvent, renderWithProviders as render } from '@/test-utils';

/**
 * S25 round 3, Settings & shell — the behaviour each fix promises:
 *
 *  - SET-1: Quick add is one row that says how many are picked and opens its
 *    own page; Help & feedback sits just above More.
 *  - SET-9: the targets row is two lines — the numbers, each unbreakable,
 *    then the mode and the goal — and all of it is spoken.
 *  - SET-2: Your data & account has no solid-black buttons: Export, Import
 *    and the sign-in Connects are outlined.
 *  - SET-3 / SET-5 / SET-8: source checks where the screen needs a world to
 *    render (About you, Advanced, What's new).
 */
const SRC = join(__dirname, '..');
const read = (rel: string) => readFileSync(join(SRC, rel), 'utf8');

const mockPush = jest.fn();
let mockSlots: string[] = [];
const mockSlotListeners = new Set<(ids: string[]) => void>();

jest.mock('@/lib/auth', () => ({
  useAuth: () => ({
    user: { uid: 'u1', email: 'a@example.com' },
    profile: { profileCompleted: true, targetMode: 'auto', goalDirection: 'lose' },
    signOut: jest.fn(),
    deleteAccount: jest.fn(),
  }),
}));
jest.mock('firebase/firestore', () => require('@/test-support/memory-firestore').firestoreModule);
jest.mock('@/lib/firebase', () => ({ db: {}, auth: {} }));
jest.mock('@/lib/medication', () => ({ useMedicationLog: () => ({ log: { medications: [], doses: [] } }) }));
jest.mock('@/components/ConfirmSheet', () => ({ ConfirmHost: () => null, confirm: jest.fn() }));
jest.mock('@/hooks/useDailyTargets', () => ({
  useDailyTargets: () => ({ loaded: true, error: null, targets: { calorieTarget: 2331, proteinTarget: 145 } }),
}));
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
jest.mock('@/lib/quick-add', () => ({
  getQuickAddSlots: async () => mockSlots,
  subscribeQuickAddSlots: (cb: (ids: string[]) => void) => {
    mockSlotListeners.add(cb);
    return () => mockSlotListeners.delete(cb);
  },
}));
jest.mock('@/components/WatchDiagnosticsCard', () => ({
  WatchDiagnosticsCard: () => null,
  watchDiagnosticsAvailable: false,
}));
jest.mock('@/components/SignInMethodsCard', () => ({ SignInMethodsCard: () => null }));
jest.mock('@/components/TipSheet', () => ({ TipSheet: () => null }));
jest.mock('@/components/OfflineBanner', () => ({ OfflineBanner: () => null }));
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, replace: jest.fn(), back: jest.fn() }),
  router: { push: jest.fn() },
}));

import Settings from '@/app/settings';
import SettingsAccount from '@/app/settings-account';
import { ConnectRow } from '@/components/ConnectRow';
import { palettes } from '@/theme';

async function renderPage(Page: React.ComponentType) {
  const ui = await render(<Page />);
  await act(async () => {});
  return ui;
}

beforeEach(() => {
  mockPush.mockClear();
  mockSlots = [];
  mockSlotListeners.clear();
});

describe('SET-1 — Quick add is one row', () => {
  it('says how many of three are picked, and opens the picker page', async () => {
    mockSlots = ['p1', 'p2'];
    const ui = await renderPage(Settings);
    const row = ui.getByTestId('settings-quick-add');
    expect(row.props.accessibilityLabel).toBe('Home screen & Siri, 2 of your Quick add meals');
    await fireEvent.press(row);
    expect(mockPush).toHaveBeenCalledWith('/settings-quick-add');
  });

  it('follows an edit made on the picker page while Settings stays mounted under it', async () => {
    const ui = await renderPage(Settings);
    expect(ui.getByText('None picked yet')).toBeTruthy();
    await act(async () => {
      for (const l of mockSlotListeners) l(['p1']);
    });
    expect(ui.getByText('1 of your Quick add meals')).toBeTruthy();
  });

  it('the picker page is a registered detail route with the shared header', () => {
    expect(read('app/settings-quick-add.tsx')).toContain('<QuickAddCard />');
    expect(read('app/_layout.tsx')).toContain('<Stack.Screen name="settings-quick-add"');
    const stack = read('lib/root-stack.ts');
    expect(stack.match(/'settings-quick-add'/g)).toHaveLength(2);
  });
});

describe('SET-9 — the targets row', () => {
  it('numbers on one line, each held together; mode and goal under them; all spoken', async () => {
    const ui = await renderPage(Settings);
    const row = ui.getByTestId('settings-daily-targets');
    const nb = ' ';
    expect(ui.getByText(`2,331${nb}kcal · 145${nb}g${nb}protein`)).toBeTruthy();
    expect(ui.getByTestId('settings-daily-targets-mode')).toHaveTextContent('Automatic · Lose fat');
    expect(row.props.accessibilityLabel).toContain('Automatic · Lose fat');
  });
});

describe('SET-2 — no solid-black buttons on Your data & account', () => {
  it('Export and Import are outlined on the field fill, ink text', async () => {
    const ui = await renderPage(SettingsAccount);
    const c = palettes.light.colors;
    for (const id of ['settings-export', 'settings-import']) {
      const style = rn.StyleSheet.flatten(ui.getByTestId(id).props.style);
      expect(style.backgroundColor).toBe(c.inputBg);
      expect(style.borderColor).toBe(c.lineStrong);
    }
  });

  it('a secondary Connect is outlined; a primary one stays filled', async () => {
    const c = palettes.light.colors;
    const quiet = await render(<ConnectRow name="Google" connected={false} secondary onPress={jest.fn()} actionTestID="go" />);
    expect(rn.StyleSheet.flatten(quiet.getByTestId('go').props.style).backgroundColor).toBe(c.inputBg);
    const loud = await render(<ConnectRow name="Oura" connected={false} onPress={jest.fn()} actionTestID="go2" />);
    expect(rn.StyleSheet.flatten(loud.getByTestId('go2').props.style).backgroundColor).toBe(c.ink);
  });

  it('the sign-in methods use the secondary Connect', () => {
    expect(read('components/SignInMethodsCard.tsx').match(/^\s+secondary$/gm)).toHaveLength(2);
  });
});

describe('SET-3 / SET-5 / SET-8 — the other Settings pages', () => {
  // Since S25 r18 REF-1 an outlined secondary button (Connected apps' shape):
  // still never a second FILLED (ink) button beside Save.
  it('About you: Connect Health is not a second filled button beside Save', () => {
    const src = read('app/refine-targets.tsx');
    expect(src).not.toMatch(/healthBtn: \{[^}]*backgroundColor: colors\.ink/);
    expect(src).toMatch(/healthBtn: \{[^}]*borderWidth: 1,/);
  });

  it('Advanced: Phase says what it is, and an empty weight field shows an example, not "Not set lb" (r6 SET-2)', () => {
    const src = read('app/settings-advanced.tsx');
    expect(src).toContain("t('settings.trainingPhaseWhat')");
    expect(src).toContain("placeholder={t('settings.volumeGatePlaceholder'");
    expect(src).not.toContain('volumeGateNotSet');
  });

  it("What's new: icons by the title, and one phrase — the latest update — for what it shows", () => {
    expect(read('app/whats-new.tsx')).toMatch(/row: \{ flexDirection: 'row', alignItems: 'flex-start'/);
    const en = read('i18n/en.ts');
    expect(en).toContain("'whatsNew.subtitle': 'What changed in the latest update.'");
    expect(en).toContain("'settings.whatsNewSub': 'What changed in the latest update'");
    expect(en).not.toMatch(/since you last opened|no updates since install/);
  });
});
