/**
 * Owner data, requested 2026-12-13 (America/Puerto_Rico), second request of
 * the day: the full 12/13 list again plus dinner and the evening snack.
 * Nothing else on the account; no other account is opened.
 *
 * What the read found (2026-12-13, evening):
 *
 *   Weigh-in   dailyWeights/2026-12-13 is already 151.8 → not written.
 *   Breakfast  [XpoqvguVIcHP04IE698A] already as requested (07:45, 528/55, C13,
 *              note) by `owner-data-2026-12-13-meals` → untouched.
 *   Lunch      [rKvgkj22SsuGK0GaWqnx] already as requested (14:00, 950/64,
 *              C75 F42, estimated) → untouched.
 *   Dinner     the owner logged it in the app as "Pancake" 301/29, dinner,
 *              19:27 [wbkd4vz3ZZDUKvoopzDX]. That IS item 4: renamed, moved to
 *              18:45 (22:45Z, as requested), C13 and the breakdown note, as on
 *              breakfast. Not logged a second time. Fat unset: the batch has no
 *              fat figure.
 *   Snack      none on 12/13: one new row, 21:15 local (01:15Z on 12/14, still
 *              the owner's 12/13), snack. Fibre and sodium have no log field:
 *              they go in the note.
 *   Olé        every saved Olé tortilla already says 4 g protein; the script
 *              fixes one that says 0 (none today).
 *   Day flag   not requested: the day stays open.
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-12-13-evening.mts [--apply]
 */
import { Timestamp } from 'firebase-admin/firestore';
import { at, hm, open } from './lib/user-data.mts';

const DAY = '2026-12-13';
const s = await open('owner-data-2026-12-13-evening');
const owner = await s.user('gabrielandresbermudez@gmail.com');

const rows = async () => (await owner.collection('dailyLogs')
  .where('timestamp', '>=', Timestamp.fromDate(at(DAY, '00:00')))
  .where('timestamp', '<', Timestamp.fromDate(at('2026-12-14', '00:00')))
  .orderBy('timestamp').get()).docs;
const day = await rows();

// ── 1. weigh-in: already stored ──
const w = await owner.collection('dailyWeights').doc(DAY).get();
if (w.get('weight') !== 151.8) s.problem(`dailyWeights/${DAY} is ${w.get('weight')}, not 151.8`);

// ── 2–3. breakfast and lunch: already as requested ──
const DONE = [
  { id: 'XpoqvguVIcHP04IE698A', label: 'Pancake Build C double 282 g + Pearl Milling syrup 1 tbsp', kcal: 528, p: 55, ts: '2026-12-13T11:45:00.000Z', slot: 'breakfast' },
  { id: 'rKvgkj22SsuGK0GaWqnx', label: 'Pechuga empanada (large) + habichuelas guisadas w/ papas 1 c + salad (no rice)', kcal: 950, p: 64, ts: '2026-12-13T18:00:00.000Z', slot: 'lunch' },
];
for (const x of DONE) {
  const d = day.find((r) => r.id === x.id);
  if (!d || d.get('mealLabel') !== x.label || d.get('calories') !== x.kcal || d.get('protein') !== x.p || d.get('mealType') !== x.slot
    || (d.get('timestamp') as Timestamp).toDate().toISOString() !== x.ts) s.problem(`${x.slot} [${x.id}] is not stored as requested`);
}
if (day.find((r) => r.id === DONE[1].id)?.get('estimateQuality') !== 'eyeballed') s.problem('lunch is not marked estimated');

// ── 4. dinner: the app-logged row, renamed and moved ──
const DINNER = {
  id: 'wbkd4vz3ZZDUKvoopzDX',
  was: { mealLabel: 'Pancake', calories: 301, protein: 29 },
  now: {
    mealLabel: 'Pancake Build C double 148 g + Pearl Milling syrup 1 tbsp',
    mealType: 'dinner', calories: 301, protein: 29, carbs: 13,
    note: 'Pancake 148 g from batch "Pancake Build C — double (2026-12-11)" (My Foods, 169.5 kcal / 19.6 g protein per 100 g): 251 kcal, P29; carbs and fat not on the batch record (not counted). Pearl Milling Original syrup 1 tbsp (15 mL): 50 kcal, C13, F0, P0, Na 20 mg. Carbs 13 = syrup only.',
  },
  ts: new Date('2026-12-13T22:45:00.000Z'),
};
if (at(DAY, '18:45').getTime() !== DINNER.ts.getTime()) s.problem('18:45 local is not 22:45Z');
const dn = day.find((d) => d.id === DINNER.id);
if (!dn) s.problem(`dinner row ${DINNER.id} not found on ${DAY}`);
else {
  const done = dn.get('mealLabel') === DINNER.now.mealLabel;
  const base = done ? DINNER.now : DINNER.was;
  if (dn.get('calories') !== base.calories || dn.get('protein') !== base.protein) s.problem(`dinner row stored as ${dn.get('calories')}/${dn.get('protein')}, not ${base.calories}/${base.protein}`);
  else if (!done && dn.get('mealLabel') !== DINNER.was.mealLabel) s.problem(`dinner row label is "${dn.get('mealLabel')}"`);
  else {
    const patch: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(DINNER.now)) if (dn.get(k) !== v) patch[k] = v;
    if ((dn.get('timestamp') as Timestamp).toMillis() !== DINNER.ts.getTime()) patch.timestamp = Timestamp.fromDate(DINNER.ts);
    if (Object.keys(patch).length) s.update(dn, patch, `dinner [${dn.id}] "${dn.get('mealLabel')}" ${hm((dn.get('timestamp') as Timestamp).toDate())} → "${DINNER.now.mealLabel}" 18:45, C13 + note (${Object.keys(patch).join(', ')})`);
  }
}
const otherDinners = day.filter((d) => d.get('mealType') === 'dinner' && d.id !== DINNER.id);
if (otherDinners.length) s.problem(`12/13 has another dinner: ${otherDinners.map((d) => `"${d.get('mealLabel')}" [${d.id}]`).join(', ')}`);

// ── 5. snack ──
const SNACK = {
  day: DAY, time: '21:15', slot: 'snack' as const,
  label: 'Olé Xtreme high-fibre tortillas ×3 (plain)',
  kcal: 180, protein: 12, fat: 4.5,
  note: 'Olé Xtreme Wellness High Fiber tortilla ×3, plain (per tortilla: 60 kcal, P4, fibre 12 g, Na 310 mg): fibre 36 g, Na 930 mg. Carbs not counted (not given).',
};
if (at(DAY, SNACK.time).toISOString() !== '2026-12-14T01:15:00.000Z') s.problem(`21:15 is ${at(DAY, SNACK.time).toISOString()}`);
const snackHit = day.filter((d) => d.get('mealLabel') === SNACK.label);
const otherSnacks = day.filter((d) => d.get('mealType') === 'snack' && d.get('mealLabel') !== SNACK.label);
if (otherSnacks.length) s.problem(`12/13 already has a snack: ${otherSnacks.map((d) => `"${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')} [${d.id}]`).join(', ')}`);
if (snackHit.length > 1) s.problem(`${snackHit.length} rows "${SNACK.label}"`);
else if (snackHit.length === 1) {
  if (snackHit[0].get('calories') !== 180 || snackHit[0].get('protein') !== 12) s.problem('the snack is stored with other values');
} else s.logMeal(owner, SNACK);

// ── Olé saved tortillas with 0 g protein → 4 g ──
for (const coll of ['customFoods', 'presets'] as const) {
  for (const d of (await owner.collection(coll).get()).docs) {
    const name = String(d.get('name') ?? '');
    if (!/ol[eé]/i.test(name) || !/tortilla/i.test(name)) continue;
    if (d.get('protein') === 0) {
      if (d.get('calories') !== 60) s.problem(`${coll}/${d.id} "${name}" is ${d.get('calories')} kcal, not one tortilla — not changed`);
      else s.update(d, { protein: 4 }, `${coll}/${d.id} "${name}" protein 0 → 4`);
    } else s.note(`${coll}/${d.id} "${name}" ${d.get('calories')}/${d.get('protein')} — already right`);
  }
}

s.note('left alone: weigh-in 151.8 · breakfast · lunch · day flag · targets · every other row · no other account opened');

await s.run({
  report: async () => {
    const r = await rows();
    for (const d of r) console.log(`${d.id} ${hm((d.get('timestamp') as Timestamp).toDate())} ${(d.get('timestamp') as Timestamp).toDate().toISOString()} [${d.get('mealType')}] "${d.get('mealLabel')}" ${d.get('calories')} kcal P${d.get('protein')} C${d.get('carbs') ?? '–'} F${d.get('fat') ?? '–'}${d.get('estimateQuality') ? ' (estimated)' : ''}`);
    const k = r.reduce((a, d) => a + d.get('calories'), 0), p = r.reduce((a, d) => a + (d.get('protein') ?? 0), 0);
    console.log(`12/13 total ${k} kcal / ${p} g · floor 1850: ${k >= 1850 ? `${k - 1850} over` : `${1850 - k} under`} · ceiling 2000: ${2000 - k} left · protein 135: ${p - 135 >= 0 ? `+${p - 135}` : p - 135} (min 122: ${p - 122 >= 0 ? `+${p - 122}` : p - 122})`);
  },
});
