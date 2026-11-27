/**
 * User data, requested 2026-11-27 (America/Puerto_Rico), the third prompt of
 * the day: the 11/27 dinners on two accounts. Everything earlier in the
 * request was stored by `user-data-2026-11-27-breakfasts.mts` and
 * `user-data-2026-11-27-lunches.mts` (both re-run plan 0), so it is only
 * checked here.
 *
 * What the read found (2026-11-27, `scripts/user-state.mts`):
 *
 * Owner (gabrielandresbermudez@gmail.com, targets 1,850 / 140, unchanged)
 *   11/27 rows   breakfast 410/63 [y6pBJnX6E9eaxbLWyRgv] · lunch 511/70
 *                [QvlqqHPgj08uetiRkULM] · "Unreal" 90/2 at 14:30
 *                [tai0WUB0zkNnGsuyrkab], logged in the app and not in the
 *                request. Dinner created. The request's 1,448 / 185 is the
 *                three meals it names; with the Unreal the stored day is
 *                1,538 / 187. The Unreal stays. Day stays open.
 *   Steps        not read or written (ADR-0024).
 *
 * Stephanie (stph.ctllo@gmail.com, targets 1,500 / 110)
 *   11/27 rows   breakfast 600/67 [ZmMWBJcEsoj0HMF99J1Y] · lunch already
 *                394/36 [AJZwUJq1q5eEcUmlfZZt] (corrected by the lunches
 *                script). Dinner created → 1,280 / 125: the request says
 *                1,280 / 126, but its three rows add to 125 g. Day stays open.
 *
 * A log row has no "estimated" flag: the note says it. Dry run unless
 * `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/user-data-2026-11-27-dinners.mts [--apply]
 */
import { Timestamp, type DocumentReference } from 'firebase-admin/firestore';
import { at, hm, open, type MealInput } from './lib/user-data.mts';

const DAY = '2026-11-27';
const s = await open('user-data-2026-11-27-dinners');
const owner = await s.user('gabrielandresbermudez@gmail.com');
const steph = await s.user('stph.ctllo@gmail.com');

const dayRows = async (user: DocumentReference, day: string) => (await user.collection('dailyLogs')
  .where('timestamp', '>=', Timestamp.fromDate(at(day, '00:00')))
  .where('timestamp', '<', Timestamp.fromDate(new Date(at(day, '00:00').getTime() + 86_400_000)))
  .orderBy('timestamp').get()).docs;

/** Log the dinner; the day must hold the known rows and nothing else.
 *  `counted` are the known rows the request's total includes. */
async function dinner(user: DocumentReference, who: string, known: Record<string, [number, number]>, counted: string[], meal: MealInput & { note: string }, total: [number, number]) {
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
  if (sum[0] !== total[0] || sum[1] !== total[1]) s.problem(`${who}: total would be ${sum.join('/')}, expected ${total.join('/')}`);
  s.markDay(await user.collection('dailyLogged').doc(DAY).get(), null);
}

// ═══ Owner ═══
const w = await owner.collection('dailyWeights').doc(DAY).get();
if (w.get('weight') !== 153) s.problem(`owner: weigh-in ${DAY} is ${w.exists ? w.get('weight') : 'missing'}, expected 153`);
await dinner(owner, 'owner', {
  y6pBJnX6E9eaxbLWyRgv: [410, 63], QvlqqHPgj08uetiRkULM: [511, 70], tai0WUB0zkNnGsuyrkab: [90, 2],
}, ['y6pBJnX6E9eaxbLWyRgv', 'QvlqqHPgj08uetiRkULM'], {
  day: DAY, time: '18:10', slot: 'dinner', label: 'Eggs + vegetables + cheddar + Canadian bacon + Olé green + steak', kcal: 527, protein: 52,
  note: 'Estimated. Mixed vegetables 156 g (weighed) 47/3 · 3 eggs 210/18 · 1 cheddar slice 80/5 · 2 slices Jones Canadian bacon 40/7 · 1 Olé Xtreme green tortilla 60/4 · leftover lean steak ~47 g (half of 95 g) 90/14.',
}, [1448, 185]);
s.note('owner: "Unreal" 90/2 at 14:30 [tai0WUB0zkNnGsuyrkab] is not in the request\'s 1,448/185 and is left as it is → stored day 1,538/187');
s.note('owner, left alone: weight · breakfast · lunch · targets · steps are not read or written (ADR-0024)');

// ═══ Stephanie: the dinner row only ═══
await dinner(steph, 'Stephanie', {
  ZmMWBJcEsoj0HMF99J1Y: [600, 67], AJZwUJq1q5eEcUmlfZZt: [394, 36],
}, ['ZmMWBJcEsoj0HMF99J1Y', 'AJZwUJq1q5eEcUmlfZZt'], {
  day: DAY, time: '18:30', slot: 'dinner', label: 'Leftover steak + mozzarella + amarillos', kcal: 286, protein: 22,
  note: 'Estimated. Leftover lean steak ~47 g (half of 95 g) 90/14 · ¼ cup shredded mozzarella (~28 g) 80/7 · 2 amarillo slices (~70 g) 116/1.',
}, [1280, 125]);
s.note('Stephanie: lunch already 394/36 (item 4 done earlier) · the request says 1,280/126; its rows add to 1,280/125');
s.note('Stephanie, left alone: everything else');

await s.run({
  report: async () => {
    for (const [who, user] of [['owner', owner], ['Stephanie', steph]] as const) {
      const docs = await dayRows(user, DAY);
      const flag = await user.collection('dailyLogged').doc(DAY).get();
      console.log(`\n${who} ${DAY}: ${docs.length} row(s) = ${docs.reduce((n, d) => n + (d.get('calories') ?? 0), 0)} kcal / ${docs.reduce((n, d) => n + (d.get('protein') ?? 0), 0)} g · fully logged: ${flag.exists ? flag.get('complete') : 'open'}`);
      for (const d of docs) console.log(`  ${hm((d.get('timestamp') as Timestamp).toDate()).slice(7)} ${d.get('mealType')} "${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')}`);
    }
  },
});
