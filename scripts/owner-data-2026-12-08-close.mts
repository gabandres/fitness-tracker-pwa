/**
 * Owner data, requested 2026-12-08 (America/Puerto_Rico): close 12/08 (Leg Day),
 * the afternoon casein bowl and the protein-oats dinner, blueberry Quick adds,
 * the day note. stph is not opened.
 *
 * What the read found (2026-12-08):
 *   12/08    breakfast 443/54 [o2PHp56i4HMUtJ57bc0L] and lunch 540/42
 *            [WFXEccvYo6I2AZ3MHgDd] → kept. "Casein Bowl (berries new)" 315/32
 *            at 18:16 [02jiQAlvVAFtzpXBPbZt] is the requested 17:15 casein bowl
 *            → renamed, moved to 17:15 (the app's slot for 17:15: snack), note
 *            added. "Ferrero" 75/1 at 14:51 [Yl0UIxQ6SHLq0TXXAc7h] is not in the
 *            request (its 1,733/170 leaves it out) → left alone, reported.
 *            Oats absent → logged, note opens "Estimated.". Flag unset → set.
 *   Quick add "Casein bowl with PB" 295/31 [rpIsBtCNmxz7yrj3pjJz], "Protein
 *            oats (no banana)" 415/42 [TkrPLu2AsJ5cEhHQnWZz], "Protein oats +
 *            banana + PBfit (standard dinner bowl)" 470/43 [Fq46Kl7a6YNjwMoA8Rcc]
 *            → renamed "… (berry mix)", values kept; a "… (blueberries)" twin
 *            added beside each. Quick add has no order or default, so the name
 *            is what tells the two apart.
 *   homePlan 12/08–12/14 note already says Wed 12/09 rest, Thu 12/10 Pull → kept.
 *            + a 12/08 note with the day's text (19 → 20 notes).
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-12-08-close.mts [--apply]
 */
import { Timestamp } from 'firebase-admin/firestore';
import { homePlanOf, slotForTime } from '../packages/core/src/index.ts';
import { at, hm, open } from './lib/user-data.mts';

const s = await open('owner-data-2026-12-08-close');
const owner = await s.user('gabrielandresbermudez@gmail.com');
const DAY = '2026-12-08';
const KEEP = { o2PHp56i4HMUtJ57bc0L: [443, 54], WFXEccvYo6I2AZ3MHgDd: [540, 42], Yl0UIxQ6SHLq0TXXAc7h: [75, 1] } as Record<string, [number, number]>;
const CASEIN_ID = '02jiQAlvVAFtzpXBPbZt';
const CASEIN = {
  label: 'Casein bowl (cottage + Greek + PB + blueberries)', time: '17:15', kcal: 315, protein: 32,
  note: '½ c Daisy 2% cottage cheese 90/13 · ½ c Kirkland nonfat Greek yogurt 75/13.5 · 1 level tbsp Costco organic peanut butter 90/4 · ½ c Campoverde frozen blueberries 60/1.',
};
const OATS = {
  day: DAY, time: '19:50', label: 'Protein oats (no banana, blueberries)', kcal: 435, protein: 42,
  note: 'Estimated. ½ c oats 150/5 · ½ c egg whites 63/13 · ¼ c milk 25/2 · 2 tbsp PBfit 60/8 · ½ c Campoverde frozen blueberries 60/1 · ½ c Greek yogurt 75/13.5. No banana (not ripe).',
};

const dayRows = async () => (await owner.collection('dailyLogs').where('timestamp', '>=', Timestamp.fromDate(at(DAY, '00:00'))).where('timestamp', '<', Timestamp.fromDate(at('2026-12-09', '00:00'))).get()).docs;
const rows = await dayRows();
for (const [id, [k, p]] of Object.entries(KEEP)) {
  if (!rows.some((d) => d.id === id && d.get('calories') === k && d.get('protein') === p)) s.problem(`row ${id} ${k}/${p} is not as read`);
}

// The casein bowl: rename, move, note.
const casein = rows.find((d) => d.id === CASEIN_ID);
if (!casein || casein.get('calories') !== 315 || casein.get('protein') !== 32) s.problem('the casein bowl 315/32 is not as read');
else {
  const when = at(DAY, CASEIN.time);
  const want = { mealLabel: CASEIN.label, timestamp: Timestamp.fromDate(when), mealType: slotForTime(when), note: CASEIN.note };
  const diff = Object.entries(want).filter(([k, v]) => (v instanceof Timestamp ? !(casein.get(k) as Timestamp | undefined)?.isEqual(v) : casein.get(k) !== v));
  if (diff.length) s.update(casein, Object.fromEntries(diff), `row ${CASEIN_ID}: "${casein.get('mealLabel')}" ${hm((casein.get('timestamp') as Timestamp).toDate())} [${casein.get('mealType')}] → "${CASEIN.label}" ${hm(when)} [${want.mealType}] + note`);
}

// The oats: log once.
const others = rows.filter((d) => !(d.id in KEEP) && d.id !== CASEIN_ID);
if (others.length === 0) s.logMeal(owner, OATS);
else if (others.length > 1 || others[0].get('mealLabel') !== OATS.label || others[0].get('calories') !== 435 || others[0].get('protein') !== 42) s.problem(`12/08 has rows the read did not show: ${others.map((d) => `"${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')}`).join(', ')}`);

s.markDay(await owner.collection('dailyLogged').doc(DAY).get(), true);

// Quick add: berry-mix version renamed, blueberry twin added.
const PAIRS = [
  { id: 'rpIsBtCNmxz7yrj3pjJz', was: 'Casein bowl with PB', mix: 'Casein bowl with PB (berry mix)', mixKP: [295, 31], blue: 'Casein bowl with PB (blueberries)', blueKP: [315, 32] },
  { id: 'TkrPLu2AsJ5cEhHQnWZz', was: 'Protein oats (no banana)', mix: 'Protein oats (no banana, berry mix)', mixKP: [415, 42], blue: 'Protein oats (no banana, blueberries)', blueKP: [435, 42] },
  { id: 'Fq46Kl7a6YNjwMoA8Rcc', was: 'Protein oats + banana + PBfit (standard dinner bowl)', mix: 'Protein oats + banana + PBfit (standard dinner bowl, berry mix)', mixKP: [470, 43], blue: 'Protein oats + banana + PBfit (standard dinner bowl, blueberries)', blueKP: [490, 43] },
];
for (const p of PAIRS) {
  const old = await owner.collection('presets').doc(p.id).get();
  if (!old.exists || ![p.was, p.mix].includes(old.get('name')) || old.get('calories') !== p.mixKP[0] || old.get('protein') !== p.mixKP[1]) s.problem(`Quick add ${p.id} is not "${p.was}" ${p.mixKP.join('/')}`);
  else if (old.get('name') !== p.mix) s.update(old, { name: p.mix }, `Quick add ${p.id}: "${p.was}" → "${p.mix}" (${p.mixKP.join('/')} kept)`);
  const blue = await owner.collection('presets').where('name', '==', p.blue).get();
  if (blue.size > 1) s.problem(`${blue.size} Quick adds "${p.blue}"`);
  else if (blue.size === 1) { if (blue.docs[0].get('calories') !== p.blueKP[0] || blue.docs[0].get('protein') !== p.blueKP[1]) s.problem(`"${p.blue}" is stored as ${blue.docs[0].get('calories')}/${blue.docs[0].get('protein')}`); }
  else s.saveMeal(owner, 'quickAdd', { name: p.blue, calories: p.blueKP[0], protein: p.blueKP[1] });
}

// Home plan: the day note.
type Note = { from: string; to: string; label: string; note?: string };
const NOTE: Note = {
  from: DAY, to: DAY, label: 'Tue 12/08 — Leg Day done, on target',
  note: 'Leg Day done, on target. Bought Kirkland 88/12 ground beef (6.5 lb), to be portioned at 170 g raw = 315/33 and frozen.',
};
const profile = await owner.get();
const plan = JSON.parse(JSON.stringify(profile.get('homePlan'))) as Record<string, unknown> & { notes: Note[] };
if (!plan.notes.some((n) => n.from === '2026-12-08' && n.to === '2026-12-14' && /Wed 12\/09: rest\. Thu 12\/10: Pull Day\./.test(n.note ?? ''))) s.problem('the 12/08–12/14 week note no longer says Wed 12/09 rest, Thu 12/10 Pull');
const hit = plan.notes.filter((n) => n.label === NOTE.label);
if (hit.length > 1) s.problem(`${hit.length} notes "${NOTE.label}"`);
else if (hit.length === 1) { if (hit[0].note !== NOTE.note || hit[0].from !== DAY || hit[0].to !== DAY) s.problem(`note "${NOTE.label}" is stored differently`); }
else {
  const next = { ...plan, notes: [...plan.notes, NOTE] };
  const kept = homePlanOf({ homePlan: next });
  if (kept?.notes?.length !== next.notes.length) s.problem(`homePlanOf keeps ${kept?.notes?.length} of ${next.notes.length} notes`);
  else s.update(profile, { homePlan: next }, `homePlan: + note "${NOTE.label}" (notes ${plan.notes.length} → ${next.notes.length})`);
}

s.note('left alone: "Ferrero" 75/1 at 14:51 (not in the request) · breakfast · lunch · weight 151.8 · targets 1850/140 · 12/08–12/14 week note (already says 12/09 rest, 12/10 Pull) · steps (ADR-0024) · stph not opened');

await s.run({
  report: async () => {
    const r = await dayRows();
    for (const d of r) console.log(`${hm((d.get('timestamp') as Timestamp).toDate())} [${d.get('mealType')}] "${d.get('mealLabel')}" ${d.get('calories')}/${d.get('protein')}`);
    console.log(`12/08 total ${r.reduce((a, d) => a + d.get('calories'), 0)}/${r.reduce((a, d) => a + d.get('protein'), 0)} · flag ${(await owner.collection('dailyLogged').doc(DAY).get()).get('complete')}`);
    for (const p of PAIRS) for (const n of [p.mix, p.blue]) console.log(`Quick add "${n}": ${(await owner.collection('presets').where('name', '==', n).get()).docs.map((d) => `${d.get('calories')}/${d.get('protein')}`).join(', ')}`);
    const hp = homePlanOf((await owner.get()).data() as { homePlan?: unknown });
    console.log(`notes ${hp?.notes?.length}: ${hp?.notes?.filter((n) => n.from === DAY).map((n) => `"${n.label}"`).join(', ')}`);
  },
});
