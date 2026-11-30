/**
 * S25 SET-10: Help, Privacy and Terms open in the in-app browser, and fall
 * back to the system (then to an alert carrying the URL) when it cannot.
 */
const mockOpenBrowser = jest.fn();
jest.mock('expo-web-browser', () => ({ openBrowserAsync: (...a: unknown[]) => mockOpenBrowser(...a) }));

import { Linking } from 'react-native';
import { openInApp } from '@/lib/open-external';

afterEach(() => jest.restoreAllMocks());

it('opens the page in the in-app browser', async () => {
  mockOpenBrowser.mockResolvedValue({ type: 'dismiss' });
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  await openInApp('https://ignia.fit/privacy');
  expect(mockOpenBrowser).toHaveBeenCalledWith('https://ignia.fit/privacy', expect.any(Object));
  expect(open).not.toHaveBeenCalled();
});

it('hands the URL to the system when the in-app browser cannot open', async () => {
  mockOpenBrowser.mockRejectedValue(new Error('no browser'));
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  await openInApp('https://ignia.fit/terms');
  expect(open).toHaveBeenCalledWith('https://ignia.fit/terms');
});
