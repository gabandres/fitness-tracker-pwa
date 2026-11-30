/**
 * User data, requested 2026-11-30 (America/Puerto_Rico): 11/30 breakfast for
 * the owner and for stph, both days left open; the owner's overnight-oats Quick
 * add gets the new recipe note.
 *
 * What the read found (2026-11-30, `scripts/user-state.mts`):
 *   owner 11/30  no rows → breakfast created 09:45 539/61. Day open.
 *   stph  11/30  no rows → breakfast created 09:45 561/48, note starts
 *                "Estimated." (a log row has no estimated flag). Day open.
 *                Nothing else on her account is read or written.
 *   Quick add    a preset holds name/kcal/protein/carbs/fat only (no note
 *                field, firestore.rules isValidPreset, name ≤ 100), so the
 *                recipe note goes into the name; 515/61 kept.
 *   Steps        not read or written (ADR-0024).
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/user-data-2026-11-30-breakfasts.mts [--apply]
 */
import { Timestamp, type DocumentReference } from 'firebase-admin/firestore';
import { at, hm, open } from './lib/user-data.mts';

const DAY = '2026-11-30';
const s = await open('user-data-2026-11-30-breakfasts');
const owner = await s.user('gabrielandresbermudez@gmail.com');
const stph = await s.user('stph.ctllo@gmail.com');

const dayRows = async (user: DocumentReference, day: string) => (await user.collection('dailyLogs')
  .where('timestamp', '>=', Timestamp.fromDate(at(day, '00:00')))
  .where('timestamp', '<', Timestamp.fromDate(new Date(at(day, '00:00').getTime() + 86_400_000)))
  .orderBy('timestamp').get()).docs;

const MEALS = [
  {
    who: 'owner', user: owner,
    meal: {
      day: DAY, time: '09:45', slot: 'breakfast', label: 'High-protein overnight oats + apple', kcal: 539, protein: 61,
      note: '½ c rolled oats 150/5 · 2 scoops SOLO pea protein 140/30 · 2 tbsp PBfit 60/8 · ½ c low-fat milk 50/4 · ¼ c water · ½ c Greek yogurt 75/13.5 · ½ c berries 40/0 · ¼ apple 24/0.',
    },
  },
  {
    who: 'stph', user: stph,
    meal: {
      day: DAY, time: '09:45', slot: 'breakfast', label: 'Cottage-pea shake + 2 eggs + bread + apple', kcal: 561, protein: 48,
      note: 'Estimated. Shake: ½ c cottage cheese 90/13 · 1 scoop pea protein 70/15 · ¼ c mango kefir 35/2.5 · handful frozen spinach 5/0.5 · 4 cherries 20/0. Plus 2 eggs 140/12 · 1 slice artisan bread ~50 g (estimated from photo) 130/5 · ¾ apple 71/0.',
    },
  },
] as const;

for (const { who, user, meal } of MEALS) {
  const rows = await dayRows(user, DAY);
  const same = rows.filter((d) => d.get('mealLabel') === meal.label);
  const bf = rows.filter((d) => d.get('mealType') === 'breakfast' && d.get('mealLabel') !== meal.label);
  if (same.length > 1) s.problem(`${who}: ${same.length} rows "${meal.label}"`);
  else if (bf.length) s.problem(`${who}: ${DAY} already has breakfast ${bf.map((d) => `"${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')} [${d.id}]`).join(', ')} — check before adding`);
  else if (!same[0]) s.logMeal(user, meal);
  else if (same[0].get('calories') !== meal.kcal || same[0].get('protein') !== meal.protein) s.problem(`${who}: "${meal.label}" stored as ${same[0].get('calories')}/${same[0].get('protein')}`);
  s.markDay(await user.collection('dailyLogged').doc(DAY).get(), null);
}

const QA_OLD = 'High-protein overnight oats (2 scoops pea, milk, PBfit, berries)';
const QA_NEW = 'High-protein overnight oats, 2 scoops pea (½ c milk, no added water, berries added in the morning)';
if (QA_NEW.length > 100) throw new Error(`Quick add name is ${QA_NEW.length} chars (max 100)`);
const oldQa = (await owner.collection('presets').where('name', '==', QA_OLD).get()).docs;
const newQa = (await owner.collection('presets').where('name', '==', QA_NEW).get()).docs;
if (oldQa.length + newQa.length !== 1) s.problem(`owner: Quick adds old ${oldQa.length} / new ${newQa.length}`);
else {
  const qa = oldQa[0] ?? newQa[0];
  if (qa.get('calories') !== 515 || qa.get('protein') !== 61) s.problem(`owner: Quick add is ${qa.get('calories')}/${qa.get('protein')}, the request says 515/61`);
  else if (oldQa[0]) s.update(qa, { name: QA_NEW }, `owner: Quick add "${QA_OLD}" → "${QA_NEW}" (515/61 kept)`);
}

const ses = (await owner.collection('workoutSessions').where('timestamp', '>=', Timestamp.fromDate(at(DAY, '00:00'))).get()).docs;
s.note(`owner: ${DAY} sessions (read only): ${ses.map((d) => `"${d.get('templateName') ?? d.get('name')}" ${hm((d.get('timestamp') as Timestamp).toDate()).slice(7)} [${d.id}]`).join(', ') || 'none'}`);
s.note('left alone: targets · templates · steps (not read or written, ADR-0024) · stph: only her 11/30 breakfast row');

await s.run({
  report: async () => {
    for (const { who, user } of MEALS) {
      const docs = await dayRows(user, DAY);
      const flag = await user.collection('dailyLogged').doc(DAY).get();
      console.log(`\n${who} ${DAY}: ${docs.length} row(s) = ${docs.reduce((n, d) => n + (d.get('calories') ?? 0), 0)} kcal / ${docs.reduce((n, d) => n + (d.get('protein') ?? 0), 0)} g · fully logged: ${flag.exists ? flag.get('complete') : 'open'}`);
      for (const d of docs) console.log(`  ${hm((d.get('timestamp') as Timestamp).toDate()).slice(7)} ${d.get('mealType')} "${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')}${d.get('note') ? ' + note' : ''}`);
    }
    console.log(`Quick add: ${(await owner.collection('presets').where('name', '==', QA_NEW).get()).docs.map((d) => `"${d.get('name')}" ${d.get('calories')}/${d.get('protein')}`).join(', ') || 'missing'}`);
  },
});
