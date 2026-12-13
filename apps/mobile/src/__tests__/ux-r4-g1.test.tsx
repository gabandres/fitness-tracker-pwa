// UX round 4, group 1: the weight row on Trends and the first-log scroll.
// `@/i18n` pulls in `@/lib/auth`, which imports firebase/auth — untranspiled.
jest.mock('@/lib/auth', () => ({
  useAuth: () => ({ user: null, profile: null, loading: false }),
}));

import React from 'react';
import { fireEvent, renderWithProviders as render } from '@/test-utils';
import { en } from '@/i18n/en';
import type { I18nKey, TFn } from '@/i18n';
import { WeightTrendRow } from '@/components/charts/TrendsCharts';
import { firstLogScrollTarget } from '@/lib/first-log-scroll';

function tFor(dict: Record<string, string>): TFn {
  return ((key: I18nKey, params?: Record<string, string | number>) =>
    (dict[key] ?? key).replace(/\{(\w+)\}/g, (_, name: string) => String(params?.[name] ?? `{${name}}`))) as TFn;
}

describe('WeightTrendRow (UX r4 ignia-t-trends-M-LEN-2-1)', () => {
  const t = tFor(en);
  it('is one line with the trend now, and opens Body', async () => {
    const onOpenBody = jest.fn();
    const onLogWeight = jest.fn();
    const series = [
      { dateKey: '2026-12-12', scale: 179.1, trend: 179.4 },
      { dateKey: '2026-12-13', scale: null, trend: 179.2 },
    ] as never;
    const view = await render(
      <WeightTrendRow series={series} unitSystem="us" onOpenBody={onOpenBody} onLogWeight={onLogWeight} t={t} locale="en" />,
    );
    expect(view.getByTestId('weight-trend-readout')).toHaveTextContent('Trend now 179.2 lb');
    expect(view.getByTestId('weight-trend-row').props.accessibilityLabel).toBe('Weight trend, Trend now 179.2 lb');
    expect(view.queryByTestId('weight-trend-chart')).toBeNull();
    await fireEvent.press(view.getByTestId('weight-trend-row'));
    expect(onOpenBody).toHaveBeenCalledTimes(1);
    expect(onLogWeight).not.toHaveBeenCalled();
  });

  it('with no weigh-in yet, its action logs one', async () => {
    const onOpenBody = jest.fn();
    const onLogWeight = jest.fn();
    const series = [{ dateKey: '2026-12-13', scale: null, trend: null }] as never;
    const view = await render(
      <WeightTrendRow series={series} unitSystem="us" onOpenBody={onOpenBody} onLogWeight={onLogWeight} t={t} locale="en" />,
    );
    expect(view.getByTestId('weight-trend-readout')).toHaveTextContent('Log weight');
    await fireEvent.press(view.getByTestId('weight-trend-row'));
    expect(onLogWeight).toHaveBeenCalledTimes(1);
    expect(onOpenBody).not.toHaveBeenCalled();
  });
});

describe('firstLogScrollTarget (UX r4 ignia-f-30-U-EMPTY-3-1)', () => {
  const base = { viewportH: 800, coveredBottom: 120, currentY: 0, topClear: 16 };

  it('brings the meals block up until its bottom clears the tab bar', () => {
    // Block 700–1100; visible band 0–680 → scroll so 1100 sits at 680.
    expect(firstLogScrollTarget({ ...base, blockY: 700, blockH: 400 })).toBe(420);
  });

  it('never scrolls the block top under the header', () => {
    // A block taller than the visible band: its top stops at topClear.
    expect(firstLogScrollTarget({ ...base, blockY: 700, blockH: 900 })).toBe(684);
  });

  it('stays put when the block is already in view, or the user scrolled past it', () => {
    expect(firstLogScrollTarget({ ...base, blockY: 200, blockH: 300 })).toBeNull();
    expect(firstLogScrollTarget({ ...base, blockY: 700, blockH: 400, currentY: 500 })).toBeNull();
  });

  it('stays put without a measured layout', () => {
    expect(firstLogScrollTarget({ ...base, viewportH: 0, blockY: 700, blockH: 400 })).toBeNull();
    expect(firstLogScrollTarget({ ...base, blockY: 700, blockH: 0 })).toBeNull();
  });
});
