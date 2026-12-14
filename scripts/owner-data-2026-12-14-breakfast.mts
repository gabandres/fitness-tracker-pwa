/**
 * Owner data, requested 2026-12-14 (America/Puerto_Rico): the 12/14 breakfast,
 * a pea shake. Nothing else on the account; no other account is opened.
 *
 * What the read found (2026-12-14): 12/14 has no log rows (weigh-in 152 only),
 * so no pea shake to update: one new row, breakfast, 09:50 local (13:50Z).
 * The rule asked for: a pea shake already on 12/14 is updated, never doubled.
 * The ingredient sums (492 kcal, 65.5 g protein) match the totals given
 * (492 / 66, protein rounded).
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-12-14-breakfast.mts [--apply]
 */
import { Timestamp } from 'firebase-admin/firestore';
import { at, hm, open } from './lib/user-data.mts';

const DAY = '2026-12-14';
const s = await open('owner-data-2026-12-14-breakfast');
const owner = await s.user('gabrielandresbermudez@gmail.com');

const rows = async () => (await owner.collection('dailyLogs')
  .where('timestamp', '>=', Timestamp.fromDate(at(DAY, '00:00')))
  .where('timestamp', '<', Timestamp.fromDate(at('2026-12-15', '00:00')))
  .orderBy('timestamp').get()).docs;
const day = await rows();

const INGREDIENTS = [
  ['3 scoops SOLO pea protein', 210, 45],
  ['½ c Kirkland nonfat Greek yogurt', 75, 13.5],
  ['¼ c rolled oats', 75, 3],
  ['Pito (Andean grain mix), 1 pea-scoop (17 g)', 63, 3],
  ['Frozen banana ~77 g', 69, 1],
] as const;
const sumK = INGREDIENTS.reduce((a, i) => a + i[1], 0);
const sumP = INGREDIENTS.reduce((a, i) => a + i[2], 0);
if (sumK !== 492 || Math.round(sumP) !== 66) s.problem(`ingredients sum to ${sumK}/${sumP}, not 492/66`);

const SHAKE = {
  day: DAY, time: '09:50', slot: 'breakfast' as const,
  label: 'Pea shake (Greek + oats + pito)',
  kcal: 492, protein: 66,
  note: `Post-workout. Push v2.5 trained fasted this morning. Same build as 12/09. ${INGREDIENTS.map(([n, k, p]) => `${n} ${k}/P${p}`).join(' · ')} · water.`,
};
if (at(DAY, SHAKE.time).toISOString() !== '2026-12-14T13:50:00.000Z') s.problem(`09:50 is ${at(DAY, SHAKE.time).toISOString()}`);

const shakes = day.filter((d) => /pea\s*shake/i.test(String(d.get('mealLabel') ?? '')));
if (shakes.length > 1) s.problem(`${shakes.length} pea shakes on ${DAY}: ${shakes.map((d) => d.id).join(', ')}`);
else if (shakes.length === 1) {
  const d = shakes[0];
  const want: Record<string, unknown> = { mealLabel: SHAKE.label, mealType: SHAKE.slot, calories: SHAKE.kcal, protein: SHAKE.protein, note: SHAKE.note };
  const patch: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(want)) if (d.get(k) !== v) patch[k] = v;
  if ((d.get('timestamp') as Timestamp).toMillis() !== at(DAY, SHAKE.time).getTime()) patch.timestamp = Timestamp.fromDate(at(DAY, SHAKE.time));
  if (Object.keys(patch).length) s.update(d, patch, `pea shake [${d.id}] updated (${Object.keys(patch).join(', ')})`);
} else s.logMeal(owner, SHAKE);

s.note('left alone: weigh-in · day flag · targets · every other row · no other account opened');

await s.run({
  report: async () => {
    const r = await rows();
    for (const d of r) console.log(`${d.id} ${hm((d.get('timestamp') as Timestamp).toDate())} ${(d.get('timestamp') as Timestamp).toDate().toISOString()} [${d.get('mealType')}] "${d.get('mealLabel')}" ${d.get('calories')} kcal P${d.get('protein')}`);
    const k = r.reduce((a, d) => a + d.get('calories'), 0), p = r.reduce((a, d) => a + (d.get('protein') ?? 0), 0);
    console.log(`12/14 total ${k} kcal / ${p} g · floor 1850: ${1850 - k} to go · protein 135: ${135 - p} g to go`);
  },
});
