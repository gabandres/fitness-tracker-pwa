import { describe, expect, it } from 'vitest';
import { rowCall, sessionCall } from './session-call';
import { engineCatalogOf } from './progression-engine';
import type { TemplateExercise, WorkoutSession, WorkoutSet } from './workout';

/**
 * Architecture review 2026-12-14: session start, the live card and the finish
 * sheet are ONE call (`rowCall`). Before, the card and finish re-derived it in
 * the app, without the ladder and with their own side row.
 */
const at = (d: string, exercises: { exerciseId: string; sets: WorkoutSet[] }[]) => ({
  id: d, date: new Date(d), status: 'completed',
  exercises: exercises.map((e) => ({ name: e.exerciseId, cues: [], logStyle: 'weight-reps', ...e })),
}) as unknown as WorkoutSession;
const cl = (g: number, w: number, reps: number, rir: number, label?: string): WorkoutSet[] => [
  { kind: 'activation', group: g, weight: w, reps, rir, ...(label ? { label } : {}) },
  { kind: 'mini', group: g, weight: w, reps: 4, rir: 0 },
  { kind: 'mini', group: g, weight: w, reps: 3, rir: 0 },
] as WorkoutSet[];
const catalog = engineCatalogOf([
  { id: 'flat', name: 'DB Flat Press', effortStandard: 'rir1' as const },
  { id: 'oh', name: 'One-arm Overhead DB Extension', effortStandard: 'failure' as const },
  { id: 'pushup', name: 'Push-up', logStyle: 'bodyweight' as const },
], { dumbbellHalfSteps: false });
const cat = (id: string) => catalog.find((c) => c.id === id);

const flatRow = { exerciseId: 'flat', name: 'DB Flat Press', targetLoad: 30, plannedSets: [{ kind: 'activation' }, { kind: 'activation' }] } as unknown as TemplateExercise;
const ohRow = { exerciseId: 'oh', name: 'One-arm Overhead DB Extension', targetLoad: 15, sideSwitchSec: 0, plannedSets: [{ kind: 'activation', label: 'L' }, { kind: 'activation', label: 'R' }] } as unknown as TemplateExercise;
const pushupRow = { exerciseId: 'pushup', name: 'Push-up', ladder: { capReps: 20, harder: 'Deficit push-up' }, plannedSets: [{ kind: 'working' }] } as unknown as TemplateExercise;

const sessions = [
  at('2026-12-14T12:00:00Z', [
    { exerciseId: 'flat', sets: [...cl(1, 25, 13, 1), ...cl(2, 25, 13, 1)] },
    { exerciseId: 'oh', sets: [...cl(1, 15, 9, 0, 'L'), ...cl(2, 15, 7, 0, 'R')] },
    { exerciseId: 'pushup', sets: [{ kind: 'working', reps: 22 }, { kind: 'working', reps: 20 }] as WorkoutSet[] },
  ]),
  at('2026-12-07T12:00:00Z', [{ exerciseId: 'flat', sets: [...cl(1, 30, 10, 0), ...cl(2, 30, 10, 1)] }]),
];

describe('the session call: start = card = finish', () => {
  for (const row of [flatRow, ohRow, pushupRow]) {
    it(`${row.name}: the card's call is the one session start seeds`, () => {
      const start = sessionCall(row, sessions, cat(row.exerciseId));
      const card = rowCall({ exerciseId: row.exerciseId, row, completed: sessions, catalogExercise: cat(row.exerciseId) });
      expect(card.rec).toEqual(start.rec);
      expect(card.basedOn).toEqual(start.basedOn);
      for (const [side, s] of Object.entries(start.sides ?? {})) {
        expect(rowCall({ exerciseId: row.exerciseId, row, completed: sessions, catalogExercise: cat(row.exerciseId), side: side as 'L' | 'R' }).rec).toEqual(s!.rec);
      }
    });
  }

  it('the ladder reaches the card too: a push-up at its cap holds with the harder variation', () => {
    const card = rowCall({ exerciseId: 'pushup', row: pushupRow, completed: sessions, catalogExercise: cat('pushup') });
    expect(card.rec.reason).toMatchObject({ kind: 'harder-ladder', cap: 20, harder: 'Deficit push-up' });
  });

  it('extras ride along without changing who decides the load', () => {
    const card = rowCall({ exerciseId: 'flat', row: flatRow, completed: sessions, catalogExercise: cat('flat'), extras: { volumeAllowsCluster: false } });
    expect(card.rec).toMatchObject({ action: 'add-load', load: 30 });
  });
});
