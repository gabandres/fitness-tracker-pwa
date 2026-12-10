/**
 * Owner data, requested 2026-12-09 (America/Puerto_Rico; item 6 of the 12/09
 * close): the recomp window's note reads the live measured maintenance. The
 * app reads `{maintenance}` since the 2026-12-10 OTA (`dd4298d0`; iOS group
 * 0c10cdc9…, Android vc 54 17896b25…, vc 53 5c7d2122…), published before this
 * runs. stph is not opened.
 *
 * What the read found: the 12/09 → 2/08 window note ends "Maintenance ~2,300
 * (dietitian); measured: the line below." (owner-data-2026-12-09-close.mts) →
 * "…(dietitian); the app measured {maintenance}." Nothing else changes.
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-12-10-maintenance-token.mts [--apply]
 */
import { MAINTENANCE_TOKEN, homePlanOf, nutritionWindowToday, planNoteText } from '../packages/core/src/index.ts';
import { open } from './lib/user-data.mts';

const s = await open('owner-data-2026-12-10-maintenance-token');
const owner = await s.user('gabrielandresbermudez@gmail.com');
const profile = await owner.get();

const HEAD = 'Recomp (slow cut). 2,000 is the floor; 1,950–2,200 is on target, the same on training and rest days (no cycling). ';
const WAS = `${HEAD}Maintenance ~2,300 (dietitian); measured: the line below.`;
const WANT = `${HEAD}Maintenance ~2,300 (dietitian); the app measured ${MAINTENANCE_TOKEN}.`;
if (WANT.length > 200) s.problem(`note ${WANT.length} > 200`);

const plan = JSON.parse(JSON.stringify(profile.get('homePlan'))) as { nutrition: { from: string; note?: string }[] } & Record<string, unknown>;
const w = plan.nutrition.find((x) => x.from === '2026-12-09');
if (!w) s.problem('no 12/09 nutrition window');
else if (w.note !== WANT) {
  if (w.note !== WAS) s.problem(`the 12/09 window note is not as read: ${w.note}`);
  else {
    w.note = WANT;
    const shown = planNoteText(nutritionWindowToday(homePlanOf({ homePlan: plan }), '2026-12-10')?.note ?? '', '2,199 kcal');
    if (!shown.endsWith('the app measured 2,199 kcal.')) s.problem(`Today would show: ${shown}`);
    s.update(profile, { homePlan: plan }, `homePlan: 12/09 window note "measured: the line below" → "the app measured ${MAINTENANCE_TOKEN}"`);
  }
}

s.note('left alone: everything else in the home plan · targets · rows · stph not opened');

await s.run({
  report: async () => {
    const hp = homePlanOf((await owner.get()).data() as { homePlan?: unknown });
    console.log(`window note: ${nutritionWindowToday(hp, '2026-12-10')?.note}`);
  },
});
