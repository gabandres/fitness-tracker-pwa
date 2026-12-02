/**
 * The logging streak Today last computed, held in memory for screens that do
 * not compute it themselves (S25 r6 TL-11): Milestones opened from Settings
 * had no streak card, from Today's flame it had one. Today writes it on every
 * change; nothing persists it — a cold open before Today has mounted reads 0,
 * and the card is simply left out, as before.
 */
let known = 0;

export function noteStreak(n: number): void {
  known = Math.max(0, Math.floor(n) || 0);
}

export function knownStreak(): number {
  return known;
}
