// `@/i18n` pulls in `@/lib/auth`, which imports firebase/auth — untranspiled
// ESM that jest cannot parse. Every screen test here stubs it for that reason.
jest.mock('@/lib/auth', () => ({
  useAuth: () => ({ user: { uid: 'u1' }, profile: null }),
}));

import React from 'react';
import type { TdeeSeriesPoint, WeightSeriesPoint } from '@macrolog/core';
import { fireEvent, renderWithProviders as render } from '@/test-utils';
import { en } from '@/i18n/en';
import { esPR } from '@/i18n/es-PR';
import { ptBR } from '@/i18n/pt-BR';
import type { I18nKey, TFn } from '@/i18n';
import { formatDate, formatNumber } from '@/lib/date-format';
import { parseYmd } from '@macrolog/core';
import { TrendChart } from '@/components/charts/TrendChart';
import { dotsPath, guideSegments, labelWidth, placeAnnotationRows, placeRefLabel, xTickIndices } from '@/components/charts/chart-geometry';
import { chartDate, chartNumber, signedNumber } from '@/components/charts/chart-format';
import { ExpenditureCard, ProteinTrendCard, WeightTrendCard, liveIndex } from '@/components/charts/TrendsCharts';

/**
 * Trends re-score 3, the presentation: nothing drawn over the data (B1/V1),
 * no reserved bubble band (V2), more than two dates (V3), one path per dot
 * series (Pf1), a visible change readout (U1), the range on every card (U4),
 * carbs and fat over time (U3), the live day by the user's boundary (B4/B6),
 * a seed-only account's words in sight (C2) and the formula→measured mark.
 */

function tFor(dict: Record<string, string>): TFn {
  return ((key: I18nKey, params?: Record<string, string | number>) =>
    (dict[key] ?? key).replace(/\{(\w+)\}/g, (_, name: string) => String(params?.[name] ?? `{${name}}`))) as TFn;
}

const t = tFor(en);

function keysEnding(last: string, n: number): string[] {
  const end = parseYmd(last);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(end.getFullYear(), end.getMonth(), end.getDate() - (n - 1 - i));
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
}

const pt = (dateKey: string, kcal: number | null, source: TdeeSeriesPoint['source']): TdeeSeriesPoint =>
  ({ dateKey, kcal, source, ci95: null, holding: false }) as TdeeSeriesPoint;

describe('geometry', () => {
  it('xTickIndices: evenly spaced, always first and last, never more than there are days', () => {
    expect(xTickIndices(30, 4)).toEqual([0, 10, 19, 29]);
    expect(xTickIndices(3, 5)).toEqual([0, 1, 2]);
    expect(xTickIndices(1, 4)).toEqual([0]);
    expect(xTickIndices(0, 4)).toEqual([]);
  });

  it('dotsPath: one subpath per point, a circle in two arcs', () => {
    const d = dotsPath([{ x: 10, y: 20 }, { x: 30, y: 40 }], 2);
    expect(d.match(/M /g)).toHaveLength(2);
    expect(d.startsWith('M 8.00 20.00 a 2.00 2.00 0 1 0 4.00 0')).toBe(true);
  });

  it('placeRefLabel: above the line at the right by default, elsewhere when that covers the data', () => {
    const base = { refY: 60, labelW: 80, labelH: 16, width: 300, height: 132, minLeft: 34 };
    expect(placeRefLabel({ ...base, points: [] })).toEqual({ left: 218, top: 44, width: 80, height: 16 });
    // The newest days sit just above the target, under the default box.
    const crowded = [250, 260, 270, 280, 290].map((x) => ({ x, y: 52 }));
    expect(placeRefLabel({ ...base, points: crowded })).toEqual({ left: 218, top: 61, width: 80, height: 16 });
    // The endpoint dot outweighs any number of plain points.
    const endpoint = [{ x: 294, y: 66 }];
    const box = placeRefLabel({ ...base, points: crowded, heavy: endpoint });
    expect(box.left).toBe(34);
    // A stepped target (S25 r24 V23-1) keeps its label at the right end even
    // then: at the left it would sit over an earlier step it does not name.
    const stepped = placeRefLabel({ ...base, points: crowded, heavy: endpoint, rightOnly: true });
    expect(stepped.left).toBe(218);
  });

  it('placeRefLabel: never on the line when the target sits at the top of the plot', () => {
    // S21 QA: protein target 145 on a 0–150 axis — "above" clamps to the
    // plot's top edge and lands on the dotted line, so it goes below instead.
    const box = placeRefLabel({ refY: 12, labelW: 80, labelH: 16, width: 300, height: 132, minLeft: 34, points: [] });
    expect(box.top).toBe(13);
    expect(box.top >= 12 || box.top + box.height <= 12).toBe(true);
  });

  // S25 r26 V25-1: "Held for travel →" sat on row 1, which on a trip is where
  // the maintenance line runs — the line struck through it and the diamond
  // sat on a letter. A label moves down to the first row clear of both.
  it('placeAnnotationRows: each label on the first row clear of the line, the marks and the labels before it', () => {
    const base = { rowH: 15, height: 132, padT: 10, padB: 10 };
    const flat = [[0, 100, 200, 300].map((x) => ({ x, y: 30 }))];
    const labels = [{ left: 200, width: 100 }, { left: 180, width: 90, row: 1 }];
    // Row 0 (10–25) clears the line at 30; row 1 (25–40) does not, row 2 does.
    expect(placeAnnotationRows({ ...base, labels, lines: flat })).toEqual([10, 40]);
    // A diamond on row 2 sends it one further.
    expect(placeAnnotationRows({ ...base, labels, lines: flat, marks: [{ x: 220, y: 45 }] })).toEqual([10, 55]);
    // A line through every top row: the label goes up from the floor.
    const steep = [[{ x: 0, y: 10 }, { x: 300, y: 99 }]];
    const [top] = placeAnnotationRows({ ...base, labels: [{ left: 0, width: 300 }], lines: steep });
    expect(top).toBe(107);
    // Nothing in the way: the rows it asked for.
    expect(placeAnnotationRows({ ...base, labels, lines: [] })).toEqual([10, 25]);
    // A line break (null) is not a segment.
    expect(placeAnnotationRows({ ...base, labels: [{ left: 100, width: 50 }], lines: [[{ x: 0, y: 15 }, null, { x: 300, y: 15 }]] })).toEqual([10]);
  });
});

describe('cached formatting matches the shared helpers exactly', () => {
  it.each(['en', 'es-PR', 'pt-BR'] as const)('%s', (locale) => {
    expect(chartNumber(12345.6, locale)).toBe(formatNumber(12345.6, locale));
    expect(chartNumber(81.25, locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })).toBe(
      formatNumber(81.25, locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
    );
    expect(chartDate('2026-10-04', locale, 'short')).toBe(formatDate(parseYmd('2026-10-04'), locale, { month: 'short', day: 'numeric' }));
    expect(chartDate('2026-10-04', locale, 'long')).toBe(
      formatDate(parseYmd('2026-10-04'), locale, { weekday: 'short', month: 'short', day: 'numeric' }),
    );
  });

  it('signs a change with a real minus, and leaves zero unsigned', () => {
    expect(signedNumber(70, 'en')).toBe('+70');
    expect(signedNumber(-1200, 'pt-BR')).toBe('−1.200');
    expect(signedNumber(0.04, 'en', { maximumFractionDigits: 1 })).toBe('0');
  });
});

describe('liveIndex (B4)', () => {
  it('is the user’s day, not the last calendar key, and -1 outside the window', () => {
    const k = ['2026-10-03', '2026-10-04', '2026-10-05'];
    expect(liveIndex(k, '2026-10-04')).toBe(1);
    expect(liveIndex(k, undefined)).toBe(2);
    expect(liveIndex(k, '2026-09-01')).toBe(-1);
  });
});

describe('TrendChart, sighted', () => {
  const keys = keysEnding('2026-10-04', 30);
  const values = keys.map((_, i) => 2000 + i * 5);

  async function laidOut(extra: Partial<React.ComponentProps<typeof TrendChart>> = {}) {
    const view = await render(
      <TrendChart
        dateKeys={keys}
        lines={[{ key: 'tdee', values, color: '#f00' }]}
        dots={[{ key: 'intake', values: keys.map((_, i) => (i % 2 ? 1800 : null)), color: '#999' }]}
        reference={{ value: 2100, label: 'Target 2,100' }}
        summary="s"
        pointLabels={keys}
        formatY={(v) => String(Math.round(v))}
        xTickLabel={(k) => k.slice(5)}
        testID="chart"
        {...extra}
      />,
    );
    await fireEvent(view.getByTestId('chart-plot'), 'layout', { nativeEvent: { layout: { width: 320, height: 132 } } });
    return view;
  }

  it('labels three to five dates under the axis, first and last included', async () => {
    const view = await laidOut();
    const shown = keys.filter((k) => view.queryByText(k.slice(5), { includeHiddenElements: true }));
    expect(shown.length).toBeGreaterThanOrEqual(3);
    expect(shown.length).toBeLessThanOrEqual(5);
    expect(shown[0]).toBe(keys[0]);
    expect(shown[shown.length - 1]).toBe(keys[keys.length - 1]);
  });

  it('draws a dot series as one path, not a Circle per day', async () => {
    const view = await laidOut();
    const types = new Set<string>();
    const walk = (n: unknown) => {
      if (!n || typeof n !== 'object') return;
      if (Array.isArray(n)) return n.forEach(walk);
      const node = n as { type?: string; children?: unknown };
      if (node.type) types.add(node.type);
      walk(node.children);
    };
    walk(view.toJSON());
    expect([...types].some((ty) => /path/i.test(ty))).toBe(true);
    expect([...types].some((ty) => /circle/i.test(ty))).toBe(false);
  });

  it('labels the reference line without an opaque box, and marks an annotated day', async () => {
    const view = await laidOut({ annotations: [{ index: 10, label: 'Measured' }] });
    const label = view.getByTestId('chart-ref-label', { includeHiddenElements: true });
    const flat = Object.assign({}, ...[label.props.style].flat(3).filter(Boolean));
    expect(flat.backgroundColor).toBeUndefined();
    expect(view.getByTestId('chart-annotation', { includeHiddenElements: true })).toHaveTextContent('Measured');
  });

  // S25 r17 TR-7: "Measured" past the middle went LEFT of its divider, over
  // the dashed formula line. An 'after' label sits right of it, over the
  // measured days, unless the edge is too close; then it points right.
  const annotationStyle = (v: Awaited<ReturnType<typeof laidOut>>) =>
    Object.assign({}, ...[v.getByTestId('chart-annotation', { includeHiddenElements: true }).props.style].flat(3).filter(Boolean));
  it('an "after" annotation past the middle still sits right of its mark when it fits', async () => {
    const view = await laidOut({ annotations: [{ index: 16, label: 'Measured from here', labelBefore: 'Measured from here →', side: 'after' }] });
    expect(annotationStyle(view).left).toBeGreaterThan(0);
    expect(annotationStyle(view).right).toBeUndefined();
    expect(view.getByTestId('chart-annotation', { includeHiddenElements: true })).toHaveTextContent(/^Measured from here$/);
  });
  it('an "after" annotation at the right edge goes left and points right', async () => {
    const view = await laidOut({ annotations: [{ index: 29, label: 'Measured from here', labelBefore: 'Measured from here →', side: 'after' }] });
    expect(annotationStyle(view).right).toBeGreaterThan(0);
    expect(view.getByTestId('chart-annotation', { includeHiddenElements: true })).toHaveTextContent('Measured from here →');
  });
});

describe('the maintenance card', () => {
  const keys = keysEnding('2026-10-04', 5);
  const base = {
    keys,
    intake: [1800, 1900, null, 2000, 400],
    days: 5,
    target: 1850,
    milestones: {},
    range: '1m' as const,
    onRange: jest.fn(),
    cap: 365,
    onOpenDay: jest.fn(),
    t,
    locale: 'en' as const,
  };

  it('shows the change over the range in sight, and marks where the estimate turned measured', async () => {
    const series = [pt(keys[0], 2300, 'formula'), pt(keys[1], 2310, 'formula'), pt(keys[2], 2380, 'measured'), pt(keys[3], 2420, 'measured'), pt(keys[4], 2450, 'measured')];
    const view = await render(<ExpenditureCard {...base} series={series} />);
    expect(view.getByTestId('expenditure-readout', { includeHiddenElements: true })).toHaveTextContent('Your maintenance rose 70 kcal, to 2,450.');
    // The window in words — the chips moved above the charts (S25 TB-11).
    expect(view.getByTestId('expenditure-window')).toHaveTextContent('Last 5 days');
    await fireEvent(view.getByTestId('expenditure-chart-plot'), 'layout', { nativeEvent: { layout: { width: 320, height: 132 } } });
    expect(view.getByTestId('expenditure-chart-annotation', { includeHiddenElements: true })).toHaveTextContent('Measured from here');
    // The flip day's sentence says so.
    const plot = view.getByTestId('expenditure-chart-plot');
    for (let i = 0; i < 2; i++) await fireEvent(view.getByTestId('expenditure-chart-plot'), 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } });
    expect(view.getByTestId('expenditure-chart-plot').props.accessibilityValue.text).toMatch(/measured from your own data from here on/);
    expect(plot).toBeTruthy();
  });

  // S25 r25 V24-2: on a trip the hero said "Held for travel" over a solid line
  // still moving to today. The held days are drawn flat at the held number,
  // dashed, under their own mark, on a line below "Measured from here".
  it('a trip draws the held stretch flat, dashed and named', async () => {
    const series = [pt(keys[0], 2300, 'formula'), pt(keys[1], 2380, 'measured'), pt(keys[2], 2420, 'measured'), pt(keys[3], 2460, 'measured'), pt(keys[4], 2500, 'measured')];
    const view = await render(<ExpenditureCard {...base} series={series} held={{ from: keys[3], kcal: 2420 }} />);
    await fireEvent(view.getByTestId('expenditure-chart-plot'), 'layout', { nativeEvent: { layout: { width: 320, height: 132 } } });
    const marks = view.getAllByTestId('expenditure-chart-annotation', { includeHiddenElements: true });
    expect(marks.map((m) => m.props.children)).toEqual(['Measured from here', 'Held for travel →']);
    const top = (i: number) => Object.assign({}, ...[marks[i].props.style].flat(3).filter(Boolean)).top;
    expect(top(1)).toBeGreaterThan(top(0));
    // The held days read the held number, said as held.
    const plot = view.getByTestId('expenditure-chart-plot');
    expect(plot.props.accessibilityValue.text).toMatch(/maintenance held at 2,420 kcal while you travel/);
    // Without a hold: no held mark, and the last day reads its own number.
    const plain = await render(<ExpenditureCard {...base} series={series} />);
    await fireEvent(plain.getByTestId('expenditure-chart-plot'), 'layout', { nativeEvent: { layout: { width: 320, height: 132 } } });
    expect(plain.getAllByTestId('expenditure-chart-annotation', { includeHiddenElements: true })).toHaveLength(1);
    expect(plain.getByTestId('expenditure-chart-plot').props.accessibilityValue.text).toMatch(/maintenance 2,500 kcal/);
  });

  // S25 r25 V23-3: a trip's range was shaded across the whole window, though
  // the trip began on its last days. The band starts where the range does.
  it('shades the calorie range only from the day it applies', async () => {
    const series = keys.map((k) => pt(k, 2400, 'measured'));
    const range = { kcalMin: 1500, kcalMax: 2300 };
    const all = await render(<ExpenditureCard {...base} series={series} calorieRange={range} />);
    await fireEvent(all.getByTestId('expenditure-chart-plot'), 'layout', { nativeEvent: { layout: { width: 320, height: 132 } } });
    const fullX = all.getByTestId('expenditure-chart-ref-band', { includeHiddenElements: true }).props.x;
    const part = await render(<ExpenditureCard {...base} series={series} calorieRange={range} rangeFrom={keys[3]} />);
    await fireEvent(part.getByTestId('expenditure-chart-plot'), 'layout', { nativeEvent: { layout: { width: 320, height: 132 } } });
    const partX = part.getByTestId('expenditure-chart-ref-band', { includeHiddenElements: true }).props.x;
    expect(partX).toBeGreaterThan(fullX + 320 / 2);
  });

  it('a seed-only account with nothing logged reads its sentence instead of an empty box (C2)', async () => {
    const series = keys.map((k) => pt(k, null, 'seed'));
    const view = await render(<ExpenditureCard {...base} intake={[null, null, null, null, null]} target={0} series={series} />);
    expect(view.getByTestId('expenditure-readout', { includeHiddenElements: true })).toHaveTextContent(/no estimate yet/);
    expect(view.queryByTestId('expenditure-chart')).toBeNull();
  });

  it('the live day is the user’s day: its intake reads "so far", and the empty calendar day after it is not today (B4/B6)', async () => {
    const series = keys.map((k) => pt(k, 2400, 'measured'));
    // 01:00 with a 03:00 day start: the live day is keys[3], keys[4] is empty.
    const view = await render(<ExpenditureCard {...base} intake={[1800, 1900, null, 600, null]} todayKey={keys[3]} series={series} />);
    await fireEvent(view.getByTestId('expenditure-chart-plot'), 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } });
    expect(view.getByTestId('expenditure-chart-plot').props.accessibilityValue.text).toMatch(/logged 600 kcal so far/);
  });
});

describe('the weight card', () => {
  const keys = keysEnding('2026-10-04', 10);
  const series: WeightSeriesPoint[] = keys.map((dateKey, i) => ({ dateKey, scale: i % 2 ? null : 180 - i * 0.3, trend: 180 - i * 0.3 }) as WeightSeriesPoint);

  it('states THE pace in sight, and changes the shared range from its caption (U1/U4, S25 r2 TB-1)', async () => {
    const onRange = jest.fn();
    const view = await render(
      <WeightTrendCard
        keys={keys}
        series={series}
        days={10}
        unitSystem="us"
        milestones={{}}
        paceLbPerWeek={-1.42}
        onOpenBody={jest.fn()}
        onOpenDay={jest.fn()}
        range="1m"
        onRange={onRange}
        cap={90}
        t={t}
        locale="en"
      />,
    );
    // The trend now, not the pace again (S25 r18 TR-13).
    expect(view.getByTestId('weight-trend-readout', { includeHiddenElements: true })).toHaveTextContent(/^Trend now \d+\.\d\slb$/);
    expect(view.getByTestId('weight-trend-window')).toHaveTextContent('Last 10 days');
    // No native menu in jest: the caption steps to the next range.
    const menu = view.getByTestId('weight-trend-window-menu');
    expect(menu.props.accessibilityLabel).toBe('Chart range, Last 10 days');
    await fireEvent.press(menu);
    expect(onRange).toHaveBeenCalledWith('3m');
  });
});

describe('the macro card (U3)', () => {
  const keys = keysEnding('2026-10-04', 4);

  it('switches from protein to carbs and fat, and keeps today out', async () => {
    const view = await render(
      <ProteinTrendCard
        keys={keys}
        protein={[150, null, 90, 20]}
        carbs={[200, null, 180, 50]}
        fat={[70, null, null, 10]}
        days={4}
        target={120}
        milestones={{}}
        onOpenDay={jest.fn()}
        t={t}
        locale="en"
      />,
    );
    // S25 r4 TB-4: today is out of the count, and the sentence says so.
    expect(view.getByTestId('protein-trend-readout', { includeHiddenElements: true })).toHaveTextContent('At your protein target on 1 of the 2 days you logged before today, averaging 120 g.');
    await fireEvent.press(view.getByTestId('macro-tab-carbs'));
    // Two logged days: too few for a band, the bare average.
    expect(view.getByTestId('protein-trend-readout', { includeHiddenElements: true })).toHaveTextContent(/^Averaging 190 g a day\.$/);
    const plot = view.getByTestId('protein-trend-chart-plot');
    // Then the chart type and axis span (standards sweep 2026-11-19).
    expect(plot.props.accessibilityLabel).toMatch(/^Carbs over the last 4 days, 190 g a day on average on logged days\. Line chart, from \d+ to \d+ g\.$/);
    expect(view.getByTestId('macro-tab-carbs').props.accessibilityState).toEqual({ selected: true });
    await fireEvent.press(view.getByTestId('macro-tab-fat'));
    expect(view.getByTestId('protein-trend-chart-plot').props.accessibilityValue.text).toMatch(/today, still in progress/);
    // Back to protein so the persisted choice does not leak into other tests.
    await fireEvent.press(view.getByTestId('macro-tab-protein'));
  });

  it('sets a carbs average against the band most days fell in (S25 r4 TB-7)', async () => {
    const k = keysEnding('2026-10-04', 8);
    const view = await render(
      <ProteinTrendCard
        keys={k}
        protein={[150, 150, 150, 150, 150, 150, 150, 20]}
        carbs={[180, 200, 210, 220, 190, 205, 240, 50]}
        fat={[70, 70, 70, 70, 70, 70, 70, 10]}
        days={8}
        target={120}
        milestones={{}}
        onOpenDay={jest.fn()}
        t={t}
        locale="en"
      />,
    );
    await fireEvent.press(view.getByTestId('macro-tab-carbs'));
    // Today (50) is out; seven days, nearest-rank p10 = 180, p90 = 240.
    expect(view.getByTestId('protein-trend-readout', { includeHiddenElements: true })).toHaveTextContent('Averaging 206 g a day; most days 180–240 g.');
    await fireEvent.press(view.getByTestId('macro-tab-protein'));
  });

  it('has the new copy in every locale', () => {
    const keysUsed = [
      'trends.chart.macroTakeBand', 'trends.chart.proteinHitTakeBeforeToday',
      'trends.chart.expDownTake', 'trends.chart.expUpTake', 'trends.chart.expSteadyTake', 'trends.chart.ateSoFar', 'trends.chart.measuredMark', 'trends.chart.measuredMarkBefore', 'trends.chart.measuredFrom',
      'pace.down', 'pace.up', 'pace.steady', 'trends.chart.proteinHitTake', 'trends.chart.macroTake',
      'trends.chart.carbsName', 'trends.chart.fatName', 'trends.chart.macroPoint', 'trends.chart.bubbleMacro',
      'trends.chart.macroSummary', 'trends.chart.macroEmpty', 'trends.legendDaily', 'trends.chart.rangeMenuTitle',
      'trends.chart.rangeMenuA11y', 'trends.chart.rangeMenuHint', 'trends.budgetUsedAssumedValue',
    ] as const;
    for (const dict of [en, esPR, ptBR] as Record<string, string>[]) {
      for (const k of keysUsed) expect(dict[k]).toBeTruthy();
    }
    // Same placeholders across locales, so no `{var}` is left unfilled.
    const vars = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
    for (const k of keysUsed) {
      expect(vars((esPR as Record<string, string>)[k])).toBe(vars((en as Record<string, string>)[k]));
      expect(vars((ptBR as Record<string, string>)[k])).toBe(vars((en as Record<string, string>)[k]));
    }
  });
});

// S25 r26 V25-1: the trip chart as captured — maintenance near the top of its
// axis, a milestone the day before the trip. "Held for travel →" on row 1 had
// the line through its words and the ◆ on a letter.
describe('the held mark stays clear of the line and the diamond (V25-1)', () => {
  const keys = keysEnding('2026-12-06', 30);
  const series = keys.map((k, i) => pt(k, i < 3 ? 2600 : 2700 + ((i * 7) % 40), i < 3 ? 'formula' : 'measured'));
  const intake = keys.map((_, i) => (i === 29 ? 1464 : 1900 + ((i * 37) % 400)));
  const m = parseYmd(keys[27]);
  const props = {
    keys,
    intake,
    series,
    days: 30,
    target: 2137,
    calorieRange: { kcalMin: 1500, kcalMax: 2300 },
    rangeFrom: keys[28],
    held: { from: keys[28], kcal: 2729 },
    milestones: { 'first-workout': new Date(m.getFullYear(), m.getMonth(), m.getDate()) },
    range: '1m' as const,
    onRange: jest.fn(),
    cap: 365,
    onOpenDay: jest.fn(),
    t,
    locale: 'en' as const,
  };

  it.each([320, 375, 430])('at %i dp wide', async (width) => {
    const view = await render(<ExpenditureCard {...props} />);
    await fireEvent(view.getByTestId('expenditure-chart-plot'), 'layout', { nativeEvent: { layout: { width, height: 132 } } });
    const marks = view.getAllByTestId('expenditure-chart-annotation', { includeHiddenElements: true });
    const styleOf = (i: number) => Object.assign({}, ...[marks[i].props.style].flat(3).filter(Boolean));
    const boxOf = (i: number) => {
      const s = styleOf(i);
      const w = labelWidth(String(marks[i].props.children), 12);
      const left = s.right != null ? width - s.right - w : s.left;
      return { left, right: left + w, top: s.top as number, bottom: (s.top as number) + 15 };
    };
    const held = boxOf(marks.findIndex((x) => x.props.children === 'Held for travel →'));
    const diamond = view.getByTestId('chart-milestone-27', { includeHiddenElements: true });
    const dx = Number(diamond.props.x) + 4;
    const dy = Number(diamond.props.y) + 4;
    // The diamond is on the line, which here runs where row 1 was.
    expect(dy).toBeGreaterThan(10 + 14 - 4);
    expect(dy).toBeLessThan(10 + 28 + 4);
    // The held label's box is clear of it (and so of the flat held line at
    // the same height), and of the other label.
    const clear = dy < held.top - 4 || dy > held.bottom + 4 || dx < held.left - 4 || dx > held.right + 4;
    expect(clear).toBe(true);
    expect(dy < held.top || dy > held.bottom).toBe(true);
    const other = boxOf(marks.findIndex((x) => x.props.children !== 'Held for travel →'));
    expect(other.bottom <= held.top || held.bottom <= other.top || other.right <= held.left || held.right <= other.left).toBe(true);
  });
});

// S25 r27 V26-1 / TR-26: the "Measured from here" guide runs the plot's full
// height, so it split "Held for travel" ("fo|r") and "Range 1,|500"; and
// "Measured from here →" sat down in the logged dots, under the line it marks.
describe('mark labels: the guides break around them; Measured sits at its line (V26-1, TR-26)', () => {
  // jest's window reports fontScale 2; the axis caps it at 1.3.
  const axisFont = 12 * 1.3;
  const rowH = Math.max(14, Math.ceil(axisFont * 1.2));
  type Box = { left: number; right: number; top: number; bottom: number };
  const styleOf = (el: { props: Record<string, any> }) => Object.assign({}, ...[el.props.style].flat(3).filter(Boolean));
  function labelBox(el: { props: Record<string, any> }, width: number, w = labelWidth(String(el.props.children), axisFont), h = rowH): Box {
    const s = styleOf(el);
    const left = s.right != null ? width - s.right - w : s.left;
    return { left, right: left + w, top: s.top, bottom: s.top + h };
  }
  // Dot centres, read back from the dot paths ("M x-r y a …" per dot).
  function dotsOf(view: Awaited<ReturnType<typeof render>>): { x: number; y: number }[] {
    return view
      .queryAllByTestId(/^trend-chart-dots-/, { includeHiddenElements: true })
      .flatMap((p) => [...String(p.props.d).matchAll(/M (\S+) (\S+) a (\S+)/g)].map((m) => ({ x: Number(m[1]) + Number(m[3]), y: Number(m[2]) })));
  }
  // No piece of a guide at x runs through the box.
  function guideClear(view: Awaited<ReturnType<typeof render>>, b: Box): boolean {
    const guides = view.queryAllByTestId(/^expenditure-chart-guide-/, { includeHiddenElements: true });
    expect(guides.length).toBeGreaterThan(0);
    return guides.every((g) => {
      const x = Number(g.props.x1);
      if (x <= b.left || x >= b.right) return true;
      return Number(g.props.y2) <= b.top || Number(g.props.y1) >= b.bottom;
    });
  }
  const dotsClear = (dots: { x: number; y: number }[], b: Box) =>
    dots.every((d) => d.x < b.left - 2.5 || d.x > b.right + 2.5 || d.y < b.top - 2.5 || d.y > b.bottom + 2.5);

  it('guideSegments: one gap per label the guide crosses, none for a label beside it', () => {
    const boxes = [
      { left: 90, top: 20, width: 40, height: 15 },
      { left: 60, top: 60, width: 30, height: 15 }, // ends left of x = 100
      { left: 95, top: 80, width: 60, height: 15 },
    ];
    expect(guideSegments(100, 10, 122, boxes)).toEqual([
      [10, 18],
      [37, 78],
      [97, 122],
    ]);
    expect(guideSegments(100, 10, 122, [])).toEqual([[10, 122]]);
    // A label over the whole height leaves nothing to draw.
    expect(guideSegments(100, 10, 122, [{ left: 0, top: 0, width: 200, height: 140 }])).toEqual([]);
  });

  it('placeAnnotationRows: a label with nearY sits snug at its line, clear of the dots; a later row goes under it', () => {
    const base = { rowH: 15, height: 132, padT: 10, padB: 10 };
    const flat = [[0, 100, 200, 300].map((x) => ({ x, y: 30 }))];
    const dots = [40, 80, 120, 160].map((x) => ({ x, y: 80 }));
    // Snug under the line, not on the grid row the dots are on.
    expect(placeAnnotationRows({ ...base, labels: [{ left: 20, width: 150, nearY: 30 }], lines: flat, dots })).toEqual([33]);
    // Something under the line: snug over it instead.
    const avoid = [{ left: 0, top: 34, width: 300, height: 20 }];
    expect(placeAnnotationRows({ ...base, labels: [{ left: 20, width: 150, nearY: 30 }], lines: flat, dots, avoid })).toEqual([12]);
    // The held mark (row 1) goes under the label before it.
    const [a, b] = placeAnnotationRows({ ...base, labels: [{ left: 20, width: 150, nearY: 30 }, { left: 60, width: 150, nearY: 30, row: 1 }], lines: flat, dots });
    expect(a).toBe(33);
    expect(b).toBeGreaterThanOrEqual(33 + 15);
  });

  it('the maintenance card as captured (t-trends-02): "Measured from here →" under the line, above the dots; the guide clears "Target"', async () => {
    const keys = keysEnding('2026-12-06', 28);
    const series = keys.map((k, i) => pt(k, 2770 - i, i < 21 ? 'formula' : 'measured'));
    const intake = keys.map((_, i) => (i < 7 ? null : 2000 + ((i * 53) % 150)));
    for (const width of [320, 375, 430]) {
      const view = await render(
        <ExpenditureCard keys={keys} intake={intake} series={series} days={28} target={2331} milestones={{}} range="1m" onRange={jest.fn()} cap={365} onOpenDay={jest.fn()} t={t} locale="en" />,
      );
      await fireEvent(view.getByTestId('expenditure-chart-plot'), 'layout', { nativeEvent: { layout: { width, height: 132 } } });
      const mark = view.getByTestId('expenditure-chart-annotation', { includeHiddenElements: true });
      expect(String(mark.props.children)).toMatch(/^Measured from here/);
      const box = labelBox(mark, width);
      const dots = dotsOf(view);
      expect(dots.length).toBeGreaterThan(10);
      expect(dotsClear(dots, box)).toBe(true);
      // Above the dot band: by the line it marks, not among the logged days.
      expect(box.bottom).toBeLessThan(Math.min(...dots.map((d) => d.y)));
      const ref = view.getByTestId('expenditure-chart-ref-label', { includeHiddenElements: true });
      const s = styleOf(ref);
      expect(guideClear(view, { left: s.left, right: s.left + s.width, top: s.top, bottom: s.top + Math.ceil(axisFont * 1.35) })).toBe(true);
      expect(guideClear(view, box)).toBe(true);
    }
  });

  it.each([320, 375, 430])('the trip chart (v-trip-trends-02) at %i dp: no guide through a label; Measured clear of the dots', async (width) => {
    const keys = keysEnding('2026-12-06', 28);
    const series = keys.map((k, i) => pt(k, 2770 - i, i < 21 ? 'formula' : 'measured'));
    const intake = keys.map((_, i) => (i < 7 ? null : 2000 + ((i * 53) % 150)));
    const m = parseYmd(keys[22]);
    const view = await render(
      <ExpenditureCard
        keys={keys}
        intake={intake}
        series={series}
        days={28}
        target={2137}
        calorieRange={{ kcalMin: 1500, kcalMax: 2300 }}
        rangeFrom={keys[25]}
        held={{ from: keys[25], kcal: 2729 }}
        milestones={{ 'first-workout': new Date(m.getFullYear(), m.getMonth(), m.getDate()) }}
        range="1m"
        onRange={jest.fn()}
        cap={365}
        onOpenDay={jest.fn()}
        t={t}
        locale="en"
      />,
    );
    await fireEvent(view.getByTestId('expenditure-chart-plot'), 'layout', { nativeEvent: { layout: { width, height: 132 } } });
    const marks = view.getAllByTestId('expenditure-chart-annotation', { includeHiddenElements: true });
    expect(marks).toHaveLength(2);
    const boxes = marks.map((el) => labelBox(el, width));
    for (const b of boxes) expect(guideClear(view, b)).toBe(true);
    const ref = view.getByTestId('expenditure-chart-ref-label', { includeHiddenElements: true });
    const s = styleOf(ref);
    expect(guideClear(view, { left: s.left, right: s.left + s.width, top: s.top, bottom: s.top + Math.ceil(axisFont * 1.35) })).toBe(true);
    const measured = boxes[marks.findIndex((el) => String(el.props.children).startsWith('Measured'))];
    expect(dotsClear(dotsOf(view), measured)).toBe(true);
    expect(measured.bottom).toBeLessThan(Math.min(...dotsOf(view).map((d) => d.y)));
  });
});

// S25 r26 V25-2: the held stretch is dashed, and the legend said dashed =
// "Formula" — a reader took the trip's held days for the formula again.
describe('the dashed legend entry names the held stretch (V25-2)', () => {
  const keys = keysEnding('2026-10-04', 5);
  const base = {
    keys,
    intake: [1800, 1900, null, 2000, 400],
    days: 5,
    target: 1850,
    milestones: {},
    range: '1m' as const,
    onRange: jest.fn(),
    cap: 365,
    onOpenDay: jest.fn(),
    t,
    locale: 'en' as const,
  };
  const withFormula = [pt(keys[0], 2300, 'formula'), pt(keys[1], 2380, 'measured'), pt(keys[2], 2420, 'measured'), pt(keys[3], 2460, 'measured'), pt(keys[4], 2500, 'measured')];
  const allMeasured = withFormula.map((p) => ({ ...p, source: 'measured' as const }));

  it.each([
    ['formula and held', withFormula, { from: keys[3], kcal: 2420 }, 'Formula or held', 'Formula'],
    ['held only', allMeasured, { from: keys[3], kcal: 2420 }, 'Held', 'Formula'],
    ['formula only', withFormula, null, 'Formula', 'Formula or held'],
  ] as const)('%s', async (_name, series, held, shown, absent) => {
    const view = await render(<ExpenditureCard {...base} series={series} held={held} />);
    expect(view.getByText(shown, { includeHiddenElements: true })).toBeTruthy();
    expect(view.queryByText(absent, { includeHiddenElements: true })).toBeNull();
  });

  it('has the words in every locale', () => {
    for (const dict of [en, esPR, ptBR] as Record<string, string>[]) {
      expect(dict['trends.legendFormulaHeld']).toBeTruthy();
      expect(dict['trends.legendHeld']).toBeTruthy();
    }
  });
});
