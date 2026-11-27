/**
 * User data, requested 2026-11-27 (America/Puerto_Rico), the second prompt of
 * the day: the 11/27 lunches on two accounts and five My Foods for the owner.
 * The weight, both breakfasts, the owner's Quick add, day note and calendar
 * were stored by `user-data-2026-11-27-breakfasts.mts` (re-run plans 0), so
 * they are only checked here.
 *
 * What the read found (2026-11-27, `scripts/user-state.mts`):
 *
 * Owner (gabrielandresbermudez@gmail.com, targets 1,850 / 140, unchanged)
 *   11/27 rows   breakfast 410/63 [y6pBJnX6E9eaxbLWyRgv]; lunch created →
 *                921 / 133. Day stays open (dinner planned, not logged).
 *   My Foods     none of the five names stored ("Amarillos (restaurant-fried
 *                ripe plantain)" is a different food and stays) → created, each
 *                per its stated serving. Sodium, fibre and added sugar have no
 *                field on a My Foods entry; they are not stored.
 *   Steps        not read or written (ADR-0024).
 *
 * Stephanie (stph.ctllo@gmail.com, targets 1,500 / 110)
 *   11/27 rows   breakfast 600/67 [ZmMWBJcEsoj0HMF99J1Y]; lunch created →
 *                1,194 / 131, then corrected in place (95 g of steak uneaten)
 *                → 394/36, day 994 / 103. Day stays open. Nothing else touched.
 *
 * A log row has no "estimated" flag: the note says it. Dry run unless
 * `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/user-data-2026-11-27-lunches.mts [--apply]
 */
import { Timestamp, type DocumentReference } from 'firebase-admin/firestore';
import { at, hm, open, type MealInput, type SavedMealInput } from './lib/user-data.mts';

const DAY = '2026-11-27';
const s = await open('user-data-2026-11-27-lunches');
const owner = await s.user('gabrielandresbermudez@gmail.com');
const steph = await s.user('stph.ctllo@gmail.com');

const dayRows = async (user: DocumentReference, day: string) => (await user.collection('dailyLogs')
  .where('timestamp', '>=', Timestamp.fromDate(at(day, '00:00')))
  .where('timestamp', '<', Timestamp.fromDate(new Date(at(day, '00:00').getTime() + 86_400_000)))
  .orderBy('timestamp').get()).docs;

/** Log the lunch; the day must hold the known rows and nothing else. */
async function lunch(user: DocumentReference, who: string, known: Record<string, [number, number]>, meal: MealInput & { note: string }, total: [number, number]) {
  const rows = await dayRows(user, DAY);
  const have = rows.filter((d) => d.get('mealLabel') === meal.label);
  if (have.length > 1) s.problem(`${who}: ${have.length} rows "${meal.label}"`);
  else if (!have[0]) s.logMeal(user, meal);
  else if (have[0].get('calories') !== meal.kcal || have[0].get('protein') !== meal.protein) s.problem(`${who}: ${DAY} already has "${meal.label}" as ${have[0].get('calories')}/${have[0].get('protein')}`);
  for (const d of rows.filter((r) => r.get('mealLabel') !== meal.label)) {
    const k = known[d.id];
    if (!k) s.problem(`${who}: ${DAY} has a row that was not there when it was read: "${d.get('mealLabel')}" [${d.id}]`);
    else if (d.get('calories') !== k[0] || d.get('protein') !== k[1]) s.problem(`${who}: [${d.id}] is ${d.get('calories')}/${d.get('protein')}, read as ${k[0]}/${k[1]}`);
  }
  for (const id of Object.keys(known)) if (!rows.some((d) => d.id === id)) s.problem(`${who}: [${id}] is gone`);
  const sum = Object.values(known).reduce((a, [k, p]) => [a[0] + k, a[1] + p], [meal.kcal, meal.protein]);
  if (sum[0] !== total[0] || sum[1] !== total[1]) s.problem(`${who}: total would be ${sum.join('/')}, the request says ${total.join('/')}`);
  s.markDay(await user.collection('dailyLogged').doc(DAY).get(), null);
}

// ═══ Owner ═══
const w = await owner.collection('dailyWeights').doc(DAY).get();
if (w.get('weight') !== 153) s.problem(`owner: weigh-in ${DAY} is ${w.exists ? w.get('weight') : 'missing'}, expected 153 (stored this morning)`);
const qa = (await owner.collection('presets').where('name', '==', 'Pea shake (Greek + pito, banana 70 g, no PBfit)').get()).docs;
if (qa.length !== 1 || qa[0].get('calories') !== 410 || qa[0].get('protein') !== 63) s.problem(`owner: Quick add "Pea shake (Greek + pito, banana 70 g, no PBfit)" is not the one stored this morning (${qa.length} found)`);

await lunch(owner, 'owner', { y6pBJnX6E9eaxbLWyRgv: [410, 63] }, {
  day: DAY, time: '14:20', slot: 'lunch', label: 'Thin beef steak + vegetables + cheese yuca bites', kcal: 511, protein: 70,
  note: 'Estimated. Steak 238 g cooked (weighed), 32 g of fat and gristle left uneaten (weighed) → 206 g eaten ~395/65, lean cut assumed, includes ~20 kcal oil spray · broccoli + cauliflower 164 g (weighed) 46/4 · 2 Catalina cheese yuca bites (58 g, label) 70/1.',
}, [921, 133]);

const FOODS: SavedMealInput[] = [
  { name: 'Catalina cheese yuca bites', servingSize: 58, servingUnit: 'g', calories: 70, protein: 1, fat: 4, carbs: 8 },
  { name: 'Valley amarillos (sweet plantain slices)', servingSize: 140, servingUnit: 'g', calories: 230, protein: 2 },
  { name: 'Thin lean beef steak, cooked', servingSize: 100, servingUnit: 'g', calories: 190, protein: 31 },
  { name: 'Oikos 30g Protein Shake, vanilla, 12 fl oz', servingSize: 1, servingUnit: 'serving', calories: 170, protein: 30 },
  { name: 'Stonyfield Organic Probiotic Smoothie, strawberry, 6 fl oz', servingSize: 1, servingUnit: 'serving', calories: 110, protein: 6 },
];
for (const f of FOODS) {
  const have = (await owner.collection('customFoods').where('name', '==', f.name).get()).docs;
  if (have.length > 1) s.problem(`owner: ${have.length} My Foods "${f.name}"`);
  else if (!have[0]) s.saveMeal(owner, 'myFoods', f);
  else if (have[0].get('calories') !== f.calories || have[0].get('protein') !== f.protein || have[0].get('servingSize') !== f.servingSize) s.problem(`owner: My Foods "${f.name}" is ${have[0].get('calories')}/${have[0].get('protein')} per ${have[0].get('servingSize')} ${have[0].get('servingUnit')}`);
}
s.note('owner: weight 153.0 · breakfast · Quick add · day note · calendar 11/28 → 11/30 — stored this morning, checked, not written');
s.note('owner: sodium, fibre, added sugar and "1 slice ≈ 58 kcal" have no My Foods field (amarillos scale by weight: 35 g ≈ 58 kcal)');
s.note('owner, left alone: planned dinner (protein oats 470/43) is not logged · targets · steps are not read or written (ADR-0024)');

// ═══ Stephanie: the lunch row only ═══
// Corrected the same day (third prompt): 95 g of the steak was left uneaten,
// so the row first written as 594/64 is set to 394/36 in place → day 994 / 103.
const STEPH_LUNCH = {
  day: DAY, time: '14:20', slot: 'lunch', label: 'Thin beef steak + vegetables + yuca bites + amarillo', kcal: 394, protein: 36,
  note: 'Estimated. Steak ~200 g cooked (estimated), 95 g left uneaten (weighed) → ~105 g eaten ~220/30 · broccoli + cauliflower 164 g 46/4 · 2 Catalina cheese yuca bites 70/1 · 1 amarillo slice (~35 g) 58/0.5.',
} as const;
const first = (await dayRows(steph, DAY)).filter((d) => d.get('mealLabel') === STEPH_LUNCH.label && d.get('calories') === 594);
if (first.length > 1) s.problem(`Stephanie: ${first.length} rows "${STEPH_LUNCH.label}" at 594`);
else if (first[0]) {
  if (first[0].get('protein') !== 64) s.problem(`Stephanie: [${first[0].id}] is 594/${first[0].get('protein')}, written as 594/64`);
  else s.update(first[0], { calories: STEPH_LUNCH.kcal, protein: STEPH_LUNCH.protein, note: STEPH_LUNCH.note }, `Stephanie: [${first[0].id}] "${STEPH_LUNCH.label}" 594/64 → ${STEPH_LUNCH.kcal}/${STEPH_LUNCH.protein} + note (95 g steak uneaten)`);
  s.markDay(await steph.collection('dailyLogged').doc(DAY).get(), null);
} else await lunch(steph, 'Stephanie', { ZmMWBJcEsoj0HMF99J1Y: [600, 67] }, STEPH_LUNCH, [994, 103]);
s.note('Stephanie, left alone: everything else');

await s.run({
  report: async () => {
    for (const [who, user] of [['owner', owner], ['Stephanie', steph]] as const) {
      const docs = await dayRows(user, DAY);
      const flag = await user.collection('dailyLogged').doc(DAY).get();
      console.log(`\n${who} ${DAY}: ${docs.length} row(s) = ${docs.reduce((n, d) => n + (d.get('calories') ?? 0), 0)} kcal / ${docs.reduce((n, d) => n + (d.get('protein') ?? 0), 0)} g · fully logged: ${flag.exists ? flag.get('complete') : 'open'}`);
      for (const d of docs) console.log(`  ${hm((d.get('timestamp') as Timestamp).toDate()).slice(7)} ${d.get('mealType')} "${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')}`);
    }
    console.log('\nowner My Foods:');
    for (const f of FOODS) {
      const d = (await owner.collection('customFoods').where('name', '==', f.name).get()).docs[0];
      console.log(`  "${f.name}": ${d ? `${d.get('calories')}/${d.get('protein')} per ${d.get('servingSize')} ${d.get('servingUnit')} [${d.id}]` : 'missing'}`);
    }
  },
});
