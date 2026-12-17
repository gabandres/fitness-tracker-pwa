/**
 * Owner data, requested 2026-12-17 (America/Puerto_Rico): one lunch on 12/17,
 * and only one lunch-slot row that day. No other account is opened.
 *
 * What the read found (2026-12-17): breakfast "Casein Bowl" 315/32
 * [xHFSauAhJOTEbeVYNVUV] and, in the lunch slot at 11:50, "Kirkland PB" 190/21
 * [1Pq9VylzqNKxI4LAwJHk]. The "Roasted chicken thighs + roasted sweet potato
 * (estimated)" row the request would replace is not there, so the lunch is a
 * new row. "Kirkland PB" is a different food that was eaten: it keeps its
 * time, kcal and protein and moves to the snack slot, not deleted.
 * Any other lunch-slot or chicken row stops the script.
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-12-17-lunch.mts [--apply]
 */
import { Timestamp } from 'firebase-admin/firestore';
import { at, hm, open } from './lib/user-data.mts';

const DAY = '2026-12-17';
const UTC = '2026-12-17T18:30:00.000Z';
const FLOOR = 1850, PROTEIN = 135;
const BAR = '1Pq9VylzqNKxI4LAwJHk';
const KNOWN = new Set(['xHFSauAhJOTEbeVYNVUV', BAR]);
const s = await open('owner-data-2026-12-17-lunch');
const owner = await s.user('gabrielandresbermudez@gmail.com');

const rows = async () => (await owner.collection('dailyLogs')
  .where('timestamp', '>=', Timestamp.fromDate(at(DAY, '00:00')))
  .where('timestamp', '<', Timestamp.fromDate(at('2026-12-18', '00:00')))
  .orderBy('timestamp').get()).docs;

const meal = { day: DAY, time: '14:30', slot: 'lunch' as const, estimated: true,
  label: 'Roasted chicken thighs (skinless) + roasted sweet potato (estimated)',
  kcal: 315 + 220, protein: 39 + 4,
  note: 'Not weighed. Estimated from photo and logged high. No skin, no coating. · Chicken thighs, skinless, roasted, ~150 g cooked meat (~2.1 kcal/g, 0.26 g P/g): 315/39 · Roasted sweet potato, ~200 g, seasoned, ~1 tsp oil: 220/4' };
if (meal.kcal !== 535 || meal.protein !== 43) s.problem(`items add up to ${meal.kcal}/${meal.protein}, not 535/43`);
if (at(DAY, meal.time).toISOString() !== UTC) s.problem(`${meal.time} is ${at(DAY, meal.time).toISOString()}, not ${UTC}`);

const r0 = await rows();
for (const id of KNOWN) if (!r0.some((d) => d.id === id)) s.problem(`row ${id} read earlier is gone`);
const mine = r0.filter((d) => !KNOWN.has(d.id) && (d.get('mealType') === 'lunch' || /chicken|sweet potato/i.test(d.get('mealLabel') ?? '')));
const done = mine.length === 1 && mine[0].get('mealLabel') === meal.label && mine[0].get('calories') === meal.kcal
  && mine[0].get('protein') === meal.protein && mine[0].get('note') === meal.note && mine[0].get('mealType') === 'lunch'
  && (mine[0].get('timestamp') as Timestamp).toMillis() === at(DAY, meal.time).getTime();
if (!done) {
  if (mine.length) s.problem(`already on ${DAY}: ${mine.map((d) => `${d.id} "${d.get('mealLabel')}"`).join(', ')}`);
  else s.logMeal(owner, meal);
}

const bar = r0.find((d) => d.id === BAR);
if (bar) {
  if (bar.get('mealLabel') !== 'Kirkland PB' || bar.get('calories') !== 190 || bar.get('protein') !== 21) s.problem(`${BAR} is now "${bar.get('mealLabel')}" ${bar.get('calories')}/${bar.get('protein')}`);
  else if (bar.get('mealType') === 'lunch') s.update(bar, { mealType: 'snack' }, `MOVE "Kirkland PB" 190/21 11:50: slot lunch → snack (time, kcal, protein unchanged)`);
  else if (bar.get('mealType') !== 'snack') s.problem(`"Kirkland PB" is in the ${bar.get('mealType')} slot`);
}

s.note('left alone: breakfast "Casein Bowl" · weigh-in · day flag · targets · no other account opened');

await s.run({
  report: async () => {
    const r = await rows();
    for (const d of r) console.log(`${d.id} ${hm((d.get('timestamp') as Timestamp).toDate())} ${(d.get('timestamp') as Timestamp).toDate().toISOString()} [${d.get('mealType')}] "${d.get('mealLabel')}" ${d.get('calories')} kcal P${d.get('protein')}${d.get('note') ? ` note:"${d.get('note')}"` : ''}`);
    const k = r.reduce((a, d) => a + d.get('calories'), 0), p = r.reduce((a, d) => a + (d.get('protein') ?? 0), 0);
    console.log(`lunch rows: ${r.filter((d) => d.get('mealType') === 'lunch').length}`);
    console.log(`12/17 total ${k} kcal / ${p} g · left ${FLOOR - k} kcal to ${FLOOR}, ${PROTEIN - p} g to ${PROTEIN}`);
  },
});
