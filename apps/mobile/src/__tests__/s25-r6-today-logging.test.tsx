/**
 * S25 round 6 — Today & logging (R6-FINDINGS "Today + logging", TL-1…TL-18),
 * pinned where a regression would be silent:
 *
 * - TL-1: the entry form under the fixed Name/Calories head does not bounce
 *   when it fits, and a rule marks the head once the form scrolls under it.
 * - TL-4: Check and add says, in one sentence, what weight the numbers are
 *   for, and the food per 100 g at any other weight.
 * - TL-5: "Log again from yesterday" is a chip in the meal's own header.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { act, fireEvent, renderWithProviders as render, waitFor, within } from '@/test-utils';
import type { DailyLog } from '@macrolog/core';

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
import { MealEntries } from '@/components/MealEntries';
import { SubSheetHeader } from '@/components/SubSheetHeader';
import { DailyMetrics } from '@/components/DailyMetrics';
import { RecipeBuilder } from '@/components/RecipeBuilder';

const bananaHit = {
  source: 'usda',
  id: 'b1',
  description: 'Banana, raw',
  dataType: 'sr_legacy',
  servings: [
    { label: '1 medium (118 g)', grams: 118, kcal: 105, protein: 1.3, carbs: 27, fat: 0.4, kind: 'portion' },
    { label: '100 g', grams: 100, kcal: 89, protein: 1.1, carbs: 23, fat: 0.3, kind: 'per100g' },
  ],
};

const editing: DailyLog = {
  id: 'e1',
  calories: 452,
  protein: 33,
  carbs: 51,
  fat: 10,
  mealLabel: 'Greek yogurt, berries, granola',
  mealType: 'breakfast',
  date: new Date('2026-12-01T07:40:00'),
};

const nb = (s: string) => s.replace(/ /g, ' ');

beforeEach(() => {
  mockSearchFoods.mockReset().mockResolvedValue([]);
});

describe('TL-1 — the edit form does not slide under its fixed head', () => {
  it('no bounce while it fits; a rule under the head once it scrolls', async () => {
    const screen = await render(<EntrySheet visible editing={editing} onSave={jest.fn()} onClose={jest.fn()} />);
    const scroll = screen.getByTestId('entry-form-scroll');
    expect(scroll.props.alwaysBounceVertical).toBe(false);
    expect(scroll.props.overScrollMode).toBe('never');
    const edge = () => StyleSheet.flatten(screen.getByTestId('entry-form-edge').props.style);
    expect(edge().backgroundColor).toBe('transparent');
    await act(async () => {
      fireEvent.scroll(scroll, { nativeEvent: { contentOffset: { y: 40 } } });
    });
    expect(edge().backgroundColor).not.toBe('transparent');
    await act(async () => {
      fireEvent.scroll(scroll, { nativeEvent: { contentOffset: { y: 0 } } });
    });
    expect(edge().backgroundColor).toBe('transparent');
  });
});

describe('TL-4 — what the numbers on Check and add are for', () => {
  it('one sentence for the weight, and the food per 100 g at any other weight', async () => {
    mockSearchFoods.mockResolvedValue([bananaHit]);
    const screen = await render(<EntrySheet visible editing={null} onSave={jest.fn()} onClose={jest.fn()} />);
    await fireEvent.changeText(screen.getByTestId('food-search-input'), 'banana');
    await fireEvent.press(await waitFor(() => screen.getByText('Banana, raw')));
    await fireEvent.press(screen.getByTestId('portion-0'));
    const basis = screen.getByTestId('entry-numbers-basis');
    expect(nb(String(basis.props.children))).toBe('These numbers are for 4.2 oz (118 g). Per 100 g: 89 kcal · 1 g protein.');
    // The old fragment is gone.
    expect(nb(String(basis.props.children))).not.toMatch(/the portion below/);
  });

  // S25 r18 SHEET-2: Check and add confirms from its header like Write it in;
  // the totals the pinned bar carried are one plain line under the portion.
  it('Add sits in the header; what it adds is a line in the form, no pinned bar', async () => {
    mockSearchFoods.mockResolvedValue([bananaHit]);
    const onSave = jest.fn().mockResolvedValue(undefined);
    const screen = await render(<EntrySheet visible editing={null} onSave={onSave} onClose={jest.fn()} />);
    await fireEvent.changeText(screen.getByTestId('food-search-input'), 'banana');
    await fireEvent.press(await waitFor(() => screen.getByText('Banana, raw')));
    await fireEvent.press(screen.getByTestId('portion-0'));
    const add = within(screen.getByTestId('entry-form-head')).getByTestId('entry-save');
    expect(add).toHaveTextContent(/^Add$/);
    expect(add.props.accessibilityLabel).toMatch(/^Add, 105 calories/);
    expect(nb(String(screen.getByTestId('entry-adds-line').props.children))).toMatch(/^Adds 105 kcal · 1(\.3)? g protein$/);
    expect(screen.queryByTestId('entry-save-label')).toBeNull();
    await fireEvent.press(add);
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toMatchObject({ calories: 105 });
  });

  it('at 100 g, just the weight', async () => {
    mockSearchFoods.mockResolvedValue([bananaHit]);
    const screen = await render(<EntrySheet visible editing={null} onSave={jest.fn()} onClose={jest.fn()} />);
    await fireEvent.changeText(screen.getByTestId('food-search-input'), 'banana');
    await fireEvent.press(await waitFor(() => screen.getByText('Banana, raw')));
    await fireEvent.press(screen.getByTestId('portion-1'));
    expect(nb(String(screen.getByTestId('entry-numbers-basis').props.children))).toBe('These numbers are for 3.5 oz (100 g).');
    // Ounces first, as Search said it one tap earlier (S25 r18 UNIT-2).
  });

  // S25 r17 UNIT-1: search said "Adds 3.5 oz (100 g)"; the basis line says the
  // same ounces for an imperial user. The amount box says only its own unit
  // (S25 r19 UNIT-2b): "100 g (3.5 oz)" under "3.5 oz (100 g)" was one weight
  // in two orders.
  it('the amount box says only grams, the basis line the ounces, for an imperial user', async () => {
    mockSearchFoods.mockResolvedValue([bananaHit]);
    const screen = await render(<EntrySheet visible editing={null} unitSystem="us" onSave={jest.fn()} onClose={jest.fn()} />);
    await fireEvent.changeText(screen.getByTestId('food-search-input'), 'banana');
    await fireEvent.press(await waitFor(() => screen.getByText('Banana, raw')));
    await fireEvent.press(screen.getByTestId('portion-1'));
    expect(String(screen.getByTestId('entry-grams-unit', { includeHiddenElements: true }).props.children)).toBe('g');
    expect(nb(String(screen.getByTestId('entry-numbers-basis').props.children))).toBe('These numbers are for 3.5 oz (100 g).');
  });

  it('grams only for a metric user', async () => {
    mockSearchFoods.mockResolvedValue([bananaHit]);
    const screen = await render(<EntrySheet visible editing={null} unitSystem="metric" onSave={jest.fn()} onClose={jest.fn()} />);
    await fireEvent.changeText(screen.getByTestId('food-search-input'), 'banana');
    await fireEvent.press(await waitFor(() => screen.getByText('Banana, raw')));
    await fireEvent.press(screen.getByTestId('portion-1'));
    expect(screen.getByTestId('entry-grams-unit', { includeHiddenElements: true }).props.children).toBe('g');
    expect(nb(String(screen.getByTestId('entry-numbers-basis').props.children))).toBe('These numbers are for 100 g.');
  });
});

describe('TL-5 — "Log again" lives in the meal header', () => {
  const lunch: DailyLog = { id: 'l1', calories: 700, protein: 51, mealLabel: 'Chicken burrito bowl', mealType: 'lunch', date: new Date('2026-12-01T12:30:00') };

  it('a "Log again from yesterday" row in the empty meal, and only there (r7 TL-22, r8 NAME-1)', async () => {
    const onCopySlot = jest.fn();
    const view = await render(
      <MealEntries
        logs={[lunch]}
        onPress={jest.fn()}
        onAddToSlot={jest.fn()}
        copySlots={['dinner']}
        copySlotKcal={{ dinner: 764 }}
        onCopySlot={onCopySlot}
      />,
    );
    const chip = view.getByTestId('copy-slot-dinner');
    // Without yesterday's labels it names the meal (S25 r21 LOGA-3).
    expect(chip.props.accessibilityLabel).toBe("Log again yesterday's dinner, 764 calories");
    expect(chip).toHaveTextContent(/Same as yesterday: dinner\W+764\W+kcal$/);
    expect(view.queryByTestId('copy-slot-lunch')).toBeNull();
    expect(view.queryByTestId('copy-slot-breakfast')).toBeNull();
    await fireEvent.press(chip);
    expect(onCopySlot).toHaveBeenCalledWith('dinner');
  });

  // S25 r21 LOGA-3: the one-tap chip and a past day's "Log again today…"
  // picker shared one name; the chip now names the food it logs.
  it('names the foods it logs: two, then "+N more" (S25 r21 LOGA-3)', async () => {
    const view = await render(
      <MealEntries
        logs={[lunch]}
        onPress={jest.fn()}
        onAddToSlot={jest.fn()}
        copySlots={['dinner', 'breakfast']}
        copySlotKcal={{ dinner: 764, breakfast: 512 }}
        copySlotNames={{ dinner: ['Chicken thighs', 'Jasmine rice'], breakfast: ['Eggs', 'Toast', 'Coffee', 'Orange'] }}
        onCopySlot={jest.fn()}
      />,
    );
    const dinner = view.getByTestId('copy-slot-dinner');
    expect(dinner).toHaveTextContent(/Same as yesterday: Chicken thighs, Jasmine rice\W+764\W+kcal$/);
    expect(dinner.props.accessibilityLabel).toBe('Log again from yesterday: Chicken thighs, Jasmine rice, 764 calories');
    expect(view.getByTestId('copy-slot-breakfast')).toHaveTextContent(/Same as yesterday: Eggs, Toast\W+\+2\W+more\W+512\W+kcal$/);
    // Distinct from a past day's picker label.
    expect(view.queryByText(/Log again today/)).toBeNull();
  });

  it('is off while a copy is in flight', async () => {
    const view = await render(
      <MealEntries logs={[lunch]} onPress={jest.fn()} onAddToSlot={jest.fn()} copySlots={['dinner']} onCopySlot={jest.fn()} copyBusy />,
    );
    expect(view.getByTestId('copy-slot-dinner').props.accessibilityState).toMatchObject({ disabled: true, busy: true });
  });
});

describe('TL-10 — the portion count says what it multiplies', () => {
  it('"× 250 kcal", the one portion it opened with, however far it steps', async () => {
    const screen = await render(<EntrySheet visible editing={null} onSave={jest.fn()} onClose={jest.fn()} />);
    await fireEvent.press(screen.getByTestId('open-manual'));
    await fireEvent.changeText(screen.getByTestId('entry-calories'), '250');
    const of = () => nb(String(screen.getByTestId('entry-portion-of-kcal', { includeHiddenElements: true }).props.children));
    expect(of()).toBe('× 250 kcal');
    await fireEvent.press(screen.getByTestId('entry-portion-more'));
    expect(screen.getByTestId('entry-calories').props.value).toBe('375');
    expect(of()).toBe('× 250 kcal');
  });
});

describe('TL-14 / TL-16 — water', () => {
  const metrics = () =>
    render(
      <DailyMetrics
        water={16}
        sleep={null}
        activity={undefined}
        fastStartedAt={null}
        onAddWater={jest.fn()}
        onSetSleep={jest.fn()}
        onStartFast={jest.fn()}
        onBreakFast={jest.fn()}
      />,
    );

  it('−8 is drawn neutral, not as a fourth add pill', async () => {
    const view = await metrics();
    const minus = StyleSheet.flatten(view.getByTestId('water-minus').props.style);
    const plus = StyleSheet.flatten(view.getByTestId('water-plus-8').props.style);
    // A secondary chip since S25 r12 TODAY-3 (outlined-vs-filled read as two
    // kinds of control); still never drawn as one of the add pills.
    expect(plus.backgroundColor).not.toBe('transparent');
    expect(minus.backgroundColor).not.toBe(plus.backgroundColor);
    // A neutral tint, not white (S25 r23 WAT-3): a white chip beside teal
    // ones read as the selected state.
    const { palettes } = require('@/theme');
    expect([palettes.light.colors.line, palettes.dark.colors.line]).toContain(minus.backgroundColor);
    expect([palettes.light.colors.inputBg, palettes.dark.colors.inputBg]).not.toContain(minus.backgroundColor);
  });

  it('the field does not repeat the unit drawn beside it, and its button says Add', async () => {
    const view = await metrics();
    await fireEvent.press(view.getByTestId('water-open'));
    expect(view.getByTestId('water-input').props.placeholder).toBe('How much?');
    expect(view.getByTestId('water-save')).toHaveTextContent('Add');
    expect(view.getByTestId('water-save').props.accessibilityHint).toBe('Enter an amount');
  });
});

describe('TL-18 — managing Quick add says what × removes', () => {
  it('a note in manage mode only', async () => {
    const preset = { id: 'p1', name: 'Oats', calories: 300, protein: 10 };
    const screen = await render(
      <EntrySheet visible editing={null} onSave={jest.fn()} onClose={jest.fn()} presets={[preset]} onDeletePreset={jest.fn()} />,
    );
    expect(screen.queryByTestId('quick-manage-note')).toBeNull();
    await fireEvent.press(screen.getByTestId('manage-quick-add'));
    expect(screen.getByTestId('quick-manage-note')).toHaveTextContent(/removes the shortcut only. Undo brings it back/);
  });
});

describe('TL-8 — a pushed step can close the whole sheet', () => {
  it('‹ steps back, Cancel (top right) closes', async () => {
    const onBack = jest.fn();
    const onClose = jest.fn();
    const view = await render(
      <SubSheetHeader title="Build a recipe" onBack={onBack} onClose={onClose} backTestID="b" closeTestID="c" />,
    );
    await fireEvent.press(view.getByTestId('c'));
    expect(onClose).toHaveBeenCalled();
    expect(onBack).not.toHaveBeenCalled();
    expect(view.getByTestId('c')).toHaveTextContent('Cancel');
    await fireEvent.press(view.getByTestId('b'));
    expect(onBack).toHaveBeenCalled();
  });

  // S25 r21 SAVE-1: the builder's confirm moved to the header's right slot,
  // so it has Write it in's shape: ‹ back to the search, Use this top right
  // (the sheet still closes by its grabber / a swipe down).
  it('the recipe builder: ‹ steps back, its confirm sits top right', async () => {
    const onCancel = jest.fn();
    const view = await render(<RecipeBuilder onApply={jest.fn()} onCancel={onCancel} onClose={jest.fn()} />);
    expect(view.queryByTestId('recipe-close')).toBeNull();
    expect(view.getByTestId('recipe-apply').props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(view.getByTestId('recipe-back'));
    expect(onCancel).toHaveBeenCalled();
  });
});

