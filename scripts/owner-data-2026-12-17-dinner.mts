/**
 * Owner data, requested 2026-12-17 (America/Puerto_Rico): one dinner on 12/17
 * at 20:40 local (00:40 UTC on 12/18), kept on the local day 12/17. Nothing
 * else on the account; no other account is opened.
 *
 * What the read found (2026-12-17): breakfast "Casein Bowl" 315/32
 * [xHFSauAhJOTEbeVYNVUV], snack "Kirkland PB" 190/21 [1Pq9VylzqNKxI4LAwJHk],
 * lunch "Roasted chicken thighs (skinless) + roasted sweet potato (estimated)"
 * 535/43 [JvcporXUYyCdKNM6I7Be], snack "macadamian cookie" 103/1
 * [Eq4dlL5XTnCxdlEjVyew]. No dinner, so the dinner is a new row; any other
 * dinner-slot or beef row stops the script instead of adding a second.
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-12-17-dinner.mts [--apply]
 */
import { Timestamp } from 'firebase-admin/firestore';
import { at, hm, open } from './lib/user-data.mts';

const DAY = '2026-12-17';
const UTC = '2026-12-18T00:40:00.000Z';
const FLOOR = 1850, PROTEIN = 135;
const KNOWN = new Set(['xHFSauAhJOTEbeVYNVUV', '1Pq9VylzqNKxI4LAwJHk', 'JvcporXUYyCdKNM6I7Be', 'Eq4dlL5XTnCxdlEjVyew']);
const s = await open('owner-data-2026-12-17-dinner');
const owner = await s.user('gabrielandresbermudez@gmail.com');

const rows = async () => (await owner.collection('dailyLogs')
  .where('timestamp', '>=', Timestamp.fromDate(at(DAY, '00:00')))
  .where('timestamp', '<', Timestamp.fromDate(at('2026-12-18', '00:00')))
  .orderBy('timestamp').get()).docs;

const meal = { day: DAY, time: '20:40', slot: 'dinner' as const,
  label: '88% lean ground beef 75 g + roasted sweet potato 203 g',
  kcal: 180 + 195, protein: 21 + 4,
  note: '88% lean ground beef, cooked, 75 g (weighed): 180/21 (USDA 88% interpolated, 2.40 kcal/g, 0.28 g P/g) · Roasted sweet potato, seasoned, leftover, 203 g (weighed): 195/4' };
if (meal.kcal !== 375 || meal.protein !== 25) s.problem(`items add up to ${meal.kcal}/${meal.protein}, not 375/25`);
if (at(DAY, meal.time).toISOString() !== UTC) s.problem(`${meal.time} is ${at(DAY, meal.time).toISOString()}, not ${UTC}`);

const r0 = await rows();
for (const id of KNOWN) if (!r0.some((d) => d.id === id)) s.problem(`row ${id} read earlier is gone`);
const dinners = r0.filter((d) => !KNOWN.has(d.id) && (d.get('mealType') === 'dinner' || /beef/i.test(d.get('mealLabel') ?? '')));
const done = dinners.length === 1 && dinners[0].get('mealLabel') === meal.label && dinners[0].get('calories') === meal.kcal
  && dinners[0].get('protein') === meal.protein && dinners[0].get('note') === meal.note && dinners[0].get('mealType') === 'dinner'
  && (dinners[0].get('timestamp') as Timestamp).toMillis() === at(DAY, meal.time).getTime();
if (!done) {
  if (dinners.length) s.problem(`already on ${DAY}: ${dinners.map((d) => `${d.id} "${d.get('mealLabel')}"`).join(', ')}`);
  else s.logMeal(owner, meal);
}

s.note('left alone: breakfast, both snacks, lunch · weigh-in · day flag · targets · no other account opened');

await s.run({
  report: async () => {
    const r = await rows();
    for (const d of r) console.log(`${d.id} ${hm((d.get('timestamp') as Timestamp).toDate())} ${(d.get('timestamp') as Timestamp).toDate().toISOString()} [${d.get('mealType')}] "${d.get('mealLabel')}" ${d.get('calories')} kcal P${d.get('protein')}`);
    const k = r.reduce((a, d) => a + d.get('calories'), 0), p = r.reduce((a, d) => a + (d.get('protein') ?? 0), 0);
    console.log(`dinner rows: ${r.filter((d) => d.get('mealType') === 'dinner').length}`);
    console.log(`12/17 total ${k} kcal / ${p} g · left ${FLOOR - k} kcal to ${FLOOR}, ${PROTEIN - p} g to ${PROTEIN}`);
  },
});
