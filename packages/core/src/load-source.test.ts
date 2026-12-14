import { describe, expect, it } from 'vitest';
import { loadSourceOf } from './load-source';
import type { SessionExercise, WorkoutSet } from './workout';

/**
 * Train audit round 2, A5 (owner, 2026-12-14): 13 rows of the 12/14 export
 * had a blank loadSource — every one a Plank (weight 0, a duration, no reps;
 * 06-23 … 09-21). Every performed lift now gets a source.
 */
const ex = (sets: Partial<WorkoutSet>[], extra: Partial<SessionExercise> = {}) =>
  ({ sets: sets as WorkoutSet[], ...extra }) as Pick<SessionExercise, 'sets' | 'targetLoad' | 'recommendation' | 'sideRecommendations'>;
const plank = ex([{ kind: 'working', weight: 0, durationSec: 60 }]);

describe('loadSource for every performed lift', () => {
  it('a timed lift is read: before calls were snapshotted it is legacy', () => {
    expect(loadSourceOf(plank, '2026-06-23')).toBe('legacy');
    expect(loadSourceOf(plank, '2026-09-15')).toBe('legacy');
  });

  it('after that, a bodyweight lift with no template load is the template', () => {
    expect(loadSourceOf(plank, '2026-09-21')).toBe('template');
  });

  it('new sets always get template, progression or user', () => {
    const lifted = (w: number, extra: Partial<SessionExercise>) => loadSourceOf(ex([{ kind: 'activation', weight: w, reps: 10 }], extra), '2026-12-14');
    expect(lifted(30, { recommendation: { action: 'add-load', load: 30 } })).toBe('progression');
    expect(lifted(25, { recommendation: { action: 'add-load', load: 30 }, targetLoad: 25 })).toBe('template');
    expect(lifted(20, { recommendation: { action: 'add-load', load: 30 }, targetLoad: 25 })).toBe('user');
    expect(lifted(20, {})).toBe('user');
  });

  it('nothing performed, no source', () => {
    expect(loadSourceOf(ex([{ kind: 'working', weight: 0 }]), '2026-12-14')).toBeUndefined();
  });
});
