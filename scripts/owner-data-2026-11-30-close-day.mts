/**
 * Owner data, requested 2026-11-30 (America/Puerto_Rico): close 11/30 (Unreal,
 * dinner, protein bar), the day note, and the no-gym week's estimate rule. stph
 * is not opened.
 *
 * What the read found (2026-11-30, `scripts/user-state.mts` + the home plan):
 *   11/30 rows   oats 539/61 · lunch 615/33 → checked. App-logged 19:08
 *                "Scrambled" 405/39 [g3HYrRLY1E68HlhOa9Yg] = this dinner →
 *                renamed + note in place (19:08 kept). No Unreal, no bar →
 *                created 13:45 and 21:00. Day → 1,855/156, closed.
 *   Day note     the calendar is at its 20-note cap: the two 11/20 notes ("No
 *                training 11/20 → 11/22" + "Fri 11/20 — at maintenance") become
 *                one, all text kept, and the 11/30 note takes the freed slot.
 *   No-gym week  "local trip — no gym" 12/01–12/06 + "Lunches away from home are
 *                logged as estimates." The two Travel Push Day notes (12/02,
 *                12/05) → checked, not written.
 *   Steps        not read or written (ADR-0024).
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-11-30-close-day.mts [--apply]
 */
import { Timestamp, type DocumentReference } from 'firebase-admin/firestore';
import { homePlanOf } from '../packages/core/src/index.ts';
import { at, hm, open } from './lib/user-data.mts';

const DAY = '2026-11-30';
const s = await open('owner-data-2026-11-30-close-day');
const owner = await s.user('gabrielandresbermudez@gmail.com');

const dayRows = async (user: DocumentReference, day: string) => (await user.collection('dailyLogs')
  .where('timestamp', '>=', Timestamp.fromDate(at(day, '00:00')))
  .where('timestamp', '<', Timestamp.fromDate(new Date(at(day, '00:00').getTime() + 86_400_000)))
  .orderBy('timestamp').get()).docs;

const KEEP: [string, string, number, number][] = [
  ['0wv7DlKt5VVfkHJmczOd', 'High-protein overnight oats + apple', 539, 61],
  ['QAD9RiC90CDBwBKA4nxi', 'Kirkland patty + air-fried sweet potato + vegetables', 615, 33],
];
const DINNER = {
  id: 'g3HYrRLY1E68HlhOa9Yg', label: '3-egg scramble + cottage cheese + Canadian bacon + mushrooms + Olé', kcal: 405, protein: 39,
  note: '3 eggs 210/18 · ⅓ c Daisy 2% cottage cheese 60/9 · 2 slices Jones Canadian bacon 40/7 · butter swipe 20/0 · mushrooms 15/1 · 1 Olé Xtreme tortilla 60/4.',
};
const NEW = [
  { day: DAY, time: '13:45', slot: 'snack', label: 'Unreal', kcal: 90, protein: 2 },
  { day: DAY, time: '21:00', slot: 'snack', label: 'Kirkland protein bar + strawberries', kcal: 206, protein: 21, note: 'Kirkland bar 190/21 · 4 strawberries 16/0.' },
] as const;

const rows = await dayRows(owner, DAY);
for (const [id, label, k, p] of KEEP) {
  const d = rows.find((r) => r.id === id);
  if (!d || d.get('mealLabel') !== label || d.get('calories') !== k || d.get('protein') !== p) s.problem(`expected "${label}" ${k}/${p} [${id}]`);
}
const din = rows.find((r) => r.id === DINNER.id);
if (!din || din.get('calories') !== DINNER.kcal || din.get('protein') !== DINNER.protein) s.problem(`dinner [${DINNER.id}] is not 405/39`);
else if (din.get('mealLabel') !== DINNER.label || din.get('note') !== DINNER.note) s.update(din, { mealLabel: DINNER.label, note: DINNER.note }, `RENAME ${DINNER.id} "${din.get('mealLabel')}" → "${DINNER.label}" + note (405/39 and ${hm((din.get('timestamp') as Timestamp).toDate()).slice(7)} kept)`);
for (const m of NEW) {
  const same = rows.filter((d) => d.get('mealLabel') === m.label);
  if (same.length > 1) s.problem(`${same.length} rows "${m.label}"`);
  else if (!same[0]) s.logMeal(owner, m);
  else if (same[0].get('calories') !== m.kcal || same[0].get('protein') !== m.protein) s.problem(`"${m.label}" stored as ${same[0].get('calories')}/${same[0].get('protein')}`);
}
const known = new Set([...KEEP.map((k) => k[0]), DINNER.id]);
const extra = rows.filter((d) => !known.has(d.id) && !NEW.some((m) => m.label === d.get('mealLabel')));
if (extra.length) s.problem(`11/30 has rows not in the request: ${extra.map((d) => `"${d.get('mealLabel')}" [${d.id}]`).join(', ')}`);
const total = [KEEP.reduce((n, k) => n + k[2], 0) + DINNER.kcal + NEW.reduce((n, m) => n + m.kcal, 0), KEEP.reduce((n, k) => n + k[3], 0) + DINNER.protein + NEW.reduce((n, m) => n + m.protein, 0)];
if (total[0] !== 1855 || total[1] !== 156) s.problem(`11/30 would total ${total.join('/')}, not 1,855/156`);
s.markDay(await owner.collection('dailyLogged').doc(DAY).get(), true);

// ═══ Calendar ═══
type Note = { from: string; to: string; label: string; note?: string };
const profile = await owner.get();
const plan = JSON.parse(JSON.stringify(profile.get('homePlan'))) as Record<string, unknown> & { notes: Note[] };
const A = 'No training 11/20 → 11/22';
const B = 'Fri 11/20 — at maintenance, no compensation';
const MERGED: Note = {
  from: '2026-11-20', to: '2026-11-22', label: 'No training 11/20 → 11/22 · Fri 11/20 at maintenance',
  note: 'Rest. Nothing is scheduled and nothing is flagged. Weigh-ins are daily from Sat 11/21. 154.8 lb on 11/21 is post-trip (travel water expected): the 7-day average is read from Thu 11/26. Fri 11/20: at maintenance (~2,150); protein above target; no compensation planned.',
};
const NOTE: Note = {
  from: DAY, to: DAY, label: 'Mon 11/30 — on target; back at the 10/30 baseline',
  note: 'On target. Weight 151.6, waist 31.3, chest 37.0 this morning; back at the 10/30 baseline with every lift higher. Hungry two hours after a 405 kcal dinner on a training day; the bar closed the gap.',
};
const TRIP = 'local trip — no gym';
const TRIP_ADD = 'Lunches away from home are logged as estimates.';
let notes = plan.notes;
if (notes.some((n) => n.label === A) || notes.some((n) => n.label === B)) {
  if (!notes.some((n) => n.label === A) || !notes.some((n) => n.label === B)) s.problem('only one of the two 11/20 notes is there');
  const i = notes.findIndex((n) => n.label === A);
  notes = notes.flatMap((n, k) => (k === i ? [MERGED] : n.label === A || n.label === B ? [] : [n]));
}
const same = notes.filter((n) => n.from === DAY && n.label === NOTE.label);
if (same.length > 1) s.problem(`${same.length} notes "${NOTE.label}"`);
notes = same[0] ? notes.map((n) => (n === same[0] ? NOTE : n)) : [...notes, NOTE];
const trips = notes.filter((n) => n.from === '2026-12-01' && n.to === '2026-12-06' && n.label === TRIP);
if (trips.length !== 1) s.problem(`${trips.length} "${TRIP}" notes for 12/01–12/06`);
else if (!trips[0].note?.includes(TRIP_ADD)) notes = notes.map((n) => (n === trips[0] ? { ...n, note: `${n.note} ${TRIP_ADD}` } : n));
for (const [from, to] of [['2026-12-01', '2026-12-03'], ['2026-12-04', '2026-12-06']]) if (!notes.some((n) => n.from === from && n.to === to && /Travel Push Day/.test(n.label))) s.problem(`no Travel Push Day note ${from}–${to}`);
const next = { ...plan, notes };
const kept = homePlanOf({ homePlan: next });
const tooLong = notes.filter((n) => n.label.length > 80 || (n.note?.length ?? 0) > 300);
if (tooLong.length || notes.length > 20 || kept?.notes?.length !== notes.length || !kept.notes.some((n) => n.label === NOTE.label && n.note === NOTE.note)) s.problem(`homePlanOf keeps ${kept?.notes?.length} of ${notes.length} notes${tooLong.length ? `; too long: ${tooLong.map((n) => n.label).join(', ')}` : ''}`);
else if (JSON.stringify(next) !== JSON.stringify(plan)) s.update(profile, { homePlan: next }, `homePlan: the two 11/20 notes → one · + "${NOTE.label}" · 12/01–12/06 "${TRIP}" + "${TRIP_ADD}" (notes ${plan.notes.length} → ${notes.length})`);

s.note('Travel Push Day notes 12/02 and 12/05 → checked, not written');
s.note('left alone: targets · templates · steps (not read or written, ADR-0024) · stph not opened');

await s.run({
  report: async () => {
    const docs = await dayRows(owner, DAY);
    const flag = await owner.collection('dailyLogged').doc(DAY).get();
    console.log(`\n${DAY}: ${docs.length} row(s) = ${docs.reduce((n, d) => n + (d.get('calories') ?? 0), 0)} kcal / ${docs.reduce((n, d) => n + (d.get('protein') ?? 0), 0)} g · fully logged: ${flag.exists ? flag.get('complete') : 'open'}`);
    for (const d of docs) console.log(`  ${hm((d.get('timestamp') as Timestamp).toDate()).slice(7)} ${d.get('mealType')} "${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')}${d.get('note') ? ' + note' : ''}`);
    const hp = homePlanOf((await owner.get()).data() as { homePlan?: unknown });
    console.log(`notes ${hp?.notes?.length}`);
    for (const n of hp?.notes?.filter((n) => ['2026-11-20', DAY, '2026-12-01'].includes(n.from)) ?? []) console.log(`  ${n.from}–${n.to} "${n.label}": ${n.note}`);
  },
});
