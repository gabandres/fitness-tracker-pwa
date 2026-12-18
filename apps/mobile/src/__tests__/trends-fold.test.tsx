/**
 * The less-used Trends cards start folded (owner, 2026-12-18,
 * t-trends-M-LEN-2-1): a button row with the card's title, its body behind a
 * tap, and each card's state remembered on its own.
 */
import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { hungerWeek } from '@macrolog/core';
import { fireEvent, renderWithProviders as render } from '@/test-utils';
import { TARGET } from '@/theme';

const mockSteps = Object.fromEntries(
  ['2026-10-14', '2026-10-15', '2026-10-16', '2026-10-17', '2026-10-18', '2026-10-19'].map((k) => [k, { steps: 8000 }]),
);
let mockDays: object | null = mockSteps;
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: null, profile: null }) }));
jest.mock('@/hooks/useActivityRange', () => ({ useActivityRange: () => mockDays }));

import { HungerTrendsCard } from '@/components/HungerTrendsCard';
import { StepsTrendCard } from '@/components/StepsTrendCard';
import { TravelMaintenanceCard } from '@/components/TravelMaintenanceCard';
import { Zone2TrendsCard } from '@/components/Zone2TrendsCard';
import { en } from '@/i18n/en';
import { esPR } from '@/i18n/es-PR';
import { ptBR } from '@/i18n/pt-BR';

const WEEK = ['2026-10-14', '2026-10-15', '2026-10-16', '2026-10-17', '2026-10-18', '2026-10-19', '2026-10-20'];
const d = (day: number) => new Date(2026, 9, day);

const CARDS: [id: string, title: string, body: string, el: React.ReactElement][] = [
  ['steps', 'Steps', 'trends-steps-avg', <StepsTrendCard uid="u1" todayKey="2026-10-20" periods={[]} />],
  ['hunger', 'Evening hunger', 'hunger-avg', <HungerTrendsCard week={hungerWeek({ '2026-10-20': 8 }, WEEK)} targetKcal={1850} />],
  ['travel', 'Training while away', 'travel-check-headline',
    <TravelMaintenanceCard data={{
      period: { start: '2026-10-14', end: '2026-10-30' } as never,
      check: { rows: [{ muscle: 'chest', thisWeek: 2, normalWeekly: 9, needed: 3, ok: false }], windowFrom: d(14), windowDays: 7, okCount: 0 },
    }} />],
  ['zone2', 'Zone 2', 'zone2-in-band',
    <Zone2TrendsCard summary={{ band: { min: 120, max: 130 }, sessions: [{ date: d(18), avgHr: 125, inBand: true }], inBand: 1 } as never} />],
];

beforeEach(() => {
  mockDays = mockSteps;
});

describe.each(CARDS)('%s', (id, title, body, el) => {
  it('starts closed as a labelled button; a tap opens it and is remembered for this card only', async () => {
    (AsyncStorage.setItem as jest.Mock).mockClear();
    const ui = await render(el);
    const toggle = ui.getByTestId(`trends-fold-${id}`);
    expect(toggle.props.accessibilityRole).toBe('button');
    expect(toggle.props.accessibilityLabel).toBe(title);
    expect(toggle.props.accessibilityState).toMatchObject({ expanded: false });
    expect(ui.queryByTestId(body)).toBeNull();

    await fireEvent.press(toggle);
    expect(ui.getByTestId(body)).toBeTruthy();
    expect(ui.getByTestId(`trends-fold-${id}`).props.accessibilityState).toMatchObject({ expanded: true });
    expect((AsyncStorage.setItem as jest.Mock).mock.calls).toEqual([[`trends.card.${id}`, 'open']]);

    // A fresh mount comes back open.
    await ui.unmount();
    const again = await render(el);
    expect(again.getByTestId(body)).toBeTruthy();
    await fireEvent.press(again.getByTestId(`trends-fold-${id}`));
    expect(again.queryByTestId(body)).toBeNull();
    expect(AsyncStorage.setItem).toHaveBeenLastCalledWith(`trends.card.${id}`, 'closed');
  });

  it('can grow with large text: a minimum height, and a title free to wrap', async () => {
    const ui = await render(el);
    const row = StyleSheet.flatten(ui.getByTestId(`trends-fold-${id}`).props.style);
    expect(row.minHeight).toBe(TARGET);
    expect(row.height).toBeUndefined();
    expect(ui.getByText(title).props.numberOfLines).toBeUndefined();
  });
});

it('a card with nothing to show leaves no row', async () => {
  mockDays = null;
  const ui = await render(
    <>
      <StepsTrendCard uid="u1" todayKey="2026-10-20" periods={[]} />
      <HungerTrendsCard week={null} targetKcal={1850} />
      <TravelMaintenanceCard data={null} />
      <Zone2TrendsCard summary={null} />
    </>,
  );
  expect(ui.queryAllByTestId(/^trends-fold-/)).toEqual([]);
});

it('every title exists in all three languages', () => {
  for (const key of ['trends.steps.title', 'trends.hunger.title', 'trends.travelCheck.title', 'trends.zone2.title'] as const) {
    for (const dict of [en, esPR, ptBR]) expect(dict[key]).toBeTruthy();
  }
});

it('the folded cards sit below the main chart, which stays open', () => {
  const src = readFileSync(join(__dirname, '..', 'app/(app)/trends.tsx'), 'utf8');
  const chart = src.indexOf('<ProteinTrendCard');
  expect(chart).toBeGreaterThan(0);
  for (const c of ['<StepsTrendCard', '<HungerTrendsCard', '<TravelMaintenanceCard', '<Zone2TrendsCard']) {
    expect(src.indexOf(c)).toBeGreaterThan(chart);
  }
});
