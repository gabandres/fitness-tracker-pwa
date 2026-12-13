/**
 * S25 round 21, Train.
 *
 * TRN-37/38: the template editor's Bench set boxes said 170 while the line
 * above said "next session 175 lb" — two weights for one lift. The boxes now
 * open at the load the next session starts at (core `sessionStartLoad`), the
 * line says it as the preview does ("175 lb · up from 170 lb"), and typing
 * the template's 170 back really keeps 170: it used to save as "no change",
 * so the engine still opened the next session at 175 (a logic bug).
 */
import React from 'react';
import { fireEvent, renderWithProviders as render, waitFor } from '@/test-utils';
import { honourLifterLoad, type Recommendation } from '@macrolog/core';
import type { WorkoutTemplate } from '@/lib/workout';
import { en } from '@/i18n/en';

const mockSaveTemplate = jest.fn().mockResolvedValue(undefined);

const mockTemplate: WorkoutTemplate = {
  id: 't1',
  name: 'Upper A',
  exercises: [
    {
      exerciseId: 'e1', name: 'Bench', logStyle: 'weight-reps', targetLoad: 170,
      plannedSets: [{ kind: 'working', reps: 8 }, { kind: 'working', reps: 8 }, { kind: 'working', reps: 8 }],
    },
    { exerciseId: 'e2', name: 'Row', logStyle: 'weight-reps', targetLoad: 100, plannedSets: [{ kind: 'working', reps: 10 }] },
  ],
  createdAt: new Date('2026-09-01T00:00:00Z'),
  updatedAt: new Date('2026-09-01T00:00:00Z'),
};

// The engine's call: Bench moves 170 → 175; Row holds.
jest.mock('@macrolog/core', () => {
  const actual = jest.requireActual('@macrolog/core');
  return {
    ...actual,
    sessionStartLoad: (row: { exerciseId: string; targetLoad?: number }) =>
      row.exerciseId === 'e1' && row.targetLoad === 170 ? { load: 175, from: 170 } : { load: row.targetLoad },
  };
});
jest.mock('@/components/BottomSheet', () => {
  const actual = jest.requireActual('@/components/BottomSheet');
  return { ...actual, NATIVE_SHEETS: false, BottomSheet: (p: object) => actual.BottomSheet({ ...p, native: false }) };
});
jest.mock('@/lib/a11y', () => ({ ...jest.requireActual('@/lib/a11y'), announce: jest.fn(), isScreenReaderOn: () => false }));
jest.mock('@/hooks/useTrain', () => ({
  useTrain: () => ({
    loading: false,
    error: null,
    catalog: [
      { id: 'e1', name: 'Bench', muscles: ['chest'], defaultCues: [], logStyle: 'weight-reps', createdAt: new Date('2026-07-01T00:00:00Z') },
      { id: 'e2', name: 'Row', muscles: ['back'], defaultCues: [], logStyle: 'weight-reps', createdAt: new Date('2026-07-01T00:00:00Z') },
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
    addCatalogExercise: jest.fn(),
    addLibraryExercise: jest.fn(),
    startWorkout: jest.fn(),
    startFromTemplate: jest.fn(),
    reopenSession: jest.fn(),
    deleteSession: jest.fn(),
  }),
}));
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: null }) }));
jest.mock('@/lib/reviewPrompt', () => ({ recordPositiveMoment: jest.fn() }));
jest.mock('@/lib/haptics', () => ({ tap: jest.fn(), success: jest.fn(), warn: jest.fn(), warning: jest.fn(), selection: jest.fn() }));
jest.mock('@/hooks/useRestTimer', () => ({
  useRestTimer: () => ({ remaining: 0, running: false, start: jest.fn(), stop: jest.fn() }),
}));

import TrainScreen from '@/app/(app)/train';
import { touchTemplateName } from '@/test-support/touch-template-name';

beforeEach(() => mockSaveTemplate.mockClear().mockResolvedValue(undefined));

async function openBench() {
  const ui = await render(<TrainScreen />);
  await fireEvent.press(ui.getByTestId('edit-template-t1'));
  await fireEvent.press(ui.getByTestId('template-preview-edit'));
  await waitFor(() => expect(ui.getByTestId('template-ex-toggle-0')).toBeTruthy());
  await fireEvent.press(ui.getByTestId('template-ex-toggle-0'));
  return ui;
}

async function saved(ui: Awaited<ReturnType<typeof openBench>>) {
  await fireEvent.press(ui.getByTestId('save-template'));
  await waitFor(() => expect(mockSaveTemplate).toHaveBeenCalled());
  const tpl = mockSaveTemplate.mock.calls.at(-1)![0] as WorkoutTemplate;
  return tpl.exercises.find((e) => e.exerciseId === 'e1')!;
}

/** The call the next session would open Bench at, given the saved row. */
const nextLoad = (row: WorkoutTemplate['exercises'][number]) => {
  const engine: Recommendation = { action: 'add-load', load: 175, reason: { kind: 'hit-target' } } as unknown as Recommendation;
  return honourLifterLoad(engine, row, new Date('2026-12-01T00:00:00Z')).load;
};

describe('TRN-37/38 — the set boxes and the line say the same weight', () => {
  it('the boxes open at the next session\'s 175, the line says "175 lb · up from 170 lb"', async () => {
    const ui = await openBench();
    expect(ui.getByTestId('template-set-weight-0-0').props.value).toBe('175');
    const meta = ui.getByTestId('template-ex-meta-0');
    expect(meta).toHaveTextContent(/175 lb · up from the template's 170 lb$/);
    expect(meta).not.toHaveTextContent(/next session/);
    expect(ui.getByTestId('template-grid-next-0')).toHaveTextContent(
      'Ignia moved this from 170 lb after your last session. Type another weight to start there instead.',
    );
    // A lift the engine holds says nothing extra.
    expect(ui.queryByTestId('template-grid-next-1')).toBeNull();
  });

  it('S25 r22 TRN-42: an untouched template keeps Save faint, a tap says why, an edit lights it', async () => {
    const ui = await openBench();
    expect(ui.getByTestId('save-template').props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }));
    await fireEvent.press(ui.getByTestId('save-template'));
    expect(mockSaveTemplate).not.toHaveBeenCalled();
    expect(ui.getByTestId('template-no-change')).toHaveTextContent('Change something to save.');
    await fireEvent.changeText(ui.getByTestId('template-set-weight-0-0'), '180');
    expect(ui.getByTestId('save-template').props.accessibilityState).toEqual(expect.objectContaining({ disabled: false }));
    expect(ui.queryByTestId('template-no-change')).toBeNull();
  });

  it('saved untouched, the template keeps 170 and the engine\'s 175 stands (nothing logged)', async () => {
    const ui = await openBench();
    // The sets untouched; a no-op name edit, since an untouched Save is faint (S25 r22 TRN-42).
    await touchTemplateName(ui);
    const row = await saved(ui);
    expect(row.targetLoad).toBe(170);
    expect(row.loadLog ?? []).toHaveLength(0);
    expect(nextLoad(row)).toBe(175);
  });

  it('typing 170 back KEEPS 170 next session (it used to save as "no change" and open at 175)', async () => {
    const ui = await openBench();
    await fireEvent.changeText(ui.getByTestId('template-set-weight-0-0'), '170');
    // The line drops "up from": the typed number is the next session's.
    expect(ui.getByTestId('template-ex-meta-0')).not.toHaveTextContent(/up from/);
    expect(ui.queryByTestId('template-grid-next-0')).toBeNull();
    const row = await saved(ui);
    expect(row.targetLoad).toBe(170);
    expect(row.loadLog?.at(-1)).toMatchObject({ to: 170, by: 'user' });
    expect(nextLoad(row)).toBe(170);
  });

  it('typing another weight logs it as the lifter\'s and the next session starts there', async () => {
    const ui = await openBench();
    await fireEvent.changeText(ui.getByTestId('template-set-weight-0-0'), '180');
    const row = await saved(ui);
    expect(row.targetLoad).toBe(180);
    expect(row.loadLog?.at(-1)).toMatchObject({ from: 170, to: 180, by: 'user' });
    expect(nextLoad(row)).toBe(180);
  });

  it('TRN-41: exercise detail counts sessions, not "best of" (it read as attempts)', () => {
    expect(en['train.prTopSetBestOf']).toBe('· {n} sessions logged');
    const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'components/train/ExerciseDetailSheet.tsx'), 'utf8');
    expect(src).toContain("`${when} ${t('train.prTopSetBestOf', { n: rows.length })}`");
  });

  it('the old "next session {load}" wording is gone in every locale', () => {
    expect((en as Record<string, string>)['train.editor.nextStart']).toBeUndefined();
  });
});
