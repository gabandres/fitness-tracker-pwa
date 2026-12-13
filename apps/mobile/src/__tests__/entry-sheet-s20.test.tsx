import React from 'react';
import { act, fireEvent, renderWithProviders as render, waitFor, within } from '@/test-utils';
import { LOG_LABEL_MAX, type CustomFood, type DailyLog, type MealPreset } from '@macrolog/core';

/**
 * The add-meal review (S20), pinned where a regression would be silent:
 *
 * - B1: the rules' ceilings are said on the form before Save is possible — the
 *   name field stops at 100, a long pick lands capped, kcal ≥ 20000 and a
 *   macro ≥ 1000 block Save with a line saying why.
 * - U7: 0 kcal saves once the entry is named.
 * - B5: an English `1,250` is 1250 kcal.
 * - U3 / U4: ⊕ on a search hit and a typed "350 40p" each log in one tap.
 * - B6, B7, C2, U8 and the per-slot add row's preselected slot.
 */

// iOS presents this sheet natively, through a route this test does not mount.
jest.mock('@/components/BottomSheet', () => require('./js-sheet').jsSheetModule());

const mockSearchFoods = jest.fn();
jest.mock('@/lib/foodSearch', () => ({
  searchFoods: (...a: unknown[]) => mockSearchFoods(...a),
  getFoodDetail: jest.fn(),
  sortServings: (s: unknown) => s,
  warmFoodIndex: jest.fn(),
}));
let mockLocale: string | undefined;
jest.mock('@/lib/auth', () => ({
  useAuth: () => ({ user: { uid: 'u1' }, profile: mockLocale ? { preferredLocale: mockLocale } : null }),
}));
jest.mock('expo-router', () => ({ router: { navigate: jest.fn() } }));
let mockScanner: { onPick: (est: unknown) => void; onSearchByName?: () => void } | null = null;
jest.mock('@/components/BarcodeScanner', () => ({
  BarcodeScanner: (p: { onPick: (est: unknown) => void; onSearchByName?: () => void }) => {
    mockScanner = p;
    return null;
  },
}));
const mockShowToast = jest.fn();
jest.mock('@/components/Toast', () => ({
  showToast: (...a: unknown[]) => mockShowToast(...a),
  ToastSheetHost: () => null,
}));
const mockConfirm = jest.fn();
jest.mock('@/components/ConfirmSheet', () => ({ confirm: (...a: unknown[]) => mockConfirm(...a) }));

import { EntrySheet } from '@/components/EntrySheet';
import { hitLine, shortServingLabel } from '@/components/FoodSearch';
import { LOCALE_DEFS } from '@/i18n/registry';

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

beforeEach(() => {
  mockLocale = undefined;
  mockScanner = null;
  mockSearchFoods.mockReset().mockResolvedValue([]);
  mockShowToast.mockReset();
  mockConfirm.mockReset();
});

async function openForm(onSave = jest.fn().mockResolvedValue(undefined)) {
  const screen = await render(<EntrySheet visible editing={null} onSave={onSave} onClose={jest.fn()} />);
  await fireEvent.press(screen.getByTestId('open-manual'));
  return { screen, onSave };
}

const saveState = (screen: Awaited<ReturnType<typeof openForm>>['screen']) =>
  screen.getByTestId('entry-save').props.accessibilityState;

describe('S25 r4 FD-2 — the check-and-add form', () => {
  it('wraps a long name instead of truncating it, and never types a line break', async () => {
    const { screen } = await openForm();
    const name = screen.getByTestId('entry-label');
    expect(name.props.multiline).toBe(true);
    await fireEvent.changeText(name, 'Chicken breast,\nboneless');
    expect(screen.getByTestId('entry-label').props.value).toBe('Chicken breast, boneless');
  });

  it('groups the "also" actions in one card', async () => {
    const { screen } = await openForm();
    await fireEvent.changeText(screen.getByTestId('entry-calories'), '300');
    const group = screen.getByTestId('entry-links');
    expect(within(group).getByTestId('entry-add-note')).toBeTruthy();
  });
});

describe('B1 — the rules’ bounds, on the form', () => {
  it('caps the name field at the rules’ 100 characters', async () => {
    const { screen } = await openForm();
    expect(screen.getByTestId('entry-label').props.maxLength).toBe(LOG_LABEL_MAX);
  });

  it('lands a 150-character food name capped, and saves it capped', async () => {
    const long = `Restaurant platter ${'with extra sides '.repeat(8)}`.trim();
    expect(long.length).toBeGreaterThan(LOG_LABEL_MAX);
    mockSearchFoods.mockResolvedValue([{ ...bananaHit, description: long, servings: [bananaHit.servings[0]] }]);
    const onSave = jest.fn().mockResolvedValue(undefined);
    const screen = await render(<EntrySheet visible editing={null} onSave={onSave} onClose={jest.fn()} />);
    await fireEvent.changeText(screen.getByTestId('food-search-input'), 'platter');
    await fireEvent.press(await waitFor(() => screen.getByText(long)));

    const label = screen.getByTestId('entry-label').props.value as string;
    expect(Array.from(label).length).toBe(LOG_LABEL_MAX);
    await fireEvent.press(screen.getByTestId('entry-save'));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(Array.from(onSave.mock.calls[0][0].mealLabel as string).length).toBeLessThanOrEqual(LOG_LABEL_MAX);
  });

  it('blocks 20000 kcal with a line saying why, and allows 19999', async () => {
    const { screen, onSave } = await openForm();
    await fireEvent.changeText(screen.getByTestId('entry-calories'), '20000');
    expect(screen.getByTestId('entry-kcal-error')).toBeTruthy();
    expect(saveState(screen)).toEqual(expect.objectContaining({ disabled: true }));
    expect(screen.getByTestId('entry-save').props.accessibilityHint).toBe('Fix the number marked in red to add.');
    await fireEvent.press(screen.getByTestId('entry-save'));
    expect(onSave).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByTestId('entry-calories'), '19999');
    expect(screen.queryByTestId('entry-kcal-error')).toBeNull();
    expect(saveState(screen)).toEqual(expect.objectContaining({ disabled: false }));
  });

  it('blocks a macro of 1000 g and names which one', async () => {
    const { screen } = await openForm();
    await fireEvent.changeText(screen.getByTestId('entry-calories'), '400');
    await fireEvent.changeText(screen.getByTestId('entry-carbs'), '1000');
    expect(screen.getByTestId('entry-macro-error').props.children).toMatch(/Carbs can be up to 999\sg/);
    expect(saveState(screen)).toEqual(expect.objectContaining({ disabled: true }));
    await fireEvent.changeText(screen.getByTestId('entry-carbs'), '999');
    expect(screen.queryByTestId('entry-macro-error')).toBeNull();
  });

  it('says why Save is off when calories are empty', async () => {
    const { screen } = await openForm();
    expect(screen.getByTestId('entry-save').props.accessibilityHint).toBe('Enter calories to add.');
  });
});

describe('U7 — zero calories', () => {
  it('saves 0 kcal once the entry is named, and says so until it is', async () => {
    const { screen, onSave } = await openForm();
    await fireEvent.changeText(screen.getByTestId('entry-calories'), '0');
    expect(saveState(screen)).toEqual(expect.objectContaining({ disabled: true }));
    expect(screen.getByTestId('entry-save-hint').props.children).toBe('Give it a name to log 0 kcal.');

    await fireEvent.changeText(screen.getByTestId('entry-label'), 'Black coffee');
    expect(screen.queryByTestId('entry-save-hint')).toBeNull();
    await fireEvent.press(screen.getByTestId('entry-save'));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toMatchObject({ calories: 0, mealLabel: 'Black coffee' });
  });
});

describe('B5 — numbers in the user’s locale', () => {
  it('saves an English 1,250 as 1250, not 1.25', async () => {
    const { screen, onSave } = await openForm();
    await fireEvent.changeText(screen.getByTestId('entry-calories'), '1,250');
    await fireEvent.press(screen.getByTestId('entry-save'));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0].calories).toBe(1250);
  });

  it('prefills a pt-BR form with comma decimals, and sentence-cases the slots', async () => {
    mockLocale = 'pt-BR';
    mockSearchFoods.mockResolvedValue([bananaHit]);
    const screen = await render(<EntrySheet visible editing={null} onSave={jest.fn()} onClose={jest.fn()} />);
    await fireEvent.changeText(screen.getByTestId('food-search-input'), 'banana');
    await fireEvent.press(await waitFor(() => screen.getByText('Banana, raw')));
    await fireEvent.press(screen.getByTestId('portion-0'));
    await fireEvent.changeText(screen.getByTestId('entry-grams'), '236');
    expect(screen.getByTestId('entry-protein').props.value).toBe('2,6');
    expect(screen.getByText('Café da manhã')).toBeTruthy();
  });
});

describe('U4 — a typed calorie count', () => {
  it('offers "Log 350 kcal" for "350 40p" and logs it in one tap', async () => {
    const onSave = jest.fn().mockResolvedValue(undefined);
    const onClose = jest.fn();
    const screen = await render(<EntrySheet visible editing={null} onSave={onSave} onClose={onClose} />);
    await fireEvent.changeText(screen.getByTestId('food-search-input'), '350 40p');

    const row = await waitFor(() => screen.getByTestId('search-quick-add'));
    expect(screen.getByText('Log 350 kcal')).toBeTruthy();
    // Spoken as a word: "kcal" is read letter by letter (A5).
    expect(row.props.accessibilityLabel).toBe('Log 350 calories, 40 grams of protein');
    await fireEvent.press(row);

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ calories: 350, protein: 40 }));
    expect(onClose).toHaveBeenCalled();
  });

  it('logs it from the keyboard’s Return too', async () => {
    const onSave = jest.fn().mockResolvedValue(undefined);
    const screen = await render(<EntrySheet visible editing={null} onSave={onSave} onClose={jest.fn()} />);
    await fireEvent.changeText(screen.getByTestId('food-search-input'), '350');
    await fireEvent(screen.getByTestId('food-search-input'), 'submitEditing');
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ calories: 350 }));
  });

  it('is not offered for a food name', async () => {
    const screen = await render(<EntrySheet visible editing={null} onSave={jest.fn()} onClose={jest.fn()} />);
    await fireEvent.changeText(screen.getByTestId('food-search-input'), 'banana');
    expect(screen.queryByTestId('search-quick-add')).toBeNull();
  });

  // S25 ADD-1: "350" was answered with "Add “350” yourself" and "Scan its
  // barcode" under "Log 350 kcal" — offers for a food nobody named.
  it('a calorie count offers only the log, no create or scan', async () => {
    const screen = await render(<EntrySheet visible editing={null} onSave={jest.fn()} onClose={jest.fn()} />);
    await fireEvent.changeText(screen.getByTestId('food-search-input'), '350');
    await waitFor(() => screen.getByTestId('search-quick-add'));
    expect(screen.queryByTestId('create-from-query')).toBeNull();
    expect(screen.queryByTestId('scan-from-miss')).toBeNull();
  });
});

describe('S25 ADD-2 — a portion label that is a sentence', () => {
  it('reads as its weight in a result row', () => {
    expect(shortServingLabel({ label: '1 unit (yield from 1 lb ready-to-cook chicken)', grams: 136 }, 'en', 'metric')).toBe('136 g');
    expect(shortServingLabel({ label: '1 unit (yield from 1 lb ready-to-cook chicken)', grams: 0 }, 'en', 'metric')).toMatch(/^1 unit/);
  });
});

describe('S25 r15 SRCH-1 — one serving style per unit system', () => {
  const nb = (s: string) => s.replace(/ /g, ' ');
  const label = (l: string, grams: number, system: 'us' | 'metric') => nb(shortServingLabel({ label: l, grams }, 'en', system));
  it('imperial: oz first, grams after; a counted portion says its ounces', () => {
    expect(label('3 oz (85 g)', 85, 'us')).toBe('3 oz (85 g)');
    expect(label('4 oz (113 g)', 113, 'us')).toBe('4 oz (113 g)');
    expect(label('100 g', 100, 'us')).toBe('3.5 oz (100 g)');
    expect(label('1 serving (85 g)', 85, 'us')).toBe('1 serving (3 oz)');
    expect(label('1 unit (yield from 1 lb ready-to-cook chicken)', 136, 'us')).toBe('4.8 oz (136 g)');
  });
  it('S25 r17 SRCH-2: a counted portion that already names its ounces is not suffixed twice', () => {
    expect(label('4 oz crumbled (113 g)', 113, 'us')).toBe('4 oz crumbled');
    expect(label('1 lb raw (454 g)', 454, 'us')).toBe('1 lb raw');
    expect(label('4 oz crumbled (113 g)', 113, 'metric')).toBe('4 oz crumbled (113 g)');
  });
  it('metric: grams', () => {
    expect(label('3 oz (85 g)', 85, 'metric')).toBe('85 g');
    expect(label('100 g', 100, 'metric')).toBe('100 g');
    expect(label('1 serving (85 g)', 85, 'metric')).toBe('1 serving (85 g)');
  });
  it('a portion with no weight, or no grams in its label, reads as the database wrote it', () => {
    expect(label('1 bar', 0, 'us')).toBe('1 bar');
    expect(label('1 cup', 240, 'us')).toBe('1 cup');
  });
});

describe('S25 r3 ADD-4 — every result row on one base', () => {
  const dict = LOCALE_DEFS.en.dict as Record<string, string>;
  const t = ((k: string, v: Record<string, string | number> = {}) =>
    dict[k].replace(/\{(\w+)\}/g, (_, n) => String(v[n]))) as never;

  // S25 r6 TL-3: ONE numbers line per row — what ⊕ adds, kcal and protein;
  // the per-100 g line moved to Check and add.
  const nb = (s: string) => s.replace(/ /g, ' ');
  it('one line: the portion ⊕ adds, its kcal and its protein', () => {
    expect(nb(hitLine({ label: '1 slice (12 g)', grams: 12, kcal: 12, protein: 2, kind: 'portion' }, 'en', t, 'metric'))).toBe(
      'Adds 1 slice (12 g) · 12 kcal · 2 g protein',
    );
  });

  it('the same line on a 100 g row and on a weightless portion', () => {
    expect(nb(hitLine({ label: '100 g', grams: 100, kcal: 112, protein: 23, kind: 'per100g' }, 'en', t, 'metric'))).toBe(
      'Adds 100 g · 112 kcal · 23 g protein',
    );
    expect(nb(hitLine({ label: '1 bar', grams: 0, kcal: 230, protein: 21, kind: 'portion' }, 'en', t, 'metric'))).toBe(
      'Adds 1 bar · 230 kcal · 21 g protein',
    );
  });
});

describe('S25 ADD-6 — a grey Add says why', () => {
  it('draws the reason once the faint Add is tapped, not before (S25 r24 FORM-3)', async () => {
    const { screen, onSave } = await openForm();
    // At rest the faint Add carries its reason in its hint, and no line shows.
    expect(screen.queryByTestId('entry-save-hint')).toBeNull();
    expect(screen.getByTestId('entry-save').props.accessibilityHint).toBe('Enter calories to add.');
    await fireEvent.press(screen.getByTestId('entry-save'));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByTestId('entry-save-hint')).toHaveTextContent('Enter calories to add.');
  });

  it('a tap on the faint header Add with protein but no calories outlines Calories and logs nothing', async () => {
    const { screen, onSave } = await openForm();
    await fireEvent.changeText(screen.getByTestId('entry-label'), 'Pea protein shake');
    await fireEvent.changeText(screen.getByTestId('entry-protein'), '62');
    const { StyleSheet } = require('react-native');
    const kcalBorder = () => StyleSheet.flatten(screen.getByTestId('entry-calories').props.style).borderWidth;
    expect(kcalBorder()).not.toBe(2);
    await fireEvent.press(screen.getByTestId('entry-save'));
    expect(onSave).not.toHaveBeenCalled();
    expect(kcalBorder()).toBe(2);
    expect(screen.getByTestId('entry-save-hint')).toHaveTextContent('Enter calories to add.');
  });
});

describe('U3 — ⊕ on a search hit', () => {
  it('logs the default portion without the picker or the form', async () => {
    mockSearchFoods.mockResolvedValue([bananaHit]);
    const onSave = jest.fn().mockResolvedValue(undefined);
    const screen = await render(<EntrySheet visible editing={null} onSave={onSave} onClose={jest.fn()} />);
    await fireEvent.changeText(screen.getByTestId('food-search-input'), 'banana');
    const add = await waitFor(() => screen.getByTestId('search-hit-add-usda-b1'));
    expect(add.props.accessibilityLabel).toMatch(/^Log Banana, raw, 1 medium \(118\sg\), 105 calories/);

    await fireEvent.press(add);

    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ calories: 105, protein: 1, carbs: 27, mealLabel: 'Banana, raw' }),
    );
    expect(screen.queryByTestId('portion-0')).toBeNull();
  });

  // S25 r2 ADD-4: "USDA" / "Lab tested" on every verified row were
  // unexplained; only a caution is said, and the serving line wraps.
  it('says nothing about a verified row\'s source, and names a community one', async () => {
    mockSearchFoods.mockResolvedValue([{ ...bananaHit, dataType: 'sr_legacy_food' }, { ...bananaHit, source: 'off', id: 'c1', dataType: 'off' }]);
    const screen = await render(<EntrySheet visible editing={null} onSave={jest.fn()} onClose={jest.fn()} />);
    await fireEvent.changeText(screen.getByTestId('food-search-input'), 'banana');
    const verified = await waitFor(() => screen.getByTestId('search-hit-usda-b1'));
    expect(verified.props.accessibilityLabel).not.toMatch(/USDA|Lab|Community/);
    expect(screen.queryByText('USDA')).toBeNull();
    expect(screen.getByTestId('search-hit-off-c1').props.accessibilityLabel).toMatch(/Community$/);
  });
});

// S25 r2 ADD-5: nothing said which meal a one-tap add would land in. Since
// r8 ADD-1 it is a chip after the title ("Add food  Lunch ▾"), not title words.
describe('the add sheet names its meal', () => {
  it('the slot it was opened for, on the chip after the title', async () => {
    const prefill = { mealType: 'lunch' } as unknown as Parameters<typeof EntrySheet>[0]['initialPrefill'];
    const screen = await render(<EntrySheet visible editing={null} onSave={jest.fn()} onClose={jest.fn()} initialPrefill={prefill} />);
    expect(screen.getByTestId('entry-browse-title')).toHaveTextContent('Add food');
    expect(screen.getByTestId('entry-meal-chip').props.accessibilityLabel).toBe('Meal: Lunch');
  });

  it("else the clock's slot — the one the write will use", async () => {
    const screen = await render(<EntrySheet visible editing={null} onSave={jest.fn()} onClose={jest.fn()} />);
    expect(screen.getByTestId('entry-meal-chip').props.accessibilityLabel).toMatch(/^Meal: (Breakfast|Lunch|Dinner|Snack)$/);
  });
});

describe('the slot a per-slot add row opened the sheet for', () => {
  it('preselects it on the form and files a one-tap log into it', async () => {
    const onSave = jest.fn().mockResolvedValue(undefined);
    const prefill = { mealType: 'lunch' } as unknown as Parameters<typeof EntrySheet>[0]['initialPrefill'];
    const screen = await render(
      <EntrySheet visible editing={null} onSave={onSave} onClose={jest.fn()} initialPrefill={prefill} />,
    );
    // No numbers in the prefill: the search, not the form.
    await fireEvent.changeText(screen.getByTestId('food-search-input'), '200');
    await fireEvent.press(await waitFor(() => screen.getByTestId('search-quick-add')));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ calories: 200, mealType: 'lunch' }));
  });

  it('opens the form on that slot, checked', async () => {
    const prefill = { mealType: 'dinner' } as unknown as Parameters<typeof EntrySheet>[0]['initialPrefill'];
    const screen = await render(
      <EntrySheet visible editing={null} onSave={jest.fn()} onClose={jest.fn()} initialPrefill={prefill} />,
    );
    await fireEvent.press(screen.getByTestId('open-manual'));
    // A radio group to a screen reader (A2), with the slot checked.
    expect(screen.getByTestId('meal-type-dinner').props.accessibilityRole).toBe('radio');
    expect(screen.getByTestId('meal-type-dinner').props.accessibilityState).toMatchObject({ checked: true });
  });
});

describe('onboarding\'s "Write it in" (S25 FR-4)', () => {
  it('a blank prefill opens the empty write-it-in form, not the search', async () => {
    const screen = await render(
      <EntrySheet visible editing={null} onSave={jest.fn()} onClose={jest.fn()} initialPrefill={{ blank: true }} />,
    );
    expect(screen.queryByTestId('food-search-input')).toBeNull();
    expect(screen.getByTestId('entry-calories').props.value).toBe('');
  });
});

describe('B6 — Manage, per section', () => {
  const preset: MealPreset = { id: 'p1', name: 'Oats', calories: 300, protein: 10 };
  const recentLog: DailyLog = { id: 'r1', calories: 120, mealLabel: 'Yogurt', date: new Date('2026-10-01') };

  it('puts only its own section into remove mode, and names it', async () => {
    const screen = await render(
      <EntrySheet
        visible
        editing={null}
        onSave={jest.fn()}
        onClose={jest.fn()}
        presets={[preset]}
        recentEntries={[recentLog]}
        onDeletePreset={jest.fn()}
        onHideRecent={jest.fn()}
      />,
    );
    expect(screen.getByTestId('manage-quick-add').props.accessibilityLabel).toBe('Edit Quick add');
    // S25 r3 ADD-3: one "Manage" on the screen — Recent's toggle says Edit.
    expect(screen.getByTestId('manage-recents').props.accessibilityLabel).toBe('Edit recents');
    expect(screen.getByTestId('manage-recents')).toHaveTextContent('Edit');

    await fireEvent.press(screen.getByTestId('manage-quick-add'));
    expect(screen.getByTestId('preset-p1').props.accessibilityLabel).toBe('Remove: Oats');
    expect(screen.getByTestId('recent-r1').props.accessibilityLabel).not.toMatch(/^Remove/);
    // S25 r5 QA-1: the numbers go while managing — beside the × they cut the
    // name and themselves; a preset is removed by name.
    expect(screen.getByTestId('preset-p1')).not.toHaveTextContent(/kcal/);
    expect(screen.getByTestId('preset-p1')).toHaveTextContent(/Oats/);
    // S25 r4 QA-2: ONE action style — Done is Edit's style, inked. UX r1
    // ignia-s-add-empty-W-STYLE-1: that style is the platform's text-button
    // case ("Edit"/"Done"), not the section label's caps.
    const { StyleSheet } = require('react-native');
    const textStyle = (text: string) => StyleSheet.flatten(screen.getByText(text).props.style);
    expect(textStyle('Done').textTransform).toBeUndefined();
    expect(textStyle('Done').fontSize).toBe(textStyle('Edit').fontSize);
    // UX r2 ignia-s-quickadd-manage-W-STYLE-1: the same accent as Edit in the
    // same slot (ink was a second style), bold as the commit.
    expect(textStyle('Done').color).toBe(textStyle('Edit').color);
    expect(textStyle('Done').fontWeight).toBe('700');
  });

  it('keeps a managed chip one row, the name on up to two lines before the × (S25 r4 QA-2, r5 QA-1)', async () => {
    const long: MealPreset = { id: 'p2', name: 'Chicken + rice (meal prep, double portion)', calories: 610, protein: 55 };
    // Default text size: jest's window reports fontScale 2, past the sheet's
    // large-text stacking, where wrapping whole is the intended layout.
    const RN = require('react-native');
    const at = (fontScale: number) => {
      const window = { width: 390, height: 844, scale: 3, fontScale };
      return act(async () => RN.Dimensions.set({ window, screen: window }));
    };
    await at(1);
    const screen = await render(
      <EntrySheet visible editing={null} onSave={jest.fn()} onClose={jest.fn()} presets={[long]} onDeletePreset={jest.fn()} />,
    );
    await fireEvent.press(screen.getByTestId('manage-quick-add'));
    const { StyleSheet } = require('react-native');
    expect(StyleSheet.flatten(screen.getByTestId('preset-p2').props.style).flexWrap).not.toBe('wrap');
    expect(screen.getByText(long.name).props.numberOfLines).toBe(2);
    expect(screen.getByTestId('preset-p2')).not.toHaveTextContent(/kcal/);
    await at(2);
  });

  it('at default size a chip\'s numbers wrap whole under the name, never cut (UX r2 ignia-s-add-M-TRUNC-1-1)', async () => {
    const long: MealPreset = { id: 'p2', name: 'Chicken + rice (meal prep)', calories: 610, protein: 55 };
    const RN = require('react-native');
    const at = (fontScale: number) => {
      const window = { width: 390, height: 844, scale: 3, fontScale };
      return act(async () => RN.Dimensions.set({ window, screen: window }));
    };
    await at(1);
    const screen = await render(
      <EntrySheet
        visible
        editing={null}
        onSave={jest.fn()}
        onClose={jest.fn()}
        presets={[long, { id: 'p3', name: '3 eggs + toast', calories: 380, protein: 26 }]}
        onDeletePreset={jest.fn()}
      />,
    );
    // UX r3 ignia-s-add-empty-U-HIER-2-1: every chip stacks name over numbers,
    // the short one as much as the long one.
    expect(RN.StyleSheet.flatten(screen.getByTestId('preset-p2').props.style).flexDirection).toBe('column');
    expect(RN.StyleSheet.flatten(screen.getByTestId('preset-p3').props.style).flexDirection).toBe('column');
    expect(screen.getByTestId('preset-p2-macros').props.numberOfLines).toBeUndefined();
    await at(2);
  });

  it('lets a Recent name take two lines beside the numbers (UX r3 ignia-s-add-empty-M-TRUNC-1-1)', async () => {
    const RN = require('react-native');
    const at = (fontScale: number) => {
      const window = { width: 390, height: 844, scale: 3, fontScale };
      return act(async () => RN.Dimensions.set({ window, screen: window }));
    };
    await at(1);
    const screen = await render(
      <EntrySheet
        visible
        editing={null}
        onSave={jest.fn()}
        onClose={jest.fn()}
        recentEntries={[{ ...recentLog, mealLabel: 'Greek yogurt, berries, granola' }]}
        onHideRecent={jest.fn()}
      />,
    );
    expect(screen.getByText('Greek yogurt, berries, granola').props.numberOfLines).toBe(2);
    await at(2);
  });

  it('removes a preset at once and offers Undo, which puts it back at its own id (S25 r3 QA-1)', async () => {
    const onDeletePreset = jest.fn();
    const onSavePreset = jest.fn();
    const screen = await render(
      <EntrySheet
        visible
        editing={null}
        onSave={jest.fn()}
        onClose={jest.fn()}
        presets={[{ ...preset, protein: 10 }]}
        onDeletePreset={onDeletePreset}
        onSavePreset={onSavePreset}
      />,
    );
    await fireEvent.press(screen.getByTestId('manage-quick-add'));
    mockShowToast.mockClear();
    await fireEvent.press(screen.getByTestId('preset-p1'));
    expect(onDeletePreset).toHaveBeenCalledWith('p1');
    const [message, opts] = mockShowToast.mock.calls[0] as [string, { action: { label: string; onPress: () => void } }];
    expect(message).toBe('“Oats” removed from Quick add.');
    expect(opts.action.label).toBe('Undo');
    opts.action.onPress();
    expect(onSavePreset).toHaveBeenCalledWith(expect.objectContaining({ name: 'Oats', protein: 10 }), 'p1');
  });
});

describe('ADD-2 — a Quick add last logged at another amount (S25 r4)', () => {
  const preset: MealPreset = { id: 'p1', name: 'Whey shake + banana', calories: 280, protein: 28 };

  it('shows and logs the last logged amount when the diary has it at another (S25 r7 TL-7)', async () => {
    // "280 kcal (last 312) · 28 g prot…" was two numbers and a cut-off
    // protein, and neither matched the diary's 312 kcal · 31 g.
    const latest: DailyLog = { id: 'r1', calories: 312, protein: 31, mealLabel: 'whey shake + banana', date: new Date('2026-11-30T16:10:00') };
    const onSave = jest.fn().mockResolvedValue(undefined);
    const screen = await render(
      <EntrySheet visible editing={null} onSave={onSave} onClose={jest.fn()} presets={[preset]} recentEntries={[latest]} />,
    );
    expect(screen.getByTestId('preset-p1')).toHaveTextContent(/312\skcal · 31\sg protein/);
    expect(screen.getByTestId('preset-p1')).not.toHaveTextContent(/280|last/);
    expect(screen.getByTestId('preset-p1').props.accessibilityLabel).toContain('312 calories');
    await fireEvent.press(screen.getByTestId('preset-p1'));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({ calories: 312, protein: 31, mealLabel: 'Whey shake + banana' });
  });

  it('says nothing extra when the last log matches the preset', async () => {
    const same: DailyLog = { id: 'r1', calories: 280, protein: 28, mealLabel: 'Whey shake + banana', date: new Date('2026-11-30T16:10:00') };
    const screen = await render(
      <EntrySheet visible editing={null} onSave={jest.fn()} onClose={jest.fn()} presets={[preset]} recentEntries={[same]} />,
    );
    expect(screen.getByTestId('preset-p1')).not.toHaveTextContent(/last/);
  });
});

describe('B7 — a one-tap log that fails', () => {
  it('says so with a Retry that tries again', async () => {
    const onSave = jest.fn().mockRejectedValueOnce(new Error('boom')).mockResolvedValue(undefined);
    const preset: MealPreset = { id: 'p1', name: 'Oats', calories: 300 };
    const screen = await render(
      <EntrySheet visible editing={null} onSave={onSave} onClose={jest.fn()} presets={[preset]} />,
    );
    await fireEvent.press(screen.getByTestId('preset-p1'));
    await waitFor(() => expect(mockShowToast).toHaveBeenCalled());
    const [message, opts] = mockShowToast.mock.calls[0] as [string, { action: { label: string; onPress: () => void } }];
    expect(message).toBe("Couldn't log Oats.");
    expect(opts.action.label).toBe('Retry');

    await act(async () => opts.action.onPress());
    expect(onSave).toHaveBeenCalledTimes(2);
  });
});

describe('C2 — the discard confirm', () => {
  it('names what is lost and keeps the work behind "Keep editing"', async () => {
    const { screen } = await openForm();
    expect(screen.getByText('Write it in', { exact: true })).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('entry-label'), 'Arroz con habichuelas');
    await fireEvent.changeText(screen.getByTestId('entry-calories'), '450');
    await fireEvent.press(screen.getByTestId('custom-back'));
    expect(mockConfirm).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Discard this entry?',
        body: "“Arroz con habichuelas” and the numbers you typed won't be saved.",
        confirmText: 'Discard',
        cancelText: 'Keep editing',
      }),
    );
  });
});

describe('U8 — barcode', () => {
  const saved: CustomFood = {
    id: '0123456789012',
    name: 'Protein bar',
    servingSize: 1,
    servingUnit: 'serving',
    calories: 210,
    protein: 20,
    barcode: '0123456789012',
    source: 'barcode',
    createdAt: new Date('2026-09-01'),
  };

  it('logs a code already in My Foods straight away (+ → barcode → done)', async () => {
    const onSave = jest.fn().mockResolvedValue(undefined);
    const onClose = jest.fn();
    const screen = await render(
      <EntrySheet visible editing={null} onSave={onSave} onClose={onClose} customFoods={[saved]} />,
    );
    await fireEvent.press(screen.getByTestId('search-scan-barcode'));
    await act(async () =>
      mockScanner!.onPick({
        calories: 210,
        protein: 20,
        mealLabel: 'Protein bar',
        serving: { source: 'barcode', barcode: '0123456789012' },
      }),
    );
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ calories: 210, protein: 20, mealLabel: 'Protein bar' }));
    // Logged at once; on iOS the sheet's close waits for the scanner's Modal
    // to slide away (SCANNER_EXIT_MS), so the two do not dismiss in one tick.
    expect(onClose).not.toHaveBeenCalled();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(screen.queryByTestId('entry-calories')).toBeNull();
  });

  it('wires "Search by name" back to the search field', async () => {
    const screen = await render(<EntrySheet visible editing={null} onSave={jest.fn()} onClose={jest.fn()} />);
    await fireEvent.press(screen.getByTestId('search-scan-barcode'));
    expect(mockScanner?.onSearchByName).toBeInstanceOf(Function);
    await act(async () => mockScanner!.onSearchByName!());
    expect(screen.getByTestId('food-search-input')).toBeTruthy();
  });
});

describe('S25 r5 FD-1 / SHEET-1 — what Add adds, and a way out', () => {
  // Every entry form confirms from its header (S25 r17 SHEET-1, r18 SHEET-2;
  // the Log weight shape): "Add" / "Save", faint until it can save, its spoken
  // name still the totals. No pinned bar under any of them.
  it('Write it in: Add in the header, faint until it can log, spoken in words', async () => {
    const { screen } = await openForm();
    const add = within(screen.getByTestId('entry-form-head')).getByTestId('entry-save');
    expect(add).toHaveTextContent(/^Add$/);
    expect(add.props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }));
    expect(screen.queryByTestId('entry-save-label')).toBeNull();
    await fireEvent.changeText(screen.getByTestId('entry-calories'), '450');
    await fireEvent.changeText(screen.getByTestId('entry-protein'), '30');
    expect(screen.getByTestId('entry-save').props.accessibilityState).toEqual(expect.objectContaining({ disabled: false }));
    expect(screen.getByTestId('entry-save').props.accessibilityLabel).toMatch(/^Add, 450 calories, 30 grams? (of )?protein$/);
  });

  it('Edit: Save in the header, faint until something changes; Delete is the last row of the form', async () => {
    const onSave = jest.fn().mockResolvedValue(undefined);
    const onDelete = jest.fn().mockResolvedValue(undefined);
    const log: DailyLog = { id: 'e1', calories: 452, protein: 33, mealLabel: 'Greek yogurt', date: new Date() };
    const edit = await render(
      <EntrySheet visible editing={log} onSave={onSave} onDelete={onDelete} deleteUndoable onClose={jest.fn()} />,
    );
    const head = edit.getByTestId('entry-form-head');
    expect(within(head).getByTestId('entry-save').props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }));
    expect(within(head).queryByTestId('entry-delete')).toBeNull();
    // Delete sits inside the form's scroll, after every field.
    expect(within(edit.getByTestId('entry-form-scroll')).getByTestId('entry-delete')).toHaveTextContent('Delete');
    // No hint before a tap; a tap on the faint Save says why and saves nothing.
    expect(edit.queryByTestId('entry-save-hint')).toBeNull();
    await fireEvent.press(edit.getByTestId('entry-save'));
    expect(onSave).not.toHaveBeenCalled();
    expect(edit.getByTestId('entry-save-hint')).toHaveTextContent('Change something to save.');
    await fireEvent.changeText(edit.getByTestId('entry-calories'), '500');
    expect(edit.queryByTestId('entry-save-hint')).toBeNull();
    await fireEvent.press(edit.getByTestId('entry-save'));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toMatchObject({ calories: 500 });
    await fireEvent.press(edit.getByTestId('entry-delete'));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('browse and an edit each draw Cancel; an untouched sheet closes on it', async () => {
    const onClose = jest.fn();
    const browse = await render(<EntrySheet visible editing={null} onSave={jest.fn()} onClose={onClose} />);
    expect(browse.getByTestId('entry-cancel')).toHaveTextContent('Cancel');
    await fireEvent.press(browse.getByTestId('entry-cancel'));
    expect(onClose).toHaveBeenCalled();
    browse.unmount();

    const log: DailyLog = { id: 'e1', calories: 452, protein: 33, mealLabel: 'Greek yogurt', date: new Date() };
    const edit = await render(<EntrySheet visible editing={log} onSave={jest.fn()} onClose={jest.fn()} />);
    expect(edit.getByTestId('entry-cancel')).toHaveTextContent('Cancel');
    expect(within(edit.getByTestId('entry-form-head')).getByTestId('entry-save')).toHaveTextContent(/^Save$/);
  });
});
