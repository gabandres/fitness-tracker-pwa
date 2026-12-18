/**
 * Owner data, requested 2026-12-18 (America/Puerto_Rico): the morning weigh-in
 * and breakfast on 12/18. No other account is opened.
 *
 * What the read found (2026-12-18): no log rows on 12/18; dailyWeights/2026-12-18
 * already 150 (the requested 150.0 lb), so the weigh-in plans nothing. The
 * breakfast is a new row; any breakfast-slot or egg-scramble row stops the script.
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-12-18-breakfast-weight.mts [--apply]
 */
import { Timestamp } from 'firebase-admin/firestore';
import { at, hm, open } from './lib/user-data.mts';

const DAY = '2026-12-18';
const UTC = '2026-12-18T12:30:00.000Z';
const FLOOR = 1850, PROTEIN = 135;
const WEIGHT = 150;
const s = await open('owner-data-2026-12-18-breakfast-weight');
const owner = await s.user('gabrielandresbermudez@gmail.com');

const rows = async () => (await owner.collection('dailyLogs')
  .where('timestamp', '>=', Timestamp.fromDate(at(DAY, '00:00')))
  .where('timestamp', '<', Timestamp.fromDate(at('2026-12-19', '00:00')))
  .orderBy('timestamp').get()).docs;

const items: [string, number, number][] = [
  ['3 medium eggs', 192, 17],
  ['½ c Daisy 2% cottage cheese', 90, 13],
  ['½ c liquid egg whites', 63, 13],
  ['1 Kirkland cheddar slice', 80, 5],
  ['Mushrooms + onions, unweighed', 30, 1.5],
  ['Butter swipe, ~1 tsp', 35, 0],
];
const meal = { day: DAY, time: '08:30', slot: 'breakfast' as const,
  label: 'Egg scramble (3 medium eggs + cottage + egg whites + cheddar)',
  kcal: 490, protein: 49,
  note: `Sat fat ~11 g, sodium ~1,000 mg. · ${items.map(([n, k, p]) => `${n}: ${k}/${p}`).join(' · ')}` };
const sumK = items.reduce((a, i) => a + i[1], 0);
if (sumK !== meal.kcal) s.problem(`items add up to ${sumK} kcal, not ${meal.kcal}`);
if (at(DAY, meal.time).toISOString() !== UTC) s.problem(`${meal.time} is ${at(DAY, meal.time).toISOString()}, not ${UTC}`);

const r0 = await rows();
const mine = r0.filter((d) => d.get('mealType') === 'breakfast' || /egg scramble/i.test(d.get('mealLabel') ?? ''));
const done = mine.length === 1 && mine[0].get('mealLabel') === meal.label && mine[0].get('calories') === meal.kcal
  && mine[0].get('protein') === meal.protein && mine[0].get('note') === meal.note && mine[0].get('mealType') === 'breakfast'
  && (mine[0].get('timestamp') as Timestamp).toMillis() === at(DAY, meal.time).getTime();
if (!done) {
  if (mine.length) s.problem(`already on ${DAY}: ${mine.map((d) => `${d.id} "${d.get('mealLabel')}"`).join(', ')}`);
  else s.logMeal(owner, meal);
}

const w = await owner.collection('dailyWeights').doc(DAY).get();
if (!w.exists) s.set(w.ref, { weight: WEIGHT }, `dailyWeights/${DAY} ${WEIGHT} lb`);
else if (w.get('weight') !== WEIGHT) s.problem(`dailyWeights/${DAY} is ${w.get('weight')}, the request says ${WEIGHT}`);

s.note('left alone: day flag (day still open) · targets · no other account opened');

await s.run({
  report: async () => {
    const r = await rows();
    for (const d of r) console.log(`${d.id} ${hm((d.get('timestamp') as Timestamp).toDate())} ${(d.get('timestamp') as Timestamp).toDate().toISOString()} [${d.get('mealType')}] "${d.get('mealLabel')}" ${d.get('calories')} kcal P${d.get('protein')}${d.get('note') ? ` note:"${d.get('note')}"` : ''}`);
    console.log(`weight ${DAY}: ${(await owner.collection('dailyWeights').doc(DAY).get()).get('weight')} lb`);
    const k = r.reduce((a, d) => a + d.get('calories'), 0), p = r.reduce((a, d) => a + (d.get('protein') ?? 0), 0);
    console.log(`breakfast rows: ${r.filter((d) => d.get('mealType') === 'breakfast').length}`);
    console.log(`12/18 total ${k} kcal / ${p} g · left ${FLOOR - k} kcal to ${FLOOR}, ${PROTEIN - p} g to ${PROTEIN}`);
  },
});
