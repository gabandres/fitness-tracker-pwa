import React from 'react';
import { fireEvent, renderWithProviders as render, waitFor } from '@/test-utils';
import type { WorkoutTemplate } from '@/lib/workout';

/**
 * Seeded Train text is stored in the language active when it was cloned. A
 * user who clones "Push Day" in English and then switches to Spanish sees it
 * in Spanish (core `seed-display.ts`) — on the card and in the editor — and
 * saving the editor untouched writes the STORED English back, not the
 * Spanish it showed. Edited text is the user's and is never swapped.
 */

const mockSaveTemplate = jest.fn().mockResolvedValue(undefined);
const EN_CUES = ['Retract scapula, slight arch', 'Bar to nipple line', 'Drive feet into floor'];
const ES_CUES = ['Retrae escápulas, arco leve', 'Barra a la línea del pezón', 'Empuja los pies contra el piso'];

const mockTemplate: WorkoutTemplate = {
  id: 't1',
  name: 'Push Day',
  notes: 'Chest, shoulders, triceps. 3 working sets each, ~8–12 reps @ RIR 1–2.',
  seedKey: 'push-day',
  exercises: [
    {
      exerciseId: 'e1', name: 'Barbell Bench Press', logStyle: 'weight-reps', cues: EN_CUES,
      plannedSets: [{ kind: 'working' }],
    },
    {
      exerciseId: 'e2', name: 'My Row', logStyle: 'weight-reps', cues: ['Elbows in'],
      plannedSets: [{ kind: 'working' }],
    },
  ],
  createdAt: new Date('2026-09-01T00:00:00Z'),
  updatedAt: new Date('2026-09-01T00:00:00Z'),
};

jest.mock('@/components/BottomSheet', () => {
  const actual = jest.requireActual('@/components/BottomSheet');
  return { ...actual, NATIVE_SHEETS: false, BottomSheet: (p: object) => actual.BottomSheet({ ...p, native: false }) };
});
jest.mock('@/lib/a11y', () => ({
  ...jest.requireActual('@/lib/a11y'),
  announce: jest.fn(),
  isScreenReaderOn: () => false,
}));
jest.mock('@/hooks/useTrain', () => ({
  useTrain: () => ({
    loading: false,
    error: null,
    catalog: [
      { id: 'e1', name: 'Barbell Bench Press', seedKey: 'barbell-bench-press', muscles: ['chest'], defaultCues: [], logStyle: 'weight-reps', createdAt: new Date('2026-07-01T00:00:00Z') },
      { id: 'e2', name: 'My Row', muscles: ['back'], defaultCues: [], logStyle: 'weight-reps', createdAt: new Date('2026-07-01T00:00:00Z') },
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
    addLibraryExercise: jest.fn(),
    startWorkout: jest.fn(),
    startFromTemplate: jest.fn(),
    reopenSession: jest.fn(),
    deleteSession: jest.fn(),
  }),
}));
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: { preferredLocale: 'es-PR' } }) }));
jest.mock('@/lib/reviewPrompt', () => ({ recordPositiveMoment: jest.fn() }));
jest.mock('@/lib/haptics', () => ({
  tap: jest.fn(), success: jest.fn(), warn: jest.fn(), warning: jest.fn(), selection: jest.fn(),
}));
jest.mock('@/hooks/useRestTimer', () => ({
  useRestTimer: () => ({ remaining: 0, running: false, start: jest.fn(), stop: jest.fn() }),
}));

import TrainScreen from '@/app/(app)/train';
import { touchTemplateName } from '@/test-support/touch-template-name';

beforeEach(() => mockSaveTemplate.mockClear().mockResolvedValue(undefined));

async function openEditor() {
  const ui = await render(<TrainScreen />);
  await fireEvent.press(ui.getByTestId('edit-template-t1'));
  await fireEvent.press(ui.getByTestId('template-preview-edit'));
  await waitFor(() => expect(ui.getByTestId('template-ex-toggle-0')).toBeTruthy());
  return ui;
}

async function openCues(ui: Awaited<ReturnType<typeof openEditor>>, i: number) {
  await fireEvent.press(ui.getByTestId(`template-ex-toggle-${i}`));
  await fireEvent.press(ui.getByTestId(`template-move-menu-${i}`));
  await fireEvent.press(ui.getByTestId(`template-more-${i}`));
  return ui.getByTestId(`template-cues-${i}`);
}

async function save(ui: Awaited<ReturnType<typeof openEditor>>) {
  await touchTemplateName(ui);
  await fireEvent.press(ui.getByTestId('save-template'));
  await waitFor(() => expect(mockSaveTemplate).toHaveBeenCalled());
  return mockSaveTemplate.mock.calls.at(-1)![0];
}

it('shows an English-cloned starter in Spanish on the template card', async () => {
  const ui = await render(<TrainScreen />);
  expect(ui.getByTestId('template-t1')).toHaveTextContent(/Día de Empuje/);
  expect(ui.getByTestId('template-t1')).toHaveTextContent(/Press de Banca con Barra/);
  // A movement the user named themselves stays as written.
  expect(ui.getByTestId('template-t1')).toHaveTextContent(/My Row/);
});

it('opens the editor in Spanish and saves the stored English back untouched', async () => {
  const ui = await openEditor();
  expect(ui.getByTestId('template-name').props.value).toBe('Día de Empuje');
  expect(ui.getByTestId('template-ex-toggle-0').props.accessibilityLabel).toMatch(/Press de Banca con Barra/);
  const cues = await openCues(ui, 0);
  expect(cues.props.value).toBe(ES_CUES.join('\n'));
  const draft = await save(ui);
  expect(draft.name).toBe('Push Day');
  expect(draft.notes).toBe(mockTemplate.notes);
  expect(draft.exercises[0].name).toBe('Barbell Bench Press');
  expect(draft.exercises[0].cues).toEqual(EN_CUES);
  expect(draft.exercises[1].cues).toEqual(['Elbows in']);
});

it('saves an edited cue list as typed', async () => {
  const ui = await openEditor();
  const cues = await openCues(ui, 0);
  await fireEvent.changeText(cues, `${ES_CUES.join('\n')}\nMi propia clave`);
  const draft = await save(ui);
  expect(draft.exercises[0].cues).toEqual([...ES_CUES, 'Mi propia clave']);
});
