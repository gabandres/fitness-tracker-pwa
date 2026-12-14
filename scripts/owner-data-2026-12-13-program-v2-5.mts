/**
 * The owner's Home Program v2.5 (asked 2026-12-13, EFFECTIVE 2026-12-13):
 * volume moved from chest/calves to side delts, rear delts and biceps; the
 * straight blocks supersetted; the squat kept alone (lumbar).
 *
 *   ARCHIVE  v2.4 as it ran (11/20 → 12/11) is kept as three ARCHIVED copies,
 *            `home-{leg,pull,push}-day-v2-4` (core `toTemplateDoc`,
 *            `templateVersion` v2.4, `archivedAt`, tag "Home v2.4"; Train →
 *            Archived restores them in one tap). Nothing is deleted.
 *   v2.5     written IN PLACE on the live Leg / Pull / Push docs (core
 *            `toTemplatePatch`, `templateVersion` v2.5). Why in place, not
 *            three new docs: the Program v2 drafts (`templateDrafts.draftOf`),
 *            the week's planned volume and the deload rotation
 *            (`rotationTemplates` over those draftOf ids) and the home-plan
 *            review all name these three template ids — new docs would fall
 *            out of the weekly plan. The precedent is the same: v2.0 → v2.4
 *            were all edits of these docs. Every session keeps its
 *            `templateId` and its own `templateVersion` ("v2.4"); the next one
 *            started is tagged "v2.5" (core `sessionVersionFor`).
 *   HISTORY  same exercise ids, no new catalog entry, no catalog edit. Each
 *            row is copied from its v2.4 row (cues, alternatives, progression
 *            rule, baseline, excluded reads, load log): the engine reads a
 *            lift's history by exerciseId across templates (core
 *            `engineHistory`), so every history and baseline carries over.
 *            A row whose cluster count goes 1 → 2 (Pull incline curl, Pull
 *            lateral raise, Push one-arm overhead extension) gets the app's
 *            `clusterCountChange` (core `side-tracks.ts`: the engine judges
 *            cluster 1, before and after, so the new cluster 2 cannot read as
 *            a failed session). The Push lateral raise already has one.
 *   LOADS    the owner's start loads (= last logged; the calf raised to 45);
 *            a move is logged on the row's `loadLog` (by: prompt).
 *   RESTS    in the app's fields: restToNextSec → `restAfterSec`,
 *            restBetweenClustersSec → `restClusterSec`, a block's
 *            transitionSec / roundRestSec → its leader's `transitionRestSec` /
 *            `roundRestSec`; the rest after a block = its round rest, on the
 *            row whose cluster runs last (core `supersetFlow`). Mini rest = 10
 *            s on every cluster lift (the template's `restMiniSec`; no row
 *            overrides it).
 *   PLAN     `homePlan.label` → "Home v2.5 — Leg → Pull → Push"; the review
 *            card → v2.5, after 2 full rotations from 12/13 (core
 *            `reviewRotations`). Everything else in the home plan is untouched.
 *
 * DRY RUN unless `--apply`; backed up first; a re-run is a no-op. Touches
 * `users/{owner}` only.
 *
 *   TZ=America/Puerto_Rico npx jiti scripts/owner-data-2026-12-13-program-v2-5.mts [--apply]
 *
 * Auth: ADC (`gcloud auth application-default login`).
 */
import type { DocumentSnapshot } from 'firebase-admin/firestore';
import { Timestamp } from 'firebase-admin/firestore';
import { CODEC, open } from './lib/user-data.mts';
import type { Exercise, PlannedSet, TemplateExercise, WorkoutTemplate } from '../packages/core/src/workout.ts';
import {
  calendarDateKey,
  dumbbellStepLb,
  estimateTemplateDuration,
  homePlanOf,
  MIDNIGHT,
  normalizeSupersets,
  plannedVolume,
  restAfterSetInFlow,
  reviewRotations,
  sessionCall,
  supersetFlow,
  templateRestFor,
  toTemplateDoc,
  toTemplatePatch,
  toWorkoutExercise,
  toWorkoutSession,
  toWorkoutTemplate,
} from '../packages/core/src/index.ts';

const EMAIL = 'gabrielandresbermudez@gmail.com';
const ASKED = '2026-12-13';
const SINCE = '2026-12-13';
const VERSION = 'v2.5';
const FROM = 'v2.4';
const LOAD_REASON = `Program v2.5 (owner, ${ASKED}): start load = last logged`;
const TEMPLATE_NOTE = 'v2.5 (2026-12-13): volume shifted from chest/calves to side delts, rear delts, biceps; straight blocks supersetted. Squat kept alone (lumbar). Review after 2 full rotations.';
const NOTE_LINE = `${SINCE} - Program ${VERSION} (owner, asked ${ASKED}). ${TEMPLATE_NOTE}`;
if (process.env.TZ !== 'America/Puerto_Rico') throw new Error('run with TZ=America/Puerto_Rico');

const LEG = 'quxwARQlCnItzpLJgcr4';
const PULL = 'aliWJBD2FND6mU9foLdC';
const PUSH = 'Nx1bxeRuH6bMnGgX7Trv';
const TPL_IDS = [LEG, PULL, PUSH] as const;
const ARCHIVE_ID: Record<string, string> = { [LEG]: 'home-leg-day-v2-4', [PULL]: 'home-pull-day-v2-4', [PUSH]: 'home-push-day-v2-4' };
const ARCHIVE_TAG = 'Home v2.4';
const HEADER: Record<string, string> = {
  [LEG]: 'Legs + second chest/back exposure + core.',
  [PULL]: 'Back, biceps, rear delts + calves, side delts, legs.',
  [PUSH]: 'Chest, shoulders, triceps + rear delts, core.',
};

const SQUAT = 'eKW1qiIDpvfnSECIxSUn';
const RDL = 'vtSvqglnBZdM1f3qOJi4';
const CALF = 'home-smith-calf-raise';
const INCLINE = 'ngF9959fQPGTYUHXpigC';
const CS_ROW = 'acs1BlQvTZdL97i5jXJv';
const CHEST_PRESS = 'home-seated-chest-press-machine';
const LEG_RAISE = 'jMGQm6C9I6HNNPXPYYLM';
const EXT = 'hXvPQM7Dv6YvScYW7h2l';
const CURL = 'jZWYnikrGcdRG1adHXJ0';
const PULLUP = 'GOGOcWJNC9q9aBmN3ENq';
const HOLLOW = 'home-weighted-hollow-body-ext';
const M_ROW = '9x3b6rmxlxJyWWSMat3w';
const PULLDOWN = 'oxOuktVhb6Ghgg7hGkCk';
const INCLINE_CURL = 'MVC1wLKBkRz7XYyKp79e';
const FLYE = 'v2uqmVt1K4fJd0d6t4De';
const HAMMER = 'LvVitCaOS23MmPTKodlk';
const LATERAL = 'BGyAEJU6i5nN6AjXRU1g';
const FLAT = 'ud6fE363QklE3qXYxLw3';
const SHOULDER = 'He4o7qVWRftiPneaXjiV';
const OH_ONE = 'home-one-arm-oh-db-ext';
const SKULL = 'EyDTWnfO4WrbYDbDkxrk';
const DEFICIT = 'Zqb1sTIfs0olSLeDFlx1';

const RIR_CUE = { 0: 'RIR 0 — to failure', 1: 'RIR 1 — stop 1 rep short', 2: 'RIR 2 — stop 2 reps short' } as const;

/** Cues the spec contradicts (a load, a placement or a rest it replaces):
 *  removed by exact text; the script refuses when one is not stored. */
const CALF_LOAD_CUE = '90 lb from the next session (12/07: 35 × 22 +12 +12 and 12/08: 40 × 20/22 +12 +12, both legs — far too light). Its own history: the single-leg Smith and DB calf raises are not compared.';
const CALF_WEEK_CUE = '2 clusters a session (6 a week across Leg, Pull, Push): calves are a priority.';
const CALF_NEW = [
  '45 lb from 12/13, v2.5 (last logged 40 × 20/22 on 12/08 and 40 × 18 on 12/11). Its own history: the single-leg Smith and DB calf raises are not compared.',
  '2 clusters on Leg and on Pull (4 a week, v2.5): calves are a priority.',
];

type Row = TemplateExercise & Record<string, unknown>;
type Src = readonly [template: string, exercise: string];
interface Spec {
  src: Src;
  /** Superset block letter and order; absent = a straight row. */
  block?: string;
  pos?: 1 | 2 | 3;
  /** Clusters (an L/R row: rounds, L + R in each), or straight working sets. */
  clusters: number;
  straight?: boolean;
  rir: 0 | 1 | 2;
  load: number;
  /** A straight row's rest to the next exercise. */
  restAfter?: number;
  /** Block leader only. */
  transition?: number;
  round?: number;
  dropCues?: string[];
  addCues?: string[];
  alternativesFrom?: Src;
  /** The cluster count goes 1 → n: the app's `clusterCountChange`. */
  countChangeFrom?: number;
  /** Row fields the spec's rests replace. */
  dropFields?: string[];
}

const SPEC: Record<string, Spec[]> = {
  [LEG]: [
    { src: [LEG, SQUAT], clusters: 2, rir: 1, load: 35, restAfter: 90 },
    { src: [LEG, RDL], block: 'A', pos: 1, clusters: 2, straight: true, rir: 2, load: 35, transition: 30, round: 75 },
    { src: [LEG, CALF], block: 'A', pos: 2, clusters: 2, rir: 0, load: 45,
      dropCues: [CALF_LOAD_CUE, CALF_WEEK_CUE, 'Directly after the Smith squat: the bar is already loaded.'], addCues: CALF_NEW },
    { src: [LEG, INCLINE], block: 'B', pos: 1, clusters: 1, rir: 1, load: 25, transition: 30, round: 60, dropCues: ['30 lb from the next Leg Day (12/08: 25 × 12).'] },
    { src: [LEG, CS_ROW], block: 'B', pos: 2, clusters: 1, rir: 1, load: 40 },
    { src: [LEG, CHEST_PRESS], block: 'C', pos: 1, clusters: 1, rir: 0, load: 70, transition: 30, round: 60, alternativesFrom: [PUSH, CHEST_PRESS] },
    { src: [LEG, LEG_RAISE], block: 'C', pos: 2, clusters: 1, rir: 0, load: 0 },
    { src: [LEG, EXT], block: 'D', pos: 1, clusters: 2, rir: 0, load: 110, transition: 30, round: 60 },
    { src: [LEG, CURL], block: 'D', pos: 2, clusters: 2, rir: 0, load: 110 },
  ],
  [PULL]: [
    { src: [PULL, PULLUP], block: 'A', pos: 1, clusters: 1, rir: 1, load: 0, transition: 30, round: 90,
      dropCues: ['Mini-set rest 40-60s (exercise override, timer set to 50s): bodyweight clusters cannot shed load between efforts, so 15-20s rest yields 1-rep minis.'] },
    { src: [PULL, HOLLOW], block: 'A', pos: 2, clusters: 1, rir: 1, load: 5 },
    { src: [PULL, M_ROW], block: 'B', pos: 1, clusters: 2, rir: 1, load: 115, transition: 30, round: 90,
      dropCues: ['Next: 115 lb on cluster 1, 110 lb on cluster 2 (11/30: 110 × 13/11).'] },
    { src: [PULL, CALF], block: 'B', pos: 2, clusters: 2, rir: 0, load: 45,
      dropCues: [CALF_LOAD_CUE, CALF_WEEK_CUE, 'Block E, 4th: right after the seated leg curl (15 s), before the abs — the app holds 3 per superset, so it runs as the next row.'],
      addCues: CALF_NEW, dropFields: ['restClusterSec'] },
    { src: [PULL, PULLDOWN], clusters: 1, rir: 1, load: 95, restAfter: 90 },
    { src: [PULL, INCLINE_CURL], block: 'C', pos: 1, clusters: 2, rir: 0, load: 20, transition: 30, round: 30, countChangeFrom: 1 },
    { src: [PULL, FLYE], block: 'C', pos: 2, clusters: 2, rir: 0, load: 20 },
    { src: [PULL, HAMMER], block: 'C', pos: 3, clusters: 1, rir: 0, load: 25 },
    { src: [PULL, EXT], block: 'D', pos: 1, clusters: 1, rir: 0, load: 110, transition: 15, round: 60 },
    { src: [PULL, LATERAL], block: 'D', pos: 2, clusters: 2, rir: 0, load: 15, countChangeFrom: 1 },
    { src: [PULL, CURL], block: 'D', pos: 3, clusters: 1, rir: 0, load: 110 },
  ],
  [PUSH]: [
    { src: [PUSH, FLAT], block: 'A', pos: 1, clusters: 2, rir: 1, load: 30, transition: 30, round: 30 },
    { src: [PUSH, HOLLOW], block: 'A', pos: 2, clusters: 2, rir: 1, load: 5 },
    { src: [PUSH, INCLINE], block: 'B', pos: 1, clusters: 2, rir: 1, load: 25, transition: 30, round: 30, dropCues: ['30 lb from Mon 12/14 (Leg 12/08: 25 × 12).'] },
    { src: [PULL, FLYE], block: 'B', pos: 2, clusters: 1, rir: 0, load: 20 },
    { src: [PUSH, SHOULDER], clusters: 1, rir: 1, load: 70, restAfter: 60,
      dropCues: ['Activation at 80. Minis at 70 by design. Go to 90/80 when the activation set reaches 12 reps.'] },
    { src: [PUSH, OH_ONE], block: 'C', pos: 1, clusters: 2, rir: 0, load: 15, transition: 30, round: 30, countChangeFrom: 1 },
    { src: [PUSH, LATERAL], block: 'C', pos: 2, clusters: 2, rir: 0, load: 15 },
    { src: [PUSH, SKULL], block: 'C', pos: 3, clusters: 1, rir: 0, load: 15 },
  ],
};

/** Weekly direct clusters the owner expects (one rotation a week). */
const EXPECTED: Record<string, number> = {
  chest: 6, back: 5, quads: 5, hamstrings: 5, calves: 4, sideDelt: 4, rearDelt: 3, biceps: 3, triceps: 3, abs: 4,
};

const REVIEW = {
  title: 'v2.5 review — after 2 rotations',
  body: 'Two full v2.5 rotations are done (from 12/13). Check recovery and the new side-delt, rear-delt and biceps volume against chest and calves. Nothing is changed automatically.',
  since: SINCE,
  afterRotations: 2,
};
const PLAN_LABEL = 'Home v2.5 — Leg → Pull → Push';

// ── read ──
const s = await open('owner-data-2026-12-13-program-v2-5');
const user = await s.user(EMAIL);
const [profileSnap, exSnap, sesSnap, tplSnap] = await Promise.all([
  user.get(), user.collection('exercises').get(), user.collection('workoutSessions').get(), user.collection('workoutTemplates').get(),
]);
const now = new Date();
const stamp = now.toISOString();
const docOf = (id: string) => tplSnap.docs.find((d) => d.id === id);
const catalog: Exercise[] = exSnap.docs.map((d) => toWorkoutExercise(d.id, d.data()));
const catOf = (id: string) => catalog.find((c) => c.id === id);
const dbStep = dumbbellStepLb(profileSnap.get('dumbbellHalfSteps') as boolean | undefined);
const engineCat = (id: string) => { const c = catOf(id); return c ? { ...c, dumbbellStepLb: dbStep } : null; };
const sessions = sesSnap.docs.map((d) => toWorkoutSession(d.id, d.data()));
const completed = sessions.filter((x) => x.status === 'completed').sort((a, b) => b.date.getTime() - a.date.getTime());
const otherTemplatesBefore = tplSnap.docs.filter((d) => !TPL_IDS.includes(d.id as never) && !Object.values(ARCHIVE_ID).includes(d.id)).map((d) => d.id);

// ── helpers ──
const stable = (v: unknown): string => {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).filter((k) => (v as Record<string, unknown>)[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join(',')}}`;
  return JSON.stringify(v);
};
/** A row without the fields every write re-stamps. */
const canon = (r: Row) => {
  const { lastModifiedAt: _a, lastModifiedBy: _b, loadLog, ...x } = r;
  return stable({ ...x, loadLog: (loadLog ?? []).map(({ at: _t, ...e }) => e) });
};
const clusters = (n: number): PlannedSet[] => Array.from({ length: n }, (_, i) => [
  { kind: 'activation' as const, group: i + 1 }, { kind: 'mini' as const, group: i + 1 }, { kind: 'mini' as const, group: i + 1 },
]).flat();
/** An L/R row, L then R in each round — the shape the v2.4 row has. */
const sided = (rounds: number): PlannedSet[] => Array.from({ length: rounds }, () => ['L', 'R'] as const).flat().flatMap((label, i) => [
  { kind: 'activation' as const, group: i + 1, label }, { kind: 'mini' as const, group: i + 1, label }, { kind: 'mini' as const, group: i + 1, label },
]);
const labelled = (r: TemplateExercise) => r.plannedSets.some((p) => p.label === 'L' || p.label === 'R');
/** Clusters per side (an L/R pair counts once), or straight working sets. */
const countOf = (r: TemplateExercise) => {
  const working = r.plannedSets.filter((p) => p.kind === 'working').length;
  if (working) return working;
  const acts = r.plannedSets.filter((p) => p.kind === 'activation').length;
  return labelled(r) ? acts / 2 : acts;
};
const blockOf = (r: TemplateExercise) => (r.supersetGroup ? `${r.supersetGroup}/${r.pairPosition}` : '—');
const shape = (r: TemplateExercise) => {
  const n = countOf(r);
  if (r.plannedSets.some((p) => p.kind === 'working')) return `straight ${n}`;
  return `${n}${labelled(r) ? ' (L+R)' : ''}${r.plannedSets.some((p) => p.kind === 'drop') ? ' +drop' : ''}`;
};
const rirOf = (r: TemplateExercise) => (r.cues ?? [])[0] ?? '?';
const lastLogged = (ex: string) => {
  for (const x of completed) {
    if (!TPL_IDS.includes(x.templateId as never)) continue;
    const e = x.exercises.find((y) => y.exerciseId === ex);
    const acts = e?.sets.filter((t) => (t.kind === 'activation' || t.kind === 'working') && t.reps != null) ?? [];
    if (acts.length) return { day: calendarDateKey(x.date), text: acts.map((t) => `${t.weight ?? 0} × ${t.reps}${t.label ? ` ${t.label}` : ''}`).join(', '), load: acts[0].weight ?? 0 };
  }
  return null;
};

// ── 1. source: the archived v2.4 copy when it exists (a re-run), else the live doc ──
const source = new Map<string, Record<string, unknown>>();
const archiveWrites: { id: string; from: DocumentSnapshot }[] = [];
for (const id of TPL_IDS) {
  const live = docOf(id);
  if (!live) { s.problem(`template ${id} not found`); continue; }
  const arch = docOf(ARCHIVE_ID[id]);
  if (arch) {
    if (arch.get('templateVersion') !== FROM || !arch.get('archivedAt')) s.problem(`${ARCHIVE_ID[id]} exists but is not an archived ${FROM} copy`);
    source.set(id, arch.data()!);
    s.note(`${ARCHIVE_ID[id]} "${arch.get('name')}" already archived — v2.5 is built from it`);
  } else {
    if (live.get('templateVersion') !== FROM) s.problem(`${live.get('name')} is ${live.get('templateVersion')}, not ${FROM}, and no archived ${FROM} copy exists`);
    source.set(id, live.data()!);
    archiveWrites.push({ id, from: live });
  }
}
for (const id of [SQUAT, RDL, CALF, INCLINE, CS_ROW, CHEST_PRESS, LEG_RAISE, EXT, CURL, PULLUP, HOLLOW, M_ROW, PULLDOWN, INCLINE_CURL, FLYE, HAMMER, LATERAL, FLAT, SHOULDER, OH_ONE, SKULL, DEFICIT]) {
  if (!catOf(id)) s.problem(`catalog exercise ${id} missing`);
}
// A home session logged from the effective date on, before v2.5 was written,
// ran the v2.4 loads: the start loads would then be out of date.
const ranSince = completed.filter((x) => calendarDateKey(x.date) >= SINCE && TPL_IDS.includes(x.templateId as never) && x.exercises.length > 0);
const liveVersions = TPL_IDS.map((id) => docOf(id)?.get('templateVersion'));
if (ranSince.some((x) => (x as { templateVersion?: string }).templateVersion !== VERSION) && liveVersions.some((v) => v !== VERSION)) {
  s.problem(`${ranSince.length} home session(s) on/after ${SINCE} ran before v2.5 was written — re-read the loads first`);
}
const templateMiniRest = TPL_IDS.map((id) => source.get(id)?.['restMiniSec']);
if (templateMiniRest.some((v) => v !== 10)) s.problem(`template restMiniSec is not 10 on every day: ${templateMiniRest.join(', ')}`);

const srcRow = ([tpl, ex]: Src): Row | undefined => (source.get(tpl)?.['exercises'] as Row[] | undefined)?.find((r) => r.exerciseId === ex);

// ── 2. build the v2.5 rows ──
const out: string[] = [];
const say = (l = '') => out.push(l);
const built = new Map<string, Row[]>();
for (const id of TPL_IDS) {
  if (!source.has(id)) continue;
  const rows: Row[] = [];
  for (const sp of SPEC[id]) {
    const from = srcRow(sp.src);
    if (!from) { s.problem(`${sp.src[1]} not on the ${FROM} ${sp.src[0]} template`); continue; }
    const r = structuredClone(from) as Row;
    // Rests and block membership come from the spec, not the old row.
    for (const k of ['supersetGroup', 'pairPosition', 'transitionRestSec', 'roundRestSec', 'restAfterSec', 'restAfterMaxSec', ...(sp.dropFields ?? [])]) delete r[k];
    if (sp.block) { r.supersetGroup = sp.block; r.pairPosition = sp.pos; }
    if (sp.transition != null) r.transitionRestSec = sp.transition;
    if (sp.round != null) r.roundRestSec = sp.round;
    if (sp.restAfter != null) r.restAfterSec = sp.restAfter;
    // Mini rest: the template's 10 s, never a row override on a cluster lift.
    if (!sp.straight && r.restMiniSec != null && r.restMiniSec !== 10) s.problem(`${r.name}: row restMiniSec ${r.restMiniSec}`);
    // Sets: kept when the stored shape already has the count, else rebuilt.
    if (sp.straight) {
      if (countOf(r) !== sp.clusters || !r.plannedSets.every((p) => p.kind === 'working')) s.problem(`${r.name}: not ${sp.clusters} straight sets`);
    } else if (countOf(r) !== sp.clusters) {
      if (r.plannedSets.some((p) => p.kind === 'drop' || p.kind === 'working' || p.kind === 'warmup')) s.problem(`${r.name}: cannot rebuild a ${shape(r)} row`);
      r.plannedSets = labelled(r) ? sided(sp.clusters) : clusters(sp.clusters);
    }
    // Effort: the RIR cue leads the list (what the app reads and shows).
    const cues = [...(r.cues ?? [])];
    if (cues[0] !== RIR_CUE[sp.rir]) {
      if (/^RIR \d/.test(cues[0] ?? '')) cues[0] = RIR_CUE[sp.rir]; else cues.unshift(RIR_CUE[sp.rir]);
    }
    for (const c of sp.dropCues ?? []) {
      const i = cues.indexOf(c);
      if (i < 0) s.problem(`${r.name} (${sp.src[0] === LEG ? 'Leg' : sp.src[0] === PULL ? 'Pull' : 'Push'}): cue to remove is not stored: "${c.slice(0, 60)}…"`);
      else cues.splice(i, 1);
    }
    for (const c of sp.addCues ?? []) if (!cues.includes(c)) cues.push(c);
    r.cues = cues;
    if (sp.alternativesFrom) {
      const alts = srcRow(sp.alternativesFrom)?.alternatives;
      if (!alts?.some((a) => a.exerciseId === DEFICIT)) s.problem(`${r.name}: no Deficit Push-up alternative on the source row`);
      else r.alternatives = [...(r.alternatives ?? []).filter((a) => !alts.some((b) => b.exerciseId === a.exerciseId)), ...structuredClone(alts)];
    }
    if (sp.countChangeFrom != null && !r.clusterCountChange) r.clusterCountChange = { from: sp.countChangeFrom, to: sp.clusters, since: SINCE };
    if (r.targetLoad !== sp.load) {
      const last = lastLogged(r.exerciseId);
      r.loadLog = [...(r.loadLog ?? []), { at: stamp, from: r.targetLoad, to: sp.load, by: 'prompt', reason: `${LOAD_REASON}${last ? ` (${last.text} on ${last.day})` : ''}${r.exerciseId === CALF ? ', raised to 45' : ''}` }] as Row['loadLog'];
      r.targetLoad = sp.load;
    }
    rows.push(r);
  }
  // The rest after a block = its round rest, on the row whose unit runs last.
  const flow = supersetFlow(rows.map((r) => ({ ...r, sets: r.plannedSets })));
  for (const g of new Set(rows.flatMap((r) => (r.supersetGroup ? [r.supersetGroup] : [])))) {
    const leader = rows.find((r) => r.supersetGroup === g && r.pairPosition === 1)!;
    const lastStep = flow.filter((x) => x.group === g).at(-1)!;
    rows[lastStep.exerciseIndex].restAfterSec = leader.roundRestSec;
  }
  const norm = normalizeSupersets(rows, { keepLetters: true }) as Row[];
  if (stable(norm) !== stable(rows)) s.problem(`${source.get(id)!['name']}: core normalizeSupersets changes the blocks — the spec is not a valid superset layout`);
  // Unchanged rows keep their stamps; changed ones are stamped now.
  const before = source.get(id)!['exercises'] as Row[];
  built.set(id, rows.map((r) => {
    const o = before.find((x) => x.exerciseId === r.exerciseId);
    const { lastModifiedAt: _a, lastModifiedBy: _b, ...x } = r;
    const oo = o ? (({ lastModifiedAt: _c, lastModifiedBy: _d, ...y }) => y)(o) : null;
    return oo && stable(oo) === stable(x) ? r : ({ ...x, lastModifiedAt: stamp, lastModifiedBy: 'prompt' } as Row);
  }));
}

// ── 3. plan the writes ──
const archiveName = (id: string) => `${docOf(id)!.get('name')} ${FROM}`;
for (const { id, from } of archiveWrites) {
  const d = from.data()!;
  // Word for word: the name and tag say what it is. Push's were already over
  // the rules' 10,000 on the live doc; the copy keeps them whole, so an app
  // restore of it is refused until they are trimmed (said in the report).
  const notes = (d['notes'] as string | undefined) ?? '';
  if (notes.length > 10000) s.note(`${ARCHIVE_ID[id]}: notes ${notes.length} chars, over the rules' 10,000 as they already were on the live doc — kept whole; an in-app restore of this copy is refused until trimmed`);
  const doc = {
    ...toTemplateDoc({ name: archiveName(id), notes, restMiniSec: d['restMiniSec'] as number, restClusterSec: d['restClusterSec'] as number, exercises: d['exercises'] as TemplateExercise[] }, CODEC, now),
    templateVersion: FROM,
    archivedAt: Timestamp.fromDate(now),
    tags: [ARCHIVE_TAG],
    ...(typeof d['expectedMin'] === 'number' ? { expectedMin: d['expectedMin'] } : {}),
  };
  // The rows are the stored v2.4 rows as read: plain values, nothing undefined.
  s.set(user.collection('workoutTemplates').doc(ARCHIVE_ID[id]), doc,
    `ARCHIVE ${d['name']} ${FROM} → workoutTemplates/${ARCHIVE_ID[id]} "${archiveName(id)}" (archivedAt now, tag "${ARCHIVE_TAG}", ${(d['exercises'] as unknown[]).length} rows, notes ${notes.length} chars)`);
}
for (const id of TPL_IDS) {
  const live = docOf(id);
  const rows = built.get(id);
  if (!live || !rows) continue;
  // The notes start over: v1 → v2.4's dated lines (Push's 11,449 chars were
  // already over the rules' 10,000, so every app save of Push was refused)
  // live on the archived copy, word for word.
  const n = rows.reduce((a, r) => a + (r.plannedSets.some((p) => p.kind === 'working') ? 0 : countOf(r)), 0);
  const straight = rows.reduce((a, r) => a + r.plannedSets.filter((p) => p.kind === 'working').length, 0);
  const notes = [
    `${HEADER[id]} ${rows.length} exercises · ${n} myo-rep clusters${straight ? ` + ${straight} straight sets` : ''}. Cluster = activation + 2 minis, 10 s between minis.`,
    '',
    NOTE_LINE.replace('{archive}', archiveName(id)),
    `Earlier notes (v1 → v2.4, through 2026-12-11) are on the archived template "${archiveName(id)}".`,
  ].join('\n');
  if (notes.length > 10000) s.problem(`${live.get('name')}: notes would be ${notes.length} chars, over the rules' 10,000`);
  const liveRows = (live.get('exercises') as Row[]) ?? [];
  const same = live.get('templateVersion') === VERSION && live.get('notes') === notes
    && liveRows.length === rows.length && rows.every((r, i) => canon(r) === canon(liveRows[i]));
  if (same) { s.note(`${live.get('name')} is already ${VERSION} as specified`); continue; }
  const patch = {
    ...toTemplatePatch({
      name: live.get('name'), notes, restMiniSec: live.get('restMiniSec'), restClusterSec: live.get('restClusterSec'),
      exercises: JSON.parse(JSON.stringify(rows)), ...(live.get('seedKey') ? { seedKey: live.get('seedKey') } : {}),
    }, CODEC, now),
    templateVersion: VERSION,
  };
  s.update(live, patch, `UPDATE ${live.get('name')} (${id}): ${live.get('templateVersion')} → ${VERSION}, ${rows.length} rows (was ${liveRows.length}), notes restarted (${notes.length} chars; v1 → v2.4 notes on the archive)`);
}

// The home plan: label and review only (core `homePlanOf` sanitises; it must keep both).
const rawPlan = profileSnap.get('homePlan') as Record<string, unknown> | undefined;
if (!rawPlan) s.problem('profile has no homePlan');
else {
  const review = { ...REVIEW, templateIds: [...TPL_IDS] };
  const nextPlan = { ...rawPlan, label: PLAN_LABEL, review };
  const parsed = homePlanOf({ homePlan: nextPlan });
  if (parsed?.label !== PLAN_LABEL || stable(parsed?.review) !== stable(review)) s.problem('core homePlanOf does not keep the new label/review as written');
  if (stable({ label: rawPlan['label'], review: rawPlan['review'] }) !== stable({ label: PLAN_LABEL, review })) {
    s.update(profileSnap, { homePlan: nextPlan }, `HOME PLAN label "${rawPlan['label']}" → "${PLAN_LABEL}"; review "${(rawPlan['review'] as { title?: string } | undefined)?.title}" (since ${(rawPlan['review'] as { since?: string } | undefined)?.since}) → "${REVIEW.title}" since ${SINCE}, after ${REVIEW.afterRotations} rotations`);
  } else s.note('home plan label and review are already v2.5');
  const rot = reviewRotations({ ...review }, completed, MIDNIGHT);
  s.note(`review guard (core reviewRotations): ${rot} of ${REVIEW.afterRotations} v2.5 rotations done today — the card stays hidden until Leg, Pull and Push have each run twice from ${SINCE}`);
}
for (const id of otherTemplatesBefore) s.note(`left alone: template ${id} "${docOf(id)!.get('name')}"${docOf(id)!.get('archivedAt') ? ' (archived)' : ''}`);
s.note('left alone: every workout session (templateId and templateVersion unchanged), the exercise catalog, the Program v2 drafts, the rest of the home plan');

// ── 4. read-out of what will be stored ──
const after: WorkoutTemplate[] = TPL_IDS.filter((id) => built.has(id)).map((id) => toWorkoutTemplate(id, { ...source.get(id)!, exercises: built.get(id)!, templateVersion: VERSION }));
const beforeTpl: WorkoutTemplate[] = TPL_IDS.filter((id) => source.has(id)).map((id) => toWorkoutTemplate(id, source.get(id)!));
const musclesOf = (id: string) => catOf(id)?.muscles;
for (const t of after) {
  const old = beforeTpl.find((b) => b.id === t.id)!;
  say(`\n${t.name} ${VERSION} (${t.id}) — mini rest ${t.restMiniSec} s, default between clusters ${t.restClusterSec} s`);
  say('  pos block exercise                                   clusters     effort                         load  rests');
  t.exercises.forEach((r, i) => {
    const rests = [
      r.restClusterSec != null ? `between clusters ${r.restClusterSec}` : '',
      r.transitionRestSec != null ? `transition ${r.transitionRestSec}` : '',
      r.roundRestSec != null ? `round ${r.roundRestSec}` : '',
      r.restAfterSec != null ? `after ${r.restAfterSec}` : '',
      r.minClusterRestSec != null ? `own-cluster floor ${r.minClusterRestSec}` : '',
      r.sideSwitchSec != null ? `L→R ${r.sideSwitchSec}` : '',
      r.restMiniSec != null ? `between sets ${r.restMiniSec}` : '',
    ].filter(Boolean).join(', ');
    const o = old.exercises.find((x) => x.exerciseId === r.exerciseId);
    const d: string[] = [];
    if (!o) d.push('NEW on this day');
    else {
      if (old.exercises.indexOf(o) !== i) d.push(`pos ${old.exercises.indexOf(o) + 1}→${i + 1}`);
      if (blockOf(o) !== blockOf(r)) d.push(`block ${blockOf(o)}→${blockOf(r)}`);
      if (shape(o) !== shape(r)) d.push(`${shape(o)}→${shape(r)}`);
      if (o.targetLoad !== r.targetLoad) d.push(`load ${o.targetLoad}→${r.targetLoad}`);
    }
    say(`  ${String(i + 1).padStart(3)} ${blockOf(r).padEnd(5)} ${r.name.padEnd(42)} ${shape(r).padEnd(12)} ${rirOf(r).padEnd(26)} ${String(r.targetLoad === 0 ? 'BW' : r.targetLoad).padStart(5)}  ${rests}${d.length ? `   ← ${d.join('; ')}` : ''}`);
    if (r.clusterCountChange) say(`        clusterCountChange ${stable(r.clusterCountChange)} · baseline ${r.baseline ? `${r.baseline.since} "${r.baseline.reason}"` : '—'}`);
    if (r.alternatives?.length) say(`        alternatives: ${r.alternatives.map((a) => `${a.name}${a.note ? ` (${a.note})` : ''}`).join('; ')}`);
  });
  const gone = old.exercises.filter((o) => !t.exercises.some((r) => r.exerciseId === o.exerciseId));
  if (gone.length) say(`  removed from this day: ${gone.map((r) => r.name).join(', ')} (catalog and history kept)`);
  const flowRows = t.exercises.map((e) => ({ ...e, sets: e.plannedSets }));
  const restFor = templateRestFor(t);
  const flow = supersetFlow(flowRows);
  say('  performed order (core supersetFlow) → rest after each cluster:');
  say(`    ${flow.map((x, k) => {
    const rr = restAfterSetInFlow(flowRows, x.exerciseIndex, x.setIndices[x.setIndices.length - 1], restFor);
    const side = t.exercises[x.exerciseIndex].plannedSets[x.setIndices[0]]?.label;
    return `${x.label ?? ''} ${t.exercises[x.exerciseIndex].name.split(' (')[0]}${side ? ` ${side}` : ''} c${x.unit + 1} →${k < flow.length - 1 ? ` ${rr.seconds}s` : ' end'}`;
  }).join(' · ')}`);
  const eb = estimateTemplateDuration(old, musclesOf);
  const ea = estimateTemplateDuration(t, musclesOf);
  say(`  app estimate ${eb.minutes} → ${ea.minutes} min (stated expectedMin ${(docOf(t.id!)?.get('expectedMin') as number | undefined) ?? '—'}, untouched)`);
}

say('\nStart loads vs last logged (home sessions):');
for (const id of TPL_IDS) for (const sp of SPEC[id]) {
  const last = lastLogged(sp.src[1]);
  const name = catOf(sp.src[1])?.name ?? sp.src[1];
  if (!last || last.load !== sp.load) say(`  ${id === LEG ? 'Leg ' : id === PULL ? 'Pull' : 'Push'} ${name.padEnd(42)} start ${sp.load} · last logged ${last ? `${last.text} (${last.day})` : '—'}${last && last.load !== sp.load ? '  ← differs' : ''}`);
}

say('\nEngine — next call on every row with the v2.5 layout (core sessionCall):');
for (const t of after) for (const r of t.exercises) {
  const call = sessionCall(r, completed, engineCat(r.exerciseId));
  const calls = call.sides ? Object.entries(call.sides).map(([sd, c]) => ({ sd, ...c! })) : [{ sd: '', ...call }];
  say(`  ${t.name.padEnd(9)} ${r.name.padEnd(42)} ${calls.map(({ sd, rec, basedOn }) => `${sd ? `${sd} ` : ''}${rec.action} ${rec.load ?? '—'}${basedOn ? ` (from ${calendarDateKey(basedOn)})` : ''}`).join(' / ')}`);
}

say('\nWeekly direct clusters — one rotation a week (core plannedVolume; an L/R pair is one cluster, a straight set is one):');
const vb = new Map(plannedVolume(beforeTpl, catalog).map((m) => [m.muscle, m]));
const va = new Map(plannedVolume(after, catalog).map((m) => [m.muscle, m]));
let volumeOk = true;
for (const m of Object.keys(EXPECTED)) {
  const a = va.get(m as never); const b = vb.get(m as never);
  const ok = a?.direct === EXPECTED[m];
  if (!ok) volumeOk = false;
  say(`  ${m.padEnd(11)} v2.4 ${String(b?.direct ?? '—').padStart(2)} → v2.5 ${String(a?.direct ?? '—').padStart(2)}  expected ${EXPECTED[m]}  ${ok ? 'OK' : 'MISMATCH'}   (fractional ${b?.fractional ?? '—'} → ${a?.fractional ?? '—'})`);
}
for (const [m, a] of va) if (!(m in EXPECTED) && a.direct > 0) say(`  ${String(m).padEnd(11)} v2.4 ${String(vb.get(m)?.direct ?? 0).padStart(2)} → v2.5 ${String(a.direct).padStart(2)}  (not in the owner's list)`);
if (!volumeOk) s.problem('planned weekly volume does not match the owner\'s expected numbers — see the table');

console.log(out.join('\n'));
await s.run({
  report: async () => {
    const check = await user.collection('workoutTemplates').get();
    for (const id of TPL_IDS) {
      const t = toWorkoutTemplate(id, check.docs.find((d) => d.id === id)!.data());
      console.log(`  ${t.name} [${t.templateVersion}]: ${t.exercises.map((r) => `${blockOf(r)} ${r.name} ${shape(r)}@${r.targetLoad}`).join(' · ')}`);
      const a = check.docs.find((d) => d.id === ARCHIVE_ID[id]);
      console.log(`    archive ${ARCHIVE_ID[id]}: ${a ? `"${a.get('name')}" [${a.get('templateVersion')}] archivedAt ${a.get('archivedAt')?.toDate().toISOString()} · ${(a.get('exercises') as unknown[]).length} rows` : 'MISSING'}`);
    }
    const p = homePlanOf((await user.get()).data());
    console.log(`  home plan: "${p?.label}" · review "${p?.review?.title}" since ${p?.review?.since} after ${p?.review?.afterRotations}`);
  },
});
