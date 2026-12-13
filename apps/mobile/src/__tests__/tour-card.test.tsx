/**
 * Today's "How Ignia works" card (UX review S25 FR-5) — what replaced the tour
 * pushing itself over Today after the first log. The rule for when it shows is
 * `shouldOfferTour` (`tour.test.ts`); this pins what renders and what each
 * control does.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, renderWithProviders as render } from '@/test-utils';
import { HowIgniaWorksCard } from '@/components/FirstMealCard';
import { en } from '@/i18n/en';
import { TARGET } from '@/theme';

jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: null }) }));

describe('HowIgniaWorksCard', () => {
  it('offers the tour in one line, and repeats no "kcal left" (UX r2 U-HIER-3)', async () => {
    const onOpen = jest.fn();
    const s = await render(<HowIgniaWorksCard onOpen={onOpen} onDismiss={jest.fn()} />);
    expect(s.queryByTestId('tour-card-logged')).toBeNull();
    expect(s.queryByText(/kcal/)).toBeNull();
    const open = s.getByTestId('tour-card-open');
    expect(open.props.accessibilityRole).toBe('button');
    expect(open.props.accessibilityLabel).toBe(en['settings.tour']);
    await fireEvent.press(open);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('dismisses from a labelled full-size X', async () => {
    const onDismiss = jest.fn();
    const s = await render(<HowIgniaWorksCard onOpen={jest.fn()} onDismiss={onDismiss} />);
    const x = s.getByTestId('tour-card-dismiss');
    expect(x.props.accessibilityLabel).toBe(en['tourCard.dismissA11y']);
    const st = StyleSheet.flatten(x.props.style);
    expect(st.width).toBe(TARGET);
    expect(st.height).toBe(TARGET);
    await fireEvent.press(x);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
