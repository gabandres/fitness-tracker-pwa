/**
 * S25 r5: a milestone the first-run backfill stamped shows the day it really
 * happened when the account's own data holds that day — and only then. The
 * real ledger over the in-memory Firestore for the two new reads, and the pure
 * rule that decides whether a found date may be shown.
 */
jest.mock('firebase/firestore', () => require('@/test-support/memory-firestore').firestoreModule);
jest.mock('@/lib/firebase', () => ({ db: {}, auth: {} }));
jest.mock('@/lib/analytics', () => ({ track: jest.fn() }));
jest.mock('@/lib/sentry', () => ({ captureError: jest.fn() }));
jest.mock('@/lib/health-sync', () => ({ exportDaily: jest.fn(), exportWorkout: jest.fn() }));

import { addFast, getFirstFastEndedAt, getFirstWorkoutAt, startSession } from '@/lib/ledger';
import { realEarnedDate } from '@/lib/milestone-dates';
import { memory } from '@/test-support/memory-firestore';
import type { SessionDraft } from '@/lib/workout';

const UID = 'u1';
const worked = [{ exerciseId: 'e1', name: 'Squat', sets: [{ reps: 5, weight: 100, done: true }] }];
const session = (id: string, date: Date, status: 'completed' | 'active') =>
  startSession(UID, { status, date, exercises: worked } as SessionDraft, id);

beforeEach(() => memory.reset());

describe('the first-event reads', () => {
  it('the first workout is the oldest COMPLETED session, not the oldest session', async () => {
    await session('s-active', new Date(2026, 8, 1, 9), 'active');
    await session('s2', new Date(2026, 9, 12, 18), 'completed');
    await session('s1', new Date(2026, 9, 5, 18), 'completed');
    expect(await getFirstWorkoutAt(UID)).toEqual(new Date(2026, 9, 5, 18));
  });

  it('no completed session: no date', async () => {
    await session('s-active', new Date(2026, 8, 1, 9), 'active');
    expect(await getFirstWorkoutAt(UID)).toBeNull();
  });

  it('the first fast is the one that ended first', async () => {
    await addFast(UID, new Date(2026, 9, 9, 20), new Date(2026, 9, 10, 12));
    await addFast(UID, new Date(2026, 9, 2, 20), new Date(2026, 9, 3, 12));
    expect(await getFirstFastEndedAt(UID)).toEqual(new Date(2026, 9, 3, 12));
  });

  it('no fasts: no date', async () => {
    expect(await getFirstFastEndedAt(UID)).toBeNull();
  });
});

describe('realEarnedDate', () => {
  const recorded = new Date(2026, 10, 30, 8, 48);
  const created = new Date(2026, 8, 20, 10);

  it('dates the first weigh-in from its day', () => {
    expect(realEarnedDate('first-weigh-in', recorded, { firstWeighInKey: '2026-10-02' }, created)).toEqual(
      new Date(2026, 9, 2),
    );
  });

  it('allows the recorded day itself, compared by calendar day', () => {
    const sameDay = new Date(2026, 10, 30, 22);
    expect(realEarnedDate('first-workout', recorded, { firstWorkoutAt: sameDay }, created)).toEqual(sameDay);
  });

  it('drops a date after the record — that is a different event', () => {
    expect(realEarnedDate('first-fast', recorded, { firstFastAt: new Date(2026, 11, 2) }, created)).toBeNull();
  });

  it('drops a weight from before the account existed (a Health import), rather than claim it', () => {
    expect(realEarnedDate('first-weigh-in', recorded, { firstWeighInKey: '2019-03-03' }, created)).toBeNull();
  });

  it('streaks and the first scan have no such date', () => {
    const all = { firstWeighInKey: '2026-10-02', firstWorkoutAt: new Date(2026, 9, 5), firstFastAt: new Date(2026, 9, 3) };
    expect(realEarnedDate('streak-7', recorded, all, created)).toBeNull();
    expect(realEarnedDate('first-scan', recorded, all, created)).toBeNull();
  });

  it('an unknown account age does not block a date', () => {
    expect(realEarnedDate('first-workout', recorded, { firstWorkoutAt: new Date(2026, 9, 5) }, null)).toEqual(
      new Date(2026, 9, 5),
    );
  });
});
