import React from 'react';
import type { DailyLog } from '@macrolog/core';
import { fireEvent, renderWithProviders as render } from '@/test-utils';

jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: null }) }));
jest.mock('@/components/BottomSheet', () => {
  const actual = jest.requireActual('@/components/BottomSheet');
  return {
    ...actual,
    NATIVE_SHEETS: false,
    BottomSheet: (p: object) => actual.BottomSheet({ ...p, native: false }),
  };
});

import { diaryOrder, RelogSheet, selectedLogs } from '@/components/RelogSheet';

/**
 * UX_AUDIT S24-16 (2026-11-19): pick several of a past day's entries and add
 * them to today in one go.
 */

const at = (h: number) => new Date(2026, 10, 17, h, 0, 0);
const log = (id: string, mealLabel: string, calories: number, hour: number): DailyLog =>
  ({ id, mealLabel, calories, date: at(hour), mealType: 'lunch' }) as unknown as DailyLog;
const LOGS = [log('a', 'Oats', 300, 8), log('b', 'Chicken bowl', 650, 13), log('c', 'Yogurt', 150, 16)];

describe('diaryOrder (S25 r2 RELOG-1)', () => {
  it('lists the rows the way the day screen does: by meal, then time', () => {
    const late = { ...log('d', 'Late breakfast', 400, 14), mealType: 'breakfast' } as DailyLog;
    const snack = { ...log('e', 'Bar', 200, 10), mealType: 'snack' } as DailyLog;
    expect(diaryOrder([snack, ...LOGS, late]).map((l) => l.id)).toEqual(['d', 'a', 'b', 'c', 'e']);
  });
});

describe('selectedLogs', () => {
  it('returns the picked rows in the day\'s order, whatever order they were picked in', () => {
    expect(selectedLogs(LOGS, new Set(['c', 'a'])).map((l) => l.id)).toEqual(['a', 'c']);
    expect(selectedLogs(LOGS, new Set())).toEqual([]);
  });
});

describe('RelogSheet', () => {
  it('starts with nothing picked, and its button says so and does nothing', async () => {
    const onConfirm = jest.fn();
    const ui = await render(<RelogSheet visible logs={LOGS} onClose={jest.fn()} onConfirm={onConfirm} />);
    // Add sits in the header since S25 r21 SAVE-1: faint, and the line over
    // the list says what to do.
    const cta = ui.getByTestId('relog-confirm');
    expect(cta).toHaveTextContent('Add');
    expect(cta.props.accessibilityState).toMatchObject({ disabled: true });
    expect(ui.getByTestId('relog-summary')).toHaveTextContent('Pick what to add');
    await fireEvent.press(cta);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(ui.getByTestId('relog-row-0').props.accessibilityState).toEqual({ checked: false });
  });

  it('adds the picked entries, and the button says how many and what they come to', async () => {
    const onConfirm = jest.fn();
    const ui = await render(<RelogSheet visible logs={LOGS} onClose={jest.fn()} onConfirm={onConfirm} />);
    await fireEvent.press(ui.getByTestId('relog-row-2'));
    expect(ui.getByTestId('relog-summary')).toHaveTextContent('1 entry · 150 kcal');
    expect(ui.getByTestId('relog-confirm').props.accessibilityLabel).toMatch(/^Add 1 entry · 150\skcal$/);
    await fireEvent.press(ui.getByTestId('relog-row-0'));
    expect(ui.getByTestId('relog-row-0').props.accessibilityState).toEqual({ checked: true });
    expect(ui.getByTestId('relog-summary')).toHaveTextContent('2 entries · 450 kcal');
    expect(ui.getByTestId('relog-confirm').props.accessibilityLabel).toMatch(/^Add 2 entries · 450\skcal$/);
    await fireEvent.press(ui.getByTestId('relog-confirm'));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect((onConfirm.mock.calls[0][0] as DailyLog[]).map((l) => l.id)).toEqual(['a', 'c']);
  });

  it('Select all picks every row, and the same button then clears them', async () => {
    const ui = await render(<RelogSheet visible logs={LOGS} onClose={jest.fn()} onConfirm={jest.fn()} />);
    await fireEvent.press(ui.getByTestId('relog-select-all'));
    expect(ui.getByTestId('relog-summary')).toHaveTextContent('3 entries · 1,100 kcal');
    await fireEvent.press(ui.getByTestId('relog-select-all'));
    expect(ui.getByTestId('relog-summary')).toHaveTextContent('Pick what to add');
  });

  it('a row says its name, its meal and its calories to a screen reader', async () => {
    const ui = await render(<RelogSheet visible logs={LOGS} onClose={jest.fn()} onConfirm={jest.fn()} />);
    expect(ui.getByTestId('relog-row-1').props.accessibilityLabel).toBe('Chicken bowl, Lunch, 650\u00a0kcal');
    // Which meal it was, on the row (S24-16 follow-up, 2026-11-20).
    expect(ui.getByTestId('relog-meal-1')).toHaveTextContent('Lunch');
    expect(ui.getByTestId('relog-row-1').props.accessibilityRole).toBe('checkbox');
  });
});
