/** The portion stepper's stops for a food with no weight (S25 r3 FD-1): − and
 *  + walk this list from wherever the count is, so a typed 1.25 steps to 1.5
 *  or 1, never to 1.75. */
const PORTION_COUNTS = [0.25, 0.5, 0.75, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10] as const;

/** The next stop past `n` on a portion stepper — Check and add's, and a recipe
 *  ingredient's (S25 r6 TL-2), so both step alike. A weighed food steps by half
 *  its picked portion (118 g → 177 → 236), snapped to that grid, so ½×, 1.5×
 *  and 2× stay one or two taps away; a food with no weight walks
 *  `PORTION_COUNTS`. Null past the last stop. */
export function stepPortion(n: number, dir: 1 | -1, halfGrams?: number): number | null {
  const eps = 1e-6;
  if (halfGrams != null && halfGrams > 0) {
    const k = dir > 0 ? Math.floor(n / halfGrams + eps) + 1 : Math.ceil(n / halfGrams - eps) - 1;
    return k >= 1 ? Math.round(k * halfGrams * 10) / 10 : null;
  }
  const next = dir > 0 ? PORTION_COUNTS.find((s) => s > n + eps) : [...PORTION_COUNTS].reverse().find((s) => s < n - eps);
  return next ?? null;
}
