/**
 * Owner data, requested 2026-12-08 (America/Puerto_Rico): the 12/07 and 12/08
 * calf sets were both legs, not single-leg — moved to a both-legs Smith calf
 * raise on the sessions and the three templates; the 12/08 Leg Day note; next
 * loads; the calendar for 12/08–12/14. stph is not opened.
 *
 * What the read found (2026-12-08, sessions, templates, catalog, home plan):
 *   Catalog      `home-smith-calf-raise` "Smith machine calf raise (both legs,
 *                on a step or plate)" already exists (11/29, calves, weight-reps,
 *                failure, isolation, loadable) with NO logged sets (only an
 *                alternative on the 11/30 session's DB row). Not duplicated:
 *                renamed "Smith calf raise (both legs)" + the requested note as
 *                its default cue. Exercises have no archive field: "archive" is
 *                `pickerHidden` (out of the picker, history kept) → set on
 *                `home-single-leg-smith-calf-raise`. Single-leg DB calf raise:
 *                untouched. Each lift has its own exerciseId, so the engine
 *                compares none of them with another.
 *   Sessions     12/07 vs4zC8Dl6nIcqjzhOKfw (Push) and 12/08 fbKwhXgvOCCUlIQHf4xC
 *                (Leg, 44 min): the single-leg Smith row (L 35×22/12/12, R
 *                35×22/12/12 · L 40×20/12/12, R 40×22/12/12) → the both-legs
 *                lift, same sets, groups 1 and 2, labels and side
 *                recommendations dropped. Weekly count (core `clusterCount`): an
 *                L+R pair was 1 calf cluster; two no-side clusters are 2.
 *   12/07 note   the calf sentence replaced (incl. its trailing ", too light",
 *                which the new wording already says).
 *   12/08 note   absent → the requested note.
 *   Templates    calf row on Leg (after the Smith squat), Pull (after the
 *                seated leg curl), Push (B2): → both-legs lift, 1 cluster
 *                (activation + 2 minis), 90 lb, RIR 0; its loadLog starts at 90;
 *                position fields kept. 3 sessions × 1 cluster = 3 a week.
 *   Leg loads    Smith squat: the engine moved it 35 → 40 at 12:35 today → back
 *                to 35 (40 at 14 reps). Incline 25 → 30. Chest press 80 (engine,
 *                12:35), row 45, leg ext 110, leg curl 110, RDL 35, HLR BW:
 *                already. RDL: a cue, no exclusion — one low read flags nothing
 *                (the deload trigger needs two sessions running), so a repeat
 *                next session still counts.
 *   Other        Push incline 25 → 30, chest press 70 → 80 (the 12/07 "stay
 *                until 12" cues replaced). Pull row 45: already.
 *   Calendar     the 12/08–12/14 note → Leg done 12/08 · rest 12/09 · Pull Thu
 *                12/10 · Push Mon 12/14 + tape. checkIn 12/14 kept.
 *   Weight       dailyWeights/2026-12-08 = 151.8 → left.
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-12-08-calf-leg-day.mts [--apply]
 */
import { Timestamp } from 'firebase-admin/firestore';
import type { PlannedSet, SessionExercise, TemplateExercise } from '../packages/core/src/workout.ts';
import { checkInToday, clusterCount, homePlanOf } from '../packages/core/src/index.ts';
import { at, hm, open } from './lib/user-data.mts';

const s = await open('owner-data-2026-12-08-calf-leg-day');
const owner = await s.user('gabrielandresbermudez@gmail.com');
const now = new Date();
const stamp = now.toISOString();

const LEG = 'quxwARQlCnItzpLJgcr4';
const PULL = 'aliWJBD2FND6mU9foLdC';
const PUSH = 'Nx1bxeRuH6bMnGgX7Trv';
const S1207 = 'vs4zC8Dl6nIcqjzhOKfw';
const S1208 = 'fbKwhXgvOCCUlIQHf4xC';
const OLD = 'home-single-leg-smith-calf-raise';
const NEW = 'home-smith-calf-raise';
const NEW_NAME = 'Smith calf raise (both legs)';
const NOTE = 'Step or flat plate under the Smith bar, bar on the upper back, both feet on the edge. Full stretch with a 1-second pause at the bottom. Target 12–15 reps on the activation set; add 20–25 lb per session until it lands there, then add weight at 15.';
const EX = { smith: 'eKW1qiIDpvfnSECIxSUn', rdl: 'vtSvqglnBZdM1f3qOJi4', incline: 'ngF9959fQPGTYUHXpigC', row: 'acs1BlQvTZdL97i5jXJv', chestPress: 'home-seated-chest-press-machine', legExt: 'hXvPQM7Dv6YvScYW7h2l', curl: 'jZWYnikrGcdRG1adHXJ0', hlr: 'jMGQm6C9I6HNNPXPYYLM' };

type Row = TemplateExercise & Record<string, unknown>;
type SRow = SessionExercise & Record<string, unknown>;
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
const WHY = (what: string) => `Owner, 2026-12-08: ${what}`;

// ═══ Catalog ═══
const cat = await owner.collection('exercises').get();
const exNew = cat.docs.find((d) => d.id === NEW);
const exOld = cat.docs.find((d) => d.id === OLD);
const exDb = cat.docs.find((d) => d.id === 'm5E72J63gVXltnQ0zC8f');
if (cat.docs.some((d) => d.id !== NEW && d.get('name') === NEW_NAME)) s.problem(`another exercise is named "${NEW_NAME}"`);
if (!exNew || !/both legs/.test(exNew.get('name')) || stable(exNew.get('muscles')) !== '["calves"]' || exNew.get('logStyle') !== 'weight-reps' || exNew.get('effortStandard') !== 'failure') s.problem(`${NEW} is not the both-legs Smith calf raise that was read`);
else if (exNew.get('name') !== NEW_NAME || stable(exNew.get('defaultCues')) !== stable([NOTE])) s.update(exNew, { name: NEW_NAME, defaultCues: [NOTE] }, `exercise ${NEW}: "${exNew.get('name')}" → "${NEW_NAME}" + default cue (the note) — reused, not duplicated`);
if (!exOld || exOld.get('name') !== 'Single-leg Smith calf raise') s.problem(`${OLD} is not the single-leg Smith calf raise`);
else if (exOld.get('pickerHidden') !== true) s.update(exOld, { pickerHidden: true }, `exercise ${OLD} "Single-leg Smith calf raise" → pickerHidden (archived; history kept)`);
if (!exDb || exDb.get('name') !== 'Single-leg DB calf raise' || exDb.get('pickerHidden')) s.problem('the Single-leg DB calf raise is not as read');

// ═══ Sessions ═══
const reps = (e: SRow | undefined) => e?.sets.map((x) => `${x.label ?? '-'}${x.weight}×${x.reps}`).join(' ');
const sessionCalf = (e: SRow): SRow => {
  const { sideRecommendations: _r, sideSwitchSec: _w, recommendation: _c, ...keep } = e as SRow & { sideRecommendations?: unknown; sideSwitchSec?: unknown };
  return { ...keep, exerciseId: NEW, name: NEW_NAME, cues: ['RIR 0 — to failure', NOTE], sets: e.sets.map(({ label: _l, ...x }) => x) } as SRow;
};
const N1207_FROM = 'Single-leg Smith calf raise first use: 35 × 22 +12 +12 each leg, too light.';
const N1207_TO = 'Smith calf raise (both legs) first use: 35 × 22 +12 +12, two clusters; far too light.';
const N1208 = 'Leg Day done a day early, the day after Push. Smith squat 35 × 13/13 (was 12/12). RDL 35 × 10, 8 (was 11/11); second set dropped. Incline press 25 × 12. Chest-supported row 40 × 14. Chest press machine 70 × 12. Leg extension 110 × 9/10 (new load). Seated leg curl 110 × 10/10 (new load). Hanging leg raise 10.';
if (N1208.length > 500) throw new Error('12/08 note over 500');
const fixSession = async (id: string, tpl: string, mins: number, day: string, want: string, note: (cur: string | undefined) => string | null) => {
  const ses = await owner.collection('workoutSessions').doc(id).get();
  if (!ses.exists || ses.get('templateId') !== tpl || ses.get('status') !== 'completed' || ses.get('durationMin') !== mins || hm((ses.get('timestamp') as Timestamp).toDate()).slice(0, 5) !== day) return s.problem(`session ${id} is not the ${day} session that was read`);
  const exs = json(ses.get('exercises') as SRow[]);
  const i = exs.findIndex((e) => e.exerciseId === OLD || e.exerciseId === NEW);
  if (i < 0) return s.problem(`${day}: no Smith calf row`);
  const was = reps(exs[i]);
  if (exs[i].exerciseId === OLD) {
    if (was !== want) return s.problem(`${day} calf sets are ${was}, expected ${want}`);
    exs[i] = sessionCalf(exs[i]);
  }
  if (clusterCount(exs[i].sets) !== 2) s.problem(`${day}: the both-legs row counts ${clusterCount(exs[i].sets)} clusters, not 2`);
  const patch: Record<string, unknown> = {};
  if (stable(exs) !== stable(ses.get('exercises'))) patch['exercises'] = exs;
  const n = note(ses.get('sessionNote'));
  if (n === null) s.problem(`${day} session note is not as read: ${ses.get('sessionNote')}`);
  else if (n !== ses.get('sessionNote')) patch['sessionNote'] = n;
  if (Object.keys(patch).length) s.update(ses, { ...patch, updatedAt: Timestamp.fromDate(now) }, `session ${id} (${day}): ${[patch['exercises'] && `calf row ${was} → "${NEW_NAME}" ${reps(exs[i])} (2 clusters, no side)`, patch['sessionNote'] && 'session note'].filter(Boolean).join(' · ')}`);
};
await fixSession(S1207, PUSH, 58, '12/07', 'L35×22 L35×12 L35×12 R35×22 R35×12 R35×12', (cur) => (cur?.includes(N1207_TO) ? cur : cur?.includes(N1207_FROM) ? cur.replace(N1207_FROM, N1207_TO) : null));
await fixSession(S1208, LEG, 44, '12/08', 'L40×20 L40×12 L40×12 R40×22 R40×12 R40×12', (cur) => (!cur || cur === N1208 ? N1208 : null));

// ═══ Templates ═══
const ONE: PlannedSet[] = [{ kind: 'activation', group: 1 }, { kind: 'mini', group: 1 }, { kind: 'mini', group: 1 }];
const CALF_CUE = '90 lb from the next session (12/07: 35 × 22 +12 +12 and 12/08: 40 × 20/22 +12 +12, both legs — far too light). Its own history: the single-leg Smith and DB calf raises are not compared.';
const POSITION_CUES = ['Directly after the Smith squat: the bar is already loaded.', 'Block E, 4th: right after the seated leg curl (15 s), before the abs — the app holds 3 per superset, so it runs as the next row.'];
const templateCalf = (old: Row, where: string): Row => {
  if (old.exerciseId === NEW) return old;
  const { alternatives: _a, excludedReads: _x, baseline: _b, loadLog: _l, cues, sideSwitchSec: _w, sideRecommendations: _r, lastModifiedAt: _m, lastModifiedBy: _y, ...keep } = old as Row & { sideSwitchSec?: unknown; sideRecommendations?: unknown };
  return {
    ...keep,
    exerciseId: NEW, name: NEW_NAME, targetLoad: 90, loadUnit: 'lb', logStyle: 'weight-reps',
    progression: { targetReps: 15, incrementLb: 5, holdSessions: 1 },
    plannedSets: ONE,
    cues: ['RIR 0 — to failure', NOTE, CALF_CUE, ...(cues ?? []).filter((c) => POSITION_CUES.includes(c))],
    loadLog: [{ at: stamp, to: 90, by: 'prompt', reason: WHY(`${where}: Single-leg Smith calf raise (55) → Smith calf raise (both legs) at 90, 1 cluster (the 12/07 and 12/08 sets were both legs, far too light)`) }],
  } as Row;
};
const tpls = await owner.collection('workoutTemplates').get();
const editTemplate = (id: string, name: string, fn: (rows: Row[]) => Row[], check: (rows: Row[]) => void, noteLine: string) => {
  const doc = tpls.docs.find((d) => d.id === id);
  if (!doc || doc.get('templateVersion') !== 'v2.4' || doc.get('archivedAt') != null) return s.problem(`${name} is not the active v2.4 template`);
  const rows = json(doc.get('exercises') as Row[]);
  check(rows);
  const out = fn(rows).map((r, i) => (stable(rows[i]) === stable(r) ? rows[i] : { ...r, lastModifiedAt: stamp, lastModifiedBy: 'prompt' } as Row));
  const ids = (rs: Row[]) => rs.map((r) => (r.exerciseId === OLD ? NEW : r.exerciseId)).join();
  if (ids(out) !== ids(rows)) return s.problem(`${name}: rows other than the calf would move`);
  const calf = out.find((r) => r.exerciseId === NEW);
  if (!calf || clusterCount(calf.plannedSets, false) !== 1 || calf.targetLoad !== 90) s.problem(`${name}: the calf row is not 1 cluster at 90`);
  const changed = out.filter((r, i) => r !== rows[i]);
  const notes = String(doc.get('notes') ?? '');
  const nextNotes = notes.includes(noteLine) ? notes : `${notes}\n\n${noteLine}`;
  if (changed.length || nextNotes !== notes) s.update(doc, { exercises: json(out), notes: nextNotes, updatedAt: Timestamp.fromDate(now) }, `${name}: ${changed.map((r) => {
    const was = rows[out.indexOf(r)];
    return was.exerciseId !== r.exerciseId ? `${was.name} ${was.targetLoad} → ${r.name} ${r.targetLoad} (position ${out.indexOf(r) + 1})` : `${r.name}${was.targetLoad !== r.targetLoad ? ` ${was.targetLoad} → ${r.targetLoad}` : ''}${stable(was.cues) !== stable(r.cues) ? ' (cue)' : ''}`;
  }).join(' · ')}${nextNotes !== notes ? ' · + notes line' : ''}`);
};
const load = (rows: Row[], id: string) => rows.find((r) => r.exerciseId === id)?.targetLoad;
const want = (name: string, rows: Row[], list: [string, number[]][]) => {
  for (const [id, ok] of list) if (!ok.includes(load(rows, id) ?? -1)) s.problem(`${name} ${id} is ${load(rows, id)}, expected ${ok.join(' or ')}`);
};
const calfRow = (rows: Row[]) => rows.findIndex((r) => r.exerciseId === OLD || r.exerciseId === NEW);

const SQUAT_FROM = 'SPLIT-CLUSTER RULE: 35 lb until both activations reach 14, then add load (11/29: 35 × 12/12).';
const SQUAT_TO = 'SPLIT-CLUSTER RULE: 35 lb until both activations reach 14, then 40 (12/08: 35 × 13/13).';
const RDL_CUE = '12/08: 35 × 10, 8 (was 11/11), Leg Day a day early, the day after Push — not a regression. Review only if it repeats next session.';
editTemplate(LEG, 'Leg Day', (rows) => rows.map((r): Row => {
  switch (r.exerciseId) {
    case EX.smith: return { ...withLoad(r, 35, WHY('Smith squat 40 → 35: stays 35 until both activations reach 14 (12/08: 35 × 13/13); the engine moved it to 40 at 12:35')), cues: swapCue(r.cues, SQUAT_FROM, SQUAT_TO) } as Row;
    case OLD: return templateCalf(r, 'Leg Day');
    case EX.rdl: return { ...r, cues: addCue(r.cues, RDL_CUE) } as Row;
    case EX.incline: return { ...withLoad(r, 30, WHY('Leg incline 25 → 30 (12/08: 25 × 12)')), cues: addCue(r.cues, '30 lb from the next Leg Day (12/08: 25 × 12).') } as Row;
    default: return r;
  }
}), (rows) => {
  want('Leg Day', rows, [[EX.smith, [40, 35]], [EX.rdl, [35]], [EX.incline, [25, 30]], [EX.row, [45]], [EX.chestPress, [80]], [EX.legExt, [110]], [EX.curl, [110]], [EX.hlr, [0]]]);
  if (rows[rows.findIndex((r) => r.exerciseId === EX.smith) + 1] !== rows[calfRow(rows)]) s.problem('Leg calf row is not directly after the Smith squat');
}, '2026-12-08 - Leg 12/08 (owner): done a day early, the day after Push. Calf: Single-leg Smith calf raise → Smith calf raise (both legs), same place (directly after the Smith squat), 1 cluster, 90 lb, RIR 0; the 12/07 and 12/08 sets were both legs and moved to it. Its own history: the single-leg Smith and DB calf raises are not compared. Next Leg Day: Smith squat 35 (40 at 14 reps) · RDL 35 (12/08 10, 8 is not a regression; review if it repeats) · incline 25 → 30 · row 45 · chest press 80 · leg extension 110 · leg curl 110 · hanging leg raise BW.');

editTemplate(PUSH, 'Push Day', (rows) => rows.map((r): Row => {
  switch (r.exerciseId) {
    case OLD: return templateCalf(r, 'Push Day');
    case EX.incline: return { ...withLoad(r, 30, WHY('Push incline 25 → 30 (Leg 12/08: 25 × 12)')), cues: swapCue(r.cues, 'Stay at 25 until 12 reps (12/07: 25 × 11/11).', '30 lb from Mon 12/14 (Leg 12/08: 25 × 12).') } as Row;
    case EX.chestPress: return { ...withLoad(r, 80, WHY('Push chest press 70 → 80 (Leg 12/08: 70 × 12)')), cues: swapCue(r.cues, 'Stay at 70 until 12 reps (12/07: 70 × 11).', '80 lb from Mon 12/14 (Leg 12/08: 70 × 12).') } as Row;
    default: return r;
  }
}), (rows) => {
  want('Push Day', rows, [[EX.incline, [25, 30]], [EX.chestPress, [70, 80]]]);
  const c = rows[calfRow(rows)];
  if (c?.supersetGroup !== 'B' || c.pairPosition !== 2) s.problem('Push calf row is not B2');
}, '2026-12-08 - (owner): incline 25 → 30 and chest press 70 → 80 for Mon 12/14 (Leg 12/08: 25 × 12, 70 × 12). Calf: Single-leg Smith calf raise → Smith calf raise (both legs), same place (B2), 1 cluster, 90 lb, RIR 0; the 12/07 sets were both legs and moved to it. Its own history: the single-leg Smith and DB calf raises are not compared.');

editTemplate(PULL, 'Pull Day', (rows) => rows.map((r): Row => (r.exerciseId === OLD ? templateCalf(r, 'Pull Day') : r)), (rows) => {
  want('Pull Day', rows, [[EX.row, [45]]]);
  if (rows[calfRow(rows) - 1]?.exerciseId !== EX.curl) s.problem('Pull calf row is not after the seated leg curl');
}, '2026-12-08 - Calf (owner): Single-leg Smith calf raise → Smith calf raise (both legs), same place (after the seated leg curl), 1 cluster, 90 lb, RIR 0. Its own history: the single-leg Smith and DB calf raises are not compared. Chest-supported row 45 as set.');

// ═══ Calendar ═══
type Note = { from: string; to: string; label: string; note?: string };
const profile = await owner.get();
const plan = JSON.parse(JSON.stringify(profile.get('homePlan'))) as Record<string, unknown> & { notes: Note[] };
const WEEK_OLD = 'Wed 12/09 Leg · Fri 12/11 Pull · Mon 12/14 Push + tape';
const WEEK: Note = {
  from: '2026-12-08', to: '2026-12-14', label: 'Tue 12/08 Leg (done) · Wed 12/09 rest · Thu 12/10 Pull · Mon 12/14 Push + tape',
  note: 'Tue 12/08: Leg Day, done a day early (moved from Wed 12/09). Wed 12/09: rest. Thu 12/10: Pull Day. Mon 12/14: Push Day; tape that morning (waist, neck, chest, 3 readings each). Smith calf raise (both legs) 90 lb, 1 cluster per session.',
};
const hit = plan.notes.filter((n) => n.label === WEEK_OLD || n.label === WEEK.label);
if (hit.length !== 1) s.problem(`${hit.length} notes for the week of 12/08`);
const notes = plan.notes.map((n) => (n === hit[0] ? WEEK : n));
const next = { ...plan, notes };
const kept = homePlanOf({ homePlan: next });
if (WEEK.label.length > 80 || WEEK.note!.length > 300 || kept?.notes?.length !== notes.length) s.problem(`homePlanOf keeps ${kept?.notes?.length} of ${notes.length} notes (label ${WEEK.label.length}, note ${WEEK.note!.length})`);
if (checkInToday(kept, '2026-12-13') || checkInToday(kept, '2026-12-14')?.date !== '2026-12-14') s.problem('the tape check-in is not Mon 12/14');
if (stable(next) !== stable(plan)) s.update(profile, { homePlan: next }, `homePlan: "${WEEK_OLD}" → "${WEEK.label}"`);

const w = await owner.collection('dailyWeights').doc('2026-12-08').get();
if (w.get('weight') !== 151.8) s.problem(`dailyWeights/2026-12-08 is ${w.get('weight')}, not 151.8`);
s.note('weekly calves: 1 cluster × Leg, Pull, Push = 3 (core clusterCount; a no-side cluster counts once — the same work as an L+R pair)');
s.note('left alone: weight 151.8 · Single-leg DB calf raise · trainingDays Mon/Wed/Fri (a suggestion; this week runs Tue/Thu/Mon) · template drafts · targets · steps (ADR-0024) · stph not opened');

await s.run({
  report: async () => {
    for (const id of [S1207, S1208]) {
      const d = (await owner.collection('workoutSessions').doc(id).get()).data()!;
      const c = (d['exercises'] as SRow[]).find((e) => /calf/i.test(e.name))!;
      console.log(`\n${hm((d['timestamp'] as Timestamp).toDate())} ${d['templateName']}: "${c.name}" ${reps(c)} = ${clusterCount(c.sets)} clusters\n  note: ${d['sessionNote']}`);
    }
    for (const [id, nm] of [[LEG, 'Leg'], [PULL, 'Pull'], [PUSH, 'Push']] as const) {
      const rs = (await owner.collection('workoutTemplates').doc(id).get()).get('exercises') as Row[];
      console.log(`${nm}: ${rs.map((r) => `${r.name} ${r.targetLoad}${r.exerciseId === NEW ? ` [${clusterCount(r.plannedSets, false)} cluster]` : ''}`).join(' | ')}`);
    }
    for (const id of [NEW, OLD]) { const e = await owner.collection('exercises').doc(id).get(); console.log(`exercise ${id}: "${e.get('name')}" pickerHidden ${e.get('pickerHidden') ?? false}`); }
    const hp = homePlanOf((await owner.get()).data() as { homePlan?: unknown });
    for (const n of hp?.notes?.filter((n) => n.from >= '2026-12-07') ?? []) console.log(`  ${n.from}–${n.to} "${n.label}": ${n.note}`);
  },
});
void at;
