import { describe, expect, it } from 'vitest';
import { readableHistory, sideSets } from './side-tracks';
import type { SessionExercise, WorkoutSet } from './workout';

/**
 * The owner's One-arm Overhead DB Extension (seated), real sets.
 * 2026-12-07 (v2.4): one cluster per side, L then R.
 * 2026-12-14 (v2.5): two clusters per side, run as 2 rounds × (L then R):
 *   groups 1–4 = L 9, R 9, L 4, R 6.
 */
const set = (kind: WorkoutSet['kind'], group: number, label: 'L' | 'R', reps: number): WorkoutSet =>
  ({ kind, group, label, weight: 15, reps, rir: 0, done: true }) as WorkoutSet;
const cluster = (group: number, label: 'L' | 'R', act: number, m1: number, m2: number) =>
  [set('activation', group, label, act), set('mini', group, label, m1), set('mini', group, label, m2)];
const dec07 = [...cluster(1, 'L', 8, 3, 3), ...cluster(2, 'R', 8, 4, 2)];
const dec14 = [...cluster(1, 'L', 9, 4, 3), ...cluster(2, 'R', 9, 4, 3), ...cluster(3, 'L', 4, 2, 2), ...cluster(4, 'R', 6, 3, 3)];
const ex = (sets: WorkoutSet[]) => ({ exerciseId: 'home-one-arm-oh-db-ext', name: 'OH ext', sets }) as unknown as SessionExercise;
const acts = (sets: readonly WorkoutSet[]) => sets.filter((s) => s.kind === 'activation').map((s) => `${s.group}:${s.reps}`);

describe('side tracks with two clusters per side (Program v2.5)', () => {
  it('keeps each side\'s clusters apart: L = 1:9, 2:4 and R = 1:9, 2:6 (they were merged into one cluster)', () => {
    expect(acts(sideSets(dec14, 'L'))).toEqual(['1:9', '2:4']);
    expect(acts(sideSets(dec14, 'R'))).toEqual(['1:9', '2:6']);
  });

  it('one cluster per side (v2.4) still reads as cluster 1', () => {
    expect(acts(sideSets(dec07, 'L'))).toEqual(['1:8']);
    expect(acts(sideSets(dec07, 'R'))).toEqual(['1:8']);
  });

  it('a 1 → 2 cluster change judges each side\'s FIRST cluster only: L to L, R to R', () => {
    const row = { clusterCountChange: { from: 1, to: 2, since: '2026-12-13' } };
    const L = readableHistory([ex(dec14), ex(dec07)], row, 'L');
    const R = readableHistory([ex(dec14), ex(dec07)], row, 'R');
    expect(L.map((h) => acts(h.sets))).toEqual([['1:9'], ['1:8']]);
    expect(R.map((h) => acts(h.sets))).toEqual([['1:9'], ['1:8']]);
    // The minis ride with their activation.
    expect(L[0].sets.map((s) => s.reps)).toEqual([9, 4, 3]);
  });
});
