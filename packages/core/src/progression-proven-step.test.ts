import { describe, expect, it } from 'vitest';
import { recommend, resolveEngineConfig, dumbbellStepLb } from './progression-engine';
import type { SessionExercise, WorkoutSet } from './workout';

/**
 * Train audit 2026-12-14, A4 (the owner's DB Flat Press, real sets).
 * 12/07: 30 × 10/10 (RIR 0 and 1). 12/14: back at 25, 13/13 @ RIR 1.
 * Epley from 25 × 13 @ RIR 1 predicts 5 reps at 30, under the floor of 6, so
 * the finish sheet said "build reps to 14 at 25" against a card that had said
 * "30, same as last time" — the conflict the owner saw. A week-old 30 × 10 is
 * the step already proven; the log wins over the prediction.
 */
type C = [group: number, weight: number, act: number, rir: number, m1: number, m2: number];
const sets = (cs: C[]): WorkoutSet[] => cs.flatMap(([g, w, a, rir, m1, m2]) => [
  { kind: 'activation', group: g, weight: w, reps: a, rir },
  { kind: 'mini', group: g, weight: w, reps: m1, rir: 0 },
  { kind: 'mini', group: g, weight: w, reps: m2, rir: 0 },
] as WorkoutSet[]);
const ex = (cs: C[]): SessionExercise => ({ exerciseId: 'flat', name: 'DB Flat Press', cues: [], logStyle: 'weight-reps', sets: sets(cs) });
const dec14 = ex([[1, 25, 13, 1, 4, 3], [2, 25, 13, 1, 4, 3]]);
const dec07 = ex([[1, 30, 10, 0, 3, 3], [2, 30, 10, 1, 3, 3]]);
const nov26 = ex([[1, 25, 13, 1, 4, 3], [2, 25, 13, 1, 4, 3]]);
/** The owner's settings: rir1, 5-lb dumbbells ("2.5-lb steps" off). */
const opts = {
  structure: 'myoreps' as const,
  config: resolveEngineConfig({ name: 'DB Flat Press', effortStandard: 'rir1', dumbbellStepLb: dumbbellStepLb(false) }),
};

describe('a step the log already proves (DB Flat Press, 2026-12-14)', () => {
  it('25 × 13 @ RIR 1 after 30 × 10/10 a week before → add load to 30, not "build reps to 14"', () => {
    const rec = recommend([dec14, dec07, nov26], opts);
    expect(rec).toMatchObject({ action: 'add-load', load: 30, predictedReps: 9, targetReps: 9 });
    // 10 @ RIR 0 is 9 at the lift's RIR-1 target: the lower of the two clusters.
    expect(rec.reason).toMatchObject({ kind: 'increase', reps: 13, max: 12, nextLoad: 30, doneAtNext: 9 });
  });

  it('a 5-lb dumbbell step: never 27.5', () => {
    expect(recommend([dec14, dec07], opts).load).toBe(30);
  });

  it('with no read at the next load the Epley gate still holds (unchanged)', () => {
    const rec = recommend([dec14, nov26], opts);
    expect(rec).toMatchObject({ action: 'build-reps', load: 25, reason: { kind: 'step-too-big', predictedReps: 5, min: 6 } });
  });

  it('a read at the next load under the floor proves nothing', () => {
    const weak = ex([[1, 30, 5, 0, 2, 2], [2, 30, 5, 0, 2, 2]]);
    expect(recommend([dec14, weak], opts).action).toBe('build-reps');
  });

  it('only the last 3 sessions before this one count', () => {
    const h = [dec14, nov26, nov26, nov26, dec07];
    expect(recommend(h, opts).action).toBe('build-reps');
  });

  it('12/14 is not a regression: no stall, no drop-back after the 30 → 25 change', () => {
    const rec = recommend([dec14, dec07, nov26], opts);
    expect(rec.stall).toBeUndefined();
    expect(rec.action).not.toBe('drop-back');
  });
});

import { exerciseHistory } from './train-view';
import type { WorkoutSession } from './workout';

describe('a skipped row is not a session of the lift (audit A6)', () => {
  const at = (d: string, sets: WorkoutSet[], extra = {}) => ({
    id: d, date: new Date(d), status: 'completed',
    exercises: [{ exerciseId: 'flat', name: 'DB Flat Press', cues: [], logStyle: 'weight-reps', sets, ...extra }],
  }) as unknown as WorkoutSession;
  it('the engine reads past a newest row with 0 sets and a skip reason', () => {
    const sessions = [at('2026-12-15T12:00:00Z', [], { skipped: 'no stable bench' }), at('2026-12-14T12:00:00Z', dec14.sets), at('2026-12-07T12:00:00Z', dec07.sets)];
    const h = exerciseHistory(sessions, 'flat');
    expect(h).toHaveLength(2);
    expect(recommend(h, opts)).toMatchObject({ action: 'add-load', load: 30 });
  });
});
