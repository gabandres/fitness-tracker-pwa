/**
 * READ-ONLY: the progression engine's next call for every row of an account's
 * live (unarchived) templates — exactly what starting each session would seed,
 * through core `sessionCall` (the row's own template lineage first) over the account's completed sessions and the
 * catalog with the profile's dumbbell step (`engineCatalogOf`).
 *
 * Use it to answer "why did it suggest X" or to check a call before and after
 * an engine change, instead of a throwaway dump script.
 *
 *   npx jiti scripts/train-calls.mts <email> [--template <regex>] [--row <regex>] [--raw]
 *     --template  only templates whose name matches
 *     --row       only rows whose exercise name matches
 *     --raw       also print the engine's call before the lifter's load is honoured
 */
import { Timestamp } from 'firebase-admin/firestore';
import { open } from './lib/user-data.mts';
import { engineCatalogOf, engineHistory, recommend, recommendOptionsFor, sessionCall } from '../packages/core/src/index.ts';
import type { TemplateExercise, WorkoutSession } from '../packages/core/src/workout.ts';
import type { CallBasis } from '../packages/core/src/progression-engine.ts';

const [email, ...rest] = process.argv.slice(2);
if (!email) { console.error('usage: train-calls.mts <email> [--template <regex>] [--row <regex>] [--raw]'); process.exit(2); }
const flag = (name: string) => { const i = rest.indexOf(name); return i >= 0 ? rest[i + 1] : undefined; };
const tplRe = flag('--template') ? new RegExp(flag('--template')!, 'i') : null;
const rowRe = flag('--row') ? new RegExp(flag('--row')!, 'i') : null;
const raw = rest.includes('--raw');

/** Firestore Timestamps → Date, everywhere in a document. */
const dates = (v: unknown): unknown => v instanceof Timestamp ? v.toDate()
  : Array.isArray(v) ? v.map(dates)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, dates(x)])) : v;

const s = await open('train-calls');
const user = await s.user(email);
const [profile, tplSnap, sesSnap, exSnap] = await Promise.all([
  user.get(), user.collection('workoutTemplates').get(), user.collection('workoutSessions').get(), user.collection('exercises').get(),
]);
const catalog = engineCatalogOf(exSnap.docs.map((d) => ({ id: d.id, ...(dates(d.data()) as object) })), profile.data() as { dumbbellHalfSteps?: boolean });
const byId = new Map(catalog.map((e) => [e.id, e]));
const completed = sesSnap.docs
  .map((d) => ({ id: d.id, ...(dates(d.data()) as Record<string, unknown>) }) as unknown as WorkoutSession & { timestamp: Date })
  .filter((x) => x.status === 'completed')
  .map((x) => ({ ...x, date: x.timestamp }))
  .sort((a, b) => b.date.getTime() - a.date.getTime());

const day = (d?: Date) => d?.toISOString().slice(0, 10) ?? '—';
/** The call's basis (core `CallBasis`): the read the card's sentence names. */
const basis = (b: CallBasis) => `${day(b.date)}${b.fromTemplate ? ` from ${b.fromTemplate}` : ''} ${b.load ?? '—'} × ${b.reps.join('/')}${b.rir != null ? ` @RIR ${b.rir}` : ''}${b.provenAt ? `; proven ${day(b.provenAt.date)} ${b.provenAt.load} × ${b.provenAt.reps.join('/')}` : ''}`;
const call = (r: { action: string; load?: number; reason?: unknown }) => `${r.action}${r.load != null ? ` ${r.load}` : ''}  ${JSON.stringify(r.reason)}`;
for (const t of tplSnap.docs.map((d) => ({ id: d.id, ...(dates(d.data()) as Record<string, unknown>) })) as unknown as { id: string; name: string; templateVersion?: string; archivedAt?: Date; exercises: TemplateExercise[] }[]) {
  if (t.archivedAt || (tplRe && !tplRe.test(t.name))) continue;
  console.log(`\n== ${t.name} (${t.id}) ${t.templateVersion ?? ''}`);
  for (const row of t.exercises) {
    if (rowRe && !rowRe.test(row.name)) continue;
    const c = sessionCall(row, completed, byId.get(row.exerciseId) as never, undefined, t.id);
    console.log(`  ${row.name.padEnd(36).slice(0, 36)} template ${String(row.targetLoad ?? '—').padStart(5)} → ${call(c.rec)}  (read ${day(c.basedOn)})`);
    if (c.rec.basis) console.log(`      basis: ${basis(c.rec.basis)}`);
    for (const [side, v] of Object.entries(c.sides ?? {})) console.log(`      ${side}: ${call(v!.rec)}  (read ${day(v!.basedOn)})${v!.rec.basis ? `  basis: ${basis(v!.rec.basis)}` : ''}`);
    if (raw) console.log(`      engine before the lifter's load: ${call(recommend(engineHistory(completed, row.exerciseId, row), recommendOptionsFor(row, byId.get(row.exerciseId) as never)))}`);
  }
}
process.exit(0);
