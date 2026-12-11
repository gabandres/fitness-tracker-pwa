/**
 * Owner data, requested 2026-12-11 (America/Puerto_Rico): the 12/11 breakfast.
 * Nothing else on the account; no other account is opened.
 *
 * What the read found (2026-12-11): 12/11 has no rows (so no breakfast to
 * duplicate); weigh-in 152.8 already stored → not written. The row is built by
 * core's `toLogDoc`, the writer the app's own log path uses; totals, remaining
 * and the weekly recap are computed from `dailyLogs` on the device, so they
 * pick it up. Eggs at the carton's 60 kcal / 6 g each (owner, 2026-12-11: not
 * the 256/22.4 first sent); egg fat 15.5 is derived (60 − 24 protein − 1.2
 * carbs, ÷ 9 per egg). Total 458 kcal, protein 51.5 → 52. Log rows have no sodium or saturated-fat field: those go in the
 * note (no schema change).
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-12-11-breakfast.mts [--apply]
 */
import { Timestamp } from 'firebase-admin/firestore';
import { at, hm, open } from './lib/user-data.mts';

const DAY = '2026-12-11';
const s = await open('owner-data-2026-12-11-breakfast');
const owner = await s.user('gabrielandresbermudez@gmail.com');

const MEAL = {
  day: DAY, time: '11:00', slot: 'breakfast' as const,
  label: '4 eggs + cottage cheese + egg whites + mushrooms & onions',
  kcal: 458, protein: 52, carbs: 12, fat: 22,
  note: '4 medium eggs (carton: 60 kcal, 6 g protein each) 240 kcal P24 C1.2 F15.5 · Daisy 2% cottage cheese, ½ c 90 P13 C5 F2.5 · liquid egg whites, ½ c 63 P13 C0.9 F0.2 · mushrooms + onions, diced (~½ c + ¼ c, unweighed, over-logged) 30 P1.5 C5 F0.2 · butter, pan swipe (~1 tsp, over-logged) 35 P0 C0 F3.8. Estimated sodium ~875 mg; saturated fat ~10 g.',
};
if (at(DAY, MEAL.time).toISOString() !== '2026-12-11T15:00:00.000Z') s.problem(`11:00 is ${at(DAY, MEAL.time).toISOString()}`);

const dayRows = async () => (await owner.collection('dailyLogs').where('timestamp', '>=', Timestamp.fromDate(at(DAY, '00:00'))).where('timestamp', '<', Timestamp.fromDate(at('2026-12-12', '00:00'))).get()).docs;
const rows = await dayRows();
const hit = rows.filter((d) => d.get('mealLabel') === MEAL.label);
const breakfasts = rows.filter((d) => d.get('mealType') === 'breakfast' && d.get('mealLabel') !== MEAL.label);
if (breakfasts.length) s.problem(`12/11 already has a breakfast: ${breakfasts.map((d) => `"${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')} [${d.id}]`).join(', ')}`);
if (hit.length > 1) s.problem(`${hit.length} rows "${MEAL.label}"`);
else if (hit.length === 1) {
  const d = hit[0];
  if (d.get('calories') !== 458 || d.get('protein') !== 52 || d.get('carbs') !== 12 || d.get('fat') !== 22) s.problem('the breakfast is stored with other numbers');
} else s.logMeal(owner, MEAL);

const w = await owner.collection('dailyWeights').doc(DAY).get();
if (w.get('weight') !== 152.8) s.problem(`dailyWeights/${DAY} is ${w.get('weight')}, not 152.8`);

s.note('left alone: weigh-in 152.8 · day flag · targets · every other row · stph not opened');

await s.run({
  report: async () => {
    const r = await dayRows();
    for (const d of r) console.log(`${d.id} ${hm((d.get('timestamp') as Timestamp).toDate())} ${(d.get('timestamp') as Timestamp).toDate().toISOString()} [${d.get('mealType')}] "${d.get('mealLabel')}" ${d.get('calories')} kcal P${d.get('protein')} C${d.get('carbs')} F${d.get('fat')}`);
    const k = r.reduce((a, d) => a + d.get('calories'), 0), p = r.reduce((a, d) => a + (d.get('protein') ?? 0), 0);
    console.log(`12/11 total ${k}/${p} · vs 2000/135: ${2000 - k} kcal and ${135 - p} g to go`);
  },
});
