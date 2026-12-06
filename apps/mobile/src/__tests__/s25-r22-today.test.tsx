/**
 * S25 round 22, Today and logging.
 */
import React from 'react';
import { renderWithProviders as render } from '@/test-utils';
import { en } from '@/i18n/en';

jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: null }) }));

import { RecipeBuilder } from '@/components/RecipeBuilder';
import { eveningAsks } from '@/components/DailyMetrics';

describe('HUNG-5: hunger is an evening question, like "Did you log everything"', () => {
  const at = (h: number) => new Date(2026, 11, 6, h, 58);
  it('is not asked at breakfast', () => {
    expect(eveningAsks({ now: at(5), eveningIsYesterday: false, hunger: null, dayLogged: null })).toEqual({ hunger: false, dayLogged: false });
  });
  it('is asked from 5 PM, and after midnight about last night', () => {
    expect(eveningAsks({ now: at(17), eveningIsYesterday: false, hunger: null, dayLogged: null }).hunger).toBe(true);
    expect(eveningAsks({ now: at(1), eveningIsYesterday: true, hunger: null, dayLogged: null }).hunger).toBe(true);
  });
  it('an answer already given always shows, so it can be changed', () => {
    expect(eveningAsks({ now: at(9), eveningIsYesterday: false, hunger: 4, dayLogged: null })).toEqual({ hunger: true, dayLogged: false });
  });
});

describe('QA-2: the Quick add manage note is one short line', () => {
  it('says × removes only the shortcut, and Undo brings it back', () => {
    expect(en['entry.manageQuickNote']).toBe('× removes the shortcut only. Undo brings it back.');
  });
});

describe('REC-4: Build a recipe says what it does with the list', () => {
  it('one line under the form: totals, divides by servings, you check before it logs', async () => {
    const view = await render(<RecipeBuilder onApply={jest.fn()} onCancel={jest.fn()} onClose={jest.fn()} />);
    expect(view.getByTestId('recipe-how')).toHaveTextContent(en['recipe.howItWorks']);
    expect(en['recipe.howItWorks']).toMatch(/divides by the servings/);
  });
});
