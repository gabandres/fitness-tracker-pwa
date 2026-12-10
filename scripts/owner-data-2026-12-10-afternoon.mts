/**
 * Owner data, requested 2026-12-10 (America/Puerto_Rico): the 12/10 dinner and
 * snack, and a cooked ground-beef food. stph is not opened.
 *
 * What the read found (2026-12-10, afternoon):
 *   Targets     2000/135, range 1,950–2,200 / protein floor 110 → checked.
 *   12/10       3 rows, 1,372/109, weigh-in 151.8: shake 07:40, sandwich and
 *               cappuccino 11:00 (owner-data-2026-12-10-meals.mts) → kept.
 *               The app-copied oatmeal row (7PvQTltSO0SbBTTttQnN) is gone:
 *               the owner removed it in the app. Dinner 15:20 and "Unreal"
 *               16:00 absent → logged. The day stays open (one more meal).
 *   My Foods    "Kirkland 88/12 ground beef, raw" 210/22 per 112 g → kept.
 *               No cooked entry → added per 100 g: 250 kcal / 27 g (the
 *               owner's 2.5 kcal/g, 0.27 g/g, pan juices kept). Fat 16 g is
 *               derived, not stated: the raw fat (13 g / 112 g) of the ~145 g
 *               raw that cooks to ~105 g, per 100 g cooked; 27·4 + 16·9 = 252.
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-12-10-afternoon.mts [--apply]
 */
import { Timestamp } from 'firebase-admin/firestore';
import { at, hm, open } from './lib/user-data.mts';

const DAY = '2026-12-10';
const s = await open('owner-data-2026-12-10-afternoon');
const owner = await s.user('gabrielandresbermudez@gmail.com');
const profile = await owner.get();

for (const [k, v] of Object.entries({ manualCaloriesTarget: 2000, manualProteinTarget: 135, calorieFloor: 2000 })) {
  if (profile.get(k) !== v) s.problem(`${k} is ${profile.get(k)}, not ${v}`);
}

const dayRows = async () => (await owner.collection('dailyLogs').where('timestamp', '>=', Timestamp.fromDate(at(DAY, '00:00'))).where('timestamp', '<', Timestamp.fromDate(at('2026-12-11', '00:00'))).get()).docs;
const KNOWN: Record<string, [number, number]> = {
  ZaqyhnjpJzJ81ZkGlacw: [552, 68],
  UQOzGNFGAdMQdXTRVjYE: [710, 36],
  soXHiy01MKSQL6rKyO2n: [110, 5],
};
const NEW = [
  {
    day: DAY, time: '15:20', slot: 'dinner' as const, label: 'Ground beef, vegetables and sweet potato', kcal: 430, protein: 35,
    note: 'Kirkland 88/12 ground beef, 105 g cooked (~145 g raw) 265/28 · broccoli, cauliflower, carrot, 268 g 85/6 · sweet potato, air-fried, 70 g 80/1.',
  },
  { day: DAY, time: '16:00', slot: 'snack' as const, label: 'Unreal', kcal: 90, protein: 2 },
];
const rows = await dayRows();
for (const [id, [k, p]] of Object.entries(KNOWN)) if (!rows.some((d) => d.id === id && d.get('calories') === k && d.get('protein') === p)) s.problem(`row ${id} ${k}/${p} is not as read`);
const other = rows.filter((d) => !(d.id in KNOWN) && !NEW.some((m) => m.label === d.get('mealLabel')));
if (other.length) s.problem(`12/10 has rows the read did not show: ${other.map((d) => `"${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')}`).join(', ')}`);
for (const m of NEW) {
  const hit = rows.filter((d) => d.get('mealLabel') === m.label);
  if (hit.length > 1) s.problem(`${hit.length} rows "${m.label}"`);
  else if (hit.length === 1) { if (hit[0].get('calories') !== m.kcal || hit[0].get('protein') !== m.protein) s.problem(`"${m.label}" is stored with other numbers`); }
  else s.logMeal(owner, m);
}

const RAW = 'Kirkland 88/12 ground beef, raw';
const raw = await owner.collection('customFoods').where('name', '==', RAW).get();
if (raw.size !== 1 || raw.docs[0].get('calories') !== 210 || raw.docs[0].get('protein') !== 22) s.problem(`"${RAW}" is not the one entry read (210/22)`);

const FOOD = { name: 'Kirkland 88/12 ground beef, cooked', calories: 250, protein: 27, fat: 16, servingSize: 100, servingUnit: 'g' as const };
const food = await owner.collection('customFoods').where('name', '==', FOOD.name).get();
if (food.size > 1) s.problem(`${food.size} My Foods "${FOOD.name}"`);
else if (food.size === 1) { const d = food.docs[0]; if (d.get('calories') !== 250 || d.get('protein') !== 27 || d.get('servingSize') !== 100) s.problem(`"${FOOD.name}" is stored with other numbers`); }
else s.saveMeal(owner, 'myFoods', FOOD);

if ((await owner.collection('dailyLogged').doc(DAY).get()).get('complete')) s.problem('12/10 is marked fully logged');

s.note('left alone: weigh-in 151.8 · breakfast · lunch · raw ground beef food · 12/10 left open · targets · steps (ADR-0024) · stph not opened');

await s.run({
  report: async () => {
    const r = await dayRows();
    for (const d of r) console.log(`${hm((d.get('timestamp') as Timestamp).toDate())} [${d.get('mealType')}] "${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')}`);
    console.log(`12/10 total ${r.reduce((a, d) => a + d.get('calories'), 0)}/${r.reduce((a, d) => a + d.get('protein'), 0)} · flag ${(await owner.collection('dailyLogged').doc(DAY).get()).exists ? 'set' : 'unset'}`);
    for (const d of (await owner.collection('customFoods').where('name', 'in', [RAW, FOOD.name]).get()).docs) console.log(`My Foods "${d.get('name')}" ${d.get('calories')}/${d.get('protein')} per ${d.get('servingSize')} ${d.get('servingUnit')}`);
  },
});
