/**
 * User data, requested 2026-11-28 (America/Puerto_Rico): the owner's 20:30
 * casein bowl, and the day closed.
 *
 * What the read found (2026-11-28, `scripts/user-state.mts`):
 *   11/28 rows   pea shake 417/63 · lunch 745/55 · dinner 400/30 (c2db2bc52)
 *                = 1,562 / 148. Casein bowl created → 1,862 / 179. Closed.
 *   The parts sum to 300 / 30.5; logged as 31, as asked.
 *   Steps not read or written (ADR-0024). Stephanie not opened.
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/user-data-2026-11-28-snack.mts [--apply]
 */
import { Timestamp, type DocumentReference } from 'firebase-admin/firestore';
import { at, hm, open } from './lib/user-data.mts';

const DAY = '2026-11-28';
const s = await open('user-data-2026-11-28-snack');
const owner = await s.user('gabrielandresbermudez@gmail.com');

const dayRows = async (user: DocumentReference, day: string) => (await user.collection('dailyLogs')
  .where('timestamp', '>=', Timestamp.fromDate(at(day, '00:00')))
  .where('timestamp', '<', Timestamp.fromDate(new Date(at(day, '00:00').getTime() + 86_400_000)))
  .orderBy('timestamp').get()).docs;

const KEPT: [string, number, number][] = [
  ['Pea shake (Greek + pito, no PBfit)', 417, 63],
  ['Grilled chicken + rice and beans + tostones + salad', 745, 55],
  ['3 eggs + Canadian bacon + cheese yuca bites + Olé', 400, 30],
];
const MEAL = {
  day: DAY, time: '20:30', slot: 'snack', label: 'Casein bowl (cottage + Greek + PB + berries)', kcal: 300, protein: 31,
  note: '½ c Daisy low-fat cottage cheese 90/13 · ½ c Greek yogurt 75/13.5 · 1 level tbsp peanut butter 95/4 · ½ c berries 40/0 · cinnamon and vanilla extract.',
} as const;

const rows = await dayRows(owner, DAY);
for (const [label, k, p] of KEPT) {
  const have = rows.filter((d) => d.get('mealLabel') === label);
  if (have.length !== 1 || have[0].get('calories') !== k || have[0].get('protein') !== p) s.problem(`owner: expected one "${label}" ${k}/${p}`);
}
const have = rows.filter((d) => d.get('mealLabel') === MEAL.label);
if (have.length > 1) s.problem(`owner: ${have.length} rows "${MEAL.label}"`);
else if (!have[0]) s.logMeal(owner, MEAL);
else if (have[0].get('calories') !== MEAL.kcal || have[0].get('protein') !== MEAL.protein) s.problem(`owner: "${MEAL.label}" stored as ${have[0].get('calories')}/${have[0].get('protein')}`);
const known = new Set([...KEPT.map((k) => k[0]), MEAL.label]);
for (const d of rows.filter((r) => !known.has(r.get('mealLabel')))) s.problem(`owner: ${DAY} has a row that was not there when it was read: "${d.get('mealLabel')}" [${d.id}]`);
const k = KEPT.reduce((n, x) => n + x[1], 0) + MEAL.kcal;
const p = KEPT.reduce((n, x) => n + x[2], 0) + MEAL.protein;
if (k !== 1862 || p !== 179) s.problem(`owner: total would be ${k}/${p}, the request says 1,862/179`);
s.markDay(await owner.collection('dailyLogged').doc(DAY).get(), true);
s.note('owner: casein bowl parts sum to 300/30.5, logged as 31 as asked · steps not read or written (ADR-0024) · Stephanie not opened');

await s.run({
  report: async () => {
    const docs = await dayRows(owner, DAY);
    const flag = await owner.collection('dailyLogged').doc(DAY).get();
    console.log(`\nowner ${DAY}: ${docs.length} row(s) = ${docs.reduce((n, d) => n + (d.get('calories') ?? 0), 0)} kcal / ${docs.reduce((n, d) => n + (d.get('protein') ?? 0), 0)} g · fully logged: ${flag.exists ? flag.get('complete') : 'open'}`);
    for (const d of docs) console.log(`  ${hm((d.get('timestamp') as Timestamp).toDate()).slice(7)} ${d.get('mealType')} "${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')}`);
  },
});
