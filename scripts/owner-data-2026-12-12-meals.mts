/**
 * Owner data, requested 2026-12-12 (America/Puerto_Rico): Part A, the 12/12
 * breakfast and lunch, and a Quick add for the shake. Values are the owner's,
 * entered exactly. No weigh-in. Part B: the afternoon casein bowl and dinner,
 * a My Foods blueberry bag and a per-weight relleno de papa. (The earlier
 * Part B, casein bowl no PB + pancake, is superseded and not logged.)
 *
 * What the read found (2026-12-12, `scripts/user-state.mts`):
 *
 *   12/12 rows   one row: "Shake" 423/62, breakfast, 09:17, no note, logged in
 *                the app [tKqAMjFDsVEfcjn8jmC4]. That IS the breakfast: the row
 *                is renamed, moved to 09:00 (13:00Z, as requested) and gets C32
 *                F8 and the breakdown note. Not logged a second time.
 *   Lunch        no lunch row on 12/12: one new row, 13:30 local (17:30Z),
 *                690/16 C62 F35. A row has no estimated flag: the note says it.
 *                (The parts as given sum to 692/17; the owner's totals stand.)
 *   Quick add    no "Lean pea shake (no banana/oats)"; nearest are My Foods
 *                "Lean pea shake (evening)" 410/47 and four other pea-shake
 *                Quick adds, all left alone. New Quick add 423/62.
 *   Left alone   weigh-in 152.2 · day flag (unset, the day is open) · home plan
 *                and targets (custom 1850/135, window 1,850–2,000 / 135 min 122).
 *
 * Part B read (2026-12-12, after Part A):
 *
 *   Snack        one app row "Casein" 320/31, snack, 16:35, no note
 *                [L4yJC6q6r3a3C7JPcpai]. That IS the casein bowl: renamed, moved
 *                to 16:20 (20:20Z, as requested), gets C28 F10.5 and the
 *                breakdown note. Not logged a second time.
 *   Dinner       no dinner row: one new row 19:05 (23:05Z) 470/37 C29 F17,
 *                estimated (in the note). Parts sum to F16.5; the owner's 17 stands.
 *   Blueberries  no My Foods "Frozen blueberries (current bag)": new, 140 g
 *                80/1 C20 F0. A food holds no fibre, sugars or sodium (fibre 3,
 *                sugars 14, Na 0 are not stored). "Campoverde frozen blueberries"
 *                140 g 80/1 [mRXVZAdsTanUfnBvHm52] looks like the same bag: left alone.
 *   Relleno      no "Relleno de papa, homemade (per g)". Quick add has no serving,
 *                so it cannot scale by weight: saved to My Foods as 100 g =
 *                220/7 C16 F11 (2.2 kcal, 0.07 P, 0.16 C, 0.11 F per g); the app
 *                scales a gram serving by the weight entered.
 *   Left alone   day flag (unset) · weigh-in · plan · every other saved meal.
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-12-12-meals.mts [--apply]
 */
import { Timestamp } from 'firebase-admin/firestore';
import { nutritionWindowToday, homePlanOf, LOG_LABEL_MAX, LOG_NOTE_MAX } from '../packages/core/src/index.ts';
import { at, hm, open } from './lib/user-data.mts';

const s = await open('owner-data-2026-12-12-meals');
const owner = await s.user('gabrielandresbermudez@gmail.com');
const DAY = '2026-12-12';
const rows = async () => (await owner.collection('dailyLogs')
  .where('timestamp', '>=', Timestamp.fromDate(at(DAY, '00:00')))
  .where('timestamp', '<', Timestamp.fromDate(at('2026-12-13', '00:00')))
  .orderBy('timestamp').get()).docs;
const day = await rows();

// ── 1. breakfast: the app-logged "Shake", renamed and moved ──
const BREAKFAST = {
  id: 'tKqAMjFDsVEfcjn8jmC4',
  was: { mealLabel: 'Shake', mealType: 'breakfast', calories: 423, protein: 62 },
  now: {
    mealLabel: 'Lean pea shake: 3 scoops pea, ½ c Greek, 1 tbsp chia, 1 c frozen wild berries, ice',
    mealType: 'breakfast', calories: 423, protein: 62, carbs: 32, fat: 8,
    note: 'SOLO pea protein 3 scoops 210/45 · Kirkland nonfat Greek yogurt ½ c 75/13.5 · chia 1 tbsp 58/2 · frozen wild berries 1 c 80/1 · ice/water 0.',
  },
  ts: new Date('2026-12-12T13:00:00.000Z'),
};
if (210 + 75 + 58 + 80 !== 423 || Math.round(45 + 13.5 + 2 + 1) !== 62) s.problem('breakfast parts do not add up');
if (BREAKFAST.now.mealLabel.length > LOG_LABEL_MAX || BREAKFAST.now.note.length > LOG_NOTE_MAX) s.problem('breakfast label/note too long');
if (at(DAY, '09:00').getTime() !== BREAKFAST.ts.getTime()) s.problem('breakfast time is not 09:00 local');
const bf = day.find((d) => d.id === BREAKFAST.id);
if (!bf) s.problem(`row ${BREAKFAST.id} is not on 12/12`);
else {
  const done = bf.get('mealLabel') === BREAKFAST.now.mealLabel;
  if (!done) for (const [k, v] of Object.entries(BREAKFAST.was)) if (bf.get(k) !== v) s.problem(`row ${BREAKFAST.id} ${k} is ${bf.get(k)}, not ${v} as read`);
  const patch: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(BREAKFAST.now)) if (bf.get(k) !== v) patch[k] = v;
  if ((bf.get('timestamp') as Timestamp).toMillis() !== BREAKFAST.ts.getTime()) patch.timestamp = Timestamp.fromDate(BREAKFAST.ts);
  if (Object.keys(patch).length)
    s.update(bf, patch, `12/12 row ${BREAKFAST.id}: "${bf.get('mealLabel')}" ${hm((bf.get('timestamp') as Timestamp).toDate()).slice(7)} → "${BREAKFAST.now.mealLabel}" 09:00 · 423/62 + C32 F8 + note`);
}
const otherShakes = day.filter((d) => d.id !== BREAKFAST.id && /shake/i.test(String(d.get('mealLabel'))));
if (otherShakes.length) s.problem(`another shake row on 12/12: ${otherShakes.map((d) => `"${d.get('mealLabel')}" [${d.id}]`).join(', ')}`);

// ── 2. lunch: new, estimated (in the note) ──
const LUNCH = {
  day: DAY, time: '13:30', slot: 'lunch' as const,
  label: 'Relleno de papa (pollo) ~200 g + 2 small sorullitos + 1 tbsp mayo-ketchup + banana 70 g',
  kcal: 690, protein: 16, carbs: 62, fat: 35,
  note: 'Estimated (homemade, not weighed). Relleno de papa, chicken filling ~200 g ≈ 440/14 C32 F22 (~2.2 kcal/g; USDA generic 187/100 g adjusted up for homemade frying) · sorullitos ×2 small (~12 g each) 110/2 C12 F5 (USDA 410/100 g) · mayo-ketchup 1 tbsp 80/0 C2 F8 · banana 70 g 62/1 C16 F0.',
};
if (at(LUNCH.day, LUNCH.time).toISOString() !== '2026-12-12T17:30:00.000Z') s.problem('lunch time is not 2026-12-12T17:30Z');
if (32 + 12 + 2 + 16 !== LUNCH.carbs || 22 + 5 + 8 + 0 !== LUNCH.fat) s.problem('lunch carbs/fat parts do not add up');
const lunchDup = day.filter((d) => d.get('mealType') !== 'dinner' && (d.get('mealLabel') === LUNCH.label || /relleno|sorullit/i.test(String(d.get('mealLabel'))) || d.get('mealType') === 'lunch'));
if (lunchDup.length > 1) s.problem(`${lunchDup.length} lunch rows on 12/12`);
else if (lunchDup.length === 1) {
  const d = lunchDup[0];
  if (d.get('mealLabel') !== LUNCH.label || d.get('calories') !== LUNCH.kcal || d.get('protein') !== LUNCH.protein) s.problem(`a lunch row is already on 12/12: "${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')} [${d.id}]`);
} else s.logMeal(owner, LUNCH);

// ── 3. Quick add ──
const QA = { name: 'Lean pea shake (no banana/oats)', calories: 423, protein: 62 };
const presets = (await owner.collection('presets').where('name', '==', QA.name).get()).docs;
if (presets.length > 1) s.problem(`${presets.length} Quick adds "${QA.name}"`);
else if (presets.length === 1) {
  if (presets[0].get('calories') !== QA.calories || presets[0].get('protein') !== QA.protein) s.problem(`Quick add "${QA.name}" exists as ${presets[0].get('calories')}/${presets[0].get('protein')}`);
} else s.saveMeal(owner, 'quickAdd', QA);

// ── 4. Part B snack: the app-logged "Casein", renamed and moved ──
const SNACK = {
  id: 'L4yJC6q6r3a3C7JPcpai',
  was: { mealLabel: 'Casein', mealType: 'snack', calories: 320, protein: 31 },
  now: {
    mealLabel: 'Casein bowl: ½ c Greek, ½ c Daisy 2% cottage, ½ c blueberries, 1 tbsp PB',
    mealType: 'snack', calories: 320, protein: 31, carbs: 28, fat: 10.5,
    note: 'Kirkland nonfat Greek yogurt ½ c 75/13.5 · Daisy 2% cottage cheese ½ c 90/13 · frozen blueberries ½ c (~105 g) 60/0.75 · peanut butter 1 tbsp 95/4.',
  },
  ts: new Date('2026-12-12T20:20:00.000Z'),
};
if (75 + 90 + 60 + 95 !== 320 || Math.round(13.5 + 13 + 0.75 + 4) !== 31) s.problem('snack parts do not add up');
if (at(DAY, '16:20').getTime() !== SNACK.ts.getTime()) s.problem('snack time is not 16:20 local');
if (SNACK.now.mealLabel.length > LOG_LABEL_MAX || SNACK.now.note.length > LOG_NOTE_MAX) s.problem('snack label/note too long');
const sn = day.find((d) => d.id === SNACK.id);
if (!sn) s.problem(`row ${SNACK.id} is not on 12/12`);
else {
  if (sn.get('mealLabel') !== SNACK.now.mealLabel) for (const [k, v] of Object.entries(SNACK.was)) if (sn.get(k) !== v) s.problem(`row ${SNACK.id} ${k} is ${sn.get(k)}, not ${v} as read`);
  const patch: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(SNACK.now)) if (sn.get(k) !== v) patch[k] = v;
  if ((sn.get('timestamp') as Timestamp).toMillis() !== SNACK.ts.getTime()) patch.timestamp = Timestamp.fromDate(SNACK.ts);
  if (Object.keys(patch).length)
    s.update(sn, patch, `12/12 row ${SNACK.id}: "${sn.get('mealLabel')}" ${hm((sn.get('timestamp') as Timestamp).toDate()).slice(7)} → "${SNACK.now.mealLabel}" 16:20 · 320/31 + C28 F10.5 + note`);
}
const otherCasein = day.filter((d) => d.id !== SNACK.id && /casein/i.test(String(d.get('mealLabel'))));
if (otherCasein.length) s.problem(`another casein row on 12/12: ${otherCasein.map((d) => `"${d.get('mealLabel')}" [${d.id}]`).join(', ')}`);

// ── 5. Part B dinner: new, estimated (in the note) ──
const DINNER = {
  day: DAY, time: '19:05', slot: 'dinner' as const,
  label: 'Leftover relleno de papa (pollo) 150 g + 1 c egg whites + mushrooms & onions',
  kcal: 470, protein: 37, carbs: 29, fat: 17,
  note: 'Estimated (homemade leftover, not weighed exactly). Relleno de papa, chicken filling 150 g reheated in a dry pan ≈ 330/10 C24 F16.5 (~2.2 kcal/g) · liquid egg whites 1 c ≈ 125/26 C2 F0, cooked in the relleno\'s own oil (no added fat) · mushrooms + onions, small ~15/1 C3 F0.',
};
if (at(DINNER.day, DINNER.time).toISOString() !== '2026-12-12T23:05:00.000Z') s.problem('dinner time is not 2026-12-12T23:05Z');
if (330 + 125 + 15 !== DINNER.kcal || 10 + 26 + 1 !== DINNER.protein || 24 + 2 + 3 !== DINNER.carbs) s.problem('dinner parts do not add up');
const dinnerRows = day.filter((d) => d.get('mealType') === 'dinner' || /egg white|leftover relleno/i.test(String(d.get('mealLabel'))));
if (dinnerRows.length > 1) s.problem(`${dinnerRows.length} dinner rows on 12/12`);
else if (dinnerRows.length === 1) {
  const d = dinnerRows[0];
  if (d.get('mealLabel') !== DINNER.label || d.get('calories') !== DINNER.kcal || d.get('protein') !== DINNER.protein) s.problem(`a dinner row is already on 12/12: "${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')} [${d.id}]`);
} else s.logMeal(owner, DINNER);

// ── 6–7. My Foods: the blueberry bag (140 g) and relleno de papa by weight (100 g) ──
const FOODS = [
  { name: 'Frozen blueberries (current bag)', calories: 80, protein: 1, carbs: 20, fat: 0, servingSize: 140, servingUnit: 'g' as const },
  { name: 'Relleno de papa, homemade (per g)', calories: 220, protein: 7, carbs: 16, fat: 11, servingSize: 100, servingUnit: 'g' as const },
];
if (Math.abs(80 / 140 - 0.571) > 0.001) s.problem('blueberry kcal/g is not 0.571');
for (const f of FOODS) {
  const [mine, quick] = await Promise.all(['customFoods', 'presets'].map(async (c) => (await owner.collection(c).where('name', '==', f.name).get()).docs));
  if (quick.length) s.problem(`a Quick add "${f.name}" exists [${quick[0].id}]`);
  if (mine.length > 1) s.problem(`${mine.length} My Foods "${f.name}"`);
  else if (mine.length === 1) {
    const d = mine[0];
    for (const k of ['calories', 'protein', 'carbs', 'fat', 'servingSize', 'servingUnit'] as const) if (d.get(k) !== f[k]) s.problem(`My Foods "${f.name}" ${k} is ${d.get(k)}, not ${f[k]}`);
  } else s.saveMeal(owner, 'myFoods', f);
}

s.note('dinner parts sum to F16.5; the row carries the owner\'s 17');
s.note('blueberry fibre 3 / sugars 14 (0 added) / Na 0 per 140 g: no such fields on a food, not stored');
s.note('relleno saved to My Foods 100 g (Quick add has no serving, cannot scale by weight)');
s.note('lunch parts as given sum to 692/17; the row carries the owner\'s totals 690/16');
s.note('left alone: weigh-in 152.2 · day flag (open) · home plan, targets, My Foods and the other pea-shake Quick adds · 12/11');

await s.run({
  report: async () => {
    const docs = await rows();
    const sum = (k: string) => docs.reduce((n, d) => n + (d.get(k) ?? 0), 0);
    console.log(`\n12/12: ${docs.length} rows = ${sum('calories')} kcal / ${sum('protein')} g P / C${sum('carbs')} F${sum('fat')}`);
    for (const d of docs) console.log(`  ${hm((d.get('timestamp') as Timestamp).toDate()).slice(7)} ${String(d.get('mealType')).padEnd(9)} "${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein') ?? 0} C${d.get('carbs') ?? '–'} F${d.get('fat') ?? '–'} note:${d.get('note') ? 'yes' : '–'} [${d.id}]`);
    for (const d of (await owner.collection('presets').where('name', '==', QA.name).get()).docs) console.log(`Quick add [${d.id}] ${JSON.stringify(d.data())}`);
    for (const f of FOODS) for (const d of (await owner.collection('customFoods').where('name', '==', f.name).get()).docs) { const { createdAt: _c, ...rest } = d.data(); console.log(`My Foods [${d.id}] ${JSON.stringify(rest)}`); }
    const p = await owner.get();
    console.log(`window ${JSON.stringify(nutritionWindowToday(homePlanOf(p.data() as { homePlan?: unknown }), DAY))} · target ${p.get('manualCaloriesTarget')}/${p.get('manualProteinTarget')}`);
  },
});
