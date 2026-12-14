import { HttpsError, onCall } from "firebase-functions/v2/https";
import type { Firestore } from "firebase-admin/firestore";
import type { CloudExportScopeMode } from "../_core/cloud-export";
import { db } from "../init";
import { CloudExportError, errorCodeOf, realHttp, type HttpDeps } from "./http";
import { redeemAuthCode } from "./onedrive";
import { CLOUD_EXPORT_ENABLED, defaultDeps, runForUser, type RunnerDeps } from "./runner";
import { CONFIG_PATH, deleteGrant, parsePrivateState, saveGrant, statePath, writeConnection } from "./store";

/**
 * `cloudExport` — ONE callable for connect / disconnect / export-now, so the
 * feature adds one Cloud Run service, not three (cost-discipline).
 *
 * - `connect`: the app ran auth-code + PKCE; this redeems the code server-side
 *   (public client, no secret) and stores only the refresh token.
 * - `disconnect`: deletes the token doc. Microsoft has no endpoint that revokes
 *   ONE app's refresh token for a personal account (`revokeSignInSessions`
 *   signs the user out of everything), so the grant is forgotten here and the
 *   user can remove the app at account.live.com / myapps.microsoft.com.
 * - `runNow`: the same server path as the hourly tick, for this account,
 *   at most once per {@link MANUAL_COOLDOWN_MS}.
 */
export const MANUAL_COOLDOWN_MS = 2 * 60_000;

const VERIFIER_RE = /^[A-Za-z0-9\-._~]{43,128}$/;
/** The app's own scheme only: a code is only ever redeemed for Ignia. */
const REDIRECT_RE = /^ignia:\/\/[A-Za-z0-9\-._~/]{0,100}$/;

export interface CloudExportConfig {
  clientId: string;
  tenant: string;
}

export async function readConfig(firestore: Firestore): Promise<CloudExportConfig | null> {
  const d = (await firestore.doc(CONFIG_PATH).get()).data();
  const clientId = typeof d?.microsoftClientId === "string" ? d.microsoftClientId.trim() : "";
  if (!/^[0-9a-f-]{36}$/i.test(clientId)) return null;
  const tenant = typeof d?.microsoftTenant === "string" && /^[A-Za-z0-9.-]{1,64}$/.test(d.microsoftTenant) ? d.microsoftTenant : "common";
  return { clientId, tenant };
}

function fail(e: unknown): never {
  const code = errorCodeOf(e);
  throw new HttpsError(code === "disconnected" ? "permission-denied" : "unavailable", code, { code });
}

export async function handleCloudExport(
  firestore: Firestore,
  uid: string,
  data: Record<string, unknown>,
  deps: { http: HttpDeps; runner: RunnerDeps; now: () => Date; enabled: boolean } = {
    http: realHttp,
    runner: defaultDeps(firestore),
    now: () => new Date(),
    enabled: CLOUD_EXPORT_ENABLED,
  },
): Promise<Record<string, unknown>> {
  if (!deps.enabled) {
    throw new HttpsError("failed-precondition", "disabled", { code: "disabled" });
  }
  switch (data.action) {
    case "connect": {
      if (data.provider !== "onedrive") throw new HttpsError("failed-precondition", "not-implemented", { code: "not-implemented" });
      const scopeMode: CloudExportScopeMode = data.scopeMode === "appFolder" ? "appFolder" : "folder";
      const { code, codeVerifier, redirectUri } = data;
      if (typeof code !== "string" || code.length === 0 || code.length > 4096) throw new HttpsError("invalid-argument", "code");
      if (typeof codeVerifier !== "string" || !VERIFIER_RE.test(codeVerifier)) throw new HttpsError("invalid-argument", "codeVerifier");
      if (typeof redirectUri !== "string" || !REDIRECT_RE.test(redirectUri)) throw new HttpsError("invalid-argument", "redirectUri");
      const config = await readConfig(firestore);
      if (!config) throw new HttpsError("failed-precondition", "not-configured", { code: "not-configured" });
      const grant = await redeemAuthCode(deps.http, { ...config, code, codeVerifier, redirectUri, scopeMode }).catch(fail);
      await saveGrant(firestore, { uid, provider: "onedrive", scopeMode, ...config, refreshToken: grant.refreshToken }, true);
      await writeConnection(firestore, uid, { connected: true, provider: "onedrive", scopeMode });
      return { connected: true, scopeMode };
    }
    case "disconnect": {
      await deleteGrant(firestore, uid);
      await writeConnection(firestore, uid, { connected: false, attention: null });
      return { connected: false };
    }
    case "runNow": {
      const now = deps.now();
      const state = parsePrivateState((await firestore.doc(statePath(uid)).get()).data());
      if (state.lastManualAt != null && now.getTime() - state.lastManualAt < MANUAL_COOLDOWN_MS) {
        throw new HttpsError("resource-exhausted", "cooldown", { code: "cooldown" });
      }
      const result = await runForUser(firestore, uid, deps.runner, "manual", now);
      if (!result.ran) {
        if (result.reason === "not-connected") throw new HttpsError("failed-precondition", "not-connected", { code: "not-connected" });
        throw new HttpsError("aborted", "busy", { code: "busy" });
      }
      return result.outcome.ok ? { ok: true, dateKey: result.dateKey } : { ok: false, code: result.outcome.code };
    }
    default:
      throw new HttpsError("invalid-argument", "action");
  }
}

export const cloudExport = onCall({ timeoutSeconds: 300, memory: "512MiB", maxInstances: 3 }, async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Must be signed in.");
  try {
    return await handleCloudExport(db, uid, (request.data ?? {}) as Record<string, unknown>);
  } catch (e) {
    if (e instanceof HttpsError) throw e;
    if (e instanceof CloudExportError) fail(e);
    console.error(`cloudExport: callable failed (internal)`);
    throw new HttpsError("internal", "internal", { code: "internal" });
  }
});
