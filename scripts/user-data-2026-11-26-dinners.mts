/**
 * User data, requested 2026-11-26 (America/Puerto_Rico): the 11/26 dinners on
 * two accounts, the owner's day closed, a Quick add for the owner.
 *
 * What the read found (2026-11-26, `scripts/user-state.mts`):
 *
 * Owner (gabrielandresbermudez@gmail.com, targets 1,850 / 140, unchanged)
 *   11/26 rows   pea shake 463/71 [VH8nGrjczyayrWOR3Ed3] · Denny's leftovers
 *                549/35 [xMwkIcgPjRy6cnUML6yr] · Unreal 90/2 [kPC24OhNvldnOoljNDc9]
 *                · Kirkland bar 190/21 [po9pjMCS9ZccIkJVDL8T] = 1,292 / 129.
 *                Dinner created → 1,707 / 171; day marked fully logged.
 *   Quick add    no "Protein oats (no banana)" (four other oats presets) → created.
 *   Steps        not read or written (activity only, ADR-0024).
 *
 * Stephanie (stph.ctllo@gmail.com, targets 1,500 / 110)
 *   11/26 rows   yogurt shake 495/64 [jGYWXCKFqYkksYFy6dQb] · lunch already
 *                "Burger half + avocado + vegetables" 410/16 [3VQlKUNkFEXTRe12dA8N]
 *                (corrected by `user-data-2026-11-26-lunches.mts`; request item 5
 *                is conditional on 450/16 and does not apply) · "Chocolate" 96/0
 *                [mw1q1e3AqWhIV1lw3BOH], which the request does not list.
 *                Dinner created. The request's 1,407 / 104 is the three rows it
 *                names; with the chocolate the stored day is 1,503 / 104. The
 *                chocolate is left as it is (item 8). Day stays open.
 *
 * A log row has no "estimated" flag: the note says it. Dry run unless
 * `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/user-data-2026-11-26-dinners.mts [--apply]
 */
import { Timestamp, type DocumentReference } from 'firebase-admin/firestore';
import { at, hm, open, type MealInput } from './lib/user-data.mts';

const DAY = '2026-11-26';
const s = await open('user-data-2026-11-26-dinners');
const owner = await s.user('gabrielandresbermudez@gmail.com');
const steph = await s.user('stph.ctllo@gmail.com');

const dayRows = async (user: DocumentReference, day: string) => (await user.collection('dailyLogs')
  .where('timestamp', '>=', Timestamp.fromDate(at(day, '00:00')))
  .where('timestamp', '<', Timestamp.fromDate(new Date(at(day, '00:00').getTime() + 86_400_000)))
  .orderBy('timestamp').get()).docs;

/**
 * Log the dinner; the day must hold the known rows and nothing else.
 * `counted` are the known rows the request's total includes.
 */
async function dinner(user: DocumentReference, who: string, known: Record<string, [number, number]>, counted: string[], meal: MealInput & { note: string }, total: [number, number], complete: boolean | null) {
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
  const sum = counted.reduce((a, id) => [a[0] + known[id][0], a[1] + known[id][1]], [meal.kcal, meal.protein]);
  if (sum[0] !== total[0] || sum[1] !== total[1]) s.problem(`${who}: total would be ${sum.join('/')}, the request says ${total.join('/')}`);
  s.markDay(await user.collection('dailyLogged').doc(DAY).get(), complete);
}

// ═══ Owner ═══
const OWNER_DINNER = {
  day: DAY, time: '18:15', slot: 'dinner', label: 'Protein oats (no banana)', kcal: 415, protein: 42,
  note: 'Estimated. ½ c oats 150/5 · ½ c egg whites 63/13 · ¼ c milk 25/2 · 2 tbsp PBfit 60/8 · ½ c berries 40/0 · ½ c Greek yogurt 75/13.5. Standard dinner bowl without the banana.',
} as const;
const ownerKnown: Record<string, [number, number]> = {
  VH8nGrjczyayrWOR3Ed3: [463, 71], xMwkIcgPjRy6cnUML6yr: [549, 35], kPC24OhNvldnOoljNDc9: [90, 2], po9pjMCS9ZccIkJVDL8T: [190, 21],
};
await dinner(owner, 'owner', ownerKnown, Object.keys(ownerKnown), OWNER_DINNER, [1707, 171], true);

const presets = (await owner.collection('presets').where('name', '==', OWNER_DINNER.label).get()).docs;
if (presets.length > 1) s.problem(`owner: ${presets.length} Quick add "${OWNER_DINNER.label}"`);
else if (!presets[0]) s.saveMeal(owner, 'quickAdd', { name: OWNER_DINNER.label, calories: 415, protein: 42 });
else if (presets[0].get('calories') !== 415 || presets[0].get('protein') !== 42) s.problem(`owner: Quick add "${OWNER_DINNER.label}" is ${presets[0].get('calories')}/${presets[0].get('protein')}`);
s.note('owner, left alone: the four earlier 11/26 rows · targets · weigh-in · other saved meals · steps are not read or written (ADR-0024)');

// ═══ Stephanie: the dinner row only ═══
const STEPH_DINNER = {
  day: DAY, time: '18:15', slot: 'dinner', label: '2 eggs + guacamole + bread + cheddar', kcal: 502, protein: 24,
  note: 'Estimated. 2 eggs 140/12 · guacamole 70 g (weighed) ~112/1 · artisan bread, one thick slice ~65 g (estimated from photo) ~170/6 · 1 cheddar slice 80/5 · black coffee 0.',
} as const;
await dinner(steph, 'Stephanie', {
  jGYWXCKFqYkksYFy6dQb: [495, 64], '3VQlKUNkFEXTRe12dA8N': [410, 16], mw1q1e3AqWhIV1lw3BOH: [96, 0],
}, ['jGYWXCKFqYkksYFy6dQb', '3VQlKUNkFEXTRe12dA8N'], STEPH_DINNER, [1407, 104], null);
s.note('Stephanie: lunch already 410/16 "Burger half + avocado + vegetables" (item 5 does not apply) · "Chocolate" 96/0 [mw1q1e3AqWhIV1lw3BOH] is not in the request\'s 1,407/104 and is left as it is → stored day 1,503/104');

await s.run({
  report: async () => {
    for (const [who, user] of [['owner', owner], ['Stephanie', steph]] as const) {
      const docs = await dayRows(user, DAY);
      const flag = await user.collection('dailyLogged').doc(DAY).get();
      console.log(`\n${who} ${DAY}: ${docs.length} row(s) = ${docs.reduce((n, d) => n + (d.get('calories') ?? 0), 0)} kcal / ${docs.reduce((n, d) => n + (d.get('protein') ?? 0), 0)} g · fully logged: ${flag.exists ? flag.get('complete') : 'open'}`);
      for (const d of docs) console.log(`  ${hm((d.get('timestamp') as Timestamp).toDate()).slice(7)} ${d.get('mealType')} "${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')}`);
    }
    const p = (await owner.collection('presets').where('name', '==', OWNER_DINNER.label).get()).docs;
    console.log(`\nowner Quick add "${OWNER_DINNER.label}": ${p.map((d) => `${d.get('calories')}/${d.get('protein')} [${d.id}]`).join(', ') || 'missing'}`);
  },
});
