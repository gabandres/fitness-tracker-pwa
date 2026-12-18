/**
 * Scheduled cloud export — the Settings screen, with the flag ON, over the
 * in-memory Firestore: what it reads (settings + server-written status) and
 * what it writes back (the whole settings doc the rules accept).
 */
import React from 'react';
jest.mock('firebase/firestore', () => require('@/test-support/memory-firestore').firestoreModule);
jest.mock('@/lib/firebase', () => ({ db: {}, auth: {}, functions: {} }));
const mockCall = jest.fn();
jest.mock('firebase/functions', () => ({ httpsCallable: () => (data: unknown) => mockCall(data) }));
jest.mock('expo-auth-session', () => ({ makeRedirectUri: () => 'ignia://cloud-export-return', AuthRequest: jest.fn() }));
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: null, isAdmin: false }) }));
jest.mock('@/lib/features', () => {
  const actual = jest.requireActual('@/lib/features');
  return { ...actual, FEATURES: { ...actual.FEATURES, cloudExport: true } };
});
jest.mock('@/components/OfflineBanner', () => ({ OfflineBanner: () => null }));
import { firestoreModule, memory } from '@/test-support/memory-firestore';
import { fireEvent, renderWithProviders as render, waitFor } from '@/test-utils';
import SettingsCloudExport from '@/app/settings-cloud-export';

const SETTINGS = 'users/u1/settings/cloudExport';
const STATUS = 'users/u1/integrations/cloudExport';

beforeEach(() => {
  memory.reset();
  mockCall.mockReset();
});

/** A connected account with nothing exported yet. */
const connect = (extra: Record<string, unknown> = {}) =>
  memory.seed(STATUS, { connected: true, provider: 'onedrive', scopeMode: 'folder', ...extra });

describe('Cloud export screen', () => {
  it('not connected: asks for a cloud first, with no schedule to switch on and nothing to export', async () => {
    const ui = await render(<SettingsCloudExport />);
    expect(await ui.findByTestId('cloud-export-connect')).toHaveTextContent('Connect OneDrive');
    expect(ui.getByTestId('cloud-export-provider-onedrive').props.accessibilityState).toMatchObject({ selected: true });
    expect(ui.getByTestId('cloud-export-provider-googleDrive').props.accessibilityState).toMatchObject({ selected: false });
    expect(ui.getByTestId('cloud-export-access-folder')).toBeTruthy();
    expect(ui.getByTestId('cloud-export-schedule-locked')).toHaveTextContent(/^Connect a cloud first/);
    for (const id of ['enabled', 'folder', 'time', 'keep', 'json', 'run-now', 'disconnect']) {
      expect(ui.queryByTestId(`cloud-export-${id}`)).toBeNull();
    }
  });

  it('disconnected with the export on: says it is paused, not on', async () => {
    memory.seed(SETTINGS, { enabled: true, provider: 'onedrive', folderPath: 'Ignia', localTime: '03:00', timeZone: 'America/Puerto_Rico', keep: 30, jsonTwin: false });
    const ui = await render(<SettingsCloudExport />);
    await waitFor(() => expect(ui.getByTestId('cloud-export-schedule-locked')).toHaveTextContent(/^Paused until you connect again/));
  });

  it('connected, nothing set: the defaults, and the status says the daily export is off', async () => {
    connect();
    const ui = await render(<SettingsCloudExport />);
    expect(await ui.findByTestId('cloud-export-connected')).toHaveTextContent(/OneDrive/);
    expect(ui.getByTestId('cloud-export-folder').props.value).toBe('Ignia Exports');
    expect(ui.getByTestId('cloud-export-time').props.value).toBe('03:00');
    expect(ui.getByTestId('cloud-export-keep').props.value).toBe('30');
    expect(ui.getByTestId('cloud-export-enabled').props.value).toBe(false);
    expect(ui.getByTestId('cloud-export-json').props.value).toBe(false);
    expect(ui.getByTestId('cloud-export-last-success')).toHaveTextContent('No export yet');
    expect(ui.getByTestId('cloud-export-next')).toHaveTextContent(/^Daily export is off/);
    expect(ui.getByTestId('cloud-export-run-now').props.accessibilityState).toMatchObject({ disabled: false });
  });

  it('turning it on writes the whole settings doc, in the device zone, and says when the first file comes', async () => {
    connect();
    const ui = await render(<SettingsCloudExport />);
    await fireEvent.press(await ui.findByTestId('cloud-export-enabled-row'));
    await waitFor(() => expect(memory.read(SETTINGS)).toBeDefined());
    const doc = memory.read(SETTINGS)!;
    expect(Object.keys(doc).sort()).toEqual(['enabled', 'folderPath', 'jsonTwin', 'keep', 'localTime', 'provider', 'timeZone', 'updatedAt']);
    expect(doc).toMatchObject({ enabled: true, provider: 'onedrive', localTime: '03:00', keep: 30, jsonTwin: false });
    expect(doc.timeZone).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
    await waitFor(() => expect(ui.getByTestId('cloud-export-next')).toHaveTextContent(/^First export: /));
  });

  it('refuses a folder OneDrive cannot hold, and saves a valid one normalized', async () => {
    connect();
    memory.seed(SETTINGS, { enabled: true, provider: 'onedrive', folderPath: 'Ignia', localTime: '04:15', timeZone: 'America/Puerto_Rico', keep: 7, jsonTwin: true });
    const ui = await render(<SettingsCloudExport />);
    await waitFor(() => expect(ui.getByTestId('cloud-export-time').props.value).toBe('04:15'));
    // Re-queried after each change: the commit reads the typed text from state.
    const folder = () => ui.getByTestId('cloud-export-folder');
    await fireEvent.changeText(folder(), 'a/../b');
    await fireEvent(folder(), 'endEditing');
    expect(await ui.findByText(/That folder can't be used/)).toBeTruthy();
    expect(memory.read(SETTINGS)?.folderPath).toBe('Ignia');

    await fireEvent.changeText(folder(), ' /Backups\\Ignia/ ');
    await fireEvent(folder(), 'endEditing');
    await waitFor(() => expect(memory.read(SETTINGS)?.folderPath).toBe('Backups/Ignia'));
    expect(memory.read(SETTINGS)).toMatchObject({ keep: 7, jsonTwin: true, timeZone: 'America/Puerto_Rico' });
  });

  it('refuses keep outside 1–365 and a non-24-hour time, each under its own field', async () => {
    connect();
    const ui = await render(<SettingsCloudExport />);
    await fireEvent.changeText(await ui.findByTestId('cloud-export-keep'), '0');
    await fireEvent(ui.getByTestId('cloud-export-keep'), 'endEditing');
    expect(await ui.findByText('Enter a whole number from 1 to 365.')).toBeTruthy();
    await fireEvent.changeText(ui.getByTestId('cloud-export-time'), '25:00');
    await fireEvent(ui.getByTestId('cloud-export-time'), 'endEditing');
    expect(await ui.findByText('Use 24-hour time, like 03:00.')).toBeTruthy();
    // The second error does not replace the first.
    expect(ui.getByText('Enter a whole number from 1 to 365.')).toBeTruthy();
    expect(memory.read(SETTINGS)).toBeUndefined();
  });

  describe('lowering Daily files to keep asks first (it deletes older files on the next run)', () => {
    const seedExported = () => {
      const { Timestamp } = firestoreModule;
      memory.seed(SETTINGS, { enabled: true, provider: 'dropbox', folderPath: 'Ignia', localTime: '03:00', timeZone: 'America/Puerto_Rico', keep: 30, jsonTwin: false });
      memory.seed(STATUS, { connected: true, provider: 'dropbox', scopeMode: 'appFolder', lastSuccessAt: Timestamp.fromMillis(Date.parse('2026-12-17T07:05:00Z')) });
    };
    const typeKeep = async (ui: Awaited<ReturnType<typeof render>>, v: string) => {
      await fireEvent.changeText(ui.getByTestId('cloud-export-keep'), v);
      await fireEvent(ui.getByTestId('cloud-export-keep'), 'endEditing');
    };

    it('lower → confirm → saves the lower value', async () => {
      seedExported();
      const ui = await render(<SettingsCloudExport />);
      await waitFor(() => expect(ui.getByTestId('cloud-export-keep').props.value).toBe('30'));
      await typeKeep(ui, '7');
      expect(await ui.findByText('Keep only the newest 7 daily files?')).toBeTruthy();
      expect(ui.getByText(/will be deleted on the next export/)).toHaveTextContent(/your Dropbox/);
      // Nothing is written while the question is open.
      expect(memory.read(SETTINGS)?.keep).toBe(30);
      expect(ui.getByTestId('confirm-go')).toHaveTextContent('Delete older files');
      await fireEvent.press(ui.getByTestId('confirm-go'));
      await waitFor(() => expect(memory.read(SETTINGS)?.keep).toBe(7));
    });

    it('lower → cancel → the field shows the old value again and nothing is saved', async () => {
      seedExported();
      const ui = await render(<SettingsCloudExport />);
      await waitFor(() => expect(ui.getByTestId('cloud-export-keep').props.value).toBe('30'));
      await typeKeep(ui, '1');
      expect(await ui.findByText('Keep only the newest daily file?')).toBeTruthy();
      await fireEvent.press(ui.getByTestId('confirm-cancel'));
      await waitFor(() => expect(ui.getByTestId('cloud-export-keep').props.value).toBe('30'));
      expect(memory.read(SETTINGS)?.keep).toBe(30);
    });

    it('raise saves without asking', async () => {
      seedExported();
      const ui = await render(<SettingsCloudExport />);
      await waitFor(() => expect(ui.getByTestId('cloud-export-keep').props.value).toBe('30'));
      await typeKeep(ui, '60');
      await waitFor(() => expect(memory.read(SETTINGS)?.keep).toBe(60));
      expect(ui.queryByText(/Keep only the newest/)).toBeNull();
    });

    it('lowering before any export succeeded saves without asking (no files to delete)', async () => {
      connect();
      const ui = await render(<SettingsCloudExport />);
      await ui.findByTestId('cloud-export-keep');
      await typeKeep(ui, '7');
      await waitFor(() => expect(memory.read(SETTINGS)?.keep).toBe(7));
      expect(ui.queryByText(/Keep only the newest/)).toBeNull();
    });
  });

  it('connected: shows Disconnect, the last success, a newer failure, and the banner says what to do', async () => {
    const { Timestamp } = firestoreModule;
    memory.seed(STATUS, {
      connected: true,
      provider: 'onedrive',
      scopeMode: 'folder',
      lastSuccessAt: Timestamp.fromMillis(Date.parse('2026-12-12T07:05:00Z')),
      lastFailureAt: Timestamp.fromMillis(Date.parse('2026-12-14T07:05:00Z')),
      lastError: 'quota-exceeded',
      consecutiveFailedDays: 2,
      attention: 'failing',
    });
    const ui = await render(<SettingsCloudExport />);
    expect(await ui.findByTestId('cloud-export-disconnect')).toHaveTextContent('Disconnect OneDrive');
    expect(ui.getByTestId('cloud-export-connection')).toHaveTextContent('Connected');
    expect(ui.getByTestId('cloud-export-last-success')).toHaveTextContent(/^Last export: /);
    expect(ui.getByTestId('cloud-export-last-failure')).toHaveTextContent(/^Last attempt failed /);
    // The reason is said once, in the banner, with the way out.
    expect(ui.getByTestId('cloud-export-last-failure')).not.toHaveTextContent(/is full/);
    expect(ui.getByTestId('cloud-export-attention')).toHaveTextContent(/failed two days in a row\. Your OneDrive is full\. Free up space, then tap Export now\./);
    expect(ui.queryByTestId('cloud-export-access-folder')).toBeNull();
  });

  it('offers all three providers; each names itself on Connect and says what it may reach', async () => {
    const ui = await render(<SettingsCloudExport />);
    await fireEvent.press(await ui.findByTestId('cloud-export-provider-googleDrive'));
    expect(ui.getByTestId('cloud-export-connect')).toHaveTextContent('Connect Google Drive');
    expect(ui.getByText(/see and change only the files Ignia makes/)).toBeTruthy();
    expect(ui.queryByTestId('cloud-export-access-folder')).toBeNull();

    await fireEvent.press(ui.getByTestId('cloud-export-provider-dropbox'));
    expect(ui.getByTestId('cloud-export-connect')).toHaveTextContent('Connect Dropbox');
    expect(ui.getByText(/only its own folder, Apps\/Ignia Export/)).toBeTruthy();
    expect(ui.getByTestId('cloud-export-provider-dropbox').props.accessibilityState).toMatchObject({ selected: true });
  });

  it('connected to Dropbox: names Dropbox everywhere, and its folder stays editable (it lives in the app folder)', async () => {
    const { Timestamp } = firestoreModule;
    memory.seed(STATUS, {
      connected: true,
      provider: 'dropbox',
      scopeMode: 'appFolder',
      lastFailureAt: Timestamp.fromMillis(Date.parse('2026-12-14T07:05:00Z')),
      lastError: 'quota-exceeded',
    });
    const ui = await render(<SettingsCloudExport />);
    expect(await ui.findByTestId('cloud-export-connected')).toHaveTextContent(/Dropbox/);
    expect(ui.getByTestId('cloud-export-last-failure')).toHaveTextContent(/Your Dropbox is full\./);
    expect(ui.getByTestId('cloud-export-folder').props.editable).toBe(true);
    expect(ui.queryByTestId('cloud-export-provider-onedrive')).toBeNull();
  });

  it('Export now calls the server path and says what happened', async () => {
    memory.seed(STATUS, { connected: true, provider: 'onedrive', scopeMode: 'appFolder' });
    mockCall.mockResolvedValueOnce({ data: { ok: true, dateKey: '2026-12-14' } });
    const ui = await render(<SettingsCloudExport />);
    await fireEvent.press(await ui.findByTestId('cloud-export-run-now'));
    expect(await ui.findByTestId('cloud-export-message')).toHaveTextContent('Saved to OneDrive.');
    expect(mockCall).toHaveBeenCalledWith({ action: 'runNow' });

    mockCall.mockRejectedValueOnce(Object.assign(new Error('cooldown'), { details: { code: 'cooldown' } }));
    await fireEvent.press(ui.getByTestId('cloud-export-run-now'));
    expect(await ui.findByText('You just exported. Try again in a couple of minutes.')).toBeTruthy();
  });
});
