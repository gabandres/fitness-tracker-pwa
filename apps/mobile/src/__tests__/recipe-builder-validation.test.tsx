import React from 'react';
import { act, fireEvent, renderWithProviders as render } from '@/test-utils';
import { RecipeBuilder } from '@/components/RecipeBuilder';
import { RecipeImport } from '@/components/RecipeImport';

jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: null }) }));

type View = Awaited<ReturnType<typeof render>>;
/** Name ingredient `i` (adding its row past the first): its number fields
 *  appear once the row has a name of its own (S25 r6 TL-2). */
async function named(view: View, i: number, name = `Item ${i + 1}`) {
  // Every row is added by "+ Add ingredient", the first one too (S25 r17 REC-1).
  await act(async () => { fireEvent.press(view.getByTestId('recipe-add-ing')); });
  await act(async () => { fireEvent.changeText(view.getByTestId(`recipe-ing-name-${i}`), name); });
}

/**
 * Audit 2026-10-15 #19: the recipe builder dropped garbage and negative
 * numbers from its sum without a word, and enabled "Use this" on a per-serving
 * total that rounds to 0 kcal; the importer's Fetch was under-sized and said
 * nothing while busy.
 */
it('marks a typo invalid and holds "Use this" rather than summing around it', async () => {
  const onApply = jest.fn();
  const view = await render(<RecipeBuilder onApply={onApply} onCancel={jest.fn()} />);
  await named(view, 0);
  await act(async () => { fireEvent.changeText(view.getByTestId('recipe-ing-kcal-0'), '300'); });
  await named(view, 1);
  await act(async () => { fireEvent.changeText(view.getByTestId('recipe-ing-kcal-1'), '-50'); });
  expect(view.getByTestId('recipe-invalid')).toBeTruthy();
  expect(view.getByTestId('recipe-apply').props.accessibilityState).toMatchObject({ disabled: true });
  await act(async () => { fireEvent.press(view.getByTestId('recipe-apply')); });
  expect(onApply).not.toHaveBeenCalled();
});

it('names the row and the field that is wrong, on the field too', async () => {
  const view = await render(<RecipeBuilder onApply={jest.fn()} onCancel={jest.fn()} />);
  await named(view, 0);
  await named(view, 1);
  await act(async () => { fireEvent.changeText(view.getByTestId('recipe-ing-kcal-1'), 'abc'); });
  expect(view.getByTestId('recipe-invalid')).toHaveTextContent('Ingredient 2: calories must be a number.');
  expect(view.getByTestId('recipe-ing-kcal-1').props.accessibilityHint).toBe('Ingredient 2: calories must be a number.');
  expect(view.getByTestId('recipe-ing-kcal-0').props.accessibilityHint).toBeUndefined();
  // Fractions are typed on the decimal pad (a pt-BR comma survives).
  expect(view.getByTestId('recipe-ing-kcal-0').props.inputMode).toBe('decimal');
  expect(view.getByTestId('recipe-ing-kcal-0').props.keyboardType).toBeUndefined();
});

it('does not enable "Use this" for a serving that rounds to 0 kcal', async () => {
  const view = await render(<RecipeBuilder onApply={jest.fn()} onCancel={jest.fn()} />);
  await named(view, 0);
  await act(async () => { fireEvent.changeText(view.getByTestId('recipe-ing-kcal-0'), '1'); });
  await act(async () => { fireEvent.changeText(view.getByTestId('recipe-servings'), '4'); });
  expect(view.getByTestId('recipe-apply').props.accessibilityState).toMatchObject({ disabled: true });
  expect(view.getByTestId('recipe-invalid')).toBeTruthy();
});

it('gives Fetch a full target and a busy state', async () => {
  const view = await render(<RecipeImport onApply={jest.fn()} onCancel={jest.fn()} />);
  const btn = view.getByTestId('recipe-import-fetch');
  expect(btn.props.accessibilityState).toMatchObject({ busy: false });
});

// S25 r3 IMP-1: off with an empty field, with its reason and an example drawn.
it('Import with no link is off and says why, with an example', async () => {
  const view = await render(<RecipeImport onApply={jest.fn()} onCancel={jest.fn()} />);
  const btn = view.getByTestId('recipe-import-fetch');
  expect(btn.props.accessibilityState).toMatchObject({ disabled: true });
  expect(btn.props.accessibilityHint).toBe('Paste a recipe link first.');
  // S25 r4 IMP-2: ONE instruction ("link", not "URL"), carrying the example.
  // S25 r5: what kind of page, not one site's name.
  expect(view.getByTestId('recipe-import-desc')).toHaveTextContent(/a recipe page with a nutrition panel/);
  expect(view.getByTestId('recipe-import-desc')).not.toHaveTextContent(/URL/);
  await fireEvent.changeText(view.getByTestId('recipe-import-url'), 'https://example.com/r');
  expect(view.getByTestId('recipe-import-fetch').props.accessibilityState).toMatchObject({ disabled: false });
  expect(view.queryByTestId('recipe-import-reason')).toBeNull();
});

// S25 r6 TL-2: no column header to wrap; an empty row is one search field,
// and a name of one's own gets its two number fields, each with its unit.
it('an empty row is just a search; a typed name brings its numbers, units beside them', async () => {
  const view = await render(<RecipeBuilder onApply={jest.fn()} onCancel={jest.fn()} />);
  expect(view.queryByTestId('recipe-col-protein')).toBeNull();
  expect(view.queryByTestId('recipe-ing-kcal-0')).toBeNull();
  expect(view.queryByTestId('recipe-ing-remove-0')).toBeNull();
  expect(view.queryByTestId('recipe-ing-name-1')).toBeNull();
  await named(view, 0, 'Grandma sauce');
  expect(view.getByTestId('recipe-ing-kcal-0')).toBeTruthy();
  expect(view.getByTestId('recipe-ing-protein-0')).toBeTruthy();
  expect(view.getByText('g protein', { includeHiddenElements: true })).toBeTruthy();
  expect(view.getByTestId('recipe-ing-remove-0').props.accessibilityLabel).toBe('Remove ingredient 1');
});

// S25 r24 FORM-3: why "Use this" is faint shows once its faint tap asked, as
// on every form — not as a resting line before any tap.
it('says why "Use this" is faint only after a tap on it', async () => {
  const onApply = jest.fn();
  const view = await render(<RecipeBuilder onApply={onApply} onCancel={jest.fn()} />);
  expect(view.queryByTestId('recipe-apply-hint')).toBeNull();
  await act(async () => { fireEvent.press(view.getByTestId('recipe-apply')); });
  expect(onApply).not.toHaveBeenCalled();
  expect(view.getByTestId('recipe-apply-hint')).toHaveTextContent('Add at least one ingredient with calories.');
});
