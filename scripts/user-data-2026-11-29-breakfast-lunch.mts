/**
 * User data, requested 2026-11-29 (America/Puerto_Rico): the owner's 11/29
 * weight, breakfast, lunch, 2 Quick adds and a day note. stph not opened.
 *
 * What the read found (2026-11-29, `scripts/user-state.mts`):
 *   Weight       dailyWeights/2026-11-29 already 152.8 → checked, not written.
 *   Breakfast    app-logged 09:36 "Overnight oats" 515/61, no note
 *                [1uAMiAa27Cyw2miEl3h5] = this breakfast → renamed to the
 *                request's label and the note added, in place; the user's 09:36
 *                is kept (the request's 08:00 was approximate).
 *   Snack        app-logged 15:25 "Unreal" 90/2 [7giOxM8HPcnkwShG8xFq], not in
 *                the request → left alone; the day stores 1,175/95, not 1,085/93.
 *   Lunch        created 14:30 → 570/32. Day stays open.
 *   Quick adds   2 created.
 *   Day note     the calendar is at its 20-note cap: the two Fri 11/27 notes
 *                ("rest" + "scale still carrying water") become one, and the
 *                11/29 note goes in the freed slot. "Next session: Leg Day Mon
 *                11/30" is dropped from the 11/27 text (stale since 403c9d639).
 *   Steps        not read or written (ADR-0024).
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/user-data-2026-11-29-breakfast-lunch.mts [--apply]
 */
import { Timestamp, type DocumentReference } from 'firebase-admin/firestore';
import { homePlanOf } from '../packages/core/src/index.ts';
import { at, hm, open } from './lib/user-data.mts';

const DAY = '2026-11-29';
const s = await open('user-data-2026-11-29-breakfast-lunch');
const owner = await s.user('gabrielandresbermudez@gmail.com');

const dayRows = async (user: DocumentReference, day: string) => (await user.collection('dailyLogs')
  .where('timestamp', '>=', Timestamp.fromDate(at(day, '00:00')))
  .where('timestamp', '<', Timestamp.fromDate(new Date(at(day, '00:00').getTime() + 86_400_000)))
  .orderBy('timestamp').get()).docs;

const w = await owner.collection('dailyWeights').doc(DAY).get();
if (w.get('weight') !== 152.8) s.problem(`owner: weigh-in ${DAY} is ${w.exists ? w.get('weight') : 'missing'}, the request says 152.8`);

const BREAKFAST = {
  label: 'High-protein overnight oats (PBfit + berries)',
  note: '½ c rolled oats 150/5 · 2 scoops SOLO pea protein 140/30 · 2 tbsp PBfit 60/8 · ½ c low-fat milk 50/4 · ½ c water · ½ c Greek yogurt 75/13.5 · ½ c berries 40/0. No salt.',
};
const LUNCH = {
  day: DAY, time: '14:30', slot: 'lunch', label: 'Pollo Tropical TropiChop, regular: grilled chicken, white rice, black beans', kcal: 570, protein: 32,
  note: 'Estimated. Regular size 530/31 (third-party copy of Pollo Tropical US nutrition, archived listing) · sautéed onions and tomatoes ~40/1.',
} as const;

const rows = await dayRows(owner, DAY);
const bf = rows.filter((d) => d.get('mealType') === 'breakfast');
if (bf.length !== 1 || bf[0].get('calories') !== 515 || bf[0].get('protein') !== 61) s.problem(`owner: expected one 515/61 breakfast, found ${bf.map((d) => `"${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')}`).join(', ') || 'none'}`);
else if (bf[0].get('mealLabel') !== BREAKFAST.label || bf[0].get('note') !== BREAKFAST.note) s.update(bf[0], { mealLabel: BREAKFAST.label, note: BREAKFAST.note }, `RENAME ${bf[0].id} "${bf[0].get('mealLabel')}" → "${BREAKFAST.label}" + note (515/61 and ${hm((bf[0].get('timestamp') as Timestamp).toDate()).slice(7)} kept)`);
const lunch = rows.filter((d) => d.get('mealLabel') === LUNCH.label);
if (lunch.length > 1) s.problem(`owner: ${lunch.length} rows "${LUNCH.label}"`);
else if (!lunch[0]) s.logMeal(owner, LUNCH);
else if (lunch[0].get('calories') !== LUNCH.kcal || lunch[0].get('protein') !== LUNCH.protein) s.problem(`owner: "${LUNCH.label}" stored as ${lunch[0].get('calories')}/${lunch[0].get('protein')}`);
const other = rows.filter((d) => d.get('mealType') !== 'breakfast' && d.get('mealLabel') !== LUNCH.label);
if (other.length !== 1 || other[0].id !== '7giOxM8HPcnkwShG8xFq') s.problem(`owner: other rows on ${DAY}: ${other.map((d) => `"${d.get('mealLabel')}" [${d.id}]`).join(', ')}`);
else s.note('owner: app-logged 15:25 "Unreal" 90/2 left alone — the day stores 1,175/95 (the request\'s 1,085/93 + 90/2)');
s.markDay(await owner.collection('dailyLogged').doc(DAY).get(), null);

const QA = [
  { name: 'High-protein overnight oats (2 scoops pea, milk, PBfit, berries)', calories: 515, protein: 61 },
  { name: 'Pollo Tropical TropiChop regular (chicken, white rice, black beans, onions, tomatoes)', calories: 570, protein: 32 },
];
for (const q of QA) {
  const have = (await owner.collection('presets').where('name', '==', q.name).get()).docs;
  if (have.length > 1) s.problem(`owner: ${have.length} Quick add "${q.name}"`);
  else if (!have[0]) s.saveMeal(owner, 'quickAdd', q);
  else if (have[0].get('calories') !== q.calories || have[0].get('protein') !== q.protein) s.problem(`owner: Quick add "${q.name}" is ${have[0].get('calories')}/${have[0].get('protein')}`);
}

type Note = { from: string; to: string; label: string; note?: string };
const profile = await owner.get();
const plan = JSON.parse(JSON.stringify(profile.get('homePlan'))) as Record<string, unknown> & { notes: Note[] };
const REST = 'Fri 11/27 — rest';
const WATER = 'Fri 11/27 — scale still carrying water';
const MERGED: Note = { from: '2026-11-27', to: '2026-11-27', label: 'Fri 11/27 — rest; scale still carrying water', note: 'Rest day: the rotation week is complete (Push moved to Thu 11/26). Weight still carrying water from the 11/25 restaurant meals (151.8 on 11/25 → 153.2 → 153.0).' };
const NOTE: Note = { from: DAY, to: DAY, label: 'Sun 11/29 — weight 152.8', note: 'Weight 152.8, down 0.8 from 11/28; water from 11/25 restaurant meals and training is clearing.' };
let notes = plan.notes;
if (notes.some((n) => n.label === REST) || notes.some((n) => n.label === WATER)) {
  if (!notes.some((n) => n.label === REST) || !notes.some((n) => n.label === WATER)) s.problem('owner: only one of the two 11/27 notes is there');
  const i = notes.findIndex((n) => n.label === REST);
  notes = notes.flatMap((n, k) => (k === i ? [MERGED] : n.label === REST || n.label === WATER ? [] : [n]));
}
const same = notes.filter((n) => n.from === DAY && n.label === NOTE.label);
if (same.length > 1) s.problem(`owner: ${same.length} notes "${NOTE.label}"`);
notes = same[0] ? notes.map((n) => (n === same[0] ? NOTE : n)) : [...notes, NOTE];
const next = { ...plan, notes };
const kept = homePlanOf({ homePlan: next });
if (notes.length > 20 || kept?.notes?.length !== notes.length || !kept.notes.some((n) => n.label === NOTE.label && n.note === NOTE.note)) s.problem(`owner: homePlanOf keeps ${kept?.notes?.length} of ${notes.length} notes`);
else if (JSON.stringify(next) !== JSON.stringify(plan)) s.update(profile, { homePlan: next }, `owner: homePlan — the two Fri 11/27 notes → one · + "${NOTE.label}" (notes ${plan.notes.length} → ${notes.length})`);
s.note('owner: weight 152.8 already stored — checked, not written · left alone: targets · templates · steps (not read or written, ADR-0024) · stph not opened');

await s.run({
  report: async () => {
    const docs = await dayRows(owner, DAY);
    const flag = await owner.collection('dailyLogged').doc(DAY).get();
    console.log(`\nowner ${DAY}: ${docs.length} row(s) = ${docs.reduce((n, d) => n + (d.get('calories') ?? 0), 0)} kcal / ${docs.reduce((n, d) => n + (d.get('protein') ?? 0), 0)} g · fully logged: ${flag.exists ? flag.get('complete') : 'open'}`);
    for (const d of docs) console.log(`  ${hm((d.get('timestamp') as Timestamp).toDate()).slice(7)} ${d.get('mealType')} "${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')}${d.get('note') ? ' + note' : ''}`);
    for (const q of QA) console.log(`Quick add "${q.name}": ${(await owner.collection('presets').where('name', '==', q.name).get()).docs.map((d) => `${d.get('calories')}/${d.get('protein')}`).join(', ') || 'missing'}`);
    const hp = homePlanOf((await owner.get()).data() as { homePlan?: unknown });
    console.log(`notes ${hp?.notes?.length}`);
    for (const n of hp?.notes?.filter((n) => n.from >= '2026-11-27' && n.from <= DAY) ?? []) console.log(`  ${n.from} "${n.label}": ${n.note}`);
  },
});
