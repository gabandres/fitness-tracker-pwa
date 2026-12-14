import { useCallback, useEffect, useState } from 'react';
import { doc, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { AuthRequest, makeRedirectUri } from 'expo-auth-session';
import {
  CLOUD_EXPORT_ERROR_CODES,
  normalizeCloudExportSettings,
  type CloudExportErrorCode,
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
 * - runs the OneDrive consent (auth code + PKCE, `expo-auth-session`, already
 *   in every binary — nothing native is added) and hands the code, verifier
 *   and redirect URI to the `cloudExport` callable, which redeems them. No
 *   token ever lives on the device.
 *
 * The Microsoft client id is read from `public/cloudExport`
 * (`{ microsoftClientId, microsoftTenant }`, world-readable): a Firestore doc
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

/** The status doc as the screen reads it. */
export function toStatusView(d: Record<string, unknown> | undefined): CloudExportStatusView {
  const ms = (v: unknown) => (v && typeof (v as { toMillis?: unknown }).toMillis === 'function' ? (v as { toMillis(): number }).toMillis() : undefined);
  const code = d?.['lastError'];
  const attention = d?.['attention'];
  return {
    connected: d?.['connected'] === true,
    provider: d?.['provider'] === 'onedrive' ? 'onedrive' : undefined,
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
  clientId: string;
  tenant: string;
}

export async function readCloudExportConfig(): Promise<CloudExportConfig | null> {
  const d = (await getDoc(configDoc())).data();
  const clientId = typeof d?.['microsoftClientId'] === 'string' ? d['microsoftClientId'].trim() : '';
  if (!/^[0-9a-f-]{36}$/i.test(clientId)) return null;
  const tenant = typeof d?.['microsoftTenant'] === 'string' && d['microsoftTenant'] ? d['microsoftTenant'] : 'common';
  return { clientId, tenant };
}

export type ConnectOutcome = 'connected' | 'cancelled' | 'not-configured' | 'failed';

const call = (data: Record<string, unknown>) => httpsCallable(functions, 'cloudExport')(data);

/** Consent in the system browser, then the server redeems the code. */
export async function connectOneDrive(scopeMode: CloudExportScopeMode): Promise<ConnectOutcome> {
  const config = await readCloudExportConfig();
  if (!config) return 'not-configured';
  const redirectUri = cloudExportRedirectUri();
  const request = new AuthRequest({
    clientId: config.clientId,
    scopes: scopesFor(scopeMode),
    redirectUri,
    usePKCE: true,
    extraParams: { prompt: 'select_account' },
  });
  const tenant = encodeURIComponent(config.tenant);
  // Only the authorize endpoint: the token exchange is the server's.
  const result = await request.promptAsync({
    authorizationEndpoint: `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/authorize`,
  });
  if (result.type === 'cancel' || result.type === 'dismiss') return 'cancelled';
  const code = result.type === 'success' ? result.params?.['code'] : undefined;
  if (!code || !request.codeVerifier) return 'failed';
  return call({ action: 'connect', provider: 'onedrive', scopeMode, code, codeVerifier: request.codeVerifier, redirectUri })
    .then(() => 'connected' as const)
    .catch(() => 'failed' as const);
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
    const offSettings = onSnapshot(
      settingsDoc(uid),
      (snap) => {
        setSettings(normalizeCloudExportSettings(snap.data(), fallbackTz));
        setReady(true);
      },
      () => setReady(true),
    );
    const offStatus = onSnapshot(
      statusDoc(uid),
      (snap) => setStatus(toStatusView(snap.data())),
      () => setStatus({ connected: false }),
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
