/**
 * User data, requested 2026-11-28 (America/Puerto_Rico): close the owner's
 * 11/27, the 11/28 weight and breakfasts on two accounts, an owner day note.
 *
 * What the read found (2026-11-28, `scripts/user-state.mts`):
 *
 * Owner (gabrielandresbermudez@gmail.com, targets 1,850 / 140, unchanged)
 *   11/27        6 rows = 1,658 / 195: the request's 1,568 / 193 plus the
 *                app-logged "Unreal" 90/2 (14:30, tai0WUB0zkNnGsuyrkab). Both
 *                Olé tortillas (60/4 ×2) are there. Rows left alone; day closed.
 *   Weight       dailyWeights/2026-11-28 already 153.6 → checked, not written.
 *   11/28 rows   none; breakfast created → 417 / 63. Day stays open.
 *   Day note     a new home-plan note on 11/28.
 *   Steps        not read or written (ADR-0024).
 *
 * Stephanie (stph.ctllo@gmail.com, targets 1,500 / 110)
 *   11/28 rows   none; breakfast created → 232 / 33. Day stays open. Nothing
 *                else touched.
 *
 * A log row has no "estimated" flag. Dry run unless `--apply`; a re-run plans
 * nothing.
 *
 *   npx jiti scripts/user-data-2026-11-28-breakfasts.mts [--apply]
 */
import { Timestamp, type DocumentReference } from 'firebase-admin/firestore';
import { homePlanOf } from '../packages/core/src/index.ts';
import { at, hm, open, type MealInput } from './lib/user-data.mts';

const PREV = '2026-11-27';
const DAY = '2026-11-28';
const s = await open('user-data-2026-11-28-breakfasts');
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

/** Log the meal; the day must hold nothing else. */
async function firstMeal(user: DocumentReference, who: string, meal: MealInput & { note: string }, total: [number, number]) {
  const rows = await dayRows(user, DAY);
  const have = rows.filter((d) => d.get('mealLabel') === meal.label);
  if (have.length > 1) s.problem(`${who}: ${have.length} rows "${meal.label}"`);
  else if (!have[0]) s.logMeal(user, meal);
  else if (have[0].get('calories') !== meal.kcal || have[0].get('protein') !== meal.protein) s.problem(`${who}: ${DAY} already has "${meal.label}" as ${have[0].get('calories')}/${have[0].get('protein')}`);
  for (const d of rows.filter((r) => r.get('mealLabel') !== meal.label)) s.problem(`${who}: ${DAY} has a row that was not there when it was read: "${d.get('mealLabel')}" [${d.id}]`);
  if (meal.kcal !== total[0] || meal.protein !== total[1]) s.problem(`${who}: total would be ${meal.kcal}/${meal.protein}, the request says ${total.join('/')}`);
  s.markDay(await user.collection('dailyLogged').doc(DAY).get(), null);
}

// ═══ Owner ═══
// 11/27: confirm and close.
const prev = await dayRows(owner, PREV);
const [pk, pp] = sum(prev);
const ole = prev.filter((d) => d.get('mealLabel') === 'Olé Xtreme green tortilla (Spinach & Herbs)');
if (ole.length !== 2) s.problem(`owner: ${PREV} has ${ole.length} Olé tortilla rows, expected 2`);
if (pk !== 1658 || pp !== 195) s.problem(`owner: ${PREV} stores ${pk}/${pp}, read as 1,658/195`);
else s.note(`owner: ${PREV} stores 1,658/195 = the request's 1,568/193 + app-logged "Unreal" 90/2 (14:30) — rows left alone`);
s.markDay(await owner.collection('dailyLogged').doc(PREV).get(), true);

const w = await owner.collection('dailyWeights').doc(DAY).get();
if (!w.exists) s.problem(`owner: no weigh-in on ${DAY} (read as 153.6)`);
else if (w.get('weight') !== 153.6) s.problem(`owner: weigh-in ${DAY} is ${w.get('weight')}, the request says 153.6`);

await firstMeal(owner, 'owner', {
  day: DAY, time: '07:40', slot: 'breakfast', label: 'Pea shake (Greek + pito, no PBfit)', kcal: 417, protein: 63,
  note: '3 scoops SOLO pea protein 210/45 · ½ c Greek yogurt 75/13.5 · 1 pea-scoop pito (17 g) 63/3 · banana 78 g (weighed) 69/1 · water.',
}, [417, 63]);

type Note = { from: string; to: string; label: string; note: string };
const profile = await owner.get();
const stored = JSON.parse(JSON.stringify(profile.get('homePlan') ?? null)) as (Record<string, unknown> & { notes?: Note[] }) | null;
const LABEL = 'Sat 11/28 — scale up, water';
const NOTE = 'Scale up to 153.6 despite a ~1,340 kcal deficit over 11/25–11/27. Water: soreness from three sessions in four days, sodium, food volume. No compensation.';
if (!stored?.notes) s.problem('owner: profile.homePlan has no notes');
else {
  const same = stored.notes.filter((n) => n.from === DAY && n.label === LABEL);
  if (same.length > 1) s.problem(`owner: ${same.length} home-plan notes "${LABEL}"`);
  else if (same[0]?.note !== NOTE) {
    const notes = same[0] ? stored.notes.map((n) => (n === same[0] ? { ...n, note: NOTE } : n)) : [...stored.notes, { from: DAY, to: DAY, label: LABEL, note: NOTE }];
    const next = { ...stored, notes };
    const kept = homePlanOf({ homePlan: next });
    if (kept?.notes?.length !== notes.length || !kept.notes.some((n) => n.label === LABEL && n.note === NOTE)) s.problem(`owner: core homePlanOf drops a note (${notes.length} notes)`);
    else s.update(profile, { homePlan: next }, `owner: homePlan note ${DAY} "${LABEL}" (${notes.length} notes)`);
  }
}
s.note('owner: weight 153.6 on 11/28 already stored — checked, not written');
s.note('owner, left alone: targets · templates · calendar · steps are not read or written (ADR-0024)');

// ═══ Stephanie: the breakfast row only ═══
await firstMeal(steph, 'Stephanie', {
  day: DAY, time: '07:40', slot: 'breakfast', label: 'Half protein yogurt shake', kcal: 232, protein: 33,
  note: '1 scoop pea protein 70/15 · ½ c Greek yogurt 75/13.5 · ¼ c mango kefir 35/2.5 · ½ pea-scoop pito (~9 g) 32/1.5 · ¼ c berries 20/0. No cottage cheese, banana or honey.',
}, [232, 33]);
s.note('Stephanie, left alone: everything else');

await s.run({
  report: async () => {
    for (const [who, user, day] of [['owner', owner, PREV], ['owner', owner, DAY], ['Stephanie', steph, DAY]] as const) {
      const docs = await dayRows(user, day);
      const flag = await user.collection('dailyLogged').doc(day).get();
      const wt = await user.collection('dailyWeights').doc(day).get();
      const [k, p] = sum(docs);
      console.log(`\n${who} ${day}: ${docs.length} row(s) = ${k} kcal / ${p} g · fully logged: ${flag.exists ? flag.get('complete') : 'open'} · weigh-in: ${wt.exists ? wt.get('weight') : '—'}`);
      for (const d of docs) console.log(`  ${hm((d.get('timestamp') as Timestamp).toDate()).slice(7)} ${d.get('mealType')} "${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')}`);
    }
    const hp = homePlanOf((await owner.get()).data() as { homePlan?: unknown });
    console.log(`\nowner home-plan notes: ${hp?.notes?.length}`);
    for (const n of hp?.notes?.filter((n) => n.from === DAY) ?? []) console.log(`owner note ${n.from}→${n.to} "${n.label}": ${n.note}`);
  },
});
