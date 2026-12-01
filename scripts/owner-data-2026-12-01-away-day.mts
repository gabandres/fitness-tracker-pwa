/**
 * Owner data, requested 2026-12-01 (America/Puerto_Rico): the first day of the
 * no-gym week — three meals (two estimated), a blueberry food, a Quick add, the
 * day note, and the 12/07 weigh-in + tape check. stph is not opened.
 *
 * What the read found (2026-12-01, `scripts/user-state.mts --plan` + core):
 *   12/01 rows   none → 08:45 breakfast 690/30 and 12:30 lunch 1,185/65 (both
 *                "Estimated."), 17:55 Oikos bowl 257/31. Day 2,132/126, open.
 *   --close      the "close at midnight if nothing is added" step: marks 12/01
 *                complete only while the day holds exactly these three rows.
 *                A one-time scheduled run calls it at 00:05 on 12/02.
 *   Food         no Campoverde blueberries → My Foods 140 g (⅔ cup) = 80/1,
 *                brand Campoverde; ½ cup ≈ 105 g ≈ 60. A food has no fibre field.
 *   Quick add    none → "Oikos Pro + cottage + blueberries (½ c each)" 257/31.
 *   Day note     calendar at its 20-note cap: the two 11/28 notes ("local trip
 *                — no gym" + "Sat 11/28 — scale up, water") become one, all text
 *                kept; the 12/01 note takes the freed slot.
 *   Weigh-ins    nothing to pause: the weigh-in nudge fires only after 7 days
 *                without one (core WEIGH_IN_MIN_DAYS), so 11/30 → first nudge
 *                Mon 12/07 — the planned weigh-in. Weight alerts are already
 *                off until 12/10 (weightQuietUntil). No weigh-in is ever counted
 *                as missed, and the maintenance fit and the 7-day trend read
 *                the weigh-ins that exist (a gap is not a zero). A travel period
 *                would also make 12/07 a re-entry session and freeze maintenance
 *                → not used (the 11/28 decision stands).
 *   Check-in     the 11/30 card (done) → Mon 12/07 weigh-in + tape + photos,
 *                baseline 11/30: 151.6 · waist 31.3 · neck 14.5 · chest 37.0.
 *   Calendar     Travel Push Day 12/02, 12/05 and Leg Day 12/07 → checked.
 *   Steps        not read or written (ADR-0024).
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-12-01-away-day.mts [--apply] [--close]
 */
import { Timestamp, type DocumentReference } from 'firebase-admin/firestore';
import { homePlanOf } from '../packages/core/src/index.ts';
import { at, hm, open } from './lib/user-data.mts';

const DAY = '2026-12-01';
const CLOSE = process.argv.includes('--close');
const s = await open(`owner-data-2026-12-01-away-day${CLOSE ? '-close' : ''}`);
const owner = await s.user('gabrielandresbermudez@gmail.com');

const dayRows = async (user: DocumentReference, day: string) => (await user.collection('dailyLogs')
  .where('timestamp', '>=', Timestamp.fromDate(at(day, '00:00')))
  .where('timestamp', '<', Timestamp.fromDate(new Date(at(day, '00:00').getTime() + 86_400_000)))
  .orderBy('timestamp').get()).docs;

const MEALS = [
  {
    day: DAY, time: '08:45', slot: 'breakfast', label: 'French toast sticks + Swiss omelette + fruit cup', kcal: 690, protein: 30,
    note: 'Estimated. Breakfast served by friends, nothing weighed, logged on the high side. 3 small French toast sticks ~150/3 · syrup 1 tbsp 100/0 (label) · omelette, counted as 3 eggs with Swiss cheese and cooking fat ~360/26 · fruit cup (berries, kiwi, papaya, 3 thin banana slices) ~80/1. Time is approximate.',
  },
  {
    day: DAY, time: '12:30', slot: 'lunch', label: 'Happy Burgers \'Borientino\' + a quarter of the fries', kcal: 1185, protein: 65,
    note: 'Estimated, high end; realistic range 950–1,250. Bun ~220/6 · beef patty (not thin, counted as 6 oz) ~380/28 · churrasco ~170/16 · Swiss + shredded cheese ~210/14 · chimichurri mayo ~150/0 · 10–12 thin fries ~55/1. Whole burger eaten. Water to drink.',
  },
  {
    day: DAY, time: '17:55', label: 'Oikos Pro + cottage cheese + blueberries', kcal: 257, protein: 31,
    note: '½ c Oikos Pro plain yogurt 107/17 · ½ c Daisy 2% cottage cheese 90/13 · ½ c frozen blueberries 60/1 (label: 80 kcal per ⅔ cup).',
  },
] as const;

const rows = await dayRows(owner, DAY);
for (const m of MEALS) {
  const same = rows.filter((d) => d.get('mealLabel') === m.label);
  if (same.length > 1) s.problem(`${same.length} rows "${m.label}"`);
  else if (!same[0]) { if (!CLOSE) s.logMeal(owner, m); else s.problem(`--close: "${m.label}" is not logged`); }
  else if (same[0].get('calories') !== m.kcal || same[0].get('protein') !== m.protein) s.problem(`"${m.label}" stored as ${same[0].get('calories')}/${same[0].get('protein')}`);
}
const extra = rows.filter((d) => !MEALS.some((m) => m.label === d.get('mealLabel')));
if (MEALS.reduce((n, m) => n + m.kcal, 0) !== 2132 || MEALS.reduce((n, m) => n + m.protein, 0) !== 126) s.problem('the three meals do not total 2,132/126');
const flag = await owner.collection('dailyLogged').doc(DAY).get();
if (CLOSE) {
  if (extra.length) s.problem(`--close: 12/01 has more rows than the three (${extra.map((d) => `"${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')}`).join(', ')}) — left open for the owner`);
  else s.markDay(flag, true);
} else {
  if (extra.length) s.note(`12/01 also holds ${extra.map((d) => `"${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')}`).join(', ')} — left alone`);
  if (flag.exists) s.note(`dailyLogged/${DAY} is complete: ${flag.get('complete')} — left as is`);
}

if (!CLOSE) {
  // ═══ Food + Quick add ═══
  const FOOD = { name: 'Campoverde frozen blueberries', brand: 'Campoverde', servingSize: 140, servingUnit: 'g', calories: 80, protein: 1 } as const;
  const food = (await owner.collection('customFoods').where('name', '==', FOOD.name).get()).docs;
  if (food.length > 1) s.problem(`${food.length} My Foods "${FOOD.name}"`);
  else if (!food[0]) s.saveMeal(owner, 'myFoods', { ...FOOD });
  else if (food[0].get('calories') !== FOOD.calories || food[0].get('protein') !== FOOD.protein || food[0].get('servingSize') !== FOOD.servingSize) s.problem(`My Foods "${FOOD.name}" is ${food[0].get('calories')}/${food[0].get('protein')} per ${food[0].get('servingSize')} ${food[0].get('servingUnit')}`);
  const QA = { name: 'Oikos Pro + cottage + blueberries (½ c each)', calories: 257, protein: 31 };
  const qa = (await owner.collection('presets').where('name', '==', QA.name).get()).docs;
  if (qa.length > 1) s.problem(`${qa.length} Quick add "${QA.name}"`);
  else if (!qa[0]) s.saveMeal(owner, 'quickAdd', QA);
  else if (qa[0].get('calories') !== QA.calories || qa[0].get('protein') !== QA.protein) s.problem(`Quick add "${QA.name}" is ${qa[0].get('calories')}/${qa[0].get('protein')}`);

  // ═══ Calendar + check-in ═══
  type Note = { from: string; to: string; label: string; note?: string };
  const profile = await owner.get();
  const plan = JSON.parse(JSON.stringify(profile.get('homePlan'))) as Record<string, unknown> & { notes: Note[] };
  const A = 'local trip — no gym';
  const B = 'Sat 11/28 — scale up, water';
  const isA = (n: Note) => n.label === A && n.from === '2026-11-28';
  const MERGED: Note = {
    from: '2026-11-28', to: '2026-11-28', label: 'Sat 11/28 — away part of the day; scale up, water',
    note: 'Away part of 11/28. Rest day; nothing is flagged. Scale 153.6 is water (soreness, sodium, food volume) after a ~1,340 kcal deficit over 11/25–11/27. Lunch eaten out and estimated.',
  };
  const NOTE: Note = {
    from: DAY, to: DAY, label: 'Tue 12/01 — maintenance day by plan',
    note: 'Maintenance day by plan: two meals outside his control (friends\' breakfast, burger lunch). No compensation tomorrow; back to 1,850 with the pea shake.',
  };
  let notes = plan.notes;
  if (notes.some(isA) || notes.some((n) => n.label === B)) {
    if (!notes.some(isA) || !notes.some((n) => n.label === B)) s.problem('only one of the two 11/28 notes is there');
    const i = notes.findIndex(isA);
    notes = notes.flatMap((n, k) => (k === i ? [MERGED] : isA(n) || n.label === B ? [] : [n]));
  }
  const same = notes.filter((n) => n.from === DAY && n.label === NOTE.label);
  if (same.length > 1) s.problem(`${same.length} notes "${NOTE.label}"`);
  notes = same[0] ? notes.map((n) => (n === same[0] ? NOTE : n)) : [...notes, NOTE];
  for (const [from, to, re] of [['2026-12-01', '2026-12-03', /Travel Push Day/], ['2026-12-04', '2026-12-06', /Travel Push Day/], ['2026-12-07', '2026-12-08', /Leg Day/], ['2026-12-01', '2026-12-06', /no gym/]] as const) {
    if (!notes.some((n) => n.from === from && n.to === to && re.test(n.label))) s.problem(`no ${re.source} note ${from}–${to}`);
  }
  const CHECK_IN = {
    date: '2026-12-07', title: 'Weigh-in + tape + photos — Mon 12/07, before Leg Day',
    baseline: { date: '2026-11-30', weightLb: 151.6, waistIn: 31.3, neckIn: 14.5, chestIn: 37 },
    note: 'First weigh-in since 11/30 (no scale 12/01–12/06). Tape: waist, neck and chest (nipple line, arms down, end of a normal breath out), 3 readings each. Photos: front, three-quarter, back, relaxed, same tile, phone at chest height.',
    sites: ['waist', 'neck', 'chest'],
  };
  const ci = plan['checkIn'] as { date?: string } | undefined;
  if (ci?.date !== '2026-11-30' && ci?.date !== CHECK_IN.date) s.problem(`checkIn is for ${ci?.date}`);
  const next = { ...plan, notes, checkIn: CHECK_IN };
  const kept = homePlanOf({ homePlan: next });
  const tooLong = notes.filter((n) => n.label.length > 80 || (n.note?.length ?? 0) > 300);
  if (tooLong.length || notes.length > 20 || kept?.notes?.length !== notes.length || !kept.notes.some((n) => n.label === NOTE.label && n.note === NOTE.note)) s.problem(`homePlanOf keeps ${kept?.notes?.length} of ${notes.length} notes${tooLong.length ? `; too long: ${tooLong.map((n) => n.label).join(', ')}` : ''}`);
  else if (JSON.stringify(kept?.checkIn) !== JSON.stringify(CHECK_IN)) s.problem(`homePlanOf changes the check-in: ${JSON.stringify(kept?.checkIn)}`);
  else if (JSON.stringify(next) !== JSON.stringify(plan)) s.update(profile, { homePlan: next }, `homePlan: the two 11/28 notes → one · + "${NOTE.label}" (notes ${plan.notes.length} → ${notes.length}) · checkIn 11/30 → Mon 12/07 (baseline 11/30)`);

  s.note('weigh-ins 12/01–12/06: nothing to pause (nudge only after 7 days → 12/07); weightQuietUntil 2026-12-10 kept; no travel period (it would make 12/07 a re-entry and freeze maintenance)');
  s.note('left alone: targets · templates · steps (not read or written, ADR-0024) · stph not opened');
}

await s.run({
  report: async () => {
    const docs = await dayRows(owner, DAY);
    const f = await owner.collection('dailyLogged').doc(DAY).get();
    console.log(`\n${DAY}: ${docs.length} row(s) = ${docs.reduce((n, d) => n + (d.get('calories') ?? 0), 0)} kcal / ${docs.reduce((n, d) => n + (d.get('protein') ?? 0), 0)} g · fully logged: ${f.exists ? f.get('complete') : 'open'}`);
    for (const d of docs) console.log(`  ${hm((d.get('timestamp') as Timestamp).toDate()).slice(7)} ${d.get('mealType')} "${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')}${d.get('note') ? ' + note' : ''}`);
    if (CLOSE) return;
    const hp = homePlanOf((await owner.get()).data() as { homePlan?: unknown });
    console.log(`notes ${hp?.notes?.length} · checkIn ${JSON.stringify(hp?.checkIn)}`);
    for (const n of hp?.notes?.filter((n) => ['2026-11-28', DAY].includes(n.from)) ?? []) console.log(`  ${n.from}–${n.to} "${n.label}": ${n.note}`);
  },
});
