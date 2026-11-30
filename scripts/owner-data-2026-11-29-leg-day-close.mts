/**
 * Owner data, requested 2026-11-29 (America/Puerto_Rico): close 11/29, correct
 * the 11/28 casein bowl, foods + Quick add, annotate today's Leg Day, the calf
 * raise note and alternative, and the next loads on Leg (12/07) and Pull
 * (11/30). stph is not opened.
 *
 * What the read found (2026-11-29, dailyLogs, presets, customFoods, the session,
 * templates, catalog):
 *
 *   11/29 rows   oats 515/61 · TropiChop 570/32 · Unreal 90/2 · Protein Shake
 *                170/30 (18:52) · app-logged 21:18 "Casein Full" 325/32
 *                [MZ33wL9y8N4KmWRCdOwH] = this casein bowl → corrected in place
 *                to the request's label, 295/31 and note (21:18 kept). Day →
 *                1,640/156, closed.
 *   11/28        20:30 casein bowl 300/31 [RbKHbIgnEoaOf752GUu4] → 295/31, the
 *                new note. Day → 1,857/179, stays closed.
 *   Quick add    no "Casein bowl with PB"; the older values are "Casein bowl
 *                (full)" 300/31 → renamed + 295/31, and "Casein Full" 325/32 →
 *                removed (one Quick add, not two).
 *   Foods        "Costco organic peanut butter" 32 g = 180/8 (16 g scales to
 *                90/4). "Berries (frozen mix)" 1 serving = 1 cup = 80 kcal; no
 *                protein given → 1 g (the request's ½ c = 0.5 g). A food holds one
 *                serving; "cup" is no unit.
 *   Session      NBePr804QnkWItYd22PU Leg Day v2.4, 39 min, completed; logged
 *                values match the note. → sessionNote. Calf L/R 35 × 15 +5 +5:
 *                RIR 0 → 2 on all six sets. A set has no note field: the calf
 *                note goes in the session note and in the exclusion's reason.
 *                Excluded from progression = `excludedReads` 2026-11-29 on the
 *                calf row of Leg, Pull and Push (the engine reads one history).
 *   Calf note    + cue on the three calf rows + the catalog's default cues.
 *   Smith calf   + catalog `home-smith-calf-raise`; listed as the calf rows'
 *                alternative (a one-tap swap), not a template row.
 *   Leg 12/07    Smith 35, target 12 → 14 reps · row 40 → 45 · leg curl 100 →
 *                110 · the rest already as asked. Stale "Baseline: Mon 11/30"
 *                cues → Sun 11/29 (calf: not read, next session is baseline).
 *   Pull 11/30   row stays 40; cue says 45 from the next Pull Day (no dated
 *                load exists — the 45 is a later edit). Block E leg extension,
 *                leg curl and the calf: + "Post-leg-day; lower reps expected."
 *   Calendar     20 notes (cap): the 11/29 nausea note joins the 11/29 weight
 *                note. The 11/30 check-in (tape 3×, photos) is unchanged.
 *
 * No targets, no steps (ADR-0024). Dry run unless `--apply`; touched docs are
 * backed up first; a re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-11-29-leg-day-close.mts [--apply]
 */
import { Timestamp, type DocumentReference, type DocumentSnapshot } from 'firebase-admin/firestore';
import type { SessionExercise, TemplateExercise } from '../packages/core/src/workout.ts';
import { homePlanOf, toExerciseDoc } from '../packages/core/src/index.ts';
import { CODEC, at, hm, open } from './lib/user-data.mts';

const s = await open('owner-data-2026-11-29-leg-day-close');
const owner = await s.user('gabrielandresbermudez@gmail.com');
const now = new Date();
const stamp = now.toISOString();
const DAY = '2026-11-29';
const PREV = '2026-11-28';

const LEG = 'quxwARQlCnItzpLJgcr4';
const PULL = 'aliWJBD2FND6mU9foLdC';
const PUSH = 'Nx1bxeRuH6bMnGgX7Trv';
const SESSION = 'NBePr804QnkWItYd22PU';
const EX = { smith: 'eKW1qiIDpvfnSECIxSUn', incline: 'ngF9959fQPGTYUHXpigC', row: 'acs1BlQvTZdL97i5jXJv', legExt: 'hXvPQM7Dv6YvScYW7h2l', curl: 'jZWYnikrGcdRG1adHXJ0', calf: 'm5E72J63gVXltnQ0zC8f' };
const SMITH_CALF = 'home-smith-calf-raise';
const SMITH_CALF_NAME = 'Smith machine calf raise (both legs, on a step or plate)';

type Row = TemplateExercise & Record<string, unknown>;
const json = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const stable = (v: unknown): string => {
  if (v instanceof Timestamp) return JSON.stringify(v.toMillis());
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).filter((k) => (v as Record<string, unknown>)[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join(',')}}`;
  return JSON.stringify(v);
};
const addCue = (cues: string[] | undefined, cue: string): string[] => ((cues ?? []).includes(cue) ? [...(cues ?? [])] : [...(cues ?? []), cue]);
const swapCue = (cues: string[] | undefined, from: string | RegExp, to: string): string[] => {
  const hit = (c: string) => (typeof from === 'string' ? c === from : from.test(c));
  const list = cues ?? [];
  if (list.includes(to)) return list.filter((c) => !hit(c) || c === to);
  return list.some(hit) ? list.map((c) => (hit(c) ? to : c)) : [...list, to];
};
const withLoad = (r: Row, to: number, reason: string): Row =>
  r.targetLoad === to ? r : { ...r, targetLoad: to, loadLog: [...(r.loadLog ?? []), { at: stamp, ...(r.targetLoad != null ? { from: r.targetLoad } : {}), to, by: 'prompt', reason }] } as Row;
const touched = (next: Row[], was: Row[]) => next.map((r, i) => (stable(was[i]) === stable(r) ? was[i] : { ...r, lastModifiedAt: stamp, lastModifiedBy: 'prompt' }));
const WHY = (what: string) => `Owner, ${DAY}: ${what}`;

const dayRows = async (user: DocumentReference, day: string) => (await user.collection('dailyLogs')
  .where('timestamp', '>=', Timestamp.fromDate(at(day, '00:00')))
  .where('timestamp', '<', Timestamp.fromDate(new Date(at(day, '00:00').getTime() + 86_400_000)))
  .orderBy('timestamp').get()).docs;
const sum = (docs: DocumentSnapshot[]) => [docs.reduce((n, d) => n + (d.get('calories') ?? 0), 0), docs.reduce((n, d) => n + (d.get('protein') ?? 0), 0)];

// ═══ Meals ═══
const BOWL = {
  label: 'Casein bowl (cottage + Greek + PB + berries)', kcal: 295, protein: 31,
  note: '½ c Daisy 2% cottage cheese 90/13 · ½ c Kirkland nonfat Greek yogurt 75/13.5 · 1 level tbsp Costco organic peanut butter 90/4 · ½ c berries 40/0.5.',
};
const fixBowl = (d: DocumentSnapshot | undefined, who: string) => {
  if (!d) return s.problem(`no ${who} casein bowl row`);
  if (d.get('mealLabel') === BOWL.label && d.get('calories') === BOWL.kcal && d.get('protein') === BOWL.protein && d.get('note') === BOWL.note) return;
  s.update(d, { mealLabel: BOWL.label, calories: BOWL.kcal, protein: BOWL.protein, note: BOWL.note }, `FIX ${who} ${d.id} "${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')} → "${BOWL.label}" ${BOWL.kcal}/${BOWL.protein} + note (${hm((d.get('timestamp') as Timestamp).toDate()).slice(7)} kept)`);
};
const today = await dayRows(owner, DAY);
const KEEP: [string, number, number][] = [
  ['High-protein overnight oats (PBfit + berries)', 515, 61], ['Pollo Tropical TropiChop, regular: grilled chicken, white rice, black beans', 570, 32], ['Unreal', 90, 2], ['Protein Shake', 170, 30],
];
for (const [label, k, p] of KEEP) {
  const have = today.filter((d) => d.get('mealLabel') === label);
  if (have.length !== 1 || have[0].get('calories') !== k || have[0].get('protein') !== p) s.problem(`11/29: expected one "${label}" ${k}/${p}`);
}
const bowls = today.filter((d) => ['Casein Full', BOWL.label].includes(d.get('mealLabel')));
if (bowls.length !== 1) s.problem(`11/29: ${bowls.length} casein rows`);
else fixBowl(bowls[0], '11/29');
const extra = today.filter((d) => !KEEP.some((x) => x[0] === d.get('mealLabel')) && !bowls.includes(d));
if (extra.length) s.problem(`11/29 has rows that were not there when it was read: ${extra.map((d) => `"${d.get('mealLabel')}"`).join(', ')}`);
if (KEEP.reduce((n, x) => n + x[1], 0) + BOWL.kcal !== 1640 || KEEP.reduce((n, x) => n + x[2], 0) + BOWL.protein !== 156) s.problem('11/29 would not total 1,640/156');
s.markDay(await owner.collection('dailyLogged').doc(DAY).get(), true);

const prev = await dayRows(owner, PREV);
const prevBowl = prev.filter((d) => d.get('mealLabel') === BOWL.label);
if (prevBowl.length !== 1 || ![300, 295].includes(prevBowl[0].get('calories'))) s.problem(`11/28: expected one casein bowl at 300 or 295`);
else fixBowl(prevBowl[0], '11/28');
const [pk, pp] = sum(prev);
if (pk - (prevBowl[0]?.get('calories') ?? 0) + 295 !== 1857 || pp - (prevBowl[0]?.get('protein') ?? 0) + 31 !== 179) s.problem(`11/28 would not total 1,857/179 (stores ${pk}/${pp})`);

// ═══ Quick add + foods ═══
const presets = (await owner.collection('presets').get()).docs;
const QA = 'Casein bowl with PB';
const named = presets.filter((d) => d.get('name') === QA);
const full = presets.find((d) => d.get('name') === 'Casein bowl (full)');
const cfull = presets.find((d) => d.get('name') === 'Casein Full');
if (named.length > 1) s.problem(`${named.length} Quick add "${QA}"`);
const keep = named[0] ?? full;
if (!keep) s.saveMeal(owner, 'quickAdd', { name: QA, calories: 295, protein: 31 });
else if (keep.get('name') !== QA || keep.get('calories') !== 295 || keep.get('protein') !== 31) s.update(keep, { name: QA, calories: 295, protein: 31 }, `Quick add "${keep.get('name')}" ${keep.get('calories')}/${keep.get('protein')} → "${QA}" 295/31`);
if (cfull) s.remove(cfull, `Quick add "Casein Full" 325/32 REMOVED — replaced by "${QA}" 295/31`);

const FOODS = [
  { name: 'Costco organic peanut butter', servingSize: 32, servingUnit: 'g', calories: 180, protein: 8 },
  { name: 'Berries (frozen mix)', servingSize: 1, servingUnit: 'serving', calories: 80, protein: 1 },
] as const;
for (const f of FOODS) {
  const have = (await owner.collection('customFoods').where('name', '==', f.name).get()).docs;
  if (have.length > 1) s.problem(`${have.length} My Foods "${f.name}"`);
  else if (!have[0]) s.saveMeal(owner, 'myFoods', { ...f });
  else if (have[0].get('calories') !== f.calories || have[0].get('protein') !== f.protein || have[0].get('servingSize') !== f.servingSize) s.problem(`My Foods "${f.name}" is ${have[0].get('calories')}/${have[0].get('protein')} per ${have[0].get('servingSize')} ${have[0].get('servingUnit')}`);
}

// ═══ Session ═══
const CALF_NOTE = 'Limited by foot pain and shoe slipping on the step edge, not by calf failure.';
const SESSION_NOTE = 'Second Leg Day on v2.4. Up on nearly everything vs 11/23. Smith squat 35 × 12/12 (was 30 × 14/14). RDL 35 × 11/11 @RIR 1. Incline press 25 × 10 (was 20 × 13). Chest-supported row 40 × 12. Chest press machine 70 × 11 +4 +3 (first time on Leg Day). Leg extension 100 × 11/11 (was 90). Seated leg curl 100 × 13/13. Hanging leg raise 10. No unusual soreness reported that evening.'
  + `\n\nSingle-leg DB calf raise 35 × 15 +5 +5 each leg: ${CALF_NOTE} Logged RIR 2; not read for progression.`;
const ses = await owner.collection('workoutSessions').doc(SESSION).get();
if (!ses.exists || ses.get('templateId') !== LEG || ses.get('status') !== 'completed') s.problem('the 11/29 Leg Day session is not the one that was read');
else {
  const exs = json(ses.get('exercises') as SessionExercise[]);
  const calf = exs.find((e) => e.exerciseId === EX.calf);
  if (!calf || calf.sets.length !== 6 || calf.sets.some((x) => x.weight !== 35)) s.problem('session calf row is not 6 sets at 35');
  else {
    const want = [15, 5, 5, 15, 5, 5];
    if (calf.sets.some((x, i) => x.reps !== want[i])) s.problem(`session calf reps are ${calf.sets.map((x) => x.reps).join('/')}`);
    calf.sets = calf.sets.map((x) => ({ ...x, rir: 2 }));
    const patch: Record<string, unknown> = {};
    if (stable(exs) !== stable(ses.get('exercises'))) patch['exercises'] = exs;
    if (ses.get('sessionNote') !== SESSION_NOTE) patch['sessionNote'] = SESSION_NOTE;
    if (Object.keys(patch).length) s.update(ses, { ...patch, updatedAt: Timestamp.fromDate(now) }, `session ${SESSION}: ${patch['sessionNote'] ? 'session note' : ''}${patch['exercises'] ? ' · calf 6 sets RIR 0 → 2' : ''}`);
  }
}

// ═══ Catalog ═══
const CALF_CUE = 'Laces tight or thin flexible shoes. Ball of the foot on the step, not the toes. Free hand on the frame. If the foot still limits the set, switch to Smith machine calf raise.';
const cat = await owner.collection('exercises').get();
const smithCalf = cat.docs.find((d) => d.id === SMITH_CALF);
if (!smithCalf) s.set(owner.collection('exercises').doc(SMITH_CALF), toExerciseDoc({ name: SMITH_CALF_NAME, muscles: ['calves'], logStyle: 'weight-reps', effortStandard: 'failure', loadable: true, category: 'isolation' } as never, CODEC, now) as Record<string, unknown>, `exercise ${SMITH_CALF} "${SMITH_CALF_NAME}" (calves)`);
else if (smithCalf.get('name') !== SMITH_CALF_NAME) s.problem(`exercise ${SMITH_CALF} is "${smithCalf.get('name')}"`);
if (cat.docs.some((d) => d.id !== SMITH_CALF && d.get('name') === SMITH_CALF_NAME)) s.problem('another exercise has the Smith calf name');
const calfEx = cat.docs.find((d) => d.id === EX.calf)!;
const dc = addCue(calfEx.get('defaultCues'), CALF_CUE);
if (stable(dc) !== stable(calfEx.get('defaultCues'))) s.update(calfEx, { defaultCues: dc }, 'exercise Single-leg DB calf raise: + default cue (shoes, ball of the foot, free hand, Smith calf)');

// ═══ Templates ═══
const EXCLUDE = { date: DAY, reason: `Leg Day ${DAY}: ${CALF_NOTE} Logged RIR 2.` };
const SMITH_ALT = { exerciseId: SMITH_CALF, name: SMITH_CALF_NAME, note: 'if the foot limits the set — its own history' };
const calfRow = (r: Row, extra: (cues: string[]) => string[] = (c) => c): Row => ({
  ...r,
  cues: extra(addCue(r.cues, CALF_CUE)),
  alternatives: (r.alternatives ?? []).some((a) => a.exerciseId === SMITH_CALF) ? r.alternatives : [...(r.alternatives ?? []), SMITH_ALT],
  excludedReads: (r.excludedReads ?? []).some((x) => x.date === DAY) ? r.excludedReads : [...(r.excludedReads ?? []), EXCLUDE],
} as Row);
const POST_LEG = 'Post-leg-day; lower reps expected.';
const BASE_1130 = 'Baseline: Mon 11/30, the first normal session of this row.';
const BASE_1129 = 'Baseline: Sun 11/29, the first normal session of this row.';
const CALF_BASE = 'Sun 11/29 not read (foot pain, shoe slipping; RIR 2): the next normal session is the baseline.';

const tpls = await owner.collection('workoutTemplates').get();
const editTemplate = (id: string, name: string, fn: (rows: Row[]) => Row[], check: (rows: Row[]) => void) => {
  const doc = tpls.docs.find((d) => d.id === id);
  if (!doc || doc.get('templateVersion') !== 'v2.4' || doc.get('archivedAt') != null) return s.problem(`${name} is not the active v2.4 template`);
  const rows = json(doc.get('exercises') as Row[]);
  check(rows);
  const next = touched(fn(rows), rows);
  if (next.map((r) => `${r.exerciseId}:${r.plannedSets.length}:${r.supersetGroup ?? ''}`).join() !== rows.map((r) => `${r.exerciseId}:${r.plannedSets.length}:${r.supersetGroup ?? ''}`).join()) return s.problem(`${name}: structure would change`);
  const changed = next.filter((r, i) => r !== rows[i]);
  if (changed.length) s.update(doc, { exercises: json(next), updatedAt: Timestamp.fromDate(now) }, `${name}: ${changed.map((r) => `${r.name}${r.targetLoad !== rows[next.indexOf(r)].targetLoad ? ` ${rows[next.indexOf(r)].targetLoad} → ${r.targetLoad}` : ''}`).join(' · ')}`);
};
const load = (rows: Row[], id: string) => rows.find((r) => r.exerciseId === id)?.targetLoad;

editTemplate(LEG, 'Leg Day', (rows) => rows.map((r): Row => {
  switch (r.exerciseId) {
    case EX.smith: return { ...r, progression: { ...r.progression!, targetReps: 14 }, cues: swapCue(r.cues, /^SPLIT-CLUSTER RULE/, 'SPLIT-CLUSTER RULE: 35 lb until both activations reach 14, then add load (11/29: 35 × 12/12).') } as Row;
    case EX.incline: return { ...r, cues: swapCue(r.cues, BASE_1130, BASE_1129) };
    case EX.row: return { ...withLoad(r, 45, WHY('Leg Day row 40 → 45 for 12/07 (11/29: 40 × 12 +4 +3)')), cues: swapCue(r.cues, BASE_1130, BASE_1129) };
    case EX.curl: return withLoad(r, 110, WHY('Leg Day seated leg curl 100 → 110 for 12/07 (11/29: 100 × 13/13)'));
    case EX.calf: return calfRow(r, (c) => swapCue(c, BASE_1130, CALF_BASE));
    default: return r;
  }
}), (rows) => {
  const want: [string, number[]][] = [[EX.smith, [35]], [EX.incline, [25]], [EX.row, [40, 45]], ['home-seated-chest-press-machine', [70]], [EX.legExt, [100]], [EX.curl, [100, 110]], [EX.calf, [35]], ['vtSvqglnBZdM1f3qOJi4', [35]], ['jMGQm6C9I6HNNPXPYYLM', [0]]];
  for (const [id, ok] of want) if (!ok.includes(load(rows, id) ?? -1)) s.problem(`Leg Day ${id} is ${load(rows, id)}`);
});

editTemplate(PULL, 'Pull Day', (rows) => rows.map((r): Row => {
  if (r.exerciseId === EX.row) return { ...r, cues: swapCue(r.cues, 'Stay at 40 until the activation reaches 12.', 'Mon 11/30: 40 lb. From the next Pull Day on: 45 lb (Leg Day 11/29: 40 × 12 +4 +3).') };
  if (r.exerciseId === EX.legExt || r.exerciseId === EX.curl) return { ...r, cues: addCue(r.cues, POST_LEG) };
  if (r.exerciseId === EX.calf) return calfRow(r, (c) => addCue(c, POST_LEG));
  return r;
}), (rows) => {
  if (load(rows, EX.row) !== 40) s.problem(`Pull row is ${load(rows, EX.row)}, not 40`);
  for (const id of [EX.legExt, EX.curl]) if (rows.find((r) => r.exerciseId === id)?.supersetGroup !== 'E') s.problem(`Pull ${id} is not in block E`);
});

editTemplate(PUSH, 'Push Day', (rows) => rows.map((r): Row => (r.exerciseId === EX.calf ? calfRow(r) : r)), (rows) => {
  if (!rows.some((r) => r.exerciseId === EX.calf)) s.problem('Push has no calf row');
});

// ═══ Calendar ═══
type Note = { from: string; to: string; label: string; note?: string };
const profile = await owner.get();
const plan = json(profile.get('homePlan') as Record<string, unknown>);
const notes = plan['notes'] as Note[];
const NOTE: Note = {
  from: DAY, to: DAY, label: 'Sun 11/29 — weight 152.8; shake nausea',
  note: 'Weight 152.8, down 0.8 from 11/28; water from 11/25 restaurant meals and training is clearing. Nausea after drinking a milk-protein shake mid-session (18:52, during Leg Day). Dinner kept small. Next time: shake 60–90 min before training or after cool-down.',
};
const i = notes.findIndex((n) => n.from === DAY && (n.label === 'Sun 11/29 — weight 152.8' || n.label === NOTE.label));
if (i < 0) s.problem('no 11/29 weight note to join');
else if (stable(notes[i]) !== stable(NOTE)) {
  const nextNotes = notes.map((n, k) => (k === i ? NOTE : n));
  const nextPlan = { ...plan, notes: nextNotes };
  const kept = homePlanOf({ homePlan: nextPlan });
  if (NOTE.note!.length > 300 || kept?.notes?.length !== nextNotes.length) s.problem('the joined 11/29 note does not survive homePlanOf');
  else s.update(profile, { homePlan: nextPlan }, `homePlan: "Sun 11/29 — weight 152.8" → "${NOTE.label}" (+ nausea note; notes stay ${notes.length})`);
}
const ci = plan['checkIn'] as { date?: string; note?: string; sites?: string[] };
if (ci?.date !== '2026-11-30' || !ci.note?.includes('3 readings each') || !ci.note.includes('Photos') || ci.sites?.join() !== 'waist,neck,chest') s.problem(`checkIn is ${JSON.stringify(ci)}`);
s.note('11/30 check-in unchanged: tape waist · neck · chest, 3 readings each, three relaxed photos, before Pull Day (weight is the 7-day average from the daily weigh-ins)');
s.note('left alone: targets · steps (not read or written, ADR-0024) · weekly targets · stph not opened');

await s.run({
  report: async () => {
    for (const day of [PREV, DAY]) {
      const docs = await dayRows(owner, day);
      const flag = await owner.collection('dailyLogged').doc(day).get();
      const [k, p] = sum(docs);
      console.log(`\n${day}: ${docs.length} row(s) = ${k}/${p} · fully logged: ${flag.exists ? flag.get('complete') : 'open'}`);
      for (const d of docs) console.log(`  ${hm((d.get('timestamp') as Timestamp).toDate()).slice(7)} "${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')}`);
    }
    for (const d of (await owner.collection('presets').get()).docs) if (/casein/i.test(d.get('name'))) console.log(`Quick add "${d.get('name')}" ${d.get('calories')}/${d.get('protein')}`);
    for (const f of FOODS) console.log(`My Foods "${f.name}": ${(await owner.collection('customFoods').where('name', '==', f.name).get()).docs.map((d) => `${d.get('calories')}/${d.get('protein')} per ${d.get('servingSize')} ${d.get('servingUnit')}`).join(', ') || 'missing'}`);
    const se = (await owner.collection('workoutSessions').doc(SESSION).get()).data()!;
    console.log(`session note: ${String(se['sessionNote'] ?? '').slice(0, 80)}… · calf RIR ${(se['exercises'] as SessionExercise[]).find((e) => e.exerciseId === EX.calf)!.sets.map((x) => x.rir).join('/')}`);
    for (const [id, nm] of [[LEG, 'Leg'], [PULL, 'Pull'], [PUSH, 'Push']] as const) {
      const rows = (await owner.collection('workoutTemplates').doc(id).get()).get('exercises') as Row[];
      console.log(`${nm}: ${rows.map((r) => `${r.name} ${r.targetLoad}`).join(' | ')}`);
      const c = rows.find((r) => r.exerciseId === EX.calf)!;
      console.log(`  calf: excluded ${JSON.stringify((c.excludedReads ?? []).map((x) => x.date))} · alts ${JSON.stringify((c.alternatives ?? []).map((a) => a.name))} · cue ${c.cues?.includes(CALF_CUE)}`);
    }
  },
});
