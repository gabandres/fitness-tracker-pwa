/**
 * Owner data, requested 2026-12-18 (America/Puerto_Rico): the 12/12 baseline
 * tape was never logged (only the weigh-in), so it moves to Sat 2026-12-19,
 * morning. No other account is opened.
 *
 * What the read found (2026-12-18): `homePlan.checkIn` dated 2026-12-12,
 * "Baseline tape — Sat 12/12, morning", baseline 11/30 (151.6 lb, waist 31.3,
 * neck 14.5, chest 37), sites waist + neck; no tape logged on or after 12/12.
 * Dated notes: Fri 1/08 checkpoint and tape on 1/22, 2/05, 2/19, 3/05.
 *
 *   PHASE 1 (now): checkIn → 2026-12-19 with the same instructions; the 11/30
 *   baseline stays as the card's fallback reference. The 1/08 note now says waist
 *   is compared against the 12/19 tape (fallback 11/30, 31.3 in) and weight
 *   against the week of 12/7–12/13. The every-2-weeks tape notes are untouched.
 *   PHASE 2 (once a tape with a waist is logged on 12/19 or later): the card's
 *   title and note say it is done, with the logged numbers. Re-run this script
 *   after the tape is logged; before that, phase 2 plans nothing.
 *
 * Notes are capped at 300 chars by core `homePlanOf`; the script refuses longer.
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-12-18-tape-reschedule.mts [--apply]
 */
import { Timestamp } from 'firebase-admin/firestore';
import { at, open } from './lib/user-data.mts';
import { checkInToday, homePlanOf } from '../packages/core/src/home-plan.ts';

const NEW_DATE = '2026-12-19';
const INSTRUCTIONS = 'navel, standing, end of normal exhale, median of 3; log waist + neck';
const TITLE = 'Baseline tape — Sat 12/19, morning';
const NOTE = `Baseline tape: ${INSTRUCTIONS}. Moved from 12/12. The Fri 1/08 checkpoint compares waist against this tape (fallback 11/30, 31.3 in) and the 7-day weight against the week of 12/7–12/13; then tape every 2 weeks: 1/22, 2/05, 2/19, 3/05.`;
const CHECKPOINT_NOTE = 'Checkpoint: 7-day avg weight vs week of 12/7–12/13; waist vs the 12/19 baseline tape (fallback 11/30, 31.3 in). Down ≥1 lb or waist down ≥0.25in = keep. Neither = lean toward the floor.';
const TAPE_DATES = ['2027-01-22', '2027-02-05', '2027-02-19', '2027-03-05'];

const s = await open('owner-data-2026-12-18-tape-reschedule');
const user = await s.user('gabrielandresbermudez@gmail.com');
const snap = await user.get();
const plan = snap.get('homePlan') as Record<string, any> | undefined;
if (!plan?.checkIn) s.problem('profile has no homePlan.checkIn');

const stable = (v: unknown): string => JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x));

// The tape on 12/19 or later (PR day starts 04:00Z).
const tapes = (await user.collection('measurements').where('date', '>=', Timestamp.fromDate(at(NEW_DATE, '00:00'))).orderBy('date', 'desc').get()).docs;
const tape = tapes.find((d) => d.get('waist') != null);

if (plan?.checkIn) {
  const c = plan.checkIn;
  if (!['2026-12-12', NEW_DATE].includes(c.date)) s.problem(`checkIn is dated ${c.date}, expected 2026-12-12 or ${NEW_DATE}`);
  if (c.baseline?.date !== '2026-11-30' || c.baseline?.waistIn !== 31.3) s.problem(`checkIn baseline is ${stable(c.baseline)}, expected 11/30 with waist 31.3`);
  const done = tape
    ? { title: `Baseline tape — done Sat 12/19`, note: `Logged ${NEW_DATE}: waist ${tape.get('waist')} in${tape.get('neck') != null ? `, neck ${tape.get('neck')} in` : ''}. The Fri 1/08 checkpoint compares waist against it, weight against the week of 12/7–12/13; then tape every 2 weeks: 1/22, 2/05, 2/19, 3/05.` }
    : { title: TITLE, note: NOTE };
  const nextCheckIn = { ...c, date: NEW_DATE, ...done, sites: ['waist', 'neck'] };
  if (nextCheckIn.note.length > 300) s.problem(`checkIn note is ${nextCheckIn.note.length} chars; the app keeps 300`);
  if (CHECKPOINT_NOTE.length > 300) s.problem(`1/08 note is ${CHECKPOINT_NOTE.length} chars; the app keeps 300`);

  const notes = (plan.notes ?? []) as Record<string, any>[];
  const cp = notes.filter((n) => n.from === '2027-01-08' && n.to === '2027-01-08');
  if (cp.length !== 1) s.problem(`expected one 1/08 checkpoint note, found ${cp.length}`);
  for (const d of TAPE_DATES) if (!notes.some((n) => n.from === d && /tape/i.test(n.label ?? ''))) s.problem(`tape note for ${d} is missing`);
  const nextNotes = notes.map((n) => (n.from === '2027-01-08' && n.to === '2027-01-08' ? { ...n, note: CHECKPOINT_NOTE } : n));

  const next = { ...plan, checkIn: nextCheckIn, notes: nextNotes };
  const parsed = homePlanOf({ homePlan: next });
  if (parsed?.checkIn?.date !== NEW_DATE || parsed.checkIn.title !== nextCheckIn.title) s.problem('core homePlanOf does not keep the new checkIn');
  if (checkInToday(parsed, NEW_DATE)?.date !== NEW_DATE) s.problem('core checkInToday would not show the card on 12/19');
  if (checkInToday(parsed, '2026-12-18') != null) s.problem('core checkInToday would show the card before 12/19');
  if (Object.keys(next).length > 12) s.problem('homePlan would exceed 12 keys');

  if (stable(next) !== stable(plan)) {
    s.update(snap, { homePlan: next }, tape
      ? `CHECK-IN DONE: "${c.title}" → "${nextCheckIn.title}" (waist ${tape.get('waist')} logged ${tape.id})`
      : `CHECK-IN ${c.date} → ${NEW_DATE} "${TITLE}" (same instructions; baseline 11/30 kept as fallback) · 1/08 note: waist vs 12/19 (fallback 11/30, 31.3 in), weight vs 12/7–12/13`);
  }
}
s.note(tape ? `12/19+ tape found: ${tape.id}` : 'no tape on/after 12/19 yet: phase 2 (mark done) waits for a re-run after it is logged');
s.note('left alone: 1/22, 2/05, 2/19, 3/05 tape notes · other notes · nutrition windows · meals · weigh-ins');

await s.run({
  report: async () => {
    const p = homePlanOf((await user.get()).data());
    const c = p?.checkIn;
    console.log(`checkIn: ${c?.date} "${c?.title}" · sites ${c?.sites?.join('+')} · baseline ${c?.baseline.date} waist ${c?.baseline.waistIn} neck ${c?.baseline.neckIn} weight ${c?.baseline.weightLb}`);
    console.log(`  note: ${c?.note}`);
    for (const n of (p?.notes ?? []).filter((n) => n.from >= '2027-01-01').sort((a, b) => a.from.localeCompare(b.from))) console.log(`${n.from} "${n.label}": ${n.note}`);
  },
});
