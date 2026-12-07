import React from 'react';
import { ScrollView } from 'react-native';
import { act, fireEvent, renderWithProviders as render } from '@/test-utils';
import { StarterTemplatesSheet } from '@/components/train/StarterTemplatesSheet';
import { rowsBelow } from '@/components/train/train-summary';
import { en } from '@/i18n/en';
import { esPR } from '@/i18n/es-PR';
import { ptBR } from '@/i18n/pt-BR';

jest.mock('@/components/BottomSheet', () => {
  const actual = jest.requireActual('@/components/BottomSheet');
  return { ...actual, NATIVE_SHEETS: false, BottomSheet: (p: object) => actual.BottomSheet({ ...p, native: false }) };
});
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: null }) }));

/**
 * S25 round 27, Train. TRN-54 (the rest bar's faded foot) is in
 * `train.fix-l2` with the rest of the bar's layout.
 */

describe('TRN-53: the starter preview says how many lifts are below the fold', () => {
  it('rowsBelow: rows whose bottom passes the view, unmeasured rows skipped', () => {
    const bottoms = [60, 104, 148, 192, 236, 280];
    expect(rowsBelow(bottoms, 0, 200)).toBe(2);
    expect(rowsBelow(bottoms, 80, 200)).toBe(0);
    // A row cut by a point still counts as shown.
    expect(rowsBelow(bottoms, 0, 191)).toBe(2);
    expect(rowsBelow([60, undefined, 300], 0, 200)).toBe(1);
    expect(rowsBelow(bottoms, 0, 0)).toBe(0);
  });

  it('shows "+2 more below" over the list until the rest is scrolled into sight; a tap scrolls there', async () => {
    const scrollToEnd = jest.spyOn(ScrollView.prototype, 'scrollToEnd').mockImplementation(() => {});
    const ui = await render(
      <StarterTemplatesSheet visible train={{ templates: [], cloneStarterTemplate: jest.fn() } as never} onClose={() => {}} />,
    );
    await fireEvent.press(ui.getByTestId('starter-info-push-day'));
    const rows = ui.getAllByTestId(/^starter-preview-row-/);
    expect(rows).toHaveLength(6);
    // Nothing measured yet: no cue.
    expect(ui.queryByTestId('starter-preview-more')).toBeNull();
    await act(async () => {
      rows.forEach((r, i) => fireEvent(r, 'layout', { nativeEvent: { layout: { x: 0, y: 60 + i * 44, width: 300, height: 44 } } }));
    });
    await fireEvent(ui.getByTestId('starter-preview'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 240 } } });
    // Four rows in sight (bottoms 104…236), two below.
    expect(ui.getByTestId('starter-preview-more')).toHaveTextContent(/^\+2 more below/);
    expect(ui.getByTestId('starter-preview-fade', { includeHiddenElements: true }).props.style).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ opacity: 0 })]),
    );
    await fireEvent.press(ui.getByTestId('starter-preview-more'));
    expect(scrollToEnd).toHaveBeenCalled();
    // Scrolled to the end: the cue goes.
    await fireEvent.scroll(ui.getByTestId('starter-preview'), { nativeEvent: { contentOffset: { x: 0, y: 100 } } });
    expect(ui.queryByTestId('starter-preview-more')).toBeNull();
    scrollToEnd.mockRestore();
  });

  it('is worded in every locale, with its count', () => {
    for (const dict of [en, esPR, ptBR] as Record<string, string>[]) {
      expect(dict['train.starterMoreBelow']).toMatch(/^\+\{n\} /);
    }
  });
});
