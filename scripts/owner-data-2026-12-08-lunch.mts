/**
 * Owner data, requested 2026-12-08 (America/Puerto_Rico): the 12/08 lunch,
 * three Church's Quick adds, a raw ground-beef food. stph is not opened.
 *
 * What the read found (2026-12-08):
 *   12/08    1 row, the 10:00 breakfast 443/54 [o2PHp56i4HMUtJ57bc0L] → kept;
 *            flag unset → the day stays open. Lunch absent → logged; a row has
 *            no estimated flag, so the note opens "Estimated."
 *   Saved    My Foods already holds "Church's Pechu Grill sandwich (light mayo)"
 *            510/42 [s5y2hqXDSj5UTTNKd2fd]: the requested 510/42 Quick add is
 *            that meal → not saved again. Parrillera, biscuit: absent → Quick
 *            add. Ground beef: absent → My Foods per 112 g, so the app scales
 *            it by weight (170 g → 319/33.4; the request's 315/33 is rounded).
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-12-08-lunch.mts [--apply]
 */
import { Timestamp } from 'firebase-admin/firestore';
import { at, hm, open } from './lib/user-data.mts';

const s = await open('owner-data-2026-12-08-lunch');
const owner = await s.user('gabrielandresbermudez@gmail.com');
const DAY = '2026-12-08';
const BREAKFAST = 'o2PHp56i4HMUtJ57bc0L';

const LUNCH = {
  day: DAY, time: '13:45', label: "Church's Pechu Grill sandwich + a couple of fries", kcal: 540, protein: 42,
  note: 'Estimated. Pechu Grill sandwich 510/42 (dossier value from 9/1, two sources, ±60) · 2–3 fries from a shared portion ~30/0. No biscuit.',
};
const dayRows = async () => (await owner.collection('dailyLogs').where('timestamp', '>=', Timestamp.fromDate(at(DAY, '00:00'))).where('timestamp', '<', Timestamp.fromDate(at('2026-12-09', '00:00'))).get()).docs;
const rows = await dayRows();
const others = rows.filter((d) => d.id !== BREAKFAST);
if (!rows.some((d) => d.id === BREAKFAST && d.get('calories') === 443 && d.get('protein') === 54)) s.problem('the 10:00 breakfast 443/54 is not as read');
if (others.length === 0) s.logMeal(owner, LUNCH);
else if (others.length > 1 || others[0].get('mealLabel') !== LUNCH.label || others[0].get('calories') !== 540 || others[0].get('protein') !== 42 || hm((others[0].get('timestamp') as Timestamp).toDate()) !== '12/08, 13:45') s.problem(`12/08 has rows the read did not show: ${others.map((d) => `"${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')}`).join(', ')}`);
if ((await owner.collection('dailyLogged').doc(DAY).get()).exists) s.problem(`dailyLogged/${DAY} exists: the day should stay open`);

const existingSandwich = await owner.collection('customFoods').doc('s5y2hqXDSj5UTTNKd2fd').get();
if (existingSandwich.get('name') !== "Church's Pechu Grill sandwich (light mayo)" || existingSandwich.get('calories') !== 510 || existingSandwich.get('protein') !== 42) s.problem('the My Foods Pechu Grill sandwich is not as read');
s.note(`not saved: Quick add "Church's Pechu Grill sandwich" 510/42 — already in My Foods as "Church's Pechu Grill sandwich (light mayo)" 510/42`);

const save = async (where: 'myFoods' | 'quickAdd', meal: { name: string; calories: number; protein: number; servingSize?: number; servingUnit?: 'g'; fat?: number }) => {
  const got = await owner.collection(where === 'myFoods' ? 'customFoods' : 'presets').where('name', '==', meal.name).get();
  if (got.size > 1) return s.problem(`${got.size} saved "${meal.name}"`);
  if (got.size === 1) {
    if (got.docs[0].get('calories') !== meal.calories || got.docs[0].get('protein') !== meal.protein) s.problem(`"${meal.name}" is stored as ${got.docs[0].get('calories')}/${got.docs[0].get('protein')}`);
    return;
  }
  s.saveMeal(owner, where, meal);
};
await save('quickAdd', { name: "Church's Pechu Parrillera, no bread", calories: 210, protein: 30 });
await save('quickAdd', { name: "Church's honey-butter biscuit", calories: 240, protein: 3 });
await save('myFoods', { name: 'Kirkland 88/12 ground beef, raw', calories: 210, protein: 22, fat: 13, servingSize: 112, servingUnit: 'g' });
s.note('left alone: breakfast · day flag (open) · weight 151.8 · targets 1850/140 · steps (ADR-0024) · stph not opened');

await s.run({
  report: async () => {
    const r = await dayRows();
    for (const d of r) console.log(`${hm((d.get('timestamp') as Timestamp).toDate())} [${d.get('mealType')}] "${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')}`);
    console.log(`12/08 total ${r.reduce((a, d) => a + d.get('calories'), 0)}/${r.reduce((a, d) => a + d.get('protein'), 0)} · flag ${(await owner.collection('dailyLogged').doc(DAY).get()).exists ? 'set' : 'unset'}`);
  },
});
