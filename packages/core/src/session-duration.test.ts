import { describe, expect, it } from 'vitest';
import { atPace, estimateTemplateDuration, personalPace } from './session-duration';
import type { WorkoutTemplate } from './workout';

const tpl = (id: string, sets: number): WorkoutTemplate =>
  ({
    id, name: id, createdAt: new Date(0), updatedAt: new Date(0),
    exercises: [{ exerciseId: 'bench', name: 'Bench Press', plannedSets: Array.from({ length: sets }, () => ({ kind: 'working' })) }],
  }) as unknown as WorkoutTemplate;

describe('personalPace (S25 r7 TRN-8)', () => {
  it('is measured ÷ estimated, the median over the templates with a measured length', () => {
    const a = tpl('a', 9);
    const est = estimateTemplateDuration(a).minutes;
    expect(personalPace([a, tpl('b', 3)], (id) => (id === 'a' ? est * 2 : null))).toBeCloseTo(2, 5);
  });

  it('is null with nothing measured, and clamps an outlier', () => {
    const a = tpl('a', 9);
    expect(personalPace([a], () => null)).toBeNull();
    expect(personalPace([a], () => 10_000)).toBe(3);
    expect(personalPace([a], () => 1)).toBe(0.5);
  });

  it('scales a formula estimate, and leaves it alone with no pace', () => {
    expect(atPace(32, 1.9)).toBe(61);
    expect(atPace(32, null)).toBe(32);
  });
});
