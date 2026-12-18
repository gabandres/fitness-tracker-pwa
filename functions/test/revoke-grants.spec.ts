import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { Timestamp } from "firebase-admin/firestore";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { freshUid, testDb } from "./helpers";
import { revokeProviderGrants } from "../src/revoke-grants";

/**
 * Account deletion ends the user's third-party grants at the provider. The
 * token documents are real (emulator); the providers are a mocked `fetch`.
 */
const SRC = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../src/gdpr.ts"), "utf8");
const ADMIN_SRC = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../src/admin-ops.ts"), "utf8");

interface Call { url: string; init: RequestInit }
let calls: Call[];
let logged: string;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function providers(answer: (url: string) => Response | Promise<Response>) {
  vi.stubGlobal("fetch", async (url: string | URL, init: RequestInit = {}) => {
    calls.push({ url: String(url), init });
    return answer(String(url));
  });
}

const seedOura = (uid: string, over: Record<string, unknown> = {}) =>
  testDb().doc(`users/${uid}/private/oura`).set({
    accessToken: "oura-access", refreshToken: "oura-refresh", expiresAt: Timestamp.fromMillis(Date.now() + 3_600_000), ...over,
  });
const seedCloud = (uid: string, provider: string) =>
  testDb().doc(`cloudExportTokens/${uid}`).set({ uid, provider, scopeMode: "folder", clientId: "client-1", tenant: "common", refreshToken: "cloud-refresh", codec: "none" });
const run = (uid: string) => revokeProviderGrants(testDb(), uid, () => "oura-secret");

beforeEach(() => {
  testDb();
  calls = [];
  logged = "";
  for (const m of ["log", "warn", "error"] as const) {
    vi.spyOn(console, m).mockImplementation((...a: unknown[]) => { logged += `${a.map(String).join(" ")}\n`; });
  }
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("revokeProviderGrants", () => {
  it("calls nobody when nothing is connected", async () => {
    providers(() => json({}));
    expect(await run(freshUid("none"))).toEqual({ oura: "none", cloudExport: "none" });
    expect(calls).toEqual([]);
  });

  it("Oura: POSTs the live access token to oauth/revoke", async () => {
    const uid = freshUid("oura");
    await seedOura(uid);
    providers(() => json({}));
    expect((await run(uid)).oura).toBe("revoked");
    expect(calls.map((c) => [c.init.method, c.url])).toEqual([["POST", "https://api.ouraring.com/oauth/revoke?access_token=oura-access"]]);
  });

  it("Oura: refreshes an expired token first, and never stores the new pair", async () => {
    const uid = freshUid("oura-old");
    await seedOura(uid, { expiresAt: Timestamp.fromMillis(Date.now() - 1) });
    providers((url) => (url.endsWith("/oauth/token") ? json({ access_token: "fresh", refresh_token: "next", expires_in: 86400 }) : json({})));
    expect((await run(uid)).oura).toBe("revoked");
    expect(String(calls[0].init.body)).toContain("client_secret=oura-secret");
    expect(calls[1].url).toBe("https://api.ouraring.com/oauth/revoke?access_token=fresh");
    const stored = (await testDb().doc(`users/${uid}/private/oura`).get()).data();
    expect(stored).toMatchObject({ accessToken: "oura-access", refreshToken: "oura-refresh" });
  });

  it("Google Drive: POSTs the refresh token to oauth2.googleapis.com/revoke", async () => {
    const uid = freshUid("gdrive");
    await seedCloud(uid, "googleDrive");
    providers(() => json({}));
    expect((await run(uid)).cloudExport).toBe("revoked");
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://oauth2.googleapis.com/revoke");
    expect(calls[0].init.method).toBe("POST");
    expect(calls[0].init.body).toBe("token=cloud-refresh");
  });

  it("Dropbox: trades the refresh token for an access token and revokes that", async () => {
    const uid = freshUid("dropbox");
    await seedCloud(uid, "dropbox");
    providers((url) => (url.endsWith("/oauth2/token") ? json({ access_token: "dbx-access" }) : new Response("null")));
    expect((await run(uid)).cloudExport).toBe("revoked");
    expect(calls[1].url).toBe("https://api.dropboxapi.com/2/auth/token/revoke");
    expect(calls[1].init).toMatchObject({ method: "POST", headers: { authorization: "Bearer dbx-access" } });
  });

  it("OneDrive: Microsoft has no per-app revoke, so nothing is called", async () => {
    const uid = freshUid("onedrive");
    await seedCloud(uid, "onedrive");
    providers(() => json({}));
    expect((await run(uid)).cloudExport).toBe("unsupported");
    expect(calls).toEqual([]);
  });

  it.each([
    ["a refusal", () => json({ error: "x" }, 400)],
    ["an outage", () => json({}, 503)],
    ["no network", () => Promise.reject(new TypeError("fetch failed"))],
  ])("%s is logged without a token, not retried and never thrown", async (_name, answer) => {
    for (const provider of ["googleDrive", "dropbox"]) {
      const uid = freshUid("fail");
      await seedOura(uid);
      await seedCloud(uid, provider);
      calls = [];
      providers(answer);
      expect(await run(uid)).toEqual({ oura: "failed", cloudExport: "failed" });
      expect(calls).toHaveLength(2);
      expect(logged).toContain(uid);
    }
    expect(logged).not.toMatch(/oura-access|oura-refresh|cloud-refresh|oura-secret/);
  });

  it("an unreadable secret is a logged failure too", async () => {
    const uid = freshUid("secret");
    await seedOura(uid, { expiresAt: Timestamp.fromMillis(0) });
    providers(() => json({}));
    const r = await revokeProviderGrants(testDb(), uid, () => { throw new Error("not bound"); });
    expect(r.oura).toBe("failed");
  });
});

describe("the erasure path", () => {
  it("revokes before anything that holds a token is deleted", () => {
    const revoke = SRC.indexOf("await revokeProviderGrants(db, uid)");
    expect(revoke).toBeGreaterThan(0);
    expect(revoke).toBeLessThan(SRC.indexOf("USER_SUBCOLLECTIONS.map((name) => deleteSubcollection(userPath, name))"));
    expect(revoke).toBeLessThan(SRC.indexOf("await deleteUidKeyedRateLimits(uid)"));
  });

  it("both callables that erase bind the secrets it reads", () => {
    expect(SRC).toContain("ERASURE_SECRETS = [...APPLE_SECRETS, ouraClientSecret]");
    expect(SRC).toContain("deleteAccount = onCall({ secrets: ERASURE_SECRETS }");
    expect(ADMIN_SRC).toMatch(/adminDeleteUser = onCall\(\{[^}]*secrets: ERASURE_SECRETS/);
  });
});
