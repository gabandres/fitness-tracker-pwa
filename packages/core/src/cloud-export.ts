/**
 * Scheduled cloud export — the pure half (`docs/cloud-export.md`).
 *
 * The server's hourly dispatcher (`functions/src/hourly-tasks.ts`) asks each
 * connected account "is today's export due?", runs it, and records the
 * outcome. Every decision in that loop that does not need the network or
 * Firestore lives here, so it is tested once and the server, the app's
 * settings screen and the tests cannot disagree about it:
 *
 * - **When**: the user's local time in their own IANA zone, DST included
 *   ({@link zonedInstant}, {@link runDue}, {@link nextRunAt}).
 * - **Once per local date**: a date key, not a timestamp, decides "already
 *   done" — a fall-back day whose 01:30 happens twice still runs once.
 * - **What it writes**: the file names ({@link exportFileNames}).
 * - **What it may delete**: only ledger entries Ignia created that also carry
 *   a dated export name ({@link selectRetentionDeletes}). Never `-latest`,
 *   never an id the ledger does not hold.
 * - **How hard it retries** inside a run ({@link retryDelayMs}).
 * - **When it tells the user**: at exactly two consecutive failed DATES, once
 *   per streak ({@link recordRunOutcome}).
 *
 * Framework-free and dependency-free like the rest of core: `Intl` (ES2022)
 * is the only zone database it touches.
 */

// ─── Settings ─────────────────────────────────────────────────────

/** Storage providers. */
export type CloudExportProviderId = 'onedrive' | 'googleDrive' | 'dropbox';
export const CLOUD_EXPORT_PROVIDERS: readonly CloudExportProviderId[] = ['onedrive', 'googleDrive', 'dropbox'];
/** The providers a user can actually connect today. */
export const CLOUD_EXPORT_AVAILABLE_PROVIDERS: readonly CloudExportProviderId[] = ['onedrive', 'googleDrive', 'dropbox'];

/**
 * How much of the user's drive the grant reaches.
 * - `folder`: `Files.ReadWrite` — any path the user types, created if missing.
 * - `appFolder`: `Files.ReadWrite.AppFolder` — only `Apps/<app name>/`; the
 *   typed path is ignored. Least privilege, at the cost of the location.
 */
export type CloudExportScopeMode = 'folder' | 'appFolder';

/** `users/{uid}/settings/cloudExport` — the only client-written doc of the
 *  feature. `firestore.rules` (`isValidCloudExportSettings`) mirrors these
 *  keys and bounds; change both together. */
export interface CloudExportSettings {
  enabled: boolean;
  provider: CloudExportProviderId;
  /** Folder under the drive root, `/`-separated, no leading/trailing slash. */
  folderPath: string;
  /** Local wall-clock time, `HH:MM` 24-hour. */
  localTime: string;
  /** IANA zone the time is read in (the device's when it was saved). */
  timeZone: string;
  /** Dated files to keep, 1–365. */
  keep: number;
  /** Also write `ignia-export-YYYY-MM-DD.json`. */
  jsonTwin: boolean;
}

export const CLOUD_EXPORT_KEEP_MIN = 1;
export const CLOUD_EXPORT_KEEP_MAX = 365;
export const CLOUD_EXPORT_FOLDER_MAX = 400;

export const CLOUD_EXPORT_DEFAULTS: Omit<CloudExportSettings, 'timeZone'> = {
  enabled: false,
  provider: 'onedrive',
  // Generic for every account; a lifter types their own path (the owner's is
  // `Family/Health/Gabriel/Ignia Exports`, set on his account when he connects).
  folderPath: 'Ignia Exports',
  localTime: '03:00',
  keep: 30,
  jsonTwin: false,
};

/** The keys a client may write — `firestore.rules` holds the same list. */
export const CLOUD_EXPORT_SETTINGS_KEYS = [
  'enabled',
  'provider',
  'folderPath',
  'localTime',
  'timeZone',
  'keep',
  'jsonTwin',
  'updatedAt',
] as const;

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
/** Characters OneDrive refuses in a name (and `\`, which we turn into `/`). */
const ILLEGAL_SEGMENT = /["*:<>?|\u0000-\u001f]/;

export function isValidLocalTime(v: unknown): v is string {
  return typeof v === 'string' && TIME_RE.test(v);
}

export function isValidTimeZone(v: unknown): v is string {
  if (typeof v !== 'string' || v.length === 0 || v.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: v });
    return true;
  } catch {
    return false;
  }
}

/**
 * A typed folder path in its stored form, or `null` when OneDrive could not
 * hold it. Backslashes become slashes, empty segments and outer slashes go,
 * each segment is trimmed. `.`/`..`, illegal characters, a segment ending in
 * a dot, and anything past {@link CLOUD_EXPORT_FOLDER_MAX} are refused rather
 * than "fixed" — a path silently different from the one typed is a file the
 * user cannot find.
 */
export function normalizeFolderPath(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const segments = raw
    .replace(/\\/g, '/')
    .split('/')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  if (segments.length === 0) return null;
  for (const s of segments) {
    if (s === '.' || s === '..' || s.endsWith('.') || ILLEGAL_SEGMENT.test(s)) return null;
  }
  const out = segments.join('/');
  return out.length <= CLOUD_EXPORT_FOLDER_MAX ? out : null;
}

export function clampKeep(v: unknown): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : CLOUD_EXPORT_DEFAULTS.keep;
  return Math.min(CLOUD_EXPORT_KEEP_MAX, Math.max(CLOUD_EXPORT_KEEP_MIN, n));
}

/** A stored (or absent) settings doc as a complete, valid settings value.
 *  Every bad field falls back to its default on its own. */
export function normalizeCloudExportSettings(raw: unknown, fallbackTimeZone: string): CloudExportSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const provider = CLOUD_EXPORT_PROVIDERS.includes(r['provider'] as CloudExportProviderId)
    ? (r['provider'] as CloudExportProviderId)
    : CLOUD_EXPORT_DEFAULTS.provider;
  return {
    enabled: r['enabled'] === true,
    provider,
    folderPath: normalizeFolderPath(r['folderPath']) ?? CLOUD_EXPORT_DEFAULTS.folderPath,
    localTime: isValidLocalTime(r['localTime']) ? r['localTime'] : CLOUD_EXPORT_DEFAULTS.localTime,
    timeZone: isValidTimeZone(r['timeZone']) ? r['timeZone'] : isValidTimeZone(fallbackTimeZone) ? fallbackTimeZone : 'UTC',
    keep: clampKeep(r['keep']),
    jsonTwin: r['jsonTwin'] === true,
  };
}

// ─── Time zones ───────────────────────────────────────────────────

interface WallClock {
  y: number;
  mo: number;
  d: number;
  h: number;
  mi: number;
}

const formatters = new Map<string, Intl.DateTimeFormat>();
function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatters.set(timeZone, f);
  }
  return f;
}

function wallClockAt(ms: number, timeZone: string): WallClock & { s: number } {
  const parts: Record<string, number> = {};
  for (const p of formatterFor(timeZone).formatToParts(new Date(ms))) {
    if (p.type !== 'literal') parts[p.type] = Number(p.value);
  }
  return { y: parts['year'], mo: parts['month'], d: parts['day'], h: parts['hour'] % 24, mi: parts['minute'], s: parts['second'] };
}

/** The zone's UTC offset at `ms`, in ms (east positive). */
function offsetAt(ms: number, timeZone: string): number {
  const w = wallClockAt(ms, timeZone);
  const asUtc = Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi, w.s);
  return asUtc - Math.floor(ms / 1000) * 1000;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** The calendar date (`YYYY-MM-DD`) at `at` in `timeZone`. */
export function localDateKey(at: Date | number, timeZone: string): string {
  const w = wallClockAt(typeof at === 'number' ? at : at.getTime(), timeZone);
  return `${w.y}-${pad(w.mo)}-${pad(w.d)}`;
}

/** `dateKey` plus `days` calendar days. */
export function addDaysToKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/**
 * The instant at which `dateKey` reads `localTime` on a wall clock in
 * `timeZone`. Disambiguation follows Temporal's `'compatible'`:
 * - a time that happens TWICE (fall-back) is the EARLIER one;
 * - a time that never happens (spring-forward gap) is read with the offset in
 *   force before the gap, so 02:30 on 2026-03-08 in New York is 03:30 EDT —
 *   the run is late by the hour the clock skipped, never skipped itself.
 */
export function zonedInstant(dateKey: string, localTime: string, timeZone: string): Date {
  const [y, mo, d] = dateKey.split('-').map(Number);
  const [h, mi] = localTime.split(':').map(Number);
  const wall = Date.UTC(y, mo - 1, d, h, mi);
  const DAY = 86_400_000;
  const before = offsetAt(wall - DAY, timeZone);
  const after = offsetAt(wall + DAY, timeZone);
  const matches = (t: number) => {
    const w = wallClockAt(t, timeZone);
    return w.y === y && w.mo === mo && w.d === d && w.h === h && w.mi === mi;
  };
  const candidates = [...new Set([wall - before, wall - after])].filter(matches).sort((a, b) => a - b);
  return new Date(candidates.length > 0 ? candidates[0] : wall - before);
}

// ─── Run state and scheduling ─────────────────────────────────────

/** Error codes a run may store. Codes only: a message could carry a path or
 *  a provider's echo of the request, and none of it may reach a log. */
export type CloudExportErrorCode =
  | 'not-connected'
  | 'disconnected'
  | 'not-implemented'
  | 'rate-limited'
  | 'provider-unavailable'
  | 'network'
  | 'forbidden'
  | 'not-found'
  | 'quota-exceeded'
  | 'bad-request'
  | 'folder-invalid'
  | 'internal'
  /** Connect only: the provider granted no refresh token; the grant was
   *  revoked, so connecting again asks afresh. */
  | 'retry'
  /** Connect only: the provider's app registration is missing. */
  | 'not-configured';

export const CLOUD_EXPORT_ERROR_CODES: readonly CloudExportErrorCode[] = [
  'not-connected',
  'disconnected',
  'not-implemented',
  'rate-limited',
  'provider-unavailable',
  'network',
  'forbidden',
  'not-found',
  'quota-exceeded',
  'bad-request',
  'folder-invalid',
  'internal',
  'retry',
  'not-configured',
];

/** Server-only per-user run state (`users/{uid}/private/cloudExport`). Times
 *  are epoch ms so the pure functions need no Timestamp type. */
export interface CloudExportRunState {
  lastSuccessDate?: string;
  lastSuccessAt?: number;
  lastFailureDate?: string;
  lastFailureAt?: number;
  lastError?: CloudExportErrorCode;
  /** Failed RUNS since the last success (one run = all its retries). */
  consecutiveFailures: number;
  /** Failed local DATES since the last success — what the notice counts. */
  consecutiveFailedDays: number;
  /** The current failure streak has been announced. */
  failureNotified?: boolean;
  /** Runs started on {@link attemptDate} (scheduled ones only). */
  attemptDate?: string;
  attempts?: number;
}

export const EMPTY_RUN_STATE: CloudExportRunState = { consecutiveFailures: 0, consecutiveFailedDays: 0 };

/** Two consecutive failed dates, then one notice — never one per retry. */
export const FAILURE_NOTICE_DAYS = 2;
/** Scheduled runs per local date. The hourly tick retries a failed date on
 *  the next tick; this stops a broken provider being called all day. */
export const MAX_SCHEDULED_RUNS_PER_DATE = 6;

export interface DueCheck {
  due: boolean;
  /** The local date the run belongs to. */
  dateKey: string;
  /** Today's scheduled instant. */
  at: Date;
}

/**
 * Is a scheduled run due at `now`? Enabled, today's local time has passed,
 * today (or a later date, after a zone change westward) has no success yet,
 * and today's attempts are under the cap.
 */
export function runDue(now: Date, settings: CloudExportSettings, state: CloudExportRunState): DueCheck {
  const dateKey = localDateKey(now, settings.timeZone);
  const at = zonedInstant(dateKey, settings.localTime, settings.timeZone);
  const doneToday = state.lastSuccessDate != null && state.lastSuccessDate >= dateKey;
  const attemptsToday = state.attemptDate === dateKey ? state.attempts ?? 0 : 0;
  const due =
    settings.enabled &&
    now.getTime() >= at.getTime() &&
    !doneToday &&
    attemptsToday < MAX_SCHEDULED_RUNS_PER_DATE;
  return { due, dateKey, at };
}

/** When the next scheduled run becomes due: `now` itself when it already is,
 *  `null` when the export is off. */
export function nextRunAt(now: Date, settings: CloudExportSettings, state: CloudExportRunState): Date | null {
  if (!settings.enabled) return null;
  const check = runDue(now, settings, state);
  if (check.due) return now;
  if (now.getTime() < check.at.getTime()) return check.at;
  return zonedInstant(addDaysToKey(check.dateKey, 1), settings.localTime, settings.timeZone);
}

/** Count a scheduled run as started (before it runs, so a crash still counts). */
export function markAttempt(state: CloudExportRunState, dateKey: string): CloudExportRunState {
  const attempts = state.attemptDate === dateKey ? (state.attempts ?? 0) + 1 : 1;
  return { ...state, attemptDate: dateKey, attempts };
}

export type RunOutcome = { ok: true } | { ok: false; code: CloudExportErrorCode };
export type CloudExportNotice = 'failure-streak' | 'disconnected';

/**
 * Fold one run's outcome into the state, and say whether to notify.
 *
 * - Success resets both counters and re-arms the streak notice.
 * - A failure on a date not failed before adds one failed DAY; a retry on the
 *   same date adds a failed run but no day.
 * - `failure-streak` fires once, on the failure that makes the failed-day count
 *   reach {@link FAILURE_NOTICE_DAYS}.
 * - `disconnected` (the grant is gone) fires once; the caller latches it on
 *   the status doc and clears the latch on reconnect.
 */
export function recordRunOutcome(
  state: CloudExportRunState,
  outcome: RunOutcome,
  dateKey: string,
  nowMs: number,
): { state: CloudExportRunState; notice: CloudExportNotice | null } {
  if (outcome.ok) {
    return {
      state: {
        ...state,
        lastSuccessDate: state.lastSuccessDate && state.lastSuccessDate > dateKey ? state.lastSuccessDate : dateKey,
        lastSuccessAt: nowMs,
        consecutiveFailures: 0,
        consecutiveFailedDays: 0,
        failureNotified: false,
      },
      notice: null,
    };
  }
  const newDay = state.lastFailureDate !== dateKey;
  const consecutiveFailedDays = state.consecutiveFailedDays + (newDay ? 1 : 0);
  const next: CloudExportRunState = {
    ...state,
    lastFailureDate: dateKey,
    lastFailureAt: nowMs,
    lastError: outcome.code,
    consecutiveFailures: state.consecutiveFailures + 1,
    consecutiveFailedDays,
  };
  if (outcome.code === 'disconnected') return { state: next, notice: 'disconnected' };
  if (consecutiveFailedDays >= FAILURE_NOTICE_DAYS && !state.failureNotified) {
    return { state: { ...next, failureNotified: true }, notice: 'failure-streak' };
  }
  return { state: next, notice: null };
}

// ─── Retries ──────────────────────────────────────────────────────

/** Waits before retry 1, 2, 3 of one request (4 tries in all). */
export const RETRY_DELAYS_MS: readonly number[] = [1_000, 4_000, 16_000];
/** A Retry-After longer than this is not waited out inside a run: the run
 *  fails `rate-limited` and the next hourly tick tries again. */
export const MAX_RETRY_AFTER_MS = 60_000;

export function isRetryableStatus(status: number): boolean {
  return status === 429 || (status >= 500 && status <= 599);
}

/** A `Retry-After` header (seconds or an HTTP date) in ms, or null. */
export function parseRetryAfter(header: string | null | undefined, nowMs: number): number | null {
  if (header == null) return null;
  const v = header.trim();
  if (/^\d+$/.test(v)) return Number(v) * 1000;
  const at = Date.parse(v);
  return Number.isNaN(at) ? null : Math.max(0, at - nowMs);
}

/**
 * How long to wait before retry number `retryIndex` (0-based), or `null` to
 * stop. A server's Retry-After wins over the schedule when it is present and
 * not longer than {@link MAX_RETRY_AFTER_MS}; longer than that, stop.
 */
export function retryDelayMs(retryIndex: number, retryAfterHeader?: string | null, nowMs = 0): number | null {
  if (retryIndex >= RETRY_DELAYS_MS.length) return null;
  const hinted = parseRetryAfter(retryAfterHeader, nowMs);
  if (hinted != null) return hinted <= MAX_RETRY_AFTER_MS ? hinted : null;
  return RETRY_DELAYS_MS[retryIndex];
}

// ─── Files and retention ──────────────────────────────────────────

export const EXPORT_LATEST_NAME = 'ignia-export-latest.csv';
/** A dated export Ignia writes. `-latest` deliberately does not match. */
export const DATED_EXPORT_NAME = /^ignia-export-(\d{4}-\d{2}-\d{2})\.(csv|json)$/;

export interface ExportFileNames {
  dated: string;
  latest: string;
  json: string | null;
}

export function exportFileNames(dateKey: string, jsonTwin: boolean): ExportFileNames {
  return {
    dated: `ignia-export-${dateKey}.csv`,
    latest: EXPORT_LATEST_NAME,
    json: jsonTwin ? `ignia-export-${dateKey}.json` : null,
  };
}

/** One file Ignia uploaded, by the provider's id. The ledger is the ONLY
 *  thing retention may delete from. */
export interface ExportLedgerEntry {
  itemId: string;
  name: string;
  dateKey: string;
  createdAt: number;
}

/** Add (or refresh) an entry; one entry per item id. */
export function addToLedger(ledger: readonly ExportLedgerEntry[], entry: ExportLedgerEntry): ExportLedgerEntry[] {
  return [...ledger.filter((e) => e.itemId !== entry.itemId), entry];
}

/**
 * The ledger entries to delete so that `keep` dated exports (by local date)
 * remain. Only entries whose name is a dated export AND whose date matches
 * that name are candidates; `-latest`, renamed or odd entries are kept
 * forever rather than guessed at. The provider is never listed: an id Ignia
 * did not record is not Ignia's to delete.
 */
export function selectRetentionDeletes(ledger: readonly ExportLedgerEntry[], keep: number): ExportLedgerEntry[] {
  const n = clampKeep(keep);
  const eligible = ledger.filter((e) => {
    const m = DATED_EXPORT_NAME.exec(e.name);
    return typeof e.itemId === 'string' && e.itemId.length > 0 && m != null && m[1] === e.dateKey;
  });
  const dates = [...new Set(eligible.map((e) => e.dateKey))].sort().reverse();
  const kept = new Set(dates.slice(0, n));
  return eligible.filter((e) => !kept.has(e.dateKey));
}

// ─── The JSON twin ────────────────────────────────────────────────

/** RFC 4180 records of a CSV `buildCsv` wrote (BOM, quotes, CRLF tolerated). */
export function parseCsvRecords(csv: string): string[][] {
  const text = csv.charCodeAt(0) === 0xfeff ? csv.slice(1) : csv;
  const records: string[][] = [];
  let field = '';
  let record: string[] = [];
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      record.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      record.push(field);
      records.push(record);
      record = [];
      field = '';
    } else field += c;
  }
  if (field.length > 0 || record.length > 0) {
    record.push(field);
    records.push(record);
  }
  return records;
}

/** The CSV's rows as objects (empty columns left out), for the JSON twin. */
export function csvToJsonRows(csv: string): Record<string, string>[] {
  const [header, ...rows] = parseCsvRecords(csv);
  if (!header) return [];
  return rows.map((r) => {
    const o: Record<string, string> = {};
    header.forEach((col, i) => {
      if (r[i] != null && r[i] !== '') o[col] = r[i];
    });
    return o;
  });
}

// ─── What the app shows ───────────────────────────────────────────

/** `users/{uid}/integrations/cloudExport` — server-written, owner-readable.
 *  Times are epoch ms on the wire of this type; the doc stores Timestamps. */
export interface CloudExportStatusView {
  connected: boolean;
  provider?: CloudExportProviderId;
  scopeMode?: CloudExportScopeMode;
  lastSuccessAt?: number;
  lastFailureAt?: number;
  lastError?: CloudExportErrorCode;
  consecutiveFailedDays?: number;
  /** Something the user must act on. */
  attention?: 'failing' | 'disconnected' | null;
}

/** The most recent failure, if it is newer than the most recent success. */
export function currentFailure(status: Pick<CloudExportStatusView, 'lastSuccessAt' | 'lastFailureAt' | 'lastError'>): CloudExportErrorCode | null {
  if (status.lastFailureAt == null || !status.lastError) return null;
  if (status.lastSuccessAt != null && status.lastSuccessAt >= status.lastFailureAt) return null;
  return status.lastError;
}
