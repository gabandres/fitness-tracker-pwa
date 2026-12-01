import { type DatedWeight, addDays, calendarDateKey, parseYmd } from '@macrolog/core';
import { niceTicks } from '@/components/charts/chart-geometry';

/**
 * The Body weight chart's geometry — pure, so the one part of a chart a unit
 * test CAN see (RNTL runs no layout and no gesture) is pinned by one.
 *
 * X is TIME, not index. The old sparkline spaced readings evenly, so a week of
 * daily weigh-ins and a month with three looked the same width and a slope
 * across a gap was a lie. On a dated axis a gap is a gap.
 */

export interface ChartFrame {
  width: number;
  height: number;
  padL: number;
  padR: number;
  padT: number;
  padB: number;
}

export interface WeightChartGeometry {
  /** x of every reading, ascending, aligned with `points`. */
  xs: number[];
  /** y of every reading. */
  ys: number[];
  /** y of the trend at every reading — where the scrub dot sits. */
  trendYs: number[];
  /** SVG path for the trend line. */
  trendPath: string;
  /** SVG path for the dashed forecast, or ''. */
  forecastPath: string;
  /** y of the goal line, or null when there is no goal or it is far outside
   *  the readings (a goal 40 lb away would flatten the line to nothing). */
  goalY: number | null;
  /** Which edge a goal too far away to draw lies past — the chart names it
   *  there rather than leaving the goal off one range and on another. */
  goalOff: 'below' | 'above' | null;
  /** The y domain actually drawn, in lb. */
  minLb: number;
  maxLb: number;
  /** The middle of that domain and where it sits — the mid gridline and its
   *  label (Body re-score: min and max alone left a 140 pt axis unreadable). */
  midLb: number;
  midY: number;
  /** The day at the horizontal middle of the plot, for the middle x label.
   *  null when the plot spans a single day (there is no middle to name). */
  midDateKey: string | null;
  /** The last day the x domain reaches: the end of the dashed projection when
   *  there is one, else the newest reading (S25 TB-2). */
  endDateKey: string;
  /** Whether the domain runs past the newest reading (a projection). */
  projected: boolean;
  /** One gridline per round value, top first, when `axisUnitLb` asked for
   *  them — `value` in the DISPLAY unit, `y` in the frame. Empty otherwise. */
  ticks: { value: number; y: number }[];
}

const DAY_MS = 86_400_000;

function dayIndex(key: string): number {
  return Math.round(parseYmd(key).getTime() / DAY_MS);
}

/**
 * Lay the series out in `frame`.
 *
 * @param forecastDays days of dashed projection past the last trend point
 *   along `slopeLbPerWeek` (0 for none) — the x domain stretches to hold it.
 * @param goalLb drawn only when within half a span of the readings, so a far
 *   goal never compresses the line it is meant to sit beside.
 */
export function weightChartGeometry(
  points: readonly DatedWeight[],
  trend: readonly DatedWeight[],
  frame: ChartFrame,
  opts: {
    goalLb?: number | null;
    slopeLbPerWeek?: number | null;
    forecastDays?: number;
    /** Where the dash ENDS instead of `forecastDays` along the slope: the
     *  goal at the date the hero names ("172 lb around Jan 4"), so the dash
     *  meets the goal line where the sentence says it will (S25 r6 BD-1).
     *  It ended 28 days out at ~174, short of both. Needs a slope too. */
    forecastTo?: DatedWeight | null;
    /** Pounds in one DISPLAY unit (1 for lb, 2.20462 for kg). Given, the y
     *  domain snaps to round values in that unit — 0.5 / 1 / 2 / 5 steps, the
     *  Trends charts' `niceTicks` — and `ticks` lists them. The Body chart's
     *  axis read "184.6 / 181.0 / 177.5", the raw data extent and its middle
     *  (S21 simulator QA). Omitted, the domain is the data's, as before. */
    axisUnitLb?: number;
  } = {},
): WeightChartGeometry | null {
  if (points.length === 0 || frame.width <= 0) return null;
  const forecastDays = opts.slopeLbPerWeek != null ? (opts.forecastDays ?? 0) : 0;
  const lastTrend = trend[trend.length - 1];
  const forecastTo = opts.slopeLbPerWeek != null ? opts.forecastTo : null;
  const forecast: DatedWeight[] =
    forecastTo && lastTrend && forecastTo.dateKey > lastTrend.dateKey
      ? [lastTrend, forecastTo]
      : forecastDays > 0 && lastTrend
      ? [
          lastTrend,
          {
            dateKey: calendarDateKey(addDays(parseYmd(lastTrend.dateKey), forecastDays)),
            weightLb: lastTrend.weightLb + ((opts.slopeLbPerWeek as number) / 7) * forecastDays,
          },
        ]
      : [];

  const values = [...points.map((p) => p.weightLb), ...trend.map((p) => p.weightLb), ...forecast.map((p) => p.weightLb)];
  let minLb = Math.min(...values);
  let maxLb = Math.max(...values);
  const goal = opts.goalLb;
  if (goal != null && Number.isFinite(goal)) {
    // Within one span of the readings it is drawn (S25 r2 TB-15: half a span
    // dropped the goal on 6M, where no dash stretches the axis toward it);
    // further out, `goalOff` says which edge it lies past.
    const span = Math.max(1, maxLb - minLb);
    if (goal >= minLb - span && goal <= maxLb + span) {
      minLb = Math.min(minLb, goal);
      maxLb = Math.max(maxLb, goal);
    }
  }
  // A floor on the span: three identical readings must draw a flat line in the
  // middle, not divide by zero, and a 0.2 lb wobble must not fill the height.
  if (maxLb - minLb < 2) {
    const mid = (maxLb + minLb) / 2;
    minLb = mid - 1;
    maxLb = mid + 1;
  }

  let tickValues: number[] = [];
  const u = opts.axisUnitLb;
  if (u != null && u > 0) {
    const nice = niceTicks({ min: minLb / u, max: maxLb / u }, { steps: [1, 2, 5] });
    minLb = nice.min * u;
    maxLb = nice.max * u;
    tickValues = nice.ticks;
  }

  const first = dayIndex(points[0].dateKey);
  const lastKey = forecast.length ? forecast[forecast.length - 1].dateKey : points[points.length - 1].dateKey;
  const spanDays = Math.max(0, dayIndex(lastKey) - first);
  const plotW = frame.width - frame.padL - frame.padR;
  const plotH = frame.height - frame.padT - frame.padB;
  const xAt = (key: string): number =>
    spanDays === 0 ? frame.padL + plotW / 2 : frame.padL + ((dayIndex(key) - first) / spanDays) * plotW;
  const yAt = (lb: number): number => frame.padT + (1 - (lb - minLb) / (maxLb - minLb)) * plotH;

  const path = (pts: readonly DatedWeight[]): string =>
    pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xAt(p.dateKey).toFixed(2)} ${yAt(p.weightLb).toFixed(2)}`).join(' ');

  const trendByKey = new Map(trend.map((p) => [p.dateKey, p.weightLb]));
  const midLb = (minLb + maxLb) / 2;
  return {
    xs: points.map((p) => xAt(p.dateKey)),
    ys: points.map((p) => yAt(p.weightLb)),
    trendYs: points.map((p) => yAt(trendByKey.get(p.dateKey) ?? p.weightLb)),
    trendPath: trend.length >= 2 ? path(trend) : '',
    forecastPath: forecast.length === 2 ? path(forecast) : '',
    goalY: goal != null && goal >= minLb && goal <= maxLb ? yAt(goal) : null,
    goalOff: goal == null || !Number.isFinite(goal) ? null : goal < minLb ? 'below' : goal > maxLb ? 'above' : null,
    minLb,
    maxLb,
    midLb,
    midY: yAt(midLb),
    midDateKey: spanDays >= 2 ? calendarDateKey(addDays(parseYmd(points[0].dateKey), Math.round(spanDays / 2))) : null,
    endDateKey: lastKey,
    projected: forecast.length === 2,
    ticks: tickValues.map((value) => ({ value, y: yAt(value * (u as number)) })).reverse(),
  };
}

/**
 * Every reading's dot as ONE path (Body re-score, Pf): two half-circle arcs
 * per point. "All" on a four-year daily weigher was ~1,400 `<Circle>`
 * elements, each its own native view on Fabric; one `<Path>` is one.
 *
 * `minGap` (pt, default 0 = every dot) skips a dot whose centre is closer than
 * that to the last one DRAWN (re-score 3, Pf): past a year of daily readings
 * neighbours overlap almost entirely, so the skipped ones were invisible and
 * the path was twice the string it needed to be. Measured from the last drawn
 * dot, not the last reading, so a run of near-identical days cannot chain
 * into a gap.
 */
export function dotsPath(xs: readonly number[], ys: readonly number[], r: number, minGap = 0): string {
  const parts: string[] = [];
  const d = (2 * r).toFixed(2);
  const rr = r.toFixed(2);
  let lastX = Number.NaN;
  let lastY = Number.NaN;
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i];
    const y = ys[i];
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    if (minGap > 0 && Math.hypot(x - lastX, y - lastY) < minGap) continue;
    lastX = x;
    lastY = y;
    parts.push(`M ${(x - r).toFixed(2)} ${y.toFixed(2)} a ${rr} ${rr} 0 1 0 ${d} 0 a ${rr} ${rr} 0 1 0 -${d} 0`);
  }
  return parts.join(' ');
}

export interface XAxisLabel {
  key: 'start' | 'mid' | 'now' | 'end';
  text: string;
  /** Left edge, in the same frame as the plot (0 = the chart's left edge). */
  left: number;
  width: number;
}

/**
 * The x-axis labels, IN DATE ORDER (S25 TB-2). With a projection the axis
 * read "Nov 3 · Dec 1 · Nov 30": the middle label was the middle of a domain
 * that runs four weeks past today, and the right-hand label was the newest
 * reading pinned to the far edge, where the dash ends. Now:
 *
 * - projected: start at the left, the newest reading ("Today") centred under
 *   its dot, the projection's end at the right;
 * - not projected: start, middle, newest — the newest sits at the right edge,
 *   which is where its dot is.
 *
 * Widths are estimates (`measure`), so labels are clamped to the plot and
 * kept `gap` apart; when "now" cannot fit between the two ends the START label
 * gives way — today and where the dash ends are the two the dash is about.
 */
export function xAxisLabels(opts: {
  plotLeft: number;
  plotRight: number;
  /** x of the newest reading, in the frame. */
  nowX: number;
  start: string;
  mid: string | null;
  now: string;
  /** The projection's last day, when the domain is projected. */
  end: string | null;
  measure: (text: string) => number;
  gap?: number;
}): XAxisLabel[] {
  const gap = opts.gap ?? 6;
  const { plotLeft, plotRight } = opts;
  const startW = opts.measure(opts.start);
  const start: XAxisLabel = { key: 'start', text: opts.start, left: plotLeft, width: startW };
  if (opts.end == null) {
    const nowW = opts.measure(opts.now);
    const out: XAxisLabel[] = [start];
    if (opts.mid != null) {
      const midW = opts.measure(opts.mid);
      const left = (plotLeft + plotRight) / 2 - midW / 2;
      if (left >= plotLeft + startW + gap && left + midW <= plotRight - nowW - gap) out.push({ key: 'mid', text: opts.mid, left, width: midW });
    }
    out.push({ key: 'now', text: opts.now, left: plotRight - nowW, width: nowW });
    return out;
  }
  const endW = opts.measure(opts.end);
  const end: XAxisLabel = { key: 'end', text: opts.end, left: plotRight - endW, width: endW };
  const nowW = opts.measure(opts.now);
  const hi = end.left - gap - nowW;
  const lo = plotLeft + startW + gap;
  const centred = opts.nowX - nowW / 2;
  if (lo <= hi) {
    return [start, { key: 'now', text: opts.now, left: Math.min(hi, Math.max(lo, centred)), width: nowW }, end];
  }
  // No room for all three: drop the start, keep today under its dot.
  return [{ key: 'now', text: opts.now, left: Math.min(hi, Math.max(plotLeft, centred)), width: nowW }, end];
}

/** Nearest reading to `x`, by binary search over ascending `xs`. A worklet:
 *  the scrub calls it on the UI thread on every finger move. */
export function nearestIndex(xs: readonly number[], x: number): number {
  'worklet';
  const n = xs.length;
  if (n === 0) return -1;
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] < x) lo = mid;
    else hi = mid;
  }
  return Math.abs(xs[lo] - x) <= Math.abs(xs[hi] - x) ? lo : hi;
}
