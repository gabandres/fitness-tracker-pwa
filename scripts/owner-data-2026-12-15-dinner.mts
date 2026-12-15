/**
 * Owner data, requested 2026-12-15 (America/Puerto_Rico): one dinner on 12/15
 * and a saved food. Nothing else on the account; no other account is opened.
 *
 * What the read found (2026-12-15): 12/15 holds breakfast "Pancakes" 571/66
 * [wVXG3nzj0a1pSqrVkVUM], lunch "88% lean beef … 154 g …" 456/47
 * [Di8Ud0nnunBb6u92c48Y] and, in the dinner slot at 14:34, "Tembleque" 321/0
 * [8V2x4mBYx5cdwTBNsqRR]. Tembleque is a different food, not this meal, so it
 * is left as it is and the dinner is a new row; any other dinner-slot row, or
 * a second beef/egg row, stops the script instead of adding a duplicate.
 * My Foods holds "Egg, medium (Grade A)" 60/6 [QkevTf0iZEBkytAwjM8a] (kept);
 * no Kirkland large egg, so one is saved beside it.
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-12-15-dinner.mts [--apply]
 */
import { Timestamp } from 'firebase-admin/firestore';
import { at, hm, open } from './lib/user-data.mts';

const DAY = '2026-12-15';
const UTC = '2026-12-15T22:05:00.000Z';
const FLOOR = 1850, PROTEIN = 135;
const KNOWN = new Set(['wVXG3nzj0a1pSqrVkVUM', 'Di8Ud0nnunBb6u92c48Y', '8V2x4mBYx5cdwTBNsqRR']);
const MEDIUM_EGG = 'QkevTf0iZEBkytAwjM8a';
const s = await open('owner-data-2026-12-15-dinner');
const owner = await s.user('gabrielandresbermudez@gmail.com');

const rows = async () => (await owner.collection('dailyLogs')
  .where('timestamp', '>=', Timestamp.fromDate(at(DAY, '00:00')))
  .where('timestamp', '<', Timestamp.fromDate(at('2026-12-16', '00:00')))
  .orderBy('timestamp').get()).docs;

const meal = { day: DAY, time: '18:05', slot: 'dinner' as const,
  label: '88% lean beef w/ onion + mushrooms 86 g + beets 51 g + 2 large eggs',
  kcal: 372, protein: 38, carbs: 6, fat: 21,
  note: 'Beef mix (88% lean ground beef w/ onion and mushrooms), 86 g cooked (weighed): 206/P24/C1/F11 (USDA 88% interpolated; over-logged as all beef) · Beets, cooked, 51 g (weighed): 22/P1/C5/F0 · Kirkland Signature organic eggs, Grade A large, ×2: 144/P13/C0/F10' };
const EGG = { name: 'Kirkland organic large egg', brand: 'Kirkland Signature', servingSize: 1, servingUnit: 'piece', calories: 72, protein: 6.3, carbs: 0, fat: 5 };

if (at(DAY, meal.time).toISOString() !== UTC) s.problem(`${meal.time} is ${at(DAY, meal.time).toISOString()}, not ${UTC}`);
const r0 = await rows();
for (const id of KNOWN) if (!r0.some((d) => d.id === id)) s.problem(`row ${id} read earlier is gone`);
const tembleque = r0.find((d) => d.id === '8V2x4mBYx5cdwTBNsqRR');
if (tembleque && (tembleque.get('mealLabel') !== 'Tembleque' || tembleque.get('calories') !== 321)) s.problem(`8V2x4… is now "${tembleque.get('mealLabel')}" ${tembleque.get('calories')}`);
const dinners = r0.filter((d) => !KNOWN.has(d.id) && (d.get('mealType') === 'dinner' || /beef|egg/i.test(d.get('mealLabel') ?? '')));
const done = dinners.length === 1 && dinners[0].get('mealLabel') === meal.label && dinners[0].get('calories') === meal.kcal
  && dinners[0].get('protein') === meal.protein && (dinners[0].get('timestamp') as Timestamp).toMillis() === at(DAY, meal.time).getTime();
if (!done) {
  if (dinners.length) s.problem(`already on ${DAY}: ${dinners.map((d) => `${d.id} "${d.get('mealLabel')}"`).join(', ')}`);
  else s.logMeal(owner, meal);
}

const medium = await owner.collection('customFoods').doc(MEDIUM_EGG).get();
if (!medium.exists || medium.get('calories') !== 60) s.problem(`medium egg ${MEDIUM_EGG} is not the 60 kcal row read earlier`);
const large = await owner.collection('customFoods').where('name', '==', EGG.name).get();
if (large.size > 1) s.problem(`${large.size} "${EGG.name}" rows`);
else if (large.size === 1) { const d = large.docs[0]; if (d.get('calories') !== EGG.calories || d.get('protein') !== EGG.protein) s.problem(`"${EGG.name}" is ${d.get('calories')}/${d.get('protein')}`); }
else if ((await owner.collection('presets').where('name', '==', EGG.name).get()).size) s.problem(`"${EGG.name}" is in Quick add`);
else s.saveMeal(owner, 'myFoods', EGG);

s.note('left alone: breakfast "Pancakes" · lunch · "Tembleque" (dinner slot, 14:34) · medium egg 60/6 · weigh-in · day flag · targets · no other account opened');

await s.run({
  report: async () => {
    const r = await rows();
    for (const d of r) console.log(`${d.id} ${hm((d.get('timestamp') as Timestamp).toDate())} ${(d.get('timestamp') as Timestamp).toDate().toISOString()} [${d.get('mealType')}] "${d.get('mealLabel')}" ${d.get('calories')} kcal P${d.get('protein')} C${d.get('carbs') ?? '–'} F${d.get('fat') ?? '–'}`);
    const k = r.reduce((a, d) => a + d.get('calories'), 0), p = r.reduce((a, d) => a + (d.get('protein') ?? 0), 0);
    console.log(`12/15 total ${k} kcal / ${p} g · left ${FLOOR - k} kcal to ${FLOOR}, ${PROTEIN - p} g to ${PROTEIN}`);
    for (const d of (await owner.collection('customFoods').where('name', 'in', [EGG.name, 'Egg, medium (Grade A)']).get()).docs) console.log(`My Foods "${d.get('name')}" ${d.get('calories')}/${d.get('protein')} C${d.get('carbs') ?? '–'} F${d.get('fat') ?? '–'} per ${d.get('servingSize')} ${d.get('servingUnit')} [${d.id}]`);
  },
});
