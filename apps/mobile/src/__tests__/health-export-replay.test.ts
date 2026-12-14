/**
 * Train audit #18 (round 2, A7): a replayed finish — the pending-write retry,
 * a second tap — has the same session start and wrote a second workout to
 * Health. It is written once.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

jest.unmock('@/lib/health-sync');
const mockWrite = jest.fn(async (_w: unknown) => undefined);
jest.mock('@/lib/health', () => ({ health: { writeWorkout: (w: unknown) => mockWrite(w) } }));
// The ledger is not crossed; the in-memory Firestore keeps its import cheap.
jest.mock('firebase/firestore', () => require('@/test-support/memory-firestore').firestoreModule);
jest.mock('@/lib/firebase', () => ({ db: {}, auth: {} }));

import { exportWorkout } from '@/lib/health-sync';
import { HEALTH_CONNECTED_KEY } from '@/lib/health-status';

describe('a replayed finish writes one Health workout', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    await AsyncStorage.setItem(HEALTH_CONNECTED_KEY, '1');
    mockWrite.mockClear();
  });

  it('the same start twice is one write; another session is its own', async () => {
    const start = new Date('2026-12-14T12:00:00Z');
    await exportWorkout({ start, end: new Date('2026-12-14T12:55:00Z') });
    await exportWorkout({ start, end: new Date('2026-12-14T13:02:00Z') });
    expect(mockWrite).toHaveBeenCalledTimes(1);
    await exportWorkout({ start: new Date('2026-12-15T12:00:00Z'), end: new Date('2026-12-15T13:00:00Z') });
    expect(mockWrite).toHaveBeenCalledTimes(2);
  });

  it('a failed write is not remembered, so the retry still writes', async () => {
    mockWrite.mockRejectedValueOnce(new Error('denied'));
    const start = new Date('2026-12-16T12:00:00Z');
    await exportWorkout({ start, end: start });
    await exportWorkout({ start, end: start });
    expect(mockWrite).toHaveBeenCalledTimes(2);
  });
});
