/**
 * S25 round 8 — Today & logging (R8-FINDINGS "Today + logging"), pinned where
 * a regression would be silent.
 */
import React from 'react';
import { act, fireEvent, renderWithProviders as render, waitFor } from '@/test-utils';
import type { MealPreset } from '@macrolog/core';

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

beforeEach(() => {
  mockSearchFoods.mockReset().mockResolvedValue([]);
});

describe('TL-8 — one header shape for every sheet, in fact', () => {
  // The four shapes R8 counted: Cancel+title (water), ‹ title Cancel (pushed
  // step), Cancel title Select all (Log again), title Done (glossary).
  const shapes = {
    water: <SheetHeader testID="h" title="Add water" leading={{ label: 'Cancel', onPress: jest.fn() }} />,
    pushed: <SubSheetHeader title="Write it in" onBack={jest.fn()} onClose={jest.fn()} backTestID="b" closeTestID="c" />,
    relog: (
      <SheetHeader
        testID="h"
        title="Log again today"
        leading={{ label: 'Cancel', onPress: jest.fn() }}
        trailing={{ label: 'Select all', onPress: jest.fn() }}
      />
    ),
    glossary: <SheetHeader testID="h" title="Numbers explained" trailing={{ label: 'Done', onPress: jest.fn() }} />,
  };

  it.each(Object.entries(shapes))('%s: a button row, then the title on its own line', async (_name, el) => {
    const ui = await render(el);
    const title = ui.getByRole('header');
    // The title's parent is the header itself, not the button row: it never
    // shares a line with a button.
    const header = title.parent!;
    const kids = header.children.filter((c) => typeof c !== 'string');
    expect(kids).toHaveLength(2);
    expect(kids[1]).toBe(title);
    expect(kids[0]).not.toHaveTextContent(new RegExp(String(title.props.children)));
  });
});

describe('REC-1 — no "Per serving 0 kcal" before an ingredient', () => {
  it('appears once an ingredient has calories', async () => {
    const { RecipeBuilder } = require('@/components/RecipeBuilder');
    const view = await render(<RecipeBuilder onApply={jest.fn()} onCancel={jest.fn()} />);
    expect(view.queryByTestId('recipe-per-serving')).toBeNull();
    await fireEvent.press(view.getByTestId('recipe-add-ing'));
    await fireEvent.changeText(view.getByTestId('recipe-ing-name-0'), 'Rice');
    expect(view.queryByTestId('recipe-per-serving')).toBeNull();
    await fireEvent.changeText(view.getByTestId('recipe-ing-kcal-0'), '200');
    expect(view.getByTestId('recipe-per-serving')).toHaveTextContent(/200/);
  });
});

describe('TL-26 — the import step says where a link comes from', () => {
  it('three steps under the field until there is a result', async () => {
    const { RecipeImport } = require('@/components/RecipeImport');
    const view = await render(<RecipeImport onApply={jest.fn()} onCancel={jest.fn()} onClose={jest.fn()} />);
    const how = view.getByTestId('recipe-import-how');
    expect(how).toHaveTextContent(/How to get the link/);
    expect(how).toHaveTextContent(/Open the recipe in your browser\./);
    expect(how).toHaveTextContent(/then tap Paste\./);
  });

  // S25 r23 IMP-3: while the page loads, the body says so (it was empty).
  it('says it is reading the page while the import runs', async () => {
    const { RecipeImport } = require('@/components/RecipeImport');
    const realFetch = global.fetch;
    let release: (v: unknown) => void = () => {};
    global.fetch = jest.fn(() => new Promise((r) => { release = r; })) as never;
    try {
      const view = await render(<RecipeImport onApply={jest.fn()} onCancel={jest.fn()} onClose={jest.fn()} />);
      await fireEvent.changeText(view.getByTestId('recipe-import-url'), 'https://example.com/r');
      await act(async () => { fireEvent.press(view.getByTestId('recipe-import-fetch')); });
      expect(view.getByTestId('recipe-import-loading')).toHaveTextContent('Reading the recipe page. This takes a few seconds.');
      expect(view.queryByTestId('recipe-import-how')).toBeNull();
      await act(async () => { release({ ok: false, status: 404 }); });
      await waitFor(() => expect(view.queryByTestId('recipe-import-loading')).toBeNull());
    } finally {
      global.fetch = realFetch;
    }
  });
});

describe('ADD-1 — the add sheet says its meal can change', () => {
  const preset: MealPreset = { id: 'p1', name: 'Oats', calories: 300, protein: 10 };

  it('a chip after "Add food" names the meal; picking another files the Quick add there', async () => {
    const onSave = jest.fn();
    const prefill = { mealType: 'lunch' } as unknown as Parameters<typeof EntrySheet>[0]['initialPrefill'];
    const screen = await render(
      <EntrySheet visible editing={null} onSave={onSave} onClose={jest.fn()} presets={[preset]} initialPrefill={prefill} />,
    );
    expect(screen.getByTestId('entry-browse-title')).toHaveTextContent(/^Add food$/);
    const chip = screen.getByTestId('entry-meal-chip');
    expect(chip.props.accessibilityLabel).toBe('Meal: Lunch');
    expect(chip.props.accessibilityHint).toBeTruthy();
    // No native menu under jest: a tap steps to the next meal.
    await fireEvent.press(chip);
    expect(screen.getByTestId('entry-meal-chip').props.accessibilityLabel).toBe('Meal: Dinner');
    await fireEvent.press(screen.getByTestId('preset-p1'));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0].mealType).toBe('dinner');
  });
});
