/**
 * Owner data, requested 2026-12-18 (America/Puerto_Rico): dinner (frozen pizza,
 * ½) and a snack (Unreal) on 12/18. No other account is opened.
 *
 * What the read found (2026-12-18): breakfast, lunch, an app-logged tortilla
 * (lunch, 60/4) and "Parfait" (dinner 18:42, 115/14); no pizza and no Unreal,
 * so both are new rows. A pizza or Unreal row already there stops the script.
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-12-18-dinner-snack.mts [--apply]
 */
import { Timestamp } from 'firebase-admin/firestore';
import { at, hm, open, ZONE } from './lib/user-data.mts';

const ymd = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: ZONE });

const DAY = '2026-12-18';
const GUIDE = 1950;
const s = await open('owner-data-2026-12-18-dinner-snack');
const owner = await s.user('gabrielandresbermudez@gmail.com');

const rowsBetween = async (from: string, to: string) => (await owner.collection('dailyLogs')
  .where('timestamp', '>=', Timestamp.fromDate(at(from, '00:00')))
  .where('timestamp', '<', Timestamp.fromDate(at(to, '00:00')))
  .orderBy('timestamp').get()).docs;

const meals = [
  { day: DAY, time: '18:30', utc: '2026-12-18T22:30:00.000Z', slot: 'dinner' as const, match: /pizza/i,
    label: 'Frozen pizza, ½ (2 servings of 120 g)', kcal: 600, protein: 28,
    note: 'Label per ¼ pizza (120 g): 300 kcal / 14 g P / 8 g sat fat / 800 mg Na. ½ pizza (240 g): sat fat 16 g, sodium 1,600 mg.' },
  { day: DAY, time: '19:00', utc: '2026-12-18T23:00:00.000Z', slot: 'snack' as const, match: /unreal/i,
    label: 'Unreal (1 pack)', kcal: 90, protein: 2, carbs: 10, fat: 5 },
];

const r0 = await rowsBetween(DAY, '2026-12-19');
for (const { utc, match, ...m } of meals) {
  if (at(DAY, m.time).toISOString() !== utc) { s.problem(`${m.time} is ${at(DAY, m.time).toISOString()}, not ${utc}`); continue; }
  const mine = r0.filter((d) => match.test(d.get('mealLabel') ?? ''));
  const same = (d: (typeof r0)[number]) => d.get('mealLabel') === m.label && d.get('calories') === m.kcal
    && d.get('protein') === m.protein && d.get('mealType') === m.slot
    && (d.get('note') ?? undefined) === ('note' in m ? m.note : undefined)
    && (d.get('carbs') ?? undefined) === ('carbs' in m ? m.carbs : undefined)
    && (d.get('fat') ?? undefined) === ('fat' in m ? m.fat : undefined)
    && (d.get('timestamp') as Timestamp).toMillis() === at(DAY, m.time).getTime();
  if (mine.length === 1 && same(mine[0])) continue;
  if (mine.length) s.problem(`already on ${DAY}: ${mine.map((d) => `${d.id} "${d.get('mealLabel')}"`).join(', ')}`);
  else s.logMeal(owner, m);
}
s.note('left alone: breakfast · lunch · tortilla · Parfait · weigh-in · day flag (day still open) · targets · no other account opened');

await s.run({
  report: async () => {
    const r = await rowsBetween(DAY, '2026-12-19');
    for (const d of r) console.log(`${d.id} ${hm((d.get('timestamp') as Timestamp).toDate())} [${d.get('mealType')}] "${d.get('mealLabel')}" ${d.get('calories')} kcal P${d.get('protein')}`);
    const k = r.reduce((a, d) => a + d.get('calories'), 0), p = r.reduce((a, d) => a + (d.get('protein') ?? 0), 0);
    console.log(`12/18 total ${k} kcal / ${p} g`);
    const week = await rowsBetween('2026-12-12', '2026-12-19');
    const byDay = new Map<string, number>();
    for (const d of week) { const day = ymd((d.get('timestamp') as Timestamp).toDate()); byDay.set(day, (byDay.get(day) ?? 0) + d.get('calories')); }
    const days = [...byDay.entries()].sort();
    const avg = days.reduce((a, [, v]) => a + v, 0) / days.length;
    console.log(days.map(([d, v]) => `${d.slice(5)} ${v}`).join(' · '));
    console.log(`7-day avg (12/12–12/18, ${days.length} days) ${Math.round(avg)} kcal vs guide ${GUIDE} (${Math.round(avg - GUIDE)})`);
  },
});
