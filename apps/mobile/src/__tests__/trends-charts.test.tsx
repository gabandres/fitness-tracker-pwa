// `@/i18n` pulls in `@/lib/auth`, which imports firebase/auth — untranspiled
// ESM that jest cannot parse. Every screen test here stubs it for that reason.
jest.mock('@/lib/auth', () => ({
  useAuth: () => ({ user: { uid: 'u1' }, profile: null }),
}));

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useRouter: () => ({ push: mockPush, back: jest.fn(), replace: jest.fn() }),
}));

import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, renderWithProviders as render } from '@/test-utils';
import { SLEEP_WINDOW_DAYS, balanceVerdict, sleepWindow, type SleepEntry } from '@macrolog/core';
import { en } from '@/i18n/en';
import { ptBR } from '@/i18n/pt-BR';
import { esPR } from '@/i18n/es-PR';
import type { I18nKey, TFn } from '@/i18n';
import { TrendChart } from '@/components/charts/TrendChart';
import { chartScale, domainOf, indexAtX, linePaths, xAt } from '@/components/charts/chart-geometry';
import { maintenanceLine, slopeLabel, targetLine } from '@/components/charts/trend-copy';
import {
  ExpenditureCard,
  milestoneLegend,
  ProteinTrendCard,
  rangeDays,
  rangesFor,
  trailingMean,
  WeightTrendCard,
} from '@/components/charts/TrendsCharts';
import type { TdeeSeriesPoint } from '@macrolog/core';
import { SleepTrendsCard } from '@/components/SleepTrendsCard';
import type { SleepTrends } from '@/hooks/useSleepTrends';

/**
 * The Trends review of 2026-10-04: lines over time, the deficit against
 * maintenance, and charts a screen reader can step through. The arithmetic is
 * pinned in core (`tdee-series`, `weekly-insights`, `weekly-budget`); this is
 * the presentation contract.
 */

function tFor(dict: Record<string, string>): TFn {
  return ((key: I18nKey, params?: Record<string, string | number>) =>
    (dict[key] ?? key).replace(/\{(\w+)\}/g, (_, name: string) => String(params?.[name] ?? `{${name}}`))) as TFn;
}

describe('slopeLabel', () => {
  it('uses the locale decimal, not toFixed — "0,5 kg/sem" in pt-BR', () => {
    // −1.1 lb/wk ≈ −0.5 kg/wk.
    expect(slopeLabel(-1.1, 'metric', tFor(ptBR), 'pt-BR')).toBe('−0,5 kg/sem');
    expect(slopeLabel(-1.1, 'metric', tFor(en), 'en')).toBe('−0.5 kg/wk');
    expect(slopeLabel(0.8, 'us', tFor(esPR), 'es-PR')).toBe('+0.8 lb/sem');
  });

  it('keeps the steady threshold in pounds', () => {
    expect(slopeLabel(0.05, 'metric', tFor(en), 'en')).toBe(en['body.holdingSteady']);
  });
});

describe('the deficit lines', () => {
  const t = tFor(en);

  // The owner's device: maintenance 2,017, target 1,850, intake 1,849.
  it('says "under maintenance" for the real deficit, and "on target" for a 1 kcal gap', () => {
    expect(maintenanceLine(balanceVerdict(168), t, 'en')).toBe('168 kcal/day under maintenance');
    expect(targetLine(balanceVerdict(1), t, 'en')).toBe('On target');
  });

  it('never prints a sign glyph glued to "deficit"', () => {
    expect(maintenanceLine(balanceVerdict(-312), t, 'en')).toBe('312 kcal/day over maintenance');
    expect(targetLine(balanceVerdict(-312), t, 'en')).toBe('312 kcal over target');
    expect(targetLine(balanceVerdict(1200), tFor(ptBR), 'pt-BR')).toBe('1.200 kcal abaixo da meta');
  });
});

describe('chart geometry', () => {
  const frame = { width: 110, height: 50, padL: 5, padR: 5, padT: 5, padB: 5 };

  it('keeps a missing day at its x position instead of closing the gap', () => {
    // Day 1 is missing: day 2 still sits at x of index 2, not index 1.
    const d = domainOf([[10, null, 20]])!;
    const { solid, bridges } = linePaths([10, null, 20], d, frame, { bridgeGaps: true });
    expect(solid).toBe(''); // no two ADJACENT readings
    expect(bridges).toContain(`L ${xAt(2, 3, frame).toFixed(2)}`);
    expect(xAt(2, 3, frame)).toBe(105);
  });

  it('draws formula days dashed and measured days solid', () => {
    const d = domainOf([[1, 2, 3, 4]])!;
    const p = linePaths([1, 2, 3, 4], d, frame, { dashedAt: (i) => i <= 2 });
    expect(p.dashed.split('M').length - 1).toBe(2);
    expect(p.solid.split('M').length - 1).toBe(1);
  });

  it('maps a touch to the nearest day, clamped', () => {
    expect(indexAtX(-40, 10, frame)).toBe(0);
    expect(indexAtX(500, 10, frame)).toBe(9);
    expect(indexAtX(xAt(4, 10, frame) + 2, 10, frame)).toBe(4);
  });

  it('"All" is the account history inside the 90-day cap, never under a week', () => {
    expect(rangeDays('1m', 200, 90)).toBe(30);
    expect(rangeDays('3m', 10, 90)).toBe(90);
    expect(rangeDays('all', 40, 90)).toBe(40);
    expect(rangeDays('all', 400, 90)).toBe(90);
    expect(rangeDays('all', 2, 90)).toBe(7);
  });

  it('reaches a year behind the Pro cap, with 6M/1Y chips only where the cap reaches them', () => {
    expect(rangeDays('6m', 400, 365)).toBe(182);
    expect(rangeDays('1y', 400, 365)).toBe(365);
    expect(rangeDays('all', 400, 365)).toBe(365);
    expect(rangeDays('1y', 400, 90)).toBe(90);
    expect(rangesFor(90)).toEqual(['1m', '3m', 'all']);
    expect(rangesFor(365)).toEqual(['1m', '3m', '6m', '1y', 'all']);
  });
});

describe('trailingMean (the protein line)', () => {
  it('averages the days that have a value, skipping gaps rather than counting them as zero', () => {
    expect(trailingMean([null, 100, null, 140], 7)).toEqual([null, 100, 100, 120]);
    expect(trailingMean([100, 200, 300], 2)).toEqual([100, 150, 250]);
  });
});

describe('TrendChart marks drawn over a dot (S25 r11 TB-5)', () => {
  it('a milestone diamond stands in for the dot it covers — no sliver peeks out', async () => {
    const keys = ['2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04'];
    const view = await render(
      <TrendChart
        dateKeys={keys}
        lines={[{ key: 'avg', values: [150, 152, 154, 156], color: '#0a0' }]}
        // Day 2's dot sits a hair off the line, under the diamond; day 0's is clear.
        dots={[{ key: 'g', values: [130, null, 154.5, null], color: '#888' }]}
        markers={[{ index: 2 }]}
        summary="Protein"
        pointLabels={keys}
        formatY={(v) => String(Math.round(v))}
        testID="chart"
      />,
    );
    await fireEvent(view.getByTestId('chart-plot'), 'layout', { nativeEvent: { layout: { width: 300, height: 132 } } });
    const path = view.getByTestId('trend-chart-dots-g', { includeHiddenElements: true });
    // One dot drawn (day 0): a circle is one "M" and two arcs.
    expect((path.props.d as string).split('M').length - 1).toBe(1);
  });
});

describe('TrendChart accessibility', () => {
  const keys = ['2026-10-01', '2026-10-02', '2026-10-03'];
  const labels = ['Wed: 2,400', 'Thu: 2,410', 'Fri: 2,420'];

  async function renderChart(onOpen = jest.fn()) {
    const view = await render(
      <TrendChart
        dateKeys={keys}
        lines={[{ key: 'tdee', values: [2400, 2410, 2420], color: '#f00' }]}
        summary="Maintenance, last 3 days"
        pointLabels={labels}
        formatY={(v) => String(Math.round(v))}
        openDay={{ actionLabel: 'Open this day in History', onOpen }}
        testID="chart"
      />,
    );
    return { view, onOpen };
  }

  it('is one adjustable element: summary as label, the newest day as value', async () => {
    const { view } = await renderChart();
    const plot = view.getByTestId('chart-plot');
    expect(plot.props.accessible).toBe(true);
    expect(plot.props.accessibilityRole).toBe('adjustable');
    expect(plot.props.accessibilityLabel).toBe('Maintenance, last 3 days');
    expect(plot.props.accessibilityValue).toEqual({ text: 'Fri: 2,420' });
  });

  it('appends the chart type and the axis span, in the chart\'s own number format', async () => {
    const view = await render(
      <TrendChart
        dateKeys={keys}
        lines={[{ key: 'tdee', values: [2400, 2410, 2420], color: '#f00' }]}
        summary="Maintenance, last 3 days"
        pointLabels={labels}
        formatY={(v) => `#${Math.round(v)}`}
        describeSpan={(min, max) => `Line chart, from ${min} to ${max} kcal.`}
        testID="chart"
      />,
    );
    expect(view.getByTestId('chart-plot').props.accessibilityLabel).toMatch(
      /^Maintenance, last 3 days\. Line chart, from #\d+ to #\d+ kcal\.$/,
    );
  });

  it('steps a day at a time and stops at the ends', async () => {
    const { view } = await renderChart();
    const act = (name: string) =>
      fireEvent(view.getByTestId('chart-plot'), 'accessibilityAction', { nativeEvent: { actionName: name } });
    await act('decrement');
    expect(view.getByTestId('chart-plot').props.accessibilityValue).toEqual({ text: 'Thu: 2,410' });
    await act('decrement');
    await act('decrement');
    expect(view.getByTestId('chart-plot').props.accessibilityValue).toEqual({ text: 'Wed: 2,400' });
    await act('increment');
    expect(view.getByTestId('chart-plot').props.accessibilityValue).toEqual({ text: 'Thu: 2,410' });
  });

  it('offers "Open this day in History" as a custom action on the current day', async () => {
    const { view, onOpen } = await renderChart();
    const plot = view.getByTestId('chart-plot');
    expect(plot.props.accessibilityActions).toEqual(
      expect.arrayContaining([{ name: 'openDay', label: 'Open this day in History' }]),
    );
    await fireEvent(plot, 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } });
    await fireEvent(view.getByTestId('chart-plot'), 'accessibilityAction', { nativeEvent: { actionName: 'openDay' } });
    expect(onOpen).toHaveBeenCalledWith('2026-10-02');
  });
});

describe('TrendChart, sighted', () => {
  const keys = ['2026-10-01', '2026-10-02', '2026-10-03'];

  it('labels the middle of the axis too, not only its ends', async () => {
    const view = await render(
      <TrendChart
        dateKeys={keys}
        lines={[{ key: 'tdee', values: [2000, 2100, 2200], color: '#f00' }]}
        summary="s"
        pointLabels={['a', 'b', 'c']}
        formatY={(v) => String(Math.round(v))}
        testID="chart"
      />,
    );
    // The plot has no width in jest, so no geometry and no ticks — but the
    // element exists once laid out. Lay it out.
    await fireEvent(view.getByTestId('chart-plot'), 'layout', { nativeEvent: { layout: { width: 300, height: 132 } } });
    expect(view.getByTestId('chart-tick-mid', { includeHiddenElements: true })).toHaveTextContent('2100');
  });

  it('pins a milestone diamond ON the line, lifted only off the end dot (S25 r5 TR-7)', async () => {
    const view = await render(
      <TrendChart
        dateKeys={keys}
        // Flat, so every day's point is at one height.
        lines={[{ key: 'tdee', values: [2000, 2000, 2000], color: '#f00' }]}
        markers={[{ index: 1 }, { index: 2 }]}
        summary="s"
        pointLabels={['a', 'b', 'c']}
        formatY={(v) => String(Math.round(v))}
        testID="chart"
      />,
    );
    await fireEvent(view.getByTestId('chart-plot'), 'layout', { nativeEvent: { layout: { width: 300, height: 132 } } });
    const centre = (i: number) => {
      const r = view.getByTestId(`chart-milestone-${i}`, { includeHiddenElements: true });
      return Number(r.props.y) + Number(r.props.height) / 2;
    };
    // Day 1 sits on the line; day 2 (the end dot's) 10 pt above it — never
    // floating at a value the line does not have, as it did at "~2,850".
    expect(centre(2)).toBeCloseTo(centre(1) - 10, 5);
  });
});

describe('the maintenance chart says what is actually drawn (review S20, bug 7)', () => {
  const keys = ['2026-10-01', '2026-10-02', '2026-10-03'];
  const pt = (dateKey: string, kcal: number | null, source: TdeeSeriesPoint['source']): TdeeSeriesPoint =>
    ({ dateKey, kcal, source, ci95: null, holding: false }) as TdeeSeriesPoint;
  const base = {
    keys,
    intake: [1800, null, null],
    days: 3,
    milestones: {},
    range: '1m' as const,
    onRange: jest.fn(),
    cap: 365,
    onOpenDay: jest.fn(),
    t: tFor(en),
    locale: 'en' as const,
  };

  it('does not promise a target line when no target is drawn, and names a formula stretch', async () => {
    const series = [pt(keys[0], 2400, 'formula'), pt(keys[1], 2450, 'measured'), pt(keys[2], 2460, 'measured')];
    const view = await render(<ExpenditureCard {...base} series={series} target={0} />);
    const label = view.getByTestId('expenditure-chart-plot').props.accessibilityLabel as string;
    expect(label).toMatch(/Dashed stretches are the formula estimate/);
    expect(label).not.toMatch(/daily target/);
  });

  const k6 = ['2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04', '2026-10-05', '2026-10-06'];
  const drawLead = async (intake: (number | null)[]) => {
    const series = k6.map((k) => pt(k, 2400, 'formula'));
    const v = await render(<ExpenditureCard {...base} keys={k6} days={6} intake={intake} series={series} target={0} />);
    await fireEvent(v.getByTestId('expenditure-chart-plot'), 'layout', { nativeEvent: { layout: { width: 300, height: 132 } } });
    return v;
  };

  it('names a leading stretch with a line and no logged dots (S25 r7 TR-8)', async () => {
    const v = await drawLead([null, null, null, 1800, 1900, 2000]);
    expect(v.getByTestId('expenditure-chart-lead-note', { includeHiddenElements: true })).toHaveTextContent('No meals logged');
  });

  it('says nothing when the dots start with the line (S25 r7 TR-8)', async () => {
    const v = await drawLead([1700, 1800, null, 1800, 1900, 2000]);
    expect(v.queryByTestId('expenditure-chart-lead-note', { includeHiddenElements: true })).toBeNull();
  });

  it('shades the unlogged lead days and labels the band, not the baseline (S25 r11 TB-4)', async () => {
    // Eaten above the line, so the line runs low and the label takes the top.
    const v = await drawLead([null, null, null, 2800, 2900, 3000]);
    const band = v.getByTestId('expenditure-chart-lead-band', { includeHiddenElements: true });
    // From the plot's left edge to halfway into the first logged day: about
    // half the plot for three empty days of six.
    expect(Number(band.props.width)).toBeGreaterThan(100);
    expect(Number(band.props.width)).toBeLessThan(200);
    const note = v.getByTestId('expenditure-chart-lead-note', { includeHiddenElements: true });
    const top = (Array.isArray(note.props.style) ? Object.assign({}, ...note.props.style) : note.props.style).top as number;
    // At the band's top when the line leaves room there, not on the baseline.
    expect(top).toBeLessThan(40);
  });

  it('draws a formula day AFTER the measured run solid: dashed means the early prior only (S25 r11 TB-1)', async () => {
    const series = [pt(keys[0], 2400, 'measured'), pt(keys[1], 2450, 'measured'), pt(keys[2], 2460, 'formula')];
    const view = await render(<ExpenditureCard {...base} series={series} target={0} />);
    const label = view.getByTestId('expenditure-chart-plot').props.accessibilityLabel as string;
    expect(label).not.toMatch(/Dashed stretches/);
    expect(view.queryByText('Formula')).toBeNull();
  });

  // S25 r8 TR-8: the hollow dot pinned to the axis edge was in no legend, and
  // the milestone key was a sentence on a row of its own.
  it('counts the dots the axis pins to its edge, from the same maths the chart draws with', () => {
    const line = [2400, 2400, 2400, 2400, 2400, 2400];
    expect(chartScale([line], [{ values: [2000, 2050, 1980, 2020, 2010, 300], clip: true }])?.offScale).toBe(1);
    expect(chartScale([line], [{ values: [2000, 2050, 1980, 2020, 2010, 1990], clip: true }])?.offScale).toBe(0);
    // An unclipped series stretches the axis instead.
    expect(chartScale([line], [{ values: [2000, 2050, 1980, 2020, 2010, 300] }])?.offScale).toBe(0);
  });

  it('names the hollow "off the scale" dot in the legend only when one is drawn (S25 r8 TR-8)', async () => {
    const off = await drawLead([2000, 2050, 1980, 2020, 300, 2010]); // the last day is live, never drawn
    expect(off.getByTestId('expenditure-legend-offscale', { includeHiddenElements: true })).toHaveTextContent('Off the scale');
    expect(off.getAllByTestId('trend-chart-offscale', { includeHiddenElements: true }).length).toBeGreaterThan(0);
    const none = await drawLead([2000, 2050, 1980, 2020, 2010, 1990]);
    expect(none.queryByTestId('expenditure-legend-offscale', { includeHiddenElements: true })).toBeNull();
  });

  it('names no milestone in the legend; the glossary does (S25 r12 TR-1)', async () => {
    const series = k6.map((k) => pt(k, 2400, 'measured'));
    const v = await render(
      <ExpenditureCard {...base} keys={k6} days={6} intake={[2000, 2050, 1980, 2020, 2010, 1990]} series={series} target={0} milestones={{ 'first-weigh-in': new Date(2026, 9, 3, 9) }} />,
    );
    expect(v.queryByTestId('expenditure-legend-milestone', { includeHiddenElements: true })).toBeNull();
    expect(v.queryByText(/Milestone/, { includeHiddenElements: true })).toBeNull();
  });

  it('a seed-only account hears "no estimate yet", not "formula estimate"', async () => {
    const series = keys.map((k) => pt(k, null, 'seed'));
    const view = await render(<ExpenditureCard {...base} series={series} target={1850} />);
    const label = view.getByTestId('expenditure-chart-plot').props.accessibilityLabel as string;
    expect(label).toMatch(/no estimate yet/);
    expect(label).not.toMatch(/formula/);
  });

  it('hints that a day can be opened until one has been', async () => {
    const series = keys.map((k) => pt(k, 2400, 'measured'));
    const onOpenDay = jest.fn();
    const view = await render(<ExpenditureCard {...base} onOpenDay={onOpenDay} series={series} target={1850} />);
    expect(view.getByTestId('trends-open-day-hint', { includeHiddenElements: true })).toHaveTextContent('Tap a day to open it in History. Touch and hold, then drag, to read each day and milestone (◆).');
    await fireEvent(view.getByTestId('expenditure-chart-plot'), 'accessibilityAction', { nativeEvent: { actionName: 'openDay' } });
    expect(onOpenDay).toHaveBeenCalledWith('2026-10-03');
    expect(view.queryByTestId('trends-open-day-hint', { includeHiddenElements: true })).toBeNull();
  });
});

describe('the protein chart', () => {
  it('leaves today out (a lunchtime total is not a day) and counts target days on logged days', async () => {
    const keys = ['2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04'];
    const view = await render(
      <ProteinTrendCard
        keys={keys}
        protein={[150, null, 90, 20]}
        days={4}
        target={120}
        milestones={{}}
        onOpenDay={jest.fn()}
        t={tFor(en)}
        locale="en"
      />,
    );
    const plot = view.getByTestId('protein-trend-chart-plot');
    // Shorter than the 132 default (UX r5 ignia-t-trends-M-LEN-2-1).
    expect(StyleSheet.flatten(plot.props.style).height).toBeLessThanOrEqual(90);
    // The window sits beside the title, not on a line of its own.
    expect(view.getByTestId('protein-trend-window')).toHaveTextContent(/4 days/);
    // The summary, then the chart type and axis span for a reader without
    // the audio graph (standards sweep 2026-11-19).
    expect(plot.props.accessibilityLabel).toMatch(
      /^Protein over the last 4 days, 120 g a day on average on logged days\. The dotted line is your 120 g target; you reached it on 1 of 2 logged days\. Line chart, from \d+ to \d+ g\.$/,
    );
    // Today, the newest stop, is "in progress", not 20 g.
    expect(plot.props.accessibilityValue.text).toMatch(/today, still in progress/);
    // The top tick carries the unit (S25 r18 TR-11).
    await fireEvent(view.getByTestId('protein-trend-chart-plot'), 'layout', { nativeEvent: { layout: { width: 320, height: 132 } } });
    expect(view.getByTestId('protein-trend-chart-tick-0', { includeHiddenElements: true })).toHaveTextContent(/\d g$/);
  });

  it('shows today’s plan target and counts each day against its own target (S25 r22 V21-1)', async () => {
    const keys = ['2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04'];
    const view = await render(
      <ProteinTrendCard
        keys={keys}
        // Oct 1 is before the plan (usual 145 g): 150 is a hit. Oct 2–3 sit in
        // the plan (160 g): 155 is a miss, 165 a hit. Oct 4 is today.
        protein={[150, 155, 165, 20]}
        days={4}
        target={160}
        dayTargets={[145, 160, 160, 160]}
        milestones={{}}
        onOpenDay={jest.fn()}
        todayKey="2026-10-04"
        t={tFor(en)}
        locale="en"
      />,
    );
    const plot = view.getByTestId('protein-trend-chart-plot');
    // S25 r23 V22-1: the line is drawn per day too, so the dots and the count
    // agree, and the sentence says the line moves.
    expect(plot.props.accessibilityLabel).toMatch(/The dotted line is each day’s own target, 160 g now; you reached it on 2 of 3 logged days\./);
    await fireEvent(plot, 'layout', { nativeEvent: { layout: { width: 320, height: 132 } } });
    const steps = view.getByTestId('protein-trend-chart-ref-steps', { includeHiddenElements: true });
    // One riser: flat at 145, up halfway to Oct 2, flat at 160 to the edge.
    const d: string = steps.props.d;
    expect(d.match(/L/g)).toHaveLength(3);
    const ys = [...d.matchAll(/[ML][\d.]+ ([\d.]+)/g)].map((m) => Number(m[1]));
    expect(ys[0]).toBeGreaterThan(ys[ys.length - 1]);
    // S25 r24 V23-1: the label names the last step, so it sits at the right
    // end beside the 160 segment — never at the left over the 145 one.
    const label = view.getByTestId('protein-trend-chart-ref-label', { includeHiddenElements: true });
    const box = StyleSheet.flatten(label.props.style);
    expect(box.left).toBeGreaterThan(320 / 2);
    const lastY = ys[ys.length - 1];
    // Right on the 160 segment: just above it (or just below), not ~84 pt
    // lower on the 145 one.
    expect(Math.abs(box.top - lastY)).toBeLessThanOrEqual(30);
    expect(Math.abs(box.top - ys[0])).toBeGreaterThan(60);
    // S25 r25 V24-1: the legend says why the line steps, and when.
    expect(view.getByTestId('protein-legend-target-step', { includeHiddenElements: true })).toHaveTextContent('Target 145 g, 160 g from Oct 2');
  });

  it('a target that did not move keeps one flat line (S25 r23 V22-1)', async () => {
    const keys = ['2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04'];
    const view = await render(
      <ProteinTrendCard
        keys={keys}
        protein={[150, 155, 165, 20]}
        days={4}
        target={160}
        dayTargets={[160, 160, 160, 160]}
        milestones={{}}
        onOpenDay={jest.fn()}
        todayKey="2026-10-04"
        t={tFor(en)}
        locale="en"
      />,
    );
    const plot = view.getByTestId('protein-trend-chart-plot');
    expect(plot.props.accessibilityLabel).toMatch(/The dotted line is your 160 g target/);
    await fireEvent(plot, 'layout', { nativeEvent: { layout: { width: 320, height: 132 } } });
    expect(view.queryByTestId('protein-trend-chart-ref-steps', { includeHiddenElements: true })).toBeNull();
    expect(view.queryByTestId('protein-legend-target-step', { includeHiddenElements: true })).toBeNull();
  });

  it('draws no milestone key row under the legend (S25 r12 TR-1)', async () => {
    const keys = ['2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04'];
    const card = (when: Date) => (
      <ProteinTrendCard
        keys={keys}
        protein={[150, 140, 130, 20]}
        days={4}
        target={120}
        milestones={{ 'first-weigh-in': when }}
        onOpenDay={jest.fn()}
        todayKey="2026-10-04"
        t={tFor(en)}
        locale="en"
      />
    );
    // The diamond is drawn after layout ("pins a milestone diamond ON the line").
    const earlier = await render(card(new Date(2026, 9, 2, 9)));
    // How to read one lives in the glossary, not a row on every card.
    expect(earlier.queryByTestId('protein-milestone-key', { includeHiddenElements: true })).toBeNull();
    expect(earlier.queryByText(/touch and hold, then drag to it/, { includeHiddenElements: true })).toBeNull();
    // …but the legend names the mark it draws, as the maintenance hint does (S25 r14 TR-2).
    // By its name, not a bare "◆ Milestone" (S25 r20 TR-16).
    expect(earlier.getByTestId('protein-legend-milestone', { includeHiddenElements: true })).toHaveTextContent('◆ Milestone: First weigh-in');
    // No diamond on screen, no word for it.
    const none = await render(card(new Date(2026, 8, 1, 9)));
    expect(none.queryByTestId('protein-legend-milestone', { includeHiddenElements: true })).toBeNull();
  });
});

describe('the ◆ legend names its milestone (S25 r20 TR-16)', () => {
  const t = tFor(en);
  it('one milestone on the chart: its name; several: how to read them; none: nothing', () => {
    expect(milestoneLegend([{ index: 1 }], [undefined, ['first-weigh-in']], t)).toBe('◆ Milestone: First weigh-in');
    expect(milestoneLegend([{ index: 0 }, { index: 1 }], [['first-weigh-in'], ['first-weigh-in']], t)).toBe('◆ Milestone: First weigh-in');
    expect(milestoneLegend([{ index: 0 }], [['first-weigh-in', 'streak-7']], t)).toBe('◆ Milestones: touch and hold one to read it');
    expect(milestoneLegend([], [['first-weigh-in']], t)).toBeNull();
  });

  // S25 r23 TR-21: while the first chart's hint shows (it says how to read a
  // ◆), the legends below do not say it again.
  it('says the gesture once: bare while the first chart\'s hint is on screen', () => {
    expect(milestoneLegend([{ index: 0 }], [['first-weigh-in', 'streak-7']], t, true)).toBe('◆ Milestones');
    expect(milestoneLegend([{ index: 1 }], [undefined, ['first-weigh-in']], t, true)).toBe('◆ Milestone: First weigh-in');
  });
});

describe('the weight card names one window (S25 r3 TR-5)', () => {
  const keys = ['2026-10-01', '2026-10-02', '2026-10-03'];
  const props = {
    keys,
    series: keys.map(() => ({ scale: 180, trend: 180 }) as never),
    days: 3,
    unitSystem: 'us' as const,
    milestones: {},
    onOpenBody: jest.fn(),
    onOpenDay: jest.fn(),
    t: tFor(en),
    locale: 'en' as const,
  };
  // S25 r18 TR-13: the pace is the lead's and Body's; this card says where
  // the trend stands, beside the chart's own window.
  it('says the trend weight now, not the pace a third time', async () => {
    const view = await render(<WeightTrendCard {...props} paceLbPerWeek={-1.4} />);
    expect(view.getByTestId('weight-trend-readout')).toHaveTextContent(/^Trend now \d+\.\d lb$/);
    expect(view.queryByText(/Losing 1.4 lb a week/)).toBeNull();
    expect(view.getByTestId('weight-trend-window')).toBeTruthy();
  });
  it('without a pace the window caption stays', async () => {
    const view = await render(<WeightTrendCard {...props} />);
    expect(view.getByTestId('weight-trend-window')).toHaveTextContent('Last 3 days');
  });
  // S25 r20 V16-5: weigh-ins logged on a trip stay out of the trend; they are
  // drawn hollow, as their own series, and the legend names them.
  it('draws trip weigh-ins hollow and names them in the legend', async () => {
    const trip = [{ start: '2026-10-03', end: '2026-10-09' }] as never;
    const view = await render(<WeightTrendCard {...props} tripPeriods={trip} />);
    expect(view.getByTestId('weight-legend-trip', { includeHiddenElements: true })).toHaveTextContent('Trip weigh-ins');
    await fireEvent(view.getByTestId('weight-trend-chart-plot'), 'layout', { nativeEvent: { layout: { width: 320, height: 132 } } });
    // A hollow series has only the stroked path (its filled one is empty).
    const tripDots = view.getAllByTestId('trend-chart-dots-trip', { includeHiddenElements: true });
    expect(JSON.stringify(tripDots.map((n) => n.props))).toMatch(/strokeWidth/);
    // The home weigh-ins stay filled dots.
    expect(view.getAllByTestId('trend-chart-dots-scale', { includeHiddenElements: true }).length).toBeGreaterThan(0);
    // No trip in the window: no legend entry, one series.
    const none = await render(<WeightTrendCard {...props} tripPeriods={[{ start: '2026-11-01', end: '2026-11-05' }] as never} />);
    expect(none.queryByTestId('weight-legend-trip', { includeHiddenElements: true })).toBeNull();
    expect(none.queryByTestId('weight-trip-note')).toBeNull();
  });
  // S25 r21 V16-5: at rest the trip dots (the newest) and the legend sat in
  // the tab bar's fade; the card says it above the chart, where it is seen.
  it('says above the chart that trip weigh-ins stay out of the trend', async () => {
    const trip = [{ start: '2026-10-03', end: '2026-10-09' }] as never;
    const view = await render(<WeightTrendCard {...props} tripPeriods={trip} />);
    expect(view.getByTestId('weight-trip-note')).toHaveTextContent('Trip weigh-ins (hollow dots) stay out of the trend line.');
    const ids: string[] = [];
    const walk = (n: { props?: { testID?: string }; children?: unknown[] } | string) => {
      if (typeof n === 'string') return;
      if (n.props?.testID) ids.push(n.props.testID);
      (n.children ?? []).forEach((c) => walk(c as never));
    };
    walk(view.toJSON() as never);
    expect(ids.indexOf('weight-trip-note')).toBeLessThan(ids.indexOf('weight-trend-chart'));
  });
});

describe('empty charts offer the next action (standards sweep 2026-11-19)', () => {
  const keys = ['2026-10-01', '2026-10-02', '2026-10-03'];

  it('the protein empty state keeps its sentence and adds "Log food"', async () => {
    const onLogFood = jest.fn();
    const view = await render(
      <ProteinTrendCard keys={keys} protein={[null, null, null]} days={3} target={0} milestones={{}} onOpenDay={jest.fn()} onLogFood={onLogFood} t={tFor(en)} locale="en" />,
    );
    expect(view.getByText('No food logged in the last 3 days.')).toBeTruthy();
    const btn = view.getByTestId('protein-trend-empty-log');
    expect(btn).toHaveTextContent('Log food');
    await fireEvent.press(btn);
    expect(onLogFood).toHaveBeenCalled();
  });

  it('the weight empty state keeps its sentence and adds "Log weight"', async () => {
    const onLogWeight = jest.fn();
    const view = await render(
      <WeightTrendCard
        keys={keys}
        series={keys.map(() => ({ scale: null, trend: null }) as never)}
        days={3}
        unitSystem="us"
        milestones={{}}
        onOpenBody={jest.fn()}
        onLogWeight={onLogWeight}
        onOpenDay={jest.fn()}
        t={tFor(en)}
        locale="en"
      />,
    );
    expect(view.getByTestId('weight-trend-empty')).toHaveTextContent(/No weigh-ins in the last 3 days\./);
    await fireEvent.press(view.getByTestId('weight-trend-empty-log'));
    expect(onLogWeight).toHaveBeenCalled();
  });

  it('the weight link\'s name starts with what it shows (WCAG 2.5.3)', async () => {
    const view = await render(
      <WeightTrendCard
        keys={keys}
        series={keys.map(() => ({ scale: 180, trend: 180 }) as never)}
        days={3}
        unitSystem="us"
        milestones={{}}
        onOpenBody={jest.fn()}
        onOpenDay={jest.fn()}
        t={tFor(en)}
        locale="en"
      />,
    );
    const link = view.getByTestId('weight-trend-open-body');
    expect(String(link.props.accessibilityLabel).startsWith(en['trends.openBodyShort'])).toBe(true);
  });
});

describe('habit strips are adjustable too', () => {
  const key = (i: number) => `2026-03-${String(i + 1).padStart(2, '0')}`;
  const keys = Array.from({ length: SLEEP_WINDOW_DAYS }, (_, i) => key(i));

  it('the sleep strip reads a summary, then a night at a time', async () => {
    const sleepByDay: Record<string, SleepEntry> = {};
    for (let i = 0; i < 5; i++) sleepByDay[key(i)] = { hours: 6.5, source: 'import' };
    const state: SleepTrends = { kind: 'card', window: sleepWindow(sleepByDay, keys), contrast: null };
    const view = await render(<SleepTrendsCard sleep={state} />);
    const strip = view.getByTestId('sleep-strip');
    expect(strip.props.accessibilityRole).toBe('adjustable');
    expect(strip.props.accessibilityLabel).toMatch(/^Sleep, last 14 nights\. Median 6\sh\s30\smin, 5 nights with a reading\.$/);
    // The newest night has no reading.
    expect(strip.props.accessibilityValue.text).toMatch(/: no reading$/);
    for (let i = 0; i < SLEEP_WINDOW_DAYS - 1; i++) {
      await fireEvent(view.getByTestId('sleep-strip'), 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } });
    }
    expect(view.getByTestId('sleep-strip').props.accessibilityValue.text).toMatch(/: 6\sh\s30\smin$/);
  });

  it('a night opens its day in History — by tap and by the rotor action — and the strip names its dates', async () => {
    mockPush.mockClear();
    const sleepByDay: Record<string, SleepEntry> = {};
    for (let i = 0; i < 5; i++) sleepByDay[key(i)] = { hours: 6.5, source: 'import' };
    const state: SleepTrends = { kind: 'card', window: sleepWindow(sleepByDay, keys), contrast: null };
    const view = await render(<SleepTrendsCard sleep={state} />);
    // ONE press target for the strip (S25 AND-9): the tap's x picks the night.
    const press = view.getByTestId('sleep-strip-press');
    expect(press.props.accessible).toBe(false);
    await fireEvent(press, 'layout', { nativeEvent: { layout: { width: 140, height: 64 } } });
    await fireEvent.press(press, { nativeEvent: { locationX: 25 } });
    expect(mockPush).toHaveBeenCalledWith(`/history/${key(2)}`);
    const strip = view.getByTestId('sleep-strip');
    expect(strip.props.accessibilityActions).toEqual(expect.arrayContaining([{ name: 'openDay', label: 'Open this day in History' }]));
    await fireEvent(strip, 'accessibilityAction', { nativeEvent: { actionName: 'openDay' } });
    expect(mockPush).toHaveBeenLastCalledWith(`/history/${key(SLEEP_WINDOW_DAYS - 1)}`);
    expect(view.getByText('Mar 1', { includeHiddenElements: true })).toBeTruthy();
    expect(view.getByText('Mar 14', { includeHiddenElements: true })).toBeTruthy();
  });
});
