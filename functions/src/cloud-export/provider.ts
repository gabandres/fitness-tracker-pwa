import type { CloudExportProviderId, CloudExportScopeMode } from "../_core/cloud-export";

/** A folder the provider resolved or created. */
export interface FolderRef {
  id: string;
}

/** A file the provider stored. `itemId` is what the retention ledger keeps. */
export interface UploadedItem {
  itemId: string;
  name: string;
}

/**
 * One storage provider. The runner only ever calls these four; nothing in it
 * knows which service is behind them.
 *
 * - `refresh` trades the stored refresh token for an access token. A provider
 *   that rotates refresh tokens reports the new one through the session's
 *   `onRotate`, and a revoked grant throws `disconnected`.
 * - `ensureFolder` resolves the folder, creating what is missing.
 * - `upload` writes (or overwrites) one file in it — chunked where the
 *   provider needs it.
 * - `delete` removes one item BY ID. There is deliberately no list or
 *   delete-by-name: retention deletes only ids its own ledger recorded.
 */
export interface CloudExportProvider {
  readonly id: CloudExportProviderId;
  refresh(): Promise<void>;
  ensureFolder(path: string): Promise<FolderRef>;
  upload(folder: FolderRef, name: string, bytes: Uint8Array): Promise<UploadedItem>;
  /** `gone` = the item was already deleted (by the user); not an error. */
  delete(itemId: string): Promise<"deleted" | "gone">;
  /** End the grant at the provider (disconnect, account deletion). Throws when
   *  the provider did not confirm it; both callers carry on regardless. Absent
   *  where the provider has no per-app revoke (Microsoft). */
  revoke?(): Promise<void>;
}

/** What a provider needs to act for one user. */
export interface ProviderSession {
  refreshToken: string;
  scopeMode: CloudExportScopeMode;
  /** The app registration the grant was issued to (Microsoft client id,
   *  Google web client id, Dropbox app key). */
  clientId: string;
  tenant: string;
  /** Called with a newly issued refresh token, to be stored. */
  onRotate: (refreshToken: string) => void;
}
