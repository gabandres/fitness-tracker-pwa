/**
 * Owner data, requested 2026-12-11 (America/Puerto_Rico): record the pancake
 * batch "Pancake Build C — double (2026-12-11)". Values are the owner's,
 * entered exactly.
 *
 * What the read found (2026-12-11, `scripts/user-state.mts`):
 *
 *   Batch feature  the app has none (no recipe/batch/stock record; RecipeBuilder
 *                  is a stateless calculator). As for the 10/25 and 11/21
 *                  batches, the batch is a My Foods entry saved BY WEIGHT, so
 *                  an entry by grams scales at the batch's density
 *                  (core `scaleCustomFood` × `servingsFromGrams`), and a
 *                  home-plan note holds the ingredients and totals.
 *   Density        per 100 g = 169.5 kcal / 19.6 g protein: exactly 1.695 kcal/g
 *                  and 0.196 g/g (the 11/21 entry rounded to whole kcal, 175 for
 *                  1.754; whole kcal here would read 1.70). Cooled weight 1,446 g,
 *                  not the hot 1,486 g.
 *   Carbs / fat    not stored (no label values given).
 *   Older batches  My Foods "Build C pancake — 2026-10-25 batch (used up 10/29)"
 *                  195/22 and "Build C pancakes — batch 2026-11-21 (used up
 *                  11/25)" 175/20 per 100 g stay as they are, and so does every
 *                  row logged from them (log rows hold their own numbers).
 *   Quick adds     "Pancake 216 g (Build C, 11/21 batch)" 379/44 and three
 *                  "Pancake (… g) + eggs + Canadian bacon" combos still carry the
 *                  1.754 density. Left alone pending the owner's call.
 *   Home plan      22 notes (max 30). The new note goes after the 11/21 batch
 *                  note, before the two oldest past notes.
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-12-11-pancake-batch.mts [--apply]
 */
import { homePlanOf, scaleCustomFood, servingsFromGrams } from '../packages/core/src/index.ts';
import { open } from './lib/user-data.mts';

const s = await open('owner-data-2026-12-11-pancake-batch');
const owner = await s.user('gabrielandresbermudez@gmail.com');

// ─── the batch, as given ────────────────────────────────────────
const BATCH = { name: 'Pancake Build C — double (2026-12-11)', kcal: 2451, protein: 283.4, cooledG: 1446, hotG: 1486, pancakes: 9 };
const PER_100 = { calories: 169.5, protein: 19.6 };
if (Math.round((BATCH.kcal / BATCH.cooledG) * 1000) / 1000 !== 1.695) s.problem('batch kcal ÷ cooled weight is not 1.695');
if (Math.round((BATCH.protein / BATCH.cooledG) * 1000) / 1000 !== 0.196) s.problem('batch protein ÷ cooled weight is not 0.196');

// Guard with the app's own math: what an entry by grams would log.
const food = { name: BATCH.name, servingSize: 100, servingUnit: 'g' as const, calories: PER_100.calories, protein: PER_100.protein, source: 'manual' as const, createdAt: new Date() };
const at = (g: number) => scaleCustomFood(food, servingsFromGrams(food, g));
const whole = at(BATCH.cooledG);
const one = at(160);
if (whole.calories !== BATCH.kcal || whole.protein !== BATCH.protein) s.problem(`the whole batch would log ${whole.calories}/${whole.protein}, not ${BATCH.kcal}/${BATCH.protein}`);
if (one.calories !== 271 || one.protein !== 31.4) s.problem(`160 g would log ${one.calories}/${one.protein}, not 271/31.4`);

// ─── My Foods ───────────────────────────────────────────────────
const foods = (await owner.collection('customFoods').get()).docs;
const have = foods.filter((d) => d.get('name') === BATCH.name);
if (have.length > 1) s.problem(`${have.length} My Foods named "${BATCH.name}"`);
else if (have.length === 1) {
  const d = have[0];
  if (d.get('calories') !== PER_100.calories || d.get('protein') !== PER_100.protein || d.get('servingSize') !== 100 || d.get('servingUnit') !== 'g')
    s.problem(`My Foods "${BATCH.name}" exists as ${d.get('calories')}/${d.get('protein')} per ${d.get('servingSize')} ${d.get('servingUnit')}`);
} else s.saveMeal(owner, 'myFoods', { name: BATCH.name, calories: PER_100.calories, protein: PER_100.protein, servingSize: 100, servingUnit: 'g' });

for (const [id, name, k, p] of [
  ['1OLtS93YY3mIoxmt4Ot0', 'Build C pancake — 2026-10-25 batch (used up 10/29)', 195, 22],
  ['zPqX5WB69F1a7JjW363U', 'Build C pancakes — batch 2026-11-21 (used up 11/25)', 175, 20],
] as const) {
  const d = foods.find((f) => f.id === id);
  if (!d || d.get('name') !== name || d.get('calories') !== k || d.get('protein') !== p) s.problem(`My Foods ${id} is not "${name}" ${k}/${p} as read`);
}

// ─── home plan: the batch record ───────────────────────────────
type Note = { from: string; to: string; label: string; note?: string };
const RECORD: Note = {
  from: '2026-12-11', to: '2026-12-11', label: 'Pancake Build C — double batch 12/11 (ingredients)',
  note: '9 pancakes (~160 g), 1,446 g cooled (1,486 hot), 2,451 kcal / 283.4 g = 1.695 kcal/g, 0.196 g protein/g. 400 g Kodiak Power Cakes, 2 c egg whites, 2 c Kirkland nonfat Greek, 1 c Daisy 2% cottage, 140 g banana, 2 scoops Nutricost whey, vanilla, cinnamon. Nothing added after mixing.',
};
const profile = await owner.get();
const stored = JSON.parse(JSON.stringify(profile.get('homePlan'))) as Record<string, unknown> & { notes: Note[] };
const plan = JSON.parse(JSON.stringify(stored)) as typeof stored;
const AFTER = 'Build C pancakes — batch 11/21 (ingredients), used up 11/25';
if (RECORD.label.length > 80 || (RECORD.note ?? '').length > 300) s.problem(`note ${RECORD.label.length}/${RECORD.note!.length} chars (max 80/300)`);
const same = plan.notes.filter((n) => n.label === RECORD.label);
if (same.length > 1) s.problem(`${same.length} notes "${RECORD.label}"`);
else if (same.length === 1) { if (same[0].note !== RECORD.note || same[0].from !== RECORD.from || same[0].to !== RECORD.to) s.problem('the batch note exists with other text'); }
else {
  const i = plan.notes.findIndex((n) => n.label === AFTER);
  if (i < 0) s.problem(`note "${AFTER}" not found`);
  else plan.notes.splice(i + 1, 0, RECORD);
}
const read = homePlanOf({ homePlan: plan });
if (read?.notes?.length !== plan.notes.length) s.problem(`homePlanOf keeps ${read?.notes?.length} of ${plan.notes.length} notes`);
if (JSON.stringify(plan) !== JSON.stringify(stored)) s.update(profile, { homePlan: plan }, `homePlan: + note [12/11] "${RECORD.label}" — notes ${stored.notes.length} → ${plan.notes.length}`);

s.note(`check (core scaleCustomFood): 160 g → ${one.calories}/${one.protein} · 1,446 g → ${whole.calories}/${whole.protein} · carbs/fat not stored`);
s.note('left alone: every dailyLogs row (incl. those at 1.754 and 1.95) · My Foods for the 10/25 and 11/21 batches · Quick add "Pancake 216 g (Build C, 11/21 batch)" and the three pancake + eggs combos · targets, plan windows, weigh-ins');

await s.run({
  report: async () => {
    const mine = (await owner.collection('customFoods').where('name', '==', BATCH.name).get()).docs;
    for (const d of mine) console.log(`My Foods [${d.id}] ${JSON.stringify({ ...d.data(), createdAt: d.get('createdAt')?.toDate?.().toISOString() })}`);
    const back = mine[0]?.data();
    if (back) {
      const f = { ...food, calories: back.calories, protein: back.protein, servingSize: back.servingSize };
      for (const g of [100, 160, 1446]) console.log(`  ${g} g logs ${JSON.stringify(scaleCustomFood(f, servingsFromGrams(f, g)))}`);
    }
    const n = (homePlanOf((await owner.get()).data() as { homePlan?: unknown })?.notes ?? []).filter((x) => /pancake/i.test(x.label));
    for (const x of n) console.log(`note [${x.from}→${x.to}] ${x.label}: ${x.note}`);
  },
});
