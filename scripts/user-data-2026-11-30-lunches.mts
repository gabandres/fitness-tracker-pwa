/**
 * User data, requested 2026-11-30 (America/Puerto_Rico): 11/30 lunch for the
 * owner and for stph, both days left open; the owner gets an air-fried sweet
 * potato My Foods entry.
 *
 * What the read found (2026-11-30, `scripts/user-state.mts`):
 *   owner 11/30  breakfast oats + apple 539/61 [0wv7DlKt5VVfkHJmczOd] → checked;
 *                no lunch → created 13:15 615/33, note starts "Estimated.".
 *                Day → 1,154/94, open.
 *   stph  11/30  breakfast ¾ shake 506/40 [mNfZwCjXAX1rb8txioYm] → checked; no
 *                lunch → created 13:15 555/31, "Estimated.". Day → 1,061/71,
 *                open. Nothing else on her account is written.
 *   My Foods     no sweet potato → "Air-fried sweet potato (light oil spray)"
 *                100 g = 115/2 (owner).
 *   Steps        not read or written (ADR-0024).
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/user-data-2026-11-30-lunches.mts [--apply]
 */
import { Timestamp, type DocumentReference } from 'firebase-admin/firestore';
import { at, hm, open } from './lib/user-data.mts';

const DAY = '2026-11-30';
const s = await open('user-data-2026-11-30-lunches');
const owner = await s.user('gabrielandresbermudez@gmail.com');
const stph = await s.user('stph.ctllo@gmail.com');

const dayRows = async (user: DocumentReference, day: string) => (await user.collection('dailyLogs')
  .where('timestamp', '>=', Timestamp.fromDate(at(day, '00:00')))
  .where('timestamp', '<', Timestamp.fromDate(new Date(at(day, '00:00').getTime() + 86_400_000)))
  .orderBy('timestamp').get()).docs;

const USERS = [
  {
    who: 'owner', user: owner, before: { id: '0wv7DlKt5VVfkHJmczOd', kcal: 539, protein: 61 }, total: [1154, 94],
    meal: {
      day: DAY, time: '13:15', slot: 'lunch', label: 'Kirkland patty + air-fried sweet potato + vegetables', kcal: 615, protein: 33,
      note: 'Estimated. 1 Kirkland beef patty 380/26 · sweet potato + vegetables weighed together at 304 g: air-fried sweet potato with oil spray ~160 g ~190/3 · broccoli, cauliflower, carrots ~145 g ~45/4. Split between the two estimated from the photo.',
    },
  },
  {
    who: 'stph', user: stph, before: { id: 'mNfZwCjXAX1rb8txioYm', kcal: 506, protein: 40 }, total: [1061, 71],
    meal: {
      day: DAY, time: '13:15', slot: 'lunch', label: 'Kirkland patty + air-fried sweet potato + vegetables + olives', kcal: 555, protein: 31,
      note: 'Estimated. 1 Kirkland beef patty 380/26 · broccoli, cauliflower, carrots 98 g (weighed) 30/2.5 · air-fried sweet potato ~110 g (estimated; less than Gabriel\'s ~160 g, more than the 74 g first weighed) ~125/2.5 · 4 green olives ~16 g 20/0.',
    },
  },
] as const;

for (const { who, user, before, total, meal } of USERS) {
  const rows = await dayRows(user, DAY);
  const same = rows.filter((d) => d.get('mealLabel') === meal.label);
  const other = rows.filter((d) => d.get('mealLabel') !== meal.label);
  if (other.length !== 1 || other[0].id !== before.id || other[0].get('calories') !== before.kcal || other[0].get('protein') !== before.protein) s.problem(`${who}: ${DAY} other rows are ${other.map((d) => `"${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')} [${d.id}]`).join(', ')}`);
  if (before.kcal + meal.kcal !== total[0] || before.protein + meal.protein !== total[1]) s.problem(`${who}: would not total ${total.join('/')}`);
  if (same.length > 1) s.problem(`${who}: ${same.length} rows "${meal.label}"`);
  else if (!same[0]) s.logMeal(user, meal);
  else if (same[0].get('calories') !== meal.kcal || same[0].get('protein') !== meal.protein) s.problem(`${who}: "${meal.label}" stored as ${same[0].get('calories')}/${same[0].get('protein')}`);
  s.markDay(await user.collection('dailyLogged').doc(DAY).get(), null);
}

const FOOD = { name: 'Air-fried sweet potato (light oil spray)', servingSize: 100, servingUnit: 'g', calories: 115, protein: 2 } as const;
const food = (await owner.collection('customFoods').where('name', '==', FOOD.name).get()).docs;
if (food.length > 1) s.problem(`owner: ${food.length} My Foods "${FOOD.name}"`);
else if (!food[0]) s.saveMeal(owner, 'myFoods', { ...FOOD });
else if (food[0].get('calories') !== FOOD.calories || food[0].get('protein') !== FOOD.protein || food[0].get('servingSize') !== FOOD.servingSize) s.problem(`owner: My Foods "${FOOD.name}" is ${food[0].get('calories')}/${food[0].get('protein')} per ${food[0].get('servingSize')} ${food[0].get('servingUnit')}`);

s.note('left alone: targets · steps (not read or written, ADR-0024) · stph: only her 11/30 lunch row');

await s.run({
  report: async () => {
    for (const { who, user } of USERS) {
      const docs = await dayRows(user, DAY);
      const flag = await user.collection('dailyLogged').doc(DAY).get();
      console.log(`\n${who} ${DAY}: ${docs.length} row(s) = ${docs.reduce((n, d) => n + (d.get('calories') ?? 0), 0)} kcal / ${docs.reduce((n, d) => n + (d.get('protein') ?? 0), 0)} g · fully logged: ${flag.exists ? flag.get('complete') : 'open'}`);
      for (const d of docs) console.log(`  ${hm((d.get('timestamp') as Timestamp).toDate()).slice(7)} ${d.get('mealType')} "${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')}${d.get('note') ? ' + note' : ''}`);
    }
    console.log(`My Foods: ${(await owner.collection('customFoods').where('name', '==', FOOD.name).get()).docs.map((d) => `"${d.get('name')}" ${d.get('calories')}/${d.get('protein')} per ${d.get('servingSize')} ${d.get('servingUnit')}`).join(', ') || 'missing'}`);
  },
});
