import { describe, expect, it } from 'vitest';
import { buildCsv, EXPORT_SCHEMA_VERSION, type ExportData } from './csv-export';
import type { WorkoutSession, WorkoutSet, WorkoutTemplate } from './workout';

/** RFC-4180 enough for this file: quoted cells, doubled quotes. */
function parse(csv: string): Record<string, string>[] {
  const lines: string[][] = [];
  let cell = '', row: string[] = [], q = false;
  for (let i = 0; i < csv.length; i++) {
    const c = csv[i];
    if (q) {
      if (c === '"' && csv[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c;
    } else if (c === '"') q = true;
    else if (c === '\r') continue;
    else if (c === ',') { row.push(cell); cell = ''; } else if (c === '\n') { row.push(cell); lines.push(row); row = []; cell = ''; } else cell += c;
  }
  if (cell || row.length) { row.push(cell); lines.push(row); }
  const [head, ...rest] = lines;
  return rest.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

const cluster = (group: number, label: 'L' | 'R', reps: number[], at: string[]): WorkoutSet[] => reps.map((r, i) => ({
  kind: i === 0 ? 'activation' : 'mini', group, weight: 15, reps: r, rir: 0, done: true,
  ...(i === 0 ? { label } : {}), loggedAt: at[i],
}) as WorkoutSet);

/** The owner's 2026-12-14 Push session, the OH extension and flat press rows. */
const session: WorkoutSession = {
  id: 'nCrWsGhtFd01900Ktwgz',
  date: new Date('2026-12-14T12:04:00.935Z'),
  status: 'completed',
  templateId: 'Nx1bxeRuH6bMnGgX7Trv',
  templateName: 'Push Day',
  templateVersion: 'v2.5',
  durationMin: 55, bodyweight: 152, sleepHours: 8,
  exercises: [
    {
      exerciseId: 'flat', name: 'DB Flat Press', cues: [], logStyle: 'weight-reps', targetLoad: 30,
      recommendation: { action: 'hold', load: 30, basedOn: '2026-12-07T12:34:42.074Z', targetReps: 10 },
      sets: [{ kind: 'activation', group: 1, weight: 25, reps: 13, rir: 1, loggedAt: '2026-12-14T12:08:34.316Z', legacyEffortStandard: true }] as WorkoutSet[],
    },
    {
      exerciseId: 'ohext', name: 'One-arm Overhead DB Extension', cues: [], logStyle: 'weight-reps', targetLoad: 15,
      supersetGroup: 'C', pairPosition: 1, roundAlign: 'end', sideSwitchSec: 0,
      recommendation: { action: 'hold', load: 15 },
      sets: [
        ...cluster(1, 'L', [9, 4, 3], ['2026-12-14T12:40:00Z', '2026-12-14T12:40:20Z', '2026-12-14T12:40:40Z']),
        ...cluster(2, 'R', [9, 4, 3], ['2026-12-14T12:41:00Z', '2026-12-14T12:41:20Z', '2026-12-14T12:41:40Z']),
        ...cluster(3, 'L', [4, 2, 2], ['2026-12-14T12:45:00Z', '2026-12-14T12:45:20Z', '2026-12-14T12:45:40Z']),
        ...cluster(4, 'R', [6, 3, 3], ['2026-12-14T12:46:00Z', '2026-12-14T12:46:20Z', '2026-12-14T12:46:40Z']),
      ],
    },
  ],
} as unknown as WorkoutSession;

const template: WorkoutTemplate = {
  id: 'home-push-day-v2-4', name: 'Push Day (v2.4)', archivedAt: new Date('2026-12-14T00:00:38Z'),
  exercises: [{
    exerciseId: 'lat', name: 'DB Lateral Raise', cues: [], logStyle: 'weight-reps', targetLoad: 15, sideSwitchSec: 30,
    plannedSets: [{ kind: 'activation', weight: 15 }, { kind: 'drop', weight: 10 }],
  }],
} as unknown as WorkoutTemplate;

const data: ExportData = {
  logs: [], measurements: [], dailyWeights: {}, dailyWater: {}, dailySleep: {},
  workoutSessions: [session], templates: [template], unitSystem: 'us', exportedAt: new Date('2026-12-15T07:00:00Z'),
};
const rows = parse(buildCsv(data));

describe('train export round-trip (audit 2026-12-14, A8)', () => {
  it('opens with an export row carrying the schema version and the units note', () => {
    expect(rows[0]).toMatchObject({ type: 'export', exportSchemaVersion: String(EXPORT_SCHEMA_VERSION), timestamp: '2026-12-15T07:00:00.000Z' });
    expect(rows[0].notes).toMatch(/pounds/);
  });

  it('workout and set rows carry the template id; set rows the exercise id', () => {
    expect(rows.find((r) => r.type === 'workout')).toMatchObject({ templateId: 'Nx1bxeRuH6bMnGgX7Trv', templateVersion: 'v2.5', durationMin: '55', weight: '152', sleepHours: '8' });
    const sets = rows.filter((r) => r.type === 'workout_set');
    expect(sets.every((r) => r.templateId === 'Nx1bxeRuH6bMnGgX7Trv' && r.exerciseId !== '')).toBe(true);
  });

  it('each set has its own time, not the session start', () => {
    const oh = rows.filter((r) => r.exerciseId === 'ohext');
    expect(oh.map((r) => r.setLoggedAt)[0]).toBe('2026-12-14T12:40:00Z');
    expect(new Set(oh.map((r) => r.setLoggedAt)).size).toBe(12);
    expect(oh[0].timestamp).toBe('2026-12-14T12:04:00.935Z');
  });

  it('2 clusters per side: L1 R1 L2 R2, minis included, and the end-aligned superset', () => {
    const acts = rows.filter((r) => r.exerciseId === 'ohext' && r.setKind === 'activation');
    expect(acts.map((r) => `${r.side}:${r.sideCluster}:${r.setReps}`)).toEqual(['L:L1:9', 'R:R1:9', 'L:L2:4', 'R:R2:6']);
    expect(rows.filter((r) => r.exerciseId === 'ohext' && r.setKind === 'mini').every((r) => r.sideCluster !== '')).toBe(true);
    expect(acts[0]).toMatchObject({ roundAlign: 'end', sideSwitchSec: '0' });
  });

  it('the recommendation, the load source and the legacy flag', () => {
    const flat = rows.find((r) => r.exerciseId === 'flat')!;
    expect(flat).toMatchObject({ recommendation: 'hold 30 (read 2026-12-07; target 10)', loadSource: 'user', legacyEffortStandard: 'true' });
    expect(rows.find((r) => r.exerciseId === 'ohext')!.loadSource).toBe('progression');
  });

  it('an archived template keeps its rows, with its id and archivedAt; a drop says its unit; a non-superset side switch is noted', () => {
    const t = rows.find((r) => r.type === 'template')!;
    expect(t).toMatchObject({ templateId: 'home-push-day-v2-4', exerciseId: 'lat', archivedAt: '2026-12-14T00:00:38.000Z', sideSwitchSec: '30' });
    expect(t.notes).toContain('+ drop set at 10 lb');
    expect(t.notes).toContain('L then R, 30 s between sides');
  });
});
