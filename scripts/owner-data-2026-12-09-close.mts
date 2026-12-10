/**
 * Owner data, requested 2026-12-09 (America/Puerto_Rico): close 12/09 — the
 * late snack, the day flag, its Quick add, the day note, and the phase line on
 * Today without a hard-coded measured maintenance. stph is not opened.
 *
 * What the read found (2026-12-09):
 *   12/09       Pea shake 492/66 · QDOBA burrito 825/55 · Unreal 90/2 · oatmeal
 *               301/12 (ids below) → kept. Snack absent → logged 22:55. Flag
 *               unset → complete (1,977/156, inside 1,950–2,200).
 *   Quick add   no "3 medium eggs + butter + Olé" → added to presets, beside
 *               the other egg Quick adds.
 *   Day note    notes at the 20 cap (homePlanOf keeps the first 20 STORED, so
 *               a 21st is dropped). The 12/08 day note and the 12/09 one merge
 *               into one 12/08–12/09 note, both texts kept.
 *   Phase line  the 12/09 → 2/08 nutrition window's note is the line under
 *               Today's rings. It said "the app measured 2,287"; Today's
 *               Maintenance line now reads 2,199. → the number goes; the note
 *               keeps the dietitian's ~2,300 and points at the line below.
 *               A live-value token waits for the app update that reads it
 *               (an older app would print the token as text).
 *   Tomorrow    the 12/08–12/14 week note already says Thu 12/10 Pull Day →
 *               checked, kept. Target 2,000 every day (no cycling) is the
 *               window itself.
 *   Left alone  targets · templates · weigh-ins · steps (ADR-0024) · stph.
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-12-09-close.mts [--apply]
 */
import { Timestamp } from 'firebase-admin/firestore';
import { homePlanOf, nutritionWindowToday } from '../packages/core/src/index.ts';
import { at, hm, open } from './lib/user-data.mts';

const DAY = '2026-12-09';
const s = await open('owner-data-2026-12-09-close');
const owner = await s.user('gabrielandresbermudez@gmail.com');
const profile = await owner.get();
for (const [k, v] of Object.entries({ manualCaloriesTarget: 2000, manualProteinTarget: 135, calorieFloor: 2000 })) {
  if (profile.get(k) !== v) s.problem(`${k} is ${profile.get(k)}, not ${v}`);
}

// ── Rows ──
const dayRows = async () => (await owner.collection('dailyLogs').where('timestamp', '>=', Timestamp.fromDate(at(DAY, '00:00'))).where('timestamp', '<', Timestamp.fromDate(at('2026-12-10', '00:00'))).get()).docs;
const KNOWN: Record<string, [number, number]> = {
  qOBGoQvrEKXWKdWtMr49: [492, 66],
  w5wmT7CbC9wrNqa9o95N: [825, 55],
  H4WHfo0GpudVYghccJGU: [90, 2],
  XAwR4pNUf1rshXmMuzIL: [301, 12],
};
const SNACK = {
  day: DAY, time: '22:55', slot: 'snack' as const, label: '3 medium eggs + butter swipe + Olé tortilla', kcal: 269, protein: 21,
  note: '3 medium eggs 189/16.5 · butter swipe 20/0 · Olé tortilla 60/4.',
};
const rows = await dayRows();
for (const [id, [k, p]] of Object.entries(KNOWN)) if (!rows.some((d) => d.id === id && d.get('calories') === k && d.get('protein') === p)) s.problem(`row ${id} ${k}/${p} is not as read`);
const hit = rows.filter((d) => d.get('mealLabel') === SNACK.label);
const other = rows.filter((d) => !(d.id in KNOWN) && d.get('mealLabel') !== SNACK.label);
if (other.length) s.problem(`12/09 has rows the read did not show: ${other.map((d) => `"${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')}`).join(', ')}`);
if (hit.length > 1) s.problem(`${hit.length} snack rows`);
else if (hit.length === 1) { if (hit[0].get('calories') !== SNACK.kcal || hit[0].get('protein') !== SNACK.protein) s.problem('the snack is stored with other numbers'); }
else s.logMeal(owner, SNACK);

const total = [...Object.values(KNOWN), [SNACK.kcal, SNACK.protein]].reduce(([a, b], [k, p]) => [a + k, b + p], [0, 0]);
if (total[0] !== 1977 || total[1] !== 156) s.problem(`planned total ${total.join('/')}, not 1977/156`);
s.markDay(await owner.collection('dailyLogged').doc(DAY).get(), true);

// ── Quick add ──
const QA = { name: '3 medium eggs + butter + Olé', calories: 269, protein: 21 };
const qa = await owner.collection('presets').where('name', '==', QA.name).get();
if (qa.size > 1) s.problem(`${qa.size} Quick adds "${QA.name}"`);
else if (qa.size === 1) { if (qa.docs[0].get('calories') !== 269 || qa.docs[0].get('protein') !== 21) s.problem(`"${QA.name}" is stored with other numbers`); }
else s.saveMeal(owner, 'quickAdd', QA);

// ── Home plan ──
type Note = { from: string; to: string; label: string; note?: string };
const plan = JSON.parse(JSON.stringify(profile.get('homePlan'))) as Record<string, unknown> & { notes: Note[]; nutrition: { from: string; note?: string }[] };
const next = JSON.parse(JSON.stringify(plan)) as typeof plan;
const lines: string[] = [];

const OLD_812 = 'Tue 12/08 — Leg Day done, on target';
const MERGED: Note = {
  from: '2026-12-08', to: DAY, label: 'Tue 12/08 Leg Day done, on target · Wed 12/09 first day on 2,000',
  note: 'Tue 12/08: Leg Day done, on target. Bought Kirkland 88/12 ground beef (6.5 lb), to be portioned at 170 g raw = 315/33 and frozen. Wed 12/09: First day on the 2,000 target. Dietitian consult in the morning. Rest day.',
};
{
  const done = next.notes.filter((n) => n.label === MERGED.label);
  const old = next.notes.filter((n) => n.label === OLD_812);
  if (done.length === 1 && old.length === 0) { if (JSON.stringify(done[0]) !== JSON.stringify(MERGED)) s.problem(`note "${MERGED.label}" is stored differently`); }
  else if (done.length || old.length !== 1 || !MERGED.note!.includes(old[0].note!)) s.problem(`merge: ${old.length} "${OLD_812}", ${done.length} merged`);
  else { next.notes = next.notes.map((n) => (n.label === OLD_812 ? MERGED : n)); lines.push(`note "${OLD_812}" → "${MERGED.label}" (+ the 12/09 day note)`); }
}
const week = next.notes.find((n) => n.from === '2026-12-08' && n.to === '2026-12-14');
if (!week || !/Thu 12\/10: Pull Day\./.test(week.note ?? '')) s.problem('the 12/08–12/14 week note no longer says Thu 12/10 Pull Day');

const W_WAS = 'Recomp (slow cut). 2,000 is the floor; 1,950–2,200 is on target, the same on training and rest days (no cycling). Maintenance ~2,300 (dietitian; the app measured 2,287).';
const W_WANT = 'Recomp (slow cut). 2,000 is the floor; 1,950–2,200 is on target, the same on training and rest days (no cycling). Maintenance ~2,300 (dietitian); measured: the line below.';
const w = next.nutrition.find((x) => x.from === DAY);
if (!w) s.problem('no 12/09 nutrition window');
else if (w.note !== W_WANT) {
  if (w.note !== W_WAS) s.problem(`the 12/09 window note is not as read: ${w.note}`);
  else { w.note = W_WANT; lines.push('12/09 window note: "the app measured 2,287" → "measured: the line below"'); }
}

if (lines.length) {
  const kept = homePlanOf({ homePlan: next });
  if (kept?.notes?.length !== next.notes.length || next.notes.length > 20) s.problem(`homePlanOf keeps ${kept?.notes?.length} of ${next.notes.length} notes`);
  if (nutritionWindowToday(kept, '2026-12-10')?.note !== W_WANT) s.problem('Today on 12/10 would not show the new window note');
  for (const n of next.notes) if (n.label.length > 80 || (n.note ?? '').length > 300) s.problem(`note too long: "${n.label}"`);
  if (W_WANT.length > 200) s.problem(`window note ${W_WANT.length} > 200`);
  s.update(profile, { homePlan: next }, `homePlan: ${lines.join(' · ')} (notes ${plan.notes.length} → ${next.notes.length})`);
}

s.note('left alone: the four earlier 12/09 rows · targets 2000/135 · 12/08–12/14 week note (already says Thu 12/10 Pull) · templates · weigh-ins · steps (ADR-0024) · stph not opened');

await s.run({
  report: async () => {
    const r = await dayRows();
    for (const d of r) console.log(`${hm((d.get('timestamp') as Timestamp).toDate())} [${d.get('mealType')}] "${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')}`);
    console.log(`12/09 total ${r.reduce((a, d) => a + d.get('calories'), 0)}/${r.reduce((a, d) => a + d.get('protein'), 0)} · flag ${(await owner.collection('dailyLogged').doc(DAY).get()).get('complete')}`);
    console.log(`Quick add: ${(await owner.collection('presets').where('name', '==', QA.name).get()).docs.map((d) => `${d.get('calories')}/${d.get('protein')}`).join(', ')}`);
    const hp = homePlanOf((await owner.get()).data() as { homePlan?: unknown });
    console.log(`notes ${hp?.notes?.length} · window note: ${nutritionWindowToday(hp, DAY)?.note}`);
  },
});
