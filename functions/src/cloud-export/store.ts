import { FieldValue, Timestamp, type Firestore } from "firebase-admin/firestore";
import {
  CLOUD_EXPORT_ERROR_CODES,
  EMPTY_RUN_STATE,
  type CloudExportErrorCode,
  type CloudExportProviderId,
  type CloudExportRunState,
  type CloudExportScopeMode,
  type ExportLedgerEntry,
} from "../_core/cloud-export";

/**
 * Where the scheduled cloud export keeps things, and who can read them.
 *
 * | Path | Who | What |
 * |---|---|---|
 * | `users/{uid}/settings/cloudExport` | owner writes (rules whitelist) | the schedule |
 * | `users/{uid}/integrations/cloudExport` | owner reads, server writes | connected?, last success / failure |
 * | `users/{uid}/private/cloudExport` | server only (catch-all deny) | run state, file ledger, lease |
 * | `cloudExportTokens/{uid}` | server only (catch-all deny) | the refresh token |
 *
 * The token sits in a TOP-LEVEL collection so the hourly tick can list the
 * connected accounts with one plain query — no collection-group index, and no
 * read of every user's `private` docs (which hold Apple refresh tokens). Its
 * erasure is in `gdpr.ts` (`UID_KEYED_SERVER_DOCS`); `private` and
 * `integrations` were already erased and `settings` was added with this.
 */
export const TOKENS_COLLECTION = "cloudExportTokens";
export const settingsPath = (uid: string) => `users/${uid}/settings/cloudExport`;
export const statusPath = (uid: string) => `users/${uid}/integrations/cloudExport`;
export const statePath = (uid: string) => `users/${uid}/private/cloudExport`;
/** Public config, readable by anyone: `{ microsoftClientId, microsoftTenant }`.
 *  A public client's id is not a secret (no secret exists for it). */
export const CONFIG_PATH = "public/cloudExport";

// ─── Token storage ────────────────────────────────────────────────

/**
 * How a refresh token is stored. Today: as is, under Firestore's own at-rest
 * encryption — application-level encryption needs a key, and a key is either
 * Cloud KMS (billed per key version and per operation) or a Secret Manager
 * secret (Ignia is exactly at the 6-version free tier; one more bills). The
 * owner's call, recorded in `docs/cloud-export.md`.
 *
 * The hook: an envelope codec (a KMS-wrapped data key, AES-GCM over the
 * token) implements this, and each stored doc names the codec that sealed it,
 * so a switch needs no migration — old docs open with `none` until their next
 * rotation re-seals them.
 */
export interface TokenCodec {
  readonly id: string;
  seal(plain: string): Promise<string>;
  open(sealed: string): Promise<string>;
}

export const STORE_AS_IS: TokenCodec = {
  id: "none",
  seal: async (s) => s,
  open: async (s) => s,
};

const CODECS: Record<string, TokenCodec> = { [STORE_AS_IS.id]: STORE_AS_IS };
export const activeCodec: TokenCodec = STORE_AS_IS;

export interface StoredGrant {
  uid: string;
  provider: CloudExportProviderId;
  scopeMode: CloudExportScopeMode;
  clientId: string;
  tenant: string;
  refreshToken: string;
}

export async function saveGrant(db: Firestore, g: StoredGrant, connected: boolean): Promise<void> {
  await db.doc(`${TOKENS_COLLECTION}/${g.uid}`).set(
    {
      uid: g.uid,
      provider: g.provider,
      scopeMode: g.scopeMode,
      clientId: g.clientId,
      tenant: g.tenant,
      refreshToken: await activeCodec.seal(g.refreshToken),
      codec: activeCodec.id,
      updatedAt: FieldValue.serverTimestamp(),
      ...(connected ? { connectedAt: FieldValue.serverTimestamp() } : {}),
    },
    { merge: true },
  );
}

export async function readGrant(db: Firestore, uid: string): Promise<StoredGrant | null> {
  const snap = await db.doc(`${TOKENS_COLLECTION}/${uid}`).get();
  const d = snap.data();
  if (!d || typeof d.refreshToken !== "string") return null;
  const codec = CODECS[typeof d.codec === "string" ? d.codec : "none"];
  if (!codec) return null;
  return {
    uid,
    provider: d.provider as CloudExportProviderId,
    scopeMode: d.scopeMode === "appFolder" ? "appFolder" : "folder",
    clientId: String(d.clientId ?? ""),
    tenant: String(d.tenant ?? "common"),
    refreshToken: await codec.open(d.refreshToken),
  };
}

export async function deleteGrant(db: Firestore, uid: string): Promise<void> {
  await db.doc(`${TOKENS_COLLECTION}/${uid}`).delete();
}

// ─── Run state + ledger (server-only) ─────────────────────────────

export interface PrivateState {
  run: CloudExportRunState;
  ledger: ExportLedgerEntry[];
  leaseUntil: number;
  lastManualAt?: number;
}

function toErrorCode(v: unknown): CloudExportErrorCode | undefined {
  return CLOUD_EXPORT_ERROR_CODES.includes(v as CloudExportErrorCode) ? (v as CloudExportErrorCode) : undefined;
}

const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);

export function parsePrivateState(d: Record<string, unknown> | undefined): PrivateState {
  const r = (d?.run ?? {}) as Record<string, unknown>;
  const run: CloudExportRunState = {
    ...EMPTY_RUN_STATE,
    lastSuccessDate: str(r.lastSuccessDate),
    lastSuccessAt: num(r.lastSuccessAt),
    lastFailureDate: str(r.lastFailureDate),
    lastFailureAt: num(r.lastFailureAt),
    lastError: toErrorCode(r.lastError),
    consecutiveFailures: num(r.consecutiveFailures) ?? 0,
    consecutiveFailedDays: num(r.consecutiveFailedDays) ?? 0,
    failureNotified: r.failureNotified === true,
    attemptDate: str(r.attemptDate),
    attempts: num(r.attempts),
  };
  const ledger = Array.isArray(d?.ledger)
    ? (d.ledger as unknown[]).flatMap((e) => {
        const x = e as Record<string, unknown>;
        return typeof x?.itemId === "string" && typeof x.name === "string" && typeof x.dateKey === "string"
          ? [{ itemId: x.itemId, name: x.name, dateKey: x.dateKey, createdAt: num(x.createdAt) ?? 0 }]
          : [];
      })
    : [];
  return { run, ledger, leaseUntil: num(d?.leaseUntil) ?? 0, lastManualAt: num(d?.lastManualAt) };
}

/** Firestore refuses `undefined`; drop those keys. */
function defined<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}

/**
 * Take the per-user lease: one run at a time, whichever of the hourly tick and
 * "Export now" gets there first. Returns the state, or null when a run holds
 * it. A crashed run's lease simply expires.
 */
export async function acquireLease(db: Firestore, uid: string, nowMs: number, ttlMs: number, manual: boolean): Promise<PrivateState | null> {
  const ref = db.doc(statePath(uid));
  return db.runTransaction(async (tx) => {
    const state = parsePrivateState((await tx.get(ref)).data());
    if (state.leaseUntil > nowMs) return null;
    tx.set(ref, { leaseUntil: nowMs + ttlMs, ...(manual ? { lastManualAt: nowMs } : {}) }, { merge: true });
    return state;
  });
}

export async function releaseLease(db: Firestore, uid: string, state: Pick<PrivateState, "run" | "ledger">): Promise<void> {
  await db.doc(statePath(uid)).set({ run: defined(state.run), ledger: state.ledger, leaseUntil: 0 }, { merge: true });
}

// ─── Status (owner-readable) ──────────────────────────────────────

export type Attention = "failing" | "disconnected" | null;

const ts = (ms: number | undefined) => (ms == null ? null : Timestamp.fromMillis(ms));

export async function writeRunStatus(db: Firestore, uid: string, run: CloudExportRunState, attention: Attention): Promise<void> {
  await db.doc(statusPath(uid)).set(
    {
      lastSuccessAt: ts(run.lastSuccessAt),
      lastFailureAt: ts(run.lastFailureAt),
      lastError: run.lastError ?? null,
      consecutiveFailures: run.consecutiveFailures,
      consecutiveFailedDays: run.consecutiveFailedDays,
      attention,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );
}

export async function writeConnection(
  db: Firestore,
  uid: string,
  c: { connected: true; provider: CloudExportProviderId; scopeMode: CloudExportScopeMode } | { connected: false; attention: Attention },
): Promise<void> {
  await db.doc(statusPath(uid)).set(
    c.connected
      ? {
          connected: true,
          provider: c.provider,
          scopeMode: c.scopeMode,
          connectedAt: FieldValue.serverTimestamp(),
          attention: null,
          updatedAt: FieldValue.serverTimestamp(),
        }
      : { connected: false, attention: c.attention, updatedAt: FieldValue.serverTimestamp() },
    { merge: true },
  );
}
