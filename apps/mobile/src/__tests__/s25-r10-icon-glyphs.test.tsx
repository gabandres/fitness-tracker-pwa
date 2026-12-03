/**
 * Icon-font glyphs never reach a screen reader (S25 r10, VoiceOver walk).
 *
 * An Ionicons glyph is a Text holding a private-use character (U+E000–U+F8FF).
 * VoiceOver folded it into the label of the control around it (", Add
 * exercise", "Add bodyweight & sleep, ") and gave bare glyphs their own silent
 * focus stops (the Finish sheet's marks, the History legend). The fix is at the
 * root: `@/components/Icon` hides every glyph by default, and every screen
 * imports Ionicons through it.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import React from 'react';
import { Text } from 'react-native';
import { ActionSheetIOS } from 'react-native';
import VectorIonicons from '@expo/vector-icons/Ionicons';
import { renderWithProviders as render, waitFor } from '@/test-utils';
import type { WorkoutSession } from '@/lib/workout';
import Ionicons from '@/components/Icon';

jest.mock('@/components/BottomSheet', () => {
  const actual = jest.requireActual('@/components/BottomSheet');
  return { ...actual, NATIVE_SHEETS: false, BottomSheet: (p: object) => actual.BottomSheet({ ...p, native: false }) };
});
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: null }) }));
jest.mock('@/lib/reviewPrompt', () => ({ recordPositiveMoment: jest.fn() }));
jest.mock('@/lib/haptics', () => ({ tap: jest.fn(), success: jest.fn(), warn: jest.fn(), warning: jest.fn() }));

import { TrainFinishSheet } from '@/components/train/FinishSheet';

const PUA = /[\uE000-\uF8FF]/;
const SRC = join(__dirname, '..');

/** The three files that wrap the vector font themselves, hidden on purpose. */
const WRAPPERS = ['components/Icon.tsx', 'components/Glyph.tsx', 'components/charts/Glyph.tsx'];

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry === '__tests__') continue;
      sourceFiles(full, out);
    } else if (/\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry)) {
      out.push(full);
    }
  }
  return out;
}

describe('the icon wrapper', () => {
  it('every screen takes Ionicons from @/components/Icon, not the vector font', () => {
    const offenders = sourceFiles(SRC)
      .map((f) => relative(SRC, f).split(sep).join('/'))
      .filter((rel) => !WRAPPERS.includes(rel))
      .filter((rel) => /^import Ionicons from '@expo\/vector-icons\/Ionicons'/m.test(readFileSync(join(SRC, rel), 'utf8')));
    expect(offenders).toEqual([]);
  });

  it('the vector font draws a private-use glyph (so the checks below can fail)', async () => {
    const ui = await render(<VectorIonicons name="add" size={18} color="#000" />);
    expect(ui.queryAllByText(PUA)).toHaveLength(1);
  });

  it('hides the glyph from screen readers by default, and lets a caller opt back in', async () => {
    const ui = await render(
      <>
        <Ionicons name="add" size={18} color="#000" testID="hidden" />
        <Text>Add exercise</Text>
      </>,
    );
    expect(ui.queryAllByText(PUA)).toHaveLength(0);
    const icon = ui.getByTestId('hidden', { includeHiddenElements: true });
    expect(icon.props.accessibilityElementsHidden).toBe(true);
    expect(icon.props.importantForAccessibility).toBe('no-hide-descendants');
    const shown = await render(<Ionicons name="add" size={18} color="#000" accessibilityElementsHidden={false} importantForAccessibility="auto" />);
    expect(shown.queryAllByText(PUA)).toHaveLength(1);
  });
});

const day = new Date(2026, 9, 14, 7, 22);
const sets = (rir: number | undefined) =>
  [8, 8, 8].map((reps) => ({ kind: 'working', weight: 175, reps, done: true, ...(rir != null ? { rir } : {}) }));

function makeTrain() {
  const session = {
    id: 'live', status: 'active', date: day, templateName: 'Upper A',
    exercises: [
      { exerciseId: 'bench', name: 'Bench Press', logStyle: 'weight-reps', cues: [], sets: sets(undefined) },
      { exerciseId: 'row', name: 'Barbell Row', logStyle: 'weight-reps', cues: [], sets: [{ kind: 'working', weight: 165, reps: 8, done: false }] },
    ],
  } as unknown as WorkoutSession;
  return {
    active: session,
    editingExisting: false,
    templates: [],
    recentSessions: [] as WorkoutSession[],
    catalog: [] as never,
    trainingPhase: 'cut' as const,
    finishWorkout: jest.fn().mockResolvedValue(true),
    dispatch: jest.fn().mockResolvedValue(undefined),
    commitActive: jest.fn().mockResolvedValue(undefined),
  };
}

describe('the Finish sheet (S25 r10)', () => {
  beforeEach(() => {
    jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation(() => {});
  });
  afterEach(() => jest.restoreAllMocks());

  it('has no glyph text a reader can reach and no glyph in any label', async () => {
    const ui = await render(<TrainFinishSheet train={makeTrain()} visible onClose={() => {}} />);
    await waitFor(() => expect(ui.getByTestId('finish-confirm')).toBeTruthy());
    expect(ui.queryAllByText(PUA)).toHaveLength(0);
    expect(ui.queryAllByLabelText(PUA)).toHaveLength(0);
    // The glyphs are still drawn, just hidden.
    expect(ui.queryAllByText(PUA, { includeHiddenElements: true }).length).toBeGreaterThan(0);
    expect(ui.getByTestId('finish-extras').props.accessibilityLabel).toBe('Add bodyweight & sleep');
  });

  it('says the set count as a count ("3 sets"), not "Sets: 3"', async () => {
    const ui = await render(<TrainFinishSheet train={makeTrain()} visible onClose={() => {}} />);
    await waitFor(() => expect(ui.getByTestId('finish-confirm')).toBeTruthy());
    expect(ui.getByLabelText(/^\d+ sets?$/)).toBeTruthy();
    expect(ui.queryAllByLabelText(/^Sets?: /)).toHaveLength(0);
  });
});
