import React from 'react';
import { StyleSheet, type ViewStyle } from 'react-native';
import { act, fireEvent, renderWithProviders as render, waitFor } from '@/test-utils';
import { createSettingsStyles } from '@/components/settings/SettingsParts';
import { palettes } from '@/theme';

/**
 * S25 round 2 SET-1 / SET-2 (regressions): the second block of a card —
 * Import on Your data & account, the volume gate and the protein minimum on
 * Advanced — was styled `[styles.floorStacked, styles.digestRow]`. The later
 * style's `flexDirection: 'row'` won, so the paragraph and its control sat
 * side by side and the Import button, the gate field and the protein stepper
 * were pushed off the card's right edge.
 *
 * Pinned on the FLATTENED style each block renders with, so any order of two
 * styles that ends in a row fails here, not on a phone.
 */

let mockProfile: Record<string, unknown> = {};

jest.mock('@/lib/auth', () => ({
  useAuth: () => ({
    user: { uid: 'u1', email: 'a@example.com' },
    profile: mockProfile,
    signOut: jest.fn(),
    deleteAccount: jest.fn(),
  }),
}));
jest.mock('firebase/firestore', () => require('@/test-support/memory-firestore').firestoreModule);
jest.mock('@/lib/firebase', () => ({ db: {}, auth: {} }));
jest.mock('@/lib/medication', () => ({ useMedicationLog: () => ({ log: { medications: [], doses: [] } }) }));
let mockTargetsView: object = { loaded: false, error: null };
jest.mock('@/hooks/useDailyTargets', () => ({ useDailyTargets: () => mockTargetsView }));
jest.mock('@/hooks/useProgram', () => ({
  useProgram: () => ({ version: undefined, rows: [], switchTo: jest.fn(), busy: false }),
}));
jest.mock('@/hooks/useHasTemplates', () => ({ useHasTemplates: () => true }));
jest.mock('@/lib/connectivity', () => ({ useIsOffline: () => false, isOffline: () => false }));
jest.mock('@/lib/dataExport', () => ({ exportDataCsv: jest.fn() }));
jest.mock('@/components/SignInMethodsCard', () => ({ SignInMethodsCard: () => null }));
jest.mock('@/components/OfflineBanner', () => ({ OfflineBanner: () => null }));
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }) }));

import SettingsAccount from '@/app/settings-account';
import SettingsAdvanced from '@/app/settings-advanced';

beforeEach(() => {
  mockProfile = { profileCompleted: true };
  mockTargetsView = { loaded: false, error: null };
});

// S25 r18 ADV-1: the calorie minimum says what it sits under, in plain words.
it('Advanced: the calorie minimum shows today\'s target, and no "water-weight" jargon', async () => {
  mockTargetsView = { loaded: true, error: null, targets: { calorieTarget: 2331, proteinMinTarget: 110 } };
  const ui = await renderPage(SettingsAdvanced);
  expect(ui.getByTestId('calorie-floor-today')).toHaveTextContent(/^Today's target: 2,331 kcal$/);
  expect(ui.queryByText(/water-weight/)).toBeNull();
});

// S25 r19 ADV-2: the minimum's stepper is laid out as Weekly pace's (full
// width, value between the buttons), the page says its rows save on the tap,
// and a tap shows "Saved" under the row it wrote.
it('Advanced: the calorie minimum steps full width, saves on the tap and says so', async () => {
  mockTargetsView = { loaded: true, error: null, targets: { calorieTarget: 2331, proteinMinTarget: 110 } };
  const ui = await renderPage(SettingsAdvanced);
  expect(ui.getByTestId('settings-floors-saves')).toHaveTextContent('Changes save as you tap.');
  expect(StyleSheet.flatten(ui.getByTestId('calorie-floor-stepper').props.style as ViewStyle)).toMatchObject({
    alignSelf: 'stretch',
    justifyContent: 'space-between',
  });
  expect(ui.queryByTestId('calorie-floor-saved')).toBeNull();
  const { memory } = require('@/test-support/memory-firestore');
  memory.seed('users/u1', { profileCompleted: true });
  await fireEvent.press(ui.getByTestId('calorie-floor-plus'));
  await waitFor(() => expect(ui.getByTestId('calorie-floor-saved')).toHaveTextContent(/Saved$/));
  expect(memory.read('users/u1')).toMatchObject({ calorieFloor: expect.any(Number) });
});

async function renderPage(Page: React.ComponentType) {
  const ui = await render(<Page />);
  await act(async () => {});
  // Advanced's program rules open from one disclosure (S25 r15 SET-11).
  const rules = ui.queryByTestId('settings-program-rules');
  if (rules) await fireEvent.press(rules);
  return ui;
}

function direction(node: { props: { style?: unknown } }) {
  return (StyleSheet.flatten(node.props.style as ViewStyle) as ViewStyle | undefined)?.flexDirection ?? 'column';
}

it('lays out Import under its paragraph, never beside it (SET-1)', async () => {
  const ui = await renderPage(SettingsAccount);
  expect(direction(ui.getByTestId('settings-import-row'))).toBe('column');
});

it.each(['settings-volume-gate-row', 'settings-calorie-floor-row', 'settings-protein-floor-row'])(
  'lays out %s as a column, its control under the text (SET-2)',
  async (id) => {
    const ui = await renderPage(SettingsAdvanced);
    expect(direction(ui.getByTestId(id))).toBe('column');
  },
);

it('has no shared style that turns a stacked block back into a row', () => {
  for (const scheme of ['light', 'dark'] as const) {
    const s = createSettingsStyles({ colors: palettes[scheme].colors, shadow: palettes[scheme].shadow, scheme } as never);
    expect((s.floorStacked as ViewStyle).flexDirection ?? 'column').toBe('column');
    expect((s.floorStackedDivided as ViewStyle).flexDirection ?? 'column').toBe('column');
    // The old trap, by name: gone, so it cannot be appended again.
    expect((s as Record<string, unknown>).digestRow).toBeUndefined();
  }
});
