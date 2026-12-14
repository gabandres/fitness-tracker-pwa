import { describe, expect, it } from 'vitest';
import {
  groupRoundAlign,
  normalizeSupersets,
  restAfterSetInFlow,
  snapshotSupersets,
  supersetFlow,
  unpair,
  type SupersetFields,
} from './superset';
import type { RestSeconds } from './rest-after-set';
import type { SetKind } from './workout';

/**
 * `roundAlign` (Program v2.5, owner 2026-12-14): where a superset member with
 * FEWER clusters runs. Absent = 'start' (first rounds, every group before
 * this); 'end' = the last rounds. Fixtures are the owner's real v2.5 blocks.
 */
type K = SetKind;
type S = { kind: K; label?: string; weight?: number };
const myo = (clusters: number, extra: S[] = []): S[] => [
  ...Array.from({ length: clusters }, () => [{ kind: 'activation' as K }, { kind: 'mini' as K }, { kind: 'mini' as K }]).flat(),
  ...extra,
];
/** L then R per round, `perSide` clusters per side (One-arm OH extension). */
const sides = (perSide: number): S[] =>
  Array.from({ length: perSide }, () => (['L', 'R'] as const).flatMap((label) => [
    { kind: 'activation' as K, label }, { kind: 'mini' as K, label }, { kind: 'mini' as K, label },
  ])).flat();
const row = (id: string, sets: S[], s: SupersetFields & { sideSwitchSec?: number } = {}) => ({ exerciseId: id, name: id, sets, ...s });
const REST: RestSeconds = { mini: 10, cluster: 90, afterExercise: 60 };
const restFor = () => REST;
const order = (rows: ReturnType<typeof row>[]) =>
  supersetFlow(rows).map((s) => `r${s.round + 1} ${rows[s.exerciseIndex].exerciseId}${rows[s.exerciseIndex].sets[s.setIndices.find((i) => rows[s.exerciseIndex].sets[i].label) ?? -1]?.label ?? ''}`);

// Push v2.5 block C: OH ext 2 per side (L+R in a round), lateral 2 + drop at 10, skull 1.
const pushC = (align?: 'start' | 'end') => [
  row('ohExt', sides(2), { supersetGroup: 'C', pairPosition: 1, transitionRestSec: 30, roundRestSec: 30, sideSwitchSec: 0, ...(align ? { roundAlign: align } : {}) }),
  row('lateral', myo(2, [{ kind: 'drop', weight: 10 }]), { supersetGroup: 'C', pairPosition: 2 }),
  row('skull', myo(1), { supersetGroup: 'C', pairPosition: 3 }),
];

describe('roundAlign — fewer clusters in the LAST rounds', () => {
  it('Push C, end: r1 OH ext (L, R) → lateral; r2 OH ext (L, R) → lateral (+ drop) → skull', () => {
    expect(order(pushC('end'))).toEqual([
      'r1 ohExtL', 'r1 ohExtR', 'r1 lateral',
      'r2 ohExtL', 'r2 ohExtR', 'r2 lateral', 'r2 skull',
    ]);
    // The drop set rides in lateral's LAST unit, so it is in round 2.
    const flow = supersetFlow(pushC('end'));
    const lateral2 = flow.find((s) => s.exerciseIndex === 1 && s.round === 1)!;
    expect(lateral2.setIndices).toContain(6);
  });

  it('absent = start (every group before 2026-12-14, Push B): the shorter member runs in round 1', () => {
    expect(order(pushC())).toEqual([
      'r1 ohExtL', 'r1 ohExtR', 'r1 lateral', 'r1 skull',
      'r2 ohExtL', 'r2 ohExtR', 'r2 lateral',
    ]);
    const pushB = [
      row('incline', myo(2), { supersetGroup: 'B', pairPosition: 1 }),
      row('flye', myo(1), { supersetGroup: 'B', pairPosition: 2 }),
    ];
    expect(order(pushB)).toEqual(['r1 incline', 'r1 flye', 'r2 incline']);
  });

  it('Pull C, end: r1 curl → flye; r2 curl → flye → hammer', () => {
    const pullC = [
      row('curl', myo(2), { supersetGroup: 'C', pairPosition: 1, roundAlign: 'end' }),
      row('flye', myo(2), { supersetGroup: 'C', pairPosition: 2 }),
      row('hammer', myo(1), { supersetGroup: 'C', pairPosition: 3 }),
    ];
    expect(order(pullC)).toEqual(['r1 curl', 'r1 flye', 'r2 curl', 'r2 flye', 'r2 hammer']);
  });

  it('Pull D, end: r1 lateral alone; r2 leg extension → lateral → leg curl', () => {
    const pullD = [
      row('legExt', myo(1), { supersetGroup: 'D', pairPosition: 1, transitionRestSec: 15, roundRestSec: 60, roundAlign: 'end' }),
      row('lateral', myo(2), { supersetGroup: 'D', pairPosition: 2 }),
      row('legCurl', myo(1), { supersetGroup: 'D', pairPosition: 3 }),
    ];
    expect(order(pullD)).toEqual(['r1 lateral', 'r2 legExt', 'r2 lateral', 'r2 legCurl']);
    // Timers: round 1 (lateral alone) ends on the ROUND rest into round 2,
    // switches inside round 2, and the block's last member hands over on the
    // after-exercise rest — no double-counted rest anywhere.
    expect(restAfterSetInFlow(pullD, 1, 2, restFor)).toMatchObject({ kind: 'round', seconds: 60, round: { n: 2, total: 2 }, next: { exerciseIndex: 0, setIndex: 0 } });
    expect(restAfterSetInFlow(pullD, 0, 2, restFor)).toMatchObject({ kind: 'transition', seconds: 15, next: { exerciseIndex: 1, setIndex: 3 } });
    expect(restAfterSetInFlow(pullD, 1, 5, restFor)).toMatchObject({ kind: 'transition', seconds: 15, next: { exerciseIndex: 2, setIndex: 0 } });
    expect(restAfterSetInFlow(pullD, 2, 2, restFor)).toMatchObject({ kind: 'after-exercise', seconds: 60 });
  });

  it('Push C, end: L → R inside a round on the side switch (0 s), then on to the lateral raise', () => {
    const rows = pushC('end');
    expect(restAfterSetInFlow(rows, 0, 2, restFor)).toMatchObject({ kind: 'transition', seconds: 0, next: { exerciseIndex: 0, setIndex: 3 } });
    expect(restAfterSetInFlow(rows, 0, 5, restFor)).toMatchObject({ kind: 'transition', seconds: 30, next: { exerciseIndex: 1, setIndex: 0 } });
    // End of round 1 (lateral cluster 1) → round 2 on the round rest.
    expect(restAfterSetInFlow(rows, 1, 2, restFor)).toMatchObject({ kind: 'round', seconds: 30, round: { n: 2, total: 2 }, next: { exerciseIndex: 0, setIndex: 6 } });
    // Lateral's last unit ends with the drop set (index 6) → skull.
    expect(restAfterSetInFlow(rows, 1, 6, restFor)).toMatchObject({ kind: 'transition', next: { exerciseIndex: 2, setIndex: 0 } });
  });
});

describe('roundAlign is kept by every superset writer', () => {
  it('normalize keeps it on the leader only; snapshot puts it on every member', () => {
    const rows = normalizeSupersets(pushC('end'));
    expect(rows.map((r) => r.roundAlign)).toEqual(['end', undefined, undefined]);
    expect(snapshotSupersets(rows).map((s) => s.roundAlign)).toEqual(['end', 'end', 'end']);
    // 'start' is never written: absence is the default.
    expect(snapshotSupersets(normalizeSupersets(pushC())).map((s) => s.roundAlign)).toEqual([undefined, undefined, undefined]);
  });

  it('the group keeps its alignment when the leader leaves it', () => {
    const rows = unpair(normalizeSupersets(pushC('end')), 0);
    expect(rows[0].roundAlign).toBeUndefined();
    expect(groupRoundAlign(rows, rows[1].supersetGroup!)).toBe('end');
  });

  it('a row taken out of every group loses it', () => {
    const rows = normalizeSupersets([row('solo', myo(2), { supersetGroup: 'A', pairPosition: 1, roundAlign: 'end' })]);
    expect(rows[0].roundAlign).toBeUndefined();
  });
});

import { SUPERSET_KEYS, supersetOf, withoutSuperset } from './superset';

describe('the superset half of a row: one key list (architecture review 2026-12-14)', () => {
  const full = { exerciseId: 'x', supersetGroup: 'C', pairPosition: 1 as const, transitionRestSec: 30, roundRestSec: 30, roundAlign: 'end' as const };
  it('supersetOf picks every superset key and nothing else; withoutSuperset drops exactly those', () => {
    expect(Object.keys(supersetOf(full)).sort()).toEqual([...SUPERSET_KEYS].sort());
    expect(withoutSuperset(full)).toEqual({ exerciseId: 'x' });
    expect({ ...withoutSuperset(full), ...supersetOf(full) }).toEqual(full);
  });
  it('never writes an undefined, and leaves a straight row as the same object', () => {
    expect(supersetOf({ supersetGroup: 'A', pairPosition: undefined })).toEqual({ supersetGroup: 'A' });
    const straight: { exerciseId: string } & SupersetFields = { exerciseId: 'y' };
    expect(withoutSuperset(straight)).toBe(straight);
  });
});

import { undoMoveRows } from './superset';

describe('undo a move keeps the round alignment', () => {
  it('a moved Push C leader gets roundAlign back on Undo', () => {
    const before = [
      { exerciseId: 'oh', supersetGroup: 'C', pairPosition: 1 as const, roundRestSec: 30, roundAlign: 'end' as const, sets: [] },
      { exerciseId: 'lat', supersetGroup: 'C', pairPosition: 2 as const, sets: [] },
    ];
    const now = [{ ...before[1], supersetGroup: 'C', pairPosition: 1 as const }, { exerciseId: 'oh', supersetGroup: 'C', pairPosition: 2 as const, sets: before[0].sets }];
    expect(undoMoveRows(before, now)[0]).toMatchObject({ exerciseId: 'oh', roundAlign: 'end', roundRestSec: 30 });
  });
});
