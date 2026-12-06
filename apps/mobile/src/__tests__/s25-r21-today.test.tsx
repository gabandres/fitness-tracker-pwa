/**
 * S25 round 21, Today and logging.
 */
import React from 'react';
import { readFileSync } from 'fs';
import { join } from 'path';
import { renderWithProviders as render } from '@/test-utils';
import { en } from '@/i18n/en';

jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: null }) }));

import { RecipeBuilder } from '@/components/RecipeBuilder';

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');

describe('REC-3: Build a recipe says what goes in the name, and the servings box reads as a field', () => {
  it('an example in the empty name field; a wider servings box', async () => {
    const view = await render(<RecipeBuilder onApply={jest.fn()} onCancel={jest.fn()} onClose={jest.fn()} />);
    expect(view.getByTestId('recipe-name').props.placeholder).toBe(en['recipe.nameExample']);
    expect(en['recipe.nameExample']).toBe('e.g. Turkey chili');
    expect(read('components/RecipeBuilder.tsx')).toMatch(/servingsInput: \{ width: 120/);
  });
});

describe('MEAL-2: Describe a meal opens with the keyboard up', () => {
  it('the field takes focus after the push, as Write it in\'s Calories does', () => {
    const src = read('components/MealText.tsx');
    expect(src).toMatch(/const inputRef = useDeferredFocus\(true\);/);
    expect(src).toMatch(/ref=\{inputRef\}\s*style=\{styles\.input\}/);
  });
});

describe('FAST-2: a blank fast row asks for the day too', () => {
  it('"Pick a day and time": a fast that crosses midnight needs both (the rows stay blank, r13 FAST-1)', () => {
    expect(en['fast.pickTime']).toBe('Pick a day and time');
  });
});

describe('WAT-2: Water\'s "Set total" is a teal text button', () => {
  it('no underline, teal, bold', () => {
    const src = read('components/DailyMetrics.tsx');
    const style = src.match(/  sheetLink: \{[^}]*\}/)?.[0] ?? '';
    expect(style).toMatch(/color: colors\.teal/);
    expect(style).not.toMatch(/underline/);
  });
});
