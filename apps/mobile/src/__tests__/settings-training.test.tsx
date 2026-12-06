import React from 'react';
import { act, fireEvent, renderWithProviders as render, waitFor } from '@/test-utils';

/**
 * Settings → Advanced → Training (progression engine, 2026-10-07): the diet phase, the
 * auto-apply switch and the volume gate, each written through
 * `setTrainingSettings`.
 *
 * What is pinned: an untouched profile reads as cut / auto-apply OFF / no gate
 * (the defaults the engine assumes for absent fields); each control writes only
 * its own key; the gate is typed in the user's unit and stored in pounds,
 * empty clears it with `null`, and an out-of-band number is refused on screen
 * rather than sent to a rule that would reject it.
 */

const mockSetTrainingSettings = jest.fn().mockResolvedValue(undefined);
let mockProfile: Record<string, unknown> = {};

jest.mock('@/lib/auth', () => ({
  useAuth: () => ({ user: { uid: 'u1', email: 'a@example.com' }, profile: mockProfile, signOut: jest.fn() }),
}));
jest.mock('@/lib/ledger', () => ({
  importLogs: jest.fn(),
  setCalorieFloor: jest.fn(),
  setDayStartHour: jest.fn(),
  setPreferredLocale: jest.fn(),
  setProteinFloor: jest.fn(),
  setTrainingSettings: (...a: unknown[]) => mockSetTrainingSettings(...a),
  setUnitSystem: jest.fn(),
  setWeeklyDigestOptIn: jest.fn(),
}));
jest.mock('@/hooks/useDailyTargets', () => ({ useDailyTargets: () => ({ loaded: false, error: null }) }));
const mockProgram = { version: undefined as 'v1' | 'v2' | 'mixed' | undefined, rows: [] as { templateId: string; name: string; v1: number; v2: number }[], armedTemplate: undefined as string | undefined, autoActivatedAt: undefined as string | undefined, switchTo: jest.fn().mockResolvedValue(undefined), busy: false };
jest.mock('@/hooks/useProgram', () => ({ useProgram: () => mockProgram }));
let mockHasTemplates: boolean | null = true;
jest.mock('@/hooks/useHasTemplates', () => ({ useHasTemplates: () => mockHasTemplates }));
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
jest.mock('@/lib/deleteAccount', () => ({ deleteAccountForever: jest.fn() }));
jest.mock('@/components/QuickAddCard', () => ({ QuickAddCard: () => null }));
jest.mock('@/components/WatchDiagnosticsCard', () => ({
  WatchDiagnosticsCard: () => null,
  watchDiagnosticsAvailable: false,
}));
jest.mock('@/components/SignInMethodsCard', () => ({ SignInMethodsCard: () => null }));
jest.mock('@/components/TipSheet', () => ({ TipSheet: () => null }));
jest.mock('@/components/OfflineBanner', () => ({ OfflineBanner: () => null }));
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }) }));

// On Settings → Advanced since S25 (SET-2); every testID came with it.
import Settings from '@/app/settings-advanced';

beforeEach(() => {
  mockSetTrainingSettings.mockClear();
  mockProfile = { profileCompleted: true };
  mockHasTemplates = true;
});

async function renderSettings({ open = true } = {}) {
  const ui = await render(<Settings />);
  // Let the reminder read settle so its state update lands inside act.
  await act(async () => {});
  // The rules sit under one "Program rules" disclosure (S25 r15 SET-11).
  const rules = ui.queryByTestId('settings-program-rules');
  if (open && rules) await fireEvent.press(rules);
  return ui;
}

it('folds the program rules into one closed disclosure, so redo setup is on the first screen (S25 r15 SET-11)', async () => {
  const ui = await renderSettings({ open: false });
  const rules = ui.getByTestId('settings-program-rules');
  expect(rules.props.accessibilityState).toEqual({ expanded: false });
  expect(ui.queryByTestId('settings-training')).toBeNull();
  expect(ui.queryByTestId('settings-dumbbell-half-steps')).toBeNull();
  expect(ui.getByTestId('settings-redo-setup')).toBeTruthy();
  await fireEvent.press(rules);
  expect(ui.getByTestId('settings-program-rules').props.accessibilityState).toEqual({ expanded: true });
  expect(ui.getByTestId('settings-dumbbell-half-steps')).toBeTruthy();
  expect(ui.getByTestId('settings-volume-gate-row')).toHaveTextContent(/Add a set when I reach…/);
});

// S25 r22 ADV-4: the folded row says what is SET, not only what it covers.
it('the folded Program rules row shows the current choices', async () => {
  const ui = await renderSettings({ open: false });
  expect(ui.getByTestId('settings-program-rules-summary')).toHaveTextContent(
    'Phase: Lose fat · Weight increases: you approve each one · 2.5-lb dumbbell steps',
  );
  expect(ui.getByTestId('settings-program-rules').props.accessibilityLabel).toBe(
    'Program rules, Phase: Lose fat · Weight increases: you approve each one · 2.5-lb dumbbell steps',
  );
});

it('the summary names a build phase, auto-apply, 5-lb steps and the gate', async () => {
  mockProfile = { profileCompleted: true, trainingPhase: 'bulk', autoApplyProgression: true, dumbbellHalfSteps: false, volumeGateLb: 175 };
  const ui = await renderSettings({ open: false });
  expect(ui.getByTestId('settings-program-rules-summary')).toHaveTextContent(
    'Phase: Build · Weight increases: automatic · 5-lb dumbbell steps · Extra set at 175 lb',
  );
});

// S25 r23 ADV-6: a metric user's dumbbell steps are said in kg, at rest and
// on the switch; "2.5-lb" reached every unit system before.
it('says the dumbbell steps in kg to a metric user', async () => {
  mockProfile = { profileCompleted: true, unitSystem: 'metric' };
  const ui = await renderSettings({ open: false });
  expect(ui.getByTestId('settings-program-rules-summary')).toHaveTextContent(/· 1-kg dumbbell steps$/);
  expect(ui.getByTestId('settings-program-rules-summary')).not.toHaveTextContent(/lb/);
});

it('names the kg switch and 2-kg steps when half steps are off (metric)', async () => {
  mockProfile = { profileCompleted: true, unitSystem: 'metric', dumbbellHalfSteps: false };
  const ui = await renderSettings();
  expect(ui.getByTestId('settings-program-rules-summary')).toHaveTextContent(/· 2-kg dumbbell steps$/);
  expect(ui.getByTestId('settings-dumbbell-half-steps')).toBeTruthy();
  expect(ui.getByText('My gym has 1-kg dumbbell steps')).toBeTruthy();
  expect(ui.queryByText(/2\.5-lb|5-lb/)).toBeNull();
});

it('reads an untouched profile as cut, auto-apply off and no gate', async () => {
  const ui = await renderSettings();
  // S25 R2 SET-3: one line naming the goal it follows, no second goal picker.
  expect(ui.getByTestId('settings-phase-status')).toHaveTextContent('Follows your goal (Lose fat)');
  expect(ui.queryByTestId('settings-phase-cut')).toBeNull();
  expect(ui.getByTestId('settings-auto-apply')).toHaveProp('value', false);
  expect(ui.getByTestId('settings-volume-gate')).toHaveProp('value', '');
});

// S25 r5 SET-1: the row names body weight, and the unit sits inside the
// field's box rather than beside it as a second value.
it('the volume gate names body weight and keeps its unit inside the field', async () => {
  const ui = await renderSettings();
  expect(ui.getByTestId('settings-volume-gate-row')).toHaveTextContent(/Add a set when I reach…/);
  const field = ui.getByTestId('settings-volume-gate-field');
  expect(field).toContainElement(ui.getByTestId('settings-volume-gate'));
  // r6 SET-2: empty, it shows an example, never "Not set lb". r7 SET-11: and
  // the unit, dimmed — the empty field said nothing about what to type.
  expect(ui.getByTestId('settings-volume-gate').props.placeholder).toBe('e.g. 175');
  expect(ui.getByTestId('settings-volume-gate-unit', { includeHiddenElements: true })).toHaveTextContent('lb');
  await fireEvent.changeText(ui.getByTestId('settings-volume-gate'), '180');
  // The unit is not a stop of its own: the field's spoken name says it.
  const unitText = ui.getByTestId('settings-volume-gate-unit', { includeHiddenElements: true });
  expect(field).toContainElement(unitText);
  expect(unitText).toHaveTextContent('lb');
  // The input's spoken name carries the visible label (WCAG 2.5.3) and the unit.
  expect(ui.getByTestId('settings-volume-gate').props.accessibilityLabel).toBe(
    'Add a set when I reach this body weight, in lb',
  );
});

// S25 r7 SET-11: one plain line per control. What a phase is sits behind an ⓘ
// beside the word, opened in place — not a paragraph above the status.
it('Training phase: label, status and link; the explanation opens from its ⓘ', async () => {
  const ui = await renderSettings();
  expect(ui.queryByTestId('settings-phase-what')).toBeNull();
  const info = ui.getByTestId('settings-phase-info');
  expect(info.props.accessibilityRole).toBe('button');
  expect(info.props.accessibilityLabel).toBe('What a training phase does');
  expect(info.props.accessibilityState).toMatchObject({ expanded: false });
  await fireEvent.press(info);
  expect(ui.getByTestId('settings-phase-what')).toHaveTextContent(/How many sets your program suggests each week\./);
  expect(ui.getByTestId('settings-phase-info').props.accessibilityState).toMatchObject({ expanded: true });
  await fireEvent.press(ui.getByTestId('settings-phase-info'));
  expect(ui.queryByTestId('settings-phase-what')).toBeNull();
});

// UX_AUDIT S24-10 (2026-11-19): the group is for someone who trains here.
it('shows no Training group to an account without a template', async () => {
  mockHasTemplates = false;
  const ui = await renderSettings();
  expect(ui.queryByTestId('settings-training')).toBeNull();
  expect(ui.queryByTestId('settings-auto-apply')).toBeNull();
});

it('follows the diet goal until a phase is picked', async () => {
  mockProfile = { profileCompleted: true, goalDirection: 'gain' };
  const ui = await renderSettings();
  expect(ui.getByTestId('settings-phase-status')).toHaveTextContent('Follows your goal (Build)');
  await fireEvent.press(ui.getByTestId('settings-phase-override'));
  expect(ui.getByTestId('settings-phase-bulk')).toBeSelected();
});

it("keeps a picked phase whatever the diet goal says, and says it is the user's own", async () => {
  mockProfile = { profileCompleted: true, goalDirection: 'gain', trainingPhase: 'cut' };
  const ui = await renderSettings();
  expect(ui.getByTestId('settings-phase-cut')).toBeSelected();
  expect(ui.getByTestId('settings-phase-status')).toHaveTextContent('Your own choice. Your goal is Build.');
  expect(ui.queryByTestId('settings-phase-override')).toBeNull();
});

it('writes the phase, and only the phase', async () => {
  const ui = await renderSettings();
  await fireEvent.press(ui.getByTestId('settings-phase-override'));
  await fireEvent.press(ui.getByTestId('settings-phase-maintenance'));
  await waitFor(() => expect(mockSetTrainingSettings).toHaveBeenCalledWith('u1', { trainingPhase: 'maintenance' }));
});

it("stores the goal's own phase when it is picked on purpose", async () => {
  const ui = await renderSettings();
  await fireEvent.press(ui.getByTestId('settings-phase-override'));
  await fireEvent.press(ui.getByTestId('settings-phase-cut'));
  await waitFor(() => expect(mockSetTrainingSettings).toHaveBeenCalledWith('u1', { trainingPhase: 'cut' }));
});

it('goes back to following the goal by deleting the override', async () => {
  mockProfile = { profileCompleted: true, goalDirection: 'gain', trainingPhase: 'cut' };
  const ui = await renderSettings();
  await fireEvent.press(ui.getByTestId('settings-phase-follow-goal'));
  await waitFor(() => expect(mockSetTrainingSettings).toHaveBeenCalledWith('u1', { trainingPhase: null }));
});

it('turns auto-apply on', async () => {
  const ui = await renderSettings();
  await fireEvent(ui.getByTestId('settings-auto-apply'), 'valueChange', true);
  await waitFor(() => expect(mockSetTrainingSettings).toHaveBeenCalledWith('u1', { autoApplyProgression: true }));
});

// Program v2.1: "Available dumbbell weights" — 2.5-lb steps unless turned off.
it('reads an absent dumbbell setting as 2.5-lb steps ON, and turning it off writes only that key', async () => {
  const ui = await renderSettings();
  expect(ui.getByTestId('settings-dumbbell-half-steps')).toHaveProp('value', true);
  await fireEvent(ui.getByTestId('settings-dumbbell-half-steps'), 'valueChange', false);
  await waitFor(() => expect(mockSetTrainingSettings).toHaveBeenCalledWith('u1', { dumbbellHalfSteps: false }));
});

it('shows a stored false as off', async () => {
  mockProfile = { profileCompleted: true, dumbbellHalfSteps: false };
  const ui = await renderSettings();
  expect(ui.getByTestId('settings-dumbbell-half-steps')).toHaveProp('value', false);
});

it('stores a metric gate in pounds', async () => {
  mockProfile = { profileCompleted: true, unitSystem: 'metric' };
  const ui = await renderSettings();
  await fireEvent.changeText(ui.getByTestId('settings-volume-gate'), '84');
  await fireEvent(ui.getByTestId('settings-volume-gate'), 'endEditing');
  await waitFor(() => expect(mockSetTrainingSettings).toHaveBeenCalled());
  const [, patch] = mockSetTrainingSettings.mock.calls[0];
  expect(patch.volumeGateLb).toBeCloseTo(185.2, 1);
});

it('clears a gate with null when the field is emptied', async () => {
  mockProfile = { profileCompleted: true, volumeGateLb: 185 };
  const ui = await renderSettings();
  expect(ui.getByTestId('settings-volume-gate')).toHaveProp('value', '185');
  await fireEvent.changeText(ui.getByTestId('settings-volume-gate'), '');
  await fireEvent(ui.getByTestId('settings-volume-gate'), 'endEditing');
  await waitFor(() => expect(mockSetTrainingSettings).toHaveBeenCalledWith('u1', { volumeGateLb: null }));
});

it('refuses a gate outside the band on screen, and writes nothing', async () => {
  const ui = await renderSettings();
  await fireEvent.changeText(ui.getByTestId('settings-volume-gate'), '20');
  await fireEvent(ui.getByTestId('settings-volume-gate'), 'endEditing');
  expect(ui.getByTestId('settings-volume-gate-error')).toHaveTextContent('Enter a weight from 50 to 1000 lb.');
  expect(mockSetTrainingSettings).not.toHaveBeenCalled();
});

// S25 r8 SET-18: the row says what it does, and says "Paused" (dimmed, still
// editable: a goal weight is set during the cut it ends) while the phase is
// Lose fat.
describe('volume gate paused state', () => {
  it('says it is paused while the goal is Lose fat, and keeps the field editable', async () => {
    mockProfile = { profileCompleted: true, goalDirection: 'lose' };
    const ui = await renderSettings();
    expect(ui.getByTestId('settings-volume-gate-paused')).toHaveTextContent('Paused while your goal is Lose fat. Set it now; it turns on when your goal is Maintain or Build.');
    expect(ui.getByTestId('settings-volume-gate')).toHaveProp('editable', true);
  });

  it('names the phase when Lose fat is the user\'s own choice', async () => {
    mockProfile = { profileCompleted: true, goalDirection: 'gain', trainingPhase: 'cut' };
    const ui = await renderSettings();
    expect(ui.getByTestId('settings-volume-gate-paused')).toHaveTextContent('Paused while your training phase is Lose fat. Set it now; it turns on in Maintain or Build.');
  });

  it('is not paused outside Lose fat', async () => {
    mockProfile = { profileCompleted: true, goalDirection: 'gain' };
    const ui = await renderSettings();
    expect(ui.queryByTestId('settings-volume-gate-paused')).toBeNull();
  });
});

it('writes nothing when the gate text is unchanged', async () => {
  mockProfile = { profileCompleted: true, volumeGateLb: 185 };
  const ui = await renderSettings();
  await fireEvent(ui.getByTestId('settings-volume-gate'), 'endEditing');
  expect(mockSetTrainingSettings).not.toHaveBeenCalled();
});

describe('Program version (Program v2, 2026-10-11)', () => {
  afterEach(() => {
    mockProgram.version = undefined;
    mockProgram.rows = [];
    mockProgram.armedTemplate = undefined;
  });

  it('is not shown to an account without a program', async () => {
    const ui = await renderSettings();
    expect(ui.queryByTestId('settings-program')).toBeNull();
  });

  it('shows v1 selected, the waiting automatic switch, and the duration estimate v1 vs v2 with the week', async () => {
    mockProgram.version = 'v1';
    mockProgram.armedTemplate = 'Push Day';
    mockProgram.rows = [
      { templateId: 'p', name: 'Push Day', v1: 45, v2: 49 },
      { templateId: 'l', name: 'Leg Day', v1: 47, v2: 36 },
    ];
    const ui = await renderSettings();
    expect(ui.getByTestId('settings-program-v1')).toBeSelected();
    expect(ui.getByTestId('settings-program-status')).toHaveTextContent('v2 starts by itself once your next Push Day is finished. Choosing here cancels that.');
    const d = ui.getByTestId('settings-program-durations');
    expect(d).toHaveTextContent('Push Day: v1 45 min · v2 49 min', { exact: false });
    expect(d).toHaveTextContent('Week: v1 92 min · v2 85 min', { exact: false });
  });

  it('switches all templates to v2 after a confirm — never on the tap alone', async () => {
    mockProgram.version = 'v1';
    mockProgram.rows = [{ templateId: 'p', name: 'Push Day', v1: 45, v2: 49 }];
    mockProgram.switchTo.mockClear();
    const ui = await renderSettings();
    await fireEvent.press(ui.getByTestId('settings-program-v2'));
    expect(mockProgram.switchTo).not.toHaveBeenCalled();
    await fireEvent.press(ui.getByTestId('confirm-go'));
    expect(mockProgram.switchTo).toHaveBeenCalledWith('v2');
  });
});

// S25 r6 SET-2: the protein minimum is a switch that reveals its stepper; the
// page no longer says "turn it on" over a stepper reading "Off".
describe('protein minimum', () => {
  const ledger = jest.requireMock('@/lib/ledger') as { setProteinFloor: jest.Mock };
  beforeEach(() => ledger.setProteinFloor.mockReset().mockResolvedValue(undefined));

  it('off: a switch and no stepper; turning it on seeds the band minimum', async () => {
    const ui = await renderSettings();
    expect(ui.getByTestId('protein-floor-switch')).toHaveProp('value', false);
    expect(ui.queryByTestId('protein-floor-plus')).toBeNull();
    await fireEvent.press(ui.getByTestId('protein-floor-switch-row'));
    expect(ledger.setProteinFloor).toHaveBeenCalledWith('u1', 80);
  });

  it('on: the stepper stops at the band minimum, and the switch turns it off', async () => {
    mockProfile = { profileCompleted: true, proteinFloor: 80 };
    const ui = await renderSettings();
    expect(ui.getByTestId('protein-floor')).toHaveTextContent('80 g');
    expect(ui.getByTestId('protein-floor-minus')).toBeDisabled();
    await fireEvent.press(ui.getByTestId('protein-floor-switch-row'));
    expect(ledger.setProteinFloor).toHaveBeenCalledWith('u1', null);
  });
});
