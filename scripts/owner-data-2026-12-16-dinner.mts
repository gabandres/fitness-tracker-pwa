/**
 * Owner data, requested 2026-12-16 (America/Puerto_Rico): one dinner on 12/16.
 * Nothing else on the account; no other account is opened.
 *
 * What the read found (2026-12-16): 12/16 holds breakfast "Protein" 492/66
 * [jyDdVCeJL0LnNJctiDgP] and lunch "Mesón" 1180/35 [QZnpxpFWOmemusHdDJZf].
 * No pancake row on 12/16, so the dinner is a new row; a pancake or other
 * dinner-slot row appearing first stops the script instead of adding a second.
 * Batch: "Pancake Build C — double (2026-12-11)", 2,451 kcal / 283.4 g over
 * 1,446 g cooled = 1.695 kcal/g, 0.196 g/g; 151 g → 255.9 / 29.6 → 256 / 30.
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-12-16-dinner.mts [--apply]
 */
import { Timestamp } from 'firebase-admin/firestore';
import { at, hm, open } from './lib/user-data.mts';

const DAY = '2026-12-16';
const UTC = '2026-12-16T22:30:00.000Z';
const FLOOR = 1850, PROTEIN = 135;
const KNOWN = new Set(['jyDdVCeJL0LnNJctiDgP', 'QZnpxpFWOmemusHdDJZf']);
const s = await open('owner-data-2026-12-16-dinner');
const owner = await s.user('gabrielandresbermudez@gmail.com');

const rows = async () => (await owner.collection('dailyLogs')
  .where('timestamp', '>=', Timestamp.fromDate(at(DAY, '00:00')))
  .where('timestamp', '<', Timestamp.fromDate(at('2026-12-17', '00:00')))
  .orderBy('timestamp').get()).docs;

const G = 151, KCAL_G = 2451 / 1446, P_G = 283.4 / 1446;
const meal = { day: DAY, time: '18:30', slot: 'dinner' as const,
  label: 'Protein pancake, Build C double, 151 g',
  kcal: Math.round(G * KCAL_G), protein: Math.round(G * P_G),
  note: 'Pancake 151 g from batch "Pancake Build C — double (2026-12-11)" (2,451 kcal / 283.4 g protein, 1,446 g cooled = 1.695 kcal/g, 0.196 g/g): 256 kcal, P30. Carbs and fat not on the batch record (not counted).' };
if (meal.kcal !== 256 || meal.protein !== 30) s.problem(`151 g computes to ${meal.kcal}/${meal.protein}, not 256/30`);

if (at(DAY, meal.time).toISOString() !== UTC) s.problem(`${meal.time} is ${at(DAY, meal.time).toISOString()}, not ${UTC}`);
const r0 = await rows();
for (const id of KNOWN) if (!r0.some((d) => d.id === id)) s.problem(`row ${id} read earlier is gone`);
const dinners = r0.filter((d) => !KNOWN.has(d.id) && (d.get('mealType') === 'dinner' || /pancake/i.test(d.get('mealLabel') ?? '')));
const done = dinners.length === 1 && dinners[0].get('mealLabel') === meal.label && dinners[0].get('calories') === meal.kcal
  && dinners[0].get('protein') === meal.protein && (dinners[0].get('timestamp') as Timestamp).toMillis() === at(DAY, meal.time).getTime();
if (!done) {
  if (dinners.length) s.problem(`already on ${DAY}: ${dinners.map((d) => `${d.id} "${d.get('mealLabel')}"`).join(', ')}`);
  else s.logMeal(owner, meal);
}

s.note('left alone: breakfast "Protein" · lunch "Mesón" · weigh-in · day flag · targets · My Foods · no other account opened');

await s.run({
  report: async () => {
    const r = await rows();
    for (const d of r) console.log(`${d.id} ${hm((d.get('timestamp') as Timestamp).toDate())} ${(d.get('timestamp') as Timestamp).toDate().toISOString()} [${d.get('mealType')}] "${d.get('mealLabel')}" ${d.get('calories')} kcal P${d.get('protein')}`);
    const k = r.reduce((a, d) => a + d.get('calories'), 0), p = r.reduce((a, d) => a + (d.get('protein') ?? 0), 0);
    console.log(`12/16 total ${k} kcal / ${p} g · vs ${FLOOR} floor ${k - FLOOR >= 0 ? '+' : ''}${k - FLOOR} kcal · vs ${PROTEIN} g ${p - PROTEIN >= 0 ? '+' : ''}${p - PROTEIN} g`);
  },
});
