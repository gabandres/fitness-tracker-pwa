import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  __resetActiveWorkoutSignal,
  clearActiveWorkoutSignal,
  hydrateActiveWorkout,
  publishActiveWorkout,
  publishRestEndsAt,
  useActiveWorkout,
} from '@/lib/active-workout-signal';
import { renderHook } from '@testing-library/react-native';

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
