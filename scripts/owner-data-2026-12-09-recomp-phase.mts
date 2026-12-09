/**
 * Owner data, requested 2026-12-09 (America/Puerto_Rico): the cut ends and
 * "Recomp (slow cut)" starts on Wed 12/09 after the dietitian consult; the new
 * targets, the phase notes, the scale/tape rules, the pea-shake breakfast and
 * its Quick add. stph is not opened.
 *
 * What the read found (2026-12-09, `scripts/user-state.mts --plan` + profile):
 *   Targets     custom 1850/140, calorieFloor 1850, goalDirection lose, pace
 *               0.5, proteinPerKg 1.9 (outranked by the custom 140), no
 *               trainingPhase (= cut), no goal weight. → manual 2100/135,
 *               calorieFloor 2000, trainingPhase maintenance (the only stored
 *               phase field; "recomp" is not one of its values).
 *   Band        homePlan.nutrition holds only the 11/28–12/06 trip window
 *               (kept). + 12/09 → 2027-02-08: 2,000–2,200 kcal, protein 135,
 *               floor 110. That window is what makes Today show the band and
 *               the protein floor and grade no deficit (`protein-first.ts`).
 *   Maintenance there is no stored maintenance field: the estimate is measured
 *               (ADR-0024) and cannot be set. 2,300 goes in the window's note.
 *   Notes       at the 20-note cap. Three merges of past notes, text kept:
 *               the two 11/21 pancake notes, 11/24 + 11/25, 12/01 + 12/02 →
 *               17; + the phase note (12/09 → 2/08, the consult reason), the
 *               scale note (12/09 → 12/22) and the 2/08 phase review → 20.
 *               The 12/08–12/14 week note already says Wed 12/09 rest, Thu
 *               12/10 Pull, Mon 12/14 Push + tape; the 12/14 volume review note
 *               exists → both checked, kept.
 *   Tape        checkIn 12/14, baseline 11/30 (151.6 / waist 31.3 / neck 14.5 /
 *               chest 37) → date and baseline kept; note → the two-week
 *               schedule and the success rule (one date is stored at a time).
 *   Scale       weightQuietUntil 12/10 → 12/23: no weight alert in the first
 *               two weeks. No 12/09 weigh-in; the 154.4 consult reading is not
 *               logged.
 *   12/09       no rows. + "Pea shake" 08:00 492/66; the day stays open.
 *   Quick add   no "Pea shake (Greek, ¼ c oats, banana, pito)" → added to
 *               presets, beside the other pea-shake Quick adds.
 *   Left alone  goalDirection / pace (no goal weight; a custom target ignores
 *               the pace) · proteinPerKg · review card · trainingDays ·
 *               templates · estimatedMeals · past rows and flags · steps
 *               (ADR-0024) · stph.
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-12-09-recomp-phase.mts [--apply]
 */
import { Timestamp } from 'firebase-admin/firestore';
import { dailyTargets, homePlanOf, nutritionWindowToday, proteinFirstView, type HomePlan, type Profile } from '../packages/core/src/index.ts';
import { at, hm, open } from './lib/user-data.mts';

const DAY = '2026-12-09';
const s = await open('owner-data-2026-12-09-recomp-phase');
const owner = await s.user('gabrielandresbermudez@gmail.com');
const profile = await owner.get();

// ── Profile targets and phase ──
const WAS = { manualCaloriesTarget: 1850, manualProteinTarget: 140, calorieFloor: 1850, trainingPhase: undefined as string | undefined };
const WANT = { manualCaloriesTarget: 2100, manualProteinTarget: 135, calorieFloor: 2000, trainingPhase: 'maintenance' };
if (profile.get('targetMode') !== 'custom') s.problem(`targetMode is ${profile.get('targetMode')}, not custom`);
const patch: Record<string, unknown> = {};
for (const k of Object.keys(WANT) as (keyof typeof WANT)[]) {
  const v = profile.get(k);
  if (v === WANT[k]) continue;
  if (v !== WAS[k]) s.problem(`${k} is ${v}, read as ${WAS[k]}`);
  else patch[k] = WANT[k];
}
if (Object.keys(patch).length) s.update(profile, patch, `profile: ${Object.entries(patch).map(([k, v]) => `${k} ${WAS[k as keyof typeof WAS] ?? '(absent)'} → ${v}`).join(' · ')}`);

// ── Home plan ──
type Note = { from: string; to: string; label: string; note?: string };
const plan = JSON.parse(JSON.stringify(profile.get('homePlan'))) as HomePlan & Record<string, unknown> & { notes: Note[] };
const next = JSON.parse(JSON.stringify(plan)) as typeof plan;

// Merges: each pair is replaced by one note holding both texts.
const MERGES: { take: string[]; into: Note }[] = [
  {
    take: ['Build C pancakes — batch 11/21 used up 11/25', 'Build C pancakes — batch 2026-11-21, ingredients'],
    into: {
      from: '2026-11-21', to: '2026-11-25', label: 'Build C pancakes — batch 11/21 (ingredients), used up 11/25',
      note: '4 pancakes, 704 g cooked, 1,235/142 (1.754 kcal/g, 0.202 g protein/g). Used 125 · 167 · 196 · 216 g on 11/22 → 11/25; finished. 199 g Kodiak Power Cakes, 1 c egg whites, 1 c Kirkland Greek yogurt, ½ c Daisy low fat cottage, 79 g banana, 1 scoop Nutricost whey, vanilla, cinnamon.',
    },
  },
  {
    take: ['Tue 11/24 — high-sodium day', "Wed 11/25 — 104 over, two restaurant meals"],
    into: {
      from: '2026-11-24', to: '2026-11-25', label: 'Tue 11/24 high-sodium · Wed 11/25 104 over, two restaurant meals',
      note: "Tue 11/24: high-sodium day (rib soup + Canadian bacon); dinner eaten early, 17:40. Wed 11/25: 104 kcal over target on a training day; two restaurant meals (QDOBA, Denny's), high sodium. Expect a higher scale reading on 11/25 and 11/26.",
    },
  },
  {
    take: ['Tue 12/01 — maintenance day by plan', 'Wed 12/02 — travel week; protein target met'],
    into: {
      from: '2026-12-01', to: '2026-12-02', label: 'Tue 12/01 maintenance day by plan · Wed 12/02 protein met',
      note: "Tue 12/01: maintenance day by plan, two meals outside his control (friends' breakfast, burger lunch); no compensation the next day. Wed 12/02: travel week, protein target met; lunch and snack are padded estimates, not measurements.",
    },
  },
];
const ADD: Note[] = [
  {
    from: DAY, to: '2027-02-08', label: 'Recomp (slow cut) — from Wed 12/09; the cut ended 12/08',
    note: 'Dietitian consult 12/9: maintain weight, raise calories above 1,850, healthy range 155–165 lb, protein range 84–138 g. Goal is now muscle gain with slow fat loss; visible abs remains the end goal.',
  },
  {
    from: DAY, to: '2026-12-22', label: 'Recomp weeks 1–2 — scale +1 to 2 lb expected',
    note: 'Expect +1 to 2 lb (stored carbohydrate, food volume): 151–154 lb is the expected range, not fat gain. Judge by tape, not weight. Weigh-ins stay fasted morning readings only; the 154.4 at the 12/9 consult (clothed, after breakfast) is not one.',
  },
  {
    from: '2027-02-08', to: '2027-02-08', label: 'Mon 2/08 — Recomp phase review',
    note: 'Phase review, by tape: waist down or the chest − waist gap wider than 5.7" → continue. Neither moved → consider a 4–6 week mild cut at ~1,900.',
  },
];
let notesChanged = false;
const lines: string[] = [];
for (const m of MERGES) {
  const done = next.notes.filter((n) => n.label === m.into.label);
  const parts = next.notes.filter((n) => m.take.includes(n.label));
  if (done.length === 1 && parts.length === 0) {
    if (done[0].note !== m.into.note || done[0].from !== m.into.from || done[0].to !== m.into.to) s.problem(`note "${m.into.label}" is stored differently`);
    continue;
  }
  if (done.length || parts.length !== m.take.length) { s.problem(`merge "${m.into.label}": found ${parts.length} of ${m.take.length} parts, ${done.length} merged`); continue; }
  next.notes = [...next.notes.filter((n) => !m.take.includes(n.label)), m.into];
  notesChanged = true;
  lines.push(`merge ${m.take.map((l) => `"${l}"`).join(' + ')} → "${m.into.label}"`);
}
for (const a of ADD) {
  const hit = next.notes.filter((n) => n.label === a.label);
  if (hit.length > 1) s.problem(`${hit.length} notes "${a.label}"`);
  else if (hit.length === 1) { if (hit[0].note !== a.note || hit[0].from !== a.from || hit[0].to !== a.to) s.problem(`note "${a.label}" is stored differently`); }
  else { next.notes = [...next.notes, a]; notesChanged = true; lines.push(`+ note "${a.label}" (${a.from} → ${a.to})`); }
}
for (const n of [...MERGES.map((m) => m.into), ...ADD]) {
  if (n.label.length > 80) s.problem(`label ${n.label.length} > 80: "${n.label}"`);
  if ((n.note ?? '').length > 300) s.problem(`note ${(n.note ?? '').length} > 300: "${n.label}"`);
}
const week = next.notes.find((n) => n.from === '2026-12-08' && n.to === '2026-12-14');
if (!week || !/Wed 12\/09: rest\. Thu 12\/10: Pull Day\. Mon 12\/14: Push Day; tape/.test(week.note ?? '')) s.problem('the 12/08–12/14 note no longer says Wed rest, Thu Pull, Mon Push + tape');
if (!next.notes.some((n) => n.from === '2026-12-14' && n.label === 'Mon 12/14 — volume review')) s.problem('the 12/14 volume review note is gone');

// The band.
const WINDOW = {
  from: DAY, to: '2027-02-08', kcalMin: 2000, kcalMax: 2200, proteinTarget: 135, proteinFloor: 110,
  note: 'Recomp (slow cut). Nearer 2,200 on training days, nearer 2,000 on rest days; not enforced. Maintenance ~2,300 (dietitian; the app measured 2,287).',
};
const windows = next.nutrition ?? [];
const haveW = windows.filter((w) => w.from === DAY);
if (haveW.length > 1) s.problem(`${haveW.length} nutrition windows from ${DAY}`);
else if (haveW.length === 1) { if (JSON.stringify(haveW[0]) !== JSON.stringify(WINDOW)) s.problem(`the ${DAY} nutrition window is stored differently: ${JSON.stringify(haveW[0])}`); }
else {
  if (windows.some((w) => w.to >= DAY)) s.problem('a nutrition window already covers 12/09 or later');
  next.nutrition = [...windows, WINDOW];
  lines.push(`+ nutrition window ${WINDOW.from} → ${WINDOW.to}: ${WINDOW.kcalMin}–${WINDOW.kcalMax} kcal, protein ${WINDOW.proteinTarget} (floor ${WINDOW.proteinFloor})`);
}

// Scale quiet for the first two weeks.
if (next.weightQuietUntil !== '2026-12-23') {
  if (next.weightQuietUntil !== '2026-12-10') s.problem(`weightQuietUntil is ${next.weightQuietUntil}`);
  else { next.weightQuietUntil = '2026-12-23'; lines.push('weightQuietUntil 2026-12-10 → 2026-12-23'); }
}

// Tape: same date and baseline, the schedule and the rule in the note.
const CI_NOTE = 'Tape every two weeks: Mon 12/14, 12/28, 1/11, 1/25, 2/8 (phase review). Waist, neck, chest (nipple line, arms down, end of a normal breath out), 3 readings each; photos front, three-quarter, back. Success is waist down or the chest − waist gap (5.7" on 11/30) wider.';
const ci = next.checkIn;
const b = ci?.baseline;
if (!ci || ci.date !== '2026-12-14' || b?.date !== '2026-11-30' || b.waistIn !== 31.3 || b.chestIn !== 37 || b.neckIn !== 14.5) s.problem('checkIn is not 12/14 against the 11/30 baseline 31.3 / 37 / 14.5');
else if (ci.note !== CI_NOTE) { if (CI_NOTE.length > 300) s.problem(`checkIn note ${CI_NOTE.length} > 300`); ci.note = CI_NOTE; lines.push('checkIn note → the two-week tape schedule and the success rule'); }

if (lines.length) {
  const kept = homePlanOf({ homePlan: next });
  if (kept?.notes?.length !== next.notes.length) s.problem(`homePlanOf keeps ${kept?.notes?.length} of ${next.notes.length} notes`);
  if (Object.keys(next).length > 12) s.problem(`homePlan has ${Object.keys(next).length} keys (> 12)`);
  // What the app will show on 12/09, from its own functions.
  const w = nutritionWindowToday(kept, DAY);
  const t = dailyTargets({ ...(profile.data() as Profile), ...WANT } as Profile, [], {}, at(DAY, '12:00'));
  const pf = proteinFirstView({ window: w, enabled: false, calorieTarget: t.calorieTarget, proteinTarget: t.proteinTarget, calorieFloor: WANT.calorieFloor });
  if (t.calorieTarget !== 2100 || t.proteinTarget !== 135) s.problem(`dailyTargets on 12/09 gives ${t.calorieTarget}/${t.proteinTarget}, not 2100/135`);
  if (!pf || pf.kcalMin !== 2000 || pf.kcalMax !== 2200 || pf.proteinTarget !== 135 || pf.proteinFloor !== 110) s.problem(`Today on 12/09 would show ${JSON.stringify(pf)}`);
  if (nutritionWindowToday(kept, '2026-12-08')?.from === DAY) s.problem('the window reaches 12/08');
  s.update(profile, { homePlan: next }, `homePlan: ${lines.join(' · ')} (notes ${plan.notes.length} → ${next.notes.length})`);
  void notesChanged;
}

// ── Breakfast and Quick add ──
const MEAL = {
  day: DAY, time: '08:00', label: 'Pea shake', kcal: 492, protein: 66,
  note: '3 scoops SOLO pea protein 210/45 · ½ c Kirkland nonfat Greek yogurt 75/13.5 · ¼ c oats 75/3 · frozen banana 77 g 69/1 · Pito, 1 scoop (17 g) 63/3. Rest day.',
};
const dayRows = async () => (await owner.collection('dailyLogs').where('timestamp', '>=', Timestamp.fromDate(at(DAY, '00:00'))).where('timestamp', '<', Timestamp.fromDate(at('2026-12-10', '00:00'))).get()).docs;
const rows = await dayRows();
const shake = rows.filter((d) => d.get('mealLabel') === MEAL.label);
const others = rows.filter((d) => d.get('mealLabel') !== MEAL.label);
if (others.length) s.problem(`12/09 has rows the read did not show: ${others.map((d) => `"${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')}`).join(', ')}`);
if (shake.length > 1) s.problem(`${shake.length} "Pea shake" rows on 12/09`);
else if (shake.length === 1) { if (shake[0].get('calories') !== 492 || shake[0].get('protein') !== 66) s.problem('the 12/09 pea shake is stored with other numbers'); }
else s.logMeal(owner, MEAL);

const QA = { name: 'Pea shake (Greek, ¼ c oats, banana, pito)', calories: 492, protein: 66 };
const qa = await owner.collection('presets').where('name', '==', QA.name).get();
if (qa.size > 1) s.problem(`${qa.size} Quick adds "${QA.name}"`);
else if (qa.size === 1) { if (qa.docs[0].get('calories') !== 492 || qa.docs[0].get('protein') !== 66) s.problem(`"${QA.name}" is stored with other numbers`); }
else s.saveMeal(owner, 'quickAdd', QA);

if ((await owner.collection('dailyWeights').doc(DAY).get()).exists) s.problem('a 12/09 weigh-in exists; the read showed none');

s.note('left alone: goalDirection lose / pace 0.5 (no goal weight; a custom target ignores the pace) · proteinPerKg 1.9 · review card · trainingDays · templates · estimatedMeals · past rows, flags and weigh-ins · no 12/09 weigh-in (154.4 consult reading not logged) · 12/09 left open · steps (ADR-0024) · stph not opened');

await s.run({
  report: async () => {
    const p = await owner.get();
    console.log(`profile: ${p.get('manualCaloriesTarget')}/${p.get('manualProteinTarget')} · floor ${p.get('calorieFloor')} · phase ${p.get('trainingPhase')}`);
    const hp = homePlanOf(p.data() as { homePlan?: unknown });
    console.log(`window 12/09: ${JSON.stringify(nutritionWindowToday(hp, DAY))}`);
    console.log(`notes ${hp?.notes?.length} · quiet until ${hp?.weightQuietUntil} · checkIn ${hp?.checkIn?.date}`);
    for (const d of await dayRows()) console.log(`${hm((d.get('timestamp') as Timestamp).toDate())} [${d.get('mealType')}] "${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')}`);
    console.log(`Quick add: ${(await owner.collection('presets').where('name', '==', QA.name).get()).docs.map((d) => `${d.get('calories')}/${d.get('protein')}`).join(', ')}`);
  },
});
