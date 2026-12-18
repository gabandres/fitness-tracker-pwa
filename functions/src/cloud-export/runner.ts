import type { Firestore } from "firebase-admin/firestore";
import {
  addToLedger,
  csvToJsonRows,
  exportFileNames,
  localDateKey,
  markAttempt,
  normalizeCloudExportSettings,
  recordRunOutcome,
  runDue,
  selectRetentionDeletes,
  type CloudExportErrorCode,
  type CloudExportNotice,
  type CloudExportSettings,
  type ExportLedgerEntry,
  type RunOutcome,
} from "../_core/cloud-export";
import { buildCsv, EXPORT_SCHEMA_VERSION } from "../_core/csv-export";
import { EXPORT_COLLECTIONS, EXPORT_FASTS_LIMIT, exportDataFromDocs, type ExportDocs, type RawExportDoc } from "../_core/export-dataset";
import { CloudExportError, errorCodeOf, realHttp, type HttpDeps } from "./http";
import { OneDriveProvider } from "./onedrive";
import { DropboxProvider } from "./dropbox";
import { googleClientForProject } from "./google-client";
import { GoogleDriveProvider } from "./googledrive";
import type { CloudExportProvider, ProviderSession } from "./provider";
import { sendNotice } from "./notify";
import {
  TOKENS_COLLECTION,
  acquireLease,
  deleteGrant,
  parsePrivateState,
  readGrant,
  releaseLease,
  saveGrant,
  settingsPath,
  statePath,
  writeConnection,
  writeRunStatus,
  type StoredGrant,
} from "./store";

/**
 * The server-side run: read the account, build the CSV, upload, prune.
 *
 * **Off unless this is true**: the hourly task returns at once and the
 * callable refuses. On since 2026-12-14 (Azure app "Ignia Export" registered,
 * `public/cloudExport` written); the app's `FEATURES.cloudExport` decides who
 * sees the screen.
 */
export const CLOUD_EXPORT_ENABLED = true;

/** One run's lease; longer than any real run, short enough to recover from a crash. */
export const LEASE_MS = 5 * 60_000;
/** The hourly dispatcher's budget is 540 s; stop STARTING runs after this. */
export const TICK_BUDGET_MS = 360_000;

export interface RunnerDeps {
  http: HttpDeps;
  /** Swapped in tests; the real one builds a provider from the stored grant. */
  providerFor: (grant: StoredGrant, session: ProviderSession) => CloudExportProvider;
  notify: (uid: string, notice: CloudExportNotice) => Promise<unknown>;
}

/** The provider a stored grant belongs to, over the given network seam. */
export function createProvider(http: HttpDeps, grant: StoredGrant, session: ProviderSession): CloudExportProvider {
  if (grant.provider === "onedrive") return new OneDriveProvider(http, session);
  if (grant.provider === "googleDrive") return new GoogleDriveProvider(http, session, googleClientForProject);
  return new DropboxProvider(http, session);
}

export function defaultDeps(db: Firestore): RunnerDeps {
  return {
    http: realHttp,
    providerFor: (grant, session) => createProvider(realHttp, grant, session),
    notify: (uid, notice) => sendNotice(db, realHttp, uid, notice),
  };
}

/**
 * `buildCsv` reads local-time getters (`dayKeyAt`), and a Cloud Function runs
 * in UTC — so a meal logged at 21:00 in Puerto Rico would be dated tomorrow.
 * Run it with the process zone set to the account's. `buildCsv` is
 * synchronous, so nothing else runs while the zone is switched.
 */
export function inTimeZone<T>(timeZone: string, fn: () => T): T {
  const before = process.env.TZ;
  process.env.TZ = timeZone;
  try {
    return fn();
  } finally {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  }
}

/** Every dataset the app's export reads, with the app's own query shapes. */
export async function readExportDocs(db: Firestore, uid: string): Promise<ExportDocs> {
  const col = (name: string) => db.collection(`users/${uid}/${name}`);
  const raw = (snap: FirebaseFirestore.QuerySnapshot): RawExportDoc[] => snap.docs.map((d) => ({ id: d.id, data: d.data() }));
  const all = (name: string) => col(name).get().then(raw);
  const byTime = (name: string) => col(name).orderBy("timestamp", "asc").get().then(raw);
  const [logs, measurements, dailyWeights, dailyWater, dailySleep, workoutSessions, fasts, templates, exercises, dailyTargets, templateDrafts, dailyHunger, dailyLogged, dailyActivity] =
    await Promise.all([
      byTime(EXPORT_COLLECTIONS.logs),
      byTime(EXPORT_COLLECTIONS.measurements),
      all(EXPORT_COLLECTIONS.dailyWeights),
      all(EXPORT_COLLECTIONS.dailyWater),
      all(EXPORT_COLLECTIONS.dailySleep),
      byTime(EXPORT_COLLECTIONS.workoutSessions),
      col(EXPORT_COLLECTIONS.fasts).orderBy("endedAt", "desc").limit(EXPORT_FASTS_LIMIT).get().then(raw),
      all(EXPORT_COLLECTIONS.templates),
      all(EXPORT_COLLECTIONS.exercises),
      all(EXPORT_COLLECTIONS.dailyTargets),
      // As in the app: a failed drafts read exports blank program versions.
      all(EXPORT_COLLECTIONS.templateDrafts).catch(() => []),
      all(EXPORT_COLLECTIONS.dailyHunger),
      all(EXPORT_COLLECTIONS.dailyLogged),
      all(EXPORT_COLLECTIONS.dailyActivity),
    ]);
  return { logs, measurements, dailyWeights, dailyWater, dailySleep, workoutSessions, fasts, templates, exercises, dailyTargets, templateDrafts, dailyHunger, dailyLogged, dailyActivity };
}

/** The account's CSV (with BOM, like the app's) and, optionally, its JSON twin. */
export async function buildAccountExport(db: Firestore, uid: string, timeZone: string, now: Date, jsonTwin: boolean): Promise<{ csv: string; json: string | null }> {
  const [docs, profile] = await Promise.all([readExportDocs(db, uid), db.doc(`users/${uid}`).get()]);
  const p = profile.data() ?? {};
  const data = exportDataFromDocs(docs, { travelPeriods: p.travelPeriods, unitSystem: p.unitSystem === "metric" ? "metric" : "us" }, now);
  const csv = "﻿" + inTimeZone(timeZone, () => buildCsv(data));
  const json = jsonTwin ? JSON.stringify({ exportSchemaVersion: EXPORT_SCHEMA_VERSION, rows: csvToJsonRows(csv) }) : null;
  return { csv, json };
}

export async function readSettings(db: Firestore, uid: string): Promise<CloudExportSettings> {
  return normalizeCloudExportSettings((await db.doc(settingsPath(uid)).get()).data(), "UTC");
}

/**
 * Upload today's files and prune the old ones. Returns the new ledger.
 * Retention failures do not fail the run: a file that could not be deleted
 * stays in the ledger and is tried again next time.
 */
export async function uploadAndPrune(
  provider: CloudExportProvider,
  settings: CloudExportSettings,
  dateKey: string,
  files: { csv: string; json: string | null },
  ledger: ExportLedgerEntry[],
  nowMs: number,
): Promise<ExportLedgerEntry[]> {
  const names = exportFileNames(dateKey, settings.jsonTwin);
  const encoder = new TextEncoder();
  const folder = await provider.ensureFolder(settings.folderPath);
  const csvBytes = encoder.encode(files.csv);
  let next = ledger;
  const record = (itemId: string, name: string) => {
    next = addToLedger(next, { itemId, name, dateKey, createdAt: nowMs });
  };
  const dated = await provider.upload(folder, names.dated, csvBytes);
  record(dated.itemId, names.dated);
  const latest = await provider.upload(folder, names.latest, csvBytes);
  record(latest.itemId, names.latest);
  if (names.json && files.json != null) {
    const json = await provider.upload(folder, names.json, encoder.encode(files.json));
    record(json.itemId, names.json);
  }
  for (const entry of selectRetentionDeletes(next, settings.keep)) {
    try {
      await provider.delete(entry.itemId);
      next = next.filter((e) => e.itemId !== entry.itemId);
    } catch (e) {
      console.warn(`cloudExport: retention delete failed (${errorCodeOf(e)})`);
    }
  }
  return next;
}

export type RunResult =
  | { ran: false; reason: "busy" | "not-due" | "not-connected" }
  | { ran: true; outcome: RunOutcome; dateKey: string };

/**
 * One account, one run — the path both the hourly tick (`scheduled`) and
 * "Export now" (`manual`) take. A scheduled run re-checks `runDue` under the
 * lease, so two overlapping ticks cannot both run one date.
 */
export async function runForUser(db: Firestore, uid: string, deps: RunnerDeps, trigger: "scheduled" | "manual", now: Date = new Date()): Promise<RunResult> {
  const settings = await readSettings(db, uid);
  const lease = await acquireLease(db, uid, now.getTime(), LEASE_MS, trigger === "manual");
  if (!lease) return { ran: false, reason: "busy" };
  let run = lease.run;
  let ledger = lease.ledger;
  const dateKey = localDateKey(now, settings.timeZone);
  try {
    if (trigger === "scheduled") {
      if (!runDue(now, settings, run).due) return { ran: false, reason: "not-due" };
      run = markAttempt(run, dateKey);
    }
    const grant = await readGrant(db, uid);
    if (!grant) return { ran: false, reason: "not-connected" };

    let rotated: string | null = null;
    const session: ProviderSession = {
      refreshToken: grant.refreshToken,
      scopeMode: grant.scopeMode,
      clientId: grant.clientId,
      tenant: grant.tenant,
      onRotate: (t) => {
        rotated = t;
      },
    };
    let code: CloudExportErrorCode | null = null;
    try {
      const provider = deps.providerFor(grant, session);
      await provider.refresh();
      const files = await buildAccountExport(db, uid, settings.timeZone, now, settings.jsonTwin);
      ledger = await uploadAndPrune(provider, settings, dateKey, files, ledger, now.getTime());
    } catch (e) {
      code = errorCodeOf(e);
      if (!(e instanceof CloudExportError)) console.error(`cloudExport: run failed (internal: ${e instanceof Error ? e.name : "unknown"})`);
    }
    // Microsoft rotates refresh tokens: keep the newest even when the run failed later.
    if (rotated && code !== "disconnected") await saveGrant(db, { ...grant, refreshToken: rotated }, false);

    const outcome: RunOutcome = code ? { ok: false, code } : { ok: true };
    const folded = recordRunOutcome(run, outcome, dateKey, now.getTime());
    run = folded.state;
    if (code === "disconnected") {
      // The grant is dead: drop it, so the tick stops finding this account.
      await deleteGrant(db, uid);
      await writeConnection(db, uid, { connected: false, attention: "disconnected" });
    }
    await writeRunStatus(db, uid, run, code === "disconnected" ? "disconnected" : run.failureNotified && code ? "failing" : null);
    if (folded.notice) await deps.notify(uid, folded.notice).catch(() => undefined);
    console.log(`cloudExport: ${trigger} run ${code ? `failed (${code})` : "ok"}`);
    return { ran: true, outcome, dateKey };
  } finally {
    await releaseLease(db, uid, { run, ledger });
  }
}

/** The hourly dispatcher's task: every connected account whose run is due. */
export async function runCloudExportTick(db: Firestore, deps: RunnerDeps = defaultDeps(db), now: () => Date = () => new Date()): Promise<void> {
  if (!CLOUD_EXPORT_ENABLED) return;
  const started = Date.now();
  // Ids only: the token field is not read for accounts that are not due.
  const connected = await db.collection(TOKENS_COLLECTION).select().get();
  for (const doc of connected.docs) {
    if (Date.now() - started > TICK_BUDGET_MS) break; // the rest run next hour
    const uid = doc.id;
    const settings = await readSettings(db, uid);
    if (!settings.enabled) continue;
    // Checked once without the lease so a not-due hour costs two reads and no
    // write; `runForUser` checks again under it.
    const state = parsePrivateState((await db.doc(statePath(uid)).get()).data());
    if (!runDue(now(), settings, state.run).due) continue;
    await runForUser(db, uid, deps, "scheduled", now()).catch((e) => console.error(`cloudExport: tick run threw (${errorCodeOf(e)})`));
  }
}
