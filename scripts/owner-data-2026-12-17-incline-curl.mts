/**
 * Owner data, requested 2026-12-17 (America/Puerto_Rico): Pull Day v2.5,
 * block C, Incline DB Curl 45° only — elbow tendon load management.
 *
 *   Load      20 → 15 lb. No planned set carries its own weight, so both
 *             clusters open at `targetLoad`.
 *   Reason    the owner's text, in the `loadLog` entry and as the `baseline`
 *             note: the note is what the app prints on the suggestion. A load
 *             change alone would say "You set 15 … the last session said 20".
 *   Baseline  since 2026-12-18: the 12/17 session (20 × 11, then 15 × 13) was
 *             done before this change. Reads at 20 are then not compared, so
 *             15 is not a regression. No drop-back floor: never below 15. The
 *             marker it replaces (2026-10-16, v2.1) is kept in `systemNotes`.
 *   RIR       target 1–2 on the activation. The target is a catalog field
 *             with one number; `rir1` accepts 1 and 2 and warns at 0. Pull Day
 *             is the only live template with this lift. Minis: RIR 0, as now.
 *   Cue       the owner's text first; "RIR 0 — to failure" becomes the new
 *             target; the other two cues stay.
 *
 * Every other row is compared before and after. Dry run unless `--apply`; a
 * re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-12-17-incline-curl.mts [--apply]
 */
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { open } from './lib/user-data.mts';
import { engineCatalogOf, seededLoad, sessionCall } from '../packages/core/src/index.ts';
import type { TemplateExercise, WorkoutSession } from '../packages/core/src/workout.ts';

const PULL = 'aliWJBD2FND6mU9foLdC';
const CURL = 'MVC1wLKBkRz7XYyKp79e';
const LOAD = 15;
const SINCE = '2026-12-18';
const REASON = '15 lb: elbow tendon load management (started 2026-12-17)';
const CUE = 'Elbow tendon: 3 s lowering, wrists straight. Return to 20 lb after 2–3 sessions with no burn.';
const OLD_RIR = 'RIR 0 — to failure';
const RIR = 'RIR 1–2 on the activation; minis RIR 0, as before.';
const OLD_BASELINE = 'Baseline 2026-10-16 ("context changed: v2.1", drop back to 15 under 7 reps) replaced 2026-12-17 by the elbow tendon baseline.';

const dates = (v: unknown): unknown => v instanceof Timestamp ? v.toDate()
  : Array.isArray(v) ? v.map(dates)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, dates(x)])) : v;
const copy = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

const s = await open('owner-data-2026-12-17-incline-curl');
const user = await s.user('gabrielandresbermudez@gmail.com');
const tplRef = user.collection('workoutTemplates').doc(PULL);
const catRef = user.collection('exercises').doc(CURL);
const [profile, tpl, cat, tpls, sesSnap] = await Promise.all([
  user.get(), tplRef.get(), catRef.get(), user.collection('workoutTemplates').get(), user.collection('workoutSessions').get(),
]);

const stored = tpl.get('exercises') as TemplateExercise[];
const i = stored.findIndex((r) => r.exerciseId === CURL);
const was = stored[i];
if (tpl.get('name') !== 'Pull Day' || tpl.get('templateVersion') !== 'v2.5' || tpl.get('archivedAt')) s.problem('template is not the live Pull Day v2.5');
if (!was || was.supersetGroup !== 'C') throw new Error('no Incline DB Curl row in block C');
if (was.plannedSets.filter((p) => p.kind === 'activation').length !== 2 || was.plannedSets.some((p) => p.weight != null)) s.problem('the row is not 2 clusters at the row load');
const elsewhere = tpls.docs.filter((d) => d.id !== PULL && !d.get('archivedAt') && (d.get('exercises') ?? []).some((r: TemplateExercise) => r.exerciseId === CURL));
if (elsewhere.length) s.problem(`the lift is also on ${elsewhere.map((d) => d.get('name')).join(', ')}: its RIR target is shared`);

const now = new Date();
const done = was.targetLoad === LOAD && was.baseline?.since === SINCE && was.baseline.reason === REASON
  && was.cues?.[0] === CUE && was.cues.includes(RIR) && was.loadLog?.at(-1)?.reason === REASON;
const row: TemplateExercise = copy(was);
if (!done) {
  if (was.targetLoad !== 20) s.problem(`load is ${was.targetLoad}, not the 20 read earlier`);
  if (was.baseline?.since !== '2026-10-16') s.problem(`baseline since ${was.baseline?.since}, not 2026-10-16`);
  if (!was.cues?.includes(OLD_RIR)) s.problem(`no cue "${OLD_RIR}"`);
  const at = now.toISOString();
  row.targetLoad = LOAD;
  row.loadLog = [...(was.loadLog ?? []), { at, from: was.targetLoad, to: LOAD, by: 'prompt', reason: REASON }];
  row.baseline = { since: SINCE, reason: REASON };
  row.cues = [CUE, ...(was.cues ?? []).map((c) => (c === OLD_RIR ? RIR : c))];
  row.systemNotes = [...(was.systemNotes ?? []), OLD_BASELINE];
  row.lastModifiedAt = at;
  row.lastModifiedBy = 'prompt';
  const rows = copy(stored);
  rows[i] = row;
  if (JSON.stringify(rows.filter((_, k) => k !== i)) !== JSON.stringify(stored.filter((_, k) => k !== i))) s.problem('another row would change');
  s.update(tpl, { exercises: rows, updatedAt: FieldValue.serverTimestamp() },
    `UPDATE Pull Day, ${row.name}: load 20 → ${LOAD} · baseline since ${SINCE} "${REASON}" · cues ${JSON.stringify(row.cues)}`);
}
const std = cat.get('effortStandard');
if (std !== 'rir1') {
  if (std !== 'failure') s.problem(`effort standard is ${std}, not failure`);
  s.update(cat, { effortStandard: 'rir1' }, `UPDATE exercise ${cat.get('name')}: effort standard ${std} → rir1 (activation target RIR 1; 2 also accepted)`);
}

// What the app will say: the real history, then sessions at 15 simulated on it.
const entry = engineCatalogOf([{ id: CURL, ...(dates(cat.data()) as object), effortStandard: 'rir1' }] as never, profile.data() as { dumbbellHalfSteps?: boolean })[0];
const completed = sesSnap.docs
  .map((d) => ({ id: d.id, ...(dates(d.data()) as Record<string, unknown>) }) as unknown as WorkoutSession & { timestamp: Date })
  .filter((x) => x.status === 'completed').map((x) => ({ ...x, date: x.timestamp }))
  .sort((a, b) => b.date.getTime() - a.date.getTime());
const call = (sessions: readonly WorkoutSession[]) => {
  const { rec } = sessionCall(row, sessions, entry as never, undefined, PULL);
  return { load: seededLoad(rec, row.targetLoad), text: `${rec.action} ${JSON.stringify(rec.reason)}${rec.targetReps ? ` target ${rec.targetReps}` : ''}`, reason: rec.reason as { kind: string; note?: string } };
};
if (!completed.some((x) => x.date >= new Date(`${SINCE}T04:00:00Z`) && x.exercises.some((e) => e.exerciseId === CURL))) {
  const next = call(completed);
  s.note(`next session opens at ${next.load}: ${next.text}`);
  if (next.load !== LOAD || next.reason.kind !== 'baseline-pending' || next.reason.note !== REASON) s.problem('the next call is not 15 lb with the requested reason');
  for (const reps of [13, 15]) {
    let sim: WorkoutSession[] = [...completed];
    for (let n = 1; n <= 3; n++) {
      const date = new Date(Date.UTC(2026, 11, 17 + n * 5, 12));
      const sets = [1, 2].flatMap((group) => [
        { kind: 'activation', group, weight: LOAD, reps, rir: 1, done: true },
        { kind: 'mini', group, weight: LOAD, reps: 4, rir: 0, done: true }, { kind: 'mini', group, weight: LOAD, reps: 4, rir: 0, done: true },
      ]);
      sim = [{ id: `sim${n}`, templateId: PULL, templateName: 'Pull Day', status: 'completed', date, timestamp: date, exercises: [{ exerciseId: CURL, name: row.name, logStyle: 'weight-reps', sets }] } as unknown as WorkoutSession, ...sim];
      const c = call(sim);
      s.note(`simulated: after ${n} session(s) at 15 × ${reps} @RIR 1 → ${c.load}: ${c.text}`);
      if (n === 1 && c.load !== LOAD) s.problem('the call after one session at 15 is not 15');
    }
  }
}

await s.run({
  report: async () => {
    const [t, c] = await Promise.all([tplRef.get(), catRef.get()]);
    const r = (t.get('exercises') as TemplateExercise[]).find((x) => x.exerciseId === CURL)!;
    console.log(JSON.stringify({ template: `${t.get('name')} ${t.get('templateVersion')}`, ...r, loadLog: r.loadLog?.slice(-1), effortStandard: c.get('effortStandard') }, null, 1));
  },
});
