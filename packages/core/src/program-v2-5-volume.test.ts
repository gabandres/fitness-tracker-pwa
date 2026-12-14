import { describe, expect, it } from 'vitest';
import { plannedVolume } from './volume-credits';
import { deltHeadOf, weeklyClusterAudit } from './weekly-cluster-audit';
import { PROGRAM_V2_5, PROGRAM_V2_5_CATALOG } from './__fixtures__/program-v2-5';
import type { WorkoutSession, WorkoutSet } from './workout';

/** Train audit 2026-12-14, A5: the owner's v2.5 rotation, planned. */
describe('Home Program v2.5 weekly volume', () => {
  it('planned direct clusters per rotation match the program spec', () => {
    const rows = plannedVolume(PROGRAM_V2_5 as never, PROGRAM_V2_5_CATALOG);
    const direct = Object.fromEntries(rows.filter((r) => r.direct > 0).map((r) => [r.muscle, r.direct]));
    expect(direct).toMatchObject({
      chest: 6, back: 5, quads: 5, hamstrings: 5, calves: 4,
      sideDelt: 4, rearDelt: 3, biceps: 3, triceps: 3, abs: 4,
    });
  });

  it('the delt heads are judged one by one, not lumped into "Shoulders 8, above"', () => {
    // Each template "performed" once, every planned activation logged.
    const sessions = PROGRAM_V2_5.map((t, i): WorkoutSession => ({
      id: t.id, date: new Date(Date.UTC(2026, 11, 12 + i, 12)), status: 'completed', templateId: t.id, templateName: t.name,
      exercises: t.exercises.map((e) => ({
        exerciseId: e.exerciseId, name: e.name, cues: [], logStyle: e.logStyle ?? 'weight-reps',
        sets: e.plannedSets.map((p) => ({ ...p, reps: 10 }) as WorkoutSet),
      })),
    }) as unknown as WorkoutSession);
    const audit = weeklyClusterAudit(sessions, PROGRAM_V2_5_CATALOG, Date.UTC(2026, 11, 15, 12));
    const shoulders = audit.muscles.filter((m) => m.muscle === 'shoulders');
    expect(shoulders.every((m) => m.head != null)).toBe(true);
    expect(Object.fromEntries(shoulders.map((m) => [m.head, m.status]))).toMatchObject({ sideDelt: 'in-range', rearDelt: 'in-range' });
    expect(shoulders.some((m) => m.status === 'above')).toBe(false);
  });

  it('head by name: lateral raise → side, rear delt flye → rear, a press → front', () => {
    expect(deltHeadOf('DB Lateral Raise', ['shoulders'])).toBe('sideDelt');
    expect(deltHeadOf('Rear delt DB flye', ['shoulders'])).toBe('rearDelt');
    expect(deltHeadOf('Machine Shoulder Press (Paramount)', ['shoulders'])).toBe('frontDelt');
  });
});
