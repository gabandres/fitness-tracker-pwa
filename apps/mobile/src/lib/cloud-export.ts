import { useCallback, useEffect, useState } from 'react';
import { doc, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { AuthRequest, makeRedirectUri } from 'expo-auth-session';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import {
  CLOUD_EXPORT_ERROR_CODES,
  normalizeCloudExportSettings,
  type CloudExportErrorCode,
  type CloudExportProviderId,
  type CloudExportScopeMode,
  type CloudExportSettings,
  type CloudExportStatusView,
} from '@macrolog/core';
import { db, functions } from './firebase';
import { deviceTimeZone } from './device-tz';

/**
 * Scheduled cloud export — the app's half (`docs/cloud-export.md`).
 *
 * The export itself runs on the SERVER, in the hourly dispatcher, so it
 * happens whether or not the phone is on. The app only:
 * - writes the schedule (`users/{uid}/settings/cloudExport`, rules-validated);
 * - reads the status the server writes (`users/{uid}/integrations/cloudExport`);
 * - runs the provider's consent and hands what it returns to the
 *   `cloudExport` callable, which redeems it. No token ever lives on the
 *   device.
 *   - OneDrive and Dropbox: auth code + PKCE in the system browser
 *     (`expo-auth-session`), the code, verifier and redirect URI sent on.
 *   - Google Drive: the Google Sign-In SDK (already used for sign-in) asks for
 *     `drive.file` with offline access and returns a one-time server auth
 *     code for the web client; the SDK is put back as sign-in configured it.
 *
 * The Microsoft client id and the Dropbox app key are read from
 * `public/cloudExport` (`{ microsoftClientId, microsoftTenant, dropboxAppKey }`,
 * world-readable): a Firestore doc
 * rather than `app.json` `extra` (hashed into the fingerprint) or an
 * `EXPO_PUBLIC_` env (fixed per build/OTA), so the owner can register the
 * Azure app and switch the feature on with no build and no OTA.
 */

const settingsDoc = (uid: string) => doc(db, 'users', uid, 'settings', 'cloudExport');
const statusDoc = (uid: string) => doc(db, 'users', uid, 'integrations', 'cloudExport');
const configDoc = () => doc(db, 'public', 'cloudExport');

/** The redirect registered on the Azure app ("Mobile and desktop
 *  applications"). Its route, `app/cloud-export-return.tsx`, only steps back:
 *  on Android expo-router also receives the URL. */
export const CLOUD_EXPORT_REDIRECT_PATH = 'cloud-export-return';

export function cloudExportRedirectUri(): string {
  return makeRedirectUri({ scheme: 'ignia', path: CLOUD_EXPORT_REDIRECT_PATH });
}

export function scopesFor(mode: CloudExportScopeMode): string[] {
  return mode === 'appFolder' ? ['Files.ReadWrite.AppFolder', 'offline_access'] : ['Files.ReadWrite', 'offline_access'];
}

export function defaultCloudExportSettings(): CloudExportSettings {
  return normalizeCloudExportSettings(undefined, deviceTimeZone() ?? 'UTC');
}

const PROVIDER_IDS: readonly CloudExportProviderId[] = ['onedrive', 'googleDrive', 'dropbox'];

/** The status doc as the screen reads it. */
export function toStatusView(d: Record<string, unknown> | undefined): CloudExportStatusView {
  const ms = (v: unknown) => (v && typeof (v as { toMillis?: unknown }).toMillis === 'function' ? (v as { toMillis(): number }).toMillis() : undefined);
  const code = d?.['lastError'];
  const attention = d?.['attention'];
  return {
    connected: d?.['connected'] === true,
    provider: PROVIDER_IDS.includes(d?.['provider'] as CloudExportProviderId) ? (d?.['provider'] as CloudExportProviderId) : undefined,
    scopeMode: d?.['scopeMode'] === 'appFolder' ? 'appFolder' : d?.['scopeMode'] === 'folder' ? 'folder' : undefined,
    lastSuccessAt: ms(d?.['lastSuccessAt']),
    lastFailureAt: ms(d?.['lastFailureAt']),
    lastError: CLOUD_EXPORT_ERROR_CODES.includes(code as CloudExportErrorCode) ? (code as CloudExportErrorCode) : undefined,
    consecutiveFailedDays: typeof d?.['consecutiveFailedDays'] === 'number' ? d['consecutiveFailedDays'] : undefined,
    attention: attention === 'failing' || attention === 'disconnected' ? attention : null,
  };
}

export async function saveCloudExportSettings(uid: string, s: CloudExportSettings): Promise<void> {
  // The whole doc every time: the rules accept nothing less.
  await setDoc(settingsDoc(uid), {
    enabled: s.enabled,
    provider: s.provider,
    folderPath: s.folderPath,
    localTime: s.localTime,
    timeZone: s.timeZone,
    keep: s.keep,
    jsonTwin: s.jsonTwin,
    updatedAt: serverTimestamp(),
  });
}

export interface CloudExportConfig {
  /** Absent until the Azure app is registered. */
  microsoft?: { clientId: string; tenant: string };
  /** Absent until the Dropbox app is registered. */
  dropboxAppKey?: string;
}

export async function readCloudExportConfig(): Promise<CloudExportConfig> {
  const d = (await getDoc(configDoc())).data();
  const out: CloudExportConfig = {};
  const clientId = typeof d?.['microsoftClientId'] === 'string' ? d['microsoftClientId'].trim() : '';
  if (/^[0-9a-f-]{36}$/i.test(clientId)) {
    const tenant = typeof d?.['microsoftTenant'] === 'string' && d['microsoftTenant'] ? d['microsoftTenant'] : 'common';
    out.microsoft = { clientId, tenant };
  }
  const appKey = typeof d?.['dropboxAppKey'] === 'string' ? d['dropboxAppKey'].trim() : '';
  if (/^[a-z0-9]{8,32}$/.test(appKey)) out.dropboxAppKey = appKey;
  return out;
}

export type ConnectOutcome = 'connected' | 'cancelled' | 'not-configured' | 'retry' | 'denied' | 'failed';

const call = (data: Record<string, unknown>) => httpsCallable(functions, 'cloudExport')(data);

/** What the callable's refusal means to the user. */
function connectFailure(e: unknown): ConnectOutcome {
  const code = (e as { details?: { code?: unknown } }).details?.code;
  if (code === 'retry') return 'retry';
  if (code === 'forbidden') return 'denied';
  if (code === 'not-configured') return 'not-configured';
  return 'failed';
}

/** Auth code + PKCE in the system browser; the server redeems the code. */
async function connectWithPkce(
  provider: 'onedrive' | 'dropbox',
  clientId: string,
  scopes: string[],
  authorizationEndpoint: string,
  extraParams: Record<string, string>,
  sent: Record<string, unknown>,
): Promise<ConnectOutcome> {
  const redirectUri = cloudExportRedirectUri();
  const request = new AuthRequest({ clientId, scopes, redirectUri, usePKCE: true, extraParams });
  // Only the authorize endpoint: the token exchange is the server's.
  const result = await request.promptAsync({ authorizationEndpoint });
  if (result.type === 'cancel' || result.type === 'dismiss') return 'cancelled';
  if (result.type === 'error' && result.params?.['error'] === 'access_denied') return 'cancelled';
  const code = result.type === 'success' ? result.params?.['code'] : undefined;
  if (!code || !request.codeVerifier) return 'failed';
  return call({ action: 'connect', provider, code, codeVerifier: request.codeVerifier, redirectUri, ...sent })
    .then(() => 'connected' as const)
    .catch(connectFailure);
}

/** Consent in the system browser, then the server redeems the code. */
export async function connectOneDrive(scopeMode: CloudExportScopeMode): Promise<ConnectOutcome> {
  const { microsoft } = await readCloudExportConfig();
  if (!microsoft) return 'not-configured';
  const tenant = encodeURIComponent(microsoft.tenant);
  return connectWithPkce(
    'onedrive',
    microsoft.clientId,
    scopesFor(scopeMode),
    `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/authorize`,
    { prompt: 'select_account' },
    { scopeMode },
  );
}

/** Where a Dropbox app-folder grant lives: `Apps/` + the Dropbox app's name. */
export const DROPBOX_APP_FOLDER = 'Apps/Ignia Export';

/** Dropbox "App folder" access: `Apps/<app name>/` and nothing else. */
export async function connectDropbox(): Promise<ConnectOutcome> {
  const { dropboxAppKey } = await readCloudExportConfig();
  if (!dropboxAppKey) return 'not-configured';
  return connectWithPkce(
    'dropbox',
    dropboxAppKey,
    ['files.content.write', 'files.metadata.read'],
    'https://www.dropbox.com/oauth2/authorize',
    // A refresh token, and the account chooser even when one is signed in.
    { token_access_type: 'offline', force_reapprove: 'true' },
    {},
  );
}

export const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
interface GoogleAuthExtra {
  iosClientId?: string;
  webClientId?: string;
}
const googleAuth = (Constants.expoConfig?.extra as { googleAuth?: GoogleAuthExtra } | undefined)?.googleAuth;
const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

/**
 * Google Drive, `drive.file` (only the files Ignia makes). The Sign-In SDK
 * asks for the scope with offline access and returns a server auth code for
 * the WEB client; the server redeems it. The SDK is signed out before (so the
 * account picker shows and the consent is fresh) and after, and configured
 * back to exactly what sign-in set (`auth.tsx`), so signing in to Ignia is
 * unchanged.
 */
export async function connectGoogleDrive(): Promise<ConnectOutcome> {
  if (isExpoGo || !googleAuth?.webClientId) return 'not-configured';
  const { GoogleSignin, isSuccessResponse, isErrorWithCode, statusCodes } =
    require('@react-native-google-signin/google-signin') as typeof import('@react-native-google-signin/google-signin');
  const signInConfig = { webClientId: googleAuth.webClientId, iosClientId: googleAuth.iosClientId };
  let serverAuthCode: string | null = null;
  try {
    GoogleSignin.configure({ ...signInConfig, scopes: [DRIVE_FILE_SCOPE], offlineAccess: true, forceCodeForRefreshToken: true });
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    await GoogleSignin.signOut().catch(() => undefined);
    const res = await GoogleSignin.signIn();
    if (!isSuccessResponse(res)) return 'cancelled';
    serverAuthCode = res.data.serverAuthCode;
  } catch (e) {
    // v16 reports a closed picker as a `cancelled` response; these remain.
    if (isErrorWithCode(e) && (e.code === statusCodes.SIGN_IN_CANCELLED || e.code === statusCodes.IN_PROGRESS)) return 'cancelled';
    return 'failed';
  } finally {
    GoogleSignin.configure(signInConfig);
    await GoogleSignin.signOut().catch(() => undefined);
  }
  if (!serverAuthCode) return 'failed';
  return call({ action: 'connect', provider: 'googleDrive', code: serverAuthCode })
    .then(() => 'connected' as const)
    .catch(connectFailure);
}

/** Connect the chosen provider. */
export function connectProvider(provider: CloudExportProviderId, scopeMode: CloudExportScopeMode): Promise<ConnectOutcome> {
  if (provider === 'googleDrive') return connectGoogleDrive();
  if (provider === 'dropbox') return connectDropbox();
  return connectOneDrive(scopeMode);
}

export async function disconnectCloudExport(): Promise<void> {
  await call({ action: 'disconnect' });
}

/** "Export now": the server's own run path, for this account, now. Resolves
 *  the error code on failure, null on success. */
export async function runCloudExportNow(): Promise<string | null> {
  return call({ action: 'runNow' })
    .then((r) => {
      const data = r.data as { ok?: boolean; code?: string };
      return data.ok ? null : data.code ?? 'internal';
    })
    .catch((e: unknown) => {
      const details = (e as { details?: { code?: unknown } }).details;
      return typeof details?.code === 'string' ? details.code : 'internal';
    });
}

/**
 * The settings and status docs, live, while the screen is mounted. Two
 * listeners on two single docs, opened by the one screen that shows them.
 */
export function useCloudExport(uid: string | undefined) {
  const [settings, setSettings] = useState<CloudExportSettings>(defaultCloudExportSettings);
  const [status, setStatus] = useState<CloudExportStatusView>({ connected: false });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!uid) {
      setReady(true);
      return;
    }
    const fallbackTz = deviceTimeZone() ?? 'UTC';
    // Ready once BOTH docs have answered (or failed): the layout turns on the
    // connection, and settings alone drew the not-connected page for a moment
    // to someone who is connected.
    const waiting = new Set(['settings', 'status']);
    const arrived = (doc: string) => {
      waiting.delete(doc);
      if (waiting.size === 0) setReady(true);
    };
    const offSettings = onSnapshot(
      settingsDoc(uid),
      (snap) => {
        setSettings(normalizeCloudExportSettings(snap.data(), fallbackTz));
        arrived('settings');
      },
      () => arrived('settings'),
    );
    const offStatus = onSnapshot(
      statusDoc(uid),
      (snap) => {
        setStatus(toStatusView(snap.data()));
        arrived('status');
      },
      () => {
        setStatus({ connected: false });
        arrived('status');
      },
    );
    return () => {
      offSettings();
      offStatus();
    };
  }, [uid]);

  const save = useCallback(
    (next: CloudExportSettings) => {
      setSettings(next);
      if (!uid) return Promise.resolve();
      return saveCloudExportSettings(uid, next);
    },
    [uid],
  );

  return { settings, status, ready, save };
}
