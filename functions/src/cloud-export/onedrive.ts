import type { CloudExportScopeMode } from "../_core/cloud-export";
import { CloudExportError, codeForStatus, requestWithRetry, type HttpDeps } from "./http";
import type { CloudExportProvider, FolderRef, ProviderSession, UploadedItem } from "./provider";

/**
 * OneDrive through Microsoft Graph, as a PUBLIC client (no client secret).
 *
 * - Auth: the app runs authorization-code + PKCE in the system browser and
 *   sends the code, its verifier and the redirect URI to the `cloudExport`
 *   callable, which redeems them here ({@link redeemAuthCode}). Only the
 *   refresh token is kept (server-only doc); access tokens live for one run.
 *   Microsoft rotates refresh tokens on use, so every refresh reports the new
 *   one through `onRotate`.
 * - Scopes, delegated and least-privilege: `Files.ReadWrite.AppFolder`
 *   (`appFolder`: only `Apps/<app name>/`) or `Files.ReadWrite` (`folder`:
 *   any path the user typed), plus `offline_access` for the refresh token.
 *   No `User.Read`: nothing here reads the profile.
 * - Upload: always `createUploadSession`, then PUTs of byte ranges that are
 *   multiples of 320 KiB (the last one excepted), WITHOUT the Authorization
 *   header — the upload URL is itself the credential.
 */

export const GRAPH = "https://graph.microsoft.com/v1.0";
/** Graph requires every range but the last to be a multiple of this. */
export const UPLOAD_UNIT = 320 * 1024;
/** 10 units (3.2 MiB): an export is ~1–3 MB, so usually one PUT. */
export const DEFAULT_CHUNK = 10 * UPLOAD_UNIT;

export function tokenEndpoint(tenant: string): string {
  return `https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0/token`;
}

export function scopesFor(mode: CloudExportScopeMode): string {
  return mode === "appFolder" ? "Files.ReadWrite.AppFolder offline_access" : "Files.ReadWrite offline_access";
}

export interface TokenGrant {
  accessToken: string;
  /** Absent when the server did not rotate it. */
  refreshToken?: string;
  expiresAt: number;
}

/** Grant errors that mean the user must connect again. */
const DEAD_GRANT = new Set(["invalid_grant", "interaction_required", "consent_required", "invalid_client", "unauthorized_client"]);

async function tokenRequest(deps: HttpDeps, tenant: string, form: Record<string, string>): Promise<TokenGrant> {
  const res = await requestWithRetry(deps, tokenEndpoint(tenant), {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams(form).toString(),
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    if (typeof body.error === "string" && DEAD_GRANT.has(body.error)) throw new CloudExportError("disconnected", res.status);
    throw new CloudExportError(codeForStatus(res.status), res.status);
  }
  if (typeof body.access_token !== "string") throw new CloudExportError("bad-request");
  return {
    accessToken: body.access_token,
    ...(typeof body.refresh_token === "string" ? { refreshToken: body.refresh_token } : {}),
    expiresAt: deps.now() + (typeof body.expires_in === "number" ? body.expires_in : 3600) * 1000,
  };
}

export interface CodeRedemption {
  clientId: string;
  tenant: string;
  code: string;
  codeVerifier: string;
  redirectUri: string;
  scopeMode: CloudExportScopeMode;
}

/** Redeem the app's authorization code (PKCE, no secret). */
export async function redeemAuthCode(deps: HttpDeps, r: CodeRedemption): Promise<TokenGrant & { refreshToken: string }> {
  const grant = await tokenRequest(deps, r.tenant, {
    client_id: r.clientId,
    grant_type: "authorization_code",
    code: r.code,
    redirect_uri: r.redirectUri,
    code_verifier: r.codeVerifier,
    scope: scopesFor(r.scopeMode),
  });
  if (!grant.refreshToken) throw new CloudExportError("bad-request");
  return grant as TokenGrant & { refreshToken: string };
}

export function refreshGrant(deps: HttpDeps, s: Pick<ProviderSession, "clientId" | "tenant" | "refreshToken" | "scopeMode">): Promise<TokenGrant> {
  return tokenRequest(deps, s.tenant, {
    client_id: s.clientId,
    grant_type: "refresh_token",
    refresh_token: s.refreshToken,
    scope: scopesFor(s.scopeMode),
  });
}

const encodePath = (path: string) => path.split("/").map(encodeURIComponent).join("/");

export class OneDriveProvider implements CloudExportProvider {
  readonly id = "onedrive" as const;
  private accessToken: string | null = null;

  constructor(
    private readonly deps: HttpDeps,
    private readonly session: ProviderSession,
    private readonly chunkSize: number = DEFAULT_CHUNK,
  ) {
    if (chunkSize <= 0 || chunkSize % UPLOAD_UNIT !== 0) throw new Error("chunkSize must be a multiple of 320 KiB");
  }

  async refresh(): Promise<void> {
    const grant = await refreshGrant(this.deps, this.session);
    this.accessToken = grant.accessToken;
    if (grant.refreshToken && grant.refreshToken !== this.session.refreshToken) {
      this.session.refreshToken = grant.refreshToken;
      this.session.onRotate(grant.refreshToken);
    }
  }

  /** A Graph call with the bearer token; one refresh-and-retry on a 401. */
  private async graph(path: string, init: RequestInit = {}): Promise<Response> {
    if (!this.accessToken) await this.refresh();
    const send = () =>
      requestWithRetry(this.deps, `${GRAPH}${path}`, {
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
    if (!res.ok) throw new CloudExportError(codeForStatus(res.status), res.status);
    return (await res.json()) as T;
  }

  async ensureFolder(path: string): Promise<FolderRef> {
    if (this.session.scopeMode === "appFolder") {
      // Created by Graph on first request; the typed path does not apply.
      const item = await this.json<{ id: string }>(await this.graph("/me/drive/special/approot"));
      return { id: item.id };
    }
    const whole = await this.graph(`/me/drive/root:/${encodePath(path)}`);
    if (whole.ok) return this.asFolder(await whole.json());
    if (whole.status !== 404) throw new CloudExportError(codeForStatus(whole.status), whole.status);
    await whole.arrayBuffer().catch(() => undefined);

    // Walk down, creating each missing segment.
    let parent: string | null = null;
    const segments = path.split("/");
    for (let i = 0; i < segments.length; i++) {
      const prefix = segments.slice(0, i + 1).join("/");
      const got = await this.graph(`/me/drive/root:/${encodePath(prefix)}`);
      if (got.ok) {
        parent = this.asFolder(await got.json()).id;
        continue;
      }
      if (got.status !== 404) throw new CloudExportError(codeForStatus(got.status), got.status);
      await got.arrayBuffer().catch(() => undefined);
      const created = await this.graph(parent ? `/me/drive/items/${encodeURIComponent(parent)}/children` : "/me/drive/root/children", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: segments[i], folder: {}, "@microsoft.graph.conflictBehavior": "fail" }),
      });
      if (created.status === 409) {
        // Created by someone else between the GET and the POST.
        await created.arrayBuffer().catch(() => undefined);
        parent = this.asFolder(await this.json(await this.graph(`/me/drive/root:/${encodePath(prefix)}`))).id;
        continue;
      }
      parent = this.asFolder(await this.json(created)).id;
    }
    if (!parent) throw new CloudExportError("folder-invalid");
    return { id: parent };
  }

  private asFolder(item: unknown): FolderRef {
    const i = item as { id?: unknown; folder?: unknown };
    if (typeof i.id !== "string" || !i.folder) throw new CloudExportError("folder-invalid");
    return { id: i.id };
  }

  async upload(folder: FolderRef, name: string, bytes: Uint8Array): Promise<UploadedItem> {
    const session = await this.json<{ uploadUrl?: string }>(
      await this.graph(`/me/drive/items/${encodeURIComponent(folder.id)}:/${encodeURIComponent(name)}:/createUploadSession`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ item: { "@microsoft.graph.conflictBehavior": "replace" } }),
      }),
    );
    if (!session.uploadUrl) throw new CloudExportError("bad-request");
    const total = bytes.byteLength;
    if (total === 0) throw new CloudExportError("bad-request");
    for (let start = 0; start < total; start += this.chunkSize) {
      const end = Math.min(start + this.chunkSize, total);
      // No Authorization header: the upload URL carries its own credential.
      const res = await requestWithRetry(this.deps, session.uploadUrl, {
        method: "PUT",
        headers: { "content-length": String(end - start), "content-range": `bytes ${start}-${end - 1}/${total}` },
        body: bytes.slice(start, end),
      });
      if (res.status === 202) {
        await res.arrayBuffer().catch(() => undefined);
        if (end >= total) throw new CloudExportError("bad-request");
        continue;
      }
      const item = await this.json<{ id?: string; name?: string }>(res);
      if (typeof item.id !== "string") throw new CloudExportError("bad-request");
      return { itemId: item.id, name: typeof item.name === "string" ? item.name : name };
    }
    throw new CloudExportError("bad-request");
  }

  async delete(itemId: string): Promise<"deleted" | "gone"> {
    const res = await this.graph(`/me/drive/items/${encodeURIComponent(itemId)}`, { method: "DELETE" });
    await res.arrayBuffer().catch(() => undefined);
    if (res.status === 204 || res.ok) return "deleted";
    if (res.status === 404) return "gone";
    throw new CloudExportError(codeForStatus(res.status), res.status);
  }
}
