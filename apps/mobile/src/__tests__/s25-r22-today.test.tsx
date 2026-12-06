/**
 * S25 round 22, Today and logging.
 */
import React from 'react';
import { renderWithProviders as render } from '@/test-utils';
import { en } from '@/i18n/en';

jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: null }) }));

import { RecipeBuilder } from '@/components/RecipeBuilder';

describe('REC-4: Build a recipe says what it does with the list', () => {
  it('one line under the form: totals, divides by servings, you check before it logs', async () => {
    const view = await render(<RecipeBuilder onApply={jest.fn()} onCancel={jest.fn()} onClose={jest.fn()} />);
    expect(view.getByTestId('recipe-how')).toHaveTextContent(en['recipe.howItWorks']);
    expect(en['recipe.howItWorks']).toMatch(/divides by the servings/);
  });
});
