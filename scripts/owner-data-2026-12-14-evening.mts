/**
 * Owner data, requested 2026-12-14 (America/Puerto_Rico): three evening meals
 * on 12/14. Nothing else on the account; no other account is opened.
 *
 * What the read found (2026-12-14): 12/14 holds the 09:50 shake, the 14:15
 * lunch and a 15:18 "Unreal" snack (90/2, logged in the app); no bar, potatoes
 * or pizza, and 12/15 is empty. So three new rows. 21:00 and 21:15 local are
 * 12/15 in UTC; the day is the Puerto Rico one.
 * The request's pizza note arrived cut off after "Estimated ~100 g and log";
 * the note keeps the complete part only.
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-12-14-evening.mts [--apply]
 */
import { Timestamp } from 'firebase-admin/firestore';
import { at, hm, open } from './lib/user-data.mts';

const DAY = '2026-12-14';
const s = await open('owner-data-2026-12-14-evening');
const owner = await s.user('gabrielandresbermudez@gmail.com');

const rows = async () => (await owner.collection('dailyLogs')
  .where('timestamp', '>=', Timestamp.fromDate(at(DAY, '00:00')))
  .where('timestamp', '<', Timestamp.fromDate(at('2026-12-15', '00:00')))
  .orderBy('timestamp').get()).docs;
const day = await rows();

const MEALS = [
  { utc: '2026-12-14T22:30:00.000Z', like: /kirkland|protein bar/i,
    meal: { day: DAY, time: '18:30', slot: 'snack' as const, label: 'Kirkland protein bar', kcal: 190, protein: 21 } },
  { utc: '2026-12-15T01:00:00.000Z', like: /potato/i,
    meal: { day: DAY, time: '21:00', slot: 'dinner' as const, label: 'Potatoes 280 g + 88% lean ground beef 48 g', kcal: 367, protein: 18, carbs: 58, fat: 7,
      note: 'Boiled potatoes, seasoned, 280 g (weighed): 252/P5/C57/F1 (logged at 0.9 kcal/g to cover any drippings) · 88% lean ground beef w/ onion, 48 g cooked (weighed): 115/P13/C1/F6' } },
  { utc: '2026-12-15T01:15:00.000Z', like: /pizza/i,
    meal: { day: DAY, time: '21:15', slot: 'dinner' as const, label: 'Small homemade pizza (palm-size, estimated)', kcal: 280, protein: 12, carbs: 30, fat: 12,
      note: 'Homemade, not weighed. Estimated ~100 g.', estimated: true } },
];

for (const { utc, like, meal } of MEALS) {
  if (at(DAY, meal.time).toISOString() !== utc) s.problem(`${meal.time} is ${at(DAY, meal.time).toISOString()}, not ${utc}`);
  const same = day.filter((d) => like.test(d.get('mealLabel') ?? ''));
  const done = same.length === 1 && same[0].get('mealLabel') === meal.label && same[0].get('calories') === meal.kcal
    && same[0].get('protein') === meal.protein && (same[0].get('timestamp') as Timestamp).toMillis() === at(DAY, meal.time).getTime();
  if (done) continue;
  if (same.length) s.problem(`already on ${DAY}: ${same.map((d) => `${d.id} "${d.get('mealLabel')}"`).join(', ')}`);
  else s.logMeal(owner, meal);
}

s.note('left alone: shake, lunch, "Unreal" snack · weigh-in · day flag · targets · no other account opened');

await s.run({
  report: async () => {
    const r = await rows();
    for (const d of r) console.log(`${d.id} ${hm((d.get('timestamp') as Timestamp).toDate())} ${(d.get('timestamp') as Timestamp).toDate().toISOString()} [${d.get('mealType')}] "${d.get('mealLabel')}" ${d.get('calories')} kcal P${d.get('protein')} C${d.get('carbs') ?? '–'} F${d.get('fat') ?? '–'}${d.get('estimateQuality') ? ` (${d.get('estimateQuality')})` : ''}${d.get('note') ? ` note:"${d.get('note')}"` : ''}`);
    const k = r.reduce((a, d) => a + d.get('calories'), 0), p = r.reduce((a, d) => a + (d.get('protein') ?? 0), 0);
    console.log(`12/14 total ${k} kcal / ${p} g · target 1850/135`);
  },
});
