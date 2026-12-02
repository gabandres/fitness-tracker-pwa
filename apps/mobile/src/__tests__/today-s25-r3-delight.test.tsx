/**
 * S25 round 3, Today — the earned mark on the hero (#21) and the first-week
 * "hold +" tip (#20).
 */
let mockCreated: string | undefined;
jest.mock('@/lib/auth', () => ({
  useAuth: () => ({ user: { uid: 'u1', metadata: { creationTime: mockCreated } }, profile: null }),
}));

import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, renderWithProviders as render, waitFor } from '@/test-utils';
import { HeroRings } from '@/components/HeroRings';
import { PLUS_HINT_KEY, PlusHint, plusHintDue } from '@/components/PlusHint';

const hidden = { includeHiddenElements: true };
const base = { calConsumed: 1420, calTarget: 2300, protConsumed: 120, protTarget: 145, carbs: 80, fat: 30, maintenance: null };

describe('#21 the earned mark: a check when a target is met, said in the sentence', () => {
  it('no check while protein is short of its target', async () => {
    const ui = await render(<HeroRings {...base} />);
    expect(ui.queryByTestId('hero-protein-met', hidden)).toBeNull();
    expect(ui.getByTestId('hero-rings-open', hidden).props.accessibilityLabel).not.toMatch(/target met/);
  });

  it('protein met: the check appears beside it, and the sentence says so — no praise words', async () => {
    const ui = await render(<HeroRings {...base} />);
    await ui.rerender(<HeroRings {...base} protConsumed={150} />);
    expect(ui.getByTestId('hero-protein-met', hidden)).toBeTruthy();
    const label = ui.getByTestId('hero-rings-open', hidden).props.accessibilityLabel as string;
    expect(label).toMatch(/protein target met/);
    expect(label).not.toMatch(/great|well done|amazing|congrat|keep it up/i);
  });

  it('calories inside the band around the target: a check on the calorie line', async () => {
    const ui = await render(<HeroRings {...base} calConsumed={2280} />);
    expect(ui.getByTestId('hero-kcal-met', hidden)).toBeTruthy();
    const far = await render(<HeroRings {...base} calConsumed={1500} />);
    expect(far.queryByTestId('hero-kcal-met', hidden)).toBeNull();
  });
});

describe('#20 the first-week "hold +" tip', () => {
  const DAY = 86_400_000;
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it('is due only in an account\'s first week, and never without a creation time', () => {
    const now = Date.UTC(2026, 10, 30);
    expect(plusHintDue(now - 2 * DAY, now)).toBe(true);
    expect(plusHintDue(now - 8 * DAY, now)).toBe(false);
    expect(plusHintDue(null, now)).toBe(false);
  });

  it('shows for a new account, and × puts it away for good', async () => {
    mockCreated = new Date(Date.now() - DAY).toUTCString();
    const ui = await render(<PlusHint />);
    await waitFor(() => expect(ui.getByTestId('plus-hint')).toBeTruthy());
    expect(ui.getByTestId('plus-hint-dismiss').props.accessibilityLabel).toBe('Dismiss tip');
    await fireEvent.press(ui.getByTestId('plus-hint-dismiss'));
    expect(ui.queryByTestId('plus-hint')).toBeNull();
    await act(async () => {});
    expect(await AsyncStorage.getItem(PLUS_HINT_KEY)).toBe('1');
  });

  it('waits while another prompt holds the slot under the diary (S25 r7 TL-23)', async () => {
    await AsyncStorage.removeItem(PLUS_HINT_KEY);
    mockCreated = new Date(Date.now() - DAY).toUTCString();
    const ui = await render(<PlusHint suppressed />);
    await act(async () => {});
    expect(ui.queryByTestId('plus-hint')).toBeNull();
  });

  it('stays away for an established account', async () => {
    mockCreated = new Date(Date.now() - 30 * DAY).toUTCString();
    const ui = await render(<PlusHint />);
    await act(async () => {});
    expect(ui.queryByTestId('plus-hint')).toBeNull();
  });
});
