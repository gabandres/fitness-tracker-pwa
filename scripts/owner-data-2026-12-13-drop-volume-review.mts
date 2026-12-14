/**
 * Owner data, 2026-12-13: remove the home-plan note "Mon 12/14 — volume review".
 *
 * The owner, after v2.5 went live (`owner-data-2026-12-13-program-v2-5.mts`):
 * "Remove it". v2.5 already made the volume change that note proposed, and its
 * own review card (after 2 rotations) replaces it.
 *
 *   PLAN  `profile.homePlan.notes`: the one entry from 2026-12-14 to 2026-12-14
 *         labelled "Mon 12/14 — volume review" is dropped. Every other note, and
 *         every other homePlan key, is kept as stored.
 *
 * Dry run by default; `--apply` writes. A second run prints "Nothing to do".
 *   npx jiti scripts/owner-data-2026-12-13-drop-volume-review.mts [--apply]
 */
import { open } from './lib/user-data.mts';
import { homePlanOf } from '../packages/core/src/home-plan.ts';

const EMAIL = 'gabrielandresbermudez@gmail.com';
const LABEL = 'Mon 12/14 — volume review';
const DAY = '2026-12-14';

type Note = { from?: string; to?: string; label?: string; note?: string };

const s = await open('owner-data-2026-12-13-drop-volume-review');
const user = await s.user(EMAIL);
const profileSnap = await user.get();
const rawPlan = profileSnap.get('homePlan') as (Record<string, unknown> & { notes?: Note[] }) | undefined;

if (!rawPlan) s.problem('profile has no homePlan');
else {
  const notes = rawPlan.notes ?? [];
  const hits = notes.filter((n) => n.label === LABEL);
  if (hits.length === 0) s.note(`home-plan note "${LABEL}" is not stored (already removed)`);
  else if (hits.length > 1 || hits[0].from !== DAY || hits[0].to !== DAY) {
    s.problem(`expected one "${LABEL}" note on ${DAY} only; found ${hits.map((n) => `${n.from}→${n.to}`).join(', ')}`);
  } else {
    const kept = notes.filter((n) => n !== hits[0]);
    const nextPlan = { ...rawPlan, notes: kept };
    const parsed = homePlanOf({ homePlan: nextPlan });
    if ((parsed?.notes?.length ?? 0) !== homePlanOf({ homePlan: rawPlan })!.notes!.length - 1) {
      s.problem('core homePlanOf does not show exactly one note fewer');
    }
    s.update(profileSnap, { homePlan: nextPlan }, `HOME PLAN drop note ${DAY} "${LABEL}" (${notes.length} → ${kept.length} notes; all other notes and keys unchanged)`);
  }
}

await s.run();
