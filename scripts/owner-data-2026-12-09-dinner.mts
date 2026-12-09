/**
 * Owner data, requested 2026-12-09 (America/Puerto_Rico): the 12/09 dinner and
 * its Quick add. stph is not opened.
 *
 * What the read found (2026-12-09):
 *   Targets     2000/135, range 1,950–2,200 / protein floor 110, phase
 *               maintenance: already applied (owner-data-2026-12-09-recomp-
 *               target-2000.mts) → checked, not written.
 *   12/09       "Pea shake" 08:00 492/66 [qOBGoQvrEKXWKdWtMr49] (the request
 *               names it by its Quick add name; already logged → kept as is) ·
 *               QDOBA burrito 12:15 825/55, estimated [w5wmT7CbC9wrNqa9o95N] →
 *               kept · "Unreal" 13:06 90/2 [H4WHfo0GpudVYghccJGU], logged in
 *               the app, not in the request → kept. Dinner absent → logged
 *               17:20. The day stays open (one more entry expected).
 *   Quick add   no "Oatmeal with PB and banana (plain)" → added to presets,
 *               beside the protein-oats Quick adds (all left unchanged).
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-12-09-dinner.mts [--apply]
 */
import { Timestamp } from 'firebase-admin/firestore';
import { at, hm, open } from './lib/user-data.mts';

const DAY = '2026-12-09';
const s = await open('owner-data-2026-12-09-dinner');
const owner = await s.user('gabrielandresbermudez@gmail.com');
const profile = await owner.get();

for (const [k, v] of Object.entries({ manualCaloriesTarget: 2000, manualProteinTarget: 135, calorieFloor: 2000 })) {
  if (profile.get(k) !== v) s.problem(`${k} is ${profile.get(k)}, not ${v}`);
}
const w = (profile.get('homePlan')?.nutrition ?? []).find((x: { from: string }) => x.from === DAY);
if (!w || w.kcalMin !== 1950 || w.kcalMax !== 2200 || w.proteinTarget !== 135 || w.proteinFloor !== 110) s.problem(`the 12/09 range is ${JSON.stringify(w)}`);

const dayRows = async () => (await owner.collection('dailyLogs').where('timestamp', '>=', Timestamp.fromDate(at(DAY, '00:00'))).where('timestamp', '<', Timestamp.fromDate(at('2026-12-10', '00:00'))).get()).docs;
const KNOWN: Record<string, [number, number]> = {
  qOBGoQvrEKXWKdWtMr49: [492, 66],
  w5wmT7CbC9wrNqa9o95N: [825, 55],
  H4WHfo0GpudVYghccJGU: [90, 2],
};
const DINNER = {
  day: DAY, time: '17:20', slot: 'dinner' as const, label: 'Oatmeal with peanut butter and banana', kcal: 301, protein: 12,
  note: 'Oats ½ c 150/5 · Costco organic peanut butter, 1 level tbsp 90/4 · banana 40 g 36/0.5 · low-fat milk ¼ c 25/2. No egg whites, PBfit, Greek yogurt, berries or chia.',
};
const rows = await dayRows();
for (const [id, [k, p]] of Object.entries(KNOWN)) if (!rows.some((d) => d.id === id && d.get('calories') === k && d.get('protein') === p)) s.problem(`row ${id} ${k}/${p} is not as read`);
const hit = rows.filter((d) => d.get('mealLabel') === DINNER.label);
const other = rows.filter((d) => !(d.id in KNOWN) && d.get('mealLabel') !== DINNER.label);
if (other.length) s.problem(`12/09 has rows the read did not show: ${other.map((d) => `"${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')}`).join(', ')}`);
if (hit.length > 1) s.problem(`${hit.length} dinner rows`);
else if (hit.length === 1) { if (hit[0].get('calories') !== DINNER.kcal || hit[0].get('protein') !== DINNER.protein) s.problem('the dinner is stored with other numbers'); }
else s.logMeal(owner, DINNER);

const QA = { name: 'Oatmeal with PB and banana (plain)', calories: 301, protein: 12 };
const qa = await owner.collection('presets').where('name', '==', QA.name).get();
if (qa.size > 1) s.problem(`${qa.size} Quick adds "${QA.name}"`);
else if (qa.size === 1) { if (qa.docs[0].get('calories') !== 301 || qa.docs[0].get('protein') !== 12) s.problem(`"${QA.name}" is stored with other numbers`); }
else if ((await owner.collection('customFoods').where('name', '==', QA.name).get()).size) s.problem(`"${QA.name}" exists in My Foods`);
else s.saveMeal(owner, 'quickAdd', QA);

if ((await owner.collection('dailyLogged').doc(DAY).get()).get('complete')) s.problem('12/09 is marked fully logged');

s.note('left alone: breakfast label "Pea shake" · lunch · "Unreal" 90/2 · 12/09 left open · protein-oats Quick adds · targets · steps (ADR-0024) · stph not opened');

await s.run({
  report: async () => {
    const r = await dayRows();
    for (const d of r) console.log(`${hm((d.get('timestamp') as Timestamp).toDate())} [${d.get('mealType')}] "${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')}`);
    console.log(`12/09 total ${r.reduce((a, d) => a + d.get('calories'), 0)}/${r.reduce((a, d) => a + d.get('protein'), 0)}`);
    console.log(`Quick add: ${(await owner.collection('presets').where('name', '==', QA.name).get()).docs.map((d) => `${d.get('calories')}/${d.get('protein')}`).join(', ')}`);
  },
});
