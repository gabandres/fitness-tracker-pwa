/**
 * Owner data, requested 2026-12-14 (America/Puerto_Rico): the 12/14 lunch,
 * beef + steamed veg + 2 Olé tortillas. Nothing else on the account; no other
 * account is opened.
 *
 * What the read found (2026-12-14): 12/14 holds one row, the 09:50 pea shake
 * (breakfast, 492/66). No lunch, so one new row: lunch, 14:15 local (18:15Z).
 * The rule asked for: a lunch already on 12/14 is updated, never doubled.
 * The ingredient sums (468 kcal / 43 g P / 48 g C / 17 g F) match the totals.
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-12-14-lunch.mts [--apply]
 */
import { Timestamp } from 'firebase-admin/firestore';
import { at, hm, open } from './lib/user-data.mts';

const DAY = '2026-12-14';
const s = await open('owner-data-2026-12-14-lunch');
const owner = await s.user('gabrielandresbermudez@gmail.com');

const rows = async () => (await owner.collection('dailyLogs')
  .where('timestamp', '>=', Timestamp.fromDate(at(DAY, '00:00')))
  .where('timestamp', '<', Timestamp.fromDate(at('2026-12-15', '00:00')))
  .orderBy('timestamp').get()).docs;
const day = await rows();

/** name, kcal, protein, carbs, fat, detail */
const INGREDIENTS = [
  ['Beef mix (88% lean ground beef w/ onion), 102 g cooked', 244, 28, 1, 13, 'USDA 88% interpolated; over-logged as all beef'],
  ['Steamed cauliflower/broccoli/carrots, 347 g (plate 449 − beef 102)', 104, 7, 21, 1, ''],
  ['Olé Xtreme green tortilla × 2', 120, 8, 26, 3, 'fibre 24 g, Na 620 mg'],
] as const;
const sum = (i: 1 | 2 | 3 | 4) => INGREDIENTS.reduce((a, x) => a + x[i], 0);
if (sum(1) !== 468 || sum(2) !== 43 || sum(3) !== 48 || sum(4) !== 17) s.problem(`ingredients sum to ${sum(1)}/${sum(2)}/${sum(3)}/${sum(4)}, not 468/43/48/17`);

const LUNCH = {
  day: DAY, time: '14:15', slot: 'lunch' as const,
  label: '88% lean ground beef w/ onion 102 g + steamed veg 347 g + 2 Olé tortillas',
  kcal: 468, protein: 43, carbs: 48, fat: 17,
  note: INGREDIENTS.map(([n, k, p, c, f, d]) => `${n}: ${k}/P${p}/C${c}/F${f}${d ? ` (${d})` : ''}`).join(' · '),
};
if (at(DAY, LUNCH.time).toISOString() !== '2026-12-14T18:15:00.000Z') s.problem(`14:15 is ${at(DAY, LUNCH.time).toISOString()}`);
if (LUNCH.note.length > 500) s.problem(`note is ${LUNCH.note.length} chars (max 500)`);

const lunches = day.filter((d) => d.get('mealType') === 'lunch');
if (lunches.length > 1) s.problem(`${lunches.length} lunches on ${DAY}: ${lunches.map((d) => d.id).join(', ')}`);
else if (lunches.length === 1) {
  const d = lunches[0];
  const want: Record<string, unknown> = { mealLabel: LUNCH.label, calories: LUNCH.kcal, protein: LUNCH.protein, carbs: LUNCH.carbs, fat: LUNCH.fat, note: LUNCH.note };
  const patch: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(want)) if (d.get(k) !== v) patch[k] = v;
  if ((d.get('timestamp') as Timestamp).toMillis() !== at(DAY, LUNCH.time).getTime()) patch.timestamp = Timestamp.fromDate(at(DAY, LUNCH.time));
  if (Object.keys(patch).length) s.update(d, patch, `lunch [${d.id}] updated (${Object.keys(patch).join(', ')})`);
} else s.logMeal(owner, LUNCH);

s.note('left alone: the pea shake · weigh-in · day flag (dinner still to come) · targets · no other account opened');

await s.run({
  report: async () => {
    const r = await rows();
    for (const d of r) console.log(`${d.id} ${hm((d.get('timestamp') as Timestamp).toDate())} ${(d.get('timestamp') as Timestamp).toDate().toISOString()} [${d.get('mealType')}] "${d.get('mealLabel')}" ${d.get('calories')} kcal P${d.get('protein')} C${d.get('carbs') ?? '–'} F${d.get('fat') ?? '–'}`);
    const k = r.reduce((a, d) => a + d.get('calories'), 0), p = r.reduce((a, d) => a + (d.get('protein') ?? 0), 0);
    console.log(`12/14 total ${k} kcal / ${p} g · floor 1850: ${1850 - k} to go · protein 135: ${135 - p} g to go`);
  },
});
