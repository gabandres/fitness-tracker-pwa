/**
 * Owner data, 2026-12-14: Train fixes round 2, PART B
 * (`docs/audits/train-audit-2026-12-14.md` § Round 2).
 *
 *   A6  Template notes split: the program-history lines kept in `cues`
 *       ("Baseline pending — …", "Baseline: Sun 11/29 …", "Moved to LAST 9/4 …",
 *       "12/08: 35 × 10, 8 …", "45 lb from 12/13, v2.5 …") move, word for
 *       word, to the row's `systemNotes` (hidden by default, never in the
 *       runner). Coaching cues stay. Nothing is deleted. Only with `--a6`,
 *       AFTER the round-2 build or OTA is live: the editor before it carries
 *       no `systemNotes` (core `CARRIED_ROW_FIELDS`), so a template save in
 *       the old app would drop the moved lines.
 *   B1  Push DB Flat Press: checked, not written. The call is +5 to 30 on
 *       12/14's 25 × 13 @RIR 1, proven by 12/7's 30 × 10/10; no regression.
 *   B2  Push Rear delt DB flye: its `baseline` (2026-10-16, "context changed:
 *       v2.1") came with the row from Pull Day. Read through Push's own
 *       lineage it made 12/14 a "baseline set" session, so the call skipped
 *       the double-progression rule. It is removed (and recorded in
 *       `systemNotes`); the call is then the normal rule on 12/14's 15 × 13.
 *   B3  Push DB Lateral Raise: the drop step (10 lb, after the last cluster)
 *       is stored as a structured planned set already. Checked, not written.
 *   B4  Push OH extension: 2 clusters per side (L, R, L, R) stored already;
 *       the 12/14 history stays L1/R1/L2/R2. Checked, not written.
 *   B5  Refused if any row's load, rep target, exercise or set plan changes.
 *
 *   npx jiti scripts/owner-data-2026-12-14-train-round2.mts [--apply] [--a6]
 */
import { Timestamp, type DocumentSnapshot } from 'firebase-admin/firestore';
import { open } from './lib/user-data.mts';
import { engineCatalogOf, sessionCall } from '../packages/core/src/index.ts';
import type { TemplateExercise, WorkoutSession } from '../packages/core/src/workout.ts';

const EMAIL = 'gabrielandresbermudez@gmail.com';
const PUSH = 'Nx1bxeRuH6bMnGgX7Trv';
const PULL = 'aliWJBD2FND6mU9foLdC';
const LEG = 'quxwARQlCnItzpLJgcr4';

/** A6: the history lines, by row (template id → exercise id → line prefixes). */
const HISTORY: Record<string, Record<string, string[]>> = {
  [PUSH]: {
    'home-weighted-hollow-body-ext': ['Baseline pending'],
    'home-one-arm-oh-db-ext': ['Baseline pending'],
    BGyAEJU6i5nN6AjXRU1g: ['Moved to LAST 9/4'],
  },
  [PULL]: {
    'home-weighted-hollow-body-ext': ['Baseline pending'],
    'home-smith-calf-raise': ['45 lb from 12/13, v2.5'],
    jZWYnikrGcdRG1adHXJ0: ['Baseline pending'],
  },
  [LEG]: {
    vtSvqglnBZdM1f3qOJi4: ['12/08: 35 '],
    'home-smith-calf-raise': ['45 lb from 12/13, v2.5'],
    ngF9959fQPGTYUHXpigC: ['Baseline: Sun 11/29'],
    acs1BlQvTZdL97i5jXJv: ['Baseline: Sun 11/29'],
  },
};
const A6 = process.argv.includes('--a6');
const B2_NOTE = 'Baseline 2026-10-16 ("context changed: v2.1") came with this row from Pull Day; removed 2026-12-14 (train round 2, B2): 12/14 is the first Push read, read by the normal rule.';

const dates = (v: unknown): unknown => v instanceof Timestamp ? v.toDate()
  : Array.isArray(v) ? v.map(dates)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, dates(x)])) : v;

const s = await open('owner-data-2026-12-14-train-round2');
const user = await s.user(EMAIL);
const [profile, sesSnap, exSnap] = await Promise.all([user.get(), user.collection('workoutSessions').get(), user.collection('exercises').get()]);
const catalog = engineCatalogOf(exSnap.docs.map((d) => ({ id: d.id, ...(dates(d.data()) as object) })), profile.data() as { dumbbellHalfSteps?: boolean });
const completed = sesSnap.docs
  .map((d) => ({ id: d.id, ...(dates(d.data()) as Record<string, unknown>) }) as unknown as WorkoutSession & { timestamp: Date })
  .filter((x) => x.status === 'completed')
  .map((x) => ({ ...x, date: x.timestamp }))
  .sort((a, b) => b.date.getTime() - a.date.getTime());
const callOf = (row: TemplateExercise, templateId: string) =>
  sessionCall(row, completed, (catalog.find((e) => e.id === row.exerciseId) ?? null) as never, undefined, templateId).rec;
const day = (d?: Date) => d?.toISOString().slice(0, 10);

/** B5: what must not move — load, rep target, exercise, the set plan. */
const fixed = (rs: TemplateExercise[]) => JSON.stringify(rs.map((r) => [
  r.exerciseId, r.name, r.targetLoad ?? null, r.sideLoads ?? null, r.progression ?? null, r.plannedSets, r.supersetGroup ?? null,
]));

for (const id of [PUSH, PULL, LEG]) {
  const snap: DocumentSnapshot = await user.collection('workoutTemplates').doc(id).get();
  if (!snap.exists) { s.problem(`template ${id} not found`); continue; }
  const name = snap.get('name') as string;
  if (snap.get('archivedAt')) s.problem(`${name} is archived`);
  const stored = snap.get('exercises') as TemplateExercise[];
  const rows: TemplateExercise[] = JSON.parse(JSON.stringify(stored));
  const lines: string[] = [];

  // A6 — history lines out of `cues`, into `systemNotes`, word for word.
  for (const [exId, prefixes] of Object.entries(A6 ? HISTORY[id] : {})) {
    const i = rows.findIndex((r) => r.exerciseId === exId);
    if (i < 0) { s.problem(`${name}: no row ${exId}`); continue; }
    const r = rows[i];
    for (const p of prefixes) {
      const cue = (r.cues ?? []).find((c) => c.startsWith(p));
      if (cue == null) {
        if (!(r.systemNotes ?? []).some((c) => c.startsWith(p))) s.problem(`${name} ${r.name}: no cue or system note starting "${p}"`);
        continue;
      }
      r.cues = (r.cues ?? []).filter((c) => c !== cue);
      r.systemNotes = [...(r.systemNotes ?? []), cue];
      lines.push(`${r.name}: cue → systemNotes "${cue.slice(0, 48)}…"`);
    }
  }

  if (id === PUSH) {
    // B2 — the rear delt's carried-over baseline.
    const i = rows.findIndex((r) => r.name === 'Rear delt DB flye');
    const rd = rows[i];
    if (!rd) s.problem('Push: no Rear delt DB flye row');
    else if (rd.baseline) {
      if (rd.baseline.since !== '2026-10-16') s.problem(`Push rear delt baseline since ${rd.baseline.since}, expected 2026-10-16`);
      delete rd.baseline;
      rd.systemNotes = [...(rd.systemNotes ?? []), B2_NOTE];
      lines.push('Rear delt DB flye: baseline 2026-10-16 removed (recorded in systemNotes)');
    }
    if (rd) {
      const c = callOf(rd, id);
      if (c.action !== 'hold' || c.load !== 15 || c.reason.kind !== 'below-max' || day(c.basis?.date) !== '2026-12-14' || c.basis?.fromTemplate)
        s.problem(`B2 rear delt call ${c.action} ${c.load} ${c.reason.kind} read ${day(c.basis?.date)} ${c.basis?.fromTemplate ?? ''}`);
      else s.note(`B2 Push rear delt: hold 15, target ≥ ${c.targetReps} (double progression on 12/14's 15 × ${c.basis?.reps.join('/')}; range top 15)`);
    }
    // B1 — checked.
    const flat = rows.find((r) => r.name === 'DB Flat Press');
    const fc = flat && callOf(flat, id);
    if (!fc || fc.load !== 30 || fc.reason.kind !== 'increase' || day(fc.basis?.date) !== '2026-12-14' || day(fc.basis?.provenAt?.date) !== '2026-12-07')
      s.problem(`B1 flat press call ${fc?.action} ${fc?.load} ${fc?.reason.kind}`);
    else s.note(`B1 Push flat press: 30 — 12/14 ${fc.basis!.load} × ${fc.basis!.reps.join('/')} @RIR ${fc.basis!.rir}, proven 12/7 ${fc.basis!.provenAt!.load} × ${fc.basis!.provenAt!.reps.join('/')}`);
    // B3 / B4 — checked.
    const lat = rows.find((r) => r.name === 'DB Lateral Raise');
    const kinds = (lat?.plannedSets ?? []).map((p) => p.kind);
    const drop = lat?.plannedSets.find((p) => p.kind === 'drop');
    if (drop?.weight !== 10 || kinds[kinds.length - 1] !== 'drop') s.problem(`B3 lateral raise drop ${drop?.weight}, plan ${kinds.join(',')}`);
    else s.note(`B3 Push lateral raise: ${kinds.join(', ')} — drop 10 lb after the last cluster`);
    const oh = rows.find((r) => r.name.startsWith('One-arm Overhead DB Extension'));
    const sides = (oh?.plannedSets ?? []).filter((p) => p.kind === 'activation').map((p) => p.label).join('');
    if (sides !== 'LRLR') s.problem(`B4 OH extension sides ${sides}`);
    else s.note('B4 Push OH extension: L, R, L, R — 2 rounds × L+R');
  }

  if (fixed(rows) !== fixed(JSON.parse(JSON.stringify(stored)))) s.problem(`${name}: a load, rep target, exercise or set plan would change`);
  if (lines.length) s.update(snap, { exercises: JSON.parse(JSON.stringify(rows)) }, `UPDATE ${name} (${id}):\n      ${lines.join('\n      ')}`);
}

await s.run();
