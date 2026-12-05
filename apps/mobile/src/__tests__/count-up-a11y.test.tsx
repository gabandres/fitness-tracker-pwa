/**
 * `CountUpText` is a read-only TextInput (the Reanimated UI-thread text
 * trick), which VoiceOver announced as an EDIT BOX on the Today hero, the
 * Trends maintenance number and the plan numerals (UX_AUDIT S18-5). It must
 * read as static text carrying the landing value, and it must cap font
 * scaling so the 72-pt numerals do not clip.
 */
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: null, profile: null }) }));

import React from 'react';
import { renderWithProviders as render } from '@/test-utils';
import { CountUpText } from '@/lib/motion';

it('is announced as text carrying the formatted target value', async () => {
  const ui = await render(<CountUpText value={1234} suffix=" kcal" testID="n" />);
  const input = ui.getByTestId('n');
  expect(input.props.accessibilityRole).toBe('text');
  expect(input.props.accessibilityLabel).toBe('1,234 kcal');
});

it('takes a caller-supplied label when the numeral is half the sentence', async () => {
  const ui = await render(<CountUpText value={3} accessibilityLabel="3 workouts" testID="n" />);
  expect(ui.getByTestId('n').props.accessibilityLabel).toBe('3 workouts');
});

it('caps font scaling at 1.4 by default, on the input and on the ghost that sizes it', async () => {
  const ui = await render(<CountUpText value={72} testID="n" />);
  expect(ui.getByTestId('n').props.maxFontSizeMultiplier).toBe(1.4);
  // The ghost is the only thing Yoga measures; if it scaled further than the
  // input the box would be wrong in the other direction.
  // Hidden from the a11y tree on purpose, so the query has to say so.
  expect(ui.getByTestId('n-ghost', { includeHiddenElements: true }).props.maxFontSizeMultiplier).toBe(1.4);
});

it('honours an explicit multiplier', async () => {
  const ui = await render(<CountUpText value={1} maxFontSizeMultiplier={2} testID="n" />);
  expect(ui.getByTestId('n').props.maxFontSizeMultiplier).toBe(2);
});

it('gives the ghost a new text node when the number gains a character, and keeps it otherwise (S25 r8 TRN-9)', async () => {
  // A frozen tab kept the box measured for "867" after the value became 2,328,
  // and the hero read "2,32". A new node is always measured.
  const ui = await render(<CountUpText value={867} testID="n" />);
  const first = ui.getByTestId('n-ghost', { includeHiddenElements: true });
  await ui.rerender(<CountUpText value={912} testID="n" />);
  expect(ui.getByTestId('n-ghost', { includeHiddenElements: true })).toBe(first);
  await ui.rerender(<CountUpText value={2328} testID="n" />);
  expect(ui.getByTestId('n-ghost', { includeHiddenElements: true })).not.toBe(first);
});

it('`hidden`: out of the tree entirely, for a labelled parent that says it (S25 r17 TB-1)', async () => {
  // TalkBack reached the Today ring's number as an "Unlabelled" stop: an
  // Android TextInput escapes the parent's no-hide-descendants.
  const ui = await render(<CountUpText value={1567} hidden testID="n" />);
  expect(ui.queryByTestId('n')).toBeNull();
  const input = ui.getByTestId('n', { includeHiddenElements: true });
  expect(input.props.accessible).toBe(false);
  expect(input.props.focusable).toBe(false);
  expect(input.props.importantForAccessibility).toBe('no');
  expect(input.props.accessibilityLabel).toBeUndefined();
});
