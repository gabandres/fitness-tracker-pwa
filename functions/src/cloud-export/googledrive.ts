import { CloudExportError, codeForStatus, requestWithRetry, type HttpDeps } from "./http";
import type { CloudExportProvider, FolderRef, ProviderSession, UploadedItem } from "./provider";

/**
 * Google Drive, scope `drive.file`: Ignia sees and changes ONLY the files and
 * folders it created, nothing else in the user's Drive.
 *
 * - Auth: the app asks for the scope through the Google Sign-In SDK already in
 *   every binary (`offlineAccess`), which hands back a one-time server auth
 *   code minted for the project's WEB client. The `cloudExport` callable
 *   redeems it here with that client's secret ({@link redeemServerAuthCode});
 *   only the refresh token is kept. The secret is the one Firebase Auth's
 *   Google provider already holds — read at run time ({@link googleWebClient}),
 *   never stored again, so this adds no Secret Manager version.
 * - Folders by name, walked from My Drive's root. `drive.file` lists only
 *   Ignia's own folders, so a same-named folder the user made is never
 *   written into: Ignia makes its own beside it.
 * - Upload: a resumable session, then one PUT of the whole file (an export is
 *   ~1–3 MB). An existing file of the same name in the folder (`-latest.csv`)
 *   is updated in place, so the link to it stays the same.
 */
export const TOKEN_URL = "https://oauth2.googleapis.com/token";
export const REVOKE_URL = "https://oauth2.googleapis.com/revoke";
export const DRIVE = "https://www.googleapis.com/drive/v3";
export const DRIVE_UPLOAD = "https://www.googleapis.com/upload/drive/v3";
export const DRIVE_FILE_SCOPE = "https://www.googleapis.com/auth/drive.file";
const FOLDER_MIME = "application/vnd.google-apps.folder";

export interface GoogleClient {
  clientId: string;
  clientSecret: string;
}

/** Grant errors that mean the user must connect again. */
const DEAD_GRANT = new Set(["invalid_grant", "unauthorized_client", "invalid_client"]);

interface TokenBody {
  access_token?: string;
  refresh_token?: string;
  scope?: string;
  error?: string;
}

async function tokenRequest(deps: HttpDeps, form: Record<string, string>): Promise<TokenBody & { access_token: string }> {
  const res = await requestWithRetry(deps, TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams(form).toString(),
  });
  const body = (await res.json().catch(() => ({}))) as TokenBody;
  if (!res.ok) {
    if (typeof body.error === "string" && DEAD_GRANT.has(body.error)) throw new CloudExportError("disconnected", res.status);
    throw new CloudExportError(codeForStatus(res.status), res.status);
  }
  if (typeof body.access_token !== "string") throw new CloudExportError("bad-request");
  return body as TokenBody & { access_token: string };
}

/**
 * Redeem the SDK's server auth code. A mobile server auth code has no
 * redirect URI; Google expects the empty string.
 *
 * - No `drive.file` in the granted scopes (the user unticked it on Google's
 *   granular consent): `forbidden`, nothing stored.
 * - No refresh token (Google issues one only on a grant's FIRST offline
 *   consent): the grant is revoked so the next attempt is a first consent
 *   again, and the call fails with `retry`.
 */
export async function redeemServerAuthCode(deps: HttpDeps, client: GoogleClient, code: string): Promise<{ refreshToken: string }> {
  const body = await tokenRequest(deps, {
    code,
    client_id: client.clientId,
    client_secret: client.clientSecret,
    grant_type: "authorization_code",
    redirect_uri: "",
  });
  const scopes = String(body.scope ?? "").split(/\s+/);
  if (!scopes.includes(DRIVE_FILE_SCOPE)) {
    await revokeGoogle(deps, body.access_token);
    throw new CloudExportError("forbidden");
  }
  if (typeof body.refresh_token !== "string") {
    await revokeGoogle(deps, body.access_token);
    throw new CloudExportError("retry");
  }
  return { refreshToken: body.refresh_token };
}

/** Revoke a token (and with it the grant). Throws when Google did not confirm it. */
async function revokeGoogleOrThrow(deps: HttpDeps, tokenValue: string): Promise<void> {
  const res = await deps.fetch(REVOKE_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token: tokenValue }).toString(),
  });
  await res.arrayBuffer().catch(() => undefined);
  if (!res.ok) throw new CloudExportError(codeForStatus(res.status), res.status);
}

/** {@link revokeGoogleOrThrow}, best effort: a failure is ignored. */
export async function revokeGoogle(deps: HttpDeps, tokenValue: string): Promise<void> {
  await revokeGoogleOrThrow(deps, tokenValue).catch(() => undefined);
}

/** Drive's query language quotes with `'`; backslash escapes. */
const q = (s: string) => `'${s.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;

export class GoogleDriveProvider implements CloudExportProvider {
  readonly id = "googleDrive" as const;
  private accessToken: string | null = null;

  constructor(
    private readonly deps: HttpDeps,
    private readonly session: ProviderSession,
    private readonly client: () => Promise<GoogleClient>,
  ) {}

  async refresh(): Promise<void> {
    const c = await this.client();
    const body = await tokenRequest(this.deps, {
      client_id: c.clientId,
      client_secret: c.clientSecret,
      grant_type: "refresh_token",
      refresh_token: this.session.refreshToken,
    });
    this.accessToken = body.access_token;
    // Google does not rotate refresh tokens today; keep one if it ever does.
    if (body.refresh_token && body.refresh_token !== this.session.refreshToken) {
      this.session.refreshToken = body.refresh_token;
      this.session.onRotate(body.refresh_token);
    }
  }

  /** A Drive call with the bearer token; one refresh-and-retry on a 401. */
  private async drive(url: string, init: RequestInit = {}): Promise<Response> {
    if (!this.accessToken) await this.refresh();
    const send = () =>
      requestWithRetry(this.deps, url, {
        ...init,
        headers: { accept: "application/json", ...(init.headers as Record<string, string>), authorization: `Bearer ${this.accessToken}` },
      });
    let res = await send();
    if (res.status === 401) {
      await res.arrayBuffer().catch(() => undefined);
      await this.refresh();
      res = await send();
    }
    return res;
  }

  private async json<T>(res: Response): Promise<T> {
    if (!res.ok) {
      // Drive answers a full drive with 403 `storageQuotaExceeded`.
      if (res.status === 403) {
        const body = (await res.json().catch(() => ({}))) as { error?: { errors?: { reason?: string }[] } };
        if (body.error?.errors?.some((e) => e.reason === "storageQuotaExceeded")) throw new CloudExportError("quota-exceeded", 403);
        throw new CloudExportError("forbidden", 403);
      }
      throw new CloudExportError(codeForStatus(res.status), res.status);
    }
    return (await res.json()) as T;
  }

  /** The first of Ignia's own items called `name` in `parent`, or null. */
  private async find(parent: string, name: string, folder: boolean): Promise<string | null> {
    const query = [`name = ${q(name)}`, `${q(parent)} in parents`, "trashed = false", folder ? `mimeType = '${FOLDER_MIME}'` : `mimeType != '${FOLDER_MIME}'`].join(" and ");
    const params = new URLSearchParams({ q: query, spaces: "drive", fields: "files(id)", pageSize: "1" });
    const got = await this.json<{ files?: { id?: string }[] }>(await this.drive(`${DRIVE}/files?${params}`));
    const id = got.files?.[0]?.id;
    return typeof id === "string" ? id : null;
  }

  async ensureFolder(path: string): Promise<FolderRef> {
    let parent = "root";
    for (const segment of path.split("/")) {
      const found = await this.find(parent, segment, true);
      if (found) {
        parent = found;
        continue;
      }
      const created = await this.json<{ id?: string }>(
        await this.drive(`${DRIVE}/files?fields=id`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ name: segment, mimeType: FOLDER_MIME, parents: [parent] }),
        }),
      );
      if (typeof created.id !== "string") throw new CloudExportError("folder-invalid");
      parent = created.id;
    }
    return { id: parent };
  }

  async upload(folder: FolderRef, name: string, bytes: Uint8Array): Promise<UploadedItem> {
    if (bytes.byteLength === 0) throw new CloudExportError("bad-request");
    const mimeType = name.endsWith(".json") ? "application/json" : "text/csv";
    const existing = await this.find(folder.id, name, false);
    const start = await this.drive(
      existing ? `${DRIVE_UPLOAD}/files/${encodeURIComponent(existing)}?uploadType=resumable&fields=id,name` : `${DRIVE_UPLOAD}/files?uploadType=resumable&fields=id,name`,
      {
        method: existing ? "PATCH" : "POST",
        headers: { "content-type": "application/json; charset=UTF-8", "x-upload-content-type": mimeType, "x-upload-content-length": String(bytes.byteLength) },
        body: JSON.stringify(existing ? { mimeType } : { name, mimeType, parents: [folder.id] }),
      },
    );
    if (!start.ok) await this.json(start);
    const location = start.headers.get("location");
    await start.arrayBuffer().catch(() => undefined);
    if (!location) throw new CloudExportError("bad-request");
    // The session URL is the credential for its bytes; the bearer still goes along (Drive asks for it).
    const put = await this.drive(location, { method: "PUT", headers: { "content-type": mimeType }, body: bytes.slice() });
    const item = await this.json<{ id?: string; name?: string }>(put);
    if (typeof item.id !== "string") throw new CloudExportError("bad-request");
    return { itemId: item.id, name: typeof item.name === "string" ? item.name : name };
  }

  async delete(itemId: string): Promise<"deleted" | "gone"> {
    const res = await this.drive(`${DRIVE}/files/${encodeURIComponent(itemId)}`, { method: "DELETE" });
    await res.arrayBuffer().catch(() => undefined);
    if (res.status === 204 || res.status === 200) return "deleted";
    if (res.status === 404) return "gone";
    throw new CloudExportError(codeForStatus(res.status), res.status);
  }

  /** Revoke the grant at Google, so Ignia leaves the account's "third-party access" list. */
  async revoke(): Promise<void> {
    await revokeGoogleOrThrow(this.deps, this.session.refreshToken);
  }
}

/**
 * The project's Google WEB client, as Firebase Auth's Google provider holds it
 * (Identity Toolkit admin API, the function's own service account). Cached for
 * the instance's life: a rotation there reaches this on the next cold start.
 */
let cached: Promise<GoogleClient> | null = null;
export function googleWebClient(projectId: string, accessToken: () => Promise<string>, fetchImpl: typeof fetch = fetch): Promise<GoogleClient> {
  cached ??= (async () => {
    const res = await fetchImpl(`https://identitytoolkit.googleapis.com/admin/v2/projects/${encodeURIComponent(projectId)}/defaultSupportedIdpConfigs/google.com`, {
      headers: { authorization: `Bearer ${await accessToken()}`, "x-goog-user-project": projectId },
    });
    const body = (await res.json().catch(() => ({}))) as { clientId?: string; clientSecret?: string };
    if (!res.ok || typeof body.clientId !== "string" || typeof body.clientSecret !== "string") throw new CloudExportError("not-configured");
    return { clientId: body.clientId, clientSecret: body.clientSecret };
  })().catch((e) => {
    cached = null;
    throw e;
  });
  return cached;
}
