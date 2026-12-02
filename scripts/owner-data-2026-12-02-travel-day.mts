/**
 * Owner data, requested 2026-12-02 (America/Puerto_Rico): 12/02 of the no-gym
 * week — four meals (two estimated), closed; the day note; 12/03–12/06 marked
 * untracked. stph is not opened.
 *
 * What the read found (2026-12-02, `scripts/user-state.mts --plan` + core):
 *   12/02 rows   none → 08:00 shake 413/63, 12:00 lunch 1,320/41 and 16:15
 *                snack 450/23 (both "Estimated."), 19:00 Oikos bowl 257/31.
 *                The rows add to 2,440/158, not the 2,442 in the request: each
 *                row is its itemized sum (210+107+36+60 · 700+70+100+100+350 ·
 *                260+100+70+20 · 107+90+60), so the rows stand and the day
 *                reads 2,440. Closed (complete: true).
 *   12/01        already complete: true at 2,132/126 (the 00:05 --close run)
 *                → checked, not written.
 *   Day note     calendar at its 20-note cap: the two adjacent notes "Thu 11/26
 *                — low-sodium day" + "Fri 11/27 — rest; scale still carrying
 *                water" become one, all text kept; the 12/02 note takes the slot.
 *   Untracked    12/03–12/06 → dailyLogged complete: false ("no, I missed
 *                things"). Core `isCompleteDay` then keeps each of those days out
 *                of the measured maintenance fit and the pace balance whatever
 *                is logged (unset would let a partial day ≥ 1,000 kcal in). An
 *                empty day is never a zero there: intake averages skip 0 kcal.
 *                A day he does log in full can be flipped to "Yes" on Today.
 *   Not reachable from data (reported, not written):
 *     · Trends' weekly average (`computeWeeklyInsights`) skips empty days but
 *       counts a partial day as logged; it does not read the flag.
 *     · Reminders are device-local (`planReminders`): the +3-day lapsed nudge
 *       (12/05 18:00 if nothing is logged after 12/02), streak-at-risk and meal
 *       reminders can fire; the weigh-in nudge first fires Mon 12/07 (7 days
 *       after 11/30, WEIGH_IN_MIN_DAYS). Off switch: Settings → reminders.
 *     · The logging streak shows 0 while two days in a row are empty; the
 *       freeze (≤ 7 days, on for everyone in v1) bridges the gap once 12/07 is
 *       logged.
 *   12/07        checkIn (weigh-in + tape + photos) and "Leg Day, v2.4
 *                resumes" note → checked. weightQuietUntil 2026-12-10 kept.
 *   Steps        not read or written (ADR-0024).
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-12-02-travel-day.mts [--apply]
 */
import { Timestamp, type DocumentReference } from 'firebase-admin/firestore';
import { homePlanOf } from '../packages/core/src/index.ts';
import { at, hm, open } from './lib/user-data.mts';

const DAY = '2026-12-02';
const UNTRACKED = ['2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'];
const s = await open('owner-data-2026-12-02-travel-day');
const owner = await s.user('gabrielandresbermudez@gmail.com');

const dayRows = async (user: DocumentReference, day: string) => (await user.collection('dailyLogs')
  .where('timestamp', '>=', Timestamp.fromDate(at(day, '00:00')))
  .where('timestamp', '<', Timestamp.fromDate(new Date(at(day, '00:00').getTime() + 86_400_000)))
  .orderBy('timestamp').get()).docs;

const MEALS = [
  {
    day: DAY, time: '08:00', slot: 'breakfast', label: 'Pea shake (Oikos Pro + banana + blueberries)', kcal: 413, protein: 63,
    note: '3 scoops SOLO pea protein 210/45 · ½ c Oikos Pro plain yogurt 107/17 · banana 40 g 36/0 · ½ c frozen blueberries 60/1.',
  },
  {
    day: DAY, time: '12:00', slot: 'lunch', label: 'Penne with cream sauce and chicken + salad + bread + dessert', kcal: 1320, protein: 41,
    note: 'Estimated. Served meal, nothing weighed, rough high-side estimate. Penne with cream sauce and diced chicken ~700/32 · salad with 1 tbsp vinaigrette ~70/1 · 1 slice bread ~100/3 · 2 finger cookies ~100/1 · cookies-and-cream cake slice ~350/4.',
  },
  {
    day: DAY, time: '16:15', slot: 'snack', label: 'Snack: prosciutto-mozzarella rolls, bruschetta chips, grapes and blackberries', kcal: 450, protein: 23,
    note: 'Estimated. A few of each, rough estimate. ~3 prosciutto-wrapped mozzarella sticks ~260/21 · bruschetta chips ~100/2 · grapes and blackberries ~70/0 · small piece of cheddar ~20/0.',
  },
  {
    day: DAY, time: '19:00', slot: 'dinner', label: 'Oikos Pro + cottage + blueberries (½ c each)', kcal: 257, protein: 31,
    note: '½ c Oikos Pro 107/17 · ½ c Daisy 2% cottage cheese 90/13 · ½ c frozen blueberries 60/1.',
  },
] as const;

// ═══ 12/02 ═══
const rows = await dayRows(owner, DAY);
for (const m of MEALS) {
  const same = rows.filter((d) => d.get('mealLabel') === m.label);
  if (same.length > 1) s.problem(`${same.length} rows "${m.label}"`);
  else if (!same[0]) s.logMeal(owner, m);
  else if (same[0].get('calories') !== m.kcal || same[0].get('protein') !== m.protein) s.problem(`"${m.label}" stored as ${same[0].get('calories')}/${same[0].get('protein')}`);
}
const extra = rows.filter((d) => !MEALS.some((m) => m.label === d.get('mealLabel')));
if (extra.length) s.problem(`12/02 has rows not in the request: ${extra.map((d) => `"${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')} [${d.id}]`).join(', ')}`);
if (MEALS.reduce((n, m) => n + m.kcal, 0) !== 2440 || MEALS.reduce((n, m) => n + m.protein, 0) !== 158) s.problem('the four meals do not total 2,440/158');
s.markDay(await owner.collection('dailyLogged').doc(DAY).get(), true);

// ═══ 12/01: closed already ═══
const d1 = await dayRows(owner, '2026-12-01');
const f1 = await owner.collection('dailyLogged').doc('2026-12-01').get();
const t1 = [d1.reduce((n, d) => n + (d.get('calories') ?? 0), 0), d1.reduce((n, d) => n + (d.get('protein') ?? 0), 0)];
if (t1[0] !== 2132 || t1[1] !== 126) s.problem(`12/01 holds ${t1.join('/')}, not 2,132/126 — not closed`);
else s.markDay(f1, true);

// ═══ 12/03–12/06: untracked ═══
for (const day of UNTRACKED) {
  const flag = await owner.collection('dailyLogged').doc(day).get();
  if (flag.exists && flag.get('complete') === true) s.problem(`dailyLogged/${day} is already complete: true — left for the owner`);
  else s.markDay(flag, false);
  const r = await dayRows(owner, day);
  if (r.length) s.note(`${day} already holds ${r.length} row(s) — left alone`);
}

// ═══ Calendar ═══
type Note = { from: string; to: string; label: string; note?: string };
const profile = await owner.get();
const plan = JSON.parse(JSON.stringify(profile.get('homePlan'))) as Record<string, unknown> & { notes: Note[] };
const A = 'Thu 11/26 — low-sodium day';
const B = 'Fri 11/27 — rest; scale still carrying water';
const MERGED: Note = {
  from: '2026-11-26', to: '2026-11-27', label: 'Thu 11/26 low-sodium · Fri 11/27 rest; scale still carrying water',
  note: 'Thu 11/26: Leftovers carry ~700–800 mg sodium; rest of the day kept low-sodium after two restaurant meals on 11/25. Fri 11/27: Rest day: the rotation week is complete (Push moved to Thu 11/26). Weight still carrying water from the 11/25 restaurant meals (151.8 on 11/25 → 153.2 → 153.0).',
};
const NOTE: Note = {
  from: DAY, to: DAY, label: 'Wed 12/02 — travel week; protein target met',
  note: 'Travel week. Protein target met. Lunch and snack are padded estimates, not measurements.',
};
let notes = plan.notes;
if (notes.some((n) => n.label === A) || notes.some((n) => n.label === B)) {
  const a = notes.find((n) => n.label === A);
  const b = notes.find((n) => n.label === B);
  if (!a || !b) s.problem('only one of the 11/26 and 11/27 notes is there');
  else if (!MERGED.note!.includes(a.note!) || !MERGED.note!.includes(b.note!)) s.problem('the 11/26 or 11/27 note text is not what the read found');
  const i = notes.findIndex((n) => n.label === A);
  notes = notes.flatMap((n, k) => (k === i ? [MERGED] : n.label === A || n.label === B ? [] : [n]));
}
const same = notes.filter((n) => n.from === DAY && n.label === NOTE.label);
if (same.length > 1) s.problem(`${same.length} notes "${NOTE.label}"`);
notes = same[0] ? notes.map((n) => (n === same[0] ? NOTE : n)) : [...notes, NOTE];
for (const [from, to, re] of [['2026-12-07', '2026-12-08', /Leg Day/], ['2026-12-01', '2026-12-06', /no gym/]] as const) {
  if (!notes.some((n) => n.from === from && n.to === to && re.test(n.label))) s.problem(`no ${re.source} note ${from}–${to}`);
}
if ((plan['checkIn'] as { date?: string } | undefined)?.date !== '2026-12-07') s.problem('checkIn is not Mon 12/07');
if (plan['weightQuietUntil'] !== '2026-12-10') s.problem(`weightQuietUntil is ${plan['weightQuietUntil']}`);
const next = { ...plan, notes };
const kept = homePlanOf({ homePlan: next });
const tooLong = notes.filter((n) => n.label.length > 80 || (n.note?.length ?? 0) > 300);
if (tooLong.length || notes.length > 20 || kept?.notes?.length !== notes.length || !kept.notes.some((n) => n.label === NOTE.label && n.note === NOTE.note)) s.problem(`homePlanOf keeps ${kept?.notes?.length} of ${notes.length} notes${tooLong.length ? `; too long: ${tooLong.map((n) => n.label).join(', ')}` : ''}`);
else if (JSON.stringify(next) !== JSON.stringify(plan)) s.update(profile, { homePlan: next }, `homePlan: the 11/26 + 11/27 notes → one · + "${NOTE.label}" (notes ${plan.notes.length} → ${notes.length})`);

s.note('12/07: checkIn (weigh-in + tape + photos) and Leg Day note → checked; weightQuietUntil 2026-12-10 kept');
s.note('not reachable from data: Trends weekly average counts partial days; device reminders (lapsed +3, streak-at-risk, meals) are local');
s.note('left alone: targets · templates · steps (not read or written, ADR-0024) · stph not opened');

await s.run({
  report: async () => {
    for (const day of ['2026-12-01', DAY, ...UNTRACKED]) {
      const docs = await dayRows(owner, day);
      const f = await owner.collection('dailyLogged').doc(day).get();
      console.log(`\n${day}: ${docs.length} row(s) = ${docs.reduce((n, d) => n + (d.get('calories') ?? 0), 0)} kcal / ${docs.reduce((n, d) => n + (d.get('protein') ?? 0), 0)} g · fully logged: ${f.exists ? f.get('complete') : 'open'}`);
      if (day === DAY) for (const d of docs) console.log(`  ${hm((d.get('timestamp') as Timestamp).toDate()).slice(7)} ${d.get('mealType')} "${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')}${d.get('note') ? ' + note' : ''}`);
    }
    const hp = homePlanOf((await owner.get()).data() as { homePlan?: unknown });
    console.log(`notes ${hp?.notes?.length}`);
    for (const n of hp?.notes?.filter((n) => ['2026-11-26', DAY].includes(n.from)) ?? []) console.log(`  ${n.from}–${n.to} "${n.label}": ${n.note}`);
  },
});
