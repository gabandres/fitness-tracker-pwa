/**
 * Owner data, requested 2026-11-27 (America/Puerto_Rico): Program v2.4 chest
 * volume and press technique cues. Leg Day gains a Seated Chest Press Machine
 * cluster, every press gets the same technique cue, a dated chest-volume
 * review on Mon 12/14, and an optional travel push-up template for Wed 12/02
 * and Fri 12/04. The other account (stph) is not opened.
 *
 * What the read found (2026-11-27, a read of templates, catalog, sessions,
 * profile):
 *
 *   Leg Day    quxwARQl… v2.4, expectedMin 60: Smith 35 · RDL 35 (RIR 2) ·
 *              F Incline 20 ↔ Chest-supported row 40 · D Leg ext 100 → Seated
 *              leg curl 100 → Calf 30 · Hanging leg raise 0. No chest press.
 *              → + Seated Chest Press Machine after F (standalone, 1 cluster,
 *              RIR 0, 70 lb, the Push row's progression: +10 at 12) · incline
 *              20 → 25 · calf 30 → 35 · expectedMin 63 · notes line. The rest
 *              of the 11/30 loads are already the requested ones.
 *   Re-entry   no flag is stored on Leg Day: the Bolivia re-entry rules were
 *              removed 11/26 and `reentryFor(Leg, 11/30)` is null (checked
 *              below). What is left is cue text: "Baseline pending — the
 *              re-entry session … is not read" on incline, row and calf → one
 *              plain "Baseline: Mon 11/30 …" cue. The `baseline` fields stay.
 *   Weekly     the targets are template-notes prose, not a field (no reader in
 *   targets    the app; the 11/19 lock checked them with core `plannedVolume`).
 *              chest 6 → 7 as a notes line on Leg and Push; `plannedVolume`
 *              over the three templates must give chest 7, others unchanged.
 *   Cues       a session snapshots the template row's `cues`
 *              (`templateToSessionExercises`) and the session card shows them
 *              ("Show cues", `ExerciseCard`): item 7 needs no code. The press
 *              cue goes on Push flat, incline, chest press, shoulder press and
 *              Leg incline + the new chest press; "Bench angle 30–45°." on both
 *              inclines. The older "Bench at 30 degrees (was 45)" cue stays.
 *   Push-ups   no plain push-up in the catalog → + `travel-push-up` "Push-up"
 *              (core `toExerciseDoc`). + template `travel-push-ups-optional`
 *              (core `toTemplateDoc`, `templateVersion` travel-v1: never next
 *              up at home, never a gym session for re-entry, not in the
 *              rotation). Its alternatives are feet-elevated and deficit.
 *   0.5 credit the app counts straight sets as hard sets and never as clusters
 *              (ADR-0046), so "each set = 0.5 chest cluster" is a stated rule
 *              (cue + notes), not data.
 *   Home plan  12/02 and 12/05 "Travel A (optional)" (Travel A is archived) →
 *              Wed 12/02 and Fri 12/04 "Travel push-ups (optional)"; the
 *              12/01–12/06 trip note names them; + "Mon 12/14 — chest volume
 *              review". The existing `review` card (v2.4, 2 rotations) stays.
 *              Notes 18 → 19 (core keeps 20).
 *
 * Pull Day untouched. Push Day structure untouched (cues + notes only). No
 * targets, no steps (ADR-0024). Dry run unless `--apply`; every touched doc is
 * backed up first; a re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-11-27-chest-volume.mts [--apply]
 */
import { Timestamp } from 'firebase-admin/firestore';
import type { PlannedSet, TemplateExercise, WorkoutSession, WorkoutTemplate } from '../packages/core/src/workout.ts';
import { MIDNIGHT, homePlanOf, nextTemplateUp, plannedVolume, reentryFor, toExerciseDoc, toTemplateDoc, toWorkoutSession, toWorkoutTemplate, travelPeriodsOf } from '../packages/core/src/index.ts';
import { CODEC, at, open } from './lib/user-data.mts';

const s = await open('owner-data-2026-11-27-chest-volume');
const owner = await s.user('gabrielandresbermudez@gmail.com');
const now = new Date();
const stamp = now.toISOString();
const DAY = '2026-11-27';

const LEG = 'quxwARQlCnItzpLJgcr4';
const PULL = 'aliWJBD2FND6mU9foLdC';
const PUSH = 'Nx1bxeRuH6bMnGgX7Trv';
const TRAVEL_TPL = 'travel-push-ups-optional';
const PUSHUP = 'travel-push-up';
const EX = {
  smith: 'eKW1qiIDpvfnSECIxSUn', rdl: 'vtSvqglnBZdM1f3qOJi4', incline: 'ngF9959fQPGTYUHXpigC', row: 'acs1BlQvTZdL97i5jXJv',
  legExt: 'hXvPQM7Dv6YvScYW7h2l', curl: 'jZWYnikrGcdRG1adHXJ0', calf: 'm5E72J63gVXltnQ0zC8f', hlr: 'jMGQm6C9I6HNNPXPYYLM',
  flat: 'ud6fE363QklE3qXYxLw3', chest: 'home-seated-chest-press-machine', shoulder: 'He4o7qVWRftiPneaXjiV',
};

const PRESS_CUE = 'Shoulder blades pinned back and down before the first rep and held. Lower to chest level; stop if the shoulder rolls forward. Press without reaching; stop just short of lockout.';
const INCLINE_CUE = 'Bench angle 30–45°.';
const BASELINE_CUE = 'Baseline: Mon 11/30, the first normal session of this row.';
const REENTRY_CUE = /^Baseline pending — the re-entry session/;
const CHEST_NOTE = 'Second chest exercise of the Leg Day exposure. Paramount press arm in flat (supine) position.';

type Row = TemplateExercise & Record<string, unknown>;
const json = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const stable = (v: unknown): string => {
  if (v instanceof Timestamp) return JSON.stringify(v.toMillis());
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).filter((k) => (v as Record<string, unknown>)[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join(',')}}`;
  return JSON.stringify(v);
};
const addCue = (cues: string[] | undefined, cue: string): string[] => ((cues ?? []).includes(cue) ? [...(cues ?? [])] : [...(cues ?? []), cue]);
const withLoad = (r: Row, to: number, reason: string): Row =>
  r.targetLoad === to ? r : { ...r, targetLoad: to, loadLog: [...(r.loadLog ?? []), { at: stamp, ...(r.targetLoad != null ? { from: r.targetLoad } : {}), to, by: 'prompt', reason }] } as Row;
const touched = (next: Row[], was: Row[]) => next.map((r) => {
  const old = was.find((x) => x.exerciseId === r.exerciseId);
  return old && stable(old) === stable(r) ? old : { ...r, lastModifiedAt: stamp, lastModifiedBy: 'prompt' };
});
const WHY = (what: string) => `Owner, ${DAY}: ${what}`;

const [profile, tplSnap, catSnap, sesSnap] = await Promise.all([
  owner.get(), owner.collection('workoutTemplates').get(), owner.collection('exercises').get(), owner.collection('workoutSessions').get(),
]);
const tplDoc = (id: string) => tplSnap.docs.find((d) => d.id === id);
const planned = new Map<string, Record<string, unknown>>();

// ── A. Leg Day ──
const LEG_LINE = '2026-11-27 - Leg v2.4 (owner): + Seated Chest Press Machine ×1 (70 lb, RIR 0, Paramount flat) after superset F, before D — the second chest exercise of the Leg Day exposure; one history with Push. Weekly chest target 6 → 7 clusters from the week of 2026-11-30; every other target unchanged. Optional travel push-ups (Wed 12/02, Fri 12/04): each set counts as 0.5 chest cluster, by hand (the app counts straight sets as hard sets, never clusters). Mon 11/30: Smith 35 · RDL 35 (RIR 2) · Incline 25 · Row 40 · Chest press 70 · Leg ext 100 · Leg curl 100 · Calf 35 both legs · Hanging leg raise BW. ~63 min. Press technique cue on every press (all templates). Re-entry is over: no re-entry rule remains.';
const leg = tplDoc(LEG);
if (!leg || leg.get('templateVersion') !== 'v2.4' || leg.get('archivedAt') != null) s.problem('Leg Day is not the active v2.4 template that was read');
else {
  const rows = json(leg.get('exercises') as Row[]);
  const want: [string, number[]][] = [[EX.smith, [35]], [EX.rdl, [35]], [EX.incline, [20, 25]], [EX.row, [40]], [EX.legExt, [100]], [EX.curl, [100]], [EX.calf, [30, 35]], [EX.hlr, [0]]];
  let bad = false;
  for (const [id, loads] of want) {
    const r = rows.find((x) => x.exerciseId === id);
    if (!r || !loads.includes(r.targetLoad ?? -1)) { s.problem(`Leg Day ${r?.name ?? id} is ${r?.targetLoad}, not ${loads.join(' or ')}`); bad = true; }
  }
  const rdl = rows.find((x) => x.exerciseId === EX.rdl);
  if (!rdl?.cues?.some((c) => c.startsWith('RIR 2'))) { s.problem('Leg RDL has no RIR 2 cue'); bad = true; }
  const rowIdx = rows.findIndex((x) => x.exerciseId === EX.row);
  if (rows[rowIdx]?.supersetGroup !== 'F' || rows[rowIdx + 1]?.supersetGroup !== 'D') { s.problem('Leg Day: superset F is not directly followed by D'); bad = true; }
  const haveChest = rows.filter((x) => x.exerciseId === EX.chest);
  if (haveChest.length > 1 || (haveChest[0] && rows.indexOf(haveChest[0]) !== rowIdx + 1)) { s.problem('Leg Day already has a chest press elsewhere'); bad = true; }
  if (!bad) {
    const baselineCues = (cues: string[] | undefined) => {
      const kept = (cues ?? []).filter((c) => !REENTRY_CUE.test(c));
      return kept.length !== (cues ?? []).length ? addCue(kept, BASELINE_CUE) : kept;
    };
    let next = rows.map((r): Row => {
      switch (r.exerciseId) {
        case EX.incline: {
          const cues = baselineCues(r.cues).filter((c) => c !== '20 lb; 22.5 if the rack has it.');
          return { ...withLoad(r, 25, WHY('Leg incline 20 → 25 for Mon 11/30 (Push 11/26: 20 × 14/14)')), cues: addCue(addCue(cues, PRESS_CUE), INCLINE_CUE) };
        }
        case EX.row: return { ...r, cues: baselineCues(r.cues) };
        case EX.calf: return { ...withLoad(r, 35, WHY('Leg Day calf 30 → 35, both legs (Pull and Push are 35)')), cues: baselineCues(r.cues) };
        default: return r;
      }
    });
    if (!haveChest[0]) {
      const sets: PlannedSet[] = [{ kind: 'activation', group: 1 }, { kind: 'mini', group: 1 }, { kind: 'mini', group: 1 }];
      const chestRow = {
        exerciseId: EX.chest, name: 'Seated Chest Press Machine', logStyle: 'weight-reps', loadUnit: 'lb', targetLoad: 70,
        progression: { targetReps: 12, holdSessions: 1, incrementLb: 10 }, restAfterSec: 60, plannedSets: sets,
        cues: ['RIR 0 — to failure', CHEST_NOTE, PRESS_CUE, 'Stack moves in 10 lb steps. Go to 80 lb at 12 reps.'],
        loadLog: [{ at: stamp, to: 70, by: 'prompt', reason: WHY('added to Leg Day at 70 (Push 11/26: 70 × 10 +4 +3)') }],
      } as Row;
      next = [...next.slice(0, rowIdx + 1), chestRow, ...next.slice(rowIdx + 1)];
    }
    next = touched(next, rows);
    const notes = String(leg.get('notes') ?? '');
    const nextNotes = notes.includes(LEG_LINE) ? notes : `${notes}\n\n${LEG_LINE}`;
    const patch: Record<string, unknown> = {};
    const lines: string[] = [];
    if (stable(next) !== stable(rows)) {
      patch['exercises'] = json(next);
      lines.push(next.filter((r) => { const old = rows.find((x) => x.exerciseId === r.exerciseId); return !old ? true : stable(old) !== stable(r); }).map((r) => r.name).join(' · '));
    }
    if (nextNotes !== notes) { patch['notes'] = nextNotes; lines.push('+ notes line'); }
    if (leg.get('expectedMin') !== 63) { patch['expectedMin'] = 63; lines.push(`expectedMin ${leg.get('expectedMin')} → 63`); }
    if (nextNotes.length > 10_000) s.problem(`Leg notes would be ${nextNotes.length} characters`);
    else if (lines.length) s.update(leg, { ...patch, updatedAt: Timestamp.fromDate(now) }, `Leg Day: ${lines.join(' · ')}`);
    planned.set(LEG, { ...leg.data(), ...patch });
  }
}

// ── B. Push Day: cues + notes only ──
const PUSH_LINE = '2026-11-27 - Press technique cue on flat, incline, chest press and shoulder press (shown on the session card under "Show cues"); incline: bench angle 30–45°. Weekly chest target 6 → 7 clusters from the week of 2026-11-30 (Leg Day gains a chest press cluster). Push structure and loads unchanged.';
const push = tplDoc(PUSH);
if (!push || push.get('templateVersion') !== 'v2.4' || push.get('archivedAt') != null) s.problem('Push Day is not the active v2.4 template that was read');
else {
  const rows = json(push.get('exercises') as Row[]);
  for (const id of [EX.flat, EX.incline, EX.chest, EX.shoulder]) if (!rows.some((r) => r.exerciseId === id)) s.problem(`Push Day has no ${id}`);
  const next = touched(rows.map((r): Row => {
    if (r.exerciseId === EX.incline) return { ...r, cues: addCue(addCue(r.cues, PRESS_CUE), INCLINE_CUE) };
    if ([EX.flat, EX.chest, EX.shoulder].includes(r.exerciseId)) return { ...r, cues: addCue(r.cues, PRESS_CUE) };
    return r;
  }), rows);
  const notes = String(push.get('notes') ?? '');
  const nextNotes = notes.includes(PUSH_LINE) ? notes : `${notes}\n\n${PUSH_LINE}`;
  const patch: Record<string, unknown> = {};
  if (stable(next) !== stable(rows)) patch['exercises'] = json(next);
  if (nextNotes !== notes) patch['notes'] = nextNotes;
  if (next.map((r) => `${r.exerciseId}:${r.targetLoad}:${r.plannedSets.length}:${r.supersetGroup ?? ''}`).join() !== rows.map((r) => `${r.exerciseId}:${r.targetLoad}:${r.plannedSets.length}:${r.supersetGroup ?? ''}`).join()) s.problem('Push Day structure would change');
  else if (Object.keys(patch).length) s.update(push, { ...patch, updatedAt: Timestamp.fromDate(now) }, `Push Day: press cue on ${next.filter((r, i) => r !== rows[i]).map((r) => r.name).join(' · ') || '—'}${patch['notes'] ? ' · + notes line' : ''}`);
  planned.set(PUSH, { ...push.data(), ...patch });
}
if (!tplDoc(PULL)) s.problem('Pull Day is gone');
else planned.set(PULL, tplDoc(PULL)!.data());

// ── C. catalog Push-up + the optional travel template ──
const pushupEx = catSnap.docs.find((d) => d.id === PUSHUP);
if (!pushupEx) s.set(owner.collection('exercises').doc(PUSHUP), toExerciseDoc({ name: 'Push-up', muscles: ['chest', 'triceps', 'shoulders'], logStyle: 'weight-reps', effortStandard: 'failure', loadable: true, category: 'compound' }, CODEC, now) as Record<string, unknown>, `exercise ${PUSHUP} "Push-up" (chest · triceps · shoulders)`);
else if (pushupEx.get('name') !== 'Push-up') s.problem(`exercise ${PUSHUP} is "${pushupEx.get('name')}"`);
for (const id of ['travel-feet-elevated-push-up', 'travel-deficit-push-up']) if (!catSnap.docs.some((d) => d.id === id)) s.problem(`exercise ${id} is gone`);

const TRAVEL_NOTES = 'Optional bodyweight session for the no-gym week 12/01–12/06: Wed 12/02 and Fri 12/04. Skipping it is not a missed session and does not move the rotation; the next gym session is Pull Day Mon 12/07. Weekly chest volume: each push-up set counts as 0.5 cluster (4 sets = 2), counted by hand — the app counts these as hard sets, never clusters (ADR-0046).';
const pushupRow = {
  exerciseId: PUSHUP, name: 'Push-up', targetLoad: 0, logStyle: 'weight-reps', setStructure: 'straight',
  plannedSets: [{ kind: 'working' }, { kind: 'working' }, { kind: 'working' }, { kind: 'working' }],
  restMiniSec: 120, restAfterSec: 60,
  cues: [
    'RIR 0 — to failure. 4 sets, 2 min rest between sets.',
    'If any set passes 20 reps, switch to feet-elevated or deficit push-ups (the row\'s alternatives).',
    'Optional: skipping is not a missed session and does not move the rotation.',
    'Weekly chest volume: each set = 0.5 cluster, counted by hand.',
  ],
  alternatives: [
    { exerciseId: 'travel-feet-elevated-push-up', name: 'Feet-Elevated Push-up', targetLoad: 0, note: 'when a set passed 20 reps' },
    { exerciseId: 'travel-deficit-push-up', name: 'Deficit Push-up', targetLoad: 0, note: 'when a set passed 20 reps' },
  ],
} as unknown as TemplateExercise;
const travelDoc = tplDoc(TRAVEL_TPL);
const travelData = {
  ...toTemplateDoc({ name: 'Travel push-ups (optional)', notes: TRAVEL_NOTES, restMiniSec: 120, restClusterSec: 120, exercises: [pushupRow] }, CODEC, now),
  templateVersion: 'travel-v1', tags: ['travel kit'], expectedMin: 12,
};
if (tplSnap.docs.some((d) => d.id !== TRAVEL_TPL && d.get('name') === 'Travel push-ups (optional)')) s.problem('another template is already named "Travel push-ups (optional)"');
if (!travelDoc) s.set(owner.collection('workoutTemplates').doc(TRAVEL_TPL), travelData, `template ${TRAVEL_TPL} "Travel push-ups (optional)": Push-up 4 × failure, 2 min rest (travel-v1, tag "travel kit")`);
else if (travelDoc.get('templateVersion') !== 'travel-v1' || travelDoc.get('archivedAt') != null) s.problem(`template ${TRAVEL_TPL} is not the active travel template this script writes`);
planned.set(TRAVEL_TPL, travelDoc?.data() ?? travelData);

// ── D. home plan: 12/02 + 12/04, the trip note, the 12/14 review ──
type Note = { from: string; to: string; label: string; note?: string };
const plan = json(profile.get('homePlan') as Record<string, unknown>);
const notes = plan['notes'] as Note[];
const PUSHUP_NOTE = 'Optional, ≈12 min: Push-up 4 sets to failure (RIR 0), 2 min rest. A set past 20 reps → feet-elevated or deficit. Train → Templates → Travel push-ups (optional). Skipping it is fine.';
const WED = { from: '2026-12-02', to: '2026-12-02', label: 'Wed 12/02 — Travel push-ups (optional)', note: PUSHUP_NOTE };
const FRI = { from: '2026-12-04', to: '2026-12-04', label: 'Fri 12/04 — Travel push-ups (optional)', note: PUSHUP_NOTE };
const TRIP_NOTE = 'Away 12/01 → 12/06. No gym session expected; nothing is flagged. Travel push-ups optional Wed 12/02 and Fri 12/04. Next gym session: Pull Day Mon 12/07.';
const REVIEW = { from: '2026-12-14', to: '2026-12-14', label: 'Mon 12/14 — chest volume review', note: 'Chest volume review. If flat and incline press reps or load are still rising and recovery is fine, raise chest from 7 to 8 clusters per week. If presses stalled two sessions in a row, raise to 8 as well. Nothing auto-applied.' };
const nextNotes = notes.flatMap((n): Note[] => {
  if (n.from === '2026-12-02' && n.label === 'Wed 12/02 — Travel A (optional)') return [WED];
  if (n.from === '2026-12-05' && n.label === 'Sat 12/05 — Travel A (optional)') return [FRI];
  if (n.from === '2026-12-01' && n.to === '2026-12-06' && n.label === 'local trip — no gym') return [{ ...n, note: TRIP_NOTE }];
  return [n];
});
for (const want of [WED, FRI]) if (!nextNotes.some((n) => n.label === want.label)) s.problem(`no "${want.label}" note, and no Travel A note to replace`);
if (!nextNotes.some((n) => n.label === 'local trip — no gym' && n.note === TRIP_NOTE)) s.problem('no "local trip — no gym" note 12/01 → 12/06');
if (!nextNotes.some((n) => n.label === 'Mon 12/07 — Pull Day, v2.4 resumes')) s.problem('no "Mon 12/07 — Pull Day, v2.4 resumes" note');
if (!nextNotes.some((n) => n.label === REVIEW.label)) nextNotes.push(REVIEW);
for (const n of nextNotes) if (n.label.length > 80 || (n.note?.length ?? 0) > 300) s.problem(`note "${n.label}" is over the home plan's 80 / 300 characters`);
const nextPlan = { ...plan, notes: nextNotes };
const sane = homePlanOf({ homePlan: nextPlan });
if ((sane?.notes?.length ?? 0) !== nextNotes.length) s.problem(`homePlanOf keeps ${sane?.notes?.length} of ${nextNotes.length} notes`);
if (stable(sane?.review) !== stable(homePlanOf({ homePlan: plan })?.review)) s.problem('the review card would change');
if (stable(nextPlan) !== stable(plan)) s.update(profile, { homePlan: nextPlan }, `profile.homePlan: Travel A 12/02 + 12/05 → Travel push-ups Wed 12/02 + Fri 12/04 · trip note names them · + "${REVIEW.label}" (notes ${notes.length} → ${nextNotes.length})`);

// ── E. guards: what the app will do ──
const periods = travelPeriodsOf(profile.data() ?? {});
if (periods.some((p) => p.reentryRules != null)) s.problem('a travel period still carries re-entry rules');
const catalog = catSnap.docs.map((d) => ({ id: d.id, muscles: (d.get('muscles') ?? []) as never[] }));
if (!catalog.some((c) => c.id === PUSHUP)) catalog.push({ id: PUSHUP, muscles: ['chest', 'triceps', 'shoulders'] as never[] });
if (planned.size === 4) {
  const home = [LEG, PULL, PUSH].map((id) => toWorkoutTemplate(id, planned.get(id)!));
  const before = [LEG, PULL, PUSH].map((id) => toWorkoutTemplate(id, tplDoc(id)!.data()));
  const vol = new Map(plannedVolume(home, catalog).map((m) => [m.muscle, m.direct]));
  const was = new Map(plannedVolume(before, catalog).map((m) => [m.muscle, m.direct]));
  if (vol.get('chest') !== 7) s.problem(`planned chest is ${vol.get('chest')} clusters/week, not 7`);
  for (const [m, d] of vol) if (m !== 'chest' && d !== (was.get(m) ?? 0)) s.problem(`planned ${m} moves ${was.get(m)} → ${d}`);
  s.note(`(read only) planned direct clusters/week: ${[...vol].filter(([, d]) => d > 0).map(([m, d]) => `${m} ${d}`).join(' · ')}`);

  const all: WorkoutTemplate[] = [...tplSnap.docs.filter((d) => ![LEG, PUSH, TRAVEL_TPL].includes(d.id)).map((d) => toWorkoutTemplate(d.id, d.data())), ...[LEG, PUSH, TRAVEL_TPL].map((id) => toWorkoutTemplate(id, planned.get(id)!))];
  const travelIds = new Set(all.filter((t) => String(t.templateVersion ?? '').startsWith('travel')).map((t) => t.id!));
  const real = sesSnap.docs.map((d) => toWorkoutSession(d.id, d.data()));
  const fake = (id: string, templateId: string, day: string, exerciseId: string): WorkoutSession =>
    ({ id, status: 'completed', date: at(day, '09:00'), templateId, exercises: [{ exerciseId, name: 'x', cues: [], sets: [{ kind: 'working', reps: 10, weight: 0, done: true }] }] }) as unknown as WorkoutSession;
  const legOnly = [fake('sim-leg', LEG, '2026-11-30', EX.smith), ...real];
  const withPushups = [fake('sim-pu2', TRAVEL_TPL, '2026-12-02', PUSHUP), fake('sim-pu4', TRAVEL_TPL, '2026-12-04', PUSHUP), ...legOnly];
  const completed = real.filter((x) => x.status === 'completed');
  const legCreated = (tplDoc(LEG)!.get('createdAt') as Timestamp).toDate();
  if (reentryFor({ templateId: LEG, today: '2026-11-30', sessions: completed, periods, travelTemplateIds: travelIds, templateCreatedAt: legCreated, boundary: MIDNIGHT }) !== null) s.problem('Leg Day on 11/30 would be a re-entry session');
  for (const [label, sessions] of [['with the push-ups', withPushups], ['without them', legOnly]] as const) {
    const pullCreated = (tplDoc(PULL)!.get('createdAt') as Timestamp).toDate();
    const re = reentryFor({ templateId: PULL, today: '2026-12-07', sessions: sessions.filter((x) => x.status === 'completed'), periods, travelTemplateIds: travelIds, templateCreatedAt: pullCreated, boundary: MIDNIGHT });
    const up = nextTemplateUp(all, sessions, at('2026-12-07', '07:00').getTime(), { today: '2026-12-07', periods, boundary: MIDNIGHT });
    if (re !== null) s.problem(`Pull Day on 12/07 (${label}) would be a ${re} re-entry`);
    if (up?.template.id !== PULL) s.problem(`next up on 12/07 (${label}) would be ${up?.template.name}, not Pull Day`);
  }
  const upToday = nextTemplateUp(all, real, now.getTime(), { today: DAY, periods, boundary: MIDNIGHT });
  if (upToday?.template.id === TRAVEL_TPL) s.problem('the travel push-ups would be next up at home');
  s.note('(read only) Leg 11/30 normal (no re-entry); 12/07 next up = Pull Day, normal, whether or not the push-ups are done; the push-ups are never next up at home');
}
s.note('left alone: Pull Day · Push structure and loads · the review card (v2.4, 2 rotations from 11/30) · the Bolivia volume waiver through 12/06 · catalog default cues · targets · steps (not read or written) · stph not opened');

await s.run({
  report: async () => {
    const t = (await owner.collection('workoutTemplates').doc(LEG).get()).data()!;
    console.log(`Leg Day (${t['expectedMin']} min): ${(t['exercises'] as Row[]).map((r) => `${r.supersetGroup ?? '·'} ${r.name} ${r.targetLoad}`).join(' | ')}`);
    for (const id of [LEG, PUSH]) {
      const rows = (await owner.collection('workoutTemplates').doc(id).get()).get('exercises') as Row[];
      console.log(`${id === LEG ? 'Leg' : 'Push'} press cue on: ${rows.filter((r) => r.cues?.includes(PRESS_CUE)).map((r) => r.name).join(' · ')} · incline angle cue: ${rows.some((r) => r.cues?.includes(INCLINE_CUE))}`);
    }
    const tr = (await owner.collection('workoutTemplates').doc(TRAVEL_TPL).get()).data();
    console.log(`travel template: ${tr?.['name']} (${tr?.['templateVersion']}, ${tr?.['expectedMin']} min, archived ${tr?.['archivedAt'] != null})`);
    const hp = homePlanOf((await owner.get()).data() as { homePlan?: unknown });
    for (const n of hp?.notes?.filter((n) => n.from >= '2026-12-01' && n.from <= '2026-12-14') ?? []) console.log(`note ${n.from} "${n.label}"`);
  },
});
