/**
 * Owner data, requested 2026-12-18 (America/Puerto_Rico): lunch on 12/18,
 * one lunch-slot row that day. No other account is opened.
 *
 * What the read found (2026-12-18): only breakfast "Egg scramble …" 490/49
 * [zhF0SSuk1hNrNeyccBzr]; no lunch, so the lunch is a new row. Any other
 * lunch-slot or chicken/veg-mix row stops the script.
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-12-18-lunch.mts [--apply]
 */
import { Timestamp } from 'firebase-admin/firestore';
import { at, hm, open } from './lib/user-data.mts';

const DAY = '2026-12-18';
const UTC = '2026-12-18T18:05:00.000Z';
const FLOOR = 1850, PROTEIN = 135;
const s = await open('owner-data-2026-12-18-lunch');
const owner = await s.user('gabrielandresbermudez@gmail.com');

const rows = async () => (await owner.collection('dailyLogs')
  .where('timestamp', '>=', Timestamp.fromDate(at(DAY, '00:00')))
  .where('timestamp', '<', Timestamp.fromDate(at('2026-12-19', '00:00')))
  .orderBy('timestamp').get()).docs;

const items: [string, number, number][] = [
  ['Chicken thigh, skinless, roasted, 100 g cooked (weighed) (~2.1 kcal/g, 0.26 g P/g)', 210, 26],
  ['Kirkland Organic Frozen Veg Mix, steamed, 285 g (weighed; plate 385 − chicken 100), label 35 kcal / 3 g P per 1 c (122 g) = 0.287 kcal/g', 82, 7],
];
const meal = { day: DAY, time: '14:05', slot: 'lunch' as const,
  label: 'Chicken thigh 100 g + Kirkland organic veg mix 285 g',
  kcal: 292, protein: 33,
  note: items.map(([n, k, p]) => `${n}: ${k}/${p}`).join(' · ') };
const sumK = items.reduce((a, i) => a + i[1], 0), sumP = items.reduce((a, i) => a + i[2], 0);
if (sumK !== meal.kcal || sumP !== meal.protein) s.problem(`items add up to ${sumK}/${sumP}, not ${meal.kcal}/${meal.protein}`);
if (at(DAY, meal.time).toISOString() !== UTC) s.problem(`${meal.time} is ${at(DAY, meal.time).toISOString()}, not ${UTC}`);

const r0 = await rows();
const mine = r0.filter((d) => d.get('mealType') === 'lunch' || /chicken thigh|veg mix/i.test(d.get('mealLabel') ?? ''));
const done = mine.length === 1 && mine[0].get('mealLabel') === meal.label && mine[0].get('calories') === meal.kcal
  && mine[0].get('protein') === meal.protein && mine[0].get('note') === meal.note && mine[0].get('mealType') === 'lunch'
  && (mine[0].get('timestamp') as Timestamp).toMillis() === at(DAY, meal.time).getTime();
if (!done) {
  if (mine.length) s.problem(`already on ${DAY}: ${mine.map((d) => `${d.id} "${d.get('mealLabel')}"`).join(', ')}`);
  else s.logMeal(owner, meal);
}
s.note('left alone: breakfast · weigh-in · day flag (day still open) · targets · no other account opened');

await s.run({
  report: async () => {
    const r = await rows();
    for (const d of r) console.log(`${d.id} ${hm((d.get('timestamp') as Timestamp).toDate())} ${(d.get('timestamp') as Timestamp).toDate().toISOString()} [${d.get('mealType')}] "${d.get('mealLabel')}" ${d.get('calories')} kcal P${d.get('protein')}`);
    const k = r.reduce((a, d) => a + d.get('calories'), 0), p = r.reduce((a, d) => a + (d.get('protein') ?? 0), 0);
    console.log(`lunch rows: ${r.filter((d) => d.get('mealType') === 'lunch').length}`);
    console.log(`12/18 total ${k} kcal / ${p} g · left ${FLOOR - k} kcal to ${FLOOR}, ${PROTEIN - p} g to ${PROTEIN}`);
  },
});
