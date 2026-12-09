/**
 * Owner data, requested 2026-12-09 (America/Puerto_Rico), second version of the
 * 12/09 phase prompt. It replaces the first one, which
 * `owner-data-2026-12-09-recomp-phase.mts` applied (so a re-run of that script
 * now reports the values below as problems, by design). stph is not opened.
 *
 * What the read found (2026-12-09, `scripts/user-state.mts --plan` + profile):
 *   Targets     custom 2100/135, calorieFloor 2000, trainingPhase maintenance.
 *               → calories 2000 (the floor and the target); protein, floor and
 *               phase already as asked.
 *   Range       homePlan.nutrition 12/09 → 2/08: 2,000–2,200, protein 135 floor
 *               110, note with training/rest-day guidance. → 1,950–2,200, note
 *               says the same target on training and rest days.
 *   Notes       20 (the cap). Phase note → the new reason text. 2/08 review →
 *               "reassess" (no mild-cut line). + Mon 12/28 checkpoint; room
 *               made by merging the 11/22 light-lunch and 11/23 afternoon-
 *               hunger notes, text kept → 20.
 *   Already in  scale note + weightQuietUntil 12/23 · tape schedule and
 *               baseline (checkIn 12/14 note) · no 12/09 weigh-in · pea shake
 *               08:00 492/66 · QDOBA burrito 12:15 825/55 (estimated) · Quick
 *               add "Pea shake (Greek, ¼ c oats, banana, pito)" · My Foods
 *               "QDOBA burrito (standard build)" and "QDOBA bowl (standard
 *               build)". Each is checked here, none is written.
 *   Left alone  12/09 "Unreal" 13:06 90/2 (logged in the app, not in the
 *               request) · day left open · goalDirection / pace · review card ·
 *               trainingDays · templates · past rows, flags, weigh-ins · the
 *               12/09 target record (Today rewrites today's on next open) ·
 *               steps (ADR-0024) · stph.
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-12-09-recomp-target-2000.mts [--apply]
 */
import { Timestamp } from 'firebase-admin/firestore';
import { dailyTargets, homePlanOf, nutritionWindowToday, proteinFirstView, type HomePlan, type Profile } from '../packages/core/src/index.ts';
import { at, hm, open } from './lib/user-data.mts';

const DAY = '2026-12-09';
const s = await open('owner-data-2026-12-09-recomp-target-2000');
const owner = await s.user('gabrielandresbermudez@gmail.com');
const profile = await owner.get();

// ── Profile targets ──
const WAS = { manualCaloriesTarget: 2100 };
const WANT = { manualCaloriesTarget: 2000 };
const SAME = { manualProteinTarget: 135, calorieFloor: 2000, trainingPhase: 'maintenance', targetMode: 'custom' };
for (const [k, v] of Object.entries(SAME)) if (profile.get(k) !== v) s.problem(`${k} is ${profile.get(k)}, read as ${v}`);
const kcal = profile.get('manualCaloriesTarget');
if (kcal !== WANT.manualCaloriesTarget) {
  if (kcal !== WAS.manualCaloriesTarget) s.problem(`manualCaloriesTarget is ${kcal}, read as ${WAS.manualCaloriesTarget}`);
  else s.update(profile, WANT, `profile: manualCaloriesTarget ${WAS.manualCaloriesTarget} → ${WANT.manualCaloriesTarget} (calorieFloor stays 2000)`);
}

// ── Home plan ──
type Note = { from: string; to: string; label: string; note?: string };
const plan = JSON.parse(JSON.stringify(profile.get('homePlan'))) as HomePlan & Record<string, unknown> & { notes: Note[] };
const next = JSON.parse(JSON.stringify(plan)) as typeof plan;
const lines: string[] = [];

const PHASE_LABEL = 'Recomp (slow cut) — from Wed 12/09; the cut ended 12/08';
const REVIEW_LABEL = 'Mon 2/08 — Recomp phase review';
// Notes whose text changes: label → [stored text, wanted text].
const RETEXT: Record<string, [string, string]> = {
  [PHASE_LABEL]: [
    'Dietitian consult 12/9: maintain weight, raise calories above 1,850, healthy range 155–165 lb, protein range 84–138 g. Goal is now muscle gain with slow fat loss; visible abs remains the end goal.',
    'Dietitian consult 12/9: maintain weight, raise calories above 1,850, healthy range 155–165 lb, protein range 84–138 g. Chose 2,000 as a step up: slow fat loss (~0.3–0.6 lb/week) with muscle gain. Visible abs remains the end goal.',
  ],
  [REVIEW_LABEL]: [
    'Phase review, by tape: waist down or the chest − waist gap wider than 5.7" → continue. Neither moved → consider a 4–6 week mild cut at ~1,900.',
    'Phase review, by tape: waist down or the chest − waist gap wider than 5.7" → continue. Neither moved → reassess.',
  ],
};
for (const [label, [was, want]] of Object.entries(RETEXT)) {
  const hit = next.notes.filter((n) => n.label === label);
  if (hit.length !== 1) { s.problem(`${hit.length} notes "${label}"`); continue; }
  if (hit[0].note === want) continue;
  if (hit[0].note !== was) { s.problem(`note "${label}" is not as read`); continue; }
  hit[0].note = want;
  lines.push(`note "${label}" → new text`);
}

const MERGE = {
  take: ['Sun 11/22 — light lunch held ~90 min', 'Mon 11/23 — afternoon hunger after Leg Day'],
  into: {
    from: '2026-11-22', to: '2026-11-23', label: 'Sun 11/22 light lunch held ~90 min · Mon 11/23 hunger after Leg Day',
    note: 'Sun 11/22: lean fish + salad (310 kcal) held only ~90 min; lunches of 450–500 kcal with starch or 2 Olé tortillas hold 3.5–4 h. Mon 11/23: Leg Day to failure + 5th day back in deficit → afternoon hunger. Lunches with 45–55 g protein hold longer than the patty lunch (34 g).',
  } as Note,
};
const CHECKPOINT: Note = {
  from: '2026-12-28', to: '2026-12-28', label: 'Mon 12/28 — tape + review the 2,000 target',
  note: 'Review 2,000 target. Stay if waist is dropping and lifts are progressing; move to 2,100–2,200 if lifts stall or hunger returns. Tape that morning (second recomp tape).',
};
{
  const done = next.notes.filter((n) => n.label === MERGE.into.label);
  const parts = next.notes.filter((n) => MERGE.take.includes(n.label));
  if (done.length === 1 && parts.length === 0) {
    if (JSON.stringify(done[0]) !== JSON.stringify(MERGE.into)) s.problem(`note "${MERGE.into.label}" is stored differently`);
  } else if (done.length || parts.length !== 2) s.problem(`merge: found ${parts.length} of 2 parts, ${done.length} merged`);
  else {
    const [a, b] = MERGE.take.map((l) => parts.find((n) => n.label === l)!);
    if (!MERGE.into.note!.includes(a.note!) || !MERGE.into.note!.includes(b.note!)) s.problem('merged text does not hold both notes');
    next.notes = [...next.notes.filter((n) => !MERGE.take.includes(n.label)), MERGE.into];
    lines.push(`merge ${MERGE.take.map((l) => `"${l}"`).join(' + ')} → "${MERGE.into.label}"`);
  }
  const cp = next.notes.filter((n) => n.label === CHECKPOINT.label);
  if (cp.length > 1) s.problem(`${cp.length} notes "${CHECKPOINT.label}"`);
  else if (cp.length === 1) { if (JSON.stringify(cp[0]) !== JSON.stringify(CHECKPOINT)) s.problem(`note "${CHECKPOINT.label}" is stored differently`); }
  else { next.notes = [...next.notes, CHECKPOINT]; lines.push(`+ note "${CHECKPOINT.label}"`); }
}
for (const n of next.notes) {
  if (n.label.length > 80) s.problem(`label ${n.label.length} > 80: "${n.label}"`);
  if ((n.note ?? '').length > 300) s.problem(`note ${(n.note ?? '').length} > 300: "${n.label}"`);
}
if (next.notes.length > 20) s.problem(`${next.notes.length} notes (> 20)`);

// The range.
const W_WAS = {
  from: DAY, to: '2027-02-08', kcalMin: 2000, kcalMax: 2200, proteinTarget: 135, proteinFloor: 110,
  note: 'Recomp (slow cut). Nearer 2,200 on training days, nearer 2,000 on rest days; not enforced. Maintenance ~2,300 (dietitian; the app measured 2,287).',
};
const W_WANT = {
  from: DAY, to: '2027-02-08', kcalMin: 1950, kcalMax: 2200, proteinTarget: 135, proteinFloor: 110,
  note: 'Recomp (slow cut). 2,000 is the floor; 1,950–2,200 is on target, the same on training and rest days (no cycling). Maintenance ~2,300 (dietitian; the app measured 2,287).',
};
const wi = (next.nutrition ?? []).findIndex((w) => w.from === DAY);
if (wi < 0 || next.nutrition!.filter((w) => w.from === DAY).length > 1) s.problem(`expected one nutrition window from ${DAY}`);
else if (JSON.stringify(next.nutrition![wi]) !== JSON.stringify(W_WANT)) {
  if (JSON.stringify(next.nutrition![wi]) !== JSON.stringify(W_WAS)) s.problem(`the ${DAY} window is not as read: ${JSON.stringify(next.nutrition![wi])}`);
  else { next.nutrition![wi] = W_WANT; lines.push('nutrition window 12/09 → 2/08: 2,000–2,200 → 1,950–2,200, note → same target every day'); }
}

// Already applied: checked, not written.
if (next.weightQuietUntil !== '2026-12-23') s.problem(`weightQuietUntil is ${next.weightQuietUntil}`);
const ci = next.checkIn;
if (ci?.date !== '2026-12-14' || ci.baseline?.date !== '2026-11-30' || ci.baseline.waistIn !== 31.3 || ci.baseline.chestIn !== 37 || ci.baseline.neckIn !== 14.5 || !ci.note?.includes('12/14, 12/28, 1/11, 1/25, 2/8')) s.problem('checkIn is not the 12/14 tape against the 11/30 baseline with the schedule');
if (!next.notes.some((n) => n.label === 'Recomp weeks 1–2 — scale +1 to 2 lb expected')) s.problem('the scale note is gone');
const week = next.notes.find((n) => n.from === '2026-12-08' && n.to === '2026-12-14');
if (!week || !/Thu 12\/10: Pull Day\. Mon 12\/14: Push Day; tape/.test(week.note ?? '')) s.problem('the 12/08–12/14 note no longer says Thu Pull, Mon Push + tape');
if (!next.notes.some((n) => n.label === 'Mon 12/14 — volume review')) s.problem('the 12/14 volume review note is gone');

if (lines.length) {
  const kept = homePlanOf({ homePlan: next });
  if (kept?.notes?.length !== next.notes.length) s.problem(`homePlanOf keeps ${kept?.notes?.length} of ${next.notes.length} notes`);
  if (Object.keys(next).length > 12) s.problem(`homePlan has ${Object.keys(next).length} keys (> 12)`);
  // What the app shows on 12/09, from its own functions.
  const t = dailyTargets({ ...(profile.data() as Profile), ...WANT } as Profile, [], {}, at(DAY, '12:00'));
  const pf = proteinFirstView({ window: nutritionWindowToday(kept, DAY), enabled: false, calorieTarget: t.calorieTarget, proteinTarget: t.proteinTarget, calorieFloor: 2000 });
  if (t.calorieTarget !== 2000 || t.proteinTarget !== 135) s.problem(`dailyTargets on 12/09 gives ${t.calorieTarget}/${t.proteinTarget}, not 2000/135`);
  if (!pf || pf.kcalMin !== 1950 || pf.kcalMax !== 2200 || pf.proteinTarget !== 135 || pf.proteinFloor !== 110) s.problem(`Today on 12/09 would show ${JSON.stringify(pf)}`);
  s.update(profile, { homePlan: next }, `homePlan: ${lines.join(' · ')} (notes ${plan.notes.length} → ${next.notes.length})`);
}

// ── 12/09 rows, saved meals, weigh-in: already in, checked ──
const dayRows = async () => (await owner.collection('dailyLogs').where('timestamp', '>=', Timestamp.fromDate(at(DAY, '00:00'))).where('timestamp', '<', Timestamp.fromDate(at('2026-12-10', '00:00'))).get()).docs;
const ROWS: Record<string, [string, number, number]> = {
  qOBGoQvrEKXWKdWtMr49: ['Pea shake', 492, 66],
  w5wmT7CbC9wrNqa9o95N: ['QDOBA burrito (standard build, no cheese, no guac)', 825, 55],
  H4WHfo0GpudVYghccJGU: ['Unreal', 90, 2],
};
const rows = await dayRows();
for (const [id, [l, k, p]] of Object.entries(ROWS)) if (!rows.some((d) => d.id === id && d.get('mealLabel') === l && d.get('calories') === k && d.get('protein') === p)) s.problem(`12/09 row ${id} "${l}" ${k}/${p} is not as read`);
const extra = rows.filter((d) => !(d.id in ROWS));
if (extra.length) s.problem(`12/09 has rows the read did not show: ${extra.map((d) => `"${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')}`).join(', ')}`);
for (const [col, name, k, p] of [
  ['presets', 'Pea shake (Greek, ¼ c oats, banana, pito)', 492, 66],
  ['customFoods', 'QDOBA burrito (standard build)', 825, 55],
  ['customFoods', 'QDOBA bowl (standard build)', 525, 47],
] as const) {
  const q = await owner.collection(col).where('name', '==', name).get();
  if (q.size !== 1 || q.docs[0].get('calories') !== k || q.docs[0].get('protein') !== p) s.problem(`${col} "${name}" ${k}/${p}: found ${q.size}`);
}
if ((await owner.collection('dailyWeights').doc(DAY).get()).exists) s.problem('a 12/09 weigh-in exists');

s.note('left alone: 12/09 "Unreal" 90/2 · day open · goalDirection / pace · review card · trainingDays · templates · past rows, flags, weigh-ins · 12/09 target record (the app rewrites today\'s) · steps (ADR-0024) · stph not opened');

await s.run({
  report: async () => {
    const p = await owner.get();
    console.log(`profile: ${p.get('manualCaloriesTarget')}/${p.get('manualProteinTarget')} · floor ${p.get('calorieFloor')} · phase ${p.get('trainingPhase')}`);
    const hp = homePlanOf(p.data() as { homePlan?: unknown });
    console.log(`window 12/09: ${JSON.stringify(nutritionWindowToday(hp, DAY))}`);
    console.log(`notes ${hp?.notes?.length}: ${hp?.notes?.filter((n) => n.from >= '2026-12-09' || n.from === '2026-11-22').map((n) => `${n.from} "${n.label}"`).join(' | ')}`);
    const r = await dayRows();
    for (const d of r) console.log(`${hm((d.get('timestamp') as Timestamp).toDate())} "${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')}`);
    console.log(`12/09 total ${r.reduce((a, d) => a + d.get('calories'), 0)}/${r.reduce((a, d) => a + d.get('protein'), 0)}`);
    const rec = await owner.collection('dailyTargets').doc(DAY).get();
    console.log(`12/09 target record: ${rec.exists ? `${rec.get('calorieTarget') ?? JSON.stringify(rec.data()).slice(0, 160)}` : 'none'}`);
  },
});
