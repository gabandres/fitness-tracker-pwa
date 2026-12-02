/**
 * S25 round 7 — Today & logging (R7-FINDINGS "Today + logging"), pinned where
 * a regression would be silent.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, renderWithProviders as render, waitFor } from '@/test-utils';

const mockSearchFoods = jest.fn();
jest.mock('@/components/BottomSheet', () => require('./js-sheet').jsSheetModule());
jest.mock('@/lib/foodSearch', () => ({
  searchFoods: (...a: unknown[]) => mockSearchFoods(...a),
  getFoodDetail: jest.fn(),
  sortServings: (s: unknown) => s,
  warmFoodIndex: jest.fn(),
}));
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: null }) }));
jest.mock('expo-router', () => ({
  router: { navigate: jest.fn(), push: jest.fn() },
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
}));

import { EntrySheet } from '@/components/EntrySheet';
import { SheetHeader } from '@/components/SheetHeader';
import { SubSheetHeader } from '@/components/SubSheetHeader';

const chickenHit = {
  source: 'usda',
  id: 'c1',
  description: 'Ground chicken',
  dataType: 'sr_legacy',
  servings: [
    { label: '4 oz crumbled (113 g)', grams: 113, kcal: 162, protein: 20, carbs: 0, fat: 9, kind: 'portion' },
    { label: '100 g', grams: 100, kcal: 143, protein: 17, carbs: 0, fat: 8, kind: 'per100g' },
  ],
};

const nb = (s: string) => s.replace(/[  ]/g, ' ');

beforeEach(() => {
  mockSearchFoods.mockReset().mockResolvedValue([]);
});

describe('TL-21 — the per-100 g number agrees with the list', () => {
  it('Check and add reads the 100 g row, not the rounded 4 oz pick rescaled', async () => {
    mockSearchFoods.mockResolvedValue([chickenHit]);
    const screen = await render(<EntrySheet visible editing={null} onSave={jest.fn()} onClose={jest.fn()} />);
    await fireEvent.changeText(screen.getByTestId('food-search-input'), 'chicken');
    await fireEvent.press(await waitFor(() => screen.getByText('Ground chicken')));
    await fireEvent.press(screen.getByTestId('portion-0'));
    // 20 g / 1.13 rounds to 18; the list's own 100 g row says 17.
    expect(nb(String(screen.getByTestId('entry-numbers-basis').props.children))).toBe(
      'These numbers are for 113 g. Per 100 g: 143 kcal · 17 g protein.',
    );
  });
});

describe('TL-8 — one sheet header', () => {
  it('a pushed step is drawn by SheetHeader: same title size as every sheet', async () => {
    const sub = await render(<SubSheetHeader title="Build a recipe" onBack={jest.fn()} onClose={jest.fn()} backTestID="b" closeTestID="c" />);
    const subTitle = StyleSheet.flatten(sub.getByText('Build a recipe').props.style);
    const root = await render(<SheetHeader title="Add water" leading={{ label: 'Cancel', onPress: jest.fn() }} />);
    const rootTitle = StyleSheet.flatten(root.getByText('Add water').props.style);
    expect(subTitle.fontSize).toBe(rootTitle.fontSize);
    // ‹ is a full target with its spoken name; Cancel on the right is not the
    // bold confirming weight.
    expect(sub.getByTestId('b').props.accessibilityLabel).toBe('Back');
    const cancel = StyleSheet.flatten(sub.getByText('Cancel').props.style);
    expect(cancel.fontWeight).toBe('600');
  });

  it('the add sheet uses it too, with Keep open in the trailing slot and the title under the row', async () => {
    const screen = await render(<EntrySheet visible editing={null} onSave={jest.fn()} onClose={jest.fn()} />);
    const title = StyleSheet.flatten(screen.getByTestId('entry-browse-title').props.style);
    const water = await render(<SheetHeader title="Add water" leading={{ label: 'Cancel', onPress: jest.fn() }} />);
    expect(title.fontSize).toBe(StyleSheet.flatten(water.getByText('Add water').props.style).fontSize);
    expect(screen.getByTestId('entry-keep-open')).toBeTruthy();
    expect(screen.getByTestId('entry-cancel')).toBeTruthy();
  });
});
