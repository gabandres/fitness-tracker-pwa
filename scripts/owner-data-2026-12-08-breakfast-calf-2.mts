/**
 * Owner data, requested 2026-12-08 (America/Puerto_Rico), second pass: the
 * 12/08 breakfast, a per-egg food, its Quick add, and the calf raise at 2
 * clusters per session (weekly calves 3 → 6). stph is not opened.
 *
 * Already done by `owner-data-2026-12-08-calf-leg-day.mts` (applied; its re-run
 * plans nothing) and NOT repeated here: the both-legs exercise (renamed
 * `home-smith-calf-raise`, note as its default cue), the single-leg Smith
 * archived (`pickerHidden`), the 12/07 and 12/08 calf sets moved (2 no-side
 * clusters each), both session notes, the template swap at 90 lb in the same
 * positions (55 single-leg load gone), every Leg/Pull/Push load, the week note.
 *
 * What the read found (2026-12-08, 11:20):
 *   Meals    12/08: 0 rows, fully-logged flag unset → log the breakfast, leave
 *            the day open (no flag).
 *   Foods    no "Egg, medium (Grade A)" in My Foods → save it per piece. Past
 *            rows untouched. Quick add "3 medium eggs + …" absent → save it
 *            (the 373/42 "3 eggs + ½ c egg whites + …" sibling stays).
 *   Calf     each template's both-legs row plans 1 cluster → 2 (activation +
 *            2 minis, groups 1 and 2), 90 lb kept. Weekly calves (core
 *            `clusterCount`; a no-side cluster counts once, an L+R pair once)
 *            = 2 × Leg, Pull, Push = 6, the top of CLUSTER_WEEK. No stored
 *            per-muscle target exists: the templates are the target. No
 *            `clusterCountChange`: the lift's only history (12/07, 12/08)
 *            already has 2 clusters a session.
 *   Calendar the 12/08–12/14 note says "1 cluster per session" → 2 (6 a week).
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-12-08-breakfast-calf-2.mts [--apply]
 */
import { Timestamp } from 'firebase-admin/firestore';
import type { PlannedSet, TemplateExercise } from '../packages/core/src/workout.ts';
import { clusterCount, homePlanOf } from '../packages/core/src/index.ts';
import { at, hm, open } from './lib/user-data.mts';

const s = await open('owner-data-2026-12-08-breakfast-calf-2');
const owner = await s.user('gabrielandresbermudez@gmail.com');
const now = new Date();
const stamp = now.toISOString();
const DAY = '2026-12-08';

// ═══ Meals ═══
const MEAL = {
  day: DAY, time: '10:00', label: '3 eggs + cottage cheese + egg whites + Canadian bacon + vegetables', kcal: 443, protein: 54,
  note: '3 medium Grade A eggs 190/17 · ½ c Daisy 2% cottage cheese 90/13 · ½ c egg whites 63/13 · 3 slices Jones Canadian bacon 60/10 · butter swipe 20/0 · mushrooms and onions 20/1. No tortilla.',
};
const logs = await owner.collection('dailyLogs').where('timestamp', '>=', Timestamp.fromDate(at(DAY, '00:00'))).where('timestamp', '<', Timestamp.fromDate(at('2026-12-09', '00:00'))).get();
const same = logs.docs.filter((d) => d.get('mealLabel') === MEAL.label || (d.get('calories') === MEAL.kcal && d.get('protein') === MEAL.protein));
if (same.length > 1) s.problem(`${same.length} rows on 12/08 look like the breakfast`);
else if (same.length === 1) {
  if (same[0].get('mealLabel') !== MEAL.label || hm((same[0].get('timestamp') as Timestamp).toDate()) !== '12/08, 10:00') s.problem(`12/08 row ${same[0].id} "${same[0].get('mealLabel')}" ${same[0].get('calories')}/${same[0].get('protein')} is not the breakfast as wanted`);
} else if (logs.size) s.problem(`12/08 already has ${logs.size} row(s) the read did not show`);
else s.logMeal(owner, MEAL);
const flag = await owner.collection('dailyLogged').doc(DAY).get();
if (flag.exists) s.problem(`dailyLogged/${DAY} exists (${flag.get('complete')}): the day should stay open`);

const EGG = 'Egg, medium (Grade A)';
const QA = '3 medium eggs + ½ c cottage + ½ c egg whites + 3 Canadian bacon + vegetables';
const foods = await owner.collection('customFoods').where('name', '==', EGG).get();
if (foods.size > 1) s.problem(`${foods.size} "${EGG}" foods`);
else if (foods.size === 1) { if (foods.docs[0].get('calories') !== 63 || foods.docs[0].get('protein') !== 5.5) s.problem(`"${EGG}" is stored as ${foods.docs[0].get('calories')}/${foods.docs[0].get('protein')}`); }
else s.saveMeal(owner, 'myFoods', { name: EGG, calories: 63, protein: 5.5, servingSize: 1, servingUnit: 'piece' });
const presets = await owner.collection('presets').where('name', '==', QA).get();
if (presets.size > 1) s.problem(`${presets.size} "${QA}" Quick adds`);
else if (presets.size === 1) { if (presets.docs[0].get('calories') !== 443 || presets.docs[0].get('protein') !== 54) s.problem(`Quick add "${QA}" is stored as ${presets.docs[0].get('calories')}/${presets.docs[0].get('protein')}`); }
else s.saveMeal(owner, 'quickAdd', { name: QA, calories: 443, protein: 54 });

// ═══ Templates: calf 1 → 2 clusters ═══
type Row = TemplateExercise & Record<string, unknown>;
const json = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const NEW = 'home-smith-calf-raise';
const ONE: PlannedSet[] = [{ kind: 'activation', group: 1 }, { kind: 'mini', group: 1 }, { kind: 'mini', group: 1 }];
const TWO: PlannedSet[] = [...ONE, { kind: 'activation', group: 2 }, { kind: 'mini', group: 2 }, { kind: 'mini', group: 2 }];
const CUE = '2 clusters a session (6 a week across Leg, Pull, Push): calves are a priority.';
const NOTE_LINE = '2026-12-08 - Calf volume (owner): Smith calf raise (both legs) 2 clusters a session, 90 lb, RIR 0 — weekly calves 3 → 6 clusters (priority: calves underdeveloped). A both-legs cluster counts once for each leg.';
const tpls = { Leg: 'quxwARQlCnItzpLJgcr4', Pull: 'aliWJBD2FND6mU9foLdC', Push: 'Nx1bxeRuH6bMnGgX7Trv' };
let week = 0;
for (const [name, id] of Object.entries(tpls)) {
  const doc = await owner.collection('workoutTemplates').doc(id).get();
  if (!doc.exists || doc.get('templateVersion') !== 'v2.4' || doc.get('archivedAt') != null) { s.problem(`${name} Day is not the active v2.4 template`); continue; }
  const rows = json(doc.get('exercises') as Row[]);
  const i = rows.findIndex((r) => r.exerciseId === NEW);
  if (i < 0 || rows.filter((r) => /calf/i.test(r.name)).length !== 1) { s.problem(`${name} Day: not exactly one calf row, the both-legs lift`); continue; }
  const r = rows[i];
  if (r.targetLoad !== 90 || r.loadUnit !== 'lb') s.problem(`${name} Day calf row is ${r.targetLoad} ${r.loadUnit}, not 90 lb`);
  const isOne = JSON.stringify(r.plannedSets) === JSON.stringify(ONE);
  const isTwo = JSON.stringify(r.plannedSets) === JSON.stringify(TWO);
  if (!isOne && !isTwo) { s.problem(`${name} Day calf plan is neither 1 nor 2 clusters as written: ${JSON.stringify(r.plannedSets)}`); continue; }
  const next: Row = isTwo && r.cues?.includes(CUE) ? r : { ...r, plannedSets: TWO, cues: r.cues?.includes(CUE) ? r.cues : [...(r.cues ?? []), CUE], lastModifiedAt: stamp, lastModifiedBy: 'prompt' } as Row;
  week += clusterCount(next.plannedSets, false);
  const notes = String(doc.get('notes') ?? '');
  const nextNotes = notes.includes(NOTE_LINE) ? notes : `${notes}\n\n${NOTE_LINE}`;
  if (next !== r || nextNotes !== notes) {
    const out = rows.map((x, j) => (j === i ? next : x));
    s.update(doc, { exercises: json(out), notes: nextNotes, updatedAt: Timestamp.fromDate(now) }, `${name} Day: "${r.name}" ${clusterCount(r.plannedSets, false)} → ${clusterCount(next.plannedSets, false)} clusters at 90 (position ${i + 1} kept)${nextNotes !== notes ? ' · + notes line' : ''}`);
  }
}
if (week !== 6) s.problem(`weekly calves would be ${week}, not 6`);

// ═══ Calendar ═══
type Note = { from: string; to: string; label: string; note?: string };
const profile = await owner.get();
const plan = json(profile.get('homePlan')) as Record<string, unknown> & { notes: Note[] };
const FROM = 'Smith calf raise (both legs) 90 lb, 1 cluster per session.';
const TO = 'Smith calf raise (both legs) 90 lb, 2 clusters per session (6 a week).';
const wk = plan.notes.filter((n) => n.from === '2026-12-08' && n.to === '2026-12-14');
if (wk.length !== 1) s.problem(`${wk.length} notes for 12/08–12/14`);
else if (!wk[0].note?.includes(TO)) {
  if (!wk[0].note?.includes(FROM)) s.problem(`the 12/08–12/14 note is not as read: ${wk[0].note}`);
  else {
    const notes = plan.notes.map((n) => (n === wk[0] ? { ...n, note: n.note!.replace(FROM, TO) } : n));
    const nextPlan = { ...plan, notes };
    const kept = homePlanOf({ homePlan: nextPlan });
    if (kept?.notes?.length !== notes.length || (notes.find((n) => n.from === '2026-12-08')?.note?.length ?? 0) > 300) s.problem('homePlanOf would drop the week note');
    else s.update(profile, { homePlan: nextPlan }, 'homePlan 12/08–12/14 note: calf "1 cluster per session" → "2 clusters per session (6 a week)"');
  }
}

const w = await owner.collection('dailyWeights').doc(DAY).get();
if (w.get('weight') !== 151.8) s.problem(`dailyWeights/${DAY} is ${w.get('weight')}, not 151.8`);
s.note('already applied by owner-data-2026-12-08-calf-leg-day (not repeated): exercise rename + note, single-leg Smith archived, 12/07 + 12/08 calf sets (2 no-side clusters each), both session notes, the template swap at 90 lb, all Leg/Pull/Push loads, calendar Tue Leg / Wed rest / Thu Pull / Mon Push + tape');
s.note('left alone: weight 151.8 · day flag (open) · past egg rows · Single-leg DB calf raise · targets 1850/140 · steps (ADR-0024) · stph not opened');

await s.run({
  report: async () => {
    const rows = (await owner.collection('dailyLogs').where('timestamp', '>=', Timestamp.fromDate(at(DAY, '00:00'))).where('timestamp', '<', Timestamp.fromDate(at('2026-12-09', '00:00'))).get()).docs;
    const k = rows.reduce((a, d) => a + d.get('calories'), 0), p = rows.reduce((a, d) => a + d.get('protein'), 0);
    for (const d of rows) console.log(`${hm((d.get('timestamp') as Timestamp).toDate())} "${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')} [${d.get('mealType')}]`);
    console.log(`12/08 total ${k}/${p} · flag ${(await owner.collection('dailyLogged').doc(DAY).get()).exists ? 'set' : 'unset'}`);
    for (const [name, id] of Object.entries(tpls)) {
      const r = ((await owner.collection('workoutTemplates').doc(id).get()).get('exercises') as Row[]).find((x) => x.exerciseId === NEW)!;
      console.log(`${name}: ${r.name} ${r.targetLoad} lb, ${clusterCount(r.plannedSets, false)} clusters`);
    }
  },
});
