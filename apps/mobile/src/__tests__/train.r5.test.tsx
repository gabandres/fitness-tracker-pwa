import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, renderWithProviders } from '@/test-utils';
import { RestNotifyPrompt } from '@/components/train/RestNotifyPrompt';
import {
  __resetActiveWorkoutSignal,
  clearActiveWorkoutSignal,
  hydrateActiveWorkout,
  publishActiveWorkout,
  publishRestEndsAt,
  useActiveWorkout,
} from '@/lib/active-workout-signal';
import { renderHook } from '@testing-library/react-native';
import { findSeedExercise } from '@macrolog/core';
import { cardSummary, starterExerciseName, templateExerciseSummary } from '@/components/train/template-draft';
import type { I18nKey, TFn } from '@/i18n';
import { en } from '@/i18n/en';
import type { WorkoutSet } from '@/lib/workout';

describe('TR-13 — the rest-notification ask is one line', () => {
  it('asks in one short line; the detail is Continue\'s hint; Continue is outlined, not filled', async () => {
    const onAllow = jest.fn();
    const ui = await renderWithProviders(<RestNotifyPrompt onAllow={onAllow} onNotNow={() => {}} />);
    // One line beside its two buttons (S25 r7 TRN-3): "Buzz when rest ends?" wrapped.
    expect(ui.getByText('Buzz when rest ends?')).toBeTruthy();
    // The two-line body left the bar; Continue says it instead.
    expect(ui.queryByText(/Nothing else/)).toBeNull();
    const go = ui.getByTestId('rest-notify-allow');
    expect(go.props.accessibilityHint).toBe(en['train.restNotify.body']);
    const flat = (s: unknown) => Object.assign({}, ...[s].flat(3).filter(Boolean));
    expect(flat(go.props.style).backgroundColor).toBeUndefined();
    await fireEvent.press(go);
    expect(onAllow).toHaveBeenCalled();
  });
});

jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: null }) }));
jest.mock('@/lib/haptics', () => ({ tap: jest.fn(), success: jest.fn(), warning: jest.fn() }));

const tEn: TFn = (key: I18nKey, params) =>
  ((en as Record<string, string>)[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => String(params?.[k] ?? ''));

describe('TR-2 — one summary for a template lift, preview and editor alike', () => {
  const working = { kind: 'working' as const };
  it('reads last session\'s reps the way the editor card does: "3 × 8 · 165 lb", not "3 sets · 165 lb"', () => {
    const last: WorkoutSet[] = [1, 2, 3].map(() => ({ kind: 'working', weight: 165, reps: 8, done: true }));
    const ex = { logStyle: 'weight-reps' as const, targetLoad: 165, plannedSets: [working, working, working] };
    expect(templateExerciseSummary(ex, last, tEn, 'en', 'us', 'lb')).toBe('3 × 8 · 165 lb');
    // With no history and no progression it says only what it knows.
    expect(templateExerciseSummary(ex, [], tEn, 'en', 'us', 'lb')).toBe('3 sets · 165 lb');
  });

  it('a stored rep range is said as a range on both', () => {
    const ranged = { kind: 'working' as const, reps: 8, repsMax: 12 };
    const ex = { logStyle: 'weight-reps' as const, plannedSets: [ranged, ranged, ranged] };
    expect(templateExerciseSummary(ex, [], tEn, 'en', 'us', 'lb')).toBe('3 × 8–12');
    const rows = [1, 2, 3].map(() => ({ kind: 'working' as const, weightText: '', repsText: '8', durationText: '', repsMax: 12 }));
    expect(cardSummary({ logStyle: 'weight-reps', targetLoad: '', sets: rows }, ['8', '8', '8'], tEn, 'en', 'lb')).toBe('3 × 8–12');
  });
});

describe('TR-8 — a starter\'s lifts are spelled out', () => {
  it('"DB" reads "Dumbbell" in English and the localized names are left alone', () => {
    const lat = findSeedExercise('db-lateral-raise')!;
    expect(starterExerciseName(lat, 'en')).toBe('Dumbbell Lateral Raise');
    expect(starterExerciseName(lat, 'es-PR')).toBe('Elevación Lateral con Mancuernas');
  });
});

/**
 * S25 round 5, Train. The AsyncStorage here is the package's jest mock (the
 * setup file's): an in-memory store, so a hint written can be read back.
 */

const date = new Date('2026-12-01T14:00:00Z');

beforeEach(async () => {
  __resetActiveWorkoutSignal();
  await AsyncStorage.clear();
});

describe('TR-6 — the rest deadline survives a relaunch', () => {
  it('a rest running when the app was quit comes back on the pill, not the workout clock', async () => {
    publishActiveWorkout('u1', { templateName: 'Upper A', date, status: 'active' });
    const endsAt = Date.now() + 60_000;
    publishRestEndsAt(endsAt);
    await Promise.resolve();
    const stored = JSON.parse((await AsyncStorage.getItem('activeWorkout:u1')) ?? 'null');
    expect(stored).toMatchObject({ active: true, name: 'Upper A', restEndsAt: endsAt });

    // The runtime dies; the next one reads the hint before Train mounts.
    __resetActiveWorkoutSignal();
    await hydrateActiveWorkout('u1');
    const { result } = await renderHook(() => useActiveWorkout());
    expect(result.current).toMatchObject({ active: true, name: 'Upper A', restEndsAt: endsAt });
  });

  it('a rest that ran out while the app was closed is not brought back', async () => {
    publishActiveWorkout('u1', { templateName: 'Upper A', date, status: 'active' });
    publishRestEndsAt(Date.now() - 1_000);
    await Promise.resolve();
    __resetActiveWorkoutSignal();
    await hydrateActiveWorkout('u1');
    const { result } = await renderHook(() => useActiveWorkout());
    expect(result.current.active).toBe(true);
    expect(result.current.restEndsAt).toBeNull();
  });

  it('a rest stopped is stopped on disk too', async () => {
    publishActiveWorkout('u1', { templateName: 'Upper A', date, status: 'active' });
    publishRestEndsAt(Date.now() + 60_000);
    publishRestEndsAt(null);
    await Promise.resolve();
    const stored = JSON.parse((await AsyncStorage.getItem('activeWorkout:u1')) ?? 'null');
    expect(stored.restEndsAt).toBeNull();
  });

  it('after sign-out a late rest is written under no account', async () => {
    publishActiveWorkout('u1', { templateName: 'Upper A', date, status: 'active' });
    clearActiveWorkoutSignal();
    (AsyncStorage.setItem as jest.Mock).mockClear();
    publishRestEndsAt(Date.now() + 60_000);
    expect(AsyncStorage.setItem).not.toHaveBeenCalled();
  });
});
