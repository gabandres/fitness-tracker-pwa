/**
 * Owner data, requested 2026-12-11 (America/Puerto_Rico), approved "Do all":
 * Phase 1 cut — floor 1,850 / ceiling 2,000 / weekly guide 1,950, protein 135
 * with a 122 minimum, from Fri 12/11; foods and Quick adds; the tape calendar.
 * stph is not opened.
 *
 * What the read found (2026-12-11, afternoon):
 *   12/11      breakfast 458/52 C12 F22 and lunch 570/55 C45 F24 already logged
 *              (owner-data-2026-12-11-breakfast / -lunch), "Unreal" 90/2 from
 *              the app, weigh-in 152.8 → nothing logged (Part A).
 *   Targets    custom 2000/135, calorieFloor 2000, phase maintenance →
 *              1850/135, calorieFloor 1850, phase cut. The day-target record
 *              for today is rewritten by the app on its next open
 *              (`useTargetHistory`); 12/09–12/10 keep 2,000.
 *   Range      recomp window 12/09 → 2/08 (1,950–2,200, 135/110) ends 12/10, so
 *              12/09–12/10 are still read against it. New window 12/11 → 3/05:
 *              1,850–2,000, 135 / minimum 122, weekly guide 1,950
 *              (`weeklyAvgMax`, read from app commit a264eaa11; older app
 *              versions ignore it).
 *   Check-in   Mon 12/14 tape → Sat 12/12 baseline tape (waist + neck), against
 *              the 11/30 tape. Moving it to 1/08 waits for the 12/12 tape.
 *   Notes      − recomp phase, recomp weeks 1–2, 12/28 review, 2/08 phase review;
 *              + Phase 1, Fri 1/08 checkpoint, tape Fri 1/22, 2/05, 2/19, 3/05
 *              (all Fridays; the request said Thu 1/08). Week note 12/08–12/14:
 *              the tape moves to Sat 12/12. 22 notes: kept up to 30 from
 *              a264eaa11; until that ships the app keeps the first 20 stored, so
 *              the two oldest past notes (11/20–11/22, 11/22–11/23) are stored
 *              last and are the ones it hides.
 *   Foods      Olé green Quick add + C13 F1.5 · Quick add "Egg scramble…"
 *              475/50 C12 F24 · My Foods "88% lean ground beef, cooked (USDA)"
 *              240/28 F13.3 per 100 g (the Kirkland cooked entry stays) · steamed
 *              veg My Foods + carbs 6 per 100 g · Quick add "Protein oats dinner
 *              bowl" 375/34 → 470/43 · Quick add "QDOBA bowl (double adobo
 *              chicken)" 530/49. PBfit (60/8 C6 F2 per 16 g), the Olé My Foods
 *              entry and "QDOBA salad bowl, double chicken (no crema)" 440/49
 *              are already right.
 *   Left alone logged meals · weigh-ins · templates · steps (ADR-0024) ·
 *              maintenance · stph.
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-12-11-phase1.mts [--apply]
 */
import { homePlanOf, nutritionWindowToday } from '../packages/core/src/index.ts';
import { open } from './lib/user-data.mts';

const s = await open('owner-data-2026-12-11-phase1');
const owner = await s.user('gabrielandresbermudez@gmail.com');
const profile = await owner.get();

// ─── Part B: targets ────────────────────────────────────────────
const TARGETS = { manualCaloriesTarget: 1850, calorieFloor: 1850, manualProteinTarget: 135, trainingPhase: 'cut' };
const WAS: Record<string, unknown> = { manualCaloriesTarget: 2000, calorieFloor: 2000, manualProteinTarget: 135, trainingPhase: 'maintenance' };
if (profile.get('targetMode') !== 'custom') s.problem(`targetMode is ${profile.get('targetMode')}, not custom`);
const patch: Record<string, unknown> = {};
for (const [k, v] of Object.entries(TARGETS)) {
  const cur = profile.get(k);
  if (cur === v) continue;
  if (cur !== WAS[k]) s.problem(`${k} is ${cur}, not ${WAS[k]} as read`);
  else patch[k] = v;
}

// ─── Part B + D: the home plan ─────────────────────────────────
type Note = { from: string; to: string; label: string; note?: string };
type Window = { from: string; to: string; kcalMin: number; kcalMax: number; proteinTarget?: number; proteinFloor?: number; weeklyAvgMax?: number; note?: string };
const stored = JSON.parse(JSON.stringify(profile.get('homePlan'))) as Record<string, unknown> & { notes: Note[]; nutrition: Window[] };
const plan = JSON.parse(JSON.stringify(stored)) as typeof stored;

const REASON = 'Phase 1 cut to ~30.2in waist: 1,850 floor, up to 2,000 on hungry days, judged on weekly average. Replaces 2,000/135 set 12/9.';
const PHASE1: Window = { from: '2026-12-11', to: '2027-03-05', kcalMin: 1850, kcalMax: 2000, proteinTarget: 135, proteinFloor: 122, weeklyAvgMax: 1950, note: REASON };
{
  const recomp = plan.nutrition.filter((w) => w.from === '2026-12-09');
  if (recomp.length !== 1 || recomp[0].kcalMin !== 1950 || recomp[0].kcalMax !== 2200 || !['2027-02-08', '2026-12-10'].includes(recomp[0].to)) s.problem(`recomp window is ${JSON.stringify(recomp)}`);
  else recomp[0].to = '2026-12-10';
  plan.nutrition = [...plan.nutrition.filter((w) => w.from !== PHASE1.from), PHASE1];
}

const TAPE = 'Tape: navel, standing, end of normal exhale, median of 3; log waist + neck.';
plan.checkIn = {
  date: '2026-12-12',
  title: 'Baseline tape — Sat 12/12, morning',
  baseline: (stored.checkIn as { baseline: unknown }).baseline,
  note: 'Baseline tape: navel, standing, end of normal exhale, median of 3; log waist + neck. The Fri 1/08 checkpoint compares against the week of 12/7–12/13; then tape every 2 weeks: 1/22, 2/05, 2/19, 3/05.',
  sites: ['waist', 'neck'],
};
{
  const b = (stored.checkIn as { baseline?: { date?: string; waistIn?: number } }).baseline;
  if (b?.date !== '2026-11-30' || b.waistIn !== 31.3) s.problem(`check-in baseline is ${JSON.stringify(b)}, not the 11/30 tape`);
}

const DROP = [
  'Recomp (slow cut) — from Wed 12/09; the cut ended 12/08',
  'Recomp weeks 1–2 — scale +1 to 2 lb expected',
  'Mon 2/08 — Recomp phase review',
  'Mon 12/28 — tape + review the 2,000 target',
];
const WEEK_OLD = {
  label: 'Tue 12/08 Leg (done) · Wed–Thu rest · Fri 12/11 Pull · Mon 12/14 Push + tape',
  text: 'Mon 12/14: Push Day; tape that morning (waist, neck, chest, 3 readings each).',
};
const WEEK_NEW = {
  label: 'Tue 12/08 Leg (done) · Wed–Thu rest · Fri 12/11 Pull · Sat 12/12 tape · Mon Push',
  text: 'Sat 12/12: baseline tape (waist + neck). Mon 12/14: Push Day.',
};
const ADD: Note[] = [
  {
    from: '2026-12-11', to: '2027-03-05', label: 'Phase 1 cut — 1,850–2,000, weekly average ≤ 1,950',
    note: `${REASON} Protein 135 g, minimum 122 g. Maintenance is still measured from intake and weight only.`,
  },
  {
    from: '2027-01-08', to: '2027-01-08', label: 'Fri 1/08 — checkpoint',
    note: 'Checkpoint: 7-day avg weight + waist vs week of 12/7–12/13. Down ≥1 lb or waist down ≥0.25in = keep. Neither = lean toward the floor.',
  },
  ...['2027-01-22', '2027-02-05', '2027-02-19', '2027-03-05'].map((d) => ({
    from: d, to: d, label: `Fri ${Number(d.slice(5, 7))}/${d.slice(8)} — tape`, note: TAPE,
  })),
];
// Stored last: what the app keeps 20 of hides these two until a264eaa11 ships.
const LAST = ['No training 11/20 → 11/22 · Fri 11/20 at maintenance', 'Sun 11/22 light lunch held ~90 min · Mon 11/23 hunger after Leg Day'];
{
  for (const l of DROP) if (plan.notes.filter((n) => n.label === l).length > 1) s.problem(`${l}: more than one`);
  let notes = plan.notes.filter((n) => !DROP.includes(n.label));
  const week = notes.filter((n) => n.from === '2026-12-08' && n.to === '2026-12-14');
  if (week.length !== 1) s.problem(`${week.length} week notes 12/08–12/14`);
  else if (week[0].label === WEEK_OLD.label && (week[0].note ?? '').includes(WEEK_OLD.text)) {
    week[0].label = WEEK_NEW.label;
    week[0].note = week[0].note!.replace(WEEK_OLD.text, WEEK_NEW.text);
  } else if (!(week[0].label === WEEK_NEW.label && (week[0].note ?? '').includes(WEEK_NEW.text))) s.problem(`week note is "${week[0].label}": ${week[0].note}`);
  for (const l of LAST) if (notes.filter((n) => n.label === l).length !== 1) s.problem(`note "${l}" not found once`);
  const kept = notes.filter((n) => !ADD.some((a) => a.label === n.label));
  notes = [...ADD, ...kept.filter((n) => !LAST.includes(n.label)), ...LAST.map((l) => kept.find((n) => n.label === l)!).filter(Boolean)];
  for (const n of notes) if (n.label.length > 80 || (n.note ?? '').length > 300) s.problem(`note "${n.label}" ${n.label.length}/${(n.note ?? '').length} chars (max 80/300)`);
  plan.notes = notes;
}
{
  const ci = plan.checkIn as { title: string; note: string };
  if (ci.title.length > 80 || ci.note.length > 300) s.problem(`check-in ${ci.title.length}/${ci.note.length} chars`);
  if (REASON.length > 200) s.problem('window note over 200');
  const read = homePlanOf({ homePlan: plan });
  if (read?.notes?.length !== plan.notes.length) s.problem(`homePlanOf keeps ${read?.notes?.length} of ${plan.notes.length} notes`);
  const w = nutritionWindowToday(read, '2026-12-11');
  if (w?.kcalMin !== 1850 || w.kcalMax !== 2000 || w.proteinFloor !== 122 || w.weeklyAvgMax !== 1950) s.problem(`12/11 window reads ${JSON.stringify(w)}`);
  if (nutritionWindowToday(read, '2026-12-10')?.kcalMin !== 1950) s.problem('12/10 no longer reads the recomp range');
  if (read?.checkIn?.date !== '2026-12-12') s.problem('check-in date did not read back');
}
const planChanged = JSON.stringify(plan) !== JSON.stringify(stored);
if (planChanged) patch.homePlan = plan;
if (Object.keys(patch).length) {
  const parts = [
    ...Object.keys(TARGETS).filter((k) => k in patch).map((k) => `${k} ${WAS[k]} → ${patch[k]}`),
    ...(planChanged ? [`homePlan: recomp window → 12/10, Phase 1 window 12/11–3/05 1850–2000/135/122 guide 1950, check-in → Sat 12/12, notes ${stored.notes.length} → ${plan.notes.length} (−${DROP.length}, +${ADD.length}, week note)`] : []),
  ];
  s.update(profile, patch, `profile: ${parts.join(' · ')}`);
}

// ─── Part C: foods and Quick adds ──────────────────────────────
const doc = async (c: string, id: string) => owner.collection(c).doc(id).get();
const fix = async (c: string, id: string, name: string, want: Record<string, number>, was: Record<string, number | undefined>, line: string) => {
  const d = await doc(c, id);
  if (d.get('name') !== name) return s.problem(`${c}/${id} is "${d.get('name')}", not "${name}"`);
  const todo = Object.fromEntries(Object.entries(want).filter(([k, v]) => d.get(k) !== v));
  if (!Object.keys(todo).length) return;
  for (const k of Object.keys(todo)) if (d.get(k) !== was[k]) return s.problem(`"${name}" ${k} is ${d.get(k)}, not ${was[k]} as read`);
  s.update(d, todo, line);
};
await fix('presets', 'ABJM9EVwkqJWdcBEFzv0', 'Olé Xtreme green tortilla (Spinach & Herbs)', { carbs: 13, fat: 1.5 }, { carbs: undefined, fat: undefined }, 'Quick add "Olé Xtreme green tortilla (Spinach & Herbs)" 60/4 + C13 F1.5');
await fix('presets', 'GiLnlSSjZ2eJNpze4In3', 'Protein oats dinner bowl', { calories: 470, protein: 43 }, { calories: 375, protein: 34 }, 'Quick add "Protein oats dinner bowl" 375/34 → 470/43');
await fix('customFoods', 'ld7ZBQZSl0V7ojXZJxnB', 'Mixed steamed vegetables (broccoli/cauliflower/carrot)', { carbs: 6 }, { carbs: undefined }, 'My Foods "Mixed steamed vegetables (broccoli/cauliflower/carrot)" 30/2 per 100 g + C6');

const NEW_SAVED = [
  { where: 'quickAdd' as const, meal: { name: 'Egg scramble (4 eggs, cottage, whites, veg)', calories: 475, protein: 50, carbs: 12, fat: 24 } },
  { where: 'quickAdd' as const, meal: { name: 'QDOBA bowl (double adobo chicken)', calories: 530, protein: 49 } },
  { where: 'myFoods' as const, meal: { name: '88% lean ground beef, cooked (USDA)', calories: 240, protein: 28, carbs: 0, fat: 13.3, servingSize: 100, servingUnit: 'g' as const } },
];
for (const { where, meal } of NEW_SAVED) {
  const hit = await owner.collection(where === 'myFoods' ? 'customFoods' : 'presets').where('name', '==', meal.name).get();
  if (hit.size > 1) s.problem(`${hit.size} saved "${meal.name}"`);
  else if (hit.size === 1) { if (hit.docs[0].get('calories') !== meal.calories || hit.docs[0].get('protein') !== meal.protein) s.problem(`"${meal.name}" is stored with other numbers`); }
  else s.saveMeal(owner, where, meal);
}
for (const [c, id, name, k, p] of [
  ['customFoods', 'ZZrzW8zAqoeOc61dULpw', 'Olé Xtreme Wellness High Fiber tortilla', 60, 4],
  ['customFoods', '9m4ZFZg6V4vfWBzL5iYK', 'PBfit peanut butter powder', 60, 8],
  ['customFoods', 'tTA6LfmgAPE7K3abirUU', 'QDOBA salad bowl, double chicken (no crema)', 440, 49],
  ['customFoods', 'YNQYaIABzu2TK76wx1H3', 'Kirkland 88/12 ground beef, cooked', 250, 27],
] as const) {
  const d = await doc(c, id);
  if (d.get('name') !== name || d.get('calories') !== k || d.get('protein') !== p) s.problem(`${name} is not ${k}/${p} as read`);
}

s.note('left alone: 12/11 meals (already logged) · weigh-ins · Olé, PBfit, QDOBA no-crema and Kirkland cooked foods (already right) · templates · steps (ADR-0024) · maintenance · stph not opened');

await s.run({
  report: async () => {
    const p = await owner.get();
    console.log(`targets ${p.get('manualCaloriesTarget')}/${p.get('manualProteinTarget')} · floor ${p.get('calorieFloor')} · phase ${p.get('trainingPhase')}`);
    const hp = homePlanOf(p.data() as { homePlan?: unknown });
    for (const d of ['2026-12-10', '2026-12-11']) console.log(`${d} window ${JSON.stringify(nutritionWindowToday(hp, d))}`);
    console.log(`check-in ${hp?.checkIn?.date} "${hp?.checkIn?.title}" sites ${hp?.checkIn?.sites?.join('+')}`);
    console.log(`notes stored ${(p.get('homePlan').notes as unknown[]).length}; first 20 stored hide: ${(p.get('homePlan').notes as Note[]).slice(20).map((n) => n.label).join(' | ')}`);
    for (const n of hp?.notes ?? []) if (n.from >= '2026-12-08') console.log(`  ${n.from}→${n.to} ${n.label}`);
    for (const id of ['ABJM9EVwkqJWdcBEFzv0', 'GiLnlSSjZ2eJNpze4In3']) console.log(`preset ${JSON.stringify((await doc('presets', id)).data())}`);
    console.log(`food ${JSON.stringify((await doc('customFoods', 'ld7ZBQZSl0V7ojXZJxnB')).data()?.carbs)} carbs on steamed veg`);
    for (const { where, meal } of NEW_SAVED) console.log(`${where} "${meal.name}" ×${(await owner.collection(where === 'myFoods' ? 'customFoods' : 'presets').where('name', '==', meal.name).get()).size}`);
  },
});
