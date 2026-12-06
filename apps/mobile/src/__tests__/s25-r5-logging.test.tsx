/**
 * S25 round 5 — Today & logging (R5-FINDINGS 1–16), pinned where a regression
 * would be silent:
 *
 * - REC-1: a recipe ingredient's name searches the on-device food index, and a
 *   pick fills kcal, protein and the portion, which then rescales them.
 * - SRCH-1: a result row draws a short title over the USDA clauses, and ⊕ on a
 *   meat logs a meal-sized portion (display/default only — ranking untouched).
 * - FAST-1: "Start a fast now" is the ink primary, not the accent; the past
 *   fast's Save is the outlined second action, named for what it saves.
 * - SHEET-1: the fast sheet has a Cancel, top left.
 */
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: null }) }));
jest.mock('@/components/BottomSheet', () => require('./js-sheet').jsSheetModule());

const chickenHit = {
  source: 'fdc',
  id: 'c1',
  description: 'Chicken, breast, baked, coated, skin / coating eaten',
  dataType: 'sr_legacy',
  servings: [
    { label: '1 oz, cooked (28 g)', grams: 28, kcal: 58, protein: 7, kind: 'portion' },
    { label: '1 medium breast (120 g)', grams: 120, kcal: 250, protein: 30, kind: 'portion' },
    { label: '100 g', grams: 100, kcal: 208, protein: 25, kind: 'per100g' },
  ],
};
const mockLocalSearch = jest.fn((_q: string, _n?: number) => [chickenHit]);
jest.mock('@/lib/localFoodSearch', () => ({
  localSearch: (q: string, n?: number) => mockLocalSearch(q, n),
  warmFoodIndex: jest.fn(),
}));
const mockSearchFoods = jest.fn();
jest.mock('@/lib/foodSearch', () => ({
  searchFoods: (...a: unknown[]) => mockSearchFoods(...a),
  getFoodDetail: jest.fn(),
  sortServings: (s: unknown) => s,
  warmFoodIndex: jest.fn(),
}));

import React from 'react';
import { StyleSheet } from 'react-native';
import { act, fireEvent, renderWithProviders as render, waitFor } from '@/test-utils';
import { RecipeBuilder } from '@/components/RecipeBuilder';
import { FoodSearch } from '@/components/FoodSearch';
import { FastSheet } from '@/components/FastSheet';
import { palettes } from '@/theme';

beforeEach(() => {
  mockLocalSearch.mockClear();
  mockSearchFoods.mockReset().mockResolvedValue([chickenHit]);
});

describe('REC-1 — ingredients come from the food index', () => {
  it('a typed name offers foods; a pick fills kcal, protein and the portion', async () => {
    const view = await render(<RecipeBuilder onApply={jest.fn()} onCancel={jest.fn()} />);
    await act(async () => { fireEvent.press(view.getByTestId('recipe-add-ing')); });
    await act(async () => { fireEvent(view.getByTestId('recipe-ing-name-0'), 'focus'); });
    await act(async () => { fireEvent.changeText(view.getByTestId('recipe-ing-name-0'), 'chicken'); });
    expect(mockLocalSearch).toHaveBeenCalledWith('chicken', 3);
    const row = view.getByTestId('recipe-suggest-0-0');
    // The search list's own row text, and a spoken name holding the visible title.
    expect(view.getByTestId('search-hit-title-recipe-0-0')).toHaveTextContent('Chicken breast, baked, coated');
    expect(row.props.accessibilityLabel).toContain('Use Chicken breast, baked, coated, skin / coating eaten:');
    // The number and its unit are one word (S25 AX-13): a no-break space.
    expect(row.props.accessibilityLabel).toMatch(/1 medium breast \(4\.2\soz\)/);
    expect(row.props.accessibilityLabel).toContain('250 calories');

    await act(async () => { fireEvent.press(row); });
    expect(view.getByTestId('recipe-ing-name-0').props.value).toBe('Chicken breast, baked, coated, skin / coating eaten');
    // A picked food's numbers are text, not fields (S25 r6 TL-2).
    expect(view.queryByTestId('recipe-ing-kcal-0')).toBeNull();
    expect(view.getByTestId('recipe-ing-numbers-0')).toHaveTextContent(/^250\skcal · 30\sg protein$/);
    expect(view.getByTestId('recipe-ing-grams-0').props.value).toBe('120');
    expect(view.queryByTestId('recipe-suggest-0')).toBeNull();

    // The portion drives the numbers.
    await act(async () => { fireEvent.changeText(view.getByTestId('recipe-ing-grams-0'), '240'); });
    expect(view.getByTestId('recipe-ing-numbers-0')).toHaveTextContent(/^500\skcal · 60\sg protein$/);
    // − / + step by half the picked portion, as Check and add's stepper does.
    await act(async () => { fireEvent.press(view.getByTestId('recipe-ing-less-0')); });
    expect(view.getByTestId('recipe-ing-grams-0').props.value).toBe('180');
    expect(view.getByTestId('recipe-ing-numbers-0')).toHaveTextContent(/^375\skcal/);
    await act(async () => { fireEvent.press(view.getByTestId('recipe-ing-more-0')); });
    expect(view.getByTestId('recipe-ing-grams-0').props.value).toBe('240');

    // A changed name lets the food go: the numbers become the user's fields.
    await act(async () => { fireEvent.changeText(view.getByTestId('recipe-ing-name-0'), 'My chicken'); });
    expect(view.queryByTestId('recipe-ing-portion-0')).toBeNull();
    expect(view.getByTestId('recipe-ing-kcal-0').props.value).toBe('500');
    await act(async () => { fireEvent.changeText(view.getByTestId('recipe-ing-kcal-0'), '480'); });
    expect(view.getByTestId('recipe-per-serving')).toHaveTextContent(/480/);
  });

  it('a name under two characters asks nothing of the index', async () => {
    const view = await render(<RecipeBuilder onApply={jest.fn()} onCancel={jest.fn()} />);
    await act(async () => { fireEvent.press(view.getByTestId('recipe-add-ing')); });
    await act(async () => { fireEvent(view.getByTestId('recipe-ing-name-0'), 'focus'); });
    await act(async () => { fireEvent.changeText(view.getByTestId('recipe-ing-name-0'), 'c'); });
    expect(mockLocalSearch).not.toHaveBeenCalled();
    expect(view.queryByTestId('recipe-suggest-0')).toBeNull();
  });

});

describe('SRCH-1 — result rows', () => {
  it('a short title over the clauses, and ⊕ on a meat logs a meal, not an ounce', async () => {
    const onQuickLog = jest.fn();
    const view = await render(<FoodSearch onPick={jest.fn()} onQuickLog={onQuickLog} />);
    await act(async () => { fireEvent.changeText(view.getByTestId('food-search-input'), 'chicken breast'); });
    await waitFor(() => expect(view.getByTestId('search-hit-title-fdc-c1')).toBeTruthy());
    expect(view.getByTestId('search-hit-title-fdc-c1')).toHaveTextContent('Chicken breast, baked, coated');
    expect(view.getByTestId('search-hit-detail-fdc-c1')).toHaveTextContent('skin / coating eaten');
    expect(view.getByTestId('search-hit-portion-fdc-c1')).toHaveTextContent(/^Adds 1 medium breast \(4\.2\soz\) · 250\skcal · 30\sg protein$/);
    // One numbers line (S25 r6 TL-3): no per-100 g line on the row.
    expect(view.queryByTestId('search-hit-base-fdc-c1')).toBeNull();
    // The row's spoken name is still the whole name.
    expect(view.getByTestId('search-hit-fdc-c1').props.accessibilityLabel).toMatch(/^Chicken breast, baked, coated, skin \/ coating eaten, /);
    await act(async () => { fireEvent.press(view.getByTestId('search-hit-add-fdc-c1')); });
    expect(onQuickLog).toHaveBeenCalledWith(expect.objectContaining({ calories: 250, protein: 30 }));
    expect(onQuickLog.mock.calls[0][0].serving.grams).toBe(120);
  });
});

describe('FAST-1 / SHEET-1 — the fasting sheet', () => {
  const inks = [palettes.light.colors.ink, palettes.dark.colors.ink];
  const accents = [palettes.light.colors.accent, palettes.dark.colors.accent];

  it('Start now is the ink primary; the header\'s text button reads "Save" (S25 r21 SAVE-1, r25 FAST-6)', async () => {
    const view = await render(
      <FastSheet visible mode="add" onStartNow={jest.fn()} onSave={jest.fn()} onClose={jest.fn()} />,
    );
    const start = StyleSheet.flatten(view.getByTestId('fast-start-now').props.style);
    expect(inks).toContain(start.backgroundColor);
    expect(accents).not.toContain(start.backgroundColor);
    // The header Save is there on arrival, faint, as on every form (S25 r24
    // FAST-5): no hidden confirm, and no line saying where it will appear.
    expect(view.queryByTestId('fast-past-hint')).toBeNull();
    expect(view.queryByText(/Save appears at the top/)).toBeNull();
    const save = view.getByTestId('fast-save');
    // One confirm per mode (S25 r25 FAST-6): drawn "Save", spoken "Save past fast".
    expect(save).toHaveTextContent(/^Save$/);
    expect(save.props.accessibilityState).toMatchObject({ disabled: true });
    expect(view.getByLabelText('Save past fast. Pick when the fast started and ended to save it.')).toBeTruthy();
    // A faint tap says why and outlines both unpicked rows.
    const border = (id: string) => StyleSheet.flatten(view.getByTestId(id).props.style).borderWidth;
    expect(border('fast-start-row')).toBe(1);
    await fireEvent.press(save);
    expect(view.getByTestId('fast-save-hint')).toHaveTextContent('Pick when the fast started and ended to save it.');
    expect(border('fast-start-row')).toBe(2);
    expect(border('fast-end-row')).toBe(2);
    // Picking the start clears its outline; the end keeps its own.
    await fireEvent.press(view.getByTestId('fast-start-row'));
    expect(border('fast-start-row')).toBe(1);
    expect(border('fast-end-row')).toBe(2);
    // Top right since S25 r21 SAVE-1, a text button with no fill; faint until
    // both times are picked.
    expect(StyleSheet.flatten(save.props.style).backgroundColor).toBeUndefined();
    expect(save.props.accessibilityState).toMatchObject({ disabled: true });
  });

  it('a faint tap from an earlier opening leaves no outline on the next (r24 review)', async () => {
    const sheet = (visible: boolean) => (
      <FastSheet visible={visible} mode="add" onStartNow={jest.fn()} onSave={jest.fn()} onClose={jest.fn()} />
    );
    const view = await render(sheet(true));
    await fireEvent.press(view.getByTestId('fast-save'));
    expect(view.getByTestId('fast-save-hint')).toBeTruthy();
    await view.rerender(sheet(false));
    await view.rerender(sheet(true));
    expect(view.queryByTestId('fast-save-hint')).toBeNull();
    expect(StyleSheet.flatten(view.getByTestId('fast-start-row').props.style).borderWidth).toBe(1);
    expect(StyleSheet.flatten(view.getByTestId('fast-end-row').props.style).borderWidth).toBe(1);
  });

  it('the past fast opens blank — no guessed times — until each row is picked (S25 r13 FAST-1)', async () => {
    const view = await render(
      <FastSheet
        visible
        mode="add"
        onStartNow={jest.fn()}
        prefill={{ startedAt: new Date(2026, 11, 1, 19, 40), endedAt: new Date(2026, 11, 2, 7, 15) }}
        onSave={jest.fn()}
        onClose={jest.fn()}
      />,
    );
    expect(view.getByTestId('fast-start-row')).toHaveTextContent(/Pick a day and time/);
    expect(view.getByTestId('fast-end-row')).toHaveTextContent(/Pick a day and time/);
    expect(view.queryByTestId('fast-duration')).toBeNull();
    expect(view.getByTestId('fast-save').props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(view.getByTestId('fast-start-row'));
    expect(view.getByTestId('fast-save').props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(view.getByTestId('fast-end-row'));
    expect(view.getByTestId('fast-start-row')).not.toHaveTextContent(/Pick a day and time/);
    expect(view.getByTestId('fast-duration')).toBeTruthy();
    expect(view.getByTestId('fast-save').props.accessibilityState).toMatchObject({ disabled: false });
  });

  it('without Start now, Save is the plain primary', async () => {
    const view = await render(<FastSheet visible mode="add" onSave={jest.fn()} onClose={jest.fn()} />);
    expect(view.getByTestId('fast-save')).toHaveTextContent(/^Save$/);
  });

  it('has a Cancel, top left, that closes an untouched sheet', async () => {
    const onClose = jest.fn();
    const view = await render(<FastSheet visible mode="add" onSave={jest.fn()} onClose={onClose} />);
    expect(view.getByTestId('fast-cancel')).toHaveTextContent('Cancel');
    await act(async () => { fireEvent.press(view.getByTestId('fast-cancel')); });
    expect(onClose).toHaveBeenCalled();
  });
});
