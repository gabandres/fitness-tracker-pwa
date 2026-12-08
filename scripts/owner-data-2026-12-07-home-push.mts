/**
 * Owner data, requested 2026-12-07 (America/Puerto_Rico): first day home after
 * 12/01–12/06 — meals, day closed, a Quick add, the Push Day session note, the
 * next Push loads (Smith calf 35 → 55 on all three templates), the calendar to
 * Mon 12/14, the tape moved to 12/14, the review note. stph is not opened.
 *
 * What the read found (2026-12-07, `scripts/user-state.mts --plan` + sessions,
 * templates, presets):
 *   Weight       dailyWeights/2026-12-07 = 151.6 → left. Its `note` field holds
 *                ≤ 100 chars (rules) and is the travel-scale marker; the owner's
 *                note (108 chars) goes in the 12/07 calendar note instead.
 *   Meals        08:16 "Half PB Kirkland" 95/10.5 [1NVdkZ7uLmBrEL3mHsWG] = item 3
 *                → left as is (the request says skip). Six rows added; the day
 *                is 1,757/150 and closed.
 *   Quick add    no preset with that name → added (presets, beside the other egg
 *                Quick adds).
 *   Session      vs4zC8Dl6nIcqjzhOKfw Push Day v2.4, 58 min, completed; sets as
 *                the note says → sessionNote only.
 *   Push loads   flat 30, incline 25, shoulder press 80 / minis 70, chest press
 *                70, OHE 15, lateral 15, skull 15, hollow 5: already stored →
 *                checked. "Stay until 12" cue on flat, incline, chest press.
 *                Single-leg Smith calf raise 35 → 55 on Leg, Pull and Push.
 *   Travel       no session exists for 12/02 or 12/05 (none between 11/30 and
 *                12/07): there is nothing to mark on a session. The two "Travel
 *                Push Day" notes fold into the trip note, which now says both
 *                were skipped (travel), not missed. Template
 *                travel-push-day-bodyweight → archived.
 *   Calendar     at the 20-note cap. Mon 12/07 "Leg Day, v2.4 resumes" → the
 *                day as it happened (Push, weight note) · + one note 12/08–12/14
 *                for Leg 12/09 · Pull 12/11 · Push 12/14 + tape · the 12/14 chest
 *                note → the volume review. 20 → 19 notes. trainingDays Mon/Wed/
 *                Fri already match.
 *   Tape         checkIn 12/07 → 12/14 (baseline 11/30 kept): `checkInToday` is
 *                null 12/07–12/13 and shows on 12/14.
 *   Left alone   homePlan.review card (rotation-based, 1 of 2 rotations now;
 *                its body still says chest, back, side delts) · weightQuietUntil
 *                12/10 · targets · steps (ADR-0024) · stph.
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-12-07-home-push.mts [--apply]
 */
import { Timestamp, type DocumentReference } from 'firebase-admin/firestore';
import type { TemplateExercise } from '../packages/core/src/workout.ts';
import { MIDNIGHT, checkInToday, homePlanOf, reviewRotations, type HomePlan } from '../packages/core/src/index.ts';
import { at, hm, open } from './lib/user-data.mts';

const DAY = '2026-12-07';
const s = await open('owner-data-2026-12-07-home-push');
const owner = await s.user('gabrielandresbermudez@gmail.com');
const now = new Date();
const stamp = now.toISOString();

const LEG = 'quxwARQlCnItzpLJgcr4';
const PULL = 'aliWJBD2FND6mU9foLdC';
const PUSH = 'Nx1bxeRuH6bMnGgX7Trv';
const TRAVEL_PUSH = 'travel-push-day-bodyweight';
const SESSION = 'vs4zC8Dl6nIcqjzhOKfw';
const EX = {
  flat: 'ud6fE363QklE3qXYxLw3', incline: 'ngF9959fQPGTYUHXpigC', shoulder: 'He4o7qVWRftiPneaXjiV', chestPress: 'home-seated-chest-press-machine',
  ohe: 'home-one-arm-oh-db-ext', lateral: 'BGyAEJU6i5nN6AjXRU1g', skull: 'EyDTWnfO4WrbYDbDkxrk', hollow: 'home-weighted-hollow-body-ext',
  calf: 'home-single-leg-smith-calf-raise',
};

type Row = TemplateExercise & Record<string, unknown>;
const json = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const stable = (v: unknown): string => {
  if (v instanceof Timestamp) return JSON.stringify(v.toMillis());
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).filter((k) => (v as Record<string, unknown>)[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join(',')}}`;
  return JSON.stringify(v);
};
const addCue = (cues: string[] | undefined, cue: string): string[] => ((cues ?? []).includes(cue) ? [...(cues ?? [])] : [...(cues ?? []), cue]);
const swapCue = (cues: string[] | undefined, from: string, to: string): string[] => {
  const list = cues ?? [];
  if (list.includes(to)) return list.filter((c) => c !== from);
  return list.includes(from) ? list.map((c) => (c === from ? to : c)) : [...list, to];
};
const withLoad = (r: Row, to: number, reason: string): Row =>
  r.targetLoad === to ? r : { ...r, targetLoad: to, loadLog: [...(r.loadLog ?? []), { at: stamp, ...(r.targetLoad != null ? { from: r.targetLoad } : {}), to, by: 'prompt', reason }] } as Row;
const touched = (next: Row[], was: Row[]) => next.map((r, i) => (stable(was[i]) === stable(r) ? was[i] : { ...r, lastModifiedAt: stamp, lastModifiedBy: 'prompt' }));
const WHY = (what: string) => `Owner, ${DAY}: ${what}`;
const dayRows = async (user: DocumentReference, day: string) => (await user.collection('dailyLogs')
  .where('timestamp', '>=', Timestamp.fromDate(at(day, '00:00')))
  .where('timestamp', '<', Timestamp.fromDate(new Date(at(day, '00:00').getTime() + 86_400_000)))
  .orderBy('timestamp').get()).docs;

// ═══ Weight: left ═══
const w = await owner.collection('dailyWeights').doc(DAY).get();
if (w.get('weight') !== 151.6) s.problem(`dailyWeights/${DAY} is ${w.get('weight')}, the request says 151.6 (already logged)`);

// ═══ Meals ═══
const HALF_BAR = '1NVdkZ7uLmBrEL3mHsWG';
const MEALS = [
  {
    day: DAY, time: '10:25', slot: 'breakfast', label: '3 eggs + egg whites + Canadian bacon + vegetables', kcal: 373, protein: 42,
    note: '3 eggs 210/18 · ½ c egg whites 63/13 · 3 slices Jones Canadian bacon 60/10 · onions and mushrooms 20/1 · butter swipe 20/0. No tortilla.',
  },
  {
    day: DAY, time: '14:10', slot: 'lunch', label: 'Beef lasagna + vegetables', kcal: 480, protein: 29,
    note: 'Estimated. Lasagna 276 g (weighed) at ~1.5 kcal/g and 0.09 g protein/g ~415/24 · broccoli, cauliflower, carrots 218 g (weighed) 65/5. Recipe unknown; per-gram value is a generic estimate.',
  },
  { day: DAY, time: '18:09', slot: 'snack', label: 'Half Kirkland protein bar', kcal: 95, protein: 10.5 },
  {
    day: DAY, time: '18:45', slot: 'dinner', label: '3 eggs + cottage cheese + cheddar', kcal: 374, protein: 35,
    note: '3 eggs 210/18 · Daisy 2% cottage cheese 105 g (weighed) 84/12 · 1 cheddar slice 80/5. No tortilla.',
  },
  { day: DAY, time: '21:30', slot: 'snack', label: 'Half macadamia cookie (medium)', kcal: 150, protein: 2, note: 'Estimated.' },
  { day: DAY, time: '22:30', slot: 'snack', label: 'Kirkland protein bar', kcal: 190, protein: 21 },
] as const;
const rows = await dayRows(owner, DAY);
const bar = rows.find((d) => d.id === HALF_BAR);
if (!bar || bar.get('calories') !== 95 || bar.get('protein') !== 10.5) s.problem(`the 08:16 "Half PB Kirkland" 95/10.5 row [${HALF_BAR}] is not as read`);
for (const m of MEALS) {
  const same = rows.filter((d) => d.get('mealLabel') === m.label);
  if (same.length > 1) s.problem(`${same.length} rows "${m.label}"`);
  else if (!same[0]) s.logMeal(owner, m);
  else if (same[0].get('calories') !== m.kcal || same[0].get('protein') !== m.protein) s.problem(`"${m.label}" stored as ${same[0].get('calories')}/${same[0].get('protein')}`);
}
const extra = rows.filter((d) => d.id !== HALF_BAR && !MEALS.some((m) => m.label === d.get('mealLabel')));
if (extra.length) s.problem(`${DAY} has rows not in the request: ${extra.map((d) => `"${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')} [${d.id}]`).join(', ')}`);
if (95 + MEALS.reduce((n, m) => n + m.kcal, 0) !== 1757 || 10.5 + MEALS.reduce((n, m) => n + m.protein, 0) !== 150) s.problem('the day does not total 1,757/150');
s.markDay(await owner.collection('dailyLogged').doc(DAY).get(), true);
s.note('08:16 "Half PB Kirkland" 95/10.5 = item 3 → left as is (not added again, not renamed)');

const QA = '3 eggs + ½ c egg whites + 3 Canadian bacon + vegetables (no tortilla)';
const qa = (await owner.collection('presets').where('name', '==', QA).get()).docs;
if (qa.length > 1) s.problem(`${qa.length} Quick adds "${QA}"`);
else if (!qa[0]) s.saveMeal(owner, 'quickAdd', { name: QA, calories: 373, protein: 42 });
else if (qa[0].get('calories') !== 373 || qa[0].get('protein') !== 42) s.problem(`Quick add "${QA}" is ${qa[0].get('calories')}/${qa[0].get('protein')}`);

// ═══ Session ═══
const SESSION_NOTE = 'First session after 11 days without Push work. Flat press 30 × 10/10 (up from 25 × 13). Incline 25 × 11/11 (up from 20 × 14). Machine shoulder press 70 × 12. Chest press machine 70 × 11. One-arm overhead extension 15 × 8 each arm. Laterals 15 × 12/11. Skull crusher 15 × 10. Single-leg Smith calf raise first use: 35 × 22 +12 +12 each leg, too light. Hollow-body 5 lb × 7/7.';
if (SESSION_NOTE.length > 500) throw new Error(`session note is ${SESSION_NOTE.length} chars (max 500)`);
const ses = await owner.collection('workoutSessions').doc(SESSION).get();
const acts = (id: string) => (ses.get('exercises') as { exerciseId: string; sets: { weight?: number; reps?: number }[] }[] | undefined)?.find((e) => e.exerciseId === id)?.sets.map((x) => `${x.weight}×${x.reps}`).join(' ');
if (!ses.exists || ses.get('templateId') !== PUSH || ses.get('status') !== 'completed' || ses.get('durationMin') !== 58 || hm((ses.get('timestamp') as Timestamp).toDate()).slice(0, 5) !== '12/07') s.problem('the 12/07 Push Day session is not the one that was read');
else if (acts(EX.flat) !== '30×10 30×3 30×3 30×10 30×3 30×3' || acts(EX.calf) !== '35×22 35×12 35×12 35×22 35×12 35×12') s.problem(`session sets are not as read: flat ${acts(EX.flat)} · calf ${acts(EX.calf)}`);
else if (ses.get('sessionNote') !== SESSION_NOTE) {
  if (ses.get('sessionNote')) s.problem(`session ${SESSION} already has a note: ${ses.get('sessionNote')}`);
  else s.update(ses, { sessionNote: SESSION_NOTE, updatedAt: Timestamp.fromDate(now) }, `session ${SESSION} (Push 12/07): session note (${SESSION_NOTE.length} chars)`);
}

// ═══ Templates ═══
const CALF_OLD = '35 lb on the bar. New lift with its own history: the DB calf raise is not compared; the first session is the baseline.';
const CALF_NEW = '55 lb on the bar from 12/09 (Push 12/07, first use: 35 × 22 +12 +12 each leg, too light).';
const calf55 = (r: Row, where: string): Row => {
  const n = withLoad(r, 55, WHY(`${where}: Single-leg Smith calf raise 35 → 55 (Push 12/07, first use: 35 × 22 +12 +12 each leg, too light)`));
  return { ...n, cues: swapCue(n.cues, CALF_OLD, CALF_NEW) } as Row;
};
const tpls = await owner.collection('workoutTemplates').get();
const editTemplate = (id: string, name: string, fn: (rows: Row[]) => Row[], check: (rows: Row[]) => void, noteLine: string) => {
  const doc = tpls.docs.find((d) => d.id === id);
  if (!doc || doc.get('templateVersion') !== 'v2.4' || doc.get('archivedAt') != null) return s.problem(`${name} is not the active v2.4 template`);
  const rows = json(doc.get('exercises') as Row[]);
  check(rows);
  const next = touched(fn(rows), rows);
  if (next.map((r) => r.exerciseId).join() !== rows.map((r) => r.exerciseId).join()) return s.problem(`${name}: the row order would change`);
  const changed = next.filter((r, i) => r !== rows[i]);
  const notes = String(doc.get('notes') ?? '');
  const nextNotes = notes.includes(noteLine) ? notes : `${notes}\n\n${noteLine}`;
  if (changed.length || nextNotes !== notes) s.update(doc, { exercises: json(next), notes: nextNotes, updatedAt: Timestamp.fromDate(now) }, `${name}: ${changed.map((r) => {
    const was = rows.find((x) => x.exerciseId === r.exerciseId)!;
    return `${r.name}${was.targetLoad !== r.targetLoad ? ` ${was.targetLoad} → ${r.targetLoad}` : ''}${stable(was.cues) !== stable(r.cues) ? ' (cue)' : ''}`;
  }).join(' · ')}${nextNotes !== notes ? ' · + notes line' : ''}`);
};
const load = (rows: Row[], id: string) => rows.find((r) => r.exerciseId === id)?.targetLoad;
const want = (name: string, rows: Row[], list: [string, number[]][]) => {
  for (const [id, ok] of list) if (!ok.includes(load(rows, id) ?? -1)) s.problem(`${name} ${id} is ${load(rows, id)}, expected ${ok.join(' or ')}`);
};

editTemplate(PUSH, 'Push Day', (rows) => rows.map((r): Row => {
  switch (r.exerciseId) {
    case EX.flat: return { ...r, cues: addCue(r.cues, 'Stay at 30 until 12 reps (12/07: 30 × 10/10).') };
    case EX.incline: return { ...r, cues: addCue(r.cues, 'Stay at 25 until 12 reps (12/07: 25 × 11/11).') };
    case EX.chestPress: return { ...r, cues: addCue(r.cues, 'Stay at 70 until 12 reps (12/07: 70 × 11).') };
    case EX.calf: return calf55(r, 'Push Day');
    default: return r;
  }
}), (rows) => {
  want('Push Day', rows, [[EX.flat, [30]], [EX.incline, [25]], [EX.shoulder, [80]], [EX.chestPress, [70]], [EX.calf, [35, 55]], [EX.ohe, [15]], [EX.lateral, [15]], [EX.skull, [15]], [EX.hollow, [5]]]);
  const sp = rows.find((r) => r.exerciseId === EX.shoulder);
  if (sp?.plannedSets.map((p) => `${p.kind}:${p.weight ?? sp.targetLoad}`).join() !== 'activation:80,mini:70,mini:70') s.problem(`shoulder press sets are ${JSON.stringify(sp?.plannedSets)}`);
}, '2026-12-07 - Push 12/07 (owner): first Push in 11 days. Next Push Day: flat 30 and incline 25 (stay until 12 reps) · shoulder press activation 80, minis 70 · chest press 70 (stay until 12) · Single-leg Smith calf raise 35 → 55 (12/07 first use: 35 × 22 +12 +12 each leg, too light); overhead extension 15, lateral 15, skull crusher 15, hollow-body 5 unchanged.');

const CALF_LINE = '2026-12-07 - Calf (owner): Single-leg Smith calf raise 35 → 55 (Push 12/07, first use: 35 × 22 +12 +12 each leg, too light). Rest of the template unchanged.';
editTemplate(LEG, 'Leg Day', (rows) => rows.map((r) => (r.exerciseId === EX.calf ? calf55(r, 'Leg Day') : r)), (rows) => want('Leg Day', rows, [[EX.calf, [35, 55]]]), CALF_LINE);
editTemplate(PULL, 'Pull Day', (rows) => rows.map((r) => (r.exerciseId === EX.calf ? calf55(r, 'Pull Day') : r)), (rows) => want('Pull Day', rows, [[EX.calf, [35, 55]]]), CALF_LINE);

const tp = tpls.docs.find((d) => d.id === TRAVEL_PUSH);
if (!tp || tp.get('name') !== 'Travel Push Day (bodyweight)') s.problem(`${TRAVEL_PUSH} is not the Travel Push Day template`);
else if (tp.get('archivedAt') == null) s.update(tp, { archivedAt: Timestamp.fromDate(now), updatedAt: Timestamp.fromDate(now) }, `template ${TRAVEL_PUSH} "Travel Push Day (bodyweight)" → archived`);

// ═══ Calendar ═══
type Note = { from: string; to: string; label: string; note?: string };
const profile = await owner.get();
const plan = JSON.parse(JSON.stringify(profile.get('homePlan'))) as Record<string, unknown> & { notes: Note[]; checkIn: NonNullable<HomePlan['checkIn']> };
const TRIP_LABEL = 'local trip — no gym';
const TRIP: Note = {
  from: '2026-12-01', to: '2026-12-06', label: TRIP_LABEL,
  note: 'Away 12/01 → 12/06. No gym; nothing is flagged. Travel Push Day (bodyweight) 12/02 and 12/05: skipped (travel), not missed. Back home Mon 12/07: Push Day. Lunches away from home are logged as estimates.',
};
const TRAVEL_PUSH_LABELS = ['Wed 12/02 — Travel Push Day (bodyweight)', 'Sat 12/05 — Travel Push Day (bodyweight)'];
const OLD_1207 = 'Mon 12/07 — Leg Day, v2.4 resumes';
const D1207: Note = {
  from: DAY, to: DAY, label: 'Mon 12/07 — home; Push Day; weight same as 11/30',
  note: 'First day home after 12/01–12/06. Weight 151.6: same as 11/30 after a week away with estimated intake averaging ~2,250 kcal. No fat gain, no water retention. Push Day (11 days without Push work), not Leg. Rotation from here: Push → Leg → Pull.',
};
const WEEK: Note = {
  from: '2026-12-08', to: '2026-12-14', label: 'Wed 12/09 Leg · Fri 12/11 Pull · Mon 12/14 Push + tape',
  note: 'Wed 12/09: Leg Day. Fri 12/11: Pull Day. Mon 12/14: Push Day; tape that morning (waist, neck, chest, 3 readings each). Single-leg Smith calf raise at 55 lb on all three.',
};
const OLD_REVIEW = 'Mon 12/14 — chest volume review';
const REVIEW: Note = {
  from: '2026-12-14', to: '2026-12-14', label: 'Mon 12/14 — volume review',
  note: 'Volume review. Proposed: side delts 3 → 4 clusters (one lateral raise cluster added to Leg Day). Chest 7 → 8 only if presses stalled. Arms unchanged. Nothing auto-applied.',
};
let notes = plan.notes;
const replace = (oldLabel: string, nu: Note) => {
  const hit = notes.filter((n) => n.label === oldLabel || n.label === nu.label);
  if (hit.length !== 1) return s.problem(`${hit.length} notes "${oldLabel}" / "${nu.label}"`);
  notes = notes.map((n) => (n === hit[0] ? nu : n));
};
replace(TRIP_LABEL, TRIP);
notes = notes.filter((n) => !TRAVEL_PUSH_LABELS.includes(n.label));
replace(OLD_1207, D1207);
replace(OLD_REVIEW, REVIEW);
const wk = notes.filter((n) => n.label === WEEK.label);
if (wk.length > 1) s.problem(`${wk.length} notes "${WEEK.label}"`);
notes = wk[0] ? notes.map((n) => (n === wk[0] ? WEEK : n)) : [...notes, WEEK];

const CHECK_IN: NonNullable<HomePlan['checkIn']> = {
  ...plan.checkIn,
  date: '2026-12-14',
  title: 'Tape + photos — Mon 12/14, before Push Day',
  note: 'Weighed 12/07: 151.6, same as 11/30. Tape: waist, neck and chest (nipple line, arms down, end of a normal breath out), 3 readings each. Photos: front, three-quarter, back, relaxed, same tile, phone at chest height.',
};
if (!['2026-12-07', '2026-12-14'].includes(plan.checkIn?.date) || plan.checkIn.baseline?.date !== '2026-11-30' || plan.checkIn.baseline.weightLb !== 151.6) s.problem(`checkIn is ${JSON.stringify(plan.checkIn)}`);
if (stable(plan['trainingDays']) !== stable([1, 3, 5])) s.problem(`trainingDays are ${JSON.stringify(plan['trainingDays'])}, not Mon/Wed/Fri`);
const next = { ...plan, notes, checkIn: CHECK_IN };
const kept = homePlanOf({ homePlan: next });
const tooLong = notes.filter((n) => n.label.length > 80 || (n.note?.length ?? 0) > 300);
if (tooLong.length || notes.length > 20 || kept?.notes?.length !== notes.length) s.problem(`homePlanOf keeps ${kept?.notes?.length} of ${notes.length} notes${tooLong.length ? `; too long: ${tooLong.map((n) => n.label).join(', ')}` : ''}`);
if (stable(kept?.checkIn) !== stable(CHECK_IN) || (CHECK_IN.note?.length ?? 0) > 300) s.problem(`homePlanOf changes the checkIn: ${JSON.stringify(kept?.checkIn)}`);
// The guard the request names: no tape card before 12/14.
for (let d = 7; d <= 14; d++) {
  const day = `2026-12-${String(d).padStart(2, '0')}`;
  if ((checkInToday(kept, day) != null) !== (day === '2026-12-14')) s.problem(`checkInToday(${day}) is ${checkInToday(kept, day) ? 'shown' : 'null'}`);
}
if (stable(next) !== stable(plan)) s.update(profile, { homePlan: next }, `homePlan: trip note says both Travel Push Days skipped (travel), the two Travel Push notes folded in · 12/07 note → the day as it happened · + "${WEEK.label}" · 12/14 chest note → "${REVIEW.label}" (notes ${plan.notes.length} → ${notes.length}) · checkIn ${plan.checkIn.date} → 2026-12-14`);

// The review card is left: report where it stands.
const sessions = (await owner.collection('workoutSessions').where('timestamp', '>=', Timestamp.fromDate(at('2026-11-29', '00:00'))).get()).docs.map((d) => ({
  date: (d.get('timestamp') as Timestamp).toDate(), templateId: d.get('templateId'), status: d.get('status'), exercises: d.get('exercises') ?? [], reentry: d.get('reentry'), deload: d.get('deload'),
}));
const rv = homePlanOf({ homePlan: plan })?.review;
if (rv) s.note(`review card "${rv.title}" left: ${reviewRotations(rv, sessions, MIDNIGHT)} of ${rv.afterRotations} rotations since ${rv.since}; due after Push 12/14 if the week runs as planned`);
s.note('not written: weigh-in note (field ≤ 100 chars, travel-scale marker) → in the 12/07 calendar note · no 12/02 or 12/05 session exists to mark');
s.note('left alone: weight 151.6 · targets · weightQuietUntil 12/10 · homePlan label "Leg → Pull → Push" (the same cycle) · steps (ADR-0024) · stph not opened');

await s.run({
  report: async () => {
    const docs = await dayRows(owner, DAY);
    const f = await owner.collection('dailyLogged').doc(DAY).get();
    console.log(`\n${DAY}: ${docs.length} rows = ${docs.reduce((n, d) => n + (d.get('calories') ?? 0), 0)} kcal / ${docs.reduce((n, d) => n + (d.get('protein') ?? 0), 0)} g · fully logged: ${f.exists ? f.get('complete') : 'open'}`);
    for (const d of docs) console.log(`  ${hm((d.get('timestamp') as Timestamp).toDate()).slice(7)} ${d.get('mealType')} "${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')}${d.get('note') ? ' + note' : ''}`);
    console.log(`Quick add: ${(await owner.collection('presets').where('name', '==', QA).get()).docs.map((d) => `${d.get('calories')}/${d.get('protein')}`).join(', ')}`);
    console.log(`session note: ${String((await owner.collection('workoutSessions').doc(SESSION).get()).get('sessionNote') ?? '').slice(0, 60)}…`);
    for (const [id, nm] of [[LEG, 'Leg'], [PULL, 'Pull'], [PUSH, 'Push']] as const) {
      const rs = (await owner.collection('workoutTemplates').doc(id).get()).get('exercises') as Row[];
      console.log(`${nm}: ${rs.map((r) => `${r.name} ${r.targetLoad}${r.plannedSets.some((p) => p.weight != null) ? `(${r.plannedSets.map((p) => p.weight ?? r.targetLoad).join('/')})` : ''}`).join(' | ')}`);
    }
    console.log(`travel push template archivedAt: ${(await owner.collection('workoutTemplates').doc(TRAVEL_PUSH).get()).get('archivedAt')?.toDate().toISOString() ?? 'none'}`);
    const hp = homePlanOf((await owner.get()).data() as { homePlan?: unknown });
    console.log(`notes ${hp?.notes?.length} · checkIn ${hp?.checkIn?.date} "${hp?.checkIn?.title}"`);
    for (const n of hp?.notes?.filter((n) => n.from >= '2026-12-01') ?? []) console.log(`  ${n.from}–${n.to} "${n.label}": ${n.note}`);
  },
});
