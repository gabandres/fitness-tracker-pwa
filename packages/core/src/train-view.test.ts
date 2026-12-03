import { describe, expect, it } from 'vitest';
import type { SessionExercise, WorkoutSession, WorkoutSet, WorkoutTemplate } from './workout';
import {
  bestE1RMByExercise,
  dropEmptyExercises,
  engineHistory,
  engineSessions,
  exerciseHistory,
  exerciseIsFullyDone,
  exerciseSeries,
  exerciseSeriesPoints,
  finishSummary,
  topWorkingLoad,
  improvedExercises,
  lastPerformed,
  moveExercise,
  nextUnfinishedExercise,
  sessionCounts,
  sessionHasLoggedWork,
  sessionVolume,
  setBeatsBest,
  templateCounts,
  prescriptionOf,
  trainHeroStats,
  undoRemoval,
  otherSetCells,
  workingSetCells,
} from './train-view';

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date(2026, 7, 9, 12, 0).getTime();

function set(s: Partial<WorkoutSet> = {}): WorkoutSet {
  return { kind: 'working', ...s };
}

function ex(exerciseId: string, sets: WorkoutSet[], extra: Partial<SessionExercise> = {}): SessionExercise {
  return { exerciseId, name: exerciseId, cues: [], sets, ...extra };
}

function session(daysAgo: number, exercises: SessionExercise[]): WorkoutSession {
  const date = new Date(NOW - daysAgo * DAY);
  return { status: 'completed', date, exercises, createdAt: date, updatedAt: date };
}

describe('sessionVolume', () => {
  it('sums weight×reps and rounds', () => {
    expect(
      sessionVolume({
        exercises: [ex('bench', [set({ weight: 135, reps: 8 }), set({ weight: 145, reps: 5 })])],
      }),
    ).toBe(135 * 8 + 145 * 5);
  });

  it('ignores sets missing either number', () => {
    expect(
      sessionVolume({
        exercises: [ex('bench', [set({ weight: 135 }), set({ reps: 8 }), set({})])],
      }),
    ).toBe(0);
  });
});

describe('trainHeroStats', () => {
  it('counts, sums and picks the top set from the trailing seven days only (train-ux H-N4)', () => {
    const stats = trainHeroStats(
      [
        session(1, [ex('bench', [set({ weight: 135, reps: 8 })])]),
        session(6, [ex('squat', [set({ weight: 185, reps: 5 })], { name: 'Back Squat' })]),
        session(40, [ex('deadlift', [set({ weight: 225, reps: 1 })])]), // outside the week
      ],
      NOW,
    );
    expect(stats.count).toBe(2);
    expect(stats.volume).toBe(135 * 8 + 185 * 5);
    // The chip sits under "Last 7 days": a 40-day-old 225 is not this week's
    // number, and a bare "225 lb" did not say which lift it was.
    expect(stats.topSet).toEqual({ exerciseId: 'squat', name: 'Back Squat', weight: 185, reps: 5 });
  });

  it('excludes warm-ups from the top set — a heavy warm-up is not a PR', () => {
    const stats = trainHeroStats(
      [session(1, [ex('squat', [set({ kind: 'warmup', weight: 315, reps: 1 }), set({ weight: 185, reps: 5 })])])],
      NOW,
    );
    expect(stats.topSet?.weight).toBe(185);
  });

  it('has no top set when the week logged no load, even with heavy sets before it', () => {
    const stats = trainHeroStats(
      [
        session(2, [ex('pullup', [set({ reps: 10 })], { logStyle: 'bodyweight' })]),
        session(20, [ex('bench', [set({ weight: 225, reps: 3 })])]),
      ],
      NOW,
    );
    expect(stats.count).toBe(1);
    expect(stats.topSet).toBeNull();
  });

  it('keeps the first of two equal tops — the newest, as sessions arrive newest first', () => {
    const stats = trainHeroStats(
      [
        session(1, [ex('row', [set({ weight: 155, reps: 8 })])]),
        session(3, [ex('bench', [set({ weight: 155, reps: 5 })])]),
      ],
      NOW,
    );
    expect(stats.topSet?.exerciseId).toBe('row');
  });

  it('is all zeros with no sessions', () => {
    expect(trainHeroStats([], NOW)).toEqual({ count: 0, volume: 0, topSet: null });
  });

  it('includes a session exactly on the seven-day edge', () => {
    const stats = trainHeroStats([session(7, [ex('row', [set({ weight: 100, reps: 10 })])])], NOW);
    expect(stats.count).toBe(1);
    expect(stats.topSet?.weight).toBe(100);
  });
});

describe('bestE1RMByExercise / improvedExercises', () => {
  const before = [session(2, [ex('bench', [set({ weight: 135, reps: 8 })])])];
  const after = [...before, session(0, [ex('bench', [set({ weight: 155, reps: 8 })])])];

  it('keys best estimated-1RM by exercise id across sessions', () => {
    const map = bestE1RMByExercise(after);
    expect(Object.keys(map)).toEqual(['bench']);
    expect(map.bench).toBeGreaterThan(bestE1RMByExercise(before).bench);
  });

  it('names the exercise that improved', () => {
    expect(improvedExercises(bestE1RMByExercise(before), bestE1RMByExercise(after))).toEqual([
      'bench',
    ]);
  });

  it('reports nothing when the best is unchanged or worse', () => {
    expect(improvedExercises(bestE1RMByExercise(after), bestE1RMByExercise(after))).toEqual([]);
    expect(improvedExercises(bestE1RMByExercise(after), bestE1RMByExercise(before))).toEqual([]);
  });

  it('treats a first-ever exercise as an improvement — callers must skip the first snapshot', () => {
    expect(improvedExercises({}, { bench: 170 })).toEqual(['bench']);
  });
});

describe('exerciseHistory + exerciseSeries', () => {
  const sessions = [
    session(0, [ex('bench', [set({ weight: 155, reps: 5 })]), ex('row', [set({ weight: 100, reps: 10 })])]),
    session(3, [ex('row', [set({ weight: 95, reps: 10 })])]),
    session(7, [ex('bench', [set({ weight: 135, reps: 5 })])]),
  ];

  it('pulls one exercise out of the sessions that contain it, keeping their order', () => {
    const rows = exerciseHistory(sessions, 'bench');
    expect(rows.length).toBe(2);
    expect(rows[0].sets[0].weight).toBe(155);
  });

  it('returns the series oldest-first for the chart', () => {
    const pts = exerciseSeries(exerciseHistory(sessions, 'bench'), 'weight-reps');
    expect(pts.length).toBe(2);
    expect(pts[0]).toBeLessThan(pts[1]); // 135×5 then 155×5
  });

  it('drops a session with no working set rather than plotting a zero', () => {
    const pts = exerciseSeries(
      [
        ex('bench', [set({ kind: 'warmup', weight: 95, reps: 5 })]),
        ex('bench', [set({ weight: 135, reps: 5 })]),
      ],
      'weight-reps',
    );
    expect(pts.length).toBe(1);
  });

  it('plots reps for bodyweight and seconds for time', () => {
    expect(exerciseSeries([ex('pullup', [set({ reps: 12 })])], 'bodyweight')).toEqual([12]);
    expect(exerciseSeries([ex('plank', [set({ durationSec: 90 })])], 'time')).toEqual([90]);
  });
});

describe('workingSetCells', () => {
  it('formats by log style and skips warm-ups', () => {
    const rows = ex('bench', [
      set({ kind: 'warmup', weight: 95, reps: 5 }),
      set({ weight: 135, reps: 8 }),
      set({ weight: 145, reps: 5 }),
    ]);
    expect(workingSetCells(rows, 'weight-reps')).toEqual(['135×8', '145×5']);
  });

  it('drops sets missing the numbers their style needs', () => {
    const rows = ex('bench', [set({ weight: 135 }), set({ reps: 8 })]);
    expect(workingSetCells(rows, 'weight-reps')).toEqual([]);
    expect(workingSetCells(rows, 'bodyweight')).toEqual(['8']);
  });

  it('formats seconds for time', () => {
    expect(workingSetCells(ex('plank', [set({ durationSec: 45 })]), 'time')).toEqual(['45s']);
  });

  // S25 r6 TR-4: history shows back the RIR it asked for, only when asked to.
  it('appends "@RIR" to a set that logged one, with a no-break space', () => {
    const rows = ex('bench', [set({ weight: 170, reps: 8, rir: 2 }), set({ weight: 170, reps: 8, rir: 0 }), set({ weight: 170, reps: 7 })]);
    expect(workingSetCells(rows, 'weight-reps', undefined, { rir: true })).toEqual(['170×8 @2', '170×8 @0', '170×7']);
    expect(workingSetCells(rows, 'weight-reps')).toEqual(['170×8', '170×8', '170×7']);
    expect(workingSetCells(ex('pushup', [set({ reps: 12, rir: 1 })]), 'bodyweight', undefined, { rir: true })).toEqual(['12 @1']);
  });
});

describe('otherSetCells', () => {
  it('lists the logged warm-up, drop and mobility sets workingSetCells skips', () => {
    const rows = ex('bench', [
      set({ kind: 'warmup', weight: 95, reps: 8 }),
      set({ weight: 135, reps: 8 }),
      set({ kind: 'drop', weight: 115, reps: 6 }),
      set({ kind: 'mobility', reps: 10 }),
    ]);
    expect(otherSetCells(rows, 'weight-reps')).toEqual([
      { kind: 'warmup', cell: '95×8' },
      { kind: 'drop', cell: '115×6' },
      { kind: 'mobility', cell: '10' },
    ]);
  });

  it('skips unlogged sets, so the two lines together match sessionCounts', () => {
    const rows = ex('bench', [
      set({ kind: 'warmup', weight: 95 }),
      set({ weight: 135, reps: 8 }),
      set({ kind: 'drop', weight: 115, reps: 6 }),
    ]);
    const s = session(0, [rows]);
    expect(otherSetCells(rows, 'weight-reps')).toHaveLength(1);
    expect(workingSetCells(rows, 'weight-reps').length + otherSetCells(rows, 'weight-reps').length).toBe(sessionCounts(s).sets);
  });

  it('formats by log style and unit', () => {
    expect(otherSetCells(ex('plank', [set({ kind: 'warmup', durationSec: 20 })]), 'time')).toEqual([{ kind: 'warmup', cell: '20s' }]);
    expect(otherSetCells(ex('bench', [set({ kind: 'warmup', weight: 100, reps: 5 })]), 'weight-reps', 'metric')[0]?.cell).toMatch(/^45(\.\d+)?×5$/);
  });
});

describe('lastPerformed', () => {
  it('shapes by log style', () => {
    expect(lastPerformed({ lastWeight: 135, lastReps: 8, lastDurationSec: undefined }, 'weight-reps')).toEqual({
      style: 'weight-reps',
      weight: 135,
      reps: 8,
    });
    expect(lastPerformed({ lastWeight: undefined, lastReps: 12, lastDurationSec: undefined }, 'bodyweight')).toEqual({
      style: 'bodyweight',
      reps: 12,
    });
    expect(lastPerformed({ lastWeight: undefined, lastReps: undefined, lastDurationSec: 60 }, 'time')).toEqual({
      style: 'time',
      durationSec: 60,
    });
  });

  it('is null when the record is incomplete', () => {
    expect(lastPerformed({ lastWeight: 135, lastReps: undefined, lastDurationSec: undefined }, 'weight-reps')).toBeNull();
    expect(lastPerformed({ lastWeight: undefined, lastReps: undefined, lastDurationSec: undefined }, 'time')).toBeNull();
  });
});

describe('exerciseIsFullyDone', () => {
  it('is true only when every set is ticked with its style’s count', () => {
    expect(exerciseIsFullyDone(ex('bench', [set({ reps: 8, done: true }), set({ reps: 5, done: true })]))).toBe(true);
    expect(exerciseIsFullyDone(ex('bench', [set({ reps: 8, done: true }), set({})]))).toBe(false);
  });

  it('a typed count is not done until it is ticked (owner, 2026-10-23)', () => {
    // A cluster typed 12, 4, 3 and then ticked once closed the card.
    expect(exerciseIsFullyDone(ex('bench', [set({ reps: 12, done: true }), set({ reps: 4 }), set({ reps: 3 })]))).toBe(false);
  });

  it('is false for an exercise with no sets', () => {
    expect(exerciseIsFullyDone(ex('bench', []))).toBe(false);
  });

  it('uses duration for a time exercise', () => {
    const plank = ex('plank', [set({ durationSec: 60, done: true })], { logStyle: 'time' });
    expect(exerciseIsFullyDone(plank)).toBe(true);
    expect(exerciseIsFullyDone(ex('plank', [set({ reps: 5, done: true })], { logStyle: 'time' }))).toBe(false);
  });
});

describe('sessionCounts / templateCounts', () => {
  it('counts logged sets only', () => {
    expect(
      sessionCounts({
        exercises: [
          ex('bench', [set({ reps: 8 }), set({ reps: 5 }), set({})]),
          ex('row', [set({ reps: 10 })]),
        ],
      }),
    ).toEqual({ exercises: 2, sets: 3 });
  });

  it('counts a template’s planned scaffold', () => {
    const tpl = {
      exercises: [
        { exerciseId: 'bench', plannedSets: [{ kind: 'working' }, { kind: 'working' }] },
        { exerciseId: 'row', plannedSets: [{ kind: 'working' }] },
      ],
    } as unknown as WorkoutTemplate;
    expect(templateCounts(tpl)).toEqual({ exercises: 2, sets: 3 });
  });
});

describe('sessionHasLoggedWork', () => {
  it('is false for a template started and never touched', () => {
    expect(sessionHasLoggedWork({ exercises: [ex('bench', [set({ weight: 135 }), set({})])] })).toBe(false);
  });

  it('is true once one set carries its count', () => {
    expect(sessionHasLoggedWork({ exercises: [ex('bench', [set({}), set({ reps: 5 })])] })).toBe(true);
  });

  it('reads a timed lift by duration, not reps', () => {
    const hold = ex('plank', [set({ durationSec: 45 })], { logStyle: 'time' });
    expect(sessionHasLoggedWork({ exercises: [hold] })).toBe(true);
  });

  it('counts a performed cardio block, and not a prescribed one', () => {
    const run = { modality: 'run' as const, durationSec: 1800, source: 'manual' as const };
    const planned = { modality: 'run' as const, durationSec: 0, targetDurationSec: 1800, source: 'manual' as const };
    expect(sessionHasLoggedWork({ exercises: [], cardio: [run] })).toBe(true);
    expect(sessionHasLoggedWork({ exercises: [], cardio: [planned] })).toBe(false);
  });
});

describe('dropEmptyExercises', () => {
  it('drops exercises with no sets and keeps the order of the rest', () => {
    const out = dropEmptyExercises([ex('a', [set({ reps: 5 })]), ex('b', []), ex('c', [set({ reps: 3 })])]);
    expect(out.map((e) => e.exerciseId)).toEqual(['a', 'c']);
  });

  it('returns the same array when nothing is empty', () => {
    const list = [ex('a', [set({ reps: 5 })])];
    expect(dropEmptyExercises(list)).toBe(list);
  });
});

describe('moveExercise', () => {
  const list = ['a', 'b', 'c'];
  it('moves rather than swaps', () => {
    expect(moveExercise(list, 0, 2)).toEqual(['b', 'c', 'a']);
    expect(moveExercise(list, 2, 1)).toEqual(['a', 'c', 'b']);
  });

  it('returns the input for a no-op or an out-of-range index', () => {
    expect(moveExercise(list, 1, 1)).toBe(list);
    expect(moveExercise(list, 0, -1)).toBe(list);
    expect(moveExercise(list, 2, 3)).toBe(list);
  });
});

describe('setBeatsBest', () => {
  it('is true only for a working set strictly over the best', () => {
    // Epley: 100 x 5 = 116.7; 100 x 6 = 120.
    expect(setBeatsBest(set({ weight: 100, reps: 6 }), 'weight-reps', 117)).toBe(true);
    expect(setBeatsBest(set({ weight: 100, reps: 5 }), 'weight-reps', 120)).toBe(false);
  });

  it('never calls a first record, a warm-up, or a non-load style a PR', () => {
    expect(setBeatsBest(set({ weight: 300, reps: 5 }), 'weight-reps', undefined)).toBe(false);
    expect(setBeatsBest(set({ weight: 300, reps: 5 }), 'weight-reps', 0)).toBe(false);
    expect(setBeatsBest(set({ kind: 'warmup', weight: 300, reps: 5 }), 'weight-reps', 100)).toBe(false);
    expect(setBeatsBest(set({ reps: 30 }), 'bodyweight', 10)).toBe(false);
  });
});

describe('finishSummary', () => {
  const start = new Date(NOW - 47 * 60 * 1000);

  function live(exercises: SessionExercise[], extra: Partial<WorkoutSession> = {}): WorkoutSession {
    return { id: 'live', status: 'active', date: start, exercises, createdAt: start, updatedAt: start, ...extra };
  }

  it('reports duration, volume and logged sets', () => {
    const out = finishSummary(live([ex('bench', [set({ weight: 100, reps: 5 }), set({ weight: 100 })])]), [], NOW);
    expect(out.durationMin).toBe(47);
    expect(out.volume).toBe(500);
    expect(out.sets).toBe(1);
    expect(out.prs).toEqual([]);
    expect(out.previousVolume).toBeNull();
  });

  it('names the best set that beats every prior session', () => {
    const history = [session(3, [ex('bench', [set({ weight: 100, reps: 5 })])])];
    const out = finishSummary(
      live([ex('bench', [set({ weight: 100, reps: 6 }), set({ weight: 105, reps: 6 })], { name: 'Bench' })]),
      history,
      NOW,
    );
    expect(out.prs).toEqual([{ exerciseId: 'bench', name: 'Bench', weight: 105, reps: 6 }]);
  });

  it('compares volume with the last session of the same template only', () => {
    const other = { ...session(1, [ex('squat', [set({ weight: 200, reps: 5 })])]), templateId: 'legs' };
    const same = { ...session(4, [ex('bench', [set({ weight: 100, reps: 4 })])]), templateId: 'push' };
    const out = finishSummary(
      live([ex('bench', [set({ weight: 100, reps: 5 })])], { templateId: 'push' }),
      [other, same],
      NOW,
    );
    expect(out.previousVolume).toBe(400);
  });

  it('does not compare a reopened session with its own earlier copy', () => {
    const own = { ...session(0, [ex('bench', [set({ weight: 100, reps: 5 })])]), id: 'live', templateId: 'push' };
    const out = finishSummary(
      live([ex('bench', [set({ weight: 100, reps: 6 })])], { templateId: 'push' }),
      [own],
      NOW,
    );
    expect(out.previousVolume).toBeNull();
    expect(out.prs).toEqual([]);
  });

  it('says how each lift\'s load moved against the last time it was logged (S25 r2 Train-6)', () => {
    const history = [
      session(2, [ex('row', [set({ weight: 160, reps: 8 })], { name: 'Row' })]),
      session(3, [ex('bench', [set({ weight: 170, reps: 8 }), set({ weight: 170, reps: 8 })], { name: 'Bench' }), ex('row', [set({ weight: 150, reps: 8 })])]),
    ];
    const out = finishSummary(
      live([
        ex('bench', [set({ kind: 'warmup', weight: 200, reps: 2 }), set({ weight: 175, reps: 8 }), set({ weight: 175 })], { name: 'Bench' }),
        // Same load as the NEWEST session with the lift: no line.
        ex('row', [set({ weight: 160, reps: 8 })], { name: 'Row' }),
        ex('ohp', [set({ weight: 100, reps: 8 })], { name: 'OHP' }),
      ]),
      history,
      NOW,
    );
    expect(out.loadChanges).toEqual([{ exerciseId: 'bench', name: 'Bench', delta: 5 }]);
    expect(out.skipped).toEqual([{ name: 'Bench', n: 1 }]);
  });

  it('topWorkingLoad: the heaviest logged working set, null for an unloaded lift', () => {
    expect(topWorkingLoad(ex('b', [set({ kind: 'warmup', weight: 300, reps: 1 }), set({ weight: 100, reps: 5 }), set({ weight: 110 })]))).toBe(100);
    expect(topWorkingLoad(ex('p', [set({ durationSec: 45 })], { logStyle: 'time' }))).toBeNull();
    expect(topWorkingLoad(ex('c', []))).toBeNull();
  });

  it('names the lifts with nothing logged — the ones finishing will drop', () => {
    const hold = ex('plank', [set({ durationSec: 45 })], { logStyle: 'time', name: 'Plank' });
    const out = finishSummary(
      live([
        ex('bench', [set({ weight: 100, reps: 5 })], { name: 'Bench' }),
        // A load typed with no reps is not a logged set.
        ex('row', [set({ weight: 90 }), set({})], { name: 'Row' }),
        hold,
        ex('curl', [], { name: 'Curl' }),
      ]),
      [],
      NOW,
    );
    expect(out.unstarted).toEqual(['Row', 'Curl']);
  });

  it('picks the heaviest working set by e1RM as the top set, warm-ups and holds aside', () => {
    const out = finishSummary(
      live([
        ex('bench', [set({ kind: 'warmup', weight: 300, reps: 1 }), set({ weight: 100, reps: 10 })], { name: 'Bench' }),
        ex('squat', [set({ weight: 140, reps: 3 }), set({ weight: 120, reps: 5 })], { name: 'Squat' }),
        ex('plank', [set({ durationSec: 600 })], { logStyle: 'time', name: 'Plank' }),
      ]),
      [],
      NOW,
    );
    // 100×10 ≈ 133 e1RM; 140×3 = 154 — the squat wins, the 300 warm-up does not count.
    expect(out.topSet).toEqual({ exerciseId: 'squat', name: 'Squat', weight: 140, reps: 3 });
    expect(finishSummary(live([ex('bench', [set({ reps: 8 })])]), [], NOW).topSet).toBeNull();
  });

  it('compares volume over the lifts this session logged only (train-ux F4)', () => {
    const last = {
      ...session(4, [
        ex('bench', [set({ weight: 100, reps: 5 })]),
        ex('row', [set({ weight: 100, reps: 10 })]),
        ex('curl', [set({ weight: 30, reps: 10 })]),
      ]),
      templateId: 'push',
    };
    // Row and Curl not started: the comparison is Bench against Bench.
    const out = finishSummary(
      live([ex('bench', [set({ weight: 100, reps: 6 })]), ex('row', [set({})]), ex('curl', [])], { templateId: 'push' }),
      [last],
      NOW,
    );
    expect(out.previousVolume).toBe(500);
    expect(out.previousSameLiftsOnly).toBe(true);
    // Every lift logged again: the whole of last time, and no qualifier.
    const full = finishSummary(
      live(
        [
          ex('bench', [set({ weight: 100, reps: 5 })]),
          ex('row', [set({ weight: 100, reps: 10 })]),
          ex('curl', [set({ weight: 30, reps: 10 })]),
        ],
        { templateId: 'push' },
      ),
      [last],
      NOW,
    );
    expect(full.previousVolume).toBe(1800);
    expect(full.previousSameLiftsOnly).toBe(false);
  });

  // S25 Train-1: one set of three read "−66% volume vs last time" — a
  // partial lift against a full one. Only sets done both times compare.
  it('compares matched sets only when a lift was partial (S25 Train-1)', () => {
    const last = {
      ...session(4, [ex('bench', [set({ weight: 170, reps: 8 }), set({ weight: 170, reps: 8 }), set({ weight: 170, reps: 8 })])]),
      templateId: 'push',
    };
    const out = finishSummary(
      live([ex('bench', [set({ weight: 175, reps: 8 }), set({}), set({})])], { templateId: 'push' }),
      [last],
      NOW,
    );
    expect(out.matchedSets).toBe(1);
    expect(out.compareVolume).toBe(1400);
    expect(out.previousVolume).toBe(1360);
    expect(out.previousSameLiftsOnly).toBe(true);
    // The tile still says everything lifted.
    expect(out.volume).toBe(1400);
    // The one lift compared, so the sheet can name it (S25 r8 TRN-1).
    expect(out.comparedLifts).toEqual(['bench']);
  });

  it('names every lift with a matched set, in session order (S25 r8 TRN-1)', () => {
    const last = {
      ...session(4, [ex('row', [set({ weight: 100, reps: 8 })]), ex('bench', [set({ weight: 170, reps: 8 })]), ex('curl', [set({ weight: 30, reps: 8 })])]),
      templateId: 'push',
    };
    const out = finishSummary(
      live([ex('bench', [set({ weight: 175, reps: 8 })]), ex('row', [set({ weight: 100, reps: 8 })]), ex('curl', [set({})])], { templateId: 'push' }),
      [last],
      NOW,
    );
    expect(out.comparedLifts).toEqual(['bench', 'row']);
  });

  it('has nothing to compare when no set lines up (S25 Train-1)', () => {
    const last = { ...session(4, [ex('bench', [set({ weight: 170, reps: 8 })])]), templateId: 'push' };
    const out = finishSummary(live([ex('row', [set({ weight: 100, reps: 8 })])], { templateId: 'push' }), [last], NOW);
    expect(out.previousVolume).toBeNull();
    expect(out.matchedSets).toBe(0);
  });

  it('counts planned sets skipped in a started lift and typed sets never ticked (train-ux F9)', () => {
    const out = finishSummary(
      live([
        ex('bench', [set({ weight: 100, reps: 5, done: true }), set({ weight: 100, reps: 5 }), set({}), set({ weight: 100 })]),
        // Not started at all: reported as unstarted, not as skipped sets.
        ex('row', [set({}), set({})]),
      ]),
      [],
      NOW,
    );
    expect(out.untickedSets).toBe(1);
    expect(out.skippedSets).toBe(2);
    expect(out.unstarted).toEqual(['row']);
  });
});

describe('exerciseSeriesPoints', () => {
  it('is exerciseSeries with each point dated, dropping the same sessions', () => {
    const rows = [
      { date: 'd3', ex: ex('a', [set({ weight: 100, reps: 5 })]) },
      { date: 'd2', ex: ex('a', [set({ kind: 'warmup', weight: 45, reps: 10 })]) },
      { date: 'd1', ex: ex('a', [set({ weight: 90, reps: 5 })]) },
    ];
    const pts = exerciseSeriesPoints(rows, 'weight-reps');
    // Oldest first; the warm-up-only session drops out instead of plotting 0.
    expect(pts.map((p) => p.date)).toEqual(['d1', 'd3']);
    expect(pts.map((p) => p.value)).toEqual(exerciseSeries(rows.map((r) => r.ex), 'weight-reps'));
  });
});

describe('nextUnfinishedExercise', () => {
  const done = ex('done', [set({ weight: 100, reps: 5, done: true })]);
  const open = (id: string) => ex(id, [set()]);

  it('opens the next unfinished lift after the one just finished', () => {
    expect(nextUnfinishedExercise([done, done, open('c')], 0)).toBe(2);
  });

  it('wraps back to a lift skipped earlier', () => {
    expect(nextUnfinishedExercise([open('a'), done, done], 2)).toBe(0);
  });

  it('is null when every lift is done', () => {
    expect(nextUnfinishedExercise([done, done], 1)).toBeNull();
  });

  it('treats an exercise with no sets yet as the next thing to fill in', () => {
    expect(nextUnfinishedExercise([done, ex('empty', [])], 0)).toBe(1);
  });
});

describe('undoRemoval', () => {
  function live(exercises: SessionExercise[]): WorkoutSession {
    return { id: 's', status: 'active', date: new Date(NOW), exercises } as WorkoutSession;
  }

  it('puts an exercise back at its old index', () => {
    const s = live([ex('a', []), ex('c', [])]);
    const out = undoRemoval(s, { kind: 'exercise', index: 1, exercise: ex('b', []) });
    expect(out.exercises.map((e) => e.exerciseId)).toEqual(['a', 'b', 'c']);
  });

  it('clamps an index the list has since shrunk below', () => {
    const s = live([ex('a', [])]);
    const out = undoRemoval(s, { kind: 'exercise', index: 5, exercise: ex('b', []) });
    expect(out.exercises.map((e) => e.exerciseId)).toEqual(['a', 'b']);
  });

  it('puts a set back at its old position', () => {
    const s = live([ex('a', [set({ reps: 1 }), set({ reps: 3 })])]);
    const out = undoRemoval(s, { kind: 'set', exerciseIndex: 0, exerciseId: 'a', setIndex: 1, set: set({ reps: 2 }) });
    expect(out.exercises[0].sets.map((x) => x.reps)).toEqual([1, 2, 3]);
  });

  it('follows the exercise by id when it was moved in the meantime', () => {
    const s = live([ex('b', [set()]), ex('a', [set({ reps: 3 })])]);
    const out = undoRemoval(s, { kind: 'set', exerciseIndex: 0, exerciseId: 'a', setIndex: 0, set: set({ reps: 2 }) });
    expect(out.exercises[0].sets).toHaveLength(1);
    expect(out.exercises[1].sets.map((x) => x.reps)).toEqual([2, 3]);
  });

  it('re-forms the cluster a restored mini was cut from', () => {
    const s = live([ex('a', [set({ kind: 'activation', group: 1 }), set({ kind: 'mini', group: 1 })])]);
    const out = undoRemoval(s, { kind: 'set', exerciseIndex: 0, exerciseId: 'a', setIndex: 2, set: set({ kind: 'mini' }) });
    expect(out.exercises[0].sets.map((x) => x.group)).toEqual([1, 1, 1]);
  });

  it('returns the same session when the exercise is gone', () => {
    const s = live([ex('b', [])]);
    expect(undoRemoval(s, { kind: 'set', exerciseIndex: 0, exerciseId: 'a', setIndex: 0, set: set() })).toBe(s);
  });
});

describe('engineHistory — reads stop at the baseline marker', () => {
  const mk = (iso: string, reps: number) => ({
    status: 'completed' as const, date: new Date(iso), createdAt: new Date(iso), updatedAt: new Date(iso),
    exercises: [{ exerciseId: 'sp', name: 'Seated DB Shoulder Press', cues: [], sets: [{ kind: 'activation' as const, reps, weight: 70 }] }],
  });
  const sessions = [mk('2026-10-12T15:00:00', 9), mk('2026-10-05T15:00:00', 8), mk('2026-09-28T15:00:00', 7)];

  it('without a marker it is exerciseHistory', () => {
    expect(engineHistory(sessions, 'sp').map((e) => e.sets[0].reps)).toEqual([9, 8, 7]);
  });
  it('with one, only sessions on or after its day', () => {
    expect(engineHistory(sessions, 'sp', { baseline: { since: '2026-10-09' } }).map((e) => e.sets[0].reps)).toEqual([9]);
  });
});

describe('engineHistory — an excluded read is skipped, and nothing around it is cut', () => {
  const mk = (iso: string, reps: number) => ({
    status: 'completed' as const, date: new Date(iso), createdAt: new Date(iso), updatedAt: new Date(iso),
    exercises: [{ exerciseId: 'pu', name: 'Neutral-grip pull-up', cues: [], sets: [{ kind: 'activation' as const, reps, weight: 0 }] }],
  });
  // The owner's Pull Day: 10/14 is the one session the row ran first.
  const sessions = [mk('2026-10-14T07:22:00', 7), mk('2026-10-07T07:39:00', 12), mk('2026-09-30T08:09:00', 11)];
  const skip14 = { excludedReads: [{ date: '2026-10-14', reason: 'context changed: position 2026-10-14' }] };

  it('the newest read is the last same-position session', () => {
    expect(engineHistory(sessions, 'pu', skip14).map((e) => e.sets[0].reps)).toEqual([12, 11]);
  });
  it('with a baseline too, both apply', () => {
    expect(engineHistory(sessions, 'pu', { ...skip14, baseline: { since: '2026-10-01' } }).map((e) => e.sets[0].reps)).toEqual([12]);
  });
  it('engineSessions keeps order and drops only the excluded day', () => {
    expect(engineSessions(sessions, skip14).map((s) => s.date.getDate())).toEqual([7, 30]);
    expect(engineSessions(sessions, null)).toEqual(sessions);
  });
});

describe('prescriptionOf (S25 r4 TR-2 / TR-11)', () => {
  const working = (n: number, extra: Record<string, unknown> = {}) =>
    Array.from({ length: n }, () => ({ kind: 'working' as const, ...extra }));

  it('reads typed reps, one number or a range', () => {
    expect(prescriptionOf({ plannedSets: working(3, { reps: 8 }) })).toEqual({ sets: 3, reps: { min: 8, max: 8 } });
    expect(prescriptionOf({ plannedSets: working(3, { reps: 8, repsMax: 12 }) })).toEqual({ sets: 3, reps: { min: 8, max: 12 } });
  });

  it('falls back to the progression target the session offers', () => {
    expect(prescriptionOf({ plannedSets: working(2), progression: { targetReps: 12 } })).toEqual({ sets: 2, reps: { min: 12, max: 12 } });
  });

  it('reads a hold on a timed lift', () => {
    expect(prescriptionOf({ plannedSets: [{ kind: 'mobility', durationSec: 45 }, { kind: 'mobility', durationSec: 45 }], logStyle: 'time' }))
      .toEqual({ sets: 2, holdSec: 45 });
  });

  it('says nothing rather than pick one row', () => {
    expect(prescriptionOf({ plannedSets: working(3) })).toBeNull();
    expect(prescriptionOf({ plannedSets: [{ kind: 'working', reps: 8 }, { kind: 'working', reps: 10 }] })).toBeNull();
    expect(prescriptionOf({ plannedSets: [{ kind: 'warmup' }, ...working(2)], progression: { targetReps: 8 } })).toBeNull();
    expect(prescriptionOf({ plannedSets: [{ kind: 'activation', group: 1 }, { kind: 'mini', group: 1 }], progression: { targetReps: 12 } })).toBeNull();
    expect(prescriptionOf({ plannedSets: [] })).toBeNull();
  });
});
