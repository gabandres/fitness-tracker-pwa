/**
 * The fresh-start window: 26 December through 31 January, by the VISITOR's
 * local date (most people start tracking on 1 January, and the week before it
 * is when they look for an app).
 *
 * Decided at render time in the browser. The site is client-rendered —
 * `scripts/prerender-seo.mjs` writes `<head>` and a `<noscript>` fallback,
 * never the visible body — so nothing seasonal is baked into the HTML and
 * there is no flash of the band on 15 February, or of its absence on 1 January.
 *
 * `year` is the year being started: 2027 from 26 Dec 2026 to 31 Jan 2027.
 */
export interface FreshStart {
  readonly year: number;
}

export function freshStartSeason(now: Date = new Date()): FreshStart | null {
  const m = now.getMonth();
  const d = now.getDate();
  if (m === 11 && d >= 26) return { year: now.getFullYear() + 1 };
  if (m === 0) return { year: now.getFullYear() };
  return null;
}
