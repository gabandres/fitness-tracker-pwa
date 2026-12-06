import React from 'react';
import { act, fireEvent, renderWithProviders as render, waitFor, within } from '@/test-utils';
import type { WorkoutTemplate } from '@/lib/workout';

/**
 * Template editor — the train-ux review's fixes (2026-10-11, T2/T5/T8/T13/T18).
 *
 * Removals come back with one tap (rubric R42/R44: a whole card's sets, cues
 * and progression used to go with one unconfirmed tap). Labels name the
 * object. The inherited load shows where the number goes. The adder picks
 * several at once and browses on focus.
 */

const mockShowToast = jest.fn();
const mockAnnounce = jest.fn();
const mockSaveTemplate = jest.fn().mockResolvedValue(undefined);
const mockAddLibraryExercise = jest.fn();

const mockTemplate: WorkoutTemplate = {
  id: 't1',
  name: 'Push Day',
  cardioBlocks: [{ modality: 'run', targetDurationSec: 600 }],
  exercises: [
    {
      exerciseId: 'e1', name: 'Bench', logStyle: 'weight-reps', targetLoad: 170,
      plannedSets: [{ kind: 'working', reps: 8 }, { kind: 'working', reps: 8 }],
    },
    { exerciseId: 'e2', name: 'Row', logStyle: 'weight-reps', plannedSets: [{ kind: 'working' }] },
  ],
  createdAt: new Date('2026-09-01T00:00:00Z'),
  updatedAt: new Date('2026-09-01T00:00:00Z'),
};

jest.mock('@/components/BottomSheet', () => {
  const actual = jest.requireActual('@/components/BottomSheet');
  return { ...actual, NATIVE_SHEETS: false, BottomSheet: (p: object) => actual.BottomSheet({ ...p, native: false }) };
});
jest.mock('@/components/Toast', () => ({
  ...jest.requireActual('@/components/Toast'),
  showToast: (...a: unknown[]) => mockShowToast(...a),
}));
jest.mock('@/lib/a11y', () => ({
  ...jest.requireActual('@/lib/a11y'),
  announce: (...a: unknown[]) => mockAnnounce(...a),
  isScreenReaderOn: () => false,
}));
jest.mock('@/hooks/useTrain', () => ({
  useTrain: () => ({
    loading: false,
    error: null,
    catalog: [
      { id: 'e1', name: 'Bench', muscles: ['chest'], defaultCues: [], logStyle: 'weight-reps', createdAt: new Date('2026-07-01T00:00:00Z') },
      { id: 'e2', name: 'Row', muscles: ['back'], defaultCues: [], logStyle: 'weight-reps', createdAt: new Date('2026-07-01T00:00:00Z') },
      { id: 'e3', name: 'Curl', muscles: ['biceps'], defaultCues: [], logStyle: 'weight-reps', createdAt: new Date('2026-07-01T00:00:00Z') },
    ],
    templates: [mockTemplate],
    drafts: [],
    pendingLoadTestFor: () => null,
    editCatalogExercise: jest.fn(),
    recentSessions: [],
    active: null,
    editingExisting: false,
    saveTemplate: mockSaveTemplate,
    deleteTemplate: jest.fn(),
    cloneStarterTemplate: jest.fn(),
    addCatalogExercise: jest.fn().mockResolvedValue('new-id'),
    addLibraryExercise: mockAddLibraryExercise,
    startWorkout: jest.fn(),
    startFromTemplate: jest.fn(),
    reopenSession: jest.fn(),
    deleteSession: jest.fn(),
  }),
}));
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: null }) }));
jest.mock('@/lib/reviewPrompt', () => ({ recordPositiveMoment: jest.fn() }));
jest.mock('@/lib/haptics', () => ({
  tap: jest.fn(), success: jest.fn(), warn: jest.fn(), warning: jest.fn(), selection: jest.fn(),
}));
jest.mock('@/hooks/useRestTimer', () => ({
  useRestTimer: () => ({ remaining: 0, running: false, start: jest.fn(), stop: jest.fn() }),
}));

import TrainScreen from '@/app/(app)/train';
import { touchTemplateName } from '@/test-support/touch-template-name';

beforeEach(() => {
  mockShowToast.mockClear();
  mockAnnounce.mockClear();
  mockSaveTemplate.mockClear().mockResolvedValue(undefined);
  mockAddLibraryExercise.mockReset().mockResolvedValue({ id: 'lib-id', name: 'Barbell Bench Press', logStyle: 'weight-reps' });
});

async function openEditor() {
  const ui = await render(<TrainScreen />);
  await fireEvent.press(ui.getByTestId('edit-template-t1'));
  await fireEvent.press(ui.getByTestId('template-preview-edit'));
  await waitFor(() => expect(ui.getByTestId('template-ex-toggle-0')).toBeTruthy());
  return ui;
}

/** The toast's Undo, run. */
function undoLastToast() {
  const opts = mockShowToast.mock.calls.at(-1)?.[1];
  expect(opts.action.label).toBe('Undo');
  opts.action.onPress();
}

async function savedDraft(ui: Awaited<ReturnType<typeof openEditor>>) {
  // An unedited draft's Save is faint (S25 r22 TRN-42): a no-op edit first.
  await touchTemplateName(ui);
  await fireEvent.press(ui.getByTestId('save-template'));
  await waitFor(() => expect(mockSaveTemplate).toHaveBeenCalled());
  return mockSaveTemplate.mock.calls.at(-1)![0];
}

describe('removals come back (T5)', () => {
  it('removing an exercise names it and offers Undo, which restores it', async () => {
    const ui = await openEditor();
    await fireEvent.press(ui.getByTestId('template-ex-toggle-0'));
    // In the card's ⋯ since S25 r3 TR-1 (the fallback list where the binary
    // has no system menu).
    await fireEvent.press(ui.getByTestId('template-move-menu-0'));
    // The label names the object (T13).
    expect(ui.getByTestId('template-remove-0').props.accessibilityLabel).toBe('Remove exercise, Bench');
    await fireEvent.press(ui.getByTestId('template-remove-0'));
    expect(mockShowToast.mock.calls.at(-1)?.[0]).toBe('Removed Bench');
    await waitFor(() => expect(ui.queryByTestId('template-ex-toggle-1')).toBeNull());
    expect(ui.getByTestId('template-ex-toggle-0').props.accessibilityLabel).toMatch(/^Row/);
    undoLastToast();
    await waitFor(() => expect(ui.getByTestId('template-ex-toggle-1')).toBeTruthy());
    const draft = await savedDraft(ui);
    expect(draft.exercises.map((e: { name: string }) => e.name)).toEqual(['Bench', 'Row']);
  });

  it('removing a set says which, and Undo puts it back', async () => {
    const ui = await openEditor();
    await fireEvent.press(ui.getByTestId('template-ex-toggle-0'));
    expect(ui.getByTestId('template-set-remove-0-1').props.accessibilityLabel).toBe('Remove set 2');
    await fireEvent.press(ui.getByTestId('template-set-remove-0-1'));
    expect(mockShowToast.mock.calls.at(-1)?.[0]).toBe('Removed set 2');
    await waitFor(() => expect(ui.queryByTestId('template-set-reps-0-1')).toBeNull());
    undoLastToast();
    await waitFor(() => expect(ui.getByTestId('template-set-reps-0-1')).toBeTruthy());
  });

  it('the folded options line has room for both rests at default text (S25 r8 TRN-5)', async () => {
    const rn = jest.requireActual('react-native');
    const spy = jest.spyOn(rn, 'useWindowDimensions').mockReturnValue({ width: 390, height: 844, scale: 3, fontScale: 1 });
    const ui = await openEditor();
    // Two lines, not one cut "Rest 1:00 between sets · 2:00 bet…".
    expect(ui.getByTestId('template-options-summary').props.numberOfLines).toBe(2);
    spy.mockRestore();
  });

  it('removing a cardio block names it and offers Undo', async () => {
    const ui = await openEditor();
    // Template options open folded to one line (S25 r3 TR-1) that says the
    // template has cardio.
    expect(ui.getByTestId('template-options-summary')).toHaveTextContent('1 cardio block', { exact: false });
    // Both rests name what they are between (S25 r7 TRN-6): "Rest 1:00 ·
    // 2:00 between exercises" read as a range.
    expect(ui.getByTestId('template-options-summary')).toHaveTextContent(/Rest \d+:\d\d between sets · \d+:\d\d between exercises/);
    // The row opens, the ⋯ is its menu (S25 r8 TRN-8), and a disclosure
    // chevron says the row opens (S25 r15 TRN-4) — hidden from the reader,
    // which hears `expanded` instead.
    const toggle = ui.getByTestId('template-ex-toggle-0');
    expect(toggle.props.accessibilityState).toEqual(expect.objectContaining({ expanded: false }));
    // Its name and its summary are what is read; the chevron is not.
    expect(within(toggle).queryAllByText(/[\s\S]*/).map((n) => n.props.testID ?? 'name')).toEqual(['name', 'template-ex-meta-0']);
    expect(ui.queryByTestId('template-ex-chevron-0')).toBeNull();
    const chevron = ui.getByTestId('template-ex-chevron-0', { includeHiddenElements: true });
    expect(chevron.props.accessibilityElementsHidden).toBe(true);
    expect(toggle).toContainElement(chevron);
    await fireEvent.press(toggle);
    expect(ui.getByTestId('template-ex-toggle-0').props.accessibilityState).toEqual(expect.objectContaining({ expanded: true }));
    await fireEvent.press(ui.getByTestId('template-ex-toggle-0'));
    await fireEvent.press(ui.getByTestId('template-options'));
    expect(ui.getByTestId('template-cardio-remove-0').props.accessibilityLabel).toBe('Remove, Run');
    await fireEvent.press(ui.getByTestId('template-cardio-remove-0'));
    expect(mockShowToast.mock.calls.at(-1)?.[0]).toBe('Removed Run');
    await waitFor(() => expect(ui.queryByTestId('template-cardio-remove-0')).toBeNull());
    undoLastToast();
    await waitFor(() => expect(ui.getByTestId('template-cardio-remove-0')).toBeTruthy());
  });
});

describe('Undo puts back only what it removed (fix R)', () => {
  it('an edit made while the toast is up survives Undo of an exercise removal', async () => {
    const ui = await openEditor();
    await fireEvent.press(ui.getByTestId('template-ex-toggle-0'));
    await fireEvent.press(ui.getByTestId('template-move-menu-0'));
    await fireEvent.press(ui.getByTestId('template-remove-0'));
    await waitFor(() => expect(ui.queryByTestId('template-ex-toggle-1')).toBeNull());
    const undo = mockShowToast.mock.calls.at(-1)?.[1];
    expect(undo.testID).toBe('template-undo-toast');
    // Row is now card 0: give it a rep target during the toast window.
    await fireEvent.press(ui.getByTestId('template-ex-toggle-0'));
    await fireEvent.changeText(await waitFor(() => ui.getByTestId('template-set-reps-0-0')), '12');
    await act(async () => {
      undo.action.onPress();
    });
    await waitFor(() => expect(ui.getByTestId('template-ex-toggle-1')).toBeTruthy());
    const draft = await savedDraft(ui);
    expect(draft.exercises.map((e: { name: string }) => e.name)).toEqual(['Bench', 'Row']);
    expect(draft.exercises[1].plannedSets[0].reps).toBe(12);
  });

  it('an edit to another set survives Undo of a set removal', async () => {
    const ui = await openEditor();
    await fireEvent.press(ui.getByTestId('template-ex-toggle-0'));
    await fireEvent.press(ui.getByTestId('template-set-remove-0-1'));
    await waitFor(() => expect(ui.queryByTestId('template-set-reps-0-1')).toBeNull());
    const undo = mockShowToast.mock.calls.at(-1)?.[1];
    await fireEvent.changeText(ui.getByTestId('template-set-reps-0-0'), '5');
    await act(async () => {
      undo.action.onPress();
    });
    await waitFor(() => expect(ui.getByTestId('template-set-reps-0-1')).toBeTruthy());
    const draft = await savedDraft(ui);
    expect(draft.exercises[0].plannedSets.map((p: { reps?: number }) => p.reps)).toEqual([5, 8]);
  });

  it('an Undo still on screen after the editor closed does nothing to the next draft', async () => {
    const ui = await openEditor();
    await fireEvent.press(ui.getByTestId('template-ex-toggle-0'));
    await fireEvent.press(ui.getByTestId('template-move-menu-0'));
    await fireEvent.press(ui.getByTestId('template-remove-0'));
    const staleUndo = mockShowToast.mock.calls.findLast((c) => c[0] === 'Removed Bench')?.[1];
    // Save closes the editor; open it again — a new editing session.
    await savedDraft(ui);
    await waitFor(() => expect(ui.queryByTestId('save-template')).toBeNull());
    await fireEvent.press(ui.getByTestId('edit-template-t1'));
    await fireEvent.press(ui.getByTestId('template-preview-edit'));
    await waitFor(() => expect(ui.getByTestId('template-ex-toggle-1')).toBeTruthy());
    await act(async () => {
      staleUndo.action.onPress();
    });
    expect(ui.queryByTestId('template-ex-toggle-2')).toBeNull();
    mockSaveTemplate.mockClear();
    const draft = await savedDraft(ui);
    // Not a second Bench written into this draft.
    expect(draft.exercises.map((e: { name: string }) => e.name)).toEqual(['Bench', 'Row']);
  });
});

describe('the set table', () => {
  it('shows the lift\'s load in the working rows\' LB cells (T8, S25 r3 TR-1) and uses the number pad for reps (T22)', async () => {
    const ui = await openEditor();
    await fireEvent.press(ui.getByTestId('template-ex-toggle-0'));
    const weight = ui.getByTestId('template-set-weight-0-0');
    // The working rows share the lift's load: it IS their value now that the
    // "Target weight" field above the table is gone.
    expect(weight.props.value).toBe('170');
    expect(ui.getByTestId('template-set-weight-0-1').props.value).toBe('170');
    expect(weight.props.accessibilityHint).toBe('Working sets share this weight; progression moves it.');
    expect(ui.getByTestId('template-set-reps-0-0').props.keyboardType).toBe('number-pad');
    // Weight keeps the decimal pad.
    expect(weight.props.keyboardType).toBe('numeric');
  });

  it("a saved template's card opens on its sets; the structure is a row in its ⋯ (T6, S25 r3 TR-1)", async () => {
    const ui = await openEditor();
    await fireEvent.press(ui.getByTestId('template-ex-toggle-0'));
    expect(ui.queryByTestId('template-structure-compact-0')).toBeNull();
    expect(ui.queryByTestId('template-structure-0-straight')).toBeNull();
    expect(ui.queryByTestId('template-lift-settings-0')).toBeNull();
    await fireEvent.press(ui.getByTestId('template-move-menu-0'));
    expect(ui.getByTestId('template-structure-compact-0').props.accessibilityLabel).toBe('Set structure, Auto');
    await fireEvent.press(ui.getByTestId('template-structure-compact-0'));
    expect(ui.getByTestId('template-structure-0-straight')).toBeTruthy();
  });
});

describe('the header (T2)', () => {
  it('Save is in the header, and Delete is alone at the end, named', async () => {
    const ui = await openEditor();
    expect(ui.getByTestId('template-cancel')).toBeTruthy();
    // Says what it deletes (S25 r3 TR-4): a bare "Delete" sat under "Remove exercise".
    expect(ui.getByTestId('delete-template').props.accessibilityLabel).toBe('Delete template, Push Day');
    expect(ui.getByText('Delete template')).toBeTruthy();
    const draft = await savedDraft(ui);
    expect(draft.name).toBe('Push Day');
  });
});

describe('the adder (T18)', () => {
  it('browses the catalog on focus with nothing typed', async () => {
    const ui = await openEditor();
    expect(ui.queryByTestId('template-match-mine-0')).toBeNull();
    await fireEvent(ui.getByTestId('template-add-exercise'), 'focus');
    await waitFor(() => expect(ui.getByTestId('template-match-mine-0')).toBeTruthy());
  });

  it('picks several and adds them in the order ticked, library rows minted first', async () => {
    const ui = await openEditor();
    await fireEvent.changeText(ui.getByTestId('template-add-exercise'), 'Curl');
    await fireEvent.press(ui.getByTestId('template-match-mine-0-pick'));
    await fireEvent.changeText(ui.getByTestId('template-add-exercise'), 'Bench');
    await fireEvent.press(ui.getByTestId('template-match-lib-0-pick'));
    expect(ui.getByText('Add (2)')).toBeTruthy();
    await fireEvent.press(ui.getByTestId('template-add-picked'));
    await waitFor(() => expect(mockAddLibraryExercise).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(ui.getByTestId('template-ex-toggle-3')).toBeTruthy());
    const draft = await savedDraft(ui);
    expect(draft.exercises.map((e: { exerciseId: string }) => e.exerciseId)).toEqual(['e1', 'e2', 'e3', 'lib-id']);
  });

  it('a pick closes the keyboard, clears the query and folds the list, so the new card is not hidden (QA v2 item 4)', async () => {
    const rn = jest.requireActual('react-native');
    const dismiss = jest.spyOn(rn.Keyboard, 'dismiss');
    try {
      const ui = await openEditor();
      await fireEvent(ui.getByTestId('template-add-exercise'), 'focus');
      await fireEvent.changeText(ui.getByTestId('template-add-exercise'), 'Curl');
      await fireEvent.press(ui.getByTestId('template-match-mine-0'));
      expect(dismiss).toHaveBeenCalled();
      expect(ui.getByTestId('template-add-exercise').props.value).toBe('');
      expect(ui.queryByTestId('template-match-mine-0')).toBeNull();
      expect(ui.getByTestId('template-ex-toggle-2')).toBeTruthy();
    } finally {
      dismiss.mockRestore();
    }
  });

  it('"Add (n)" in multi-pick mode dismisses the same way; a tick alone does not', async () => {
    const rn = jest.requireActual('react-native');
    const dismiss = jest.spyOn(rn.Keyboard, 'dismiss');
    try {
      const ui = await openEditor();
      await fireEvent.changeText(ui.getByTestId('template-add-exercise'), 'Curl');
      await fireEvent.press(ui.getByTestId('template-match-mine-0-pick'));
      expect(dismiss).not.toHaveBeenCalled();
      await fireEvent.press(ui.getByTestId('template-add-picked'));
      await waitFor(() => expect(dismiss).toHaveBeenCalled());
      expect(ui.queryByTestId('template-match-mine-0')).toBeNull();
    } finally {
      dismiss.mockRestore();
    }
  });

  it('a single add is announced with its set count (T13)', async () => {
    const ui = await openEditor();
    await fireEvent.changeText(ui.getByTestId('template-add-exercise'), 'Curl');
    await fireEvent.press(ui.getByTestId('template-match-mine-0'));
    expect(mockAnnounce).toHaveBeenCalledWith('Curl added, 3 sets');
  });
});

describe('the starter sheet (H9/J4/T19)', () => {
  // Imported here so the screen-level mocks above stay in force.
  const { StarterTemplatesSheet } = jest.requireActual('@/components/train/StarterTemplatesSheet');
  const { STARTER_TEMPLATES } = jest.requireActual('@macrolog/core');

  it('leads with a plain split, tags the cluster one, and confirms the add with an Edit action', async () => {
    const clone = jest.fn().mockResolvedValue(undefined);
    const onEdit = jest.fn();
    const onClose = jest.fn();
    const cluster = STARTER_TEMPLATES.find((s: { key: string }) => s.key === 'chest-tri-sh-cluster');
    const templates: WorkoutTemplate[] = [];
    const ui = await render(
      <StarterTemplatesSheet visible train={{ templates, cloneStarterTemplate: clone }} onClose={onClose} onEditTemplate={onEdit} />,
    );
    const rows = ui.getAllByTestId(/^starter-row-/);
    expect(rows[0].props.testID).not.toBe('starter-row-chest-tri-sh-cluster');
    expect(rows.at(-1)!.props.testID).toBe('starter-row-chest-tri-sh-cluster');
    expect(ui.getByTestId('starter-advanced-chest-tri-sh-cluster')).toBeTruthy();
    expect(ui.getByTestId('starters-done')).toBeTruthy();
    // One line, "6 exercises · See all" (S25 r4 TR-10): no names cut mid-word.
    const big = STARTER_TEMPLATES.find((x: { exercises: unknown[] }) => x.exercises.length > 3);
    expect(ui.getByTestId(`starter-preview-${big.key}`)).toHaveTextContent(`${big.exercises.length} exercises · See all`);

    await fireEvent.press(ui.getByTestId(`use-starter-${cluster.key}`));
    await waitFor(() => expect(clone).toHaveBeenCalledWith(cluster));
    expect(onClose).toHaveBeenCalled();
    expect(mockShowToast.mock.calls.at(-1)?.[0]).toMatch(/^Added .* to your templates$/);
    expect(mockAnnounce).toHaveBeenCalledWith(mockShowToast.mock.calls.at(-1)?.[0]);
    expect(mockShowToast.mock.calls.at(-1)?.[1].action.label).toBe('Edit');
  });
});

describe('final round (train-ux E-N3/N5/N6/N8/N10/N12)', () => {
  it('a failed save is said under the header, felt and spoken (E-N3)', async () => {
    const haptics = jest.requireMock('@/lib/haptics') as { warning: jest.Mock };
    haptics.warning.mockClear();
    mockSaveTemplate.mockRejectedValueOnce(new Error('denied'));
    const ui = await openEditor();
    await touchTemplateName(ui);
    await fireEvent.press(ui.getByTestId('save-template'));
    const msg = "Couldn't save the template. Check your connection and try again.";
    await waitFor(() => expect(ui.getByTestId('template-save-error')).toHaveTextContent(msg));
    expect(haptics.warning).toHaveBeenCalled();
    expect(mockAnnounce).toHaveBeenCalledWith(msg);
  });

  it('browsing marks the lifts already in the template, and keeps them pickable (E-N5)', async () => {
    const ui = await openEditor();
    await fireEvent(ui.getByTestId('template-add-exercise'), 'focus');
    await waitFor(() => expect(ui.getByTestId('template-match-mine-0')).toBeTruthy());
    // Bench and Row are on cards; Curl is not.
    expect(ui.getByTestId('template-match-mine-0-in')).toHaveTextContent('In template');
    expect(ui.getByTestId('template-match-mine-1-in')).toBeTruthy();
    expect(ui.queryByTestId('template-match-mine-2-in')).toBeNull();
  });

  it('an unticked pick box draws no check mark (E-N12)', async () => {
    const ui = await openEditor();
    await fireEvent(ui.getByTestId('template-add-exercise'), 'focus');
    /** What the box (the tick's only child) draws inside it. */
    const marks = () => {
      const tick = ui.getByTestId('template-match-mine-2-pick') as unknown as { children: { children: unknown[] }[] };
      return tick.children[0].children.length;
    };
    await waitFor(() => expect(ui.getByTestId('template-match-mine-2-pick')).toBeTruthy());
    expect(marks()).toBe(0);
    await fireEvent.press(ui.getByTestId('template-match-mine-2-pick'));
    expect(marks()).toBe(1);
  });

  it("a declared card's kind picker leads with its own kinds and marks the rest (E-N6)", async () => {
    const ui = await openEditor();
    await fireEvent.press(ui.getByTestId('template-ex-toggle-0'));
    await fireEvent.press(ui.getByTestId('template-move-menu-0'));
    await fireEvent.press(ui.getByTestId('template-structure-compact-0'));
    // The rows carry typed reps, so this declares without rescaffolding.
    await fireEvent.press(ui.getByTestId('template-structure-0-straight'));
    await fireEvent.press(ui.getByTestId('template-set-kind-0-0'));
    expect(ui.queryByTestId('template-set-kind-off-0-0-working')).toBeNull();
    expect(ui.getByTestId('template-set-kind-off-0-0-continuation')).toHaveTextContent('Not part of straight sets');
    // Still pickable.
    expect(ui.getByTestId('template-set-kind-0-0-continuation')).toBeTruthy();
  });

  it('blank rests show the rest the session will use (E-N8)', async () => {
    const ui = await openEditor();
    await fireEvent.press(ui.getByTestId('template-options'));
    expect(ui.getByTestId('template-rest-mini').props.placeholder).toBe('60');
    expect(ui.getByTestId('template-rest-cluster').props.placeholder).toBe('120');
    await fireEvent.press(ui.getByTestId('template-move-menu-0'));
    await fireEvent.press(ui.getByTestId('template-more-0'));
    expect(ui.getByTestId('template-rest-mini-0').props.placeholder).toBe('60');
  });

  it('Remove is two taps — the card\'s ⋯, Remove — and a screen reader reaches it from the handle (E-N10, S25 r3 TR-1)', async () => {
    const ui = await openEditor();
    // From the collapsed list: the card need not be opened.
    await fireEvent.press(ui.getByTestId('template-move-menu-0'));
    await fireEvent.press(ui.getByTestId('template-remove-0'));
    expect(mockShowToast.mock.calls.at(-1)?.[0]).toBe('Removed Bench');
    await waitFor(() => expect(ui.queryByTestId('template-ex-toggle-1')).toBeNull());
    undoLastToast();
    await waitFor(() => expect(ui.getByTestId('template-ex-toggle-1')).toBeTruthy());
    await fireEvent(ui.getByTestId('template-drag-1'), 'accessibilityAction', { nativeEvent: { actionName: 'remove' } });
    expect(mockShowToast.mock.calls.at(-1)?.[0]).toBe('Removed Row');
  });
});

describe('round 2 (train-ux S23-1/F1, S23-5/F8, S23-6/F10, F11)', () => {
  // S25 Train-14 / S23-6: Move up / Move down live in one named ⋯ per card
  // (the ↑ ↓ column doubled the card's height); an end card offers only the
  // move it can make.
  it('every card has one ⋯ with the moves it can make, and a move is said (S23-1, S23-6, R24)', async () => {
    const ui = await openEditor();
    expect(ui.queryByTestId('template-move-up-0')).toBeNull();
    const menu0 = ui.getByTestId('template-move-menu-0');
    expect(menu0.props.accessibilityLabel).toBe('More options for Bench');
    await fireEvent.press(menu0);
    // The fallback list, drawn in the card (no sheet on the editor's sheet):
    // the first card cannot move up.
    await waitFor(() => expect(ui.getByTestId('template-move-down-0').props.accessibilityLabel).toBe('Move down'));
    expect(ui.getByTestId('template-move-up-0').props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(ui.getByTestId('template-move-down-0'));
    await waitFor(() => expect(ui.getByTestId('template-ex-toggle-0').props.accessibilityLabel).toMatch(/^Row/));
    expect(mockAnnounce).toHaveBeenCalledWith('Bench moved to 2 of 2');
    // The drag handle and its accessibility actions stay.
    expect(ui.getByTestId('template-drag-0')).toBeTruthy();
    const draft = await savedDraft(ui);
    expect(draft.exercises.map((e: { name: string }) => e.name)).toEqual(['Row', 'Bench']);
  });

  it('a straight-set lift offers no cluster or continuation rows (S23-5/F8)', async () => {
    const ui = await openEditor();
    await fireEvent.press(ui.getByTestId('template-ex-toggle-0'));
    expect(ui.getByTestId('template-add-set-0')).toBeTruthy();
    expect(ui.queryByTestId('template-add-cluster-0')).toBeNull();
    expect(ui.queryByTestId('template-add-block-0')).toBeNull();
  });

  it("the lift's load is the working rows' LB cell — one number, not a field that repeated them (S23-6/F10, S25 r3 TR-1)", async () => {
    const ui = await openEditor();
    await fireEvent.press(ui.getByTestId('template-ex-toggle-0'));
    expect(ui.queryByTestId('template-load-0')).toBeNull();
    await fireEvent.changeText(ui.getByTestId('template-set-weight-0-1'), '175');
    // Every row that shares the load moves with it.
    expect(ui.getByTestId('template-set-weight-0-0').props.value).toBe('175');
    const draft = await savedDraft(ui);
    expect(draft.exercises[0].targetLoad).toBe(175);
    // Progression moves `targetLoad`: no per-set weight that would pin it (fix R).
    expect(draft.exercises[0].plannedSets.map((p: { weight?: number }) => p.weight)).toEqual([undefined, undefined]);
  });

  it('on iOS, discarding changes asks with the system action sheet, not a sheet on the sheet (F2, R30/R31)', async () => {
    const { ActionSheetIOS } = jest.requireActual('react-native') as typeof import('react-native');
    const spy = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation(() => {});
    const ui = await openEditor();
    await fireEvent.changeText(ui.getByTestId('template-name'), 'Push Day 2');
    await fireEvent.press(ui.getByTestId('template-cancel'));
    expect(spy).toHaveBeenCalledTimes(1);
    const [opts, onPick] = spy.mock.calls[0];
    expect(opts.title).toBe('Discard changes to Push Day?');
    expect(opts.destructiveButtonIndex).toBe(0);
    expect(ui.queryByTestId('confirm-go')).toBeNull();
    // Cancel (the last option) keeps editing.
    await act(async () => onPick(opts.options.length - 1));
    expect(ui.getByTestId('template-name').props.value).toBe('Push Day 2');
    // Discard (the first option) closes it.
    await fireEvent.press(ui.getByTestId('template-cancel'));
    const [again, pickAgain] = spy.mock.calls[1];
    expect(again.options[0]).toBe('Discard');
    await act(async () => pickAgain(0));
    spy.mockRestore();
  });

  it('the template rests read as one heading over two short labels (F11)', async () => {
    const ui = await openEditor();
    await fireEvent.press(ui.getByTestId('template-options'));
    expect(ui.getByTestId('template-rest-heading')).toHaveTextContent('Rest, in seconds');
    expect(ui.getByText('Between sets')).toBeTruthy();
    expect(ui.getByText('Between exercises')).toBeTruthy();
    expect(ui.getByTestId('template-rest-cluster').props.accessibilityLabel).toBe('Rest between exercises, in seconds');
  });
});
