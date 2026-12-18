/**
 * Evening hunger (2026-10-20): the Today row's save and edit, and the Trends
 * card's 7-day average and rule text. The storage range is pinned in
 * `firestore.rules` (rules spec) and the average itself in
 * `packages/core/src/evening-hunger.test.ts`; this pins what the user sees and
 * what the row hands the store.
 */
import React from 'react';
import { act, fireEvent, renderWithProviders as render, within } from '@/test-utils';
import { hungerWeek } from '@macrolog/core';
import { DailyMetrics } from '@/components/DailyMetrics';
import { HungerTrendsCard } from '@/components/HungerTrendsCard';
import { trendsFoldKey } from '@/components/TrendsFold';
import { setPersistedTab } from '@/hooks/usePersistedTab';

jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: null, profile: null }) }));
jest.mock('@/components/BottomSheet', () => {
  const actual = jest.requireActual('@/components/BottomSheet');
  return { ...actual, NATIVE_SHEETS: false, BottomSheet: (p: object) => actual.BottomSheet({ ...p, native: false }) };
});

const noop = () => {};
const WEEK = ['2026-10-14', '2026-10-15', '2026-10-16', '2026-10-17', '2026-10-18', '2026-10-19', '2026-10-20'];

function today(hunger: number | null, onSetHunger = jest.fn()) {
  return render(
    <DailyMetrics water={0} sleep={8} hunger={hunger} onSetHunger={onSetHunger} activity={undefined} fastStartedAt={null}
      onAddWater={noop} onSetSleep={noop} onStartFast={noop} onBreakFast={noop} />,
  );
}

describe('Today: evening hunger row', () => {
  it('sits with the daily metrics, unrated until saved', async () => {
    const view = await today(null);
    expect(view.getByText('Evening hunger')).toBeTruthy();
    expect(view.getByTestId('hunger-value').props.accessibilityLabel).toBe('Evening hunger, not logged');
    // S25 r4 TODAY-3: the value says "Not logged" (not the verb "Log"), and
    // the action is a Log button whose name carries its visible text.
    expect(view.getByTestId('hunger-value')).toHaveTextContent(/Not logged/);
    expect(view.getByTestId('hunger-log').props.accessibilityLabel).toBe('Log, Evening hunger');
    expect(view.queryByTestId('hunger-open')).toBeNull();
  });

  it('one tap on a number saves it (S25 r13 HUNG-1)', async () => {
    const onSetHunger = jest.fn();
    const view = await today(null, onSetHunger);
    await fireEvent.press(view.getByTestId('hunger-value'));
    // S25 r4 HUN-1: the ends in readable words, and why it is worth rating.
    expect(view.getByTestId('hunger-end-full', { includeHiddenElements: true })).toHaveTextContent('0 · Full');
    expect(view.getByTestId('hunger-end-starving', { includeHiddenElements: true })).toHaveTextContent('10 · Starving');
    expect(view.getByTestId('hunger-why')).toHaveTextContent(/ate too little/);
    await act(async () => {
      await fireEvent.press(view.getByTestId('hunger-chip-7'));
    });
    expect(view.queryByTestId('hunger-save')).toBeNull();
    expect(onSetHunger).toHaveBeenCalledTimes(1);
    expect(onSetHunger).toHaveBeenCalledWith(7);
  });

  it('names each chip on the scale, and the meaning at the two ends', async () => {
    // A bare "7" said nothing; the ends follow the legend (0 = full).
    const view = await today(null);
    await fireEvent.press(view.getByTestId('hunger-value'));
    expect(view.getByTestId('hunger-chip-0').props.accessibilityLabel).toBe('0 of 10, full');
    expect(view.getByTestId('hunger-chip-7').props.accessibilityLabel).toBe('7 of 10');
    expect(view.getByTestId('hunger-chip-10').props.accessibilityLabel).toBe('10 of 10, starving');
    // Two rows, 0–5 over 6–10, each segment at least 44 pt (S25 r20 HUNG-3).
    const { StyleSheet } = require('react-native');
    const chipsIn = (id: string) =>
      within(view.getByTestId(id)).getAllByTestId(/^hunger-chip-\d+$/).map((n) => n.props.testID as string);
    expect(chipsIn('hunger-row-0')).toEqual([0, 1, 2, 3, 4, 5].map((n) => `hunger-chip-${n}`));
    expect(chipsIn('hunger-row-1')).toEqual([6, 7, 8, 9, 10].map((n) => `hunger-chip-${n}`));
    const chip = StyleSheet.flatten(view.getByTestId('hunger-chip-5').props.style);
    expect(chip.flex).toBe(1);
    expect(chip.minWidth).toBeGreaterThanOrEqual(44);
    expect(chip.minHeight).toBeGreaterThanOrEqual(44);
    // Six equal columns on both rows (S25 r21 HUNG-4), left-aligned (S25 r24
    // HUN-6): 6 sits under 0 and 10 under 4; the empty slot is last.
    const row1 = view.getByTestId('hunger-row-1');
    const spacer = StyleSheet.flatten(within(row1).getByTestId('hunger-row-spacer').props.style);
    expect(spacer).toMatchObject({ flex: 1, minWidth: chip.minWidth });
    const slots = row1.children as { props: { testID?: string } }[];
    expect(slots).toHaveLength(6);
    expect(slots[0].props.testID).toBe('hunger-chip-6');
    expect(slots[5].props.testID).toBe('hunger-row-spacer');
    // Both ends on one scale line under the grid (S25 r26 HUN-7): "0 · Full"
    // at the left, "10 · Starving" right-aligned; nothing above the grid.
    const ends = view.getByTestId('hunger-ends', { includeHiddenElements: true });
    const words = within(ends).getAllByText(/·/, { includeHiddenElements: true });
    expect(words.map((w) => w.props.testID)).toEqual(['hunger-end-full', 'hunger-end-starving']);
    expect(StyleSheet.flatten(words[1].props.style).textAlign).toBe('right');
    const json = JSON.stringify(view.toJSON());
    expect(json.indexOf('"hunger-row-1"')).toBeLessThan(json.indexOf('"hunger-ends"'));
    expect(json.indexOf('"hunger-row-0"')).toBeLessThan(json.indexOf('"hunger-end-full"'));
    // And a tap saves, said once.
    expect(view.getByTestId('hunger-tap-hint')).toHaveTextContent('Tap a number to save it.');
  });

  it('opening the sheet saves nothing', async () => {
    const onSetHunger = jest.fn();
    const view = await today(null, onSetHunger);
    await fireEvent.press(view.getByTestId('hunger-value'));
    expect(onSetHunger).not.toHaveBeenCalled();
  });

  it('edits the day\'s rating: opens on the saved value and saves the new one', async () => {
    const onSetHunger = jest.fn();
    const view = await today(6, onSetHunger);
    expect(view.getByText('6 / 10')).toBeTruthy();
    expect(view.queryByTestId('hunger-open')).toBeNull();
    await fireEvent.press(view.getByTestId('hunger-value'));
    expect(view.getByTestId('hunger-chip-6').props.accessibilityState).toMatchObject({ selected: true });
    await act(async () => {
      await fireEvent.press(view.getByTestId('hunger-chip-3'));
    });
    expect(onSetHunger).toHaveBeenCalledWith(3);
  });

  it('a 0 ("full") is a rating, not an empty row', async () => {
    const view = await today(0);
    expect(view.getByText('0 / 10')).toBeTruthy();
  });

  it('no row without a setter (callers that do not offer it)', async () => {
    const view = await render(
      <DailyMetrics water={0} sleep={null} activity={undefined} fastStartedAt={null}
        onAddWater={noop} onSetSleep={noop} onStartFast={noop} onBreakFast={noop} />,
    );
    expect(view.queryByTestId('hunger-value')).toBeNull();
  });
});

describe('Trends: evening hunger card', () => {
  // Folded until opened, then remembered (`trends-fold.test.tsx`).
  beforeEach(() => setPersistedTab(trendsFoldKey('hunger'), 'open'));

  it('shows the 7-day average, how many days it covers, and the rule at the target + 100', async () => {
    const week = hungerWeek({ '2026-10-18': 6, '2026-10-19': 7, '2026-10-20': 8 }, WEEK);
    const view = await render(<HungerTrendsCard week={week} targetKcal={1850} />);
    expect(view.getByTestId('hunger-avg')).toHaveTextContent('7-day average: 7 / 10');
    expect(view.getByTestId('hunger-rated')).toHaveTextContent('3 of the last 7 days rated');
    expect(view.getByTestId('hunger-rule')).toHaveTextContent('If your 7-day average is 7 or higher, consider raising your target to about 1,950 kcal.');
  });

  it('rounds the average to one decimal', async () => {
    const week = hungerWeek({ '2026-10-18': 5, '2026-10-19': 6, '2026-10-20': 6 }, WEEK);
    const view = await render(<HungerTrendsCard week={week} targetKcal={1850} />);
    expect(view.getByTestId('hunger-avg')).toHaveTextContent('7-day average: 5.7 / 10');
  });

  it('draws nothing until a day in the window is rated', async () => {
    const view = await render(<HungerTrendsCard week={hungerWeek({}, WEEK)} targetKcal={1850} />);
    expect(view.queryByTestId('hunger-trends')).toBeNull();
    const pending = await render(<HungerTrendsCard week={null} targetKcal={1850} />);
    expect(pending.queryByTestId('hunger-trends')).toBeNull();
  });
});
