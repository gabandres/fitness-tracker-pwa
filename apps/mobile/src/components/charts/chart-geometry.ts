/**
 * Pure geometry for the Trends charts — scales, paths and the x → day lookup
 * the scrub gesture runs on the UI thread.
 *
 * ## The one rule: a day keeps its x position
 *
 * The first sparkline here filtered nulls out of the series before laying it
 * out, so a fortnight with five weigh-ins drew five evenly spaced points — the
 * time axis silently squeezed, and a three-day gap looked like one day. Every
 * function below takes the FULL per-day array, nulls included, and positions
 * by index. A missing day is a break in the line (or a faint bridge, when the
 * caller asks for one), never a closed-up gap.
 *
 * Kept free of React so the scrub maths can run inside a worklet
 * ({@link indexAtX} is marked) and so the a11y/label logic is testable without
 * rendering SVG.
 */

export interface Frame {
  width: number;
  height: number;
  padL: number;
  padR: number;
  padT: number;
  padB: number;
}

export interface Domain {
  min: number;
  max: number;
}

/** x of the i-th of `n` evenly spaced days. One day sits in the middle. */
export function xAt(i: number, n: number, f: Frame): number {
  'worklet';
  const plotW = Math.max(0, f.width - f.padL - f.padR);
  if (n <= 1) return f.padL + plotW / 2;
  return f.padL + (i * plotW) / (n - 1);
}

/** Nearest day index to a touch x, clamped to the series. */
export function indexAtX(x: number, n: number, f: Frame): number {
  'worklet';
  if (n <= 1) return 0;
  const plotW = Math.max(1, f.width - f.padL - f.padR);
  const i = Math.round(((x - f.padL) / plotW) * (n - 1));
  return i < 0 ? 0 : i > n - 1 ? n - 1 : i;
}

/**
 * The y range that holds every finite value in every series, padded by
 * `padFrac` of the span on both sides. A flat series gets a ±`minSpan / 2`
 * window so it draws as a line across the middle rather than dividing by
 * zero. Null when there is nothing finite to draw.
 */
export function domainOf(
  series: readonly (readonly (number | null | undefined)[])[],
  opts: { padFrac?: number; minSpan?: number } = {},
): Domain | null {
  const { padFrac = 0.08, minSpan = 1 } = opts;
  let min = Infinity;
  let max = -Infinity;
  for (const s of series) {
    for (const v of s) {
      if (typeof v !== 'number' || !Number.isFinite(v)) continue;
      if (v < min) min = v;
      if (v > max) max = v;
    }
  }
  if (!Number.isFinite(min)) return null;
  let span = max - min;
  if (span < minSpan) {
    const mid = (min + max) / 2;
    min = mid - minSpan / 2;
    max = mid + minSpan / 2;
    span = minSpan;
  }
  return { min: min - span * padFrac, max: max + span * padFrac };
}

/**
 * Gridlines at "nice" values — multiples of one step from the 1 / 2 / 2.5 / 5
 * × 10ⁿ ladder — and the domain they bound (sim review 2026-10-06: the protein
 * axis printed 16 / 86 / 155, the padded data extent, and three fixed lines
 * could only ever be that). The smallest step that covers the data in at most
 * `maxIntervals` steps wins, so the data fills as much of the plot as a nice
 * axis allows; the chart's own top/bottom padding keeps a line that touches
 * the outer gridline off the card edge.
 *
 * `floor` (optional) keeps the bottom from crossing a physical minimum — a
 * gram or kcal axis has no business reaching −50.
 */
export function niceTicks(
  d: Domain,
  /** `steps`: the mantissa ladder, default 1 / 2 / 2.5 / 5. A body-weight
   *  axis passes 1 / 2 / 5 — 0.5, 1, 2, 5, 10 — because "177.5 / 180 / 182.5"
   *  is the unround axis it replaced. */
  opts: { floor?: number; maxIntervals?: number; steps?: readonly number[] } = {},
): { min: number; max: number; ticks: number[] } {
  const maxIntervals = opts.maxIntervals ?? 4;
  const steps = opts.steps ?? [1, 2, 2.5, 5];
  const span = d.max - d.min;
  if (!(span > 0) || !Number.isFinite(span)) return { min: d.min, max: d.max, ticks: [d.min, d.max] };
  // Strip float dust (0.1 × 3 = 0.30000000000000004) so a label never prints it.
  const clean = (v: number) => Number(v.toPrecision(12));
  const exp = Math.floor(Math.log10(span / maxIntervals));
  for (let e = exp - 1; e <= exp + 2; e++) {
    for (const m of steps) {
      // 0.25 would need a second decimal the one-decimal labels do not print.
      if (m === 2.5 && e < 0) continue;
      const step = m * Math.pow(10, e);
      let lo = Math.floor(clean(d.min / step)) * step;
      if (opts.floor != null && lo < opts.floor) lo = opts.floor;
      const hi = Math.ceil(clean(d.max / step)) * step;
      const n = Math.round((hi - lo) / step);
      if (n >= 1 && n <= maxIntervals) {
        const ticks = Array.from({ length: n + 1 }, (_, i) => clean(lo + i * step));
        return { min: clean(lo), max: clean(hi), ticks };
      }
    }
  }
  return { min: d.min, max: d.max, ticks: [d.min, d.max] };
}

/**
 * The span a dot series may stretch the axis to: Tukey's fences (1.5 × IQR
 * past the quartiles). A half-logged day — 200 kcal at lunchtime, a day the
 * diary was abandoned — used to drag the maintenance axis from ~2,000 down to
 * 200 and press the line the chart exists to show into a ruler (sim review
 * 2026-10-06). Outside the fences a dot is drawn pinned to the edge, hollow,
 * and still reads its true value in the bubble and to a screen reader. Null
 * under four values (no quartiles worth the name).
 */
export function fencesOf(values: readonly (number | null | undefined)[]): Domain | null {
  const xs = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v)).sort((a, b) => a - b);
  if (xs.length < 4) return null;
  const q = (p: number) => {
    const i = (xs.length - 1) * p;
    const lo = Math.floor(i);
    const hi = Math.ceil(i);
    return xs[lo] + (xs[hi] - xs[lo]) * (i - lo);
  };
  const q1 = q(0.25);
  const q3 = q(0.75);
  const iqr = q3 - q1;
  return { min: q1 - 1.5 * iqr, max: q3 + 1.5 * iqr };
}

/**
 * The y axis a {@link TrendChart} draws, and how many dots fall off it — one
 * function, so the chart and its card's legend agree on whether the hollow
 * "off the scale" dot is there (S25 r8 TR-8: the legend never named it).
 * Lines and the reference always fit; a `clip` dot series stretches the axis
 * only to its outlier fences, and a dot past the snapped axis is pinned there.
 */
export function chartScale(
  lines: readonly (readonly (number | null | undefined)[])[],
  dots: readonly { values: readonly (number | null | undefined)[]; clip?: boolean }[],
  reference?: number,
): { min: number; max: number; ticks: number[]; offScale: number } | null {
  const dotSeries = dots.map((d) => {
    if (!d.clip) return d.values;
    const fence = fencesOf(d.values);
    return fence ? d.values.map((v) => (v == null || v < fence.min || v > fence.max ? null : v)) : d.values;
  });
  const all = [...lines, ...dotSeries, reference != null ? [reference] : []];
  const raw = domainOf(all, { minSpan: 2, padFrac: 0 });
  if (!raw) return null;
  const nonNegative = all.every((s) => s.every((v) => v == null || v >= 0));
  const scale = niceTicks(raw, { floor: nonNegative ? 0 : undefined });
  let offScale = 0;
  for (const d of dots) {
    if (!d.clip) continue;
    for (const v of d.values) if (typeof v === 'number' && Number.isFinite(v) && (v < scale.min || v > scale.max)) offScale++;
  }
  return { ...scale, offScale };
}

export function yAt(v: number, d: Domain, f: Frame): number {
  'worklet';
  const plotH = Math.max(0, f.height - f.padT - f.padB);
  const span = d.max - d.min || 1;
  return f.padT + plotH - ((v - d.min) / span) * plotH;
}

/** Each day's y, or null for a gap — the arrays the cursor dot reads. */
export function ysOf(values: readonly (number | null | undefined)[], d: Domain, f: Frame): (number | null)[] {
  return values.map((v) => (typeof v === 'number' && Number.isFinite(v) ? yAt(v, d, f) : null));
}

const fmt = (n: number) => n.toFixed(2);

export interface LinePaths {
  /** Segments whose END day is styled solid. */
  solid: string;
  /** Segments whose END day is styled dashed (a formula prior, a projection). */
  dashed: string;
  /** Faint bridges across gaps, when `bridgeGaps` was asked for. */
  bridges: string;
}

/**
 * SVG path data for one per-day series.
 *
 * A segment from day i−1 to day i takes day i's style, so a run that turns
 * from formula to measured changes style exactly where the source changed.
 * A null breaks the line; with `bridgeGaps` the two sides are joined by a
 * separate path the caller draws faint and dashed — "no reading here", stated
 * rather than hidden, and never mistaken for data.
 */
export function linePaths(
  values: readonly (number | null | undefined)[],
  d: Domain,
  f: Frame,
  opts: { dashedAt?: (i: number) => boolean; bridgeGaps?: boolean } = {},
): LinePaths {
  const n = values.length;
  const solid: string[] = [];
  const dashed: string[] = [];
  const bridges: string[] = [];
  let prev: { x: number; y: number } | null = null;
  let lastSeen: { x: number; y: number } | null = null;
  for (let i = 0; i < n; i++) {
    const v = values[i];
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      prev = null;
      continue;
    }
    const pt = { x: xAt(i, n, f), y: yAt(v, d, f) };
    if (prev) {
      const seg = `M ${fmt(prev.x)} ${fmt(prev.y)} L ${fmt(pt.x)} ${fmt(pt.y)}`;
      (opts.dashedAt?.(i) ? dashed : solid).push(seg);
    } else if (lastSeen && opts.bridgeGaps) {
      bridges.push(`M ${fmt(lastSeen.x)} ${fmt(lastSeen.y)} L ${fmt(pt.x)} ${fmt(pt.y)}`);
    }
    prev = pt;
    lastSeen = pt;
  }
  return { solid: solid.join(' '), dashed: dashed.join(' '), bridges: bridges.join(' ') };
}

/** The last finite value's index, or -1. */
export function lastIndexWithValue(values: readonly (number | null | undefined)[]): number {
  for (let i = values.length - 1; i >= 0; i--) {
    const v = values[i];
    if (typeof v === 'number' && Number.isFinite(v)) return i;
  }
  return -1;
}

/**
 * Every dot of one series as ONE filled path: a circle is two arcs. On 1Y the
 * three Trends charts drew a `<Circle>` per day — over a thousand SVG nodes
 * for three cards (re-score 3, Pf1). One node per series draws the same
 * pixels.
 */
export function dotsPath(pts: readonly { x: number; y: number }[], r: number): string {
  const d = fmt(2 * r);
  return pts.map((p) => `M ${fmt(p.x - r)} ${fmt(p.y)} a ${fmt(r)} ${fmt(r)} 0 1 0 ${d} 0 a ${fmt(r)} ${fmt(r)} 0 1 0 -${d} 0`).join(' ');
}

/**
 * Which days get a date under the axis: `count` evenly spaced indices, always
 * the first and the last. First-and-last alone left a 90-day axis to
 * guesswork (re-score 3, V3); Health labels its weeks and months.
 */
export function xTickIndices(n: number, count: number): number[] {
  if (n <= 0) return [];
  if (n === 1) return [0];
  const c = Math.max(2, Math.min(count, n));
  const out: number[] = [];
  for (let i = 0; i < c; i++) {
    const idx = Math.round((i * (n - 1)) / (c - 1));
    if (out[out.length - 1] !== idx) out.push(idx);
  }
  return out;
}

/** Rough advance width of a short label at `fontSize` — tabular numerals and
 *  short words; deliberately generous (a gutter a few dp too wide is harmless,
 *  one too narrow lets the label touch the data again). */
export function labelWidth(text: string, fontSize: number): number {
  return Math.ceil(text.length * fontSize * 0.62) + 4;
}

export interface LabelBox {
  /** Distance from the plot's left edge. */
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Where the reference line's label goes. It used to sit opaque, right-aligned,
 * directly ABOVE the line — over the newest days, which on an intake chart
 * cluster at the target by design, and over the endpoint dot for anyone whose
 * target is their maintenance (re-score 3, B1). Now four candidates — right
 * above, right below, left above, left below — are scored by how many points
 * fall inside each box, and the emptiest wins (ties keep that order, so an
 * empty chart reads exactly as before). `points` are in plot coordinates;
 * `minLeft` keeps the left candidates out of the tick gutter. A candidate the
 * edge clamp would push onto the line itself loses to any that does not.
 */
export function placeRefLabel(opts: {
  refY: number;
  labelW: number;
  labelH: number;
  width: number;
  height: number;
  minLeft: number;
  points: readonly { x: number; y: number }[];
  /** Points that cost more to cover (the endpoint the line exists to show). */
  heavy?: readonly { x: number; y: number }[];
  pad?: number;
  /** Only the two right-hand candidates: a stepped reference (S25 r24
   *  V23-1) is today's value only at its right end, so a label at the left
   *  floated over an earlier step it does not name. */
  rightOnly?: boolean;
}): LabelBox {
  const { refY, labelW, labelH, width, height, minLeft, points, heavy = [], pad = 3, rightOnly = false } = opts;
  const clampTop = (t: number) => Math.max(0, Math.min(height - labelH, t));
  const right = Math.max(minLeft, width - labelW - 2);
  const candidates: LabelBox[] = [
    { left: right, top: clampTop(refY - labelH), width: labelW, height: labelH },
    { left: right, top: clampTop(refY + 1), width: labelW, height: labelH },
    ...(rightOnly
      ? []
      : [
          { left: minLeft, top: clampTop(refY - labelH), width: labelW, height: labelH },
          { left: minLeft, top: clampTop(refY + 1), width: labelW, height: labelH },
        ]),
  ];
  const inside = (b: LabelBox, p: { x: number; y: number }) =>
    p.x >= b.left - pad && p.x <= b.left + b.width + pad && p.y >= b.top - pad && p.y <= b.top + b.height + pad;
  // A box the edge clamp pushed back ACROSS the line it names is never a
  // choice while one exists on the other side: a target near the top of the
  // domain (protein 145 on a 0–150 axis) clamped "above" to the plot's top
  // and printed the label on the dotted line (S21 simulator QA).
  const straddles = (b: LabelBox) => refY > b.top + 1 && refY < b.top + b.height - 1;
  let best = candidates[0];
  let bestScore = Infinity;
  for (const b of candidates) {
    let score = straddles(b) ? 10_000 : 0;
    for (const p of points) if (inside(b, p)) score++;
    for (const p of heavy) if (inside(b, p)) score += 100;
    if (score < bestScore) {
      best = b;
      bestScore = score;
    }
  }
  return best;
}

/**
 * Which row each vertical mark's label goes on (S25 r26 V25-1). Labels sat at
 * a fixed row under the plot's top: on a trip the maintenance line runs just
 * under the top of its axis, so "Held for travel →" on row 1 had the line
 * through its words and the milestone diamond on a letter. Each label keeps
 * its side of the mark; only its row moves. Candidates, in order: its own row
 * and the rows below it, then rows up from the plot's floor, then any row
 * above its own. The first one clear of the lines, the marks (diamonds, the
 * end dot), the boxes to avoid (the reference label) and the labels already
 * placed wins; with none clear, the least covered (a line or a mark costs
 * far more than a day's dot). Returns one `top` per label, in plot coordinates.
 */
/*
 * S25 r27 TR-26: a label that names a point ON a line (`nearY`: where that
 * line crosses its mark) tries the rows nearest that point first, so
 * "Measured from here →" sits at the maintenance line it marks — not down in
 * the logged dots, where the eye tied it to the dots. A day's dot now counts
 * by its drawn size (radius 2.5) plus the gap, so a row that only grazes one
 * is not "clear".
 */
export function placeAnnotationRows(opts: {
  labels: readonly { left: number; width: number; row?: number; nearY?: number }[];
  rowH: number;
  height: number;
  padT: number;
  padB: number;
  /** Each line's points, left to right; `null` breaks the line. */
  lines: readonly (readonly ({ x: number; y: number } | null)[])[];
  marks?: readonly { x: number; y: number }[];
  dots?: readonly { x: number; y: number }[];
  avoid?: readonly LabelBox[];
  pad?: number;
}): number[] {
  const { labels, rowH, height, padT, padB, lines, marks = [], dots = [], avoid = [], pad = 2 } = opts;
  const maxTop = Math.max(padT, height - padB - rowH);
  const rows = Math.max(1, Math.floor((maxTop - padT) / rowH) + 1);
  const overlaps = (a: LabelBox, b: LabelBox) =>
    a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;
  const near = (b: LabelBox, p: { x: number; y: number }, r: number) =>
    p.x >= b.left - r && p.x <= b.left + b.width + r && p.y >= b.top - r && p.y <= b.top + b.height + r;
  // How many line segments pass through the (padded) box. A segment is
  // clipped to the box's x span; a straight piece's y range there is its ends.
  const lineHits = (b: LabelBox) => {
    const x0 = b.left - pad;
    const x1 = b.left + b.width + pad;
    const y0 = b.top - pad;
    const y1 = b.top + b.height + pad;
    let hits = 0;
    for (const pts of lines) {
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1];
        const c = pts[i];
        if (!a || !c || c.x < x0 || a.x > x1) continue;
        const at = (x: number) => (c.x === a.x ? a.y : a.y + ((c.y - a.y) * (x - a.x)) / (c.x - a.x));
        const ya = at(Math.max(a.x, x0));
        const yc = at(Math.min(c.x, x1));
        if (Math.max(ya, yc) >= y0 && Math.min(ya, yc) <= y1) hits++;
      }
    }
    return hits;
  };
  const placed: LabelBox[] = [];
  return labels.map((l) => {
    const own = Math.min(Math.max(0, l.row ?? 0), rows - 1);
    const order: number[] = [];
    if (l.nearY != null && Number.isFinite(l.nearY)) {
      // Snug under the marked point, then snug over it, then every grid row
      // nearest it first (ties: the lower row). A label that asks for a later
      // row (the held mark, "a line under Measured from here", V24-2) tries
      // the places under the label before it first.
      const y = l.nearY;
      const prev = l.row && placed.length ? placed[placed.length - 1].top : -Infinity;
      const grid: number[] = [];
      for (let r = 0; r < rows; r++) grid.push(padT + r * rowH);
      grid.sort((a, b) => Math.abs(a + rowH / 2 - y) - Math.abs(b + rowH / 2 - y) || b - a);
      // Snug = the nearest top, in 1-pt steps away from the point, that the
      // line itself no longer crosses (it slopes across the label's width).
      const clearOfLines = (top: number, step: number) => {
        let t = top;
        for (let i = 0; i < rowH && t >= 0 && t <= maxTop; i++, t += step) {
          if (lineHits({ left: l.left, top: t, width: l.width, height: rowH }) === 0) return t;
        }
        return top;
      };
      const snug = [clearOfLines(y + SNUG, 1), clearOfLines(y - SNUG - rowH, -1)].filter((top) => top >= 0 && top <= maxTop);
      order.push(...[...snug, ...grid].filter((top) => top > prev), ...[...snug, ...grid].filter((top) => top <= prev));
    } else {
      for (let r = own; r < rows; r++) order.push(padT + r * rowH);
      for (let r = 0; r < rows - own; r++) order.push(maxTop - r * rowH);
      for (let r = own - 1; r >= 0; r--) order.push(padT + r * rowH);
    }
    let bestTop = order[0];
    let bestScore = Infinity;
    for (const top of order) {
      const box: LabelBox = { left: l.left, top, width: l.width, height: rowH };
      let score = 0;
      if (placed.some((p) => overlaps(p, box))) score += 10_000;
      if (avoid.some((p) => overlaps(p, box))) score += 1_000;
      score += lineHits(box) * 100;
      for (const m of marks) if (near(box, m, 5)) score += 100;
      for (const d of dots) if (near(box, d, l.nearY != null ? DOT_CLEAR : 2)) score += 1;
      if (score < bestScore) {
        bestScore = score;
        bestTop = top;
        if (score === 0) break;
      }
    }
    placed.push({ left: l.left, top: bestTop, width: l.width, height: rowH });
    return bestTop;
  });
}

/** A day's dot radius (2.5) plus a gap: how near a dot may come to a label
 *  that names a point on a line (TR-26). */
const DOT_CLEAR = 4.5;
/** The gap between a marked line and a label snug against it (TR-26). */
const SNUG = 3;

/**
 * A mark's dashed vertical guide, broken around the label boxes it would run
 * through (S25 r27 V26-1): the "Measured from here" guide spans the whole plot,
 * so no row could keep "Held for travel →" or "Range 1,500–2,300" off it, and
 * it split them ("fo|r", "1,|500"). The text keeps a clear gap instead, the
 * halo a stroke behind SVG text would give. Returns the [top, bottom] pieces
 * to draw, top to bottom.
 */
export function guideSegments(x: number, top: number, bottom: number, boxes: readonly LabelBox[], pad = 2): [number, number][] {
  const cuts = boxes
    .filter((b) => x > b.left - pad && x < b.left + b.width + pad)
    .map((b) => [b.top - pad, b.top + b.height + pad] as const)
    .sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  let y = top;
  for (const [c0, c1] of cuts) {
    if (c0 > y) out.push([y, Math.min(c0, bottom)]);
    y = Math.max(y, c1);
    if (y >= bottom) break;
  }
  if (y < bottom) out.push([y, bottom]);
  return out.filter(([a, b]) => b - a > 0.5);
}
