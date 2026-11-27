/**
 * User data, requested 2026-11-27 (America/Puerto_Rico): the 11/27 weight and
 * breakfasts on two accounts, a Quick add and a day note for the owner, the
 * owner's calendar through Mon 11/30 checked.
 *
 * What the read found (2026-11-27, `scripts/user-state.mts`):
 *
 * Owner (gabrielandresbermudez@gmail.com, targets 1,850 / 140, unchanged)
 *   Weight       dailyWeights/2026-11-27 already 153 lb → checked, not written.
 *   11/27 rows   none; breakfast created → 410 / 63. Day stays open.
 *   Quick add    no "Pea shake (Greek + pito, banana 70 g, no PBfit)" → created.
 *   Day note     a new home-plan note on 11/27 (the "Fri 11/27 — rest" note is
 *                kept as it is).
 *   Calendar     already stored: "local trip — no gym" 11/28 → 11/29, "Mon 11/30
 *                — Leg Day, normal", checkIn Mon 11/30 (tape waist · neck · chest
 *                + photos). The trip is home-plan notes, not a travel period, so
 *                no re-entry on 11/30. Checked, not written.
 *   Steps        not read or written (ADR-0024).
 *
 * Stephanie (stph.ctllo@gmail.com, targets 1,500 / 110)
 *   11/27 rows   none; breakfast created → 600 / 67. Day stays open. Nothing
 *                else touched.
 *
 * A log row has no "estimated" flag. Dry run unless `--apply`; a re-run plans
 * nothing.
 *
 *   npx jiti scripts/user-data-2026-11-27-breakfasts.mts [--apply]
 */
import { Timestamp, type DocumentReference } from 'firebase-admin/firestore';
import { homePlanOf } from '../packages/core/src/index.ts';
import { at, hm, open, type MealInput } from './lib/user-data.mts';

const DAY = '2026-11-27';
const s = await open('user-data-2026-11-27-breakfasts');
const owner = await s.user('gabrielandresbermudez@gmail.com');
const steph = await s.user('stph.ctllo@gmail.com');

const dayRows = async (user: DocumentReference, day: string) => (await user.collection('dailyLogs')
  .where('timestamp', '>=', Timestamp.fromDate(at(day, '00:00')))
  .where('timestamp', '<', Timestamp.fromDate(new Date(at(day, '00:00').getTime() + 86_400_000)))
  .orderBy('timestamp').get()).docs;

/** Log the meal; the day must hold nothing else. */
async function firstMeal(user: DocumentReference, who: string, meal: MealInput & { note: string }, total: [number, number]) {
  const rows = await dayRows(user, DAY);
  const have = rows.filter((d) => d.get('mealLabel') === meal.label);
  if (have.length > 1) s.problem(`${who}: ${have.length} rows "${meal.label}"`);
  else if (!have[0]) s.logMeal(user, meal);
  else if (have[0].get('calories') !== meal.kcal || have[0].get('protein') !== meal.protein) s.problem(`${who}: ${DAY} already has "${meal.label}" as ${have[0].get('calories')}/${have[0].get('protein')}`);
  for (const d of rows.filter((r) => r.get('mealLabel') !== meal.label)) s.problem(`${who}: ${DAY} has a row that was not there when it was read: "${d.get('mealLabel')}" [${d.id}]`);
  if (meal.kcal !== total[0] || meal.protein !== total[1]) s.problem(`${who}: total would be ${meal.kcal}/${meal.protein}, the request says ${total.join('/')}`);
  s.markDay(await user.collection('dailyLogged').doc(DAY).get(), null);
}

// ═══ Owner ═══
const w = await owner.collection('dailyWeights').doc(DAY).get();
if (!w.exists) s.problem(`owner: no weigh-in on ${DAY} (read as 153)`);
else if (w.get('weight') !== 153) s.problem(`owner: weigh-in ${DAY} is ${w.get('weight')}, the request says 153.0`);

const OWNER_BREAKFAST = {
  day: DAY, time: '09:45', slot: 'breakfast', label: 'Pea shake (Greek + pito, no PBfit)', kcal: 410, protein: 63,
  note: '3 scoops SOLO pea protein 210/45 · ½ c Greek yogurt 75/13.5 · 1 pea-scoop Andean grain mix / pito (17 g) 63/3 · banana 70 g (weighed) 62/1 · water. No PBfit.',
} as const;
await firstMeal(owner, 'owner', OWNER_BREAKFAST, [410, 63]);

const QA = 'Pea shake (Greek + pito, banana 70 g, no PBfit)';
const presets = (await owner.collection('presets').where('name', '==', QA).get()).docs;
if (presets.length > 1) s.problem(`owner: ${presets.length} Quick add "${QA}"`);
else if (!presets[0]) s.saveMeal(owner, 'quickAdd', { name: QA, calories: 410, protein: 63 });
else if (presets[0].get('calories') !== 410 || presets[0].get('protein') !== 63) s.problem(`owner: Quick add "${QA}" is ${presets[0].get('calories')}/${presets[0].get('protein')}`);

type Note = { from: string; to: string; label: string; note: string };
const profile = await owner.get();
const stored = JSON.parse(JSON.stringify(profile.get('homePlan') ?? null)) as (Record<string, unknown> & { notes?: Note[] }) | null;
if (!stored?.notes) s.problem('owner: profile.homePlan has no notes');
else {
  // The calendar the request describes must already be there.
  const has = (from: string, to: string, label: string) => stored.notes!.some((n) => n.from === from && n.to === to && n.label === label);
  if (!has('2026-11-28', '2026-11-29', 'local trip — no gym')) s.problem('owner: no "local trip — no gym" note 11/28 → 11/29');
  if (!has('2026-11-30', '2026-11-30', 'Mon 11/30 — Leg Day, normal')) s.problem('owner: no "Mon 11/30 — Leg Day, normal" note');
  const ci = stored['checkIn'] as { date?: string; sites?: string[]; note?: string } | undefined;
  if (ci?.date !== '2026-11-30' || !ci.note?.includes('Photos')) s.problem(`owner: checkIn is ${JSON.stringify(ci)}`);
  const tp = profile.get('travelPeriods') as { start: string; end: string }[] | undefined;
  if (tp?.some((p) => p.end >= '2026-11-27')) s.problem('owner: a travel period covers 11/27 or later (would make 11/30 a re-entry)');

  const LABEL = 'Fri 11/27 — scale still carrying water';
  const NOTE = 'Weight still carrying water from the 11/25 restaurant meals (151.8 on 11/25 → 153.2 → 153.0).';
  const same = stored.notes.filter((n) => n.from === DAY && n.label === LABEL);
  if (same.length > 1) s.problem(`owner: ${same.length} home-plan notes "${LABEL}"`);
  else if (same[0]?.note !== NOTE) {
    const notes = same[0] ? stored.notes.map((n) => (n === same[0] ? { ...n, note: NOTE } : n)) : [...stored.notes, { from: DAY, to: DAY, label: LABEL, note: NOTE }];
    const next = { ...stored, notes };
    const kept = homePlanOf({ homePlan: next });
    if (kept?.notes?.length !== notes.length || !kept.notes.some((n) => n.label === LABEL && n.note === NOTE)) s.problem('owner: core homePlanOf drops a note');
    else s.update(profile, { homePlan: next }, `owner: homePlan note ${DAY} "${LABEL}"`);
  }
}
s.note('owner: weight 153.0 on 11/27 already stored · calendar 11/28 → 11/30 already stored (trip notes, Leg Day note, tape + photo check-in) — checked, not written');
s.note('owner, left alone: targets · "Fri 11/27 — rest" note · templates · steps are not read or written (ADR-0024)');

// ═══ Stephanie: the breakfast row only ═══
await firstMeal(steph, 'Stephanie', {
  day: DAY, time: '09:45', slot: 'breakfast', label: 'Protein yogurt shake + pito + honey', kcal: 600, protein: 67,
  note: 'Usual build 495/64 (2 scoops pea protein · ½ c Greek yogurt · ½ c cottage cheese · ½ c mango kefir · ½ c berries · banana) · plus 1 pea-scoop Andean grain mix / pito (17 g) 63/3 · plus 2 tsp honey 42/0.',
}, [600, 67]);
s.note('Stephanie, left alone: everything else');

await s.run({
  report: async () => {
    for (const [who, user] of [['owner', owner], ['Stephanie', steph]] as const) {
      const docs = await dayRows(user, DAY);
      const flag = await user.collection('dailyLogged').doc(DAY).get();
      const wt = await user.collection('dailyWeights').doc(DAY).get();
      console.log(`\n${who} ${DAY}: ${docs.length} row(s) = ${docs.reduce((n, d) => n + (d.get('calories') ?? 0), 0)} kcal / ${docs.reduce((n, d) => n + (d.get('protein') ?? 0), 0)} g · fully logged: ${flag.exists ? flag.get('complete') : 'open'} · weigh-in: ${wt.exists ? wt.get('weight') : '—'}`);
      for (const d of docs) console.log(`  ${hm((d.get('timestamp') as Timestamp).toDate()).slice(7)} ${d.get('mealType')} "${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')}`);
    }
    const p = (await owner.collection('presets').where('name', '==', QA).get()).docs;
    console.log(`\nowner Quick add "${QA}": ${p.map((d) => `${d.get('calories')}/${d.get('protein')} [${d.id}]`).join(', ') || 'missing'}`);
    const hp = homePlanOf((await owner.get()).data() as { homePlan?: unknown });
    for (const n of hp?.notes?.filter((n) => n.to >= DAY && n.from <= '2026-11-30') ?? []) console.log(`owner note ${n.from}→${n.to} "${n.label}": ${n.note}`);
    console.log(`owner checkIn: ${hp?.checkIn?.date} ${hp?.checkIn?.title}`);
  },
});
