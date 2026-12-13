import { describe, it, expect } from 'vitest';
import { recentTemplateMinutes } from './train-plan';
import type { WorkoutSession } from './workout';

type S = Pick<WorkoutSession, 'templateId' | 'status' | 'durationMin' | 'date' | 'partial' | 'exercises'>;
const s = (day: number, durationMin: number | undefined, extra: Partial<S> = {}): S => ({
  templateId: 'upper-a',
  status: 'completed',
  date: new Date(2026, 10, day),
  durationMin,
  exercises: [],
  ...extra,
});

/** A session that logged `n` working sets (and one warm-up, which never counts). */
const withSets = (n: number): Partial<S> => ({
  exercises: [{
    exerciseId: 'bench',
    name: 'Bench',
    cues: [],
    sets: [
      { kind: 'warmup', weight: 95, reps: 5 },
      ...Array.from({ length: n }, () => ({ kind: 'working' as const, weight: 175, reps: 8 })),
      { kind: 'working', weight: 175 },
    ],
  }] as unknown as WorkoutSession['exercises'],
});

describe('recentTemplateMinutes (S25 r5 TR-11)', () => {
  it('is the median of the last three completed sessions of that template', () => {
    // Oldest first on purpose: the order of the input does not matter.
    const sessions = [s(1, 30), s(20, 59), s(22, 61), s(25, 55)];
    expect(recentTemplateMinutes('upper-a', sessions)).toBe(59);
  });

  it('averages the middle two of an even count', () => {
    expect(recentTemplateMinutes('upper-a', [s(1, 50), s(2, 60)])).toBe(55);
  });

  it('skips other templates, unfinished, partial and unrecorded sessions', () => {
    const sessions = [
      s(30, 90, { templateId: 'lower-a' }),
      s(29, 5, { status: 'active' }),
      s(28, 12, { partial: { reason: 'idle' } as unknown as WorkoutSession['partial'] }),
      s(27, undefined),
      s(26, 0),
      s(10, 47),
    ];
    expect(recentTemplateMinutes('upper-a', sessions)).toBe(47);
  });

  it('with the planned sets, a session that finished with most of them undone is not a sample (UX r4 U-OTHER-1)', () => {
    // Upper A plans 9: two 1-set 5-minute runs no longer outvote the full 59.
    const sessions = [s(13, 5, withSets(1)), s(12, 5, withSets(1)), s(11, 59, withSets(9))];
    expect(recentTemplateMinutes('upper-a', sessions)).toBe(5);
    expect(recentTemplateMinutes('upper-a', sessions, 9)).toBe(59);
    // More than half: 5 of 9 counts, 4 of 9 (an unticked row is not logged) does not.
    expect(recentTemplateMinutes('upper-a', [s(1, 40, withSets(5))], 9)).toBe(40);
    expect(recentTemplateMinutes('upper-a', [s(1, 40, withSets(4))], 9)).toBeNull();
  });

  it('is null with nothing recorded, so the caller falls back to its estimate', () => {
    expect(recentTemplateMinutes('upper-a', [])).toBeNull();
    expect(recentTemplateMinutes('upper-a', [s(1, undefined)])).toBeNull();
  });
});
