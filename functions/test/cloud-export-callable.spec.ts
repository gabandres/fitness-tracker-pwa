import { describe, expect, it, vi } from "vitest";

// The callable module imports `../init` (initializeApp + getFirestore) and the
// runner's real deps; neither is reached here — every dependency is injected.
vi.mock("../src/init", () => ({ db: {} }));

import type { Firestore } from "firebase-admin/firestore";
import { handleCloudExport } from "../src/cloud-export/callable";
import type { HttpDeps } from "../src/cloud-export/http";
import type { CloudExportProvider } from "../src/cloud-export/provider";
import type { RunnerDeps } from "../src/cloud-export/runner";

/** Just enough Firestore for the callable: doc(path).get / set(merge) / delete. */
function memoryDb(seed: Record<string, Record<string, unknown>> = {}) {
  const docs = new Map(Object.entries(seed).map(([k, v]) => [k, { ...v }]));
  const db = {
    doc: (path: string) => ({
      get: async () => ({ exists: docs.has(path), data: () => docs.get(path) }),
      set: async (data: Record<string, unknown>, opts?: { merge?: boolean }) => {
        docs.set(path, opts?.merge ? { ...(docs.get(path) ?? {}), ...data } : { ...data });
      },
      delete: async () => {
        docs.delete(path);
      },
    }),
  };
  return { db: db as unknown as Firestore, docs };
}

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

function deps(fetchImpl: (url: string, init?: RequestInit) => Response, revoke = vi.fn(async () => undefined)) {
  const http: HttpDeps = { fetch: (async (u: string, i?: RequestInit) => fetchImpl(String(u), i)) as typeof fetch, sleep: async () => undefined, now: () => 0 };
  const runner: RunnerDeps = {
    http,
    providerFor: () => ({ id: "dropbox", refresh: async () => undefined, ensureFolder: async () => ({ id: "/" }), upload: async () => ({ itemId: "x", name: "x" }), delete: async () => "deleted", revoke }) as CloudExportProvider,
    notify: async () => undefined,
  };
  return { http, runner, now: () => new Date(0), enabled: true, google: async () => ({ clientId: "web.apps.googleusercontent.com", clientSecret: "s" }), revoke };
}

const UID = "u1";
const VERIFIER = "v".repeat(43);

describe("cloudExport callable: connect", () => {
  it("Dropbox: redeems with the app key from public/cloudExport and stores an app-folder grant", async () => {
    const { db, docs } = memoryDb({ "public/cloudExport": { dropboxAppKey: "appkey123" } });
    const d = deps(() => ok({ access_token: "a", refresh_token: "drt" }));
    const r = await handleCloudExport(db, UID, { action: "connect", provider: "dropbox", code: "c", codeVerifier: VERIFIER, redirectUri: "ignia://cloud-export-return" }, d);
    expect(r).toEqual({ connected: true, provider: "dropbox", scopeMode: "appFolder" });
    expect(docs.get(`cloudExportTokens/${UID}`)).toMatchObject({ provider: "dropbox", clientId: "appkey123", refreshToken: "drt", scopeMode: "appFolder" });
    expect(docs.get(`users/${UID}/integrations/cloudExport`)).toMatchObject({ connected: true, provider: "dropbox" });
  });

  it("Dropbox without an app key is not-configured", async () => {
    const { db } = memoryDb({ "public/cloudExport": { microsoftClientId: "a82869ef-c5c7-48e3-becd-8579a835b650" } });
    const err = await handleCloudExport(db, UID, { action: "connect", provider: "dropbox", code: "c", codeVerifier: VERIFIER, redirectUri: "ignia://x" }, deps(() => ok({}))).catch((e) => e);
    expect(err.details).toEqual({ code: "not-configured" });
  });

  it("Google Drive: the server auth code alone; stored under the web client id", async () => {
    const { db, docs } = memoryDb();
    const d = deps(() => ok({ access_token: "a", refresh_token: "grt", scope: "https://www.googleapis.com/auth/drive.file" }));
    const r = await handleCloudExport(db, UID, { action: "connect", provider: "googleDrive", code: "4/x" }, d);
    expect(r).toMatchObject({ connected: true, provider: "googleDrive" });
    expect(docs.get(`cloudExportTokens/${UID}`)).toMatchObject({ provider: "googleDrive", clientId: "web.apps.googleusercontent.com", refreshToken: "grt" });
  });

  it("switching provider starts a fresh retention ledger; reconnecting the same one keeps it", async () => {
    const ledger = [{ itemId: "OD-1", name: "a.csv", dateKey: "2026-12-13", createdAt: 1 }];
    const { db, docs } = memoryDb({ "public/cloudExport": { dropboxAppKey: "appkey123" }, [`users/${UID}/private/cloudExport`]: { ledger, ledgerProvider: "onedrive" } });
    const d = deps(() => ok({ access_token: "a", refresh_token: "drt" }));
    await handleCloudExport(db, UID, { action: "connect", provider: "dropbox", code: "c", codeVerifier: VERIFIER, redirectUri: "ignia://x" }, d);
    expect(docs.get(`users/${UID}/private/cloudExport`)).toMatchObject({ ledger: [], ledgerProvider: "dropbox" });
    docs.set(`users/${UID}/private/cloudExport`, { ledger, ledgerProvider: "dropbox" });
    await handleCloudExport(db, UID, { action: "connect", provider: "dropbox", code: "c", codeVerifier: VERIFIER, redirectUri: "ignia://x" }, d);
    expect(docs.get(`users/${UID}/private/cloudExport`)?.ledger).toEqual(ledger);
  });

  it("an unknown provider is refused", async () => {
    const err = await handleCloudExport(memoryDb().db, UID, { action: "connect", provider: "icloud", code: "c" }, deps(() => ok({}))).catch((e) => e);
    expect(err.message).toBe("provider");
  });
});

describe("cloudExport callable: disconnect", () => {
  it("revokes at the provider, then forgets the grant", async () => {
    const { db, docs } = memoryDb({ [`cloudExportTokens/${UID}`]: { provider: "dropbox", refreshToken: "drt", clientId: "appkey123", scopeMode: "appFolder", codec: "none" } });
    const d = deps(() => ok({}));
    expect(await handleCloudExport(db, UID, { action: "disconnect" }, d)).toEqual({ connected: false });
    expect(d.revoke).toHaveBeenCalledTimes(1);
    expect(docs.has(`cloudExportTokens/${UID}`)).toBe(false);
  });
});
