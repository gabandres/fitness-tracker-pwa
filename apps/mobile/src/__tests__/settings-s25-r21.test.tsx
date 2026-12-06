/**
 * S25 round 21, Settings.
 */
import React from 'react';
import { fireEvent, renderWithProviders as render } from '@/test-utils';
import { en } from '@/i18n/en';
import { esPR } from '@/i18n/es-PR';
import { ptBR } from '@/i18n/pt-BR';

const mockBack = jest.fn();
const mockReplace = jest.fn();
let mockFrom: string | undefined = 'settings';
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: mockBack, replace: mockReplace, push: jest.fn(), canGoBack: () => true }),
  useLocalSearchParams: () => ({ from: mockFrom }),
  Stack: { Screen: () => null },
}));
jest.mock('@/lib/whatsNew', () => ({
  ...jest.requireActual('@/lib/whatsNew'),
  markWhatsNewSeen: jest.fn(async () => undefined),
}));

jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: null }) }));

import WhatsNew from '@/app/whats-new';

beforeEach(() => {
  mockBack.mockClear();
  mockReplace.mockClear();
});

describe('WN-4 — What\'s new\'s Settings link does not stack a second Settings', () => {
  it('opened from Settings, the link goes back to it', async () => {
    mockFrom = 'settings';
    const view = await render(<WhatsNew />);
    // S25 r24 WN-5: no "in Settings" while the reader is in Settings.
    expect(view.queryByText('Turn on Protein first in Settings')).toBeNull();
    await fireEvent.press(view.getByText('Turn on Protein first'));
    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('opened over Today (the once-per-release open), it still opens Settings', async () => {
    mockFrom = undefined;
    const view = await render(<WhatsNew />);
    await fireEvent.press(view.getByText('Turn on Protein first in Settings'));
    expect(mockReplace).toHaveBeenCalledWith('/settings');
    expect(mockBack).not.toHaveBeenCalled();
  });
});

// S25 r23 WN-3: "Scan a nutrition label" was the one item with no link.
describe('WN-3 — the label scan item links to Add food', () => {
  it('opens Today with the add sheet', async () => {
    mockFrom = undefined;
    const view = await render(<WhatsNew />);
    await fireEvent.press(view.getByText('Open Add food'));
    expect(mockReplace).toHaveBeenCalledWith({ pathname: '/(app)', params: { openAdd: expect.any(String) } });
  });
});

describe('ADV-3 — one name for the program rules', () => {
  it('the Advanced row names its section as the page does', () => {
    for (const dict of [en, esPR, ptBR] as Record<string, string>[]) {
      expect(dict['settings.advancedSub'].startsWith(`${dict['settings.programRules']},`)).toBe(true);
    }
  });
});
