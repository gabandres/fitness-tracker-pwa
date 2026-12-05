import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fireEvent, renderWithProviders as render } from '@/test-utils';

/**
 * The + is one tap to the sheet, and the dial is a long-press away
 * (UX_AUDIT S18-18).
 *
 * Until 2026-09-28 a tap fanned the dial open and the food search — the most
 * frequent action in the app — was the second tap. Today's empty state has
 * said "Tap + to log your first meal" the whole time, so this is also the
 * test that makes that sentence true. The gesture split is invisible to
 * `tsc`: both handlers type-check whichever way round they are wired.
 */

const mockNavigate = jest.fn();

jest.mock('expo-router', () => ({
  router: {
    navigate: (...args: unknown[]) => mockNavigate(...args),
  },
  usePathname: () => '/',
}));

jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: null, profile: null }) }));

import { LogSpeedDial } from '@/components/LogSpeedDial';

// Closed, the + carries no expanded state: TalkBack read "Log food,
// collapsed" on a button whose tap opens a sheet (S25 r17 TB-4).
const expanded = (el: { props: { accessibilityState?: { expanded?: boolean } } }) =>
  el.props.accessibilityState?.expanded;

beforeEach(() => mockNavigate.mockClear());

describe('LogSpeedDial — tap vs long-press', () => {
  it('a single tap opens the food search on Today and leaves the dial closed', async () => {
    const { getByTestId } = await render(<LogSpeedDial />);
    await fireEvent.press(getByTestId('log-button'));

    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith({
      pathname: '/(app)',
      params: { openAdd: expect.any(String) },
    });
    expect(expanded(getByTestId('log-button'))).toBeUndefined();
  });

  it('a long-press fans the dial open without navigating', async () => {
    const { getByTestId } = await render(<LogSpeedDial />);
    await fireEvent(getByTestId('log-button'), 'longPress');

    expect(expanded(getByTestId('log-button'))).toBe(true);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('a tap while the dial is open closes it instead of opening the sheet', async () => {
    const { getByTestId } = await render(<LogSpeedDial />);
    await fireEvent(getByTestId('log-button'), 'longPress');
    await fireEvent.press(getByTestId('log-button'));

    expect(expanded(getByTestId('log-button'))).toBeUndefined();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('the dial holds the doors the tap does not: Scan meal, Scan a barcode, Write it in (S25 r2 DIAL-1)', async () => {
    const { getByTestId, queryByTestId } = await render(<LogSpeedDial />);
    await fireEvent(getByTestId('log-button'), 'longPress');
    // No second "Search foods": the tap already is the search.
    expect(queryByTestId('log-manual')).toBeNull();
    await fireEvent.press(getByTestId('log-scan'));
    expect(mockNavigate).toHaveBeenCalledWith('/scan');

    await fireEvent(getByTestId('log-button'), 'longPress');
    await fireEvent.press(getByTestId('log-barcode'));
    expect(mockNavigate).toHaveBeenLastCalledWith({
      pathname: '/(app)',
      params: { openAdd: expect.any(String), prefill: JSON.stringify({ barcode: true }) },
    });

    await fireEvent(getByTestId('log-button'), 'longPress');
    await fireEvent.press(getByTestId('log-write'));
    expect(mockNavigate).toHaveBeenLastCalledWith({
      pathname: '/(app)',
      params: { openAdd: expect.any(String), prefill: JSON.stringify({ blank: true }) },
    });
  });

  it('tells a screen-reader user about the long-press, and offers it as an action', async () => {
    const { getByTestId } = await render(<LogSpeedDial />);
    const button = getByTestId('log-button');

    expect(button.props.accessibilityHint).toMatch(/long-press/i);
    expect(button.props.accessibilityActions).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: 'longpress' })]),
    );

    // The action is the timed gesture's equal: it opens the dial too.
    await fireEvent(button, 'accessibilityAction', { nativeEvent: { actionName: 'longpress' } });
    expect(expanded(getByTestId('log-button'))).toBe(true);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('each satellite glyph matches its words: a barcode, and a pencil for Write it in', () => {
    const src = readFileSync(join(__dirname, '..', 'components', 'LogSpeedDial.tsx'), 'utf8');
    expect(src).toMatch(/name="barcode-outline"/);
    expect(src).toMatch(/name="create-outline"/);
    // The magnifier went with the Search satellite.
    expect(src).not.toMatch(/name="search-outline"/);
  });

  it("Today's empty-state hint promises exactly what the tap does", () => {
    const { en } = require('@/i18n/en') as { en: Record<string, string> };
    expect(en['today.emptyHint']).toMatch(/^Tap \+ to log/);
  });
});
