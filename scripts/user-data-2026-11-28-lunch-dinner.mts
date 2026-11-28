/**
 * User data, requested 2026-11-28 (America/Puerto_Rico): the owner's 11/28
 * lunch and dinner, 3 My Foods and the day note; Stephanie's breakfast checked.
 *
 * What the read found (2026-11-28, `scripts/user-state.mts`):
 *
 * Owner (gabrielandresbermudez@gmail.com, targets 1,850 / 140, unchanged)
 *   Weight       153.6 and the 07:40 pea shake 417/63 — stored this morning
 *                (3b9b8f37a), checked, not written.
 *   11/28 rows   lunch 745/55 and dinner 400/30 created → 1,562 / 148. Open.
 *   My Foods     3 created. A food holds name, serving, kcal, protein, carbs,
 *                fat, brand: the yogurt's saturated fat, sodium and ½-cup line
 *                are not stored; "cup" is no serving unit, so the rice and beans
 *                is 1 serving (= ¾ cup).
 *   Day note     the "Sat 11/28 — scale up, water" note from this morning gets
 *                the new text in place (the calendar is at its 20-note cap).
 *   Steps        not read or written (ADR-0024).
 *
 * Stephanie (stph.ctllo@gmail.com): the 07:40 breakfast 232/33 is stored this
 * morning — checked, not written. Day open. Nothing else touched.
 *
 * A log row has no "estimated" flag. Dry run unless `--apply`; a re-run plans
 * nothing.
 *
 *   npx jiti scripts/user-data-2026-11-28-lunch-dinner.mts [--apply]
 */
import { Timestamp, type DocumentReference } from 'firebase-admin/firestore';
import { homePlanOf } from '../packages/core/src/index.ts';
import { at, hm, open, type MealInput } from './lib/user-data.mts';

const DAY = '2026-11-28';
const s = await open('user-data-2026-11-28-lunch-dinner');
const owner = await s.user('gabrielandresbermudez@gmail.com');
const steph = await s.user('stph.ctllo@gmail.com');

const dayRows = async (user: DocumentReference, day: string) => (await user.collection('dailyLogs')
  .where('timestamp', '>=', Timestamp.fromDate(at(day, '00:00')))
  .where('timestamp', '<', Timestamp.fromDate(new Date(at(day, '00:00').getTime() + 86_400_000)))
  .orderBy('timestamp').get()).docs;
const sum = (docs: { get(k: string): unknown }[]) => [
  docs.reduce((n, d) => n + ((d.get('calories') as number) ?? 0), 0),
  docs.reduce((n, d) => n + ((d.get('protein') as number) ?? 0), 0),
];

/** The day must hold exactly `kept` (already there) plus `meals` (logged if missing). */
async function day(user: DocumentReference, who: string, kept: [string, number, number][], meals: (MealInput & { note: string })[], total: [number, number]) {
  const rows = await dayRows(user, DAY);
  for (const [label, k, p] of kept) {
    const have = rows.filter((d) => d.get('mealLabel') === label);
    if (have.length !== 1 || have[0].get('calories') !== k || have[0].get('protein') !== p) s.problem(`${who}: expected one "${label}" ${k}/${p}, found ${have.map((d) => `${d.get('calories')}/${d.get('protein')}`).join(', ') || 'none'}`);
  }
  for (const meal of meals) {
    const have = rows.filter((d) => d.get('mealLabel') === meal.label);
    if (have.length > 1) s.problem(`${who}: ${have.length} rows "${meal.label}"`);
    else if (!have[0]) s.logMeal(user, meal);
    else if (have[0].get('calories') !== meal.kcal || have[0].get('protein') !== meal.protein) s.problem(`${who}: ${DAY} already has "${meal.label}" as ${have[0].get('calories')}/${have[0].get('protein')}`);
  }
  const known = new Set([...kept.map((k) => k[0]), ...meals.map((m) => m.label)]);
  for (const d of rows.filter((r) => !known.has(r.get('mealLabel')))) s.problem(`${who}: ${DAY} has a row that was not there when it was read: "${d.get('mealLabel')}" [${d.id}]`);
  const k = kept.reduce((n, x) => n + x[1], 0) + meals.reduce((n, m) => n + m.kcal, 0);
  const p = kept.reduce((n, x) => n + x[2], 0) + meals.reduce((n, m) => n + m.protein, 0);
  if (k !== total[0] || p !== total[1]) s.problem(`${who}: total would be ${k}/${p}, the request says ${total.join('/')}`);
  s.markDay(await user.collection('dailyLogged').doc(DAY).get(), null);
}

// ═══ Owner ═══
const w = await owner.collection('dailyWeights').doc(DAY).get();
if (w.get('weight') !== 153.6) s.problem(`owner: weigh-in ${DAY} is ${w.exists ? w.get('weight') : 'missing'}, the request says 153.6`);

await day(owner, 'owner', [['Pea shake (Greek + pito, no PBfit)', 417, 63]], [
  {
    day: DAY, time: '13:00', slot: 'lunch', label: 'Grilled chicken + rice and beans + tostones + salad', kcal: 745, protein: 55,
    note: 'Estimated. Eaten out, nothing weighed, logged on the high side. Grilled (a la parrilla) chicken ~5 oz with marinade ~260/42 · rice and beans ¾ cup ~240/7 · 2 fried tostones ~170/1 · salad, no dressing ~30/1 · Parmesan sprinkle ~45/4.',
  },
  {
    day: DAY, time: '17:35', slot: 'dinner', label: '3 eggs + Canadian bacon + cheese yuca bites + Olé', kcal: 400, protein: 30,
    note: '3 eggs 210/18 · 2 slices Jones Canadian bacon 40/7 · 2 Catalina cheese yuca bites 70/1 · 1 Olé Xtreme tortilla 60/4 · butter swipe ~20/0.',
  },
], [1562, 148]);

const FOODS = [
  { name: 'Oikos Pro plain yogurt', brand: 'Oikos', servingSize: 170, servingUnit: 'g', calories: 160, protein: 25, carbs: 6, fat: 3.5 },
  { name: 'Fried tostones', servingSize: 1, servingUnit: 'piece', calories: 85, protein: 0.5 },
  { name: 'Rice and beans (arroz con habichuelas)', servingSize: 1, servingUnit: 'serving', calories: 240, protein: 7 },
] as const;
for (const f of FOODS) {
  const have = (await owner.collection('customFoods').where('name', '==', f.name).get()).docs;
  if (have.length > 1) s.problem(`owner: ${have.length} My Foods "${f.name}"`);
  else if (!have[0]) s.saveMeal(owner, 'myFoods', { ...f });
  else if (have[0].get('calories') !== f.calories || have[0].get('protein') !== f.protein || have[0].get('servingSize') !== f.servingSize) s.problem(`owner: My Foods "${f.name}" is ${have[0].get('calories')}/${have[0].get('protein')} per ${have[0].get('servingSize')} ${have[0].get('servingUnit')}`);
}

type Note = { from: string; to: string; label: string; note: string };
const profile = await owner.get();
const stored = JSON.parse(JSON.stringify(profile.get('homePlan') ?? null)) as (Record<string, unknown> & { notes?: Note[] }) | null;
const LABEL = 'Sat 11/28 — scale up, water';
const NOTE = 'Scale 153.6 is water (soreness, sodium, food volume) after a ~1,340 kcal deficit over 11/25–11/27. Lunch eaten out and estimated.';
const same = stored?.notes?.filter((n) => n.from === DAY && n.label === LABEL) ?? [];
if (same.length !== 1) s.problem(`owner: ${same.length} home-plan notes "${LABEL}" on ${DAY}, expected the one from this morning`);
else if (same[0].note !== NOTE) {
  const next = { ...stored, notes: stored!.notes!.map((n) => (n === same[0] ? { ...n, note: NOTE } : n)) };
  const kept = homePlanOf({ homePlan: next });
  if (kept?.notes?.length !== next.notes.length || !kept.notes.some((n) => n.label === LABEL && n.note === NOTE)) s.problem('owner: core homePlanOf drops a note');
  else s.update(profile, { homePlan: next }, `owner: homePlan note ${DAY} "${LABEL}" — new text, in place`);
}
s.note('owner: weight 153.6 · 07:40 pea shake 417/63 — stored this morning, checked, not written');
s.note('owner, left alone: targets · templates · rest of the calendar · steps are not read or written (ADR-0024)');

// ═══ Stephanie: check only ═══
await day(steph, 'Stephanie', [['Half protein yogurt shake', 232, 33]], [], [232, 33]);
s.note('Stephanie: 07:40 breakfast 232/33 stored this morning — checked, not written; nothing else touched');

await s.run({
  report: async () => {
    for (const [who, user] of [['owner', owner], ['Stephanie', steph]] as const) {
      const docs = await dayRows(user, DAY);
      const flag = await user.collection('dailyLogged').doc(DAY).get();
      const [k, p] = sum(docs);
      console.log(`\n${who} ${DAY}: ${docs.length} row(s) = ${k} kcal / ${p} g · fully logged: ${flag.exists ? flag.get('complete') : 'open'}`);
      for (const d of docs) console.log(`  ${hm((d.get('timestamp') as Timestamp).toDate()).slice(7)} ${d.get('mealType')} "${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')}`);
    }
    console.log('\nowner My Foods:');
    for (const f of FOODS) {
      const d = (await owner.collection('customFoods').where('name', '==', f.name).get()).docs[0];
      console.log(`  "${f.name}": ${d ? `${d.get('calories')}/${d.get('protein')} per ${d.get('servingSize')} ${d.get('servingUnit')} [${d.id}]` : 'missing'}`);
    }
    const hp = homePlanOf((await owner.get()).data() as { homePlan?: unknown });
    console.log(`\nowner home-plan notes: ${hp?.notes?.length}`);
    for (const n of hp?.notes?.filter((n) => n.from === DAY) ?? []) console.log(`owner note ${n.from}→${n.to} "${n.label}": ${n.note}`);
  },
});
