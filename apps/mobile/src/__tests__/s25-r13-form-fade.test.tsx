/**
 * S25 round 13 LOG-3: the entry form's lower edge, above the pinned Add bar,
 * fades while rows continue below it (the Time row read as "clipped under Add"
 * three rounds running), and is clear once the form is scrolled to its end.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { act, fireEvent, renderWithProviders as render } from '@/test-utils';

jest.mock('@/components/BottomSheet', () => require('./js-sheet').jsSheetModule());
jest.mock('@/lib/foodSearch', () => ({
  searchFoods: jest.fn().mockResolvedValue([]),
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

const editing = {
  id: 'e1',
  calories: 452,
  protein: 33,
  carbs: 51,
  fat: 10,
  mealLabel: 'Greek yogurt',
  mealType: 'breakfast' as const,
  date: new Date('2026-12-01T07:40:00'),
};

describe('LOG-3 — the form fades into the Add bar while rows continue below', () => {
  it('fades with rows below the edge, clears at the end', async () => {
    const screen = await render(<EntrySheet visible editing={editing} onSave={jest.fn()} onClose={jest.fn()} />);
    const scroll = screen.getByTestId('entry-form-scroll');
    const fade = () => StyleSheet.flatten(screen.getByTestId('entry-form-fade', { includeHiddenElements: true }).props.style);
    // The fade never takes a touch or a screen-reader stop.
    expect(screen.getByTestId('entry-form-fade', { includeHiddenElements: true }).props.pointerEvents).toBe('none');
    expect(screen.getByTestId('entry-form-fade', { includeHiddenElements: true }).props.importantForAccessibility).toBe('no-hide-descendants');
    await act(async () => {
      fireEvent(scroll, 'layout', { nativeEvent: { layout: { height: 400 } } });
      fireEvent(scroll, 'contentSizeChange', 300, 700);
    });
    expect(fade().opacity).toBeUndefined();
    await act(async () => {
      fireEvent.scroll(scroll, { nativeEvent: { contentOffset: { y: 300 } } });
    });
    expect(fade().opacity).toBe(0);
    await act(async () => {
      fireEvent.scroll(scroll, { nativeEvent: { contentOffset: { y: 0 } } });
    });
    expect(fade().opacity).toBeUndefined();
  });

  it('a form that fits has no fade', async () => {
    const screen = await render(<EntrySheet visible editing={editing} onSave={jest.fn()} onClose={jest.fn()} />);
    const scroll = screen.getByTestId('entry-form-scroll');
    await act(async () => {
      fireEvent(scroll, 'layout', { nativeEvent: { layout: { height: 800 } } });
      fireEvent(scroll, 'contentSizeChange', 300, 500);
    });
    expect(StyleSheet.flatten(screen.getByTestId('entry-form-fade', { includeHiddenElements: true }).props.style).opacity).toBe(0);
  });
});
