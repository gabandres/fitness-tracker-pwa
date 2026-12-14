/**
 * Owner data, 2026-12-14: Train audit PART C, v2.5 superset order and the
 * flat-press call (`docs/audits/train-audit-2026-12-14.md`).
 *
 *   C1  `roundAlign: 'end'` on the LEADER row of three supersets, through
 *       core `normalizeSupersets` (the editor's save path). The member with
 *       fewer clusters then runs in the LAST round:
 *         Push C  r1 OH ext (L, R) → lateral · r2 OH ext (L, R) → lateral (+ drop at 10) → skull
 *         Pull C  r1 incline curl → rear delt flye · r2 curl → flye → hammer curl
 *         Pull D  r1 lateral · r2 leg extension → lateral → seated leg curl
 *       Push B is left as stored (absent = start: r1 incline → flye, r2 incline).
 *       Refused unless core `supersetFlow` gives exactly those orders.
 *   C2  OH extension: already 2 clusters per side (planned L, R, L, R); the
 *       12/14 session is left as logged (L 9 / R 9 / L 4 / R 6). Checked, not written.
 *   C3  Push lateral raise: the drop step is already a structured planned set
 *       (`kind: 'drop'`, 10 lb). Checked, not written.
 *   C4  Push DB Flat Press: `targetLoad` stays 30; one `loadLog` entry
 *       25 → 30, `by: 'prompt'`, reason "25 × 13 @RIR 1 exceeded range → +5".
 *       No other load changes.
 *
 * Templates are edited in place (ids unchanged), every other row and field
 * as stored. Dry run by default; `--apply` writes. A second run prints
 * "Nothing to do".
 *   npx jiti scripts/owner-data-2026-12-14-train-v2-5-order.mts [--apply]
 */
import type { DocumentSnapshot } from 'firebase-admin/firestore';
import { open } from './lib/user-data.mts';
import { normalizeSupersets, supersetFlow } from '../packages/core/src/superset.ts';
import type { TemplateExercise } from '../packages/core/src/workout.ts';

const EMAIL = 'gabrielandresbermudez@gmail.com';
const PUSH = 'Nx1bxeRuH6bMnGgX7Trv';
const PULL = 'aliWJBD2FND6mU9foLdC';
const FLAT_REASON = 'Owner, 2026-12-14: 25 × 13 @RIR 1 exceeded range → +5 (next Push: 30)';

/** Block → the leader's name and the order the block must run in. */
const BLOCKS: Record<string, { group: string; leader: string; align: 'start' | 'end'; order: string[] }[]> = {
  [PUSH]: [
    { group: 'B', leader: 'Incline Dumbbell Press', align: 'start', order: ['r1 Incline Dumbbell Press', 'r1 Rear delt DB flye', 'r2 Incline Dumbbell Press'] },
    { group: 'C', leader: 'One-arm Overhead DB Extension', align: 'end', order: [
      'r1 One-arm Overhead DB Extension L', 'r1 One-arm Overhead DB Extension R', 'r1 DB Lateral Raise',
      'r2 One-arm Overhead DB Extension L', 'r2 One-arm Overhead DB Extension R', 'r2 DB Lateral Raise +drop', 'r2 Skull Crusher',
    ] },
  ],
  [PULL]: [
    { group: 'C', leader: 'Incline DB Curl', align: 'end', order: ['r1 Incline DB Curl', 'r1 Rear delt DB flye', 'r2 Incline DB Curl', 'r2 Rear delt DB flye', 'r2 DB hammer curl'] },
    { group: 'D', leader: 'Leg Extensions', align: 'end', order: ['r1 DB Lateral Raise', 'r2 Leg Extensions', 'r2 DB Lateral Raise', 'r2 Seated Leg Curl'] },
  ],
};

const s = await open('owner-data-2026-12-14-train-v2-5-order');
const user = await s.user(EMAIL);

/** "r1 Name L" per unit of one block, as a started session runs it. */
function blockOrder(rows: TemplateExercise[], group: string): string[] {
  const flowRows = rows.map((r) => ({ ...r, sets: r.plannedSets }));
  const short = (n: string) => n.replace(/ \(.*$/, '').replace(/ 45°$/, '').trim();
  return supersetFlow(flowRows)
    .filter((u) => rows[u.exerciseIndex].supersetGroup === group)
    .map((u) => {
      const r = rows[u.exerciseIndex];
      const label = u.setIndices.map((i) => r.plannedSets[i]?.label).find(Boolean);
      const drop = u.setIndices.some((i) => r.plannedSets[i]?.kind === 'drop');
      return `r${u.round + 1} ${short(r.name)}${label ? ` ${label}` : ''}${drop ? ' +drop' : ''}`;
    });
}

for (const id of [PUSH, PULL]) {
  const snap: DocumentSnapshot = await user.collection('workoutTemplates').doc(id).get();
  if (!snap.exists) { s.problem(`template ${id} not found`); continue; }
  const name = snap.get('name') as string;
  if (snap.get('templateVersion') !== 'v2.5') s.problem(`${name}: templateVersion ${snap.get('templateVersion')}, expected v2.5`);
  const stored = snap.get('exercises') as TemplateExercise[];
  let rows: TemplateExercise[] = JSON.parse(JSON.stringify(stored));
  const lines: string[] = [];

  for (const b of BLOCKS[id]) {
    const members = rows.map((r, i) => ({ r, i })).filter(({ r }) => r.supersetGroup === b.group).sort((a, c) => (a.r.pairPosition ?? 1) - (c.r.pairPosition ?? 1));
    const lead = members[0];
    if (!lead || !lead.r.name.startsWith(b.leader)) { s.problem(`${name} block ${b.group}: leader is "${lead?.r.name}", expected "${b.leader}"`); continue; }
    const has = members.find(({ r }) => r.roundAlign)?.r.roundAlign ?? 'start';
    if (has !== b.align) {
      rows = rows.map((r, i) => (i === lead.i ? { ...r, ...(b.align === 'end' ? { roundAlign: 'end' as const } : {}) } : r));
      if (b.align === 'start') delete (rows[lead.i] as { roundAlign?: string }).roundAlign;
      lines.push(`block ${b.group} roundAlign ${has} → ${b.align} (leader ${lead.r.name})`);
    }
  }
  rows = normalizeSupersets(rows);

  // C4 — Push flat press: the load stays 30; its reason is recorded once.
  if (id === PUSH) {
    const i = rows.findIndex((r) => r.name === 'DB Flat Press');
    const flat = rows[i];
    if (!flat) s.problem('Push: no DB Flat Press row');
    else if (flat.targetLoad !== 30) s.problem(`Push DB Flat Press targetLoad ${flat.targetLoad}, expected 30 (no other load is changed)`);
    else if (!(flat.loadLog ?? []).some((c) => c.reason === FLAT_REASON)) {
      rows[i] = { ...flat, loadLog: [...(flat.loadLog ?? []), { at: new Date().toISOString(), from: 25, to: 30, by: 'prompt', reason: FLAT_REASON }] };
      lines.push(`DB Flat Press load 30 kept; loadLog + "${FLAT_REASON}"`);
    }
    // C2 / C3 checks: stored as asked already.
    const oh = rows.find((r) => r.name.startsWith('One-arm Overhead DB Extension'));
    const ohSides = (oh?.plannedSets ?? []).filter((p) => p.kind === 'activation').map((p) => p.label).join('');
    if (ohSides !== 'LRLR') s.problem(`Push OH extension planned sides "${ohSides}", expected LRLR (2 clusters per side)`);
    else s.note('C2 Push OH extension: 2 clusters per side stored (L, R, L, R) — left as is');
    const drop = rows.find((r) => r.name === 'DB Lateral Raise')?.plannedSets.find((p) => p.kind === 'drop');
    if (drop?.weight !== 10) s.problem(`Push lateral raise drop step weight ${drop?.weight}, expected 10`);
    else s.note('C3 Push lateral raise: structured drop step at 10 lb stored — left as is');
  }

  // Guard: core's flow gives exactly the asked order, for every block.
  for (const b of BLOCKS[id]) {
    const got = blockOrder(rows, b.group);
    if (JSON.stringify(got) !== JSON.stringify(b.order)) s.problem(`${name} block ${b.group} order:\n      got  ${got.join(' · ')}\n      want ${b.order.join(' · ')}`);
    else s.note(`${name} block ${b.group}: ${got.join(' · ')}`);
  }
  // Only the leaders' roundAlign and the flat press log may differ from what is stored.
  const strip = (rs: TemplateExercise[]) => JSON.stringify(rs.map(({ roundAlign: _a, loadLog: _l, ...r }) => r));
  if (strip(rows) !== strip(JSON.parse(JSON.stringify(stored)))) s.problem(`${name}: normalizeSupersets changed more than roundAlign`);

  if (lines.length) s.update(snap, { exercises: JSON.parse(JSON.stringify(rows)) }, `UPDATE ${name} (${id}): ${lines.join('; ')}`);
}

await s.run();
