/**
 * Owner data, requested 2026-12-13 (America/Puerto_Rico): the 12/13 weigh-in,
 * breakfast and restaurant lunch. Nothing else on the account; no other
 * account is opened.
 *
 * What the read found (2026-12-13):
 *
 *   Weigh-in   dailyWeights/2026-12-13 is already 151.8 → not written.
 *   Breakfast  the owner logged it in the app as "Protein Pancake x2" 528/55,
 *              breakfast, 08:00 [XpoqvguVIcHP04IE698A]. That IS item 2: the row
 *              is renamed, moved to 07:45 (11:45Z, as requested) and gets C13 and
 *              the breakdown note. Not logged a second time. A log row cannot
 *              point at a My Foods entry, and its `grams` field must describe
 *              the row's whole numbers (an edit re-weighs from it); this row
 *              also holds the syrup, so the batch and its 282 g go in the note.
 *              Fat is left unset: only the syrup's 0 g is known, the batch has
 *              no fat figure.
 *   Lunch      no lunch on 12/13: one new row, 14:00 local (18:00Z), marked
 *              estimated with the app's own marker (estimateQuality
 *              'eyeballed', the "Estimated" sheet's).
 *   Day flag   not requested: the day stays open.
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-12-13-meals.mts [--apply]
 */
import { Timestamp } from 'firebase-admin/firestore';
import { at, hm, open } from './lib/user-data.mts';

const DAY = '2026-12-13';
const s = await open('owner-data-2026-12-13-meals');
const owner = await s.user('gabrielandresbermudez@gmail.com');

const rows = async () => (await owner.collection('dailyLogs')
  .where('timestamp', '>=', Timestamp.fromDate(at(DAY, '00:00')))
  .where('timestamp', '<', Timestamp.fromDate(at('2026-12-14', '00:00')))
  .orderBy('timestamp').get()).docs;
const day = await rows();

// ── 1. weigh-in: already stored ──
const w = await owner.collection('dailyWeights').doc(DAY).get();
if (w.get('weight') !== 151.8) s.problem(`dailyWeights/${DAY} is ${w.get('weight')}, not 151.8`);

// ── 2. breakfast: the app-logged row, renamed and moved ──
const BREAKFAST = {
  id: 'XpoqvguVIcHP04IE698A',
  was: { mealLabel: 'Protein Pancake x2', calories: 528, protein: 55 },
  now: {
    mealLabel: 'Pancake Build C double 282 g + Pearl Milling syrup 1 tbsp',
    mealType: 'breakfast', calories: 528, protein: 55, carbs: 13,
    note: 'Pancake 282 g from batch "Pancake Build C — double (2026-12-11)" (My Foods, 169.5 kcal / 19.6 g protein per 100 g): 478 kcal, P55; carbs and fat not on the batch record (not counted). Pearl Milling Original syrup 1 tbsp (15 mL): 50 kcal, C13, F0, P0, Na 20 mg, added sugar 7.5 g (label: 2 tbsp = 100 kcal, C26, Na 40 mg). Carbs 13 = syrup only.',
  },
  ts: new Date('2026-12-13T11:45:00.000Z'),
};
if (at(DAY, '07:45').getTime() !== BREAKFAST.ts.getTime()) s.problem('07:45 local is not 11:45Z');
const b = day.find((d) => d.id === BREAKFAST.id);
if (!b) s.problem(`breakfast row ${BREAKFAST.id} not found on ${DAY}`);
else {
  const done = b.get('mealLabel') === BREAKFAST.now.mealLabel;
  const base = done ? BREAKFAST.now : BREAKFAST.was;
  if (b.get('calories') !== base.calories || b.get('protein') !== base.protein) s.problem(`breakfast row stored as ${b.get('calories')}/${b.get('protein')}, not ${base.calories}/${base.protein}`);
  else if (!done && b.get('mealLabel') !== BREAKFAST.was.mealLabel) s.problem(`breakfast row label is "${b.get('mealLabel')}"`);
  else {
    const patch: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(BREAKFAST.now)) if (b.get(k) !== v) patch[k] = v;
    if ((b.get('timestamp') as Timestamp).toMillis() !== BREAKFAST.ts.getTime()) patch.timestamp = Timestamp.fromDate(BREAKFAST.ts);
    if (Object.keys(patch).length) s.update(b, patch, `breakfast [${b.id}] → "${BREAKFAST.now.mealLabel}" 07:45, C13 + note (${Object.keys(patch).join(', ')})`);
  }
}
const otherBreakfasts = day.filter((d) => d.get('mealType') === 'breakfast' && d.id !== BREAKFAST.id);
if (otherBreakfasts.length) s.problem(`12/13 has another breakfast: ${otherBreakfasts.map((d) => `"${d.get('mealLabel')}" [${d.id}]`).join(', ')}`);

// ── 3. lunch (restaurant, estimated) ──
const LUNCH = {
  day: DAY, time: '14:00', slot: 'lunch' as const,
  label: 'Pechuga empanada (large) + habichuelas guisadas w/ papas 1 c + salad (no rice)',
  kcal: 950, protein: 64, carbs: 75, fat: 42, estimated: true,
  note: 'Estimated (restaurant, over-logged). Pechuga empanada, large, ~250 g cooked ≈ 625 kcal P52 C30 F32 (breaded fried breast ~2.5 kcal/g, ~0.21 g P/g; ~650 mg Na/100 g) · habichuelas guisadas with potato, 1 c ≈ 300 P11 C40 F10 (USDA-based PR stewed red beans ~208/c, raised for restaurant oil/potato) · salad, lettuce + tomato, no dressing ≈ 25 P1 C5 F0 · white rice not eaten.',
};
if (at(DAY, LUNCH.time).toISOString() !== '2026-12-13T18:00:00.000Z') s.problem(`14:00 is ${at(DAY, LUNCH.time).toISOString()}`);
const lunchHit = day.filter((d) => d.get('mealLabel') === LUNCH.label);
const otherLunches = day.filter((d) => d.get('mealType') === 'lunch' && d.get('mealLabel') !== LUNCH.label);
if (otherLunches.length) s.problem(`12/13 already has a lunch: ${otherLunches.map((d) => `"${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')} [${d.id}]`).join(', ')}`);
if (lunchHit.length > 1) s.problem(`${lunchHit.length} rows "${LUNCH.label}"`);
else if (lunchHit.length === 1) {
  const d = lunchHit[0];
  if (d.get('calories') !== 950 || d.get('protein') !== 64 || d.get('estimateQuality') !== 'eyeballed') s.problem('the lunch is stored with other values');
} else s.logMeal(owner, LUNCH);

s.note('left alone: weigh-in 151.8 · day flag · targets · every other row · no other account opened');

await s.run({
  report: async () => {
    const r = await rows();
    for (const d of r) console.log(`${d.id} ${hm((d.get('timestamp') as Timestamp).toDate())} ${(d.get('timestamp') as Timestamp).toDate().toISOString()} [${d.get('mealType')}] "${d.get('mealLabel')}" ${d.get('calories')} kcal P${d.get('protein')} C${d.get('carbs') ?? '–'} F${d.get('fat') ?? '–'}${d.get('estimateQuality') ? ' (estimated)' : ''}`);
    const k = r.reduce((a, d) => a + d.get('calories'), 0), p = r.reduce((a, d) => a + (d.get('protein') ?? 0), 0);
    console.log(`12/13 total ${k} kcal / ${p} g · floor 1850: ${1850 - k} to go · ceiling 2000: ${2000 - k} left · protein 135: ${135 - p} g to go (min 122: ${122 - p})`);
  },
});
