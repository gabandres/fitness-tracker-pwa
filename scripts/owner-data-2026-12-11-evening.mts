/**
 * Owner data, requested 2026-12-11 evening (America/Puerto_Rico): log the
 * 12/11 snack and dinner. Values are the owner's, entered exactly. No weigh-in.
 *
 * What the read found (2026-12-11):
 *
 *   12/11 rows   four rows, 1,480 / 141, day not flagged. The owner had already
 *                logged the yogurt bowl in the app as "Casein Bowl + Banana"
 *                362/32, dinner, 17:48:38 [HlHR643dZmtolflwXO5e]. That IS item
 *                1: the row is renamed, moved to snack and 17:45:00 (21:45Z, as
 *                requested), and gets C39 F11. Not logged a second time.
 *   Dinner       no pancake row on 12/11: one new row, 21:45 local
 *                (2026-12-12T01:45Z), 472/37 C42 F3, carbs and fat marked
 *                estimated in the note (a row has no estimated flag).
 *   Day flag     not requested: the day stays open.
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-12-11-evening.mts [--apply]
 */
import { Timestamp } from 'firebase-admin/firestore';
import { nutritionWindowToday, homePlanOf, LOG_LABEL_MAX, LOG_NOTE_MAX } from '../packages/core/src/index.ts';
import { at, hm, open } from './lib/user-data.mts';

const s = await open('owner-data-2026-12-11-evening');
const owner = await s.user('gabrielandresbermudez@gmail.com');
const DAY = '2026-12-11';
const rows = async () => (await owner.collection('dailyLogs')
  .where('timestamp', '>=', Timestamp.fromDate(at(DAY, '00:00')))
  .where('timestamp', '<', Timestamp.fromDate(at('2026-12-12', '00:00')))
  .orderBy('timestamp').get()).docs;
const day = await rows();

// ── 1. the snack: the app-logged row, renamed and moved ──
const SNACK = {
  id: 'HlHR643dZmtolflwXO5e',
  was: { mealLabel: 'Casein Bowl + Banana', mealType: 'dinner', calories: 362, protein: 32 },
  now: { mealLabel: 'Yogurt bowl: ½ c cottage, ½ c Greek, banana 70 g, ½ c blueberries, 1 tbsp PB', mealType: 'snack', calories: 362, protein: 32, carbs: 39, fat: 11 },
  ts: new Date('2026-12-11T21:45:00.000Z'),
};
if (SNACK.now.mealLabel.length > LOG_LABEL_MAX) s.problem('snack label too long');
const snack = day.find((d) => d.id === SNACK.id);
if (!snack) s.problem(`row ${SNACK.id} is not on 12/11`);
else {
  const patch: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(SNACK.now)) if (snack.get(k) !== v) patch[k] = v;
  if ((snack.get('timestamp') as Timestamp).toMillis() !== SNACK.ts.getTime()) patch.timestamp = Timestamp.fromDate(SNACK.ts);
  const done = snack.get('mealLabel') === SNACK.now.mealLabel;
  if (!done) for (const [k, v] of Object.entries(SNACK.was)) if (snack.get(k) !== v) s.problem(`row ${SNACK.id} ${k} is ${snack.get(k)}, not ${v} as read`);
  if (snack.get('calories') !== 362 || snack.get('protein') !== 32) s.problem(`row ${SNACK.id} is ${snack.get('calories')}/${snack.get('protein')}, not 362/32`);
  if (Object.keys(patch).length)
    s.update(snack, patch, `12/11 row ${SNACK.id}: "${SNACK.was.mealLabel}" dinner ${hm((snack.get('timestamp') as Timestamp).toDate()).slice(7)} → "${SNACK.now.mealLabel}" snack 17:45 · 362/32 + C39 F11`);
}

// ── 2. the dinner: new ──
const DINNER = {
  day: DAY, time: '21:45', slot: 'dinner' as const,
  label: 'Pancake Build C double 183 g + banana 70 g + Pearl Milling syrup 2 tbsp',
  kcal: 472, protein: 37, carbs: 42, fat: 3,
  note: 'Pancake Build C double 183 g × 1.695 kcal/g = 310 kcal, × 0.196 g/g = 36 g protein (batch 2026-12-11) · banana 70 g 62/1 C16 · Pearl Milling syrup 2 tbsp (label) 100/0 C26 F0, Na 40 mg, added sugar 15 g. Carbs and fat estimated (no pancake label values).',
};
if (at(DINNER.day, DINNER.time).toISOString() !== '2026-12-12T01:45:00.000Z') s.problem('dinner time is not 2026-12-12T01:45Z');
if (310 + 62 + 100 !== DINNER.kcal || 36 + 1 + 0 !== DINNER.protein) s.problem('dinner parts do not add up');
if (DINNER.label.length > LOG_LABEL_MAX || DINNER.note.length > LOG_NOTE_MAX) s.problem(`dinner label/note ${DINNER.label.length}/${DINNER.note.length} chars`);
const dup = day.filter((d) => d.get('mealLabel') === DINNER.label || /pancake/i.test(String(d.get('mealLabel'))));
if (dup.length > 1) s.problem(`${dup.length} pancake rows on 12/11`);
else if (dup.length === 1) {
  const d = dup[0];
  if (d.get('mealLabel') !== DINNER.label || d.get('calories') !== DINNER.kcal || d.get('protein') !== DINNER.protein) s.problem(`a pancake row is already on 12/11: "${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')} [${d.id}]`);
} else s.logMeal(owner, DINNER);

s.note('left alone: the three other 12/11 rows (breakfast, lunch, Unreal) · day flag (open) · weigh-in (none) · My Foods and the home plan (pancake batch record is a separate script)');

await s.run({
  report: async () => {
    const docs = await rows();
    const kcal = docs.reduce((n, d) => n + (d.get('calories') ?? 0), 0);
    const protein = docs.reduce((n, d) => n + (d.get('protein') ?? 0), 0);
    console.log(`\n12/11: ${docs.length} rows = ${kcal} kcal / ${protein} g`);
    for (const d of docs) console.log(`  ${hm((d.get('timestamp') as Timestamp).toDate()).slice(7)} ${String(d.get('mealType')).padEnd(9)} "${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein') ?? 0} C${d.get('carbs') ?? '–'} F${d.get('fat') ?? '–'} [${d.id}]`);
    const p = await owner.get();
    console.log(`window ${JSON.stringify(nutritionWindowToday(homePlanOf(p.data() as { homePlan?: unknown }), DAY))} · target ${p.get('manualCaloriesTarget')}/${p.get('manualProteinTarget')}`);
  },
});
