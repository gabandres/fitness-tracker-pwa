import { describe, expect, it } from "vitest";
import { CLOUD_EXPORT_DEFAULTS, type CloudExportSettings, type ExportLedgerEntry } from "../src/_core/cloud-export";
import { buildCsv } from "../src/_core/csv-export";
import { CloudExportError, requestWithRetry, type HttpDeps } from "../src/cloud-export/http";
import { DEFAULT_CHUNK, OneDriveProvider, UPLOAD_UNIT, redeemAuthCode, scopesFor } from "../src/cloud-export/onedrive";
import { DropboxProvider, GoogleDriveProvider, type CloudExportProvider, type FolderRef, type ProviderSession } from "../src/cloud-export/provider";
import { inTimeZone, uploadAndPrune } from "../src/cloud-export/runner";

/**
 * The scheduled cloud export's network half, against a fake `fetch`: no
 * emulator, no network. The schedule, retention selection and notice rules
 * are pure and tested in `packages/core/src/cloud-export.test.ts`.
 */

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

type Route = (call: Call) => Response | Promise<Response> | "throw";

function fakeHttp(routes: Route[]) {
  const calls: Call[] = [];
  const sleeps: number[] = [];
  let i = 0;
  const http: HttpDeps = {
    fetch: (async (url: string, init: RequestInit = {}) => {
      const call: Call = {
        url: String(url),
        method: init.method ?? "GET",
        headers: Object.fromEntries(Object.entries((init.headers ?? {}) as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v])),
        body: init.body,
      };
      calls.push(call);
      const route = routes[i++];
      if (!route) throw new Error(`unexpected request #${i}: ${call.method} ${call.url}`);
      const r = await route(call);
      if (r === "throw") throw new TypeError("fetch failed");
      return r;
    }) as typeof fetch,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    now: () => Date.parse("2026-12-14T08:00:00Z"),
  };
  return { http, calls, sleeps, remaining: () => routes.length - i };
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
const empty = (status: number, headers: Record<string, string> = {}) => new Response(null, { status, headers });
const token = (refresh = "rt-2") => () => json(200, { access_token: "at-1", refresh_token: refresh, expires_in: 3600 });

function session(over: Partial<ProviderSession> = {}): ProviderSession & { rotated: string[] } {
  const rotated: string[] = [];
  return {
    refreshToken: "rt-1",
    scopeMode: "folder",
    clientId: "00000000-0000-0000-0000-000000000001",
    tenant: "common",
    onRotate: (t) => rotated.push(t),
    rotated,
    ...over,
  };
}

const form = (body: unknown) => Object.fromEntries(new URLSearchParams(String(body)));

describe("Microsoft token endpoint", () => {
  it("refresh: posts a public-client refresh grant and reports the rotated token", async () => {
    const { http, calls } = fakeHttp([token("rt-2")]);
    const s = session();
    await new OneDriveProvider(http, s).refresh();
    expect(calls[0].url).toBe("https://login.microsoftonline.com/common/oauth2/v2.0/token");
    expect(form(calls[0].body)).toEqual({
      client_id: "00000000-0000-0000-0000-000000000001",
      grant_type: "refresh_token",
      refresh_token: "rt-1",
      scope: "Files.ReadWrite offline_access",
    });
    expect(form(calls[0].body)).not.toHaveProperty("client_secret");
    expect(s.rotated).toEqual(["rt-2"]);
  });

  it("refresh: invalid_grant means disconnected, with no retry", async () => {
    const { http, sleeps } = fakeHttp([() => json(400, { error: "invalid_grant", error_description: "AADSTS70000" })]);
    const err = await new OneDriveProvider(http, session()).refresh().catch((e) => e);
    expect(err).toBeInstanceOf(CloudExportError);
    expect(err.code).toBe("disconnected");
    expect(sleeps).toEqual([]);
  });

  it("redeem: auth code + PKCE verifier, app-folder scope, no secret", async () => {
    const { http, calls } = fakeHttp([token("rt-new")]);
    const g = await redeemAuthCode(http, {
      clientId: "cid",
      tenant: "common",
      code: "the-code",
      codeVerifier: "v".repeat(43),
      redirectUri: "ignia://cloud-export",
      scopeMode: "appFolder",
    });
    expect(g.refreshToken).toBe("rt-new");
    expect(form(calls[0].body)).toEqual({
      client_id: "cid",
      grant_type: "authorization_code",
      code: "the-code",
      redirect_uri: "ignia://cloud-export",
      code_verifier: "v".repeat(43),
      scope: "Files.ReadWrite.AppFolder offline_access",
    });
    expect(scopesFor("folder")).toBe("Files.ReadWrite offline_access");
  });
});

describe("retries inside a run", () => {
  it("429 waits the Retry-After, then succeeds", async () => {
    const { http, sleeps } = fakeHttp([() => empty(429, { "retry-after": "2" }), () => json(200, { ok: true })]);
    const res = await requestWithRetry(http, "https://graph.microsoft.com/v1.0/x", {});
    expect(res.status).toBe(200);
    expect(sleeps).toEqual([2000]);
  });

  it("5xx retries on 1 s then 4 s, then succeeds", async () => {
    const { http, sleeps } = fakeHttp([() => empty(503), () => empty(502), () => json(200, {})]);
    expect((await requestWithRetry(http, "https://x", {})).status).toBe(200);
    expect(sleeps).toEqual([1000, 4000]);
  });

  it("a network error is retried like a 5xx", async () => {
    const { http, sleeps } = fakeHttp([() => "throw", () => json(200, {})]);
    expect((await requestWithRetry(http, "https://x", {})).status).toBe(200);
    expect(sleeps).toEqual([1000]);
  });

  it("gives up after 1 s / 4 s / 16 s with a code, and never retries a 4xx", async () => {
    const down = fakeHttp([() => empty(503), () => empty(503), () => empty(503), () => empty(503)]);
    const err = await requestWithRetry(down.http, "https://x", {}).catch((e) => e);
    expect(err.code).toBe("provider-unavailable");
    expect(down.sleeps).toEqual([1000, 4000, 16000]);

    const bad = fakeHttp([() => empty(400)]);
    expect((await requestWithRetry(bad.http, "https://x", {})).status).toBe(400);
    expect(bad.sleeps).toEqual([]);
  });

  it("a Retry-After past a minute fails the run as rate-limited instead of waiting", async () => {
    const { http, sleeps } = fakeHttp([() => empty(429, { "retry-after": "3600" })]);
    expect((await requestWithRetry(http, "https://x", {}).catch((e) => e)).code).toBe("rate-limited");
    expect(sleeps).toEqual([]);
  });
});

describe("OneDrive provider", () => {
  it("uploads in 320 KiB-multiple ranges: 700 KiB → 3 PUTs, the last one short, no bearer on the upload URL", async () => {
    const total = 700 * 1024;
    const { http, calls } = fakeHttp([
      token(),
      () => json(200, { uploadUrl: "https://upload.example/session-1" }),
      () => json(202, { nextExpectedRanges: ["327680-"] }),
      () => json(202, { nextExpectedRanges: ["655360-"] }),
      () => json(201, { id: "ITEM-1", name: "ignia-export-2026-12-14.csv" }),
    ]);
    const p = new OneDriveProvider(http, session(), UPLOAD_UNIT);
    const item = await p.upload({ id: "FOLDER" }, "ignia-export-2026-12-14.csv", new Uint8Array(total));
    expect(item).toEqual({ itemId: "ITEM-1", name: "ignia-export-2026-12-14.csv" });

    const create = calls[1];
    expect(create.url).toBe("https://graph.microsoft.com/v1.0/me/drive/items/FOLDER:/ignia-export-2026-12-14.csv:/createUploadSession");
    expect(JSON.parse(String(create.body))).toEqual({ item: { "@microsoft.graph.conflictBehavior": "replace" } });
    expect(create.headers.authorization).toBe("Bearer at-1");

    const puts = calls.slice(2);
    expect(puts.map((c) => c.headers["content-range"])).toEqual([
      "bytes 0-327679/716800",
      "bytes 327680-655359/716800",
      "bytes 655360-716799/716800",
    ]);
    const sizes = puts.map((c) => (c.body as Uint8Array).byteLength);
    expect(sizes).toEqual([327680, 327680, 61440]);
    expect(sizes.slice(0, -1).every((n) => n % UPLOAD_UNIT === 0)).toBe(true);
    expect(puts.every((c) => c.method === "PUT" && c.headers.authorization === undefined)).toBe(true);
  });

  it("refuses a chunk size that is not a multiple of 320 KiB; the default is one", () => {
    expect(() => new OneDriveProvider(fakeHttp([]).http, session(), 1_000_000)).toThrow(/320 KiB/);
    expect(DEFAULT_CHUNK % UPLOAD_UNIT).toBe(0);
  });

  it("creates each missing folder segment under the last one that exists", async () => {
    const { http, calls } = fakeHttp([
      token(),
      () => json(404, { error: { code: "itemNotFound" } }), // the whole path
      () => json(200, { id: "F-FAMILY", folder: {} }), // Family exists
      () => json(404, { error: { code: "itemNotFound" } }), // Family/Health
      () => json(201, { id: "F-HEALTH", folder: {} }),
      () => json(404, { error: { code: "itemNotFound" } }), // Family/Health/Ignia Exports
      () => json(201, { id: "F-EXPORTS", folder: {} }),
    ]);
    const folder = await new OneDriveProvider(http, session()).ensureFolder("Family/Health/Ignia Exports");
    expect(folder).toEqual({ id: "F-EXPORTS" });
    expect(calls.slice(1).map((c) => `${c.method} ${c.url.replace("https://graph.microsoft.com/v1.0", "")}`)).toEqual([
      "GET /me/drive/root:/Family/Health/Ignia%20Exports",
      "GET /me/drive/root:/Family",
      "GET /me/drive/root:/Family/Health",
      "POST /me/drive/items/F-FAMILY/children",
      "GET /me/drive/root:/Family/Health/Ignia%20Exports",
      "POST /me/drive/items/F-HEALTH/children",
    ]);
    expect(JSON.parse(String(calls[4].body))).toEqual({ name: "Health", folder: {}, "@microsoft.graph.conflictBehavior": "fail" });
  });

  it("creates the first segment under the drive root, and uses an existing folder as is", async () => {
    const missing = fakeHttp([
      token(),
      () => json(404, {}),
      () => json(404, {}),
      () => json(201, { id: "F-ROOTCHILD", folder: {} }),
    ]);
    expect(await new OneDriveProvider(missing.http, session()).ensureFolder("Exports")).toEqual({ id: "F-ROOTCHILD" });
    expect(missing.calls[3].url).toBe("https://graph.microsoft.com/v1.0/me/drive/root/children");

    const existing = fakeHttp([token(), () => json(200, { id: "F-1", folder: { childCount: 3 } })]);
    expect(await new OneDriveProvider(existing.http, session()).ensureFolder("Exports")).toEqual({ id: "F-1" });

    const file = fakeHttp([token(), () => json(200, { id: "X", file: {} })]);
    expect((await new OneDriveProvider(file.http, session()).ensureFolder("Exports").catch((e) => e)).code).toBe("folder-invalid");
  });

  it("app-folder mode goes to special/approot and ignores the typed path", async () => {
    const { http, calls } = fakeHttp([token(), () => json(200, { id: "APPROOT", folder: {} })]);
    expect(await new OneDriveProvider(http, session({ scopeMode: "appFolder" })).ensureFolder("Family/Health")).toEqual({ id: "APPROOT" });
    expect(calls[1].url).toBe("https://graph.microsoft.com/v1.0/me/drive/special/approot");
  });

  it("a 401 refreshes once and retries the call", async () => {
    const { http, calls } = fakeHttp([token("rt-2"), () => empty(401), token("rt-3"), () => empty(204)]);
    const s = session();
    expect(await new OneDriveProvider(http, s).delete("ITEM-9")).toBe("deleted");
    expect(calls.map((c) => c.method)).toEqual(["POST", "DELETE", "POST", "DELETE"]);
    expect(s.rotated).toEqual(["rt-2", "rt-3"]);
  });

  it("delete: 204 deleted, 404 already gone", async () => {
    const { http } = fakeHttp([token(), () => empty(204), () => json(404, {})]);
    const p = new OneDriveProvider(http, session());
    expect(await p.delete("A")).toBe("deleted");
    expect(await p.delete("B")).toBe("gone");
  });
});

describe("stub providers", () => {
  it("Google Drive and Dropbox refuse with the typed not-implemented error", async () => {
    for (const p of [new GoogleDriveProvider(), new DropboxProvider()]) {
      for (const call of [() => p.refresh(), () => p.ensureFolder(), () => p.upload(), () => p.delete()]) {
        const err = await (call as () => Promise<unknown>)().catch((e) => e);
        expect(err).toBeInstanceOf(CloudExportError);
        expect(err.code).toBe("not-implemented");
      }
    }
  });
});

describe("upload and retention", () => {
  class RecordingProvider implements CloudExportProvider {
    readonly id = "onedrive" as const;
    uploads: string[] = [];
    deletes: string[] = [];
    failDelete = new Set<string>();
    async refresh() {}
    async ensureFolder(): Promise<FolderRef> {
      return { id: "F" };
    }
    async upload(_f: FolderRef, name: string) {
      this.uploads.push(name);
      return { itemId: name === "ignia-export-latest.csv" ? "LATEST" : `NEW-${name}`, name };
    }
    async delete(itemId: string) {
      if (this.failDelete.has(itemId)) throw new CloudExportError("provider-unavailable");
      this.deletes.push(itemId);
      return "deleted" as const;
    }
  }
  const settings = (over: Partial<CloudExportSettings> = {}): CloudExportSettings => ({
    ...CLOUD_EXPORT_DEFAULTS,
    timeZone: "America/Puerto_Rico",
    enabled: true,
    ...over,
  });
  const e = (itemId: string, name: string, dateKey: string): ExportLedgerEntry => ({ itemId, name, dateKey, createdAt: 0 });

  it("writes dated + latest (+ JSON), then deletes ONLY old ledger ids matching the pattern", async () => {
    const p = new RecordingProvider();
    const ledger = [
      e("OLD-1", "ignia-export-2026-12-10.csv", "2026-12-10"),
      e("OLD-2", "ignia-export-2026-12-11.csv", "2026-12-11"),
      e("OLD-2J", "ignia-export-2026-12-11.json", "2026-12-11"),
      e("KEEP-13", "ignia-export-2026-12-13.csv", "2026-12-13"),
      e("LATEST", "ignia-export-latest.csv", "2026-12-13"),
      e("ODD", "notes.csv", "2026-01-01"),
    ];
    const next = await uploadAndPrune(p, settings({ keep: 2, jsonTwin: true }), "2026-12-14", { csv: "a,b\n", json: "{}" }, ledger, 1);
    expect(p.uploads).toEqual(["ignia-export-2026-12-14.csv", "ignia-export-latest.csv", "ignia-export-2026-12-14.json"]);
    expect(p.deletes.sort()).toEqual(["OLD-1", "OLD-2", "OLD-2J"]);
    expect(next.map((x) => x.itemId).sort()).toEqual(
      ["KEEP-13", "LATEST", "ODD", "NEW-ignia-export-2026-12-14.csv", "NEW-ignia-export-2026-12-14.json"].sort(),
    );
  });

  it("a delete that fails stays in the ledger for next time and does not fail the run", async () => {
    const p = new RecordingProvider();
    p.failDelete.add("OLD-1");
    const next = await uploadAndPrune(p, settings({ keep: 1 }), "2026-12-14", { csv: "a\n", json: null }, [e("OLD-1", "ignia-export-2026-12-01.csv", "2026-12-01")], 1);
    expect(next.some((x) => x.itemId === "OLD-1")).toBe(true);
  });
});

describe("the CSV is dated in the account's zone, not the server's", () => {
  it("a 21:30 Puerto Rico meal is dated that local day, though it is tomorrow in UTC", () => {
    const at = new Date("2026-12-15T01:30:00Z"); // 21:30 AST on the 14th
    const data = { logs: [{ id: "l", calories: 1, date: at }], measurements: [], dailyWeights: {}, dailyWater: {}, dailySleep: {} };
    const pr = inTimeZone("America/Puerto_Rico", () => buildCsv(data));
    const utc = inTimeZone("UTC", () => buildCsv(data));
    expect(pr).toMatch(/\nmeal,2026-12-14,/);
    expect(utc).toMatch(/\nmeal,2026-12-15,/);
  });
});
