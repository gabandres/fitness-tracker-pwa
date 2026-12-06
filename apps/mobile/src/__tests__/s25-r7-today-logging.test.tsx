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
      'These numbers are for 4 oz (113 g). Per 100 g: 143 kcal · 17 g protein.',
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

  it('the add sheet uses it too, the title under the row, Keep open in More ways (S25 r12 ADD-3)', async () => {
    const screen = await render(<EntrySheet visible editing={null} onSave={jest.fn()} onClose={jest.fn()} />);
    const title = StyleSheet.flatten(screen.getByTestId('entry-browse-title').props.style);
    expect(screen.queryByTestId('entry-keep-open')).toBeNull();
    expect(screen.getByTestId('entry-cancel')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('open-more'));
    expect(screen.getByTestId('entry-keep-open')).toBeTruthy();
    // Below the list of actions, out of its card (S25 r22 MORE-2).
    const { within } = require('@testing-library/react-native');
    expect(within(screen.getByTestId('entry-more-list')).queryByTestId('entry-keep-open')).toBeNull();
    expect(within(screen.getByTestId('entry-more-list')).getByTestId('open-recipe')).toBeTruthy();
    const water = await render(<SheetHeader title="Add water" leading={{ label: 'Cancel', onPress: jest.fn() }} />);
    expect(title.fontSize).toBe(StyleSheet.flatten(water.getByText('Add water').props.style).fontSize);
  });
});

describe('TL-20 — a portion row is one tap to review, ⊕ to add', () => {
  it('no visible "Review" word; the stepper says Servings; the row keeps "Review" as its spoken name', async () => {
    mockSearchFoods.mockResolvedValue([chickenHit]);
    const screen = await render(<EntrySheet visible editing={null} onSave={jest.fn()} onClose={jest.fn()} />);
    await fireEvent.changeText(screen.getByTestId('food-search-input'), 'chicken');
    await fireEvent.press(await waitFor(() => screen.getByText('Ground chicken')));
    expect(screen.queryByText('Review')).toBeNull();
    expect(screen.getByText('Servings', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId('portion-0').props.accessibilityLabel).toMatch(/Review$/);
    expect(screen.getByTestId('portion-add-0')).toBeTruthy();
  });
});

describe('TL-25 — one way to start a recipe', () => {
  it('an Ingredients heading over the search, and "+ Add ingredient" only once row 1 holds something', async () => {
    const { RecipeBuilder } = require('@/components/RecipeBuilder');
    const view = await render(<RecipeBuilder onApply={jest.fn()} onCancel={jest.fn()} />);
    expect(view.getByTestId('recipe-ingredients-head')).toHaveTextContent('Ingredients');
    // S25 r17 REC-1: "+ Add ingredient" is the form's first action; no bare search field.
    expect(view.queryByTestId('recipe-ing-name-0')).toBeNull();
    await fireEvent.press(view.getByTestId('recipe-add-ing'));
    expect(view.queryByTestId('recipe-add-ing')).toBeNull();
    await fireEvent.changeText(view.getByTestId('recipe-ing-name-0'), 'Rice');
    expect(view.getByTestId('recipe-add-ing')).toBeTruthy();
  });
});

describe('TL-28 — "Adds 1 giblets" reads as the weight', () => {
  it('a count of one before a plural falls back to grams', () => {
    const { shortServingLabel } = require('@/components/FoodHitText');
    expect(nb(shortServingLabel({ label: '1 giblets (115 g)', grams: 115 }, 'en', 'metric'))).toBe('115 g');
    expect(shortServingLabel({ label: '1 glass (240 g)', grams: 240 }, 'en', 'metric')).toBe('1 glass (240 g)');
    expect(shortServingLabel({ label: '1 breast (118 g)', grams: 118 }, 'en', 'metric')).toBe('1 breast (118 g)');
  });
});
