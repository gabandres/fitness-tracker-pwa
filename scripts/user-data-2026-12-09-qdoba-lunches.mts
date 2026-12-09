/**
 * User data, requested 2026-12-09 (America/Puerto_Rico): the two 12/09 QDOBA
 * lunches and the burrito saved meal. The rest of the owner's 12/09 request
 * (phase, targets, band, notes, pea-shake breakfast and Quick add) is
 * `owner-data-2026-12-09-recomp-phase.mts`, already applied; a re-run of it
 * plans nothing.
 *
 * What the read found (2026-12-09):
 *   owner  12/09: "Pea shake" 08:00 492/66 [qOBGoQvrEKXWKdWtMr49] → kept. Lunch
 *          absent → logged 12:15, note opens "Estimated.". Day stays open.
 *          My Foods "QDOBA bowl (standard build)" 525/47 [4vN3MEW6ZCbb3eRvCAOs]
 *          → kept. "QDOBA burrito (standard build)" absent → saved in My Foods,
 *          beside the bowl (it is not a Quick add; no QDOBA Quick add exists).
 *   stph   12/09: no rows → the lunch only, labelled "QDOBA bowl (shredded beef)"
 *          (the requested label is 107 characters, over the 100 a label holds;
 *          the full build is in the note). Nothing else read or changed.
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/user-data-2026-12-09-qdoba-lunches.mts [--apply]
 */
import { Timestamp, type DocumentReference } from 'firebase-admin/firestore';
import { at, hm, open } from './lib/user-data.mts';

const DAY = '2026-12-09';
const s = await open('user-data-2026-12-09-qdoba-lunches');
const owner = await s.user('gabrielandresbermudez@gmail.com');
const stph = await s.user('stph.ctllo@gmail.com');

const dayRows = async (u: DocumentReference) =>
  (await u.collection('dailyLogs').where('timestamp', '>=', Timestamp.fromDate(at(DAY, '00:00'))).where('timestamp', '<', Timestamp.fromDate(at('2026-12-10', '00:00'))).get()).docs;

type Meal = { day: string; time: string; label: string; kcal: number; protein: number; note: string };
async function logOnce(u: DocumentReference, who: string, meal: Meal, known: Record<string, [number, number]>) {
  const rows = await dayRows(u);
  for (const [id, [k, p]] of Object.entries(known)) {
    if (!rows.some((d) => d.id === id && d.get('calories') === k && d.get('protein') === p)) s.problem(`${who}: row ${id} ${k}/${p} is not as read`);
  }
  const hit = rows.filter((d) => d.get('mealLabel') === meal.label);
  const other = rows.filter((d) => !(d.id in known) && d.get('mealLabel') !== meal.label);
  if (other.length) s.problem(`${who} 12/09 has rows the read did not show: ${other.map((d) => `"${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')}`).join(', ')}`);
  if (hit.length > 1) s.problem(`${who}: ${hit.length} rows "${meal.label}"`);
  else if (hit.length === 1) { if (hit[0].get('calories') !== meal.kcal || hit[0].get('protein') !== meal.protein) s.problem(`${who}: "${meal.label}" is stored with other numbers`); }
  else s.logMeal(u, meal);
}

// ── Owner ──
const BURRITO = { name: 'QDOBA burrito (standard build)', calories: 825, protein: 55 };
await logOnce(owner, 'owner', {
  day: DAY, time: '12:15', label: 'QDOBA burrito (standard build, no cheese, no guac)', kcal: 825, protein: 55,
  note: 'Estimated. Standard build 525/47 + flour tortilla 300/8. No cheese, no guac.',
}, { qOBGoQvrEKXWKdWtMr49: [492, 66] });

const bowl = await owner.collection('customFoods').doc('4vN3MEW6ZCbb3eRvCAOs').get();
if (bowl.get('name') !== 'QDOBA bowl (standard build)' || bowl.get('calories') !== 525 || bowl.get('protein') !== 47) s.problem('My Foods "QDOBA bowl (standard build)" 525/47 is not as read');
const burrito = await owner.collection('customFoods').where('name', '==', BURRITO.name).get();
if (burrito.size > 1) s.problem(`${burrito.size} My Foods "${BURRITO.name}"`);
else if (burrito.size === 1) { if (burrito.docs[0].get('calories') !== 825 || burrito.docs[0].get('protein') !== 55) s.problem(`"${BURRITO.name}" is stored with other numbers`); }
else if ((await owner.collection('presets').where('name', '==', BURRITO.name).get()).size) s.problem(`"${BURRITO.name}" already exists as a Quick add`);
else s.saveMeal(owner, 'myFoods', BURRITO);

// ── stph: the lunch only ──
await logOnce(stph, 'stph', {
  day: DAY, time: '12:15',
  // The requested label is 107 characters; a label holds 100 (LOG_LABEL_MAX),
  // so the full build goes in the note.
  label: 'QDOBA bowl (shredded beef)',
  kcal: 1100, protein: 45,
  note: 'Estimated from photo; assumes the whole bowl was eaten. Rice, shredded beef, black beans, guac, queso, sour cream, corn salsa, cotija, tortilla strips.',
}, {});

s.note('left alone: owner breakfast, flags, weigh-ins, the recomp phase data (its own script) · stph: everything but the one row (targets, templates, settings, flags)');

await s.run({
  report: async () => {
    for (const [who, u] of [['owner', owner], ['stph', stph]] as const) {
      const r = await dayRows(u);
      for (const d of r) console.log(`${who} ${hm((d.get('timestamp') as Timestamp).toDate())} [${d.get('mealType')}] "${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')}`);
      console.log(`${who} 12/09 total ${r.reduce((a, d) => a + d.get('calories'), 0)}/${r.reduce((a, d) => a + d.get('protein'), 0)}`);
    }
    console.log(`owner My Foods QDOBA: ${(await owner.collection('customFoods').get()).docs.filter((d) => /QDOBA (bowl|burrito) \(standard build\)/.test(d.get('name'))).map((d) => `"${d.get('name')}" ${d.get('calories')}/${d.get('protein')}`).join(' · ')}`);
  },
});
