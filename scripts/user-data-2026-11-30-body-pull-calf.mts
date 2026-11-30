/**
 * User data, requested 2026-11-30 (America/Puerto_Rico): the owner's 11/30
 * weigh-in and tape, the Pull Day session (typo, note, flag), the calf swap to
 * a Single-leg Smith calf raise on Leg/Pull/Push, the next Pull and Leg loads;
 * stph's 11/30 breakfast corrected to ¾ of the shake.
 *
 * What the read found (2026-11-30, user-state + a read of the session,
 * templates, catalog, measurements, home plan):
 *
 *   Weight       dailyWeights/2026-11-30 absent → 151.6.
 *   Tape         measurements: 10/30 waist 31.25 · neck 14.5; 11/26 31.5 · 14.5.
 *                11/30 → waist 31.3 · neck 14.5 · chest 37.0 + note (≤ 300).
 *                Navy % is the app's own calculation from waist/neck/height:
 *                not stored (bodyFatPct is for DXA/other only, ADR-0043).
 *                "Chest minus waist" on the Body screen is a code change, not
 *                data: the value goes in the note only.
 *   Meals        owner 09:45 oats + apple 539/61 and the Quick add rename are
 *                already stored (f4fa54abd) → checked, not written.
 *                stph 09:45 row [mNfZwCjXAX1rb8txioYm] 561/48 (yesterday's
 *                request) → corrected in place to the ¾-shake label, 506/40.
 *                stph has no shake Quick add (presets and My Foods searched) and
 *                a Quick add has no note field → item 20 not written.
 *   Session      kTcoMewaeRKpnynqwMo7 Pull Day v2.4, 54 min, completed. Incline
 *                curl mini 2 = 23 → 3 · sessionNote · "Post-leg-day; lower reps
 *                expected." off the session's leg ext, leg curl and calf cues
 *                (and off the Pull template rows, where it was put for 11/30).
 *   Calf swap    catalog + `home-single-leg-smith-calf-raise`; the DB calf row
 *                (m5E72J63gVXltnQ0zC8f) becomes the Smith row on Leg, Pull, Push:
 *                35 lb, L then R, 1 cluster each, RIR 0, + weight at 15. Same
 *                place on Pull (E, next row) and Push (B2); on Leg it moves out
 *                of superset D to directly after the Smith squat. The DB lift
 *                and its history stay in the catalog; a new exerciseId is its own
 *                history, so nothing is compared.
 *   Pull next    the engine already moved the chest-supported row 40 → 45 and
 *                leg ext 90 → 100 at 13:20. Machine row 110 → 115 cluster 1,
 *                110 cluster 2 (per-set weight) · pulldown 90 → 95 · hammer
 *                20 → 25 · leg ext 100 → 110 · leg curl 100 → 110.
 *   Leg 12/07    leg ext 100 → 110 · leg curl 110 and row 45 already.
 *   Calendar     the 12/01–12/06 notes, both Travel Push Days, Leg 12/07: as asked
 *                → checked, not written.
 *
 * No targets, no steps (ADR-0024). Dry run unless `--apply`; a re-run plans
 * nothing.
 *
 *   npx jiti scripts/user-data-2026-11-30-body-pull-calf.mts [--apply]
 */
import { Timestamp, type DocumentReference } from 'firebase-admin/firestore';
import type { PlannedSet, SessionExercise, TemplateExercise } from '../packages/core/src/workout.ts';
import { toExerciseDoc, toMeasurementDoc } from '../packages/core/src/index.ts';
import { CODEC, at, hm, open } from './lib/user-data.mts';

const s = await open('user-data-2026-11-30-body-pull-calf');
const owner = await s.user('gabrielandresbermudez@gmail.com');
const stph = await s.user('stph.ctllo@gmail.com');
const now = new Date();
const stamp = now.toISOString();
const DAY = '2026-11-30';

const LEG = 'quxwARQlCnItzpLJgcr4';
const PULL = 'aliWJBD2FND6mU9foLdC';
const PUSH = 'Nx1bxeRuH6bMnGgX7Trv';
const SESSION = 'kTcoMewaeRKpnynqwMo7';
const EX = {
  smith: 'eKW1qiIDpvfnSECIxSUn', calf: 'm5E72J63gVXltnQ0zC8f', legExt: 'hXvPQM7Dv6YvScYW7h2l', curl: 'jZWYnikrGcdRG1adHXJ0', row: 'acs1BlQvTZdL97i5jXJv',
  machineRow: '9x3b6rmxlxJyWWSMat3w', pulldown: 'oxOuktVhb6Ghgg7hGkCk', hammer: 'LvVitCaOS23MmPTKodlk', incline: 'MVC1wLKBkRz7XYyKp79e', pullup: 'GOGOcWJNC9q9aBmN3ENq',
  rearDelt: 'v2uqmVt1K4fJd0d6t4De', lateral: 'BGyAEJU6i5nN6AjXRU1g', hollow: 'home-weighted-hollow-body-ext',
};
const SMITH_CALF = 'home-single-leg-smith-calf-raise';
const SMITH_CALF_NAME = 'Single-leg Smith calf raise';

type Row = TemplateExercise & Record<string, unknown>;
const json = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const stable = (v: unknown): string => {
  if (v instanceof Timestamp) return JSON.stringify(v.toMillis());
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).filter((k) => (v as Record<string, unknown>)[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join(',')}}`;
  return JSON.stringify(v);
};
const addCue = (cues: string[] | undefined, cue: string): string[] => ((cues ?? []).includes(cue) ? [...(cues ?? [])] : [...(cues ?? []), cue]);
const dropCue = (cues: string[] | undefined, cue: string): string[] => (cues ?? []).filter((c) => c !== cue);
const swapCue = (cues: string[] | undefined, from: string, to: string): string[] => {
  const list = cues ?? [];
  if (list.includes(to)) return list.filter((c) => c !== from);
  return list.includes(from) ? list.map((c) => (c === from ? to : c)) : [...list, to];
};
const withLoad = (r: Row, to: number, reason: string): Row =>
  r.targetLoad === to ? r : { ...r, targetLoad: to, loadLog: [...(r.loadLog ?? []), { at: stamp, ...(r.targetLoad != null ? { from: r.targetLoad } : {}), to, by: 'prompt', reason }] } as Row;
const touched = (next: Row[], was: Row[]) => next.map((r) => {
  const old = was.find((w) => w.exerciseId === r.exerciseId);
  return old && stable(old) === stable(r) ? old : { ...r, lastModifiedAt: stamp, lastModifiedBy: 'prompt' };
});
const WHY = (what: string) => `Owner, ${DAY}: ${what}`;
const dayRows = async (user: DocumentReference, day: string) => (await user.collection('dailyLogs')
  .where('timestamp', '>=', Timestamp.fromDate(at(day, '00:00')))
  .where('timestamp', '<', Timestamp.fromDate(new Date(at(day, '00:00').getTime() + 86_400_000)))
  .orderBy('timestamp').get()).docs;

// ═══ Body ═══
const w = await owner.collection('dailyWeights').doc(DAY).get();
if (!w.exists) s.set(w.ref, { weight: 151.6 }, `dailyWeights/${DAY} 151.6 lb`);
else if (w.get('weight') !== 151.6) s.problem(`dailyWeights/${DAY} is ${w.get('weight')}, the request says 151.6`);

const TAPE = { waist: 31.3, neck: 14.5, chest: 37 };
const TAPE_NOTE = 'Waist 31.25 / 31.375 (2 readings). Chest: first reading, baseline. Chest − waist 5.7 in. Back to the 10/30 pre-trip waist (31.25). The 11/26 reading of 31.5 was water and gut contents. Photos taken: front, three-quarter, back. Next full check after the 12/1–12/6 trip.';
if (TAPE_NOTE.length > 300) throw new Error(`tape note is ${TAPE_NOTE.length} chars (max 300)`);
const tapes = (await owner.collection('measurements')
  .where('timestamp', '>=', Timestamp.fromDate(at(DAY, '00:00')))
  .where('timestamp', '<', Timestamp.fromDate(new Date(at(DAY, '00:00').getTime() + 86_400_000))).get()).docs;
if (tapes.length > 1) s.problem(`${tapes.length} measurements on ${DAY}`);
else if (!tapes[0]) s.set(owner.collection('measurements').doc(), { ...toMeasurementDoc(TAPE, CODEC, at(DAY, '08:00')), note: TAPE_NOTE }, `measurement ${DAY} 08:00 waist 31.3 · neck 14.5 · chest 37.0 + note`);
else if (tapes[0].get('waist') !== TAPE.waist || tapes[0].get('neck') !== TAPE.neck || tapes[0].get('chest') !== TAPE.chest || tapes[0].get('note') !== TAPE_NOTE) s.problem(`measurement ${tapes[0].id} on ${DAY} is ${JSON.stringify(tapes[0].data())}`);

// ═══ Meals ═══
const oats = (await dayRows(owner, DAY)).filter((d) => d.get('mealLabel') === 'High-protein overnight oats + apple');
if (oats.length !== 1 || oats[0].get('calories') !== 539 || oats[0].get('protein') !== 61) s.problem('owner: 11/30 oats row is not the one stored by f4fa54abd');
const QA = 'High-protein overnight oats, 2 scoops pea (½ c milk, no added water, berries added in the morning)';
const qa = (await owner.collection('presets').where('name', '==', QA).get()).docs;
if (qa.length !== 1 || qa[0].get('calories') !== 515 || qa[0].get('protein') !== 61) s.problem('owner: the oats Quick add is not the one stored by f4fa54abd');

const STPH = {
  id: 'mNfZwCjXAX1rb8txioYm', label: 'Cottage-pea shake (¾) + 2 eggs + bread + apple', kcal: 506, protein: 40,
  note: 'Estimated. Shake as made 220/31: ½ c cottage cheese 90/13 · 1 scoop pea protein 70/15 · ¼ c mango kefir 35/2.5 · handful frozen spinach 5/0.5 · 4 cherries 20/0. She drank ¾ of it → 165/23. Plus 2 eggs 140/12 · 1 slice artisan bread ~50 g (estimated from photo) 130/5 · ¾ apple 71/0.',
};
const stphRows = await dayRows(stph, DAY);
const sr = stphRows.find((d) => d.id === STPH.id);
if (stphRows.length !== 1 || !sr) s.problem(`stph: ${DAY} rows are ${stphRows.map((d) => `"${d.get('mealLabel')}" [${d.id}]`).join(', ')}`);
else if (sr.get('mealLabel') !== STPH.label || sr.get('calories') !== STPH.kcal || sr.get('protein') !== STPH.protein || sr.get('note') !== STPH.note) {
  if (![561, STPH.kcal].includes(sr.get('calories'))) s.problem(`stph: row ${STPH.id} is ${sr.get('calories')}/${sr.get('protein')}`);
  else s.update(sr, { mealLabel: STPH.label, calories: STPH.kcal, protein: STPH.protein, note: STPH.note }, `stph: FIX ${STPH.id} "${sr.get('mealLabel')}" ${sr.get('calories')}/${sr.get('protein')} → "${STPH.label}" 506/40 + note (09:45 kept)`);
}
s.markDay(await stph.collection('dailyLogged').doc(DAY).get(), null);
s.markDay(await owner.collection('dailyLogged').doc(DAY).get(), null);

// ═══ Session ═══
const POST_LEG = 'Post-leg-day; lower reps expected.';
const SESSION_NOTE = 'Third Pull Day on v2.4, done the morning after Leg Day. Up on every lift. Pull-up 13 +3 +3. Machine row 110 × 13/11. Pulldown 90 × 12. Chest-supported row 40 × 13. Incline curl 20 × 11. Rear delt 20 × 12/11. Hammer curl 20 × 12. Leg extension 100 × 12 and seated leg curl 100 × 13 despite Leg Day 14 hours earlier; no soreness limit. Lateral 15 × 13. Hollow-body 5 lb × 9. Calf raise: stretch felt correctly, but the dumbbell tires the arm.';
const ses = await owner.collection('workoutSessions').doc(SESSION).get();
if (!ses.exists || ses.get('templateId') !== PULL || ses.get('status') !== 'completed' || ses.get('durationMin') !== 54) s.problem('the 11/30 Pull Day session is not the one that was read');
else {
  const exs = json(ses.get('exercises') as SessionExercise[]);
  const inc = exs.find((e) => e.exerciseId === EX.incline);
  const reps = inc?.sets.map((x) => x.reps).join('/');
  if (reps !== '11/3/23' && reps !== '11/3/3') s.problem(`incline curl reps are ${reps}`);
  else inc!.sets[2] = { ...inc!.sets[2], reps: 3 };
  for (const e of exs) if (e.cues?.includes(POST_LEG)) e.cues = dropCue(e.cues, POST_LEG);
  const patch: Record<string, unknown> = {};
  if (stable(exs) !== stable(ses.get('exercises'))) patch['exercises'] = exs;
  if (ses.get('sessionNote') !== SESSION_NOTE) patch['sessionNote'] = SESSION_NOTE;
  if (Object.keys(patch).length) s.update(ses, { ...patch, updatedAt: Timestamp.fromDate(now) }, `session ${SESSION}: ${[patch['sessionNote'] && 'session note', patch['exercises'] && `incline curl mini ${reps === '11/3/23' ? '23 → 3' : 'ok'} · "${POST_LEG}" off leg ext, leg curl, calf`].filter(Boolean).join(' · ')}`);
}

// ═══ Catalog ═══
const SMITH_NOTE = 'Step or flat plate under the bar. Bar on the upper back, hands steady it. Ball of the foot on the edge, other foot hooked behind the ankle. Full stretch, 1-second pause at the bottom. Add weight at 15 reps.';
const cat = await owner.collection('exercises').get();
const have = cat.docs.find((d) => d.id === SMITH_CALF);
if (!have) {
  const doc = toExerciseDoc({ name: SMITH_CALF_NAME, muscles: ['calves'], logStyle: 'weight-reps', effortStandard: 'failure', loadable: true, category: 'isolation', defaultCues: [SMITH_NOTE] } as never, CODEC, now) as Record<string, unknown>;
  if (stable(doc['defaultCues']) !== stable([SMITH_NOTE])) s.problem(`toExerciseDoc dropped the default cue: ${JSON.stringify(doc)}`);
  s.set(owner.collection('exercises').doc(SMITH_CALF), doc, `exercise ${SMITH_CALF} "${SMITH_CALF_NAME}" (calves) + default cue`);
} else if (have.get('name') !== SMITH_CALF_NAME) s.problem(`exercise ${SMITH_CALF} is "${have.get('name')}"`);
if (cat.docs.some((d) => d.id !== SMITH_CALF && d.get('name') === SMITH_CALF_NAME)) s.problem('another exercise has the name Single-leg Smith calf raise');
if (!cat.docs.some((d) => d.id === EX.calf && d.get('name') === 'Single-leg DB calf raise' && d.get('archivedAt') == null)) s.problem('the DB calf raise is not in the catalog as read');

// ═══ Templates ═══
const SIDES: PlannedSet[] = [
  { kind: 'activation', group: 1, label: 'L' }, { kind: 'mini', group: 1, label: 'L' }, { kind: 'mini', group: 1, label: 'L' },
  { kind: 'activation', group: 2, label: 'R' }, { kind: 'mini', group: 2, label: 'R' }, { kind: 'mini', group: 2, label: 'R' },
];
const NEW_LIFT = '35 lb on the bar. New lift with its own history: the DB calf raise is not compared; the first session is the baseline.';
const smithCalf = (old: Row, where: string, place: string[], position: Partial<Row>): Row => {
  const { alternatives: _a, excludedReads: _x, baseline: _b, loadLog: _l, cues: _c, supersetGroup: _s, pairPosition: _p, sideRecommendations: _r, ...keep } = old as Row & { sideRecommendations?: unknown };
  return {
    ...keep, ...position,
    exerciseId: SMITH_CALF, name: SMITH_CALF_NAME, targetLoad: 35, loadUnit: 'lb', logStyle: 'weight-reps',
    progression: { targetReps: 15, incrementLb: 5, holdSessions: 1 },
    plannedSets: SIDES,
    cues: ['RIR 0 — to failure', SMITH_NOTE, 'Left leg first; match the left-leg reps on the right.', NEW_LIFT, ...place],
    loadLog: [{ at: stamp, to: 35, by: 'prompt', reason: WHY(`${where}: Single-leg DB calf raise → Single-leg Smith calf raise at 35 (the DB tires the arm)`) }],
  } as Row;
};
const tpls = await owner.collection('workoutTemplates').get();
const editTemplate = (id: string, name: string, fn: (rows: Row[]) => Row[], check: (rows: Row[]) => void, noteLine: string) => {
  const doc = tpls.docs.find((d) => d.id === id);
  if (!doc || doc.get('templateVersion') !== 'v2.4' || doc.get('archivedAt') != null) return s.problem(`${name} is not the active v2.4 template`);
  const rows = json(doc.get('exercises') as Row[]);
  check(rows);
  const next = touched(fn(rows), rows);
  const ids = (rs: Row[]) => rs.map((r) => (r.exerciseId === EX.calf ? SMITH_CALF : r.exerciseId)).sort().join();
  if (ids(next) !== ids(rows) || next.length !== rows.length) return s.problem(`${name}: rows other than the calf would change`);
  const changed = next.filter((r) => !rows.includes(r));
  const notes = String(doc.get('notes') ?? '');
  const nextNotes = notes.includes(noteLine) ? notes : `${notes}\n\n${noteLine}`;
  if (changed.length || nextNotes !== notes) s.update(doc, { exercises: json(next), notes: nextNotes, updatedAt: Timestamp.fromDate(now) }, `${name}: ${changed.map((r) => {
    const was = rows.find((x) => x.exerciseId === r.exerciseId);
    return was ? `${r.name}${was.targetLoad !== r.targetLoad ? ` ${was.targetLoad} → ${r.targetLoad}` : ''}` : `${r.name} (new row, position ${next.indexOf(r) + 1})`;
  }).join(' · ')}${nextNotes !== notes ? ' · + notes line' : ''}`);
};
const load = (rows: Row[], id: string) => rows.find((r) => r.exerciseId === id)?.targetLoad;
const want = (name: string, rows: Row[], list: [string, number[]][]) => {
  for (const [id, ok] of list) if (!ok.includes(load(rows, id) ?? -1)) s.problem(`${name} ${id} is ${load(rows, id)}`);
};
const calfOf = (rows: Row[]) => rows.find((r) => r.exerciseId === EX.calf || r.exerciseId === SMITH_CALF);

// Leg: the Smith calf moves out of superset D to directly after the Smith squat.
editTemplate(LEG, 'Leg Day', (rows) => {
  const old = rows.find((r) => r.exerciseId === EX.calf);
  let out = rows;
  if (old) {
    const calf = smithCalf(old, 'Leg Day', ['Directly after the Smith squat: the bar is already loaded.'], { restAfterSec: 60 });
    const rest = rows.filter((r) => r !== old);
    const at = rest.findIndex((r) => r.exerciseId === EX.smith);
    out = [...rest.slice(0, at + 1), calf, ...rest.slice(at + 1)];
  }
  return out.map((r) => (r.exerciseId === EX.legExt ? withLoad(r, 110, WHY('Leg Day leg extension 100 → 110 for 12/07 (Pull 11/30: 100 × 12 the morning after Leg Day)')) : r));
}, (rows) => {
  want('Leg Day', rows, [[EX.legExt, [100, 110]], [EX.curl, [110]], [EX.row, [45]]]);
  const c = calfOf(rows);
  if (!c || (c.exerciseId === EX.calf && (c.supersetGroup !== 'D' || c.plannedSets.length !== 6))) s.problem('Leg calf row is not as read');
  if (c?.exerciseId === SMITH_CALF && rows[rows.findIndex((r) => r.exerciseId === EX.smith) + 1] !== c) s.problem('Leg Smith calf is not after the Smith squat');
}, '2026-11-30 - Calf (owner): Single-leg DB calf raise → Single-leg Smith calf raise, moved out of superset D to directly after the Smith squat (the bar is already loaded): 35 lb on the bar, 1 cluster per leg, left first, RIR 0, add weight at 15. Its own history; the first session is the baseline (the DB lift keeps its history). Mon 12/07: leg extension 110 · seated leg curl 110 · chest-supported row 45; the rest as set on 11/29.');

editTemplate(PULL, 'Pull Day', (rows) => rows.map((r): Row => {
  switch (r.exerciseId) {
    case EX.machineRow: {
      const r2 = withLoad(r, 115, WHY('Pull machine row 110 → 115 on cluster 1, cluster 2 stays 110 (11/30: 110 × 13/11)'));
      return { ...r2, plannedSets: r2.plannedSets.map((p) => (p.group === 2 ? { ...p, weight: 110 } : p)), cues: addCue(r2.cues, 'Next: 115 lb on cluster 1, 110 lb on cluster 2 (11/30: 110 × 13/11).') } as Row;
    }
    case EX.pulldown: return withLoad(r, 95, WHY('Pull lat pulldown 90 → 95 (11/30: 90 × 12)'));
    case EX.row: return { ...r, cues: swapCue(r.cues, 'Mon 11/30: 40 lb. From the next Pull Day on: 45 lb (Leg Day 11/29: 40 × 12 +4 +3).', '45 lb from the next Pull Day (11/30: 40 × 13 +4 +3).') };
    case EX.hammer: return withLoad(r, 25, WHY('Pull DB hammer curl 20 → 25 (11/30: 20 × 12)'));
    case EX.legExt: return { ...withLoad(r, 110, WHY('Pull leg extension 100 → 110 (11/30: 100 × 12 the morning after Leg Day)')), cues: dropCue(r.cues, POST_LEG) };
    case EX.curl: return { ...withLoad(r, 110, WHY('Pull seated leg curl 100 → 110 (11/30: 100 × 13)')), cues: dropCue(r.cues, POST_LEG) };
    case EX.calf: return smithCalf(r, 'Pull Day', ['Block E, 4th: right after the seated leg curl (15 s), before the abs — the app holds 3 per superset, so it runs as the next row.'], {});
    default: return r;
  }
}), (rows) => {
  want('Pull Day', rows, [[EX.machineRow, [110, 115]], [EX.pulldown, [90, 95]], [EX.row, [45]], [EX.hammer, [20, 25]], [EX.legExt, [100, 110]], [EX.curl, [100, 110]],
    [EX.pullup, [0]], [EX.incline, [20]], [EX.rearDelt, [20]], [EX.lateral, [15]], [EX.hollow, [5]]]);
  if (!calfOf(rows)) s.problem('Pull has no calf row');
}, '2026-11-30 - Pull 11/30 (owner): up on every lift, the morning after Leg Day. Next Pull Day: machine row 115 cluster 1 / 110 cluster 2 · pulldown 95 · chest-supported row 45 · hammer curl 25 · leg extension 110 · seated leg curl 110; pull-up BW, incline curl 20, rear delt 20, lateral 15, hollow-body 5 unchanged. Calf: Single-leg DB calf raise → Single-leg Smith calf raise, same place (E, next row): 35 lb on the bar, 1 cluster per leg, left first, RIR 0, add weight at 15; its own history, the first session is the baseline.');

editTemplate(PUSH, 'Push Day', (rows) => rows.map((r): Row => (r.exerciseId === EX.calf ? smithCalf(r, 'Push Day', [], { supersetGroup: r.supersetGroup, pairPosition: r.pairPosition }) : r)), (rows) => {
  if (!calfOf(rows)) s.problem('Push has no calf row');
}, '2026-11-30 - Calf (owner): B2 Single-leg DB calf raise → Single-leg Smith calf raise, same place: 35 lb on the bar, 1 cluster per leg, left first, RIR 0, add weight at 15. Its own history; the first session is the baseline (the DB lift keeps its history).');

// ═══ Calendar ═══
const notes = ((await owner.get()).get('homePlan')?.notes ?? []) as { from: string; to: string; label: string; note?: string }[];
const hasNote = (from: string, to: string, re: RegExp) => notes.some((n) => n.from === from && n.to === to && re.test(`${n.label} ${n.note ?? ''}`));
if (!hasNote('2026-12-01', '2026-12-06', /no gym/i) || !hasNote('2026-12-01', '2026-12-03', /Travel Push Day/) || !hasNote('2026-12-04', '2026-12-06', /Travel Push Day/) || !hasNote('2026-12-07', '2026-12-08', /Leg Day/)) s.problem('the 12/01–12/07 calendar notes are not as read');
s.note('calendar 12/01–12/07 as asked (no gym · Travel Push Day 12/02 and 12/05 · Leg Day 12/07) → checked, not written');
s.note('not written: stph shake Quick add (none exists; a Quick add has no note field) · chest − waist on the Body screen (a code change) · Navy % (the app computes it)');
s.note('left alone: targets · weekly targets · steps (not read or written, ADR-0024) · stph: only her 11/30 breakfast row');

await s.run({
  report: async () => {
    console.log(`\nweight ${DAY}: ${(await owner.collection('dailyWeights').doc(DAY).get()).get('weight')}`);
    for (const d of (await owner.collection('measurements').where('timestamp', '>=', Timestamp.fromDate(at(DAY, '00:00'))).get()).docs) console.log(`tape ${hm((d.get('timestamp') as Timestamp).toDate())}: waist ${d.get('waist')} · neck ${d.get('neck')} · chest ${d.get('chest')} · note ${String(d.get('note')).length} chars`);
    for (const [who, user] of [['owner', owner], ['stph', stph]] as const) {
      const docs = await dayRows(user, DAY);
      const flag = await user.collection('dailyLogged').doc(DAY).get();
      console.log(`${who} ${DAY}: ${docs.reduce((n, d) => n + (d.get('calories') ?? 0), 0)}/${docs.reduce((n, d) => n + (d.get('protein') ?? 0), 0)} · ${flag.exists ? `complete ${flag.get('complete')}` : 'open'} · ${docs.map((d) => `"${d.get('mealLabel')}"`).join(', ')}`);
    }
    const se = (await owner.collection('workoutSessions').doc(SESSION).get()).data()!;
    const exs = se['exercises'] as SessionExercise[];
    console.log(`session: incline ${exs.find((e) => e.exerciseId === EX.incline)!.sets.map((x) => x.reps).join('/')} · post-leg cue left: ${exs.filter((e) => e.cues?.includes(POST_LEG)).length} · note ${String(se['sessionNote'] ?? '').slice(0, 50)}…`);
    for (const [id, nm] of [[LEG, 'Leg'], [PULL, 'Pull'], [PUSH, 'Push']] as const) {
      const rows = (await owner.collection('workoutTemplates').doc(id).get()).get('exercises') as Row[];
      console.log(`${nm}: ${rows.map((r) => `${r.name} ${r.targetLoad}${r.plannedSets.some((p) => p.weight != null) ? `(${r.plannedSets.map((p) => p.weight ?? r.targetLoad).join('/')})` : ''}${r.supersetGroup ? ` [${r.supersetGroup}${r.pairPosition}]` : ''}`).join(' | ')}`);
    }
  },
});
