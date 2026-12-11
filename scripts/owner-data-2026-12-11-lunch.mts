/**
 * Owner data, requested 2026-12-11 (America/Puerto_Rico): the 12/11 lunch.
 * Nothing else on the account; no other account is opened.
 *
 * What the read found (2026-12-11, after breakfast):
 *   Breakfast   already logged (owner-data-2026-12-11-breakfast.mts) as
 *               458/52 C12 F22 with the carton eggs [GPpBgdiuMNBqDM5KqzH2] →
 *               the request's 475/50 entry is skipped ("only if no breakfast").
 *   Lunch       none on 12/11 → logged 13:15 local (17:15Z).
 *   Olé         My Foods "Olé Xtreme Wellness High Fiber tortilla" 60/4 and
 *               Quick add "Olé Xtreme green tortilla (Spinach & Herbs)" 60/4:
 *               protein is already 4 g → nothing to fix.
 *   Weigh-in    152.8 stored → not written.
 * The row is built by core's `toLogDoc` (the app's own log writer); no sodium
 * or fibre field on a log row, so those stay in the note.
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-12-11-lunch.mts [--apply]
 */
import { Timestamp } from 'firebase-admin/firestore';
import { at, hm, open } from './lib/user-data.mts';

const DAY = '2026-12-11';
const s = await open('owner-data-2026-12-11-lunch');
const owner = await s.user('gabrielandresbermudez@gmail.com');

const LUNCH = {
  day: DAY, time: '13:15', slot: 'lunch' as const,
  label: '88% lean ground beef w/ onion 153 g + steamed veg 277 g + 2 Olé green tortillas',
  kcal: 570, protein: 55, carbs: 45, fat: 24,
  note: 'Beef mix (88% lean ground beef w/ onion) 153 g cooked 365 kcal P42 C2 F20 (USDA 88% interpolated, over-logged as all beef) · steamed cauliflower/broccoli/carrots 277 g 85 P5.5 C17 F0.5 · Olé Xtreme green ×2 120 P8 C26 F3 (fibre 24 g, Na 620 mg).',
};
if (at(DAY, LUNCH.time).toISOString() !== '2026-12-11T17:15:00.000Z') s.problem(`13:15 is ${at(DAY, LUNCH.time).toISOString()}`);

const dayRows = async () => (await owner.collection('dailyLogs').where('timestamp', '>=', Timestamp.fromDate(at(DAY, '00:00'))).where('timestamp', '<', Timestamp.fromDate(at('2026-12-12', '00:00'))).get()).docs;
const rows = await dayRows();
const BREAKFAST = 'GPpBgdiuMNBqDM5KqzH2';
if (!rows.some((d) => d.id === BREAKFAST && d.get('mealType') === 'breakfast' && d.get('calories') === 458)) s.problem('the 12/11 breakfast is not the one logged this morning');
// Logged in the app at 13:41 while the lunch waited for the owner's OK: kept.
const UNREAL = 'wmtRTgNmtTEOlcpN6Zsh';
if (!rows.some((d) => d.id === UNREAL && d.get('calories') === 90 && d.get('protein') === 2)) s.problem('the 13:41 "Unreal" 90/2 is not as read');
const other = rows.filter((d) => d.id !== BREAKFAST && d.id !== UNREAL && d.get('mealLabel') !== LUNCH.label);
if (other.length) s.problem(`12/11 has rows the read did not show: ${other.map((d) => `[${d.get('mealType')}] "${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')}`).join(', ')}`);
const hit = rows.filter((d) => d.get('mealLabel') === LUNCH.label);
if (hit.length > 1) s.problem(`${hit.length} lunch rows`);
else if (hit.length === 1) {
  const d = hit[0];
  if (d.get('calories') !== 570 || d.get('protein') !== 55 || d.get('carbs') !== 45 || d.get('fat') !== 24) s.problem('the lunch is stored with other numbers');
} else s.logMeal(owner, LUNCH);

for (const [col, id] of [['customFoods', 'ZZrzW8zAqoeOc61dULpw'], ['presets', 'ABJM9EVwkqJWdcBEFzv0']] as const) {
  const f = await owner.collection(col).doc(id).get();
  if (!f.exists || f.get('protein') !== 4) s.problem(`${col}/${id} "${f.get('name')}" protein is ${f.get('protein')}, not 4`);
}
if ((await owner.collection('dailyWeights').doc(DAY).get()).get('weight') !== 152.8) s.problem(`dailyWeights/${DAY} is not 152.8`);

s.note('left alone: breakfast (already logged, 458/52) · "Unreal" 13:41 90/2 (app-logged) · Olé foods (already 4 g) · weigh-in 152.8 · day flag · targets · stph not opened');

await s.run({
  report: async () => {
    const r = await dayRows();
    for (const d of r) console.log(`${d.id} ${hm((d.get('timestamp') as Timestamp).toDate())} ${(d.get('timestamp') as Timestamp).toDate().toISOString()} [${d.get('mealType')}] "${d.get('mealLabel')}" ${d.get('calories')} kcal P${d.get('protein')} C${d.get('carbs')} F${d.get('fat')}`);
    const k = r.reduce((a, d) => a + d.get('calories'), 0), p = r.reduce((a, d) => a + (d.get('protein') ?? 0), 0);
    console.log(`12/11 total ${k}/${p} · vs 2000/135: ${2000 - k} kcal and ${135 - p} g to go`);
  },
});
