/**
 * Owner data, requested 2026-12-10 (America/Puerto_Rico): the 12/10 weigh-in,
 * Pull Day moved to Fri 12/11, breakfast, the two lunch rows and three Quick
 * adds. stph is not opened.
 *
 * What the read found (2026-12-10, `scripts/user-state.mts`):
 *   Weigh-in    151.8 already stored (logged in the app) → kept.
 *   Breakfast   "Pea Protein Shake" 552/68 at 08:00 [ZaqyhnjpJzJ81ZkGlacw],
 *               logged in the app at 08:42 → the requested one under another
 *               name: renamed "Pea shake + chia", moved to 07:40, ingredients
 *               in the note. Not logged again.
 *   Oatmeal     "Oatmeal with peanut butter and banana" 301/12 at 08:00, slot
 *               dinner, with 12/09's note [7PvQTltSO0SbBTTttQnN], created in
 *               the app 2 s after the shake → not in the request (its total
 *               1,372/109 leaves it out) → left alone, reported.
 *   Lunch       absent → croissant sandwich 710/36 and cappuccino 110/5 at
 *               11:00, both noted "Estimated.". The day stays open.
 *   Quick add   none of the three names exist (Quick add or My Foods) → added
 *               to presets.
 *   Calendar    the 12/08–12/14 week note says Thu 12/10 Pull → Thu 12/10 rest,
 *               Fri 12/11 Pull; Mon 12/14 Push + tape kept. The 12/14 volume
 *               review note and the tape check-in 12/14 are checked, kept.
 *   Left alone  targets · templates · trainingDays · steps (ADR-0024) · stph.
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-12-10-meals.mts [--apply]
 */
import { Timestamp } from 'firebase-admin/firestore';
import { checkInToday, homePlanOf } from '../packages/core/src/index.ts';
import { at, hm, open } from './lib/user-data.mts';

const DAY = '2026-12-10';
const s = await open('owner-data-2026-12-10-meals');
const owner = await s.user('gabrielandresbermudez@gmail.com');
const profile = await owner.get();
for (const [k, v] of Object.entries({ manualCaloriesTarget: 2000, manualProteinTarget: 135, calorieFloor: 2000 })) {
  if (profile.get(k) !== v) s.problem(`${k} is ${profile.get(k)}, not ${v}`);
}

// ── Weigh-in ──
const w = await owner.collection('dailyWeights').doc(DAY).get();
if (w.get('weight') !== 151.8) s.problem(`12/10 weigh-in is ${w.get('weight')}, not 151.8`);

// ── Rows ──
const dayRows = async () => (await owner.collection('dailyLogs').where('timestamp', '>=', Timestamp.fromDate(at(DAY, '00:00'))).where('timestamp', '<', Timestamp.fromDate(at('2026-12-11', '00:00'))).get()).docs;
const SHAKE_ID = 'ZaqyhnjpJzJ81ZkGlacw';
const OATS_ID = '7PvQTltSO0SbBTTttQnN';
const SHAKE = {
  mealLabel: 'Pea shake + chia', timestamp: Timestamp.fromDate(at(DAY, '07:40')),
  note: '3 scoops SOLO pea protein 210/45 · ½ c Kirkland nonfat Greek yogurt 75/13.5 · ¼ c oats 75/3 · frozen banana 77 g 69/1 · Pito, 1 scoop (17 g) 63/3 · chia, 1 tbsp 60/2.',
};
const LUNCH = [
  {
    day: DAY, time: '11:00', slot: 'lunch' as const, label: 'Fried chicken croissant sandwich (Swiss, lettuce, tomato, mustard)', kcal: 710, protein: 36,
    note: 'Estimated. Kirkland butter croissant 300/6 · fried chicken, breaded, ~3.5 oz 260/21 · Swiss cheese, melted 135/9 · lettuce, tomato, mustard 15/0.',
  },
  { day: DAY, time: '11:00', slot: 'lunch' as const, label: 'Cappuccino (whole milk, no sugar)', kcal: 110, protein: 5, note: 'Estimated.' },
];
const rows = await dayRows();
const shake = rows.find((d) => d.id === SHAKE_ID);
if (!shake || shake.get('calories') !== 552 || shake.get('protein') !== 68) s.problem(`row ${SHAKE_ID} is not the 552/68 shake`);
else {
  const patch: Record<string, unknown> = {};
  if (shake.get('mealLabel') !== SHAKE.mealLabel) {
    if (shake.get('mealLabel') !== 'Pea Protein Shake') s.problem(`row ${SHAKE_ID} is labelled "${shake.get('mealLabel')}"`);
    else patch.mealLabel = SHAKE.mealLabel;
  }
  if ((shake.get('timestamp') as Timestamp).toMillis() !== SHAKE.timestamp.toMillis()) patch.timestamp = SHAKE.timestamp;
  if (shake.get('note') !== SHAKE.note) {
    if (shake.get('note') != null) s.problem(`row ${SHAKE_ID} has a note: ${shake.get('note')}`);
    else patch.note = SHAKE.note;
  }
  if (shake.get('mealType') !== 'breakfast') s.problem(`row ${SHAKE_ID} is in ${shake.get('mealType')}`);
  if (Object.keys(patch).length) s.update(shake, patch, `row ${SHAKE_ID}: "Pea Protein Shake" 08:00 → "${SHAKE.mealLabel}" 07:40 + ingredient note (552/68 kept)`);
}
const oats = rows.find((d) => d.id === OATS_ID);
if (!oats || oats.get('calories') !== 301 || oats.get('protein') !== 12) s.problem(`row ${OATS_ID} (oatmeal 301/12) is not as read`);
for (const m of LUNCH) {
  const hit = rows.filter((d) => d.get('mealLabel') === m.label);
  if (hit.length > 1) s.problem(`${hit.length} rows "${m.label}"`);
  else if (hit.length === 1) { if (hit[0].get('calories') !== m.kcal || hit[0].get('protein') !== m.protein) s.problem(`"${m.label}" is stored with other numbers`); }
  else s.logMeal(owner, m);
}
const known = new Set([SHAKE_ID, OATS_ID]);
const other = rows.filter((d) => !known.has(d.id) && !LUNCH.some((m) => m.label === d.get('mealLabel')));
if (other.length) s.problem(`12/10 has rows the read did not show: ${other.map((d) => `"${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')}`).join(', ')}`);
if ((await owner.collection('dailyLogged').doc(DAY).get()).get('complete')) s.problem('12/10 is marked fully logged');

// ── Quick adds ──
for (const qa of [
  { name: 'Pea shake + chia', calories: 552, protein: 68 },
  { name: 'Kirkland butter croissant', calories: 300, protein: 6 },
  { name: 'Cappuccino (whole milk, no sugar)', calories: 110, protein: 5 },
]) {
  const q = await owner.collection('presets').where('name', '==', qa.name).get();
  if (q.size > 1) s.problem(`${q.size} Quick adds "${qa.name}"`);
  else if (q.size === 1) { if (q.docs[0].get('calories') !== qa.calories || q.docs[0].get('protein') !== qa.protein) s.problem(`"${qa.name}" is stored with other numbers`); }
  else if ((await owner.collection('customFoods').where('name', '==', qa.name).get()).size) s.problem(`"${qa.name}" exists in My Foods`);
  else s.saveMeal(owner, 'quickAdd', qa);
}

// ── Calendar: the week note ──
type Note = { from: string; to: string; label: string; note?: string };
const plan = JSON.parse(JSON.stringify(profile.get('homePlan'))) as Record<string, unknown> & { notes: Note[] };
const WEEK_OLD_LABEL = 'Tue 12/08 Leg (done) · Wed 12/09 rest · Thu 12/10 Pull · Mon 12/14 Push + tape';
const WEEK_OLD_NOTE = 'Tue 12/08: Leg Day, done a day early (moved from Wed 12/09). Wed 12/09: rest. Thu 12/10: Pull Day. Mon 12/14: Push Day; tape that morning (waist, neck, chest, 3 readings each). Smith calf raise (both legs) 90 lb, 2 clusters per session (6 a week).';
const WEEK: Note = {
  from: '2026-12-08', to: '2026-12-14', label: 'Tue 12/08 Leg (done) · Wed–Thu rest · Fri 12/11 Pull · Mon 12/14 Push + tape',
  note: 'Tue 12/08: Leg Day, done a day early (moved from Wed 12/09). Wed 12/09 and Thu 12/10: rest. Fri 12/11: Pull Day (moved from Thu 12/10). Mon 12/14: Push Day; tape that morning (waist, neck, chest, 3 readings each). Smith calf raise (both legs) 90 lb, 2 clusters per session (6 a week).',
};
const wk = plan.notes.filter((n) => n.from === '2026-12-08' && n.to === '2026-12-14');
if (wk.length !== 1) s.problem(`${wk.length} notes for the week of 12/08`);
else if (JSON.stringify(wk[0]) !== JSON.stringify(WEEK)) {
  if (wk[0].label !== WEEK_OLD_LABEL || wk[0].note !== WEEK_OLD_NOTE) s.problem(`the week note is not as read: "${wk[0].label}"`);
  else {
    const next = { ...plan, notes: plan.notes.map((n) => (n === wk[0] ? WEEK : n)) };
    const kept = homePlanOf({ homePlan: next });
    if (WEEK.label.length > 80 || WEEK.note!.length > 300 || kept?.notes?.length !== next.notes.length) s.problem(`week note too long or dropped (label ${WEEK.label.length}, note ${WEEK.note!.length})`);
    if (checkInToday(kept, '2026-12-14')?.date !== '2026-12-14') s.problem('the tape check-in is not Mon 12/14');
    if (!next.notes.some((n) => n.label === 'Mon 12/14 — volume review')) s.problem('the 12/14 volume review note is gone');
    s.update(profile, { homePlan: next }, `homePlan: week note "${WEEK_OLD_LABEL}" → "${WEEK.label}"`);
  }
}

s.note('left alone: weigh-in 151.8 (already stored) · "Oatmeal with peanut butter and banana" 301/12 at 08:00 (not in the request) · day open · targets · templates · trainingDays · steps (ADR-0024) · stph not opened');

await s.run({
  report: async () => {
    const r = await dayRows();
    for (const d of r) console.log(`${hm((d.get('timestamp') as Timestamp).toDate())} [${d.get('mealType')}] "${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')}`);
    console.log(`12/10 total ${r.reduce((a, d) => a + d.get('calories'), 0)}/${r.reduce((a, d) => a + d.get('protein'), 0)} · flag ${(await owner.collection('dailyLogged').doc(DAY).get()).get('complete') ?? 'unset'}`);
    const hp = homePlanOf((await owner.get()).data() as { homePlan?: unknown });
    console.log(`week note: ${hp?.notes?.find((n) => n.from === '2026-12-08' && n.to === '2026-12-14')?.label}`);
  },
});
