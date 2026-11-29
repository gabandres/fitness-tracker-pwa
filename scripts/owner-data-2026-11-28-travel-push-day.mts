/**
 * Owner data, requested 2026-11-28 (America/Puerto_Rico): a bodyweight Travel
 * Push Day for the no-gym week 12/01–12/06, scheduled Wed 12/02 and Sat 12/05
 * (each ±1 day), the optional push-ups it replaces taken off the calendar, and
 * the sessions around the trip set to the owner's plan: Sun 11/29 Leg · Mon
 * 11/30 early Pull (tape + photos first) · Mon 12/07 Leg. stph is not opened.
 *
 * What the read found (2026-11-28 21:20, a read of profile, templates, catalog,
 * sessions):
 *
 *   Calendar   11/28 → 11/29 "local trip — no gym" · "Mon 11/30 — Leg Day,
 *              normal" · checkIn 11/30 "before Leg Day" · "Wed 12/02" and "Fri
 *              12/04 — Travel push-ups (optional)" (there is NO 12/06 entry) ·
 *              trip note 12/01 → 12/06 naming them · "Mon 12/07 — Pull Day,
 *              v2.4 resumes". 20 notes = the cap (`homePlanOf` keeps 20).
 *              → the request's plan (Leg 11/29, Pull 11/30, Leg 12/07) is not
 *              what is stored: the notes are rewritten to it, count kept at 20
 *              (11/28 → 11/29 trip note becomes 11/28 only; the 11/30 note
 *              becomes one 11/29 → 11/30 note). checkIn title → "before Pull
 *              Day". review.since 11/30 → 11/29 (the rotation now starts with
 *              Leg on 11/29; otherwise the first rotation waits for 12/07).
 *   Next up    `nextTemplateUp` is "gone longest" with no override at home:
 *              after Leg 11/29 + Pull 11/30 the card offers Push on 12/07, and
 *              after Leg 12/07 it offers Push again (11/26 < 11/30). Leg on 12/07
 *              and Pull after it are calendar notes; started from Templates.
 *   Catalog    travel-push-up, travel-feet-elevated-push-up, travel-pike-push-up,
 *              travel-hollow-body-extension exist and have NO logged sessions
 *              → reused. No bodyweight diamond or calf raise (the gym calf
 *              m5E72J63… has DB history) → + travel-diamond-push-up, +
 *              travel-single-leg-calf-raise-bw. Every row's history is then only
 *              this template's: the PREVIOUS column and the engine compare a
 *              session only with the previous Travel Push Day, and no gym load
 *              reaches it or comes from it.
 *   Template   + travel-push-day-bodyweight, travel-v1 (never next up at home,
 *              never re-entry, not "the gym", not in the rotation), tags
 *              travel + bodyweight (a session carries its template, not tags).
 *              Every row a cluster (activation + 2 minis, 20 s), RIR 0, load 0,
 *              reps open, 90 s between exercises, ~25 min.
 *              "Travel push-ups (optional)" is replaced → archived (never done).
 *   Volume     the app credits by catalog muscle tags (`creditsFor`): its
 *              planned figure for this template is printed; the owner's stated
 *              credit goes in the notes. The week is volume-waived through 12/06.
 *   Partial    a session closed early is stored `partial` (`session-pause.ts`);
 *              there is no "failed". Nothing to write.
 *
 * Gym templates untouched. No targets, no steps (ADR-0024). Dry run unless
 * `--apply`; touched docs are backed up first; a re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-11-28-travel-push-day.mts [--apply]
 */
import { Timestamp } from 'firebase-admin/firestore';
import type { PlannedSet, TemplateExercise, WorkoutSession, WorkoutTemplate } from '../packages/core/src/workout.ts';
import { MIDNIGHT, homePlanOf, nextTemplateUp, plannedVolume, reentryFor, toExerciseDoc, toTemplateDoc, toWorkoutSession, toWorkoutTemplate, travelPeriodsOf } from '../packages/core/src/index.ts';
import { CODEC, at, open } from './lib/user-data.mts';

const s = await open('owner-data-2026-11-28-travel-push-day');
const owner = await s.user('gabrielandresbermudez@gmail.com');
const now = new Date();

const LEG = 'quxwARQlCnItzpLJgcr4';
const PULL = 'aliWJBD2FND6mU9foLdC';
const PUSH = 'Nx1bxeRuH6bMnGgX7Trv';
const OLD_TPL = 'travel-push-ups-optional';
const TPL = 'travel-push-day-bodyweight';
const TPL_NAME = 'Travel Push Day (bodyweight)';
const EX = {
  pushup: 'travel-push-up', feet: 'travel-feet-elevated-push-up', pike: 'travel-pike-push-up', hollow: 'travel-hollow-body-extension',
  diamond: 'travel-diamond-push-up', calf: 'travel-single-leg-calf-raise-bw',
};

const json = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const stable = (v: unknown): string => {
  if (v instanceof Timestamp) return JSON.stringify(v.toMillis());
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).filter((k) => (v as Record<string, unknown>)[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join(',')}}`;
  return JSON.stringify(v);
};

const [profile, tplSnap, catSnap, sesSnap] = await Promise.all([
  owner.get(), owner.collection('workoutTemplates').get(), owner.collection('exercises').get(), owner.collection('workoutSessions').get(),
]);
const tplDoc = (id: string) => tplSnap.docs.find((d) => d.id === id);
const sessions = sesSnap.docs.map((d) => toWorkoutSession(d.id, d.data()));

// ── A. catalog ──
for (const id of [EX.pushup, EX.feet, EX.pike, EX.hollow]) {
  if (!catSnap.docs.some((d) => d.id === id)) s.problem(`exercise ${id} is gone`);
  const used = sessions.filter((x) => x.exercises.some((e) => e.exerciseId === id));
  if (used.length) s.problem(`exercise ${id} has ${used.length} logged session(s): its history would not be this template's alone`);
}
const NEW_EX = [
  { id: EX.diamond, doc: { name: 'Close-grip (Diamond) Push-up', muscles: ['triceps', 'chest'] as never[], logStyle: 'weight-reps', effortStandard: 'failure', loadable: true, category: 'compound' } },
  { id: EX.calf, doc: { name: 'Single-leg Calf Raise (bodyweight, step)', muscles: ['calves'] as never[], logStyle: 'weight-reps', effortStandard: 'failure', loadable: true, category: 'isolation' } },
] as const;
for (const e of NEW_EX) {
  const have = catSnap.docs.find((d) => d.id === e.id);
  if (!have) s.set(owner.collection('exercises').doc(e.id), toExerciseDoc(e.doc as never, CODEC, now) as Record<string, unknown>, `exercise ${e.id} "${e.doc.name}" (${e.doc.muscles.join(' · ')})`);
  else if (have.get('name') !== e.doc.name) s.problem(`exercise ${e.id} is "${have.get('name')}"`);
}

// ── B. the template ──
const cluster = (groups: number, labels?: string[]): PlannedSet[] =>
  Array.from({ length: groups }, (_, i) => i + 1).flatMap((g) => {
    const label = labels?.[g - 1];
    return (['activation', 'mini', 'mini'] as const).map((kind) => ({ kind, group: g, ...(label ? { label } : {}) }) as PlannedSet);
  });
const RIR0 = 'RIR 0 — activation to failure, then 2 mini sets after 20 s rest. Bodyweight; reps open.';
const row = (exerciseId: string, name: string, sets: PlannedSet[], cues: string[], extra: Record<string, unknown> = {}) =>
  ({ exerciseId, name, logStyle: 'weight-reps', targetLoad: 0, plannedSets: sets, restAfterSec: 90, cues: [RIR0, ...cues], ...extra }) as unknown as TemplateExercise;
const ROWS: TemplateExercise[] = [
  row(EX.pushup, 'Push-up', cluster(2), ['Shoulder blades pinned back, chest to the floor, stop just short of lockout. If the activation set passes 20 reps, elevate the feet on a chair next time.']),
  row(EX.feet, 'Feet-elevated push-up (feet on chair)', cluster(1), ['Upper chest. Replaces the incline press.']),
  row(EX.pike, 'Pike push-up', cluster(1), ['Hips high, head travels toward the floor between the hands. Replaces the shoulder press.']),
  row(EX.diamond, 'Close-grip (diamond) push-up', cluster(1), ['Hands under the chest, elbows close to the ribs. Replaces the triceps work. Drop to the knees for the mini sets if needed.']),
  row(EX.calf, 'Single-leg calf raise (step, bodyweight)', cluster(2, ['L', 'R']), ['Full stretch at the bottom.', 'Left leg first; one cluster per leg, the right matches the left.'], { sideSwitchSec: 10 }),
  row(EX.hollow, 'Hollow-body extension (no weight)', cluster(2), ['Lower back flat on the floor; the set ends when the back lifts.']),
];
const TPL_NOTES = [
  'Program v2.4 format, bodyweight, for the no-gym week 12/01–12/06: Wed 12/02 and Sat 12/05, each may move a day either way. Every exercise a cluster (activation to failure + 2 minis after 20 s), RIR 0, 90 s between exercises, ~25 min.',
  'Volume credit per session (owner): chest 3.5 clusters (push-up 2, feet-elevated 1, diamond 0.5) · triceps 1.5 (diamond 1, push-ups 0.5) · front/side delt 1 (pike) · calves 1 per leg · abs 2.',
  'Travel + bodyweight: its own exercises, so reps never carry into the gym templates and gym loads never carry into this one; each session compares only with the previous Travel Push Day.',
  'Fewer clusters than planned: close the session as partial — partial, not failed. Skipping it is not a missed session and does not move the rotation.',
].join('\n\n');
const tplData = {
  ...toTemplateDoc({ name: TPL_NAME, notes: TPL_NOTES, restMiniSec: 20, restClusterSec: 90, exercises: ROWS }, CODEC, now),
  templateVersion: 'travel-v1', tags: ['travel', 'bodyweight'], expectedMin: 25,
};
if (tplSnap.docs.some((d) => d.id !== TPL && d.get('name') === TPL_NAME)) s.problem(`another template is already named "${TPL_NAME}"`);
const have = tplDoc(TPL);
if (!have) s.set(owner.collection('workoutTemplates').doc(TPL), tplData, `template ${TPL} "${TPL_NAME}": Push-up ×2 · Feet-elevated ×1 · Pike ×1 · Diamond ×1 · Calf L/R · Hollow-body ×2 (clusters, RIR 0, BW, 90 s, ~25 min, travel-v1, tags travel + bodyweight)`);
else if (have.get('templateVersion') !== 'travel-v1' || have.get('archivedAt') != null) s.problem(`template ${TPL} is not the active travel template this script writes`);

const old = tplDoc(OLD_TPL);
if (old && old.get('archivedAt') == null) {
  if (sessions.some((x) => x.templateId === OLD_TPL)) s.problem(`${OLD_TPL} has logged sessions`);
  else s.update(old, { archivedAt: Timestamp.fromDate(now), updatedAt: Timestamp.fromDate(now) }, `template ${OLD_TPL} "Travel push-ups (optional)" archived — replaced, never done`);
}

// ── C. calendar ──
type Note = { from: string; to: string; label: string; note?: string };
const plan = json(profile.get('homePlan') as Record<string, unknown>);
const notes = plan['notes'] as Note[];
const tpdNote = (from: string, to: string) => `Planned, flexible: any day ${from}–${to} counts; not done is not missed. ~25 min: push-up ×2 · feet-elevated · pike · diamond · single-leg calf L/R · hollow-body ×2, clusters, RIR 0. Fewer clusters = partial, not failed. Train → Templates → ${TPL_NAME}.`;
const WED: Note = { from: '2026-12-01', to: '2026-12-03', label: `Wed 12/02 — ${TPL_NAME}`, note: tpdNote('12/01', '12/03') };
const SAT: Note = { from: '2026-12-04', to: '2026-12-06', label: `Sat 12/05 — ${TPL_NAME}`, note: tpdNote('12/04', '12/06') };
const AROUND: Note = { from: '2026-11-29', to: '2026-11-30', label: 'Sun 11/29 Leg Day · Mon 11/30 early Pull Day', note: 'Sun 11/29: Leg Day, normal loads and effort; the second rotation starts here. Mon 11/30: Pull Day early — tape (waist, neck, chest) and photos first. Then no gym 12/01 → 12/06.' };
const TRIP_1128: Note = { from: '2026-11-28', to: '2026-11-28', label: 'local trip — no gym', note: 'Away part of 11/28. Rest day; nothing is flagged.' };
const TRIP: Note = { from: '2026-12-01', to: '2026-12-06', label: 'local trip — no gym', note: `Away 12/01 → 12/06. No gym; nothing is flagged. ${TPL_NAME} Wed 12/02 and Sat 12/05, each ±1 day. Next gym session: Leg Day Mon 12/07.` };
const D1207: Note = { from: '2026-12-07', to: '2026-12-08', label: 'Mon 12/07 — Leg Day, v2.4 resumes', note: 'Leg Day: legs last trained Sun 11/29 (8 days). Push is covered by the two Travel Push Days. Then Pull, then Push. Next up may offer Push Day: start Leg, then Pull, from Templates. Normal loads and effort.' };
const found = new Set<string>();
const nextNotes = notes.flatMap((n): Note[] => {
  const hit = (key: string, out: Note[]) => (found.add(key), out);
  if (n.label === 'local trip — no gym' && n.from === '2026-11-28') return hit('trip1128', [TRIP_1128]);
  if (n.label === 'Mon 11/30 — Leg Day, normal' || n.label === AROUND.label) return hit('around', [AROUND]);
  if (n.label === 'Wed 12/02 — Travel push-ups (optional)' || n.label === WED.label) return hit('wed', [WED]);
  if (n.label === 'Fri 12/04 — Travel push-ups (optional)' || n.label === SAT.label) return hit('sat', [SAT]);
  if (n.label === 'local trip — no gym' && n.from === '2026-12-01') return hit('trip', [TRIP]);
  if (n.label === 'Mon 12/07 — Pull Day, v2.4 resumes' || n.label === D1207.label) return hit('d1207', [D1207]);
  if (/push-ups \(optional\)/i.test(n.label)) return hit(`drop ${n.label}`, []);
  return [n];
});
for (const k of ['trip1128', 'around', 'wed', 'sat', 'trip', 'd1207']) if (!found.has(k)) s.problem(`calendar: no note found for ${k}`);
for (const n of nextNotes) if (n.label.length > 80 || (n.note?.length ?? 0) > 300) s.problem(`note "${n.label}" is ${n.label.length} / ${n.note?.length} characters (cap 80 / 300)`);
const ci = plan['checkIn'] as Record<string, unknown>;
const review = plan['review'] as Record<string, unknown>;
if (ci?.['date'] !== '2026-11-30') s.problem(`checkIn is on ${ci?.['date']}`);
if (!['2026-11-30', '2026-11-29'].includes(review?.['since'] as string)) s.problem(`review.since is ${review?.['since']}`);
const nextPlan = {
  ...plan, notes: nextNotes,
  checkIn: { ...ci, title: 'Tape + photo check — Mon 11/30, before Pull Day' },
  review: { ...review, since: '2026-11-29' },
};
const sane = homePlanOf({ homePlan: nextPlan });
if ((sane?.notes?.length ?? 0) !== nextNotes.length) s.problem(`homePlanOf keeps ${sane?.notes?.length} of ${nextNotes.length} notes`);
if (sane?.review?.since !== '2026-11-29' || sane?.checkIn?.title !== nextPlan.checkIn.title) s.problem('homePlanOf drops the review or check-in change');
if (stable(nextPlan) !== stable(plan)) s.update(profile, { homePlan: nextPlan }, `profile.homePlan: 11/28 trip note 11/28 only · "${AROUND.label}" · Travel push-ups 12/02 + 12/04 → ${TPL_NAME} 12/01–12/03 + 12/04–12/06 · trip note · "${D1207.label}" · checkIn "before Pull Day" · review.since 11/30 → 11/29 (notes ${notes.length} → ${nextNotes.length})`);

// ── D. guards: what the app will do (read only) ──
const catalog = catSnap.docs.map((d) => ({ id: d.id, muscles: (d.get('muscles') ?? []) as never[] }));
for (const e of NEW_EX) if (!catalog.some((c) => c.id === e.id)) catalog.push({ id: e.id, muscles: e.doc.muscles });
const vol = plannedVolume([{ exercises: ROWS }], catalog).filter((m) => m.direct + m.fractional > 0);
s.note(`(read only) the app's planned credit for one ${TPL_NAME}: ${vol.map((m) => `${m.muscle} ${m.fractional} (${m.direct} direct)`).join(' · ')}`);

const periods = travelPeriodsOf(profile.data() ?? {});
const all: WorkoutTemplate[] = [
  ...tplSnap.docs.filter((d) => ![TPL, OLD_TPL].includes(d.id)).map((d) => toWorkoutTemplate(d.id, d.data())),
  toWorkoutTemplate(TPL, tplData), toWorkoutTemplate(OLD_TPL, { ...(old?.data() ?? {}), archivedAt: Timestamp.fromDate(now) }),
];
const travelIds = new Set(all.filter((t) => String(t.templateVersion ?? '').startsWith('travel')).map((t) => t.id!));
const fake = (id: string, templateId: string, day: string, exerciseId: string): WorkoutSession =>
  ({ id, status: 'completed', date: at(day, '09:00'), templateId, exercises: [{ exerciseId, name: 'x', cues: [], sets: [{ kind: 'activation', reps: 10, weight: 0, done: true }] }] }) as unknown as WorkoutSession;
const created = (id: string) => (tplDoc(id)!.get('createdAt') as Timestamp).toDate();
const sim = [fake('sim-leg', LEG, '2026-11-29', 'eKW1qiIDpvfnSECIxSUn'), fake('sim-pull', PULL, '2026-11-30', 'x'), ...sessions];
const withTravel = [fake('sim-t1', TPL, '2026-12-02', EX.pushup), fake('sim-t2', TPL, '2026-12-05', EX.pushup), ...sim];
const re = (templateId: string, today: string, ss: WorkoutSession[]) => reentryFor({ templateId, today, sessions: ss.filter((x) => x.status === 'completed'), periods, travelTemplateIds: travelIds, templateCreatedAt: created(templateId), boundary: MIDNIGHT });
if (re(LEG, '2026-11-29', sessions) !== null) s.problem('Leg Day on 11/29 would be re-entry');
if (re(PULL, '2026-11-30', [sim[0], ...sessions]) !== null) s.problem('Pull Day on 11/30 would be re-entry');
if (re(LEG, '2026-12-07', withTravel) !== null || re(LEG, '2026-12-07', sim) !== null) s.problem('Leg Day on 12/07 would be re-entry');
const up = (day: string, ss: WorkoutSession[]) => nextTemplateUp(all, ss, at(day, '07:00').getTime(), { today: day, periods, boundary: MIDNIGHT })?.template;
for (const day of ['2026-11-29', '2026-12-02', '2026-12-05', '2026-12-07']) if (travelIds.has(up(day, withTravel)?.id ?? '')) s.problem(`a travel template would be next up on ${day}`);
const legDone = [fake('sim-leg2', LEG, '2026-12-07', 'eKW1qiIDpvfnSECIxSUn'), ...withTravel];
s.note(`(read only) Leg 11/29, Pull 11/30, Leg 12/07 are normal sessions (no re-entry). Next up card: 12/07 → ${up('2026-12-07', withTravel)?.name}; after Leg 12/07 → ${up('2026-12-09', legDone)?.name}. The travel template is never next up at home.`);
s.note('left alone: Leg/Pull/Push structure, loads, cues and notes · weekly targets · the Bolivia volume waiver through 12/06 · targets · steps (not read or written) · stph not opened');

await s.run({
  report: async () => {
    const t = (await owner.collection('workoutTemplates').doc(TPL).get()).data();
    if (t) console.log(`${t['name']} (${t['templateVersion']}, ${t['expectedMin']} min, tags ${JSON.stringify(t['tags'])}): ${(t['exercises'] as TemplateExercise[]).map((r) => `${r.name} ${r.plannedSets.filter((x) => x.kind === 'activation').length}`).join(' | ')}`);
    const o = await owner.collection('workoutTemplates').doc(OLD_TPL).get();
    console.log(`Travel push-ups (optional): archived ${o.get('archivedAt') != null}`);
    const hp = homePlanOf((await owner.get()).data() as { homePlan?: unknown });
    console.log(`notes ${hp?.notes?.length} · checkIn "${hp?.checkIn?.title}" · review since ${hp?.review?.since}`);
    for (const n of hp?.notes?.filter((n) => n.to >= '2026-11-28' && n.from <= '2026-12-08') ?? []) console.log(`  ${n.from}→${n.to} "${n.label}"`);
  },
});
