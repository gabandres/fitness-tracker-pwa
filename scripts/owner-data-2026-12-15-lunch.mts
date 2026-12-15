/**
 * Owner data, requested 2026-12-15 (America/Puerto_Rico): one lunch on 12/15.
 * Nothing else on the account; no other account is opened.
 *
 * What the read found (2026-12-15): 12/15 holds only the 09:15 breakfast
 * "Pancakes" (571/66). No lunch, so one new row. If a lunch is there by the
 * time this runs, it stops and names the row instead of adding a second.
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-12-15-lunch.mts [--apply]
 */
import { Timestamp } from 'firebase-admin/firestore';
import { at, hm, open } from './lib/user-data.mts';

const DAY = '2026-12-15';
const UTC = '2026-12-15T17:35:00.000Z';
const FLOOR = 1850, PROTEIN = 135;
const s = await open('owner-data-2026-12-15-lunch');
const owner = await s.user('gabrielandresbermudez@gmail.com');

const rows = async () => (await owner.collection('dailyLogs')
  .where('timestamp', '>=', Timestamp.fromDate(at(DAY, '00:00')))
  .where('timestamp', '<', Timestamp.fromDate(at('2026-12-16', '00:00')))
  .orderBy('timestamp').get()).docs;

const meal = { day: DAY, time: '13:35', slot: 'lunch' as const,
  label: '88% lean beef w/ onion + mushrooms 154 g + beets 105 g + steamed veg 133 g',
  kcal: 456, protein: 47, carbs: 19, fat: 21,
  note: 'Beef mix (88% lean ground beef w/ onion and mushrooms), 154 g cooked (weighed): 370/P42/C1/F20 (USDA 88% interpolated; over-logged as all beef) · Beets, cooked, 105 g (259 − 154): 46/P2/C10/F0 · Steamed cauliflower/broccoli/carrots, 133 g (392 − 259): 40/P3/C8/F1' };

if (at(DAY, meal.time).toISOString() !== UTC) s.problem(`${meal.time} is ${at(DAY, meal.time).toISOString()}, not ${UTC}`);
const lunches = (await rows()).filter((d) => d.get('mealType') === 'lunch' || /beef|beets/i.test(d.get('mealLabel') ?? ''));
const done = lunches.length === 1 && lunches[0].get('mealLabel') === meal.label && lunches[0].get('calories') === meal.kcal
  && lunches[0].get('protein') === meal.protein && (lunches[0].get('timestamp') as Timestamp).toMillis() === at(DAY, meal.time).getTime();
if (!done) {
  if (lunches.length) s.problem(`already on ${DAY}: ${lunches.map((d) => `${d.id} "${d.get('mealLabel')}"`).join(', ')}`);
  else s.logMeal(owner, meal);
}

s.note('left alone: breakfast "Pancakes" · weigh-in · day flag · targets · no other account opened');

await s.run({
  report: async () => {
    const r = await rows();
    for (const d of r) console.log(`${d.id} ${hm((d.get('timestamp') as Timestamp).toDate())} ${(d.get('timestamp') as Timestamp).toDate().toISOString()} [${d.get('mealType')}] "${d.get('mealLabel')}" ${d.get('calories')} kcal P${d.get('protein')} C${d.get('carbs') ?? '–'} F${d.get('fat') ?? '–'}${d.get('note') ? ` note:"${d.get('note')}"` : ''}`);
    const k = r.reduce((a, d) => a + d.get('calories'), 0), p = r.reduce((a, d) => a + (d.get('protein') ?? 0), 0);
    console.log(`12/15 total ${k} kcal / ${p} g · left ${FLOOR - k} kcal to ${FLOOR}, ${PROTEIN - p} g to ${PROTEIN}`);
  },
});
