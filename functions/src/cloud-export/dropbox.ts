import { CloudExportError, codeForStatus, requestWithRetry, type HttpDeps } from "./http";
import type { CloudExportProvider, FolderRef, ProviderSession, UploadedItem } from "./provider";

/**
 * Dropbox, "App folder" access: Ignia reaches only `Apps/<app name>/` in the
 * user's Dropbox. The typed folder is made INSIDE that folder.
 *
 * - Auth: authorization code + PKCE in the system browser, as a public client
 *   (the app key, no secret), `token_access_type=offline` for a refresh token
 *   that does not rotate. Redeemed by the `cloudExport` callable
 *   ({@link redeemDropboxCode}).
 * - Paths address everything; `id:…` addresses a stored file, which is what
 *   the retention ledger keeps and deletes by.
 * - `Dropbox-API-Arg` is a header, so its JSON must be ASCII: anything else is
 *   `\u`-escaped ({@link headerJson}).
 */
export const DROPBOX_TOKEN = "https://api.dropboxapi.com/oauth2/token";
export const DROPBOX_API = "https://api.dropboxapi.com/2";
export const DROPBOX_CONTENT = "https://content.dropboxapi.com/2";
export const DROPBOX_AUTHORIZE = "https://www.dropbox.com/oauth2/authorize";
export const DROPBOX_SCOPES = "files.content.write files.metadata.read";

/** JSON for an HTTP header: every non-ASCII character `\u`-escaped. */
export function headerJson(value: unknown): string {
  return JSON.stringify(value).replace(/[\u007f-￿]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
}

const DEAD_GRANT = new Set(["invalid_grant", "invalid_client", "unauthorized_client"]);

async function tokenRequest(deps: HttpDeps, form: Record<string, string>): Promise<{ access_token: string; refresh_token?: string }> {
  const res = await requestWithRetry(deps, DROPBOX_TOKEN, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams(form).toString(),
  });
  const body = (await res.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; error?: string };
  if (!res.ok) {
    if (typeof body.error === "string" && DEAD_GRANT.has(body.error)) throw new CloudExportError("disconnected", res.status);
    throw new CloudExportError(codeForStatus(res.status), res.status);
  }
  if (typeof body.access_token !== "string") throw new CloudExportError("bad-request");
  return body as { access_token: string; refresh_token?: string };
}

export interface DropboxRedemption {
  appKey: string;
  code: string;
  codeVerifier: string;
  redirectUri: string;
}

export async function redeemDropboxCode(deps: HttpDeps, r: DropboxRedemption): Promise<{ refreshToken: string }> {
  const body = await tokenRequest(deps, {
    code: r.code,
    grant_type: "authorization_code",
    client_id: r.appKey,
    code_verifier: r.codeVerifier,
    redirect_uri: r.redirectUri,
  });
  if (typeof body.refresh_token !== "string") throw new CloudExportError("retry");
  return { refreshToken: body.refresh_token };
}

/** `/Ignia Exports` from `Ignia Exports`; the app folder is the root. */
const toPath = (folderPath: string) => `/${folderPath.replace(/^\/+|\/+$/g, "")}`;

/** The error tag Dropbox puts on a 409, e.g. `path/conflict/folder/`. */
async function summary(res: Response): Promise<string> {
  const body = (await res.json().catch(() => ({}))) as { error_summary?: string };
  return String(body.error_summary ?? "");
}

export class DropboxProvider implements CloudExportProvider {
  readonly id = "dropbox" as const;
  private accessToken: string | null = null;

  constructor(
    private readonly deps: HttpDeps,
    private readonly session: ProviderSession,
  ) {}

  async refresh(): Promise<void> {
    const body = await tokenRequest(this.deps, {
      grant_type: "refresh_token",
      refresh_token: this.session.refreshToken,
      client_id: this.session.clientId,
    });
    this.accessToken = body.access_token;
  }

  private async call(url: string, init: RequestInit): Promise<Response> {
    if (!this.accessToken) await this.refresh();
    const send = () =>
      requestWithRetry(this.deps, url, {
        ...init,
        headers: { ...(init.headers as Record<string, string>), authorization: `Bearer ${this.accessToken}` },
      });
    let res = await send();
    if (res.status === 401) {
      await res.arrayBuffer().catch(() => undefined);
      await this.refresh();
      res = await send();
    }
    return res;
  }

  private rpc(endpoint: string, arg: unknown): Promise<Response> {
    return this.call(`${DROPBOX_API}${endpoint}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(arg),
    });
  }

  private async fail(res: Response): Promise<never> {
    const tag = res.status === 409 ? await summary(res) : "";
    if (tag.includes("insufficient_space")) throw new CloudExportError("quota-exceeded", res.status);
    if (tag.includes("malformed_path") || tag.includes("disallowed_name")) throw new CloudExportError("folder-invalid", res.status);
    if (res.status === 409) throw new CloudExportError("bad-request", res.status);
    throw new CloudExportError(codeForStatus(res.status), res.status);
  }

  async ensureFolder(path: string): Promise<FolderRef> {
    const folder = toPath(path);
    const res = await this.rpc("/files/create_folder_v2", { path: folder, autorename: false });
    if (res.ok) {
      await res.arrayBuffer().catch(() => undefined);
      return { id: folder };
    }
    if (res.status === 409) {
      const tag = await summary(res);
      if (tag.startsWith("path/conflict/folder")) return { id: folder };
      if (tag.startsWith("path/conflict")) throw new CloudExportError("folder-invalid", 409);
      if (tag.includes("insufficient_space")) throw new CloudExportError("quota-exceeded", 409);
      throw new CloudExportError("folder-invalid", 409);
    }
    return this.fail(res);
  }

  async upload(folder: FolderRef, name: string, bytes: Uint8Array): Promise<UploadedItem> {
    if (bytes.byteLength === 0) throw new CloudExportError("bad-request");
    const res = await this.call(`${DROPBOX_CONTENT}/files/upload`, {
      method: "POST",
      headers: {
        "content-type": "application/octet-stream",
        "dropbox-api-arg": headerJson({ path: `${folder.id}/${name}`, mode: "overwrite", mute: true, strict_conflict: false }),
      },
      body: bytes.slice(),
    });
    if (!res.ok) return this.fail(res);
    const item = (await res.json()) as { id?: string; name?: string };
    if (typeof item.id !== "string") throw new CloudExportError("bad-request");
    return { itemId: item.id, name: typeof item.name === "string" ? item.name : name };
  }

  async delete(itemId: string): Promise<"deleted" | "gone"> {
    const res = await this.rpc("/files/delete_v2", { path: itemId });
    if (res.ok) {
      await res.arrayBuffer().catch(() => undefined);
      return "deleted";
    }
    if (res.status === 409 && (await summary(res)).includes("not_found")) return "gone";
    return this.fail(res);
  }

  /** Disconnect: revoke the token at Dropbox (and with it the app's link). */
  async revoke(): Promise<void> {
    try {
      await this.refresh();
      const res = await this.deps.fetch(`${DROPBOX_API}/auth/token/revoke`, { method: "POST", headers: { authorization: `Bearer ${this.accessToken}` } });
      await res.arrayBuffer().catch(() => undefined);
    } catch {
      /* best effort: the grant is forgotten here either way */
    }
  }
}
