import type { Firestore } from "firebase-admin/firestore";
import { CloudExportError, type HttpDeps } from "./cloud-export/http";
import { createProvider } from "./cloud-export/runner";
import { readGrant } from "./cloud-export/store";
import { ouraClientSecret, revokeOuraGrant } from "./oura-link";

/**
 * End a departing user's third-party grants at the provider, with the tokens
 * Ignia still holds (owner, 2026-12-18). Called by `eraseUserData` BEFORE it
 * deletes those tokens. Without it, deleting the account erased Ignia's copy
 * and left Ignia in the user's "connected apps" list at each provider.
 *
 * | Provider | Documented revoke |
 * |---|---|
 * | Oura | `POST api.ouraring.com/oauth/revoke?access_token=…` |
 * | Google Drive | `POST oauth2.googleapis.com/revoke`, `token=<refresh token>` |
 * | Dropbox | `POST api.dropboxapi.com/2/auth/token/revoke` (the access token, and with it its refresh token) |
 * | OneDrive | **none**: Microsoft's OpenID metadata has no revocation endpoint, and Graph's `revokeSignInSessions` signs the user out of EVERY app, needs a permission Ignia does not ask for, and does not support personal accounts. The user removes Ignia at account.live.com / myapps.microsoft.com. |
 *
 * Best effort by contract: this never throws, makes no retries and puts a
 * timeout on every request, so a provider that is down cannot block or stall
 * the erasure. A failure is logged without any token, URL or response body.
 */
export const REVOKE_TIMEOUT_MS = 5_000;

/** One attempt per request: `requestWithRetry` asks to sleep before a retry. */
const oneShotHttp: HttpDeps = {
  fetch: (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(REVOKE_TIMEOUT_MS) }),
  sleep: () => Promise.reject(new CloudExportError("network")),
  now: () => Date.now(),
};

/** `none` = nothing connected; `unsupported` = the provider has no revoke. */
export type RevokeOutcome = "revoked" | "none" | "unsupported" | "failed";

async function attempt(uid: string, what: string, run: () => Promise<RevokeOutcome>): Promise<RevokeOutcome> {
  try {
    const outcome = await run();
    if (outcome !== "none") console.log(`revokeProviderGrants: ${what} ${outcome} uid=${uid}`);
    return outcome;
  } catch (e) {
    console.warn(`revokeProviderGrants: ${what} failed uid=${uid} (non-fatal): ${e instanceof Error ? e.message : "unknown"}`);
    return "failed";
  }
}

export async function revokeProviderGrants(
  firestore: Firestore,
  uid: string,
  ouraSecret: () => string = () => ouraClientSecret.value(),
): Promise<{ oura: RevokeOutcome; cloudExport: RevokeOutcome }> {
  const [oura, cloudExport] = await Promise.all([
    attempt(uid, "oura", async () => ((await revokeOuraGrant(uid, ouraSecret, REVOKE_TIMEOUT_MS)) ? "revoked" : "none")),
    attempt(uid, "cloudExport", async () => {
      const grant = await readGrant(firestore, uid);
      if (!grant) return "none";
      const provider = createProvider(oneShotHttp, grant, { ...grant, onRotate: () => undefined });
      if (!provider.revoke) return "unsupported";
      await provider.revoke();
      return "revoked";
    }),
  ]);
  return { oura, cloudExport };
}
