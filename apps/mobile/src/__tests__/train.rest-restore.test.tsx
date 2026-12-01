import React from 'react';
import { renderWithProviders as render, waitFor } from '@/test-utils';
import { templateToSessionExercises, type WorkoutSession, type WorkoutTemplate } from '@/lib/workout';

/**
 * S25 r4 TR-5 — a rest re-adopted after a relaunch keeps its progress fill.
 * Native reports only the deadline, so the restored total was the time LEFT
 * and the fill came back empty ("Rest · 0:18" of a 1:00 rest, no fill). The
 * harness is `train.lock-screen-done-set`'s; its own file because a spy on
 * the seam does not survive that suite's earlier spies.
 */

const day = (n: number) => new Date(2026, 9, n);
const mockRestStart = jest.fn();
const mockAnnounce = jest.fn();
let mockRestRemaining = 0;
let mockInbox: unknown[] = [];
const mockAck = jest.fn(async (_a: unknown[]) => undefined);

type Sets = WorkoutSession['exercises'][number]['sets'];
const myo = (clusters: number): Sets =>
  Array.from({ length: clusters }, (_, c) => [
    { kind: 'activation' as const, group: c + 1, weight: 90, targetReps: 10 },
    { kind: 'mini' as const, group: c + 1, weight: 90, targetReps: 4 },
    { kind: 'mini' as const, group: c + 1, weight: 90, targetReps: 3 },
  ]).flat();

const legTemplate = {
  id: 'leg', name: 'Leg Day', restMiniSec: 10, restClusterSec: 90,
  exercises: [
    { exerciseId: 'ext', name: 'Leg Extensions', logStyle: 'weight-reps', targetLoad: 90, supersetGroup: 'A', pairPosition: 1, transitionRestSec: 35, roundRestSec: 40,
      plannedSets: myo(2).map(({ kind, group }) => ({ kind, group })) },
    { exerciseId: 'curl', name: 'Leg Curls', logStyle: 'weight-reps', targetLoad: 90, supersetGroup: 'A', pairPosition: 2,
      plannedSets: myo(2).map(({ kind, group }) => ({ kind, group })) },
  ],
  createdAt: day(1), updatedAt: day(1),
} as unknown as WorkoutTemplate;

const mockTrain = {
  loading: false,
  error: null as Error | null,
  errorKind: null,
  clearError: jest.fn(),
  catalog: [
    { id: 'ext', name: 'Leg Extensions', muscles: ['quads'], defaultCues: [], logStyle: 'weight-reps', createdAt: day(1) },
    { id: 'curl', name: 'Leg Curls', muscles: ['hamstrings'], defaultCues: [], logStyle: 'weight-reps', createdAt: day(1) },
    { id: 'knee', name: 'Hanging Knee Raise', muscles: ['core'], defaultCues: [], logStyle: 'bodyweight', createdAt: day(1) },
    { id: 'flat', name: 'DB Flat Press', muscles: ['chest', 'triceps'], defaultCues: [], logStyle: 'weight-reps', createdAt: day(1) },
    { id: 'incline', name: 'Incline DB Press', muscles: ['chest', 'shoulders'], defaultCues: [], logStyle: 'weight-reps', createdAt: day(1) },
  ],
  templates: [legTemplate] as WorkoutTemplate[],
  drafts: [] as unknown[],
  planDraftSwaps: jest.fn(),
  switchDrafts: jest.fn().mockResolvedValue(undefined),
  deleteDraft: jest.fn().mockResolvedValue(undefined),
  pendingLoadTestFor: jest.fn((_row: { exerciseId: string }) => null as { from: number; to: number } | null),
  recentSessions: [] as WorkoutSession[],
  active: null as WorkoutSession | null,
  saving: false,
  editingExisting: false,
  startWorkout: jest.fn(),
  startFromTemplate: jest.fn(),
  startCardioWorkout: jest.fn(),
  saveTemplate: jest.fn().mockResolvedValue(undefined),
  cloneStarterTemplate: jest.fn(),
  deleteTemplate: jest.fn().mockResolvedValue(undefined),
  addCatalogExercise: jest.fn(),
  addLibraryExercise: jest.fn(),
  addLibraryExerciseToActive: jest.fn(),
  editCatalogExercise: jest.fn().mockResolvedValue(undefined),
  deleteCatalogExercise: jest.fn().mockResolvedValue(undefined),
  mergeCatalogExercises: jest.fn().mockResolvedValue(undefined),
  addExerciseToActive: jest.fn(),
  moveExerciseInActive: jest.fn(),
  undoMove: jest.fn(),
  undoRemoval: jest.fn(),
  dispatch: jest.fn().mockResolvedValue(undefined),
  commitActive: jest.fn().mockResolvedValue(undefined),
  finishWorkout: jest.fn().mockResolvedValue(true),
  discardWorkout: jest.fn().mockResolvedValue(undefined),
  deleteSession: jest.fn().mockResolvedValue(undefined),
  reopenSession: jest.fn(),
  finishEdit: jest.fn(),
  cancelEdit: jest.fn(),
};

jest.mock('@/components/BottomSheet', () => {
  const actual = jest.requireActual('@/components/BottomSheet');
  return { ...actual, NATIVE_SHEETS: false, BottomSheet: (p: object) => actual.BottomSheet({ ...p, native: false }) };
});
jest.mock('@/components/ConfirmSheet', () => ({ confirm: jest.fn() }));
jest.mock('@/lib/a11y', () => ({
  ...jest.requireActual('@/lib/a11y'),
  announce: (...a: unknown[]) => mockAnnounce(...a),
  isScreenReaderOn: () => false,
}));
jest.mock('@/lib/connectivity', () => ({ useIsOffline: () => false, isOffline: () => false }));
jest.mock('@/hooks/useTrain', () => ({ useTrain: () => mockTrain }));
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: null }) }));
jest.mock('@/lib/reviewPrompt', () => ({ recordPositiveMoment: jest.fn() }));
jest.mock('@/components/ContextMenu', () => ({
  CONTEXT_MENUS: false,
  ContextMenu: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('../../modules/rest-timer-activity', () => ({
  startRestActivity: jest.fn(async () => null),
  updateRestActivity: jest.fn(async () => null),
  endRestActivity: jest.fn(async () => null),
  endAllRestActivities: jest.fn(async () => null),
  getRestActivityStatus: jest.fn(async () => 'stopped'),
}));
jest.mock('../../modules/intent-inbox', () => ({
  ...jest.requireActual('../../modules/intent-inbox'),
  canAckIntentInbox: true,
  peekTrainInbox: async () => mockInbox,
  takeTrainInbox: async () => [],
  ackTrainInbox: (a: unknown[]) => mockAck(a),
}));
jest.mock('@/hooks/useRestTimer', () => ({
  useRestTimer: () => ({
    endsAt: mockRestRemaining > 0 ? 1_000_000 : null,
    remainingNow: () => mockRestRemaining,
    start: mockRestStart,
    stop: jest.fn(),
    rearm: jest.fn(),
  }),
  useRestCountdown: (endsAt: number | null) => ({
    remaining: endsAt == null ? 0 : mockRestRemaining,
    label: `0:${String(mockRestRemaining).padStart(2, '0')}`,
  }),
}));

import TrainScreen from '@/app/(app)/train';
import * as seam from '@/lib/rest-timer-activity';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StyleSheet } from 'react-native';
import { REST_SPAN_KEY } from '@/components/train/rest-span';

function live(over: Partial<WorkoutSession> = {}): WorkoutSession {
  return {
    id: 'live', status: 'active', templateId: 'leg', templateName: 'Leg Day',
    date: day(11), createdAt: day(11), updatedAt: day(11),
    exercises: templateToSessionExercises(legTemplate),
    ...over,
  } as WorkoutSession;
}

beforeEach(() => {
  jest.clearAllMocks();
  seam.__resetRestActivity();
  mockRestRemaining = 0;
  mockInbox = [];
  mockTrain.active = null;
  mockTrain.templates = [legTemplate];
  mockTrain.editingExisting = false;
});

// S25 r4 TR-5: after a relaunch mid-rest the bar came back with no fill at
// "Rest · 0:18" of a 1:00 rest — native reports only the deadline, and the
// restored total was the time LEFT.
describe('a rest restored after a relaunch keeps its progress', () => {
  let restore: jest.SpyInstance | undefined;
  afterEach(async () => {
    restore?.mockRestore();
    await AsyncStorage.clear();
  });
  it('fills by the time already rested, not from empty', async () => {
    const now = Date.now();
    mockTrain.active = live();
    mockRestRemaining = 18;
    await AsyncStorage.setItem(REST_SPAN_KEY, JSON.stringify({ sessionId: 'live', startedAt: now - 42_000, endsAt: now + 18_000 }));
    // Native still counting the rest the app lost in the relaunch.
    restore = jest.spyOn(seam, 'reconcileWithNative').mockResolvedValue({ type: 'restore', endsAt: now + 18_000, seconds: 18 });
    const ui = await render(<TrainScreen />);
    await waitFor(() => expect(mockRestStart).toHaveBeenCalled(), { timeout: 10_000 });
    await waitFor(() => expect(StyleSheet.flatten(ui.getByTestId('rest-progress', { includeHiddenElements: true }).props.style).width).toBe('70%'), { timeout: 10_000 });
  });
});
