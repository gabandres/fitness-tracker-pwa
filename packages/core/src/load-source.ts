// Where a performed lift's load came from (train audit 2026-12-14, A4).
// Derived, not stored: a session row already keeps the template's load
// (`targetLoad`), the engine's call as the session opened (`recommendation`)
// and the sets as lifted, so the answer needs no new field and covers every
// session logged since recommendations were snapshotted.
//
// Round 2 (A5): every lift that was performed gets a source. A timed lift (a
// plank: weight 0, a duration, no reps) was skipped because only sets with
// reps were read, and those 13 rows had a blank. A row with nothing to compare
// against — no call, no template load — logged before the app snapshotted
// calls (2026-09-16) is `legacy`: the source is unknown, not guessed. After
// that date such a row is a bodyweight lift at the template's (absent) load,
// or the lifter's own pick.

import type { SessionExercise } from './workout';

/** `progression`: the engine's call. `template`: the template's load where the
 *  engine made none or another. `user`: neither, the lifter's own choice.
 *  `legacy`: logged before calls were snapshotted, with nothing to compare. */
export type LoadSource = 'progression' | 'template' | 'user' | 'legacy';

/** The first session that stored the engine's call on its rows (owner's
 *  account: 2026-09-16). Before it a row with no template load cannot say
 *  where its load came from. */
export const LOAD_SOURCE_SNAPSHOTS_SINCE = '2026-09-16';

const same = (a: number | undefined, b: number | undefined) => a != null && b != null && Math.abs(a - b) < 0.01;

/** The load the lift was performed at: its first logged activation, working
 *  or timed set's (a bodyweight set with no weight is 0). Undefined for a lift
 *  with nothing logged. */
export function performedLoad(ex: Pick<SessionExercise, 'sets'>): number | undefined {
  const set = ex.sets.find((s) => (s.kind === 'activation' || s.kind === 'working' || s.kind == null)
    && (s.reps != null || s.durationSec != null));
  return set ? (set.weight ?? 0) : undefined;
}

export function loadSourceOf(
  ex: Pick<SessionExercise, 'sets' | 'targetLoad' | 'recommendation' | 'sideRecommendations'>,
  /** The session's calendar day (YYYY-MM-DD), for `legacy`. */
  day?: string,
): LoadSource | undefined {
  const done = performedLoad(ex);
  if (done == null) return undefined;
  const calls = [ex.recommendation, ...Object.values(ex.sideRecommendations ?? {})]
    .filter((r) => r != null && r.action !== 'none');
  if (calls.some((r) => same(r!.load, done))) return 'progression';
  if (same(ex.targetLoad, done)) return 'template';
  if (calls.length === 0 && ex.targetLoad == null) {
    if (day != null && day < LOAD_SOURCE_SNAPSHOTS_SINCE) return 'legacy';
    // A bodyweight lift with no template load: the template's (none) load.
    if (done === 0) return 'template';
  }
  return 'user';
}
