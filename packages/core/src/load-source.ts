// Where a performed lift's load came from (train audit 2026-12-14, A4).
// Derived, not stored: a session row already keeps the template's load
// (`targetLoad`), the engine's call as the session opened (`recommendation`)
// and the sets as lifted, so the answer needs no new field and covers every
// session logged since recommendations were snapshotted.

import type { SessionExercise } from './workout';

/** `progression`: the engine's call. `template`: the template's load where the
 *  engine made none or another. `user`: neither, the lifter's own choice. */
export type LoadSource = 'progression' | 'template' | 'user';

const same = (a: number | undefined, b: number | undefined) => a != null && b != null && Math.abs(a - b) < 0.01;

/** The load the lift was performed at: its first logged activation or working
 *  set's. Undefined for a bodyweight or untouched lift. */
export function performedLoad(ex: Pick<SessionExercise, 'sets'>): number | undefined {
  return ex.sets.find((s) => (s.kind === 'activation' || s.kind === 'working') && s.reps != null && s.weight != null)?.weight;
}

export function loadSourceOf(
  ex: Pick<SessionExercise, 'sets' | 'targetLoad' | 'recommendation' | 'sideRecommendations'>,
): LoadSource | undefined {
  const done = performedLoad(ex);
  if (done == null) return undefined;
  const calls = [ex.recommendation, ...Object.values(ex.sideRecommendations ?? {})]
    .filter((r) => r != null && r.action !== 'none');
  if (calls.some((r) => same(r!.load, done))) return 'progression';
  if (same(ex.targetLoad, done)) return 'template';
  return 'user';
}
