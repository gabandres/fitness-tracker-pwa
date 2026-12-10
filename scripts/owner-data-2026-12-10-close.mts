/**
 * Owner data, requested 2026-12-10 (America/Puerto_Rico): close 12/10 — two
 * evening snacks, the day flag, the egg food, a 70 g banana Quick add, the day
 * note, Fri 12/11 Pull Day loads. stph is not opened.
 *
 * What the read found (2026-12-10, evening):
 *   Targets     2000/135, range 1,950–2,200 / protein floor 110 → checked.
 *   12/10       5 rows, 1,892/146, weigh-in 151.8 (owner-data-2026-12-10-meals
 *               and -afternoon) → kept. Snacks 19:20 and 19:26 absent → logged.
 *               Total 2,216/164 → day closed. 16 kcal past the top of the range
 *               reads "in the range" from the 2026-12-10 range-slack change
 *               (core `RANGE_TOP_SLACK_KCAL`, 25 kcal), not from data.
 *   Egg         My Foods "Egg, medium (Grade A)" 63/5.5 per piece → 60/6 (carton,
 *               44 g medium). Logged rows keep their own numbers: earlier days
 *               are not recalculated.
 *   Banana      My Foods "Banana, raw" is per 100 g (89/1.1): 70 g already logs
 *               62/0.8, so it is kept. Quick add "Banana (91 g)" 81/1 kept;
 *               "Banana (70 g)" 62/1 added.
 *   Day note    notes are at the cap (20; `homePlanOf` drops a 21st), so the
 *               12/10 note joins the 12/08–12/09 note (→ 12/10). Two words of
 *               the 12/08 beef line are tightened to fit 300; nothing dropped.
 *   Pull 12/11  the week note already says Fri 12/11 Pull; Pull Day v2.4 already
 *               holds every load asked → checked, not written.
 *   Left alone  targets · steps (ADR-0024) · the other templates · stph.
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-12-10-close.mts [--apply]
 */
import { Timestamp } from 'firebase-admin/firestore';
import { homePlanOf } from '../packages/core/src/index.ts';
import { at, hm, open } from './lib/user-data.mts';

const DAY = '2026-12-10';
const s = await open('owner-data-2026-12-10-close');
const owner = await s.user('gabrielandresbermudez@gmail.com');
const profile = await owner.get();
for (const [k, v] of Object.entries({ manualCaloriesTarget: 2000, manualProteinTarget: 135, calorieFloor: 2000 })) {
  if (profile.get(k) !== v) s.problem(`${k} is ${profile.get(k)}, not ${v}`);
}

// ── Rows ──
const dayRows = async () => (await owner.collection('dailyLogs').where('timestamp', '>=', Timestamp.fromDate(at(DAY, '00:00'))).where('timestamp', '<', Timestamp.fromDate(at('2026-12-11', '00:00'))).get()).docs;
const KNOWN: Record<string, [number, number]> = {
  ZaqyhnjpJzJ81ZkGlacw: [552, 68],
  UQOzGNFGAdMQdXTRVjYE: [710, 36],
  soXHiy01MKSQL6rKyO2n: [110, 5],
  rqhAD6UensGPMn8Yns7X: [430, 35],
  alMTLtq60TvaaCyTclnJ: [90, 2],
};
const NEW = [
  {
    day: DAY, time: '19:20', slot: 'snack' as const, label: '2 eggs + Olé + sweet potato', kcal: 262, protein: 17,
    note: '2 eggs 120/12 · sweet potato, air-fried, 71 g 82/1 · Olé tortilla 60/4.',
  },
  { day: DAY, time: '19:26', slot: 'snack' as const, label: 'Banana, 70 g', kcal: 62, protein: 1 },
];
const rows = await dayRows();
for (const [id, [k, p]] of Object.entries(KNOWN)) if (!rows.some((d) => d.id === id && d.get('calories') === k && d.get('protein') === p)) s.problem(`row ${id} ${k}/${p} is not as read`);
const other = rows.filter((d) => !(d.id in KNOWN) && !NEW.some((m) => m.label === d.get('mealLabel')));
if (other.length) s.problem(`12/10 has rows the read did not show: ${other.map((d) => `"${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')}`).join(', ')}`);
for (const m of NEW) {
  const hit = rows.filter((d) => d.get('mealLabel') === m.label);
  if (hit.length > 1) s.problem(`${hit.length} rows "${m.label}"`);
  else if (hit.length === 1) { if (hit[0].get('calories') !== m.kcal || hit[0].get('protein') !== m.protein) s.problem(`"${m.label}" is stored with other numbers`); }
  else s.logMeal(owner, m);
}
const total = [...Object.values(KNOWN), ...NEW.map((m) => [m.kcal, m.protein])].reduce(([a, b], [k, p]) => [a + k, b + p], [0, 0]);
if (total[0] !== 2216 || total[1] !== 164) s.problem(`planned total ${total.join('/')}, not 2216/164`);
s.markDay(await owner.collection('dailyLogged').doc(DAY).get(), true);

// ── Foods ──
const egg = await owner.collection('customFoods').doc('QkevTf0iZEBkytAwjM8a').get();
if (egg.get('name') !== 'Egg, medium (Grade A)' || egg.get('servingUnit') !== 'piece' || egg.get('servingSize') !== 1) s.problem(`egg food is ${JSON.stringify(egg.data())}`);
else if (egg.get('calories') !== 60 || egg.get('protein') !== 6) {
  if (egg.get('calories') !== 63 || egg.get('protein') !== 5.5) s.problem(`egg food is ${egg.get('calories')}/${egg.get('protein')}, not 63/5.5 as read`);
  else s.update(egg, { calories: 60, protein: 6 }, 'My Foods "Egg, medium (Grade A)" 63/5.5 → 60/6 per egg (carton, 44 g medium)');
}
const banana = await owner.collection('customFoods').doc('0zm8WBXKwnHmHecm3xU7').get();
if (banana.get('calories') !== 89 || banana.get('servingSize') !== 100 || banana.get('servingUnit') !== 'g') s.problem(`"Banana, raw" is ${JSON.stringify(banana.data())}`);
const QA = { name: 'Banana (70 g)', calories: 62, protein: 1 };
const qa = await owner.collection('presets').where('name', '==', QA.name).get();
if (qa.size > 1) s.problem(`${qa.size} Quick adds "${QA.name}"`);
else if (qa.size === 1) { if (qa.docs[0].get('calories') !== 62 || qa.docs[0].get('protein') !== 1) s.problem(`"${QA.name}" is stored with other numbers`); }
else s.saveMeal(owner, 'quickAdd', QA);

// ── Day note ──
type Note = { from: string; to: string; label: string; note?: string };
const plan = JSON.parse(JSON.stringify(profile.get('homePlan'))) as Record<string, unknown> & { notes: Note[] };
const OLD_LABEL = 'Tue 12/08 Leg Day done, on target · Wed 12/09 first day on 2,000';
const OLD_NOTE = 'Tue 12/08: Leg Day done, on target. Bought Kirkland 88/12 ground beef (6.5 lb), to be portioned at 170 g raw = 315/33 and frozen. Wed 12/09: First day on the 2,000 target. Dietitian consult in the morning. Rest day.';
const MERGED: Note = {
  from: '2026-12-08', to: DAY, label: 'Tue 12/08 Leg done · Wed 12/09 first day on 2,000 · Thu 12/10 rest, in range',
  note: 'Tue 12/08: Leg Day done, on target. Bought Kirkland 88/12 ground beef (6.5 lb), portioned at 170 g raw = 315/33, frozen. Wed 12/09: First day on the 2,000 target. Dietitian consult in the morning. Rest day. Thu 12/10: Rest day. Lunch out (dense, low volume) led to evening hunger; day still in range.',
};
{
  const done = plan.notes.filter((n) => n.label === MERGED.label);
  const old = plan.notes.filter((n) => n.label === OLD_LABEL);
  if (done.length === 1 && old.length === 0) { if (JSON.stringify(done[0]) !== JSON.stringify(MERGED)) s.problem(`note "${MERGED.label}" is stored differently`); }
  else if (done.length || old.length !== 1 || old[0].note !== OLD_NOTE) s.problem(`merge: ${old.length} "${OLD_LABEL}", ${done.length} merged`);
  else {
    const next = { ...plan, notes: plan.notes.map((n) => (n.label === OLD_LABEL ? MERGED : n)) };
    if (MERGED.label.length > 80 || MERGED.note!.length > 300) s.problem(`merged note ${MERGED.label.length}/${MERGED.note!.length} chars (max 80/300)`);
    if (homePlanOf({ homePlan: next })?.notes?.length !== next.notes.length) s.problem('homePlanOf would drop a note');
    s.update(profile, { homePlan: next }, `homePlan: note "${OLD_LABEL}" → "${MERGED.label}" (12/08 → 12/10, + the 12/10 day note; notes stay ${next.notes.length})`);
  }
}

// ── Fri 12/11 Pull Day ──
const week = plan.notes.find((n) => n.from === '2026-12-08' && n.to === '2026-12-14');
if (!week || !/Fri 12\/11: Pull Day/.test(week.note ?? '')) s.problem('the 12/08–12/14 week note does not say Fri 12/11 Pull Day');
const pull = await owner.collection('workoutTemplates').doc('aliWJBD2FND6mU9foLdC').get();
const LOADS: Record<string, [number, number?]> = {
  GOGOcWJNC9q9aBmN3ENq: [0], '9x3b6rmxlxJyWWSMat3w': [115, 110], oxOuktVhb6Ghgg7hGkCk: [95], acs1BlQvTZdL97i5jXJv: [45],
  MVC1wLKBkRz7XYyKp79e: [20], v2uqmVt1K4fJd0d6t4De: [20], LvVitCaOS23MmPTKodlk: [25], hXvPQM7Dv6YvScYW7h2l: [110],
  BGyAEJU6i5nN6AjXRU1g: [15], jZWYnikrGcdRG1adHXJ0: [110], 'home-smith-calf-raise': [90], 'home-weighted-hollow-body-ext': [5],
};
if (pull.get('templateVersion') !== 'v2.4' || pull.get('archivedAt') != null) s.problem('Pull Day is not the active v2.4 template');
const ex = (pull.get('exercises') ?? []) as { exerciseId: string; name: string; targetLoad?: number; plannedSets?: { kind: string; group?: number; weight?: number }[] }[];
for (const [id, [top, second]] of Object.entries(LOADS)) {
  const r = ex.find((e) => e.exerciseId === id);
  if (!r || (r.targetLoad ?? 0) !== top) { s.problem(`Pull ${r?.name ?? id} is ${r?.targetLoad}, asked ${top}`); continue; }
  if (second != null && !(r.plannedSets ?? []).filter((p) => p.group === 2).every((p) => p.weight === second)) s.problem(`Pull ${r.name} cluster 2 is not ${second}`);
}
const calf = ex.find((e) => e.exerciseId === 'home-smith-calf-raise');
if (new Set((calf?.plannedSets ?? []).map((p) => p.group)).size !== 2) s.problem('Smith calf raise is not 2 clusters');

s.note('left alone: the five earlier 12/10 rows · weigh-in 151.8 · "Banana, raw" (per 100 g) · "Banana (91 g)" · Pull Day v2.4 (loads already as asked) · week note · targets · steps (ADR-0024) · stph not opened');

await s.run({
  report: async () => {
    const r = await dayRows();
    for (const d of r) console.log(`${hm((d.get('timestamp') as Timestamp).toDate())} [${d.get('mealType')}] "${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')}`);
    console.log(`12/10 total ${r.reduce((a, d) => a + d.get('calories'), 0)}/${r.reduce((a, d) => a + d.get('protein'), 0)} · flag ${(await owner.collection('dailyLogged').doc(DAY).get()).get('complete')}`);
    const e = await egg.ref.get();
    console.log(`egg ${e.get('calories')}/${e.get('protein')} · Quick add "${QA.name}" ${(await owner.collection('presets').where('name', '==', QA.name).get()).docs.map((d) => `${d.get('calories')}/${d.get('protein')}`).join(', ')}`);
    const hp = homePlanOf((await owner.get()).data() as { homePlan?: unknown });
    console.log(`notes ${hp?.notes?.length} · ${hp?.notes?.find((n) => n.label === MERGED.label) ? 'day note in' : 'day note MISSING'}`);
  },
});
