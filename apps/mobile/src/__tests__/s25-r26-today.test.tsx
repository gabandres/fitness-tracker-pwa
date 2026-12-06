/**
 * S25 round 26, Today and logging.
 */
import React from 'react';
import { act, fireEvent, renderWithProviders as render } from '@/test-utils';
import { en } from '@/i18n/en';
import { esPR } from '@/i18n/es-PR';
import { ptBR } from '@/i18n/pt-BR';

jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: null }) }));

import { RecipeBuilder } from '@/components/RecipeBuilder';

/** Every testID in the rendered tree, in reading order. */
function testIdsInOrder(node: unknown, out: string[] = []): string[] {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    node.forEach((n) => testIdsInOrder(n, out));
    return out;
  }
  const n = node as { props?: { testID?: string }; children?: unknown };
  if (n.props?.testID) out.push(n.props.testID);
  testIdsInOrder(n.children, out);
  return out;
}

describe('REC-5: an empty recipe shows what a row holds, and says how it works above Servings', () => {
  it('an example under "+ Add ingredient" until the first row, then gone', async () => {
    const view = await render(<RecipeBuilder onApply={jest.fn()} onCancel={jest.fn()} onClose={jest.fn()} />);
    expect(view.getByTestId('recipe-ing-example')).toHaveTextContent(en['recipe.ingredientExampleUs']);
    await act(async () => {
      fireEvent.press(view.getByTestId('recipe-add-ing'));
    });
    expect(view.queryByTestId('recipe-ing-example')).toBeNull();
  });

  it('reads: add, example, how it works, then Servings', async () => {
    const view = await render(<RecipeBuilder onApply={jest.fn()} onCancel={jest.fn()} onClose={jest.fn()} />);
    const ids = testIdsInOrder(view.toJSON());
    const at = (id: string) => ids.indexOf(id);
    expect(at('recipe-add-ing')).toBeGreaterThan(-1);
    expect(at('recipe-ing-example')).toBeGreaterThan(at('recipe-add-ing'));
    expect(at('recipe-how')).toBeGreaterThan(at('recipe-ing-example'));
    expect(at('recipe-servings')).toBeGreaterThan(at('recipe-how'));
  });

  it('has the example in every locale, in both unit systems', () => {
    for (const dict of [en, esPR, ptBR] as Record<string, string>[]) {
      expect(dict['recipe.ingredientExampleUs']).toMatch(/\b1 lb\b/);
      expect(dict['recipe.ingredientExampleMetric']).toMatch(/\b500 g\b/);
    }
  });
});
