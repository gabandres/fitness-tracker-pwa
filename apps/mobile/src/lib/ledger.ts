import {
  Timestamp,
  collection,
  deleteDoc as fsDeleteDoc,
  deleteField,
  doc,
  documentId,
  getCountFromServer,
  getDoc,
  getDocs,
  increment as fsIncrement,
  limit,
  serverTimestamp,
  onSnapshot,
  orderBy,
  query,
  setDoc as fsSetDoc,
  updateDoc as fsUpdateDoc,
  where,
  writeBatch as fsWriteBatch,
} from 'firebase/firestore';
import type {
  DocumentReference,
  QueryDocumentSnapshot,
  QuerySnapshot,
  SetOptions,
  WriteBatch,
} from 'firebase/firestore';
import { addBreadcrumb } from './sentry';
import { isOffline, reportSnapshotMeta } from './connectivity';
import {
  TRAVEL_SCALE_NOTE,
  isTravelDay,
  type TravelPeriod,
  type CustomFood,
  type DailyLog,
  type LogEntry,
  type Measurement,
  type MealPreset,
  type OnboardingV2Submission,
  type TargetMode,
  type Profile,
  type RefineTargetsSubmission,
  type UnitSystem,
  type WeeklyReport,
  type DailyActivity,
  type DocCodec,
  type Fast,
  type GoalDirection,
  isStorableFast,
  type MeasurementInput,
  type UsageCounts,
  type UsagePlatform,
  clampUsageCounts,
  hasUsageCounts,
  usageDocId,
  ACTIVE_ENERGY_MAX_KCAL,
  BATCH_CHUNK,
  STEPS_MAX,
  DISTANCE_MAX_M,
  type ActivitySource,
  clampCutPace,
  clampSleepHours,
  readSleepClock,
  clampWaterFlOz,
  compareLogsOldestFirst,
  MIDNIGHT,
  type DateKey,
  addDays,
  calendarDateKey,
  type DayBoundary,
  dayKeyAt,
  manualNightKeys,
  dayRange,
  sanitizeDayBoundary,
  setDayStartHour as coreSetDayStartHour,
  oldestFirst,
  pruneUndefined as pruneUndefinedCore,
  readActivity,
  readSleepHours,
  readEveningHunger,
  isStorableHunger,
  readDayLogged,
  readSleepSource,
  type SleepEntry,
  readWaterFlOz,
  readWeightLb,
  toCustomFood,
  toCustomFoodDoc,
  toDailyLog,
  toDomainProfile,
  toExerciseDoc,
  toLogDoc,
  toLogPatch,
  toMeasurement,
  toMeasurementDoc,
  toMeasurementPatch,
  toMaintenanceSwitchPatch,
  toOnboardingV2Patch,
  toPresetDoc,
  toSessionDoc,
  toSessionPatch,
  toTemplateDoc,
  toTemplatePatch,
  toWeeklyReport,
  withDefaultMealSlot,
  // The energy seam: a finished workout's marker log is 0 kcal, always
  // (ADR-0026 decision 5). Named rather than inlined so the one crossing point
  // between cardio and a measured target is greppable.
  // Shared workout doc→domain mappers (arch review E). Mobile does NOT
  // normalize cluster groups (the web adapter does), so it uses these directly.
  toWorkoutExercise as toExercise,
  toWorkoutTemplate as toTemplate,
  toWorkoutSession as toSession,
  type DailyTargetRecord,
  type PlannedTargetRecord,
  toDailyTargetRecord,
  type TemplateBody,
  type TemplateDraftDoc,
} from '@macrolog/core';
import { deviceTimeZone } from './device-tz';
import { db } from './firebase';
import type {
  ExercisePatch,
  Exercise,
  ExerciseDraft,
  SessionDraft,
  TemplateDraft,
  TemplateExercise,
  TrainingPhase,
  WorkoutSession,
  WorkoutTemplate,
} from './workout';

// Firestore schema mirrors the PWA exactly (see firestore-ledger.core.ts):
//   users/{uid}                       — profile doc
//   users/{uid}/dailyLogs/{id}        — { calories, timestamp, protein?, … }
//   users/{uid}/dailyWeights/{dateKey} — { weight }
// so both apps read/write the same data and pass the same security rules.

const logsCol = (uid: string) => collection(db, 'users', uid, 'dailyLogs');
const logDoc = (uid: string, id: string) => doc(db, 'users', uid, 'dailyLogs', id);
const weightsCol = (uid: string) => collection(db, 'users', uid, 'dailyWeights');
const weightDoc = (uid: string, dateKey: string) => doc(db, 'users', uid, 'dailyWeights', dateKey);
const presetsCol = (uid: string) => collection(db, 'users', uid, 'presets');
const presetDoc = (uid: string, id: string) => doc(db, 'users', uid, 'presets', id);
const measurementsCol = (uid: string) => collection(db, 'users', uid, 'measurements');
const measurementDoc = (uid: string, id: string) => doc(db, 'users', uid, 'measurements', id);
const reportsCol = (uid: string) => collection(db, 'users', uid, 'reports');
const fastsCol = (uid: string) => collection(db, 'users', uid, 'fasts');
const userDoc = (uid: string) => doc(db, 'users', uid);

type Unsub = () => void;

/**
 * Where a snapshot came from.
 *
 * This app runs Firestore MEMORY-ONLY (RN has no IndexedDB — `offline-cache.ts`
 * explains why), and an offline listener still fires immediately with an EMPTY
 * result carrying `fromCache: true`. That is not an answer, it is the absence of
 * one, and treating it as authoritative did two kinds of damage in
 * `useCachedState`: it latched the "first live write wins" guard, permanently
 * discarding the disk hydration, and then wrote the empty array THROUGH to
 * AsyncStorage, destroying the cache for the next cold start too. Measured on
 * the LG G6 2026-08-23 — Train rendered "No templates yet" for an account with
 * three, offline, with a warm cache.
 */
export interface SnapshotMeta {
  fromCache: boolean;
}

/**
 * Every listener that reports provenance (`SnapshotMeta`) subscribes with
 * `includeMetadataChanges: true` — and must. A consumer that honours
 * provenance (`useCachedState`) DROPS a `fromCache: true` snapshot once it has
 * painted from disk, trusting that the server's answer follows. Without the
 * flag Firestore does not send that answer when it matches what the cache
 * already showed: it is a metadata-only change. So a listener re-opened over a
 * fresh local write delivered the new value once, as cache-only, and never
 * again. Measured 2026-10-04: sleep saved from Today's native sheet (the sheet
 * route blurs Today, so its focus-gated listeners re-open on dismiss) stayed
 * "not logged" until the next cold start, while Firestore held the value. The
 * logs and profile listeners always carried the flag, which is why a diary row
 * never went stale the same way.
 *
 * {@link onChangedData} is the `next` handler those query listeners share: it
 * maps a snapshot only when its DATA changed. The flag above makes every listener fire for events
 * that change nothing a screen shows: a local write is delivered, then delivered
 * again when the server acknowledges it; a re-opened listener answers from cache,
 * then again when the server confirms. Each of those used to rebuild every
 * document into a NEW array, so React re-rendered the whole screen and recomputed
 * everything derived from it — Today has eight channels over a 400-row window, so
 * a refocus or one add cost up to sixteen full renders for one visible change.
 *
 * So an event with no document changes hands back the SAME value it delivered
 * last (a `useState` setter then bails out) — and is skipped outright unless the
 * provenance flipped, because the cache → server flip is the one metadata-only
 * event `useCachedState` exists to hear.
 *
 * ## And an event WITH changes re-converts only what changed (2026-10-21)
 *
 * The de-dupe above stopped the no-op events; a real one still re-mapped every
 * document in the result. One meal added to Today re-ran `toDailyLog` (and the
 * SDK's proto → JS `data()` decode under it, the expensive half) over all 400
 * rows — once per listener on that query, and Today holds three on the logs
 * window alone (`useToday`, `useReminderSync`, `useRecalibration`). The SDK
 * shares one server target between identical queries, so the network cost of
 * that duplication is ~0; the JS conversion is the whole cost, and this is it.
 *
 * So each listener keeps what it already converted, keyed by document id, and
 * `convert`s only the ids `docChanges()` names as added or modified. Output
 * ORDER is read off `snap.docs` — the query's own order — rather than replayed
 * from `newIndex`/`oldIndex`, so a reorder, a doc leaving a `limit` window and
 * one entering it cannot drift. A doc no longer in `snap.docs` is simply not
 * carried into the next map, which is what "removed" means. Unchanged rows keep
 * their object identity, so a structural compare downstream
 * (`useCachedState`'s `sameCacheValue`) short-circuits on `===` per row.
 *
 * Keyed by id, not path: every caller here is a single-collection query, where
 * the id is unique. A collection-group query must not use this as is.
 *
 * What this cannot save is a RE-OPENED listener's first snapshot — a new
 * listener starts with an empty map, so a refocus still converts its window
 * once. The SDK hands out fresh document objects per snapshot and exposes no
 * public version stamp to key a cross-listener memo on; the equality skip in
 * `useCachedState` is what keeps that refocus from re-rendering and
 * re-serializing the screen.
 */
function onChangedData<D, T>(
  convert: (d: QueryDocumentSnapshot) => D,
  assemble: (rows: D[], ids: string[]) => T,
  cb: (value: T, meta: SnapshotMeta) => void,
): (snap: QuerySnapshot) => void {
  let last: { value: T; fromCache: boolean } | undefined;
  let converted = new Map<string, D>();
  return (snap) => {
    const fromCache = snap.metadata.fromCache;
    // Null on the first snapshot: everything is new, and there is nothing to
    // ask `docChanges()` about.
    let changed: Set<string> | null = null;
    if (last) {
      // `docChanges()` without options excludes metadata-only changes.
      const changes = snap.docChanges();
      if (changes.length === 0) {
        if (last.fromCache === fromCache) return;
        last = { value: last.value, fromCache };
        cb(last.value, { fromCache });
        return;
      }
      changed = new Set();
      for (const c of changes) if (c.type !== 'removed') changed.add(c.doc.id);
    }
    const next = new Map<string, D>();
    const rows: D[] = [];
    const ids: string[] = [];
    for (const d of snap.docs) {
      const reuse = changed != null && !changed.has(d.id) && converted.has(d.id);
      const v = reuse ? (converted.get(d.id) as D) : convert(d);
      next.set(d.id, v);
      rows.push(v);
      ids.push(d.id);
    }
    converted = next;
    last = { value: assemble(rows, ids), fromCache };
    cb(last.value, { fromCache });
  };
}

/** {@link onChangedData}'s `assemble` for a list in query order. `rows` is a
 *  fresh array per delivery, so handing it straight back is safe. */
const asList = <D,>(rows: D[]): D[] => rows;

/** {@link onChangedData}'s `assemble` for a `docId → value` map. A `null` /
 *  `undefined` conversion is "this doc carries no usable value" and is left
 *  out, exactly as each reader's hand-written loop used to skip it. */
function asMap<V>(rows: (V | null | undefined)[], ids: string[]): Record<string, V> {
  const out: Record<string, V> = {};
  for (let i = 0; i < rows.length; i++) {
    const v = rows[i];
    if (v != null) out[ids[i]] = v;
  }
  return out;
}

// ─── Naming the write that failed ───────────────────────────────
//
// A Firestore rejection that crosses an async boundary under Hermes arrives
// with **no stack at all**. Sentry IGNIA-MOBILE-4 is three events of
// "FirebaseError: Missing or insufficient permissions." with `stacktrace: null`
// — no collection, no document, no code path — and the account that produced
// them has not been opened since, so there is nothing left to reproduce. The
// error was unidentifiable from telemetry, and would be again.
//
// The document path is the one identifier that survives, and Firestore already
// carries it on the ref. Every write here goes through the three wrappers
// below, which put the path in the message (what Sentry groups on) and leave a
// breadcrumb carrying the error code. Reads are deliberately not wrapped: a
// failed `onSnapshot` reports through its own `onError` callback with the query
// in hand, which is a channel that already works.
//
// The wrappers keep the SDK names, so the ~30 call sites are untouched and a
// new write cannot forget to opt in — the plain names are these.

/** Attach the failing path, once, and record the code. */
function annotateWrite(err: unknown, path: string): void {
  const code = (err as { code?: string } | null)?.code;
  addBreadcrumb(`firestore write failed: ${path}`, code ? { code } : undefined);
  if (err instanceof Error && !err.message.startsWith(`${path}: `)) {
    // Message only — `code` is what callers branch on and must not move.
    err.message = `${path}: ${err.message}`;
  }
}

// `object`, not `Record<string, unknown>`: the shared writers in
// `@macrolog/core/firestore-writers` return typed doc shapes with no index
// signature, and `createDoc` below already takes `object` for that reason.
async function setDoc(ref: DocumentReference, data: object, options?: SetOptions): Promise<void> {
  const payload = data as Record<string, unknown>;
  try {
    await (options ? fsSetDoc(ref, payload, options) : fsSetDoc(ref, payload));
  } catch (err) {
    annotateWrite(err, ref.path);
    throw err;
  }
}

async function updateDoc(ref: DocumentReference, data: object): Promise<void> {
  try {
    await fsUpdateDoc(ref, data as Record<string, unknown>);
  } catch (err) {
    annotateWrite(err, ref.path);
    throw err;
  }
}

async function deleteDoc(ref: DocumentReference): Promise<void> {
  try {
    await fsDeleteDoc(ref);
  } catch (err) {
    annotateWrite(err, ref.path);
    throw err;
  }
}

/** Batches carry many refs, so the annotation names the batch, not a path. */
function writeBatch(database: Parameters<typeof fsWriteBatch>[0]): WriteBatch {
  const batch = fsWriteBatch(database);
  const commit = batch.commit.bind(batch);
  batch.commit = async () => {
    try {
      await commit();
    } catch (err) {
      annotateWrite(err, 'writeBatch');
      throw err;
    }
  };
  return batch;
}

/** The two SDK values the shared writers can't construct themselves, bound to
 *  this edge's Firestore SDK once (see `@macrolog/core/firestore-writers`).
 *  The PWA adapter binds the identical pair against @angular/fire's SDK copy,
 *  which is why both apps emit byte-identical docs. */
const CODEC: DocCodec<Timestamp> = {
  timestamp: (d) => Timestamp.fromDate(d),
  remove: () => deleteField(),
};

/**
 * Create a doc with a client-minted id — the idempotent replacement for
 * `addDoc`.
 *
 * `addDoc` looks like "setDoc with a random id", but it is not: it attaches a
 * `Precondition.exists(false)` to the mutation. When the Write stream drops
 * *after* the server committed but *before* the ack arrives, the SDK replays
 * the same mutation against the same id, the precondition now fails, and the
 * write rejects with `already-exists` — a create the user watched succeed,
 * reported as a failure. `setDoc` carries no precondition, so the replay is a
 * harmless overwrite of identical bytes.
 *
 * Not hypothetical: Sentry IGNIA-MOBILE-6 on Android vc 13, whose breadcrumb
 * immediately before the throw is
 * `WebChannelConnection RPC 'Write' stream … transport errored`. Flaky mobile
 * networks make this the normal case, not the edge one, which is why every
 * create in this file goes through here. The PWA adapter mirrors it
 * (`createWithId` in `firestore-ledger.core.ts`).
 */
async function createDoc(col: ReturnType<typeof collection>, data: object): Promise<string> {
  const ref = doc(col);
  await setDoc(ref, data as Record<string, unknown>);
  return ref.id;
}

/** Live-subscribe to the latest `count` log rows, delivered OLDEST-FIRST
 *  (matches the ledger seam contract). Doc → domain mapping + the oldest-first
 *  reverse are single-sourced in @macrolog/core (shared with the PWA adapter).
 *
 *  This is also the app's **connectivity probe**. `includeMetadataChanges` costs
 *  no reads — metadata-only events are generated locally — and it is what makes
 *  going offline observable at all: without it, a device that loses signal while
 *  no document changes simply stops hearing anything, which is indistinguishable
 *  from a quiet day. See `connectivity.ts` for what is done with the answer. */
export function subscribeRecentLogs(
  uid: string,
  count: number,
  cb: (logs: DailyLog[], meta?: SnapshotMeta) => void,
  onError?: (e: Error) => void,
): Unsub {
  const q = query(logsCol(uid), orderBy('timestamp', 'desc'), limit(count));
  // Re-sorted, not just reversed: Firestore breaks a same-instant tie by doc
  // id, which is random (`compareLogsOldestFirst`).
  const deliver = onChangedData(
    (d) => toDailyLog(d.id, d.data()),
    (rows) => oldestFirst(rows).sort(compareLogsOldestFirst),
    cb,
  );
  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    {
      next: (snap) => {
        // Every event, before the de-dupe: the probe needs the metadata ones.
        reportSnapshotMeta(snap.metadata.fromCache);
        deliver(snap);
      },
      error: (e) => onError?.(e),
    },
  );
}

/** One read of the newest `count` log rows, oldest first — the same window
 *  {@link subscribeRecentLogs} holds open, for a screen that needs Today's
 *  inputs once rather than live (the Redo-setup plan preview). */
export async function getRecentLogs(uid: string, count: number): Promise<DailyLog[]> {
  const snap = await getDocs(query(logsCol(uid), orderBy('timestamp', 'desc'), limit(count)));
  return oldestFirst(snap.docs.map((d) => toDailyLog(d.id, d.data()))).sort(compareLogsOldestFirst);
}

/**
 * Every log row whose DAY (under `boundary`, ADR-0030) falls in
 * `[fromKey, toKey]`, OLDEST FIRST — one bounded `getDocs`, never a listener.
 *
 * What the History calendar reaches for when the viewed month lies behind the
 * 400-row window (`history-paging.ts`, UX_AUDIT S18-13). A month is the unit
 * because it is what the screen shows; a range query on `timestamp` needs only
 * the single-field index Firestore builds on its own, and `firestore.rules`
 * gates `dailyLogs` on owner read with no query constraint.
 *
 * `maxRows` is a ceiling, not a page size: a 7-meals-a-day logger fills a
 * month in ~220 rows, so the default is never reached by a real account and
 * exists so a pathological one cannot pull an unbounded read.
 */
export async function getLogsForRange(
  uid: string,
  fromKey: DateKey,
  toKey: DateKey,
  boundary: DayBoundary = [],
  maxRows = 1000,
): Promise<DailyLog[]> {
  const { start } = dayRange(fromKey, boundary);
  const { end } = dayRange(toKey, boundary);
  const q = query(
    logsCol(uid),
    where('timestamp', '>=', Timestamp.fromDate(start)),
    where('timestamp', '<', Timestamp.fromDate(end)),
    orderBy('timestamp', 'asc'),
    limit(maxRows),
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => toDailyLog(d.id, d.data())).sort(compareLogsOldestFirst);
}

/**
 * {@link getLogsForRange} as a LISTENER — the History calendar's view of one
 * month behind the 400-row window, held open only while that month is on a
 * focused screen (`useHistory`, ADR-0016 focus gate).
 *
 * The one-shot read was kept for the life of the screen, so a meal added or
 * deleted on an old day — from the day-detail route, which mounts its own
 * `useHistory` — never reached the calendar's copy of that month
 * (2026-10-15 audit). Same query, same bound; it now stays current.
 */
export function subscribeLogsForRange(
  uid: string,
  fromKey: DateKey,
  toKey: DateKey,
  boundary: DayBoundary,
  cb: (logs: DailyLog[], meta?: SnapshotMeta) => void,
  onError?: (e: Error) => void,
  maxRows = 1000,
): Unsub {
  const { start } = dayRange(fromKey, boundary);
  const { end } = dayRange(toKey, boundary);
  const q = query(
    logsCol(uid),
    where('timestamp', '>=', Timestamp.fromDate(start)),
    where('timestamp', '<', Timestamp.fromDate(end)),
    orderBy('timestamp', 'asc'),
    limit(maxRows),
  );
  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    {
      next: onChangedData((d) => toDailyLog(d.id, d.data()), (rows) => rows.sort(compareLogsOldestFirst), cb),
      error: (e) => onError?.(e),
    },
  );
}

/**
 * All-time log facts for milestone copy ("N months of logging", "N entries"):
 * the total count and the earliest entry's date. Two cheap server calls — one
 * aggregate count (billed per 1,000 index entries, never per document) and a
 * one-document oldest-first query — rather than reading the whole collection,
 * which the 400-row window used to stand in for and misreported the moment an
 * account outgrew it.
 */
export async function getLogStats(uid: string): Promise<{ totalLogs: number; earliestLogAt: Date | null }> {
  const [count, oldest] = await Promise.all([
    getCountFromServer(logsCol(uid)),
    getDocs(query(logsCol(uid), orderBy('timestamp', 'asc'), limit(1))),
  ]);
  const first = oldest.docs[0];
  return {
    totalLogs: count.data().count,
    earliestLogAt: first ? toDailyLog(first.id, first.data()).date : null,
  };
}

/** Live-subscribe to the most recent AI weekly report (or null when none
 *  exists yet). Reports are written server-side by the generateWeeklyReport
 *  Cloud Function; rules block client writes, so read-only here. */
export function subscribeLatestReport(
  uid: string,
  cb: (report: WeeklyReport | null) => void,
  onError?: (e: Error) => void,
): Unsub {
  const q = query(reportsCol(uid), orderBy('generatedAt', 'desc'), limit(1));
  return onSnapshot(
    q,
    (snap) => {
      const d = snap.docs[0];
      if (!d) { cb(null); return; }
      cb(toWeeklyReport(d.id, d.data()));
    },
    onError,
  );
}

/**
 * Add one log row.
 *
 * The meal-slot default is applied HERE rather than by each add surface: this
 * is the one call every in-app add passes through, and a default that each
 * caller has to remember is how the History sheet spent its life filing meals
 * into `other` while the identical meal from Today filed into its slot. See
 * `withDefaultMealSlot`; an explicit `mealType` always wins, and marker rows
 * (exercise, weight) are left untagged.
 */
export async function addLog(uid: string, entry: LogEntry): Promise<string> {
  return createDoc(logsCol(uid), toLogDoc(withDefaultMealSlot(entry, new Date()), CODEC));
}

/**
 * Write a log at an id the CALLER minted (`newLedgerId` in `@macrolog/core`).
 *
 * Only the quick-add path uses this (ADR-0020), and it needs the id before the
 * request rather than after: a widget-button or tile tap that loses its socket
 * mid-`Write` is parked on disk under this id and retried later, and the retry
 * has to be the same doc or the user gets the meal twice. `createDoc` already
 * relies on `setDoc`'s lack of a precondition for exactly that reason; here the
 * id simply has to outlive the process.
 *
 * Identical bytes on the wire otherwise — same serializer, same collection — so
 * nothing downstream can tell a quick-added row from a hand-entered one.
 */
export async function addLogWithId(uid: string, id: string, entry: LogEntry): Promise<void> {
  await setDoc(logDoc(uid, id), toLogDoc(entry, CODEC));
}

export async function updateLog(uid: string, id: string, entry: LogEntry): Promise<void> {
  await updateDoc(logDoc(uid, id), toLogPatch(entry, CODEC));
}

export async function deleteLog(uid: string, id: string): Promise<void> {
  await deleteDoc(logDoc(uid, id));
}

/** Bulk-import parsed LogEntry rows in ≤BATCH_CHUNK-op batches (Firestore's
 *  500-write cap). Returns the number written. Mirrors
 *  FirestoreLedgerCore.importLogs — same chunk size, same row serializer. */
export async function importLogs(uid: string, entries: readonly LogEntry[]): Promise<number> {
  const coll = logsCol(uid);
  let written = 0;
  for (let i = 0; i < entries.length; i += BATCH_CHUNK) {
    const batch = writeBatch(db);
    for (const entry of entries.slice(i, i + BATCH_CHUNK)) {
      batch.set(doc(coll), toLogDoc(entry, CODEC));
    }
    await batch.commit();
    written += Math.min(BATCH_CHUNK, entries.length - i);
  }
  return written;
}

// ─── Daily weights ──────────────────────────────────────────────
export function subscribeDailyWeights(
  uid: string,
  cb: (weights: Record<string, number>, meta?: SnapshotMeta) => void,
  onError?: (e: Error) => void,
): Unsub {
  return onSnapshot(
    weightsCol(uid),
    { includeMetadataChanges: true },
    onChangedData((d) => readWeightLb(d.data()), asMap, cb),
    onError,
  );
}

/**
 * Daily weights from `sinceKey` on — the same map shape as
 * {@link subscribeDailyWeights}, bounded by DATE (Body review, Pf1).
 *
 * The unbounded listener re-reads every weigh-in a user has ever recorded on
 * every focus of the tab, because the SDK's cache here is memory-only: a
 * four-year scale history is ~1,400 reads per visit to Body, for a screen
 * whose longest chart range is a year. The doc id IS the `YYYY-MM-DD` key, so
 * a `documentId()` range is a calendar range, and an ascending `__name__`
 * range needs no composite index.
 *
 * What the bound costs is the earliest-ever weigh-in, which goal progress
 * measures from — {@link getEarliestDailyWeight} is that one document.
 */
export function subscribeDailyWeightsSince(
  uid: string,
  sinceKey: string,
  cb: (weights: Record<string, number>, meta?: SnapshotMeta) => void,
  onError?: (e: Error) => void,
): Unsub {
  return onSnapshot(
    query(weightsCol(uid), where(documentId(), '>=', sinceKey)),
    { includeMetadataChanges: true },
    onChangedData((d) => readWeightLb(d.data()), asMap, cb),
    onError,
  );
}

/**
 * The FIRST weigh-in ever recorded, or null. One doc read, ascending on the
 * doc id — the index Firestore builds automatically (only the descending one
 * in {@link getLatestDailyWeight} needed declaring). Goal progress measures
 * from here, so a date-bounded weights listener does not move the start line.
 */
export async function getEarliestDailyWeight(uid: string): Promise<{ dateKey: string; weight: number } | null> {
  const snap = await getDocs(query(weightsCol(uid), orderBy(documentId(), 'asc'), limit(1)));
  const d = snap.docs[0];
  if (!d) return null;
  const weight = readWeightLb(d.data());
  return weight != null ? { dateKey: d.id, weight } : null;
}

/**
 * The most recent daily weight, or null if there is none. One doc read: the
 * `dateKey` doc id sorts chronologically, so "latest" is the last id.
 * For screens that need a single weight (the activity-correction basal) and
 * have no reason to hold the whole `subscribeDailyWeights` stream open.
 *
 * Ordering by `documentId()` DESCENDING needs an explicit index — Firestore
 * auto-indexes `__name__` ascending only — so `dailyWeights` carries one in
 * firestore.indexes.json. Without it this rejects with FAILED_PRECONDITION
 * in production while passing every emulator test.
 */
export async function getLatestDailyWeight(uid: string): Promise<number | null> {
  const snap = await getDocs(query(weightsCol(uid), orderBy(documentId(), 'desc'), limit(1)));
  const d = snap.docs[0];
  if (!d) return null;
  return readWeightLb(d.data());
}

/**
 * The newest weigh-in strictly BEFORE `beforeKey`, with its day, or null. One
 * document — the descending `__name__` index above, with a range on the same
 * field, which that index covers.
 *
 * The other half of {@link getEarliestDailyWeight} for a window that starts at
 * `beforeKey` ({@link subscribeDailyWeightsSince}): when nothing has been
 * weighed inside the window, the formula TDEE still wants the newest reading
 * ever, and `currentWeight` falls back to it. See `useTargetWeights`.
 */
export async function getLatestDailyWeightBefore(
  uid: string,
  beforeKey: string,
): Promise<{ dateKey: string; weight: number } | null> {
  const snap = await getDocs(
    query(weightsCol(uid), where(documentId(), '<', beforeKey), orderBy(documentId(), 'desc'), limit(1)),
  );
  const d = snap.docs[0];
  if (!d) return null;
  const weight = readWeightLb(d.data());
  return weight != null ? { dateKey: d.id, weight } : null;
}

/** The two readings before a weights window that a TDEE consumer can want. */
export interface WeightEdges {
  first: { dateKey: string; weight: number } | null;
  newest: { dateKey: string; weight: number } | null;
}

/**
 * {@link getEarliestDailyWeight} + {@link getLatestDailyWeightBefore}, held for
 * a few minutes per `uid:sinceKey`.
 *
 * Two consumers on Today ask for exactly this pair on every focus
 * (`useTargetWeights` in `useToday` and in `useRecalibration`). The listener
 * they replaced re-attached on its resume token — billed for changed documents
 * only — so four uncached reads per focus would have been a cost the old code
 * did not have. Held, a burst of focuses is two reads. A promise, so the two
 * hooks opening in the same commit share one round trip; a rejection is not
 * held. This is a one-shot read memo, not a subscription: nothing here listens.
 *
 * Both values move only when a weigh-in BEFORE the window is written or
 * deleted, so the two writers below drop it; anything else that writes one (an
 * import back-filling old days) is picked up within the TTL.
 */
const WEIGHT_EDGES_TTL_MS = 10 * 60 * 1000;
const weightEdges = new Map<string, { at: number; value: Promise<WeightEdges> }>();

export function getWeightEdges(uid: string, sinceKey: string): Promise<WeightEdges> {
  const key = `${uid}:${sinceKey}`;
  const hit = weightEdges.get(key);
  if (hit && Date.now() - hit.at < WEIGHT_EDGES_TTL_MS) return hit.value;
  const value = Promise.all([getEarliestDailyWeight(uid), getLatestDailyWeightBefore(uid, sinceKey)]).then(
    ([first, newest]) => ({ first, newest }),
  );
  weightEdges.set(key, { at: Date.now(), value });
  value.catch(() => {
    if (weightEdges.get(key)?.value === value) weightEdges.delete(key);
  });
  return value;
}

/** Test seam, and what a weight write calls: forget every held edge pair. */
export function __resetWeightEdges(): void {
  weightEdges.clear();
}

/**
 * The newest weigh-in, LIVE — `{ [dateKey]: lb }` with one entry, or `{}`.
 *
 * What `useReminderSync` needs from weights and all it needs: whether today
 * has a weigh-in and how many days since the last one. It held the WHOLE
 * collection open for that (a four-year scale history is ~1,400 documents per
 * focus of Today, converted on the JS thread); this is one document, on the
 * same descending index {@link getLatestDailyWeight} reads.
 */
export function subscribeLatestDailyWeight(
  uid: string,
  cb: (latest: Record<string, number>, meta?: SnapshotMeta) => void,
  onError?: (e: Error) => void,
): Unsub {
  return onSnapshot(
    query(weightsCol(uid), orderBy(documentId(), 'desc'), limit(1)),
    { includeMetadataChanges: true },
    onChangedData((d) => readWeightLb(d.data()), asMap, cb),
    onError,
  );
}

/**
 * Where a TDEE consumer's date-bounded weights window must start, given the
 * log rows it computes from (oldest first) and today's key.
 *
 * Every weight `calculateTdee` and `measurementProgress` can use sits on or
 * after the FIRST row of the logs they are handed: a weigh-in joins the
 * estimate only inside a logged stretch (`withWeighIns`: after the first row,
 * at most three days past the last), and `mergeDailyWeights` attaches one only
 * to a logged day. So a window that starts at or before the oldest row's day
 * gives the estimator exactly the inputs the whole collection did. The two
 * readings outside it that a consumer can still want — the newest ever (the
 * formula estimate, `currentWeight`) and the first ever (share stats, goal
 * progress) — are one document each; `useTargetWeights` reads them.
 *
 * A day early, for the boundary: the rows are keyed by `dayKeyAt(date,
 * boundary)` in some consumers and by calendar date in others, and a
 * non-midnight start moves a key back by at most one day. Then floored to the
 * 1st of the month, so the window — and the listener keyed on it — moves about
 * once a month as the 400-row window slides, not on every meal. With no rows,
 * today's month: the estimator has no stretch to place a weigh-in in.
 */
export function weightsWindowStart(logs: readonly { date: Date }[], todayKey: DateKey): string {
  const oldest = logs.length > 0 ? calendarDateKey(addDays(logs[0].date, -1)) : todayKey;
  const from = oldest < todayKey ? oldest : todayKey;
  return `${from.slice(0, 8)}01`;
}

// Travel mode (2026-10-26, core `travel.ts`): the signed-in user's trips, kept
// here by the auth provider so EVERY weigh-in writer — Body, the Finish sheet,
// onboarding, the offline body queue's flush — tags a travel day the same way
// without each one threading the profile through.
let travelPeriodsForWrites: readonly TravelPeriod[] = [];
export function setTravelPeriodsForWrites(periods: readonly TravelPeriod[]): void {
  travelPeriodsForWrites = periods;
}

export async function setDailyWeight(uid: string, dateKey: string, weight: number): Promise<void> {
  // Before the await: the write lands in the local cache at once, and an
  // offline ack never comes (`getWeightEdges`).
  __resetWeightEdges();
  // A weigh-in on a travel day came off a scale that is not this one: kept and
  // shown, but out of the trend and the 7-day average (decided by date in
  // core), and it says so in the export.
  const note = isTravelDay(dateKey, travelPeriodsForWrites) ? { note: TRAVEL_SCALE_NOTE } : {};
  await setDoc(weightDoc(uid, dateKey), { weight, ...note });
}

/** Remove a day's weigh-in outright. Idempotent — deleting a missing doc is a no-op. */
export async function deleteDailyWeight(uid: string, dateKey: string): Promise<void> {
  __resetWeightEdges();
  await deleteDoc(weightDoc(uid, dateKey));
}

// ─── Daily water ────────────────────────────────────────────────
// users/{uid}/dailyWater/{dateKey} = { flOz }. Stored in fl oz (the ml
// branch is legacy — see project_water_unit_migration). Clamp [0, 676].
const waterCol = (uid: string) => collection(db, 'users', uid, 'dailyWater');
const waterDoc = (uid: string, dateKey: string) => doc(db, 'users', uid, 'dailyWater', dateKey);

/**
 * ONE day's document as a one-entry `dateKey → value` map, live — how Today
 * reads its daily scalars (water, sleep, activity) since 2026-10-21.
 *
 * Today used to subscribe each of those three WHOLE collections and then read
 * exactly one key out of the map (`water[todayKey]`). Each collection gains a
 * document per day the user logs anything, so a two-year account held ~700
 * documents per listener open, converted every one on every focus, and wrote
 * the lot through to AsyncStorage — for three numbers. Nothing else on Today
 * reads the history (Trends owns the windowed `*Since` readers).
 *
 * The map shape is kept, not flattened to a scalar, so the `water` / `sleep` /
 * `activity` cache slices stay keyed by DAY: a cold start on a new morning
 * paints `{ [yesterday]: … }` and `water[todayKey]` reads nothing, rather than
 * yesterday's glasses labelled as today's. An old slice written by the
 * whole-collection reader is the same shape and paints the same way.
 *
 * De-duped like {@link subscribeProfile} (a document listener has no
 * `docChanges()`): an event whose data and provenance both match the last one is
 * dropped, and a provenance flip alone re-delivers the SAME map object.
 * `includeMetadataChanges` for the reason stated at {@link onChangedData}.
 */
function subscribeDayDoc<V>(
  ref: DocumentReference,
  dateKey: string,
  read: (data: Record<string, unknown>) => V | null | undefined,
  cb: (day: Record<string, V>, meta: SnapshotMeta) => void,
  onError?: (e: Error) => void,
): Unsub {
  let last: { raw: string; fromCache: boolean; value: Record<string, V> } | undefined;
  return onSnapshot(
    ref,
    { includeMetadataChanges: true },
    {
      next: (snap) => {
        const fromCache = snap.metadata.fromCache;
        const data = snap.exists() ? (snap.data() as Record<string, unknown>) : undefined;
        const raw = data ? JSON.stringify(data) : '';
        if (last && last.raw === raw) {
          if (last.fromCache === fromCache) return;
          last = { ...last, fromCache };
        } else {
          const v = data ? read(data) : null;
          last = { raw, fromCache, value: v != null ? { [dateKey]: v } : {} };
        }
        cb(last.value, { fromCache });
      },
      error: (e) => onError?.(e),
    },
  );
}

/** Today's water, live — `{ [dateKey]: flOz }`, or `{}` with no document.
 *  A document with no readable value reads as 0, as the whole-collection
 *  reader it replaced did. See {@link subscribeDayDoc}. */
export function subscribeDailyWaterDay(
  uid: string,
  dateKey: string,
  cb: (water: Record<string, number>, meta?: SnapshotMeta) => void,
  onError?: (e: Error) => void,
): Unsub {
  return subscribeDayDoc(waterDoc(uid, dateKey), dateKey, (data) => readWaterFlOz(data) ?? 0, cb, onError);
}

/**
 * A bounded window of days — the Trends water card's reader (#115 §3).
 *
 * Separate from {@link subscribeDailyWaterDay} for the same two reasons
 * {@link subscribeDailySleepSince} is separate from its sibling:
 *
 * - **It is a range, not one day.** Today reads one document; the card reads
 *   fourteen. (Until 2026-10-21 Today's reader subscribed the WHOLE
 *   collection — hundreds of documents on a long-lived account, for one key —
 *   which is why this one was written bounded from the start.)
 * - **ADR-0016 says the second consumer opens its own listener** rather than
 *   widening `useCoreSnapshot`; the duplication is the model and focus-gating is
 *   what bounds it.
 *
 * `dateKey` IS the doc id, so the range is a `documentId()` query and needs no
 * index. Inclusive at `since`.
 *
 * Unlike Today's day reader this does **not** coerce a missing value to `0`.
 * The card must be able to tell a day with no record from a day with none
 * drunk — a zero-filled gap would drag the median down and draw a bar claiming
 * the user drank nothing.
 */
export function subscribeDailyWaterSince(
  uid: string,
  since: string,
  cb: (water: Record<string, number>, meta?: SnapshotMeta) => void,
  onError?: (e: Error) => void,
): Unsub {
  return onSnapshot(
    query(waterCol(uid), where(documentId(), '>=', since)),
    { includeMetadataChanges: true },
    onChangedData((d) => readWaterFlOz(d.data()), asMap, cb),
    onError,
  );
}

export async function setDailyWater(uid: string, dateKey: string, flOz: number): Promise<void> {
  await setDoc(waterDoc(uid, dateKey), { flOz: clampWaterFlOz(flOz) });
}

// ─── Daily sleep ────────────────────────────────────────────────
// users/{uid}/dailySleep/{dateKey} = { hours }. Clamp [0, 24], half-hour.
const sleepCol = (uid: string) => collection(db, 'users', uid, 'dailySleep');
const sleepDoc = (uid: string, dateKey: string) => doc(db, 'users', uid, 'dailySleep', dateKey);

/** One night as Today reads it: the hours as a one-entry `dateKey → hours`
 *  map (the shape of the `sleep` cache slice), and the optional bedtime / wake
 *  time the sleep sheet prefills. */
export interface SleepNight {
  sleep: Record<string, number>;
  times: { bedtime?: string; wakeTime?: string };
}

const NO_NIGHT: SleepNight = { sleep: {}, times: {} };

/**
 * Today's night, live — ONE document read for both halves of it (2026-10-21).
 *
 * Today held two listeners here: the WHOLE `dailySleep` collection for one
 * key's hours, and `subscribeSleepTimes` on that same key's document for its
 * bedtime / wake time. One document listener answers both. See
 * {@link subscribeDayDoc} for the map shape and the de-dupe; `NO_NIGHT` (a
 * stable object) when the night has no document.
 */
export function subscribeDailySleepDay(
  uid: string,
  dateKey: string,
  cb: (night: SleepNight, meta?: SnapshotMeta) => void,
  onError?: (e: Error) => void,
): Unsub {
  return subscribeDayDoc<SleepNight>(
    sleepDoc(uid, dateKey),
    dateKey,
    (data) => {
      const hours = readSleepHours(data);
      const bedtime = readSleepClock(data, 'bedtime');
      const wakeTime = readSleepClock(data, 'wakeTime');
      return {
        sleep: hours != null ? { [dateKey]: hours } : {},
        times: { ...(bedtime ? { bedtime } : {}), ...(wakeTime ? { wakeTime } : {}) },
      };
    },
    (day, meta) => cb(day[dateKey] ?? NO_NIGHT, meta),
    onError,
  );
}

/**
 * A bounded window of nights, WITH provenance — the Trends sleep card's reader
 * (ADR-0033 decision 9, issue #81).
 *
 * Three things make this a separate function rather than an option on
 * {@link subscribeDailySleepDay}, and all three are the same reason stated at
 * different levels:
 *
 * - **It is a range, not one night.** Today's reader is one document. (It was
 *   the WHOLE collection until 2026-10-21 — a two-year account has ~700
 *   documents there — which this comment used to call "right for a small
 *   account"; it was right for none, since Today read one key of it.)
 * - **It carries `source`, which the other one drops** — that one returns
 *   `dateKey → hours`. The card's footer names provenance at window level
 *   (`imported` / `typed` / `both`), which is the strongest honest claim the
 *   schema supports; there is no `provider`, so it can never say "via Oura".
 * - **ADR-0016 says the second consumer opens its own listener** rather than
 *   sharing Today's. The duplication is the model; what bounds it is
 *   focus-gating, which `useCoreSnapshot` already enforces for this screen.
 *
 * `dateKey` IS the doc id, so the range is a `documentId()` query and needs no
 * index — same shape as {@link getActivityWindow}. Inclusive at `since`.
 */
export function subscribeDailySleepSince(
  uid: string,
  since: string,
  cb: (sleep: Record<string, SleepEntry>, meta?: SnapshotMeta) => void,
  onError?: (e: Error) => void,
): Unsub {
  return onSnapshot(
    query(sleepCol(uid), where(documentId(), '>=', since)),
    { includeMetadataChanges: true },
    onChangedData(
      (d): SleepEntry | null => {
        const data = d.data();
        const hours = readSleepHours(data);
        return hours != null ? { hours, source: readSleepSource(data) } : null;
      },
      asMap,
      cb,
    ),
    onError,
  );
}

/** Where a night's number came from. Absent on every document written before
 *  2026-08-24, which {@link importDailySleep} treats as `manual` — protecting
 *  what a user already typed rather than assuming it is disposable.
 *
 *  Re-exported, not redeclared: it is one of the eight registered `source`
 *  axes and core owns the declaration (`@macrolog/core/source-axes`). A second
 *  copy here would be a second thing to widen. */
import type { SleepSource } from '@macrolog/core';
export type { SleepSource };

/**
 * Write a night the USER entered — the sleep sheet on Today, or the extras on a
 * finished training session. Always wins over an importer.
 */
export async function setDailySleep(
  uid: string,
  dateKey: string,
  hours: number,
  source: SleepSource = 'manual',
): Promise<void> {
  // Merged, so the night's optional bedtime / wake time (Program v2) survive
  // a change of the hours.
  await setDoc(sleepDoc(uid, dateKey), { hours: clampSleepHours(hours), source }, { merge: true });
}

/** A night's bedtime / wake time ("HH:MM"), each optional; `null` clears one.
 *  The night's doc must exist — written with its hours first (rules require
 *  `hours`). */
export async function updateSleepTimes(
  uid: string,
  dateKey: string,
  times: { bedtime?: string | null; wakeTime?: string | null },
): Promise<void> {
  const fields: Record<string, unknown> = {};
  for (const k of ['bedtime', 'wakeTime'] as const) {
    if (times[k] === null) fields[k] = deleteField();
    else if (times[k] !== undefined) fields[k] = times[k];
  }
  if (Object.keys(fields).length) await updateDoc(sleepDoc(uid, dateKey), fields);
}

// ─── Evening hunger ─────────────────────────────────────────────
// users/{uid}/dailyHunger/{dateKey} = { level }, a whole number 0 (full) –
// 10 (starving). Display only (core `evening-hunger.ts`): typed on Today,
// averaged on Trends, never read into a target. Not mirrored to Health —
// there is no Health type for it.
const hungerCol = (uid: string) => collection(db, 'users', uid, 'dailyHunger');
const hungerDoc = (uid: string, dateKey: string) => doc(db, 'users', uid, 'dailyHunger', dateKey);

/** One day's rating, live (Today's row). `null` when the day has none. */
export function subscribeDailyHunger(
  uid: string,
  dateKey: string,
  cb: (level: number | null) => void,
  onError?: (e: Error) => void,
): Unsub {
  return onSnapshot(hungerDoc(uid, dateKey), (snap) => cb(readEveningHunger(snap.data())), onError);
}

/** A bounded window of days — the Trends hunger card's reader. `dateKey` IS
 *  the doc id, so the range is a `documentId()` query (no index), inclusive
 *  at `since`, the same shape as {@link subscribeDailyWaterSince}. An unrated
 *  day is absent, never 0: a 0 means "full". */
export function subscribeDailyHungerSince(
  uid: string,
  since: string,
  cb: (hunger: Record<string, number>, meta?: SnapshotMeta) => void,
  onError?: (e: Error) => void,
): Unsub {
  return onSnapshot(
    query(hungerCol(uid), where(documentId(), '>=', since)),
    { includeMetadataChanges: true },
    onChangedData((d) => readEveningHunger(d.data()), asMap, cb),
    onError,
  );
}

/** Save — or edit — the day's rating. One doc per day, so an edit replaces
 *  the value rather than adding a second one. Refuses anything the rules
 *  would (a non-integer, or outside 0–10) before it reaches the network. */
export async function setDailyHunger(uid: string, dateKey: string, level: number): Promise<void> {
  if (!isStorableHunger(level)) throw new Error(`evening hunger must be a whole number 0–10, got ${level}`);
  await setDoc(hungerDoc(uid, dateKey), { level });
}

// ─── Day fully logged? ──────────────────────────────────────────
// users/{uid}/dailyLogged/{dateKey} = { complete, updatedAt }. The user's own
// word on whether a day's diary is complete (core `complete-day.ts`): `true`
// counts the day toward the maintenance fit even under 1,000 kcal, `false`
// never counts it, and NO doc (unset) leaves it to the 1,000 kcal rule. Unset
// is a delete, not a third value, so the map below only ever holds answers.
const dayLoggedCol = (uid: string) => collection(db, 'users', uid, 'dailyLogged');
const dayLoggedDoc = (uid: string, dateKey: string) => doc(db, 'users', uid, 'dailyLogged', dateKey);

/** Every answered day, `dateKey → complete` — what the estimator reads beside
 *  the logs. Whole collection on purpose: a doc exists only for a day the user
 *  answered by hand, so it is a few dozen docs where the logs are hundreds of
 *  rows, and the estimator can look back as far as its 400-row window does. */
export function subscribeDailyLogged(
  uid: string,
  cb: (answers: Record<string, boolean>, meta?: SnapshotMeta) => void,
  onError?: (e: Error) => void,
): Unsub {
  return onSnapshot(
    dayLoggedCol(uid),
    { includeMetadataChanges: true },
    onChangedData((d) => readDayLogged(d.data()), asMap, cb),
    onError,
  );
}

/** Answer "Day fully logged?" for `dateKey` — or edit the answer. */
export async function setDailyLogged(uid: string, dateKey: string, complete: boolean): Promise<void> {
  if (typeof complete !== 'boolean') throw new Error(`dailyLogged.complete must be a boolean, got ${String(complete)}`);
  await setDoc(dayLoggedDoc(uid, dateKey), { complete, updatedAt: serverTimestamp() });
}

/** Take the answer back: the day returns to the 1,000 kcal rule. */
export async function clearDailyLogged(uid: string, dateKey: string): Promise<void> {
  await deleteDoc(dayLoggedDoc(uid, dateKey));
}

/**
 * Write a night an IMPORTER measured (Apple Health, Health Connect, Oura) —
 * **unless the user typed one first.**
 *
 * A daily total is not like a workout: two sources reporting one night are two
 * measurements of the same quantity, so the newer read normally wins. The one
 * exception is a number a person entered by hand, which is a statement of
 * intent rather than a measurement, and silently replacing it is data loss the
 * user never asked for and cannot undo.
 *
 * **A missing `source` counts as manual.** Documents predating this field could
 * be either, and the conservative reading is the one that cannot destroy a real
 * entry: imports fill empty days and refresh days they already own, and leave
 * everything else alone.
 *
 * Returns whether it wrote, so a caller can report honestly instead of
 * counting skips as successes.
 *
 * **The guard is not keyed on the document id any more (issue #80).** It was,
 * and that only asks the right question when the manual writer and the importer
 * agree on the key — which a non-midnight `dayBoundary` makes false: the sleep
 * sheet writes `dayKeyAt(now)` while every importer files the calendar wake
 * day, so a night typed at 01:00 on a 3am boundary sits one document away from
 * the import of the same night, and the guard read past it. Pass `night` and
 * the check widens to the keys that night could have been typed under
 * (`manualNightKeys`); omit it and this behaves exactly as it did.
 *
 * The **write** is still always at `dateKey` — the source's day, per ADR-0030
 * Q5. Only the protection check moved.
 */
export async function importDailySleep(
  uid: string,
  dateKey: string,
  hours: number,
  night?: {
    /** When the sleeper woke: a health sample's `endMs`, Oura's `bedtime_end`. */
    wakeAt?: Date | number | null;
    /** The account's boundary — {@link getDayBoundaryOnce}. */
    boundary?: DayBoundary;
  },
): Promise<boolean> {
  const keys = manualNightKeys(dateKey as DateKey, night?.wakeAt, night?.boundary);
  const snaps = await Promise.all(keys.map((k) => getDoc(sleepDoc(uid, k))));
  if (snaps.some((s) => s.exists() && s.data()?.['source'] !== 'import')) return false;
  await setDoc(sleepDoc(uid, dateKey), { hours: clampSleepHours(hours), source: 'import' });
  return true;
}

// ─── Daily activity (import-only) ───────────────────────────────
// users/{uid}/dailyActivity/{dateKey} = { steps?, activeKcal?, distanceM?,
//   source?, updatedAt?, tz? } — the last four since 2026-11-06 (core
//   `steps.ts`): written with every steps / distance write.
//
// One doc per day holding BOTH metrics rather than a collection each: they're
// written together by the same importer, read together by the same UI, and a
// single doc halves the reads (and the rule surface). The two setters merge so
// neither clobbers the other's field.
//
// Import-only on purpose — the phone and watch measure these, the app can't, so
// there is no export path and nothing here ever writes to Health.
const activityCol = (uid: string) => collection(db, 'users', uid, 'dailyActivity');
const activityDoc = (uid: string, dateKey: string) => doc(db, 'users', uid, 'dailyActivity', dateKey);

// `DailyActivity` and the four scalar readers below are shared math, so they
// live in `@macrolog/core/daily-scalars`. Re-exported here because every
// mobile consumer already imports the type from the ledger.
export type { DailyActivity };

/** Today's steps / active energy, live — `{ [dateKey]: DailyActivity }`, or
 *  `{}` with no document. Was the WHOLE collection for one key until
 *  2026-10-21; see {@link subscribeDayDoc}. */
export function subscribeDailyActivityDay(
  uid: string,
  dateKey: string,
  cb: (activity: Record<string, DailyActivity>, meta?: SnapshotMeta) => void,
  onError?: (e: Error) => void,
): Unsub {
  return subscribeDayDoc(activityDoc(uid, dateKey), dateKey, readActivity, cb, onError);
}

/**
 * One-shot read of a bounded dateKey range of activity docs, inclusive both
 * ends — the activity-level correction's trailing window (`activityWindowRange`
 * in core supplies the bounds).
 *
 * Deliberately a `getDocs`, not a listener, and deliberately NOT folded into
 * `subscribeDailyActivityDay`: per ADR-0016 each surface reads for itself, and
 * this one wants 28 docs once rather than one live day.
 * `dateKey` IS the doc id, so the range is a documentId() query — no index.
 */
export async function getActivityWindow(
  uid: string,
  from: string,
  to: string,
): Promise<Record<string, DailyActivity>> {
  const snap = await getDocs(
    query(activityCol(uid), where(documentId(), '>=', from), where(documentId(), '<=', to)),
  );
  const activity: Record<string, DailyActivity> = {};
  for (const d of snap.docs) activity[d.id] = readActivity(d.data());
  return activity;
}

/** Who wrote a day's steps, when, and in which zone — merged in with every
 *  steps / distance write. */
function activityStamp(source: ActivitySource) {
  const tz = deviceTimeZone();
  return { source, updatedAt: serverTimestamp(), ...(tz ? { tz } : {}) };
}

export async function setDailySteps(uid: string, dateKey: string, steps: number, source: ActivitySource): Promise<void> {
  const v = Math.max(0, Math.min(STEPS_MAX, Math.round(steps)));
  await setDoc(activityDoc(uid, dateKey), { steps: v, ...activityStamp(source) }, { merge: true });
}

export async function setDailyDistance(uid: string, dateKey: string, metres: number, source: ActivitySource): Promise<void> {
  const v = Math.max(0, Math.min(DISTANCE_MAX_M, Math.round(metres)));
  await setDoc(activityDoc(uid, dateKey), { distanceM: v, ...activityStamp(source) }, { merge: true });
}

/** Every `dailyActivity` doc — the export's 'steps' rows. */
export async function getAllDailyActivity(uid: string): Promise<Record<string, DailyActivity>> {
  const snap = await getDocs(activityCol(uid));
  const out: Record<string, DailyActivity> = {};
  for (const d of snap.docs) out[d.id] = readActivity(d.data());
  return out;
}

export async function setDailyActiveEnergy(uid: string, dateKey: string, kcal: number): Promise<void> {
  const v = Math.max(0, Math.min(ACTIVE_ENERGY_MAX_KCAL, Math.round(kcal)));
  await setDoc(activityDoc(uid, dateKey), { activeKcal: v }, { merge: true });
}

/**
 * The account's day boundary, read once.
 *
 * The importers have no profile in scope — they run from Settings and from an
 * app-foreground effect, neither of which holds a listener — and since issue
 * #80 the sleep guard needs the boundary to know which document could hold the
 * manual twin of a night. One document read per import RUN, not per night: the
 * caller threads the result through its loop, which is why this is a bare
 * getter rather than something `importDailySleep` does for itself.
 *
 * Falls back to {@link MIDNIGHT} on any failure. That is the safe direction —
 * midnight is what every account that has never touched the setting is on, and
 * it makes the guard behave exactly as it did before #80 rather than blocking
 * an import on a profile read.
 */
export async function getDayBoundaryOnce(uid: string): Promise<DayBoundary> {
  if (!uid) return MIDNIGHT;
  try {
    const snap = await getDoc(userDoc(uid));
    return sanitizeDayBoundary(snap.data()?.['dayBoundary']);
  } catch {
    return MIDNIGHT;
  }
}

// ─── Health sync — one-shot scalar reads ────────────────────────
// The live tabs subscribe to these collections; the Health importer needs a
// point-in-time snapshot (it can run from Settings, which holds no listeners),
// so it reads once here. `dateKey → value` in each metric's canonical unit
// (weight lb, sleep hours, water fl oz, steps count, activeEnergy kcal) — the
// same units health-mapping uses.
//
// `sinceKey` bounds every collection to `dateKey >= sinceKey` (2026-10-21).
// Unbounded, this was four WHOLE collections on every foreground — a year of
// weigh-ins, nights, water and activity days, hundreds of documents each, read
// to diff against a Health read that now covers the last few days. The importer
// only ever applies days inside its own window (`valuesToApply` walks the
// IMPORTED keys, never the stored ones), so a stored day outside it can change
// nothing and is pure cost. `dateKey` IS the doc id, so the bound is a
// `documentId()` range like `subscribeDailyWaterSince` and needs no index.
// Omitted = the whole collection, which only the full re-scan asks for.
export async function getHealthScalarsOnce(uid: string, sinceKey?: string): Promise<{
  weight: Record<string, number>;
  sleep: Record<string, number>;
  water: Record<string, number>;
  steps: Record<string, number>;
  activeEnergy: Record<string, number>;
  distance: Record<string, number>;
  /** The zone each activity day was bucketed in, where recorded. */
  activityTz: Record<string, { tz?: string }>;
}> {
  const read = (col: ReturnType<typeof weightsCol>) =>
    getDocs(sinceKey ? query(col, where(documentId(), '>=', sinceKey)) : col);
  const [wSnap, sSnap, waSnap, actSnap] = await Promise.all([
    read(weightsCol(uid)),
    read(sleepCol(uid)),
    read(waterCol(uid)),
    read(activityCol(uid)),
  ]);
  const weight: Record<string, number> = {};
  for (const d of wSnap.docs) {
    const w = readWeightLb(d.data());
    if (w != null) weight[d.id] = w;
  }
  const sleep: Record<string, number> = {};
  for (const d of sSnap.docs) {
    const h = readSleepHours(d.data());
    if (h != null) sleep[d.id] = h;
  }
  // `exact` here, not the display rounding the tabs use: the importer diffs
  // this against the platform's own samples, and a rounded fl oz reads as a
  // changed measurement that gets re-written on every import.
  const water: Record<string, number> = {};
  for (const d of waSnap.docs) {
    const flOz = readWaterFlOz(d.data(), { exact: true });
    if (flOz != null) water[d.id] = flOz;
  }
  // Both activity metrics share one doc, so a day may carry either, both, or
  // neither — each map only gets the days that actually have that field.
  const steps: Record<string, number> = {};
  const activeEnergy: Record<string, number> = {};
  const distance: Record<string, number> = {};
  const activityTz: Record<string, { tz?: string }> = {};
  for (const d of actSnap.docs) {
    const { steps: s, activeKcal: k, distanceM: m, tz } = readActivity(d.data());
    if (s != null) steps[d.id] = s;
    if (k != null) activeEnergy[d.id] = k;
    if (m != null) distance[d.id] = m;
    if (tz) activityTz[d.id] = { tz };
  }
  return { weight, sleep, water, steps, activeEnergy, distance, activityTz };
}

/** The import's scalar kinds that are a plain overwrite. Sleep is not one: an
 *  imported night is guarded per night against a hand-typed one
 *  (`importDailySleep`), which a blind batch cannot express. */
export type HealthScalarKind = 'weight' | 'water' | 'steps' | 'activeEnergy' | 'distance';

/** Firestore's ceiling on writes in one batch. */
const BATCH_MAX_OPS = 500;

/** The ONE-day writer per kind — what a refused batch falls back to. */
const HEALTH_SCALAR_WRITER: Record<
  HealthScalarKind,
  (uid: string, dateKey: string, value: number, source: ActivitySource) => Promise<void>
> = {
  weight: (uid, k, v) => setDailyWeight(uid, k, v),
  water: (uid, k, v) => setDailyWater(uid, k, v),
  steps: setDailySteps,
  activeEnergy: (uid, k, v) => setDailyActiveEnergy(uid, k, v),
  distance: setDailyDistance,
};

/**
 * Write many imported days of one kind as `writeBatch`es — one round trip and
 * one snapshot per 500 days, instead of one awaited `setDoc` each (2026-10-21).
 *
 * The import wrote day by day, awaiting the server each time, and every write
 * re-fired Today's listeners: a first import is up to ~400 days per kind, so
 * the app's first minute was hundreds of serial round trips and as many
 * re-renders of the screen the user was looking at.
 *
 * Each document is BYTE-IDENTICAL to what the one-day writer above writes for
 * the same value (`setDailyWeight`, `setDailyWater`, `setDailySteps`,
 * `setDailyActiveEnergy`) — same fields, same clamps, same merge — so the rules
 * see nothing new. Change one, change the other.
 *
 * **A refused batch falls back to the one-day writers, in order, and throws at
 * the first refusal.** A batch is atomic, so one document the rules reject
 * (a weigh-in outside `0 < weight < 1000`, a key before 2000 — `setDailyWeight`
 * does not clamp) would otherwise sink every other day in it, on every run,
 * forever. Day by day, the days before the bad one land, exactly as they did
 * before batching, and the run still fails loudly.
 */
export async function writeHealthScalars(
  uid: string,
  kind: HealthScalarKind,
  days: Readonly<Record<string, number>>,
  /** Who the OS store is, stamped on steps / distance days. */
  source: ActivitySource = 'healthkit',
): Promise<void> {
  const entries = Object.entries(days);
  for (let i = 0; i < entries.length; i += BATCH_MAX_OPS) {
    const chunk = entries.slice(i, i + BATCH_MAX_OPS);
    const batch = writeBatch(db);
    for (const [dateKey, value] of chunk) {
      if (kind === 'weight') batch.set(weightDoc(uid, dateKey), { weight: value });
      else if (kind === 'water') batch.set(waterDoc(uid, dateKey), { flOz: clampWaterFlOz(value) });
      else if (kind === 'steps') {
        batch.set(activityDoc(uid, dateKey), { steps: Math.max(0, Math.min(STEPS_MAX, Math.round(value))), ...activityStamp(source) }, { merge: true });
      } else if (kind === 'distance') {
        batch.set(activityDoc(uid, dateKey), { distanceM: Math.max(0, Math.min(DISTANCE_MAX_M, Math.round(value))), ...activityStamp(source) }, { merge: true });
      } else {
        batch.set(
          activityDoc(uid, dateKey),
          { activeKcal: Math.max(0, Math.min(ACTIVE_ENERGY_MAX_KCAL, Math.round(value))) },
          { merge: true },
        );
      }
    }
    try {
      await batch.commit();
      // A batched weigh-in bypasses `setDailyWeight`, which is what normally
      // drops the held first/previous weigh-in reads (`getWeightEdges`).
      if (kind === 'weight') __resetWeightEdges();
    } catch {
      for (const [dateKey, value] of chunk) await HEALTH_SCALAR_WRITER[kind](uid, dateKey, value, source);
    }
  }
}

/**
 * The most recent `count` sessions dated at or after `since`, newest first —
 * {@link getRecentSessions} with a lower bound, for the workout import.
 *
 * The import only ever routes a block into a session on the block's own day,
 * so sessions older than its oldest block are never consulted; unbounded it
 * read the latest 200 sessions — exercises and all — to fold in a walk from
 * this morning. Same `timestamp` field the unbounded read orders by (it is the
 * session's `date`), so a range and an order on one field need no new index.
 */
export async function getRecentSessionsSince(uid: string, since: Date, count: number): Promise<WorkoutSession[]> {
  const snap = await getDocs(
    query(sessionsCol(uid), where('timestamp', '>=', Timestamp.fromDate(since)), orderBy('timestamp', 'desc'), limit(count)),
  );
  return snap.docs.map((d) => toSession(d.id, d.data()));
}

// ─── Fasting ────────────────────────────────────────────────────
// Fasting state lives on the profile as `fastStartedAt` (Timestamp | null),
// mirroring FirebaseService.startFast / breakFast.
export async function startFast(uid: string, startedAt?: Date): Promise<void> {
  await updateDoc(userDoc(uid), {
    fastStartedAt: startedAt ? Timestamp.fromDate(startedAt) : Timestamp.now(),
    lastSeenAt: Timestamp.now(),
  });
}

/**
 * End the running fast — and KEEP it (ADR-0032, issue #97).
 *
 * This function used to be one line: `updateDoc(userDoc(uid), { fastStartedAt:
 * null })`. That destroyed the fast at the exact moment it became final. A user
 * could fast every day for a year and the app retained one scalar — whether a
 * fast was running right now — so there was no history, no CSV column and
 * nothing Trends could ever draw. It was filed as a data-loss bug rather than a
 * missing feature for that reason.
 *
 * **The batch is not a nicety.** Creating the fast document and nulling
 * `fastStartedAt` must commit together: split into two writes, a failure
 * between them either loses the fast (write the null first) or leaves a phantom
 * timer running against a fast already archived (write the document first).
 * Both are the exact bug class the Zero reviews in ADR-0032 describe.
 *
 * **The interval is validated HERE, before the batch is built, and that
 * ordering is load-bearing.** `firestore.rules` rejects an inverted, zero-length
 * or >14-day interval; a rejected document does not merely fail to save, it
 * fails the whole commit — so `fastStartedAt` would stay set and the user's
 * timer would run forever with no way to stop it. `isStorableFast` is the same
 * three conditions the rules check, exported from `packages/core` so the two
 * cannot drift. When it says no, the timer is cleared and no document is
 * written: an interval it rejects is a clock that went backwards or a timer left
 * running for a fortnight, and leaving someone stuck looking at a counter they
 * cannot stop is worse than dropping a record that was never a fast.
 *
 * `endedAt` is a parameter so a caller can end a fast at a corrected time
 * (ADR-0032 decision 3 — editing is the feature, not the polish); it defaults
 * to now, which is every call today.
 *
 * Resolves with a {@link BreakFastReceipt} so Today can offer Undo
 * (`undoBreakFast`) without re-reading anything.
 */
/** The archive id of the timer fast that started at `start`: one start, one
 *  document, however many times it is ended. */
export function fastDocId(start: Date): string {
  return `timer-${start.getTime()}`;
}

export async function breakFast(uid: string, endedAt?: Date, knownStart?: Date | null): Promise<BreakFastReceipt> {
  const end = endedAt ?? new Date();
  // The caller usually already holds the running fast's start (Today reads it
  // from the profile listener). Then there is nothing to read, and with a
  // memory-only cache that read was what failed offline: End and the Lock
  // Screen's End did nothing without signal (round-3 review B2).
  let start: Date | null;
  if (knownStart !== undefined) {
    start = knownStart;
  } else {
    const snap = await getDoc(userDoc(uid));
    const startedAt = snap.data()?.fastStartedAt as Timestamp | null | undefined;
    start = startedAt instanceof Timestamp ? startedAt.toDate() : null;
  }

  const batch = writeBatch(db);
  let fastId: string | null = null;
  if (start && isStorableFast(start, end)) {
    // The id is DERIVED from the fast's start, not minted (2026-10-15 audit):
    // a double tap, or the Lock Screen's End racing the in-app button, is the
    // same fast ending twice, and a fresh id per call archived it twice. Keyed
    // on the start, a repeat overwrites the one document (`set`, which the
    // `fasts` rule allows as create or update). The path already scopes it to
    // the account. Still known before the commit, so Undo can name it.
    const ref = doc(fastsCol(uid), fastDocId(start));
    fastId = ref.id;
    batch.set(ref, {
      startedAt: Timestamp.fromDate(start),
      endedAt: Timestamp.fromDate(end),
      source: 'timer',
    });
  }
  batch.update(userDoc(uid), { fastStartedAt: null, lastSeenAt: Timestamp.now() });
  const committed = batch.commit();
  // With the start known the write is local-first: the batch lands in the
  // cache at once and syncs later, so the receipt does not wait on a server
  // ack that never comes offline. Callers attach to `committed` for failures.
  if (knownStart !== undefined) return { fastId, startedAt: start, committed };
  await committed;
  return { fastId, startedAt: start, committed };
}

/**
 * What `breakFast` changed, which is exactly what `undoBreakFast` reverses:
 * the archived document's id (null when the interval was not storable and
 * nothing was written) and the `fastStartedAt` it cleared (null when no fast
 * was running, which makes the receipt a no-op).
 */
export interface BreakFastReceipt {
  fastId: string | null;
  startedAt: Date | null;
  /** The batch's commit — already settled unless the start was passed in. */
  committed?: Promise<void>;
}

/**
 * Put an ended fast back: the timer resumes from its ORIGINAL start and the
 * document `breakFast` archived is removed.
 *
 * Ending a fast was the one daily action on Today with no way back — a mis-tap
 * on End next to the water pills closed a 16-hour fast, and the only repair was
 * to find the archived record in History and re-type both instants. One batch
 * for the same reason `breakFast` is one: restoring the timer without removing
 * the record (or the reverse) would leave a fast counted twice or not at all.
 */
export async function undoBreakFast(uid: string, receipt: BreakFastReceipt): Promise<void> {
  if (!receipt.startedAt) return;
  const batch = writeBatch(db);
  if (receipt.fastId) batch.delete(doc(fastsCol(uid), receipt.fastId));
  batch.update(userDoc(uid), {
    fastStartedAt: Timestamp.fromDate(receipt.startedAt),
    lastSeenAt: Timestamp.now(),
  });
  await batch.commit();
}

/**
 * Every completed fast, newest-ended first.
 *
 * Bounded rather than unbounded, per ADR-0016 — this is a one-shot read for the
 * CSV export, not a listener, and an account that has fasted daily for years is
 * still a few hundred documents. `limit` is generous enough that no real export
 * is truncated and low enough that a corrupt account cannot pull an unbounded
 * read on a metered connection.
 */
export async function getFasts(uid: string, count = 2000): Promise<Fast[]> {
  const snap = await getDocs(query(fastsCol(uid), orderBy('endedAt', 'desc'), limit(count)));
  return snap.docs.map((d) => toFast(d.id, d.data()));
}

/**
 * Completed fasts that ended on or after `since` (ADR-0034, issue #98).
 *
 * **Range-bounded, and that is not optional.** The Trends card reads fourteen
 * days; an account that has fasted daily for two years holds ~700 documents in
 * this collection, and an unbounded second listener is how a read bill starts
 * (ADR-0033 §9). `endedAt` carries both the filter and the order, so this is a
 * single-field query and needs no composite index.
 *
 * Its own listener rather than a widening of `useCoreSnapshot`, per ADR-0016:
 * three screens would otherwise pay for a listener one screen reads. What
 * bounds the duplication is focus-gating, which the calling hook does.
 */
export function subscribeFastsSince(
  uid: string,
  since: Date,
  cb: (fasts: Fast[], meta?: SnapshotMeta) => void,
  onError?: (e: Error) => void,
): Unsub {
  return onSnapshot(
    query(
      fastsCol(uid),
      where('endedAt', '>=', Timestamp.fromDate(since)),
      orderBy('endedAt', 'desc'),
    ),
    { includeMetadataChanges: true },
    onChangedData((d) => toFast(d.id, d.data()), asList, cb),
    onError,
  );
}

/**
 * The days of slack either side of a day's own range that {@link
 * subscribeFastsAround} reads, so the editor has neighbours to check overlap
 * against (ADR-0032 decision 3).
 *
 * **Three, and it is a budget rather than a proof.** The exact query for "every
 * fast that could overlap this one" is `endedAt > ourStart AND endedAt <
 * ourEnd + 14d`, because a colliding fast can start just before ours and run
 * the full `MAX_FAST_MS` ceiling. Subscribing to a fortnight either side of
 * every day a user opens would be an unbounded-ish read on a metered
 * connection for a guard that fires almost never — the exact cost ADR-0033 §9
 * warns about, and ADR-0032 commits to this feature costing "effectively zero".
 *
 * So the window is three days, which covers every fast a person actually logs
 * (the longest plausible is a multi-day water fast of 48–72h) and misses only a
 * conflicting fast longer than that. The consequence is stated plainly because
 * it must not be discovered later: overlap detection is **best-effort**. It has
 * no false positives — a fast this window returns really does collide — only
 * false negatives beyond three days, and a missed collision writes a document
 * the rules accept and the user can still see and fix. The real interval
 * guarantee is `isStorableFast`, which is checked on every write regardless.
 */
const FAST_OVERLAP_WINDOW_DAYS = 3;

/**
 * Completed fasts in a window around one day — the editor's read.
 *
 * Separate from {@link subscribeFastsSince} rather than a widening of it, per
 * ADR-0016: Trends reads a trailing fortnight and the History day detail reads
 * a few days around one date, and collapsing them would make one screen pay for
 * the other's window. Both are range-bounded on `endedAt`, so both are
 * single-field queries needing no composite index.
 *
 * **It is bounded on `endedAt` while the caller filters on attribution**, and
 * those are not the same thing. A fast that ENDED on Tuesday can have started
 * on Monday, so a query bounded to Tuesday's own `dayRange` would silently drop
 * exactly the overnight fasts this feature exists to edit — the single most
 * likely implementation bug in ADR-0032, called out in its consequences. The
 * window here is deliberately wider than the day, and `fastsEndingOn` does the
 * attribution in pure code where it is tested.
 */
export function subscribeFastsAround(
  uid: string,
  dayStart: Date,
  dayEnd: Date,
  cb: (fasts: Fast[], meta?: SnapshotMeta) => void,
  onError?: (e: Error) => void,
): Unsub {
  const pad = FAST_OVERLAP_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  return onSnapshot(
    query(
      fastsCol(uid),
      where('endedAt', '>=', Timestamp.fromDate(new Date(dayStart.getTime() - pad))),
      where('endedAt', '<=', Timestamp.fromDate(new Date(dayEnd.getTime() + pad))),
      orderBy('endedAt', 'desc'),
    ),
    { includeMetadataChanges: true },
    onChangedData((d) => toFast(d.id, d.data()), asList, cb),
    onError,
  );
}

/**
 * Write a fast the user asserted by hand — the retroactive "I fasted 18 hours
 * yesterday" that no timer measured.
 *
 * `source: 'manual'` is not decoration. It is the same distinction
 * `dailySleep.source` draws, it is enumerated in `firestore.rules` rather than
 * trusted, and it is what stops a hand-entered interval from later being read
 * as something the app measured. Every write on this path sets it; nothing here
 * may write `'timer'`.
 *
 * Validated with `isStorableFast` before the write for the reason that function
 * documents — the rules reject an inverted, zero-length or >14-day interval,
 * and a caller that discovers this at commit time has already shown the user a
 * success. Throws rather than silently dropping, because unlike `breakFast`
 * there is no running timer to rescue: refusing an impossible interval loudly
 * is the correct outcome when a person typed it.
 */
export async function addFast(uid: string, startedAt: Date, endedAt: Date): Promise<void> {
  if (!isStorableFast(startedAt, endedAt)) throw new Error('fast/invalid-interval');
  await setDoc(doc(fastsCol(uid)), {
    startedAt: Timestamp.fromDate(startedAt),
    endedAt: Timestamp.fromDate(endedAt),
    source: 'manual',
  });
}

/**
 * Correct a stored fast's interval.
 *
 * **`setDoc`, not `updateDoc`, and that is load-bearing.** `isValidFast` is
 * written with `hasOnly` over the three fields, and rules validate the
 * POST-merge document — but a partial update of a legacy row that carries no
 * `source` would leave it absent, while a merge that kept an old `'timer'`
 * source would let a hand-edited fast keep claiming the timer measured it.
 * Replacing the document outright makes the stored shape exactly the three
 * fields the rules describe, every time, with the source telling the truth.
 *
 * A corrected fast is `'manual'` whatever it was before: once a human moved the
 * hands, the record is an assertion and no longer a measurement.
 */
export async function updateFast(
  uid: string,
  fastId: string,
  startedAt: Date,
  endedAt: Date,
): Promise<void> {
  if (!isStorableFast(startedAt, endedAt)) throw new Error('fast/invalid-interval');
  await setDoc(doc(fastsCol(uid), fastId), {
    startedAt: Timestamp.fromDate(startedAt),
    endedAt: Timestamp.fromDate(endedAt),
    source: 'manual',
  });
}

/**
 * Delete a stored fast.
 *
 * Hard delete, no tombstone. ADR-0032 keeps every fast the user ends and makes
 * no product judgement about length — but a fast the user says never happened
 * is not data to preserve, it is a mistake to remove, and a soft-deleted row
 * would have to be filtered out of `fastingWindow`, `completedFastHours` and
 * the CSV, which is three places for it to leak back into an average.
 */
export async function deleteFast(uid: string, fastId: string): Promise<void> {
  await deleteDoc(doc(fastsCol(uid), fastId));
}

function toFast(id: string, data: Record<string, unknown>): Fast {
  const startedAt = data.startedAt as Timestamp | undefined;
  const endedAt = data.endedAt as Timestamp | undefined;
  const source = data.source;
  return {
    id,
    startedAt: startedAt instanceof Timestamp ? startedAt.toDate() : new Date(NaN),
    endedAt: endedAt instanceof Timestamp ? endedAt.toDate() : new Date(NaN),
    ...(source === 'timer' || source === 'manual' ? { source } : {}),
  };
}

// ─── Profile ────────────────────────────────────────────────────
export function subscribeProfile(
  uid: string,
  cb: (profile: Profile | null, meta: { fromCache: boolean }) => void,
  onError?: (e: Error) => void,
): Unsub {
  // Timestamp → Date mapping is single-sourced in @macrolog/core
  // (`toDomainProfile`, shared with the PWA), which converts every
  // profile date field — not just the four this app formerly handled.
  //
  // De-duped like `onChangedData`, by comparing the raw document: a document
  // listener has no `docChanges()`. The profile drives `AuthContext`, so every
  // event it lets through re-renders each `useAuth()` consumer, and the local
  // write → server ack pair of one settings change was two of them.
  let last: { raw: string; fromCache: boolean } | undefined;
  return onSnapshot(
    userDoc(uid),
    { includeMetadataChanges: true },
    {
      // `fromCache` is passed through because the ABSENCE of a profile means
      // two completely different things depending on it. A server snapshot
      // saying the doc does not exist means "this user has not onboarded". A
      // cache-only snapshot saying the same thing means "I have not been able
      // to look" — and this app has no Firestore persistence, so on a cold
      // start with no network that is exactly what arrives.
      //
      // Collapsing the two sent existing users to onboarding whenever they
      // opened the app offline, where finishing the form would overwrite their
      // real targets. See `auth.tsx`.
      next: (snap) => {
        // Also the EARLIEST connectivity signal the app gets: this listener is
        // mounted by the auth provider at startup, well before Today's. The
        // routing gate needs to know whether it is offline before it decides
        // where to send someone.
        reportSnapshotMeta(snap.metadata.fromCache);
        const fromCache = snap.metadata.fromCache;
        const raw = snap.exists() ? JSON.stringify(snap.data()) : '';
        if (last && last.raw === raw && last.fromCache === fromCache) return;
        last = { raw, fromCache };
        cb(snap.exists() ? toDomainProfile(snap.data()) : null, { fromCache });
      },
      error: (e) => onError?.(e),
    },
  );
}

/** Idempotent profile bootstrap — mirrors the PWA's
 *  `FirebaseService.ensureUserProfile`. The web app creates `users/{uid}` on
 *  first sign-in; a user who signs up FIRST on mobile never hits that path, so
 *  without this their onboarding save (`saveOnboardingV2` = an `updateDoc`)
 *  writes to a non-existent doc and fails with "Could not save." Call on every
 *  sign-in. No email is stored (PII minimization — email lives only in Auth). */
/** How stale `lastSeenAt` may get before {@link ensureProfile} rewrites it. */
const LAST_SEEN_REFRESH_MS = 12 * 60 * 60 * 1000;

export async function ensureProfile(uid: string): Promise<void> {
  const ref = userDoc(uid);
  const snap = await getDoc(ref);
  if (snap.exists()) {
    // Refresh `timezoneOffsetMin` here, not just on the weekly-digest toggle.
    // This runs from `onAuthStateChanged`, so it fires on every cold start —
    // which is what makes it SELF-HEALING for the users who opted into the
    // digest before mobile wrote a timezone at all. Their profiles carry no
    // offset, and the server reads a missing one as UTC, so their Sunday
    // 10:00 recap arrives at 06:00 in Puerto Rico. Fixing it only on the
    // toggle would have left every existing opt-in broken until they
    // happened to flip the switch twice. Travel and DST correct themselves
    // for free.
    //
    // Guarded on `profileCompleted` because `firestore.rules` validates the
    // profile with `keys().hasOnly([...])` and `timezoneOffsetMin` is on the
    // COMPLETED list only — adding it to a doc still in the initial shape
    // fails both validators and would reject this write, killing the
    // `lastSeenAt` touch for everyone mid-onboarding.
    const data = snap.data();
    const offset = new Date().getTimezoneOffset();
    const completed = data?.['profileCompleted'] === true;
    // …but only when something would actually change (2026-10-21). This write
    // used to land on EVERY cold start, and the profile document is the one
    // the whole app listens to: the local write and its server ack were two
    // fresh profile objects through `AuthContext`, so every `useAuth()`
    // consumer (~51) and the three profile listeners re-rendered twice, during
    // the first second of the app, to record a timestamp nothing on screen
    // reads. `lastSeenAt` has no reader that needs it finer than a day — no
    // Cloud Function or admin view queries it (retention is measured off the
    // last `dailyLog`, `functions/src/retention.ts`; `public-profile.ts` only
    // ignores it), and the rules merely require it to be a timestamp — so 12 h
    // keeps "seen today" true. A moved timezone still writes at once: that
    // refresh is the self-healing above, and travel must not wait half a day.
    const seenMs = (data?.['lastSeenAt'] as { toMillis?: () => number } | undefined)?.toMillis?.();
    const stale = seenMs == null || Date.now() - seenMs >= LAST_SEEN_REFRESH_MS;
    const tzMoved = completed && data?.['timezoneOffsetMin'] !== offset;
    if (!stale && !tzMoved) return;
    const patch: Record<string, unknown> = { lastSeenAt: Timestamp.now() };
    if (completed) patch['timezoneOffsetMin'] = offset;
    await updateDoc(ref, patch);
    return;
  }
  const now = Timestamp.now();
  await setDoc(ref, { createdAt: now, lastSeenAt: now, profileCompleted: false });
}

/** Persist the 2-question onboarding. The patch shape is single-sourced in
 *  `@macrolog/core` (`toOnboardingV2Patch`) and shared with the PWA, so the two
 *  apps cannot drift — writes the manual heuristic targets, stamps completion,
 *  flips `profileCompleted`, and clears `targetsRefinedAt`. The profile doc
 *  already exists (created at sign-up), so this is an update. */
export async function saveOnboardingV2(uid: string, s: OnboardingV2Submission): Promise<void> {
  await updateDoc(userDoc(uid), toOnboardingV2Patch(s, CODEC));
}

/** Move the profile onto maintenance in one write — the "and now hold it"
 *  the wizard otherwise makes a whole rerun of. Patch shape is single-sourced
 *  in `@macrolog/core` (`toMaintenanceSwitchPatch`), which also says why the
 *  seed is rewritten from `currentWeightLb`. */
export async function switchToMaintenance(
  uid: string,
  profile: Profile,
  currentWeightLb: number,
): Promise<void> {
  await updateDoc(userDoc(uid), toMaintenanceSwitchPatch(profile, currentWeightLb, CODEC));
}

/** Portion-display unit system (`us` | `metric`). */
export async function setUnitSystem(uid: string, unitSystem: UnitSystem): Promise<void> {
  await updateDoc(userDoc(uid), { unitSystem });
}

/**
 * Move the user's day boundary (ADR-0030), taking effect TODAY and never
 * before it.
 *
 * The write is the whole history, not the new hour, because a boundary is a
 * temporal setting: past days keep the rule they were logged under. Going
 * through `setDayStartHour` is what enforces that — it appends, refuses a
 * `from` that is not after every entry on file, and returns the list unchanged
 * when the hour is already in force, so this is safe to call from an onPress
 * without the screen having to work out whether anything changed.
 *
 * `current` is passed in rather than re-read: the caller already holds the
 * profile from the auth context, and a read-modify-write here would race the
 * snapshot that is about to deliver the same document.
 */
export async function setDayStartHour(
  uid: string,
  current: DayBoundary,
  hour: number,
  today: DateKey = dayKeyAt(new Date(), MIDNIGHT),
): Promise<void> {
  const next = coreSetDayStartHour(current, today, hour);
  if (next === current) return;
  await updateDoc(userDoc(uid), { dayBoundary: next.map((c) => ({ from: c.from, hour: c.hour })) });
}

/** Personal daily-calorie safety floor (kcal). The measured/formula TDEE
 *  target never drops below this (see packages/core tdee.ts clamp). Pass null
 *  to clear it (reverts the clamp to the 1500 default). */
export async function setCalorieFloor(uid: string, floor: number | null): Promise<void> {
  await updateDoc(userDoc(uid), { calorieFloor: floor == null ? deleteField() : floor });
}

/** Personal daily-protein safety floor (grams). Whichever protein target the
 *  chain produces — live g/kg, frozen manual snapshot, or the 1.6 g/kg default
 *  — is lifted to at least this (see packages/core targets.ts). Pass null to
 *  clear it; unlike the calorie floor there is no default, so cleared means no
 *  floor at all. */
export async function setProteinFloor(uid: string, floor: number | null): Promise<void> {
  await updateDoc(userDoc(uid), { proteinFloor: floor == null ? deleteField() : floor });
}

/** UI language (`en` | `es-PR`). Shared with the PWA's Transloco active lang
 *  + server-side email locale. */
export async function setPreferredLocale(uid: string, preferredLocale: string): Promise<void> {
  await updateDoc(userDoc(uid), { preferredLocale });
}

/** Expo push token for the silent OTA pre-download push (#114). Written by
 *  `registerPushToken` once per session; pass null to clear it (the field is
 *  deleted, matching the rules' "absent or string" shape). Client-writable in
 *  `firestore.rules` — the device is the only party that knows its own token. */
export async function setExpoPushToken(uid: string, token: string | null): Promise<void> {
  await updateDoc(userDoc(uid), { expoPushToken: token == null ? deleteField() : token });
}

/** Opt in/out of the Sunday weekly recap email (sent server-side by a CF).
 *  Off by default; `lastWeeklyDigestSentAt` is server-stamped, never written
 *  by the client.
 *
 *  Writes `timezoneOffsetMin` alongside — mirrors the PWA's
 *  `FirebaseService.setWeeklyDigestOptIn`. Without it the digest CF falls back
 *  to offset 0, so it fired at **10:00 UTC** for every mobile-only user (06:00
 *  in Puerto Rico, 03:00 on the US west coast) instead of their local Sunday
 *  morning. Nothing else in this app wrote the field, so mobile opt-ins had
 *  never carried a timezone at all. Refreshed on each toggle so travel and DST
 *  correct themselves. */
// ─── Milestones ─────────────────────────────────────────────────
// users/{uid}/milestones/{key} = { earnedAt }
//
// The KEY IS THE DOCUMENT ID, which is what makes the write idempotent: a
// repeat attempt addresses the same document rather than creating a second
// entry. `firestore.rules` then denies the update outright (`allow update: if
// false`), so the repeat FAILS — deliberately. That is the write-once
// guarantee, and it is why `recordMilestone` swallows its own rejection: a
// denial here is the normal outcome of a race, not an error worth surfacing.
//
// There is no `seenAt` field and no dismissal state. The Today row renders
// while `earnedAt` falls inside the current day and expires by itself, so
// "have we shown this yet" is answered by the clock instead of by a second
// write. See packages/core/src/milestones.ts for why the surface is shaped
// that way rather than as a badge wall.
const milestonesCol = (uid: string) => collection(db, 'users', uid, 'milestones');

export function subscribeMilestones(
  uid: string,
  cb: (earned: Record<string, Date>, meta?: SnapshotMeta) => void,
  onError?: (e: Error) => void,
): Unsub {
  return onSnapshot(
    milestonesCol(uid),
    { includeMetadataChanges: true },
    onChangedData(
      (d) => {
        const at = d.data()?.earnedAt;
        return at instanceof Timestamp ? at.toDate() : null;
      },
      asMap,
      cb,
    ),
    onError,
  );
}

/**
 * Record a milestone. Idempotent, fire-and-forget, and **never batched with a
 * domain write.**
 *
 * That last point is the one with teeth. `breakFast` is a batch, and #97's fix
 * documents what a rejected member does to one: the whole commit fails. If a
 * milestone write were batched with the meal, workout or fast that earned it, a
 * rules rejection here would roll back the thing the user actually did. A
 * missed milestone is a non-event; a lost meal is a bug report.
 *
 * ## The return value, and why it is trustworthy
 *
 * `true` means this call is what created the document — a NEWLY earned
 * milestone — and that is sound only because `firestore.rules` has no `update`
 * rule for this collection: the key is the doc id and a second `setDoc` is
 * denied, not merged. So success cannot mean "overwrote the one from last
 * week". Callers use it to fire a one-time celebration (`recordPositiveMoment`)
 * without first reading the record back.
 *
 * `false` covers both "already on file" and "offline"; neither is an error and
 * neither is worth distinguishing here — the caller's fallback is to try again
 * next time, which every call site already does by construction.
 */
export async function recordMilestone(uid: string, key: string): Promise<boolean> {
  try {
    await setDoc(doc(milestonesCol(uid), key), { earnedAt: Timestamp.now() });
    return true;
  } catch {
    // Already recorded (rules deny the update), or offline. Both are fine.
    return false;
  }
}

/**
 * Has this account ever completed a fast? One `limit(1)` read.
 *
 * Callers gate this behind "the milestone is not already recorded", so an
 * account that has earned it never pays for the probe again.
 */
export async function hasAnyCompletedFast(uid: string): Promise<boolean> {
  const snap = await getDocs(query(fastsCol(uid), limit(1)));
  return !snap.empty;
}

/** Has this account ever finished a workout? Same gating rule as above. */
export async function hasAnyCompletedWorkout(uid: string): Promise<boolean> {
  const snap = await getDocs(
    query(
      collection(db, 'users', uid, 'workoutSessions'),
      where('status', '==', 'completed'),
      limit(1),
    ),
  );
  return !snap.empty;
}

/**
 * When the first fast ended and the first workout was finished — the real
 * dates behind two milestones the first-run backfill stamped with the day it
 * ran (S25 r5, the Milestones archive). Read only for a backfilled row, once
 * per visit.
 *
 * Fasts: every document is a completed fast, and `endedAt` ascending is a
 * single-field index. Workouts: status + `timestamp` ascending has no
 * composite index, so this reads the five oldest sessions and takes the first
 * completed one; an account whose five oldest were all discarded gets null,
 * and the row keeps saying "Earned" without a date.
 */
export async function getFirstFastEndedAt(uid: string): Promise<Date | null> {
  const snap = await getDocs(query(fastsCol(uid), orderBy('endedAt', 'asc'), limit(1)));
  const d = snap.docs[0];
  if (!d) return null;
  const at = toFast(d.id, d.data()).endedAt;
  return Number.isNaN(at.getTime()) ? null : at;
}

export async function getFirstWorkoutAt(uid: string): Promise<Date | null> {
  const snap = await getDocs(
    query(collection(db, 'users', uid, 'workoutSessions'), orderBy('timestamp', 'asc'), limit(5)),
  );
  for (const d of snap.docs) {
    const data = d.data();
    if (data.status === 'completed' && data.timestamp instanceof Timestamp) return data.timestamp.toDate();
  }
  return null;
}

/** Travel mode (2026-10-26): replace the whole `travelPeriods` list — the
 *  Settings editor owns it. An empty list deletes the field. Callers pass
 *  cleaned periods (core `travelPeriodsOf`); the rules only cap the length. */
export async function setTravelPeriods(uid: string, periods: readonly TravelPeriod[]): Promise<void> {
  await updateDoc(userDoc(uid), {
    travelPeriods: periods.length ? periods.map((p) => JSON.parse(JSON.stringify(p))) : deleteField(),
  });
}

/** The one-time "kg or lb?" question was answered (core `UnitAsk`): delete it. */
export async function clearUnitAsk(uid: string): Promise<void> {
  await updateDoc(userDoc(uid), { unitAsk: deleteField() });
}

/** The unit an exercise was last used in, per gym (core `Exercise.unitByGym`) —
 *  the whole map, since gym names are not safe field-path segments. */
export async function setExerciseUnitByGym(uid: string, id: string, map: Partial<Record<string, 'kg' | 'lb'>>): Promise<void> {
  await ackOrQueued(updateDoc(exerciseDoc(uid, id), { unitByGym: { ...map } }));
}

/** Settings → Daily targets → "Protein first" (2026-11-20; core
 *  `protein-first.ts`). Presentation only: no target changes. Needs the
 *  2026-11-20 rules (`proteinFirst`). */
export async function setProteinFirst(uid: string, on: boolean): Promise<void> {
  await updateDoc(userDoc(uid), { proteinFirst: on });
}

/** Settings → Training (progression engine, 2026-10-07). Only the keys
 *  passed are written; `volumeGateLb: null` clears the gate. Absent fields
 *  read as cut / auto-apply off / no gate (core `Profile`). */
export async function setTrainingSettings(
  uid: string,
  patch: {
    /** `null` deletes the override, and the phase follows the goal again. */
    trainingPhase?: TrainingPhase | null;
    autoApplyProgression?: boolean;
    /** Body weight in lb; `null` deletes it. */
    volumeGateLb?: number | null;
    /** "2.5-lb steps" for dumbbells (Program v2.1). */
    dumbbellHalfSteps?: boolean;
    /** Accept a deload week (a `Date`), or end one (`null`). */
    deloadStartedAt?: Date | null;
  },
): Promise<void> {
  const body: Record<string, unknown> = {};
  if (patch.dumbbellHalfSteps !== undefined) body['dumbbellHalfSteps'] = patch.dumbbellHalfSteps;
  if (patch.deloadStartedAt !== undefined) body['deloadStartedAt'] = patch.deloadStartedAt === null ? deleteField() : Timestamp.fromDate(patch.deloadStartedAt);
  if (patch.trainingPhase !== undefined) body['trainingPhase'] = patch.trainingPhase === null ? deleteField() : patch.trainingPhase;
  if (patch.autoApplyProgression !== undefined) body['autoApplyProgression'] = patch.autoApplyProgression;
  if (patch.volumeGateLb !== undefined) body['volumeGateLb'] = patch.volumeGateLb === null ? deleteField() : patch.volumeGateLb;
  if (Object.keys(body).length === 0) return;
  await updateDoc(userDoc(uid), body);
}

export async function setWeeklyDigestOptIn(uid: string, on: boolean): Promise<void> {
  await updateDoc(userDoc(uid), {
    weeklyDigestOptIn: on,
    timezoneOffsetMin: new Date().getTimezoneOffset(),
  });
}

/** Promote the 2-question onboarding to a full Mifflin–St Jeor TDEE. Mirrors
 *  FirebaseService.saveRefinedTargets: writes the profile fields, DELETES the
 *  manual heuristic targets so the TDEE chain falls through to formula mode,
 *  and stamps `targetsRefinedAt`. (proteinPerKg omitted in mobile v1 — leaves
 *  the 1.6 g/kg floor.) */
export async function saveRefinedTargets(uid: string, s: RefineTargetsSubmission): Promise<void> {
  const now = Timestamp.now();
  await updateDoc(userDoc(uid), {
    heightIn: s.heightIn,
    age: s.age,
    sex: s.sex,
    activityLevel: s.activityLevel,
    // The bucket stays the user's stated answer; the multiplier is what the
    // formula estimate actually uses (ADR-0024). `undefined` leaves whatever
    // is stored alone -- only an explicit number or null touches the field, so
    // a plain Refine save cannot silently drop a good multiplier.
    ...(s.activityMultiplier === undefined
      ? {}
      : { activityMultiplier: s.activityMultiplier === null ? deleteField() : s.activityMultiplier }),
    // Goal and pace moved to Daily targets (S25 SET-3): Refine ("About you")
    // sends neither, and an absent pair leaves both untouched.
    ...goalPacePatch(s.goalDirection, s.targetPaceLbsPerWeek),
    // The mode is NOT touched (2026-10-15). This wrote `targetMode: 'auto'`
    // on the theory that refining is a request to be automatic — but Daily
    // targets owns the mode now, and a user on their own numbers who came
    // here to fix their height was silently put back on the estimator. Refine
    // changes the INPUTS to the automatic number; whether that number is the
    // one in charge is Daily targets' question.
    targetsRefinedAt: now,
    lastSeenAt: now,
  });
}

/** Switch between estimator-driven and user-typed targets, and store the
 *  numbers. Per-field: pass `null` for a value to hand THAT number back to
 *  the estimator while leaving the other one custom. Writing a value while
 *  `mode` is `'auto'` is legal and inert — it is how the editor keeps a
 *  number the user may want back without acting on it. */
export async function saveTargetMode(
  uid: string,
  mode: TargetMode,
  targets: {
    calories?: number | null;
    protein?: number | null;
    goalWeightLb?: number | null;
    /** The goal and its pace (Daily targets since S25 SET-3). Absent = untouched. */
    goalDirection?: GoalDirection;
    paceLbsPerWeek?: number;
  } = {},
): Promise<void> {
  const patch: Record<string, unknown> = { targetMode: mode, lastSeenAt: Timestamp.now() };
  // The goal weight lives in two fields (core `toOnboardingV2Patch`): written
  // and cleared together, or a stale one shadows the other. Absent = untouched.
  if (targets.goalWeightLb !== undefined) {
    const v = targets.goalWeightLb == null ? deleteField() : targets.goalWeightLb;
    patch['targetWeightLbs'] = v;
    patch['goalWeightLbs'] = v;
  }
  if (targets.calories !== undefined) {
    patch['manualCaloriesTarget'] = targets.calories == null ? deleteField() : targets.calories;
  }
  if (targets.protein !== undefined) {
    patch['manualProteinTarget'] = targets.protein == null ? deleteField() : targets.protein;
  }
  // Last, so a goal of Maintain clears a goal weight sent beside it.
  Object.assign(patch, goalPacePatch(targets.goalDirection, targets.paceLbsPerWeek));
  await updateDoc(userDoc(uid), patch);
}

/**
 * The goal and pace fields, as both target writers store them (Refine wrote
 * them until S25 SET-3; Daily targets does now). Either half absent leaves
 * its field alone. Maintain stores a zero pace and has no goal weight —
 * cleared in both legacy fields, as the wizard and the maintenance switch do,
 * or a stale one keeps Body's progress bar measuring toward a goal that no
 * longer exists.
 */
function goalPacePatch(goalDirection: GoalDirection | undefined, pace: number | undefined): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  if (pace !== undefined) patch['targetPaceLbsPerWeek'] = goalDirection === 'maintain' ? 0 : clampCutPace(pace);
  if (goalDirection) patch['goalDirection'] = goalDirection;
  if (goalDirection === 'maintain') {
    patch['targetWeightLbs'] = deleteField();
    patch['goalWeightLbs'] = deleteField();
  }
  return patch;
}

/** Append `hiddenRecentLabels` to the profile. Mirrors the PWA's
 *  `FirebaseService.hideRecentLabel` — the next array is computed by the
 *  caller (the hook holds the live profile) and written whole, so this
 *  stays a single field write the rules already permit. */
export async function setHiddenRecentLabels(uid: string, labels: string[]): Promise<void> {
  await updateDoc(userDoc(uid), { hiddenRecentLabels: labels });
}

// ─── Meal presets ───────────────────────────────────────────────
// users/{uid}/presets/{id} — quick-add templates. Shape mirrors the PWA
// FirestoreLedgerCore.addPreset (name + calories required; macros optional).
function toPreset(id: string, data: Record<string, unknown>): MealPreset {
  return {
    id,
    name: (data['name'] as string) ?? '',
    calories: (data['calories'] as number) ?? 0,
    protein: data['protein'] as number | undefined,
    carbs: data['carbs'] as number | undefined,
    fat: data['fat'] as number | undefined,
  };
}

export function subscribePresets(
  uid: string,
  cb: (presets: MealPreset[], meta?: SnapshotMeta) => void,
  onError?: (e: Error) => void,
): Unsub {
  return onSnapshot(
    presetsCol(uid),
    { includeMetadataChanges: true },
    onChangedData((d) => toPreset(d.id, d.data()), asList, cb),
    onError,
  );
}

export async function addPreset(uid: string, preset: Omit<MealPreset, 'id'>): Promise<string> {
  return createDoc(presetsCol(uid), toPresetDoc(preset));
}

/**
 * Add a preset at an id minted NOW, before any network: the caller can offer
 * Undo (delete by that id) at once. `addPreset` resolves its id only on the
 * server's ack, which offline is never — so a receipt keyed on it never came.
 */
export function addPresetNow(
  uid: string,
  preset: Omit<MealPreset, 'id'>,
): { id: string; written: Promise<void> } {
  const ref = doc(presetsCol(uid));
  return { id: ref.id, written: setDoc(ref, toPresetDoc(preset) as unknown as Record<string, unknown>) };
}

/**
 * Rewrite a preset's numbers IN PLACE, at its own id — so a widget or tile
 * slot that points at it keeps pointing at it (S25 r3 ADD-2: the diary said
 * 312 kcal where the same name in Quick add still logged 280). The whole doc is
 * set, as on create, so `isValidPreset` sees the same shape.
 */
export function setPresetNow(uid: string, id: string, preset: Omit<MealPreset, 'id'>): Promise<void> {
  return setDoc(presetDoc(uid, id), toPresetDoc(preset) as unknown as Record<string, unknown>);
}

export async function deletePreset(uid: string, id: string): Promise<void> {
  await deleteDoc(presetDoc(uid, id));
}

// ─── Custom foods (My Foods library, ADR-0013) ──────────────────
// users/{uid}/customFoods/{id} — a saved, portionable food. Shape + Date⇄
// Timestamp mapping mirror FirestoreLedgerCore.getCustomFoods/addCustomFood so
// both apps share the collection and pass the isValidCustomFood rule. Barcode-
// sourced foods upsert at the barcode doc id (caller passes it for de-dup);
// others auto-id.
const customFoodsCol = (uid: string) => collection(db, 'users', uid, 'customFoods');
const customFoodDoc = (uid: string, id: string) => doc(db, 'users', uid, 'customFoods', id);

export function subscribeCustomFoods(
  uid: string,
  cb: (foods: CustomFood[], meta?: SnapshotMeta) => void,
  onError?: (e: Error) => void,
): Unsub {
  return onSnapshot(
    customFoodsCol(uid),
    { includeMetadataChanges: true },
    onChangedData((d) => toCustomFood(d.id, d.data()), asList, cb),
    onError,
  );
}

export async function addCustomFood(
  uid: string,
  food: Omit<CustomFood, 'id'>,
  id?: string | null,
): Promise<string> {
  const data = toCustomFoodDoc(food, CODEC);
  if (id) {
    await setDoc(customFoodDoc(uid, id), data);
    return id;
  }
  return createDoc(customFoodsCol(uid), data);
}

export async function deleteCustomFood(uid: string, id: string): Promise<void> {
  await deleteDoc(customFoodDoc(uid, id));
}

// ─── Body measurements ──────────────────────────────────────────
// users/{uid}/measurements/{id} — { timestamp, waist?, chest?, bicep?,
// hip?, neck? } in inches. Shape mirrors FirestoreLedgerCore.addMeasurement.
/** Live-subscribe to the latest `count` measurement rows, newest-first. */
export function subscribeMeasurements(
  uid: string,
  count: number,
  cb: (measurements: Measurement[]) => void,
  onError?: (e: Error) => void,
): Unsub {
  const q = query(measurementsCol(uid), orderBy('timestamp', 'desc'), limit(count));
  return onSnapshot(q, (snap) => cb(snap.docs.map((d) => toMeasurement(d.id, d.data()))), onError);
}

/**
 * Every measurement since `since`, newest first — bounded by TIME, not rows.
 * The composition view (ADR-0043) looks back 182 days for a DXA pair; a row
 * cap there could push the older scan out on a heavy measurer and the estimate
 * would quietly fall back to tapes. Single-field range + order: no index.
 */
export function subscribeMeasurementsSince(
  uid: string,
  since: Date,
  cb: (measurements: Measurement[]) => void,
  onError?: (e: Error) => void,
): Unsub {
  const q = query(measurementsCol(uid), where('timestamp', '>=', Timestamp.fromDate(since)), orderBy('timestamp', 'desc'));
  return onSnapshot(q, (snap) => cb(snap.docs.map((d) => toMeasurement(d.id, d.data()))), onError);
}

export async function addMeasurement(uid: string, entry: MeasurementInput): Promise<string> {
  return createDoc(measurementsCol(uid), toMeasurementDoc(entry, CODEC));
}

/**
 * Add a measurement at a caller-minted id — the durable queue's primitive
 * (`pending-body.ts`). Same reason `addLogWithId` exists: a write that is
 * retried after a lost ack must land on the SAME document, or the replay is a
 * second row. `timestamp` defaults to now, like {@link addMeasurement}; a
 * parked row passes the instant the user saved it so a flush days later does
 * not re-date it.
 */
export async function addMeasurementWithId(
  uid: string,
  id: string,
  entry: MeasurementInput,
  at?: Date,
): Promise<void> {
  await setDoc(measurementDoc(uid, id), toMeasurementDoc(entry, CODEC, at ?? new Date()));
}

/** Edits an existing measurement in place. `toMeasurementPatch` keeps the
 *  original `timestamp` (the row must not jump to today) and deletes fields the
 *  user cleared, so an accidental waist entry can be removed rather than frozen
 *  into the body-fat estimate forever. Same writer the PWA uses. */
export async function updateMeasurement(
  uid: string,
  id: string,
  entry: MeasurementInput,
  /** A NEW date for the row, when the sheet's date stepper moved it (Body
   *  review, U9). Omitted, the row keeps its original timestamp — the rule
   *  above, unchanged for every existing caller. */
  at?: Date,
): Promise<void> {
  const patch = toMeasurementPatch(entry, CODEC) as Record<string, unknown>;
  if (at) patch.timestamp = Timestamp.fromDate(at);
  await updateDoc(measurementDoc(uid, id), patch);
}

export async function deleteMeasurement(uid: string, id: string): Promise<void> {
  await deleteDoc(measurementDoc(uid, id));
}

// ─── Train tab (workouts, ADR-0007) ─────────────────────────────
// Three collections, shapes mirror FirestoreLedgerCore + the firestore.rules
// validators (isValidExercise / isValidWorkoutSession):
//   users/{uid}/exercises/{id}        — { name, muscles[], defaultCues[], logStyle?, createdAt }
//   users/{uid}/workoutSessions/{id}  — { status, timestamp, exercises[], …, createdAt, updatedAt }
//   users/{uid}/workoutTemplates/{id}  — { name, exercises[], …, createdAt, updatedAt }
// Firestore rejects `undefined`, so every write is run through
// pruneUndefined first.
const exercisesCol = (uid: string) => collection(db, 'users', uid, 'exercises');
const exerciseDoc = (uid: string, id: string) => doc(db, 'users', uid, 'exercises', id);
const sessionsCol = (uid: string) => collection(db, 'users', uid, 'workoutSessions');
const sessionDoc = (uid: string, id: string) => doc(db, 'users', uid, 'workoutSessions', id);
const templatesCol = (uid: string) => collection(db, 'users', uid, 'workoutTemplates');
const templateDoc = (uid: string, id: string) => doc(db, 'users', uid, 'workoutTemplates', id);

/** Recursively drop undefined-valued keys (Firestore rejects undefined).
 *  Delegates to the shared core pruner, binding this edge's SDK `Timestamp`
 *  as an opaque leaf (core guards `Date` built-in). Single-sourced with the
 *  PWA adapter — see @macrolog/core. */
function pruneUndefined<T>(value: T): T {
  return pruneUndefinedCore(value, (v) => v instanceof Timestamp);
}

/**
 * How long a Train catalog/template write is waited on before the caller moves
 * on with the write still queued.
 *
 * The RN SDK resolves a write only on the server's ack, so on a dead gym
 * connection every `await` below sat until the signal came back — the
 * template editor and the exercise sheet said "Saving…" forever (Train review,
 * 2026-10-04). The write is already applied to the local view the moment it
 * is issued (the listeners see it), so the screen can move on; what waiting
 * buys is hearing a REFUSAL, which arrives in well under this when online.
 * Offline (as `connectivity.ts` already knows) there is nothing to wait for.
 */
const TRAIN_WRITE_PATIENCE_MS = 4000;

/** Resolve on the ack, or once waiting stops being useful — whichever is
 *  first. A refusal inside the window still rejects; one after it is
 *  recorded by the wrapper's breadcrumb and otherwise dropped, since nobody
 *  is waiting on it any more. */
async function ackOrQueued(write: Promise<void>): Promise<void> {
  write.catch(() => {});
  let timer: ReturnType<typeof setTimeout> | undefined;
  const patience = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, isOffline() ? 0 : TRAIN_WRITE_PATIENCE_MS);
  });
  try {
    await Promise.race([write, patience]);
  } finally {
    clearTimeout(timer);
  }
}

// ── Exercise catalog ──
export function subscribeExercises(
  uid: string,
  cb: (exercises: Exercise[], meta?: SnapshotMeta) => void,
  onError?: (e: Error) => void,
): Unsub {
  return onSnapshot(
    query(exercisesCol(uid), orderBy('name')),
    { includeMetadataChanges: true },
    onChangedData((d) => toExercise(d.id, d.data()), asList, cb),
    onError,
  );
}

export async function addExercise(uid: string, draft: ExerciseDraft): Promise<string> {
  // The id is minted here (what `createDoc` does), so it is known before the
  // ack and an add mid-workout offline does not wait on one.
  const ref = doc(exercisesCol(uid));
  await ackOrQueued(setDoc(ref, pruneUndefined(toExerciseDoc(draft, CODEC))));
  return ref.id;
}

export async function editExercise(
  uid: string,
  id: string,
  patch: ExercisePatch,
): Promise<void> {
  // `null` on a lift setting means "back to the default" (the inferred
  // category, the category's rep range, no entered steps, ...): a field
  // delete, attached AFTER pruning so the sentinel is never walked as a plain
  // object.
  const values: Record<string, unknown> = {};
  const deletes: Record<string, ReturnType<typeof deleteField>> = {};
  for (const [key, value] of Object.entries(patch)) {
    if (value === null && (CLEARABLE_EXERCISE_FIELDS as readonly string[]).includes(key)) deletes[key] = deleteField();
    else values[key] = value;
  }
  await ackOrQueued(updateDoc(exerciseDoc(uid, id), { ...pruneUndefined(values), ...deletes }));
}

/** The catalog fields {@link editExercise} deletes on `null` — every one is
 *  optional on the doc and has a default the engine falls back to. */
const CLEARABLE_EXERCISE_FIELDS = [
  'targetRepBand', 'category', 'repRange', 'availableLoads',
  'smithBarEffectiveLb', 'loadable', 'microplates',
] as const satisfies readonly (keyof ExercisePatch)[];

export async function deleteExercise(uid: string, id: string): Promise<void> {
  await ackOrQueued(deleteDoc(exerciseDoc(uid, id)));
}

/** Merge catalog exercise `fromId` (victim) into `toId` (survivor): rewrite
 *  every session and template that references the victim to point at the
 *  survivor (snapshotting the survivor's name), then delete the victim doc.
 *  Mirrors FirestoreLedgerCore.mergeExercises — batched in BATCH_CHUNK ops. */
export async function mergeExercises(uid: string, fromId: string, toId: string): Promise<void> {
  if (fromId === toId) return;
  const survivor = await getDoc(exerciseDoc(uid, toId));
  const toName = survivor.data()?.['name'] as string | undefined;

  const remap = (arr: unknown): TemplateExercise[] | null => {
    let changed = false;
    const next = ((arr as TemplateExercise[]) ?? []).map((ex) => {
      if (ex.exerciseId === fromId) {
        changed = true;
        return { ...ex, exerciseId: toId, name: toName ?? ex.name };
      }
      return ex;
    });
    return changed ? next : null;
  };

  const [sessSnap, tplSnap] = await Promise.all([getDocs(sessionsCol(uid)), getDocs(templatesCol(uid))]);
  const ops: { ref: ReturnType<typeof doc>; exercises: TemplateExercise[] }[] = [];
  for (const d of [...sessSnap.docs, ...tplSnap.docs]) {
    const exercises = remap(d.data()['exercises']);
    if (exercises) ops.push({ ref: d.ref, exercises });
  }

  for (let i = 0; i < ops.length; i += BATCH_CHUNK) {
    const batch = writeBatch(db);
    for (const op of ops.slice(i, i + BATCH_CHUNK)) {
      batch.update(op.ref, pruneUndefined({ exercises: op.exercises, updatedAt: Timestamp.now() }));
    }
    await batch.commit();
  }
  await deleteDoc(exerciseDoc(uid, fromId));
}

// ── Templates ──
// users/{uid}/workoutTemplates/{id} — { name, notes?, restMiniSec?,
// restClusterSec?, exercises[], createdAt, updatedAt } (rules
// isValidWorkoutTemplate). Mirrors FirestoreLedgerCore add/update/delete.
export function subscribeTemplates(
  uid: string,
  cb: (templates: WorkoutTemplate[], meta?: SnapshotMeta) => void,
  onError?: (e: Error) => void,
): Unsub {
  return onSnapshot(
    query(templatesCol(uid), orderBy('updatedAt', 'desc')),
    { includeMetadataChanges: true },
    onChangedData((d) => toTemplate(d.id, d.data()), asList, cb),
    onError,
  );
}

export async function addTemplate(uid: string, draft: TemplateDraft): Promise<string> {
  const ref = doc(templatesCol(uid));
  await ackOrQueued(setDoc(ref, pruneUndefined(toTemplateDoc(draft, CODEC))));
  return ref.id;
}

export async function updateTemplate(uid: string, id: string, draft: TemplateDraft): Promise<void> {
  // Full overwrite of mutable fields + bump updatedAt; createdAt untouched by
  // merge. A merge-update of `exercises` would union arrays, so the patch
  // carries the whole template doc.
  const data = pruneUndefined(toTemplatePatch(draft, CODEC));
  await ackOrQueued(setDoc(templateDoc(uid, id), data, { merge: true }));
}

export async function deleteTemplate(uid: string, id: string): Promise<void> {
  await ackOrQueued(deleteDoc(templateDoc(uid, id)));
}

// Archive, never delete (2026-10-24): an archived template leaves Start's list
// and the rotation (`isArchivedTemplate`), but its sessions keep pointing at it
// by `templateId`, so history, PRs and the engine's reads are untouched. A
// field write, not a merge of the body — nothing else on the doc moves.
// Rules: `isValidWorkoutTemplate` allows `archivedAt` as a timestamp or absent.
export async function archiveTemplate(uid: string, id: string): Promise<void> {
  await ackOrQueued(updateDoc(templateDoc(uid, id), { archivedAt: serverTimestamp(), updatedAt: serverTimestamp() }));
}

export async function unarchiveTemplate(uid: string, id: string): Promise<void> {
  await ackOrQueued(updateDoc(templateDoc(uid, id), { archivedAt: deleteField(), updatedAt: serverTimestamp() }));
}

// ── Template drafts (2026-10-11) ──
// users/{uid}/templateDrafts/{id} — { draftOf, label, status, template,
// previous?, activatedAt?, revertedAt?, createdAt, updatedAt } (rules
// isValidTemplateDraft). A superset version of a live template, kept OUT of
// `workoutTemplates` so binaries that list that collection never show it.
const draftsCol = (uid: string) => collection(db, 'users', uid, 'templateDrafts');
const draftDoc = (uid: string, id: string) => doc(db, 'users', uid, 'templateDrafts', id);

function toBody(v: unknown): TemplateBody | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const b = v as TemplateBody;
  return { ...b, exercises: (b.exercises ?? []).map((e) => ({ ...e, plannedSets: e.plannedSets ?? [] })) };
}

function isAutoActivate(v: unknown): v is { afterTemplateId: string; after: string } {
  const a = v as { afterTemplateId?: unknown; after?: unknown } | null | undefined;
  return typeof a?.afterTemplateId === 'string' && typeof a?.after === 'string';
}

function toTemplateDraftDoc(id: string, data: Record<string, unknown>): TemplateDraftDoc {
  const at = (v: unknown) => (v instanceof Timestamp ? v.toDate() : new Date(0));
  const previous = toBody(data['previous']);
  return {
    id,
    draftOf: String(data['draftOf'] ?? ''),
    label: String(data['label'] ?? ''),
    status: data['status'] === 'active' ? 'active' : 'draft',
    template: toBody(data['template']) ?? { name: '', exercises: [] },
    ...(previous ? { previous } : {}),
    ...(typeof data['activatedAt'] === 'string' ? { activatedAt: data['activatedAt'] } : {}),
    ...(typeof data['revertedAt'] === 'string' ? { revertedAt: data['revertedAt'] } : {}),
    // Program v2 (2026-10-11): `program.ts`.
    ...(data['program'] === 'v2' ? { program: 'v2' as const } : {}),
    ...(typeof data['reason'] === 'string' ? { reason: data['reason'] } : {}),
    ...(Array.isArray(data['keepBaselines']) ? { keepBaselines: (data['keepBaselines'] as unknown[]).filter((x): x is string => typeof x === 'string') } : {}),
    ...(isAutoActivate(data['autoActivate']) ? { autoActivate: data['autoActivate'] } : {}),
    ...(typeof data['autoActivatedAt'] === 'string' ? { autoActivatedAt: data['autoActivatedAt'] } : {}),
    createdAt: at(data['createdAt']),
    updatedAt: at(data['updatedAt']),
  };
}

/**
 * Drafts, oldest first. A refused or failed read never blanks a list already
 * delivered — while a draft is active that list is the way back — and before
 * the first answer it delivers an empty list rather than an error: drafts are
 * optional, and a failure here must not read as Train failing to load.
 */
export function subscribeTemplateDrafts(uid: string, cb: (drafts: TemplateDraftDoc[]) => void): Unsub {
  let delivered = false;
  return onSnapshot(
    query(draftsCol(uid), orderBy('createdAt', 'asc')),
    (snap) => {
      delivered = true;
      cb(snap.docs.map((d) => toTemplateDraftDoc(d.id, d.data())));
    },
    () => {
      if (!delivered) cb([]);
    },
  );
}

/** One draft swap: the body that goes into the live template, and what the
 *  draft keeps — the replaced straight-set body on activation, the superset
 *  body (as it stood) on revert. */
export interface DraftSwapWrite {
  mode: 'activate' | 'revert';
  draftId: string;
  templateId: string;
  body: TemplateBody;
  /** activate: the replaced body (kept for the way back); revert: the superset body. */
  kept: TemplateBody;
}

/**
 * Commit one or more draft swaps in ONE batch — "switch Push and Leg
 * together" lands whole or not at all, so the week is never half-switched.
 */
export async function commitDraftSwaps(
  uid: string,
  swaps: readonly DraftSwapWrite[],
  at: Date,
  /** A refusal that arrives AFTER the wait window (the screen has already
   *  said "switched") — so the lifter hears it instead of watching the switch
   *  quietly undo itself. */
  onLateFailure?: (e: unknown) => void,
  /** Program v2: per-draft fields to set or remove in the SAME batch — the
   *  automatic switch's `autoActivatedAt`, and `autoActivate` removed by any
   *  switch, so it can never run after the lifter chose by hand. */
  draftPatches: readonly { draftId: string; set?: Record<string, string>; remove?: readonly string[] }[] = [],
): Promise<void> {
  const batch = writeBatch(db);
  for (const w of swaps) {
    batch.set(templateDoc(uid, w.templateId), pruneUndefined(toTemplatePatch(w.body, CODEC, at)), { merge: true });
    // The `deleteField()` sentinel goes in AFTER pruning: `pruneUndefined`
    // rebuilds every object it does not know is opaque, and a rebuilt
    // sentinel is a plain object Firestore refuses — which is how the first
    // revert failed on the simulator (2026-10-11).
    batch.update(draftDoc(uid, w.draftId), w.mode === 'activate'
      ? pruneUndefined({ status: 'active', template: w.body, previous: w.kept, activatedAt: at.toISOString(), updatedAt: Timestamp.fromDate(at) })
      : { ...pruneUndefined({ status: 'draft', template: w.kept, revertedAt: at.toISOString(), updatedAt: Timestamp.fromDate(at) }), previous: deleteField() });
  }
  for (const p of draftPatches) {
    const fields: Record<string, unknown> = { ...(p.set ?? {}), updatedAt: Timestamp.fromDate(at) };
    for (const k of p.remove ?? []) fields[k] = deleteField();
    batch.update(draftDoc(uid, p.draftId), fields);
  }
  const write = batch.commit();
  let answered = false;
  write.catch((e) => {
    if (answered) onLateFailure?.(e);
  });
  await ackOrQueued(write);
  answered = true;
}

/** Delete a template AND its active superset draft in one batch — two writes
 *  could leave the template on its superset version with the way back gone
 *  (template delete failed after the draft's), or an invisible orphan draft. */
export async function deleteTemplateWithDraft(uid: string, templateId: string, draftId: string): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(templateDoc(uid, templateId));
  batch.delete(draftDoc(uid, draftId));
  await ackOrQueued(batch.commit());
}

/** Every template draft, once (the export reads which program version each
 *  template runs as). */
export async function getAllTemplateDrafts(uid: string): Promise<TemplateDraftDoc[]> {
  const snap = await getDocs(draftsCol(uid));
  return snap.docs.map((d) => toTemplateDraftDoc(d.id, d.data()));
}

/** Delete a draft. The templates are not touched. */
export async function deleteTemplateDraft(uid: string, draftId: string): Promise<void> {
  await ackOrQueued(deleteDoc(draftDoc(uid, draftId)));
}

// ── Sessions ──
// The domain calls it `date`; the stored field is `timestamp`. Both the
// create and the sparse live-update shapes come from @macrolog/core.

/**
 * One-shot read of the in-progress session, if any (status == 'active'), and
 * whether the answer came from the server.
 *
 * `fromCache` is the half that matters offline. This SDK runs memory-only
 * (`offline-cache.ts`), so after a restart with no signal the read returns
 * EMPTY from cache — which is not "no workout", and `reconcileActiveSession`
 * must not treat it as one (Train review bug 4).
 *
 * No `limit(1)`, and the newest wins. There is meant to be at most one active
 * session, but repeated taps on a start that waited on the network could
 * queue several (bug 1), and `limit(1)` then picked whichever the index
 * returned first — a different "current workout" from one launch to the next.
 * Ordered on the client because a server `orderBy` beside this `where` needs a
 * composite index, and the result set is one document in every healthy case.
 */
export async function readActiveSession(
  uid: string,
): Promise<{ session: WorkoutSession | null; fromCache: boolean }> {
  const snap = await getDocs(query(sessionsCol(uid), where('status', '==', 'active')));
  const fromCache = snap.metadata.fromCache;
  if (snap.empty) return { session: null, fromCache };
  const sessions = snap.docs.map((d) => toSession(d.id, d.data()));
  sessions.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  return { session: sessions[0], fromCache };
}

export function subscribeRecentSessions(
  uid: string,
  count: number,
  cb: (sessions: WorkoutSession[], meta?: SnapshotMeta) => void,
  onError?: (e: Error) => void,
): Unsub {
  return onSnapshot(
    query(sessionsCol(uid), orderBy('timestamp', 'desc'), limit(count)),
    { includeMetadataChanges: true },
    onChangedData((d) => toSession(d.id, d.data()), asList, cb),
    onError,
  );
}

/** One-shot read of the most recent `count` sessions, newest first. The
 *  import path needs a snapshot rather than a subscription: it runs on app
 *  foreground, merges into what it finds, and is done. */
export async function getRecentSessions(uid: string, count: number): Promise<WorkoutSession[]> {
  const snap = await getDocs(query(sessionsCol(uid), orderBy('timestamp', 'desc'), limit(count)));
  return snap.docs.map((d) => toSession(d.id, d.data()));
}

/**
 * Create a session document. `id` is minted by the caller when given — the
 * live workout's start passes one, so the screen can show the session the
 * instant it is tapped and the write runs behind it (Train review bug 1). The
 * same call with the same id is also how a session whose create never reached
 * the server is written again in full: `setDoc` carries no precondition, so a
 * replay is a harmless overwrite (see `createDoc`).
 */
export async function startSession(uid: string, draft: SessionDraft, id?: string): Promise<string> {
  const data = pruneUndefined(toSessionDoc(draft, CODEC));
  if (!id) return createDoc(sessionsCol(uid), data);
  await setDoc(sessionDoc(uid, id), data);
  return id;
}

export async function updateSession(
  uid: string,
  id: string,
  patch: Partial<SessionDraft>,
): Promise<void> {
  const data = pruneUndefined(toSessionPatch(patch, CODEC));
  // `updateDoc`, not `setDoc(merge)`: a merge-set UPSERTS, so a sparse patch
  // aimed at a session that was deleted in the meantime becomes a create of
  // `{ updatedAt, cardio }` — which `isValidWorkoutSession` rejects, and the
  // caller sees an opaque "Missing or insufficient permissions"
  // (IGNIA-MOBILE-V, the Play reviewer, 2026-09-07). A failed update on a
  // missing doc is `not-found`, which says what happened and is skippable.
  await updateDoc(sessionDoc(uid, id), data);
}

/**
 * Health / Oura workouts the user deleted, by `sourceId` — account-wide, so a
 * deletion outlives the session it was removed from (a deleted session, a
 * reinstall, another device). Written ONLY by the server
 * (`enforceHealthTombstones`, from `dismissedSourceIds` and from deleted
 * sessions); the client reads it so the import never writes a block back.
 * The doc id is `encodeURIComponent(sourceId)`; the id itself is the field.
 */
export async function getHealthTombstones(uid: string): Promise<Set<string>> {
  const snap = await getDocs(collection(db, 'users', uid, 'healthTombstones'));
  const out = new Set<string>();
  for (const d of snap.docs) {
    const id = d.get('sourceId');
    out.add(typeof id === 'string' ? id : decodeURIComponent(d.id));
  }
  return out;
}

export async function deleteSession(uid: string, id: string): Promise<void> {
  await deleteDoc(sessionDoc(uid, id));
}

// ─── One-shot full reads (data export) ──────────────────────────
// Unwindowed getDocs reads that back the CSV export; the live app otherwise
// reads through the windowed subscriptions above.

export async function getAllLogs(uid: string): Promise<DailyLog[]> {
  const snap = await getDocs(query(logsCol(uid), orderBy('timestamp', 'asc')));
  return snap.docs.map((d) => toDailyLog(d.id, d.data()));
}

export async function getAllMeasurements(uid: string): Promise<Measurement[]> {
  const snap = await getDocs(query(measurementsCol(uid), orderBy('timestamp', 'asc')));
  return snap.docs.map((d) => toMeasurement(d.id, d.data()));
}

export async function getAllDailyWeights(uid: string): Promise<Record<string, number>> {
  const snap = await getDocs(weightsCol(uid));
  const out: Record<string, number> = {};
  for (const d of snap.docs) {
    const w = readWeightLb(d.data());
    if (w != null) out[d.id] = w;
  }
  return out;
}

export async function getAllDailyWater(uid: string): Promise<Record<string, number>> {
  const snap = await getDocs(waterCol(uid));
  const out: Record<string, number> = {};
  for (const d of snap.docs) out[d.id] = readWaterFlOz(d.data()) ?? 0;
  return out;
}

export async function getAllDailySleep(uid: string): Promise<Record<string, number>> {
  const snap = await getDocs(sleepCol(uid));
  const out: Record<string, number> = {};
  for (const d of snap.docs) {
    const h = readSleepHours(d.data());
    if (h != null) out[d.id] = h;
  }
  return out;
}

/** Every rated day's evening hunger, for the export (`hunger` rows). */
export async function getAllDailyHunger(uid: string): Promise<Record<string, number>> {
  const snap = await getDocs(hungerCol(uid));
  const out: Record<string, number> = {};
  for (const d of snap.docs) {
    const level = readEveningHunger(d.data());
    if (level != null) out[d.id] = level;
  }
  return out;
}

/** Every answered "Day fully logged?", for the export (`dayLogged` rows). */
export async function getAllDailyLogged(uid: string): Promise<Record<string, boolean>> {
  const snap = await getDocs(dayLoggedCol(uid));
  const out: Record<string, boolean> = {};
  for (const d of snap.docs) {
    const complete = readDayLogged(d.data());
    if (complete != null) out[d.id] = complete;
  }
  return out;
}

/** Every night's bedtime / wake time, for the export (`sleep` rows). */
export async function getAllDailySleepTimes(uid: string): Promise<Record<string, { bedtime?: string; wakeTime?: string }>> {
  const snap = await getDocs(sleepCol(uid));
  const out: Record<string, { bedtime?: string; wakeTime?: string }> = {};
  for (const d of snap.docs) {
    const bedtime = readSleepClock(d.data(), 'bedtime');
    const wakeTime = readSleepClock(d.data(), 'wakeTime');
    if (bedtime || wakeTime) out[d.id] = { ...(bedtime ? { bedtime } : {}), ...(wakeTime ? { wakeTime } : {}) };
  }
  return out;
}

export async function getAllSessions(uid: string): Promise<WorkoutSession[]> {
  const snap = await getDocs(query(sessionsCol(uid), orderBy('timestamp', 'asc')));
  return snap.docs.map((d) => toSession(d.id, d.data()));
}

export async function getAllTemplates(uid: string): Promise<WorkoutTemplate[]> {
  const snap = await getDocs(templatesCol(uid));
  return snap.docs.map((d) => toTemplate(d.id, d.data()));
}

export async function getAllExercises(uid: string): Promise<Exercise[]> {
  const snap = await getDocs(exercisesCol(uid));
  return snap.docs.map((d) => toExercise(d.id, d.data()));
}

export async function getAllDailyTargets(uid: string): Promise<DailyTargetRecord[]> {
  const snap = await getDocs(targetsCol(uid));
  return snap.docs.map((d) => toDailyTargetRecord(d.id, d.data())).filter((r): r is DailyTargetRecord => r != null);
}

// ─── Per-day target records (2026-10-08) ────────────────────────
// `users/{uid}/dailyTargets/{YYYY-MM-DD}` — what the targets WERE each day and
// why they moved (`packages/core/src/target-history.ts`). Written from Today,
// read by Today (the change notice) and by a past day's screen.
const targetsCol = (uid: string) => collection(db, 'users', uid, 'dailyTargets');
const targetDoc = (uid: string, date: string) => doc(db, 'users', uid, 'dailyTargets', date);

/**
 * The FIRST day the record says maintenance was measured, or null — the date
 * of the derived `first-measured` milestone (core `DERIVED_MILESTONES`). One
 * document: an equality on `maintenanceSource` ordered by the doc id (which
 * IS the date key) is served by Firestore's automatic single-field index, so
 * it needs no composite index and no rules change (owner read, no query
 * constraint). Records before the field existed carry no source and are
 * skipped, which can only make the date later, never invent one.
 */
export async function getFirstMeasuredTargetDay(uid: string): Promise<string | null> {
  const snap = await getDocs(
    query(targetsCol(uid), where('maintenanceSource', '==', 'measured'), orderBy(documentId(), 'asc'), limit(1)),
  );
  return snap.docs[0]?.id ?? null;
}

/** The newest `max` records, newest first — enough to find the last stored
 *  day before today, however long the gap. */
export function subscribeDailyTargets(
  uid: string,
  max: number,
  cb: (records: DailyTargetRecord[], meta?: SnapshotMeta) => void,
  onError?: (e: Error) => void,
): Unsub {
  return onSnapshot(
    query(targetsCol(uid), orderBy('date', 'desc'), limit(max)),
    { includeMetadataChanges: true },
    onChangedData(
      (d) => toDailyTargetRecord(d.id, d.data()),
      (rows) => rows.filter((r): r is DailyTargetRecord => r != null),
      cb,
    ),
    onError,
  );
}

/** One day's record, or null when that day has none. */
export function subscribeDailyTargetRecord(
  uid: string,
  date: string,
  cb: (record: DailyTargetRecord | null, meta?: SnapshotMeta) => void,
  onError?: (e: Error) => void,
): Unsub {
  return onSnapshot(
    targetDoc(uid, date),
    { includeMetadataChanges: true },
    (snap) => cb(snap.exists() ? toDailyTargetRecord(snap.id, snap.data()) : null, { fromCache: snap.metadata.fromCache }),
    onError,
  );
}

/**
 * Store today's record — a FULL overwrite, so a change from earlier today that
 * has since been undone does not linger, and a new change re-arms the notice
 * (no `noticeAckAt`). `recordedAt` survives from the day's first write.
 */
export async function writeDailyTargetRecord(
  uid: string,
  plan: PlannedTargetRecord,
  existing: DailyTargetRecord | null,
): Promise<void> {
  const now = Timestamp.now();
  const clean = (v: unknown): unknown =>
    Array.isArray(v) ? v.map(clean)
      : v && typeof v === 'object' && !(v instanceof Timestamp)
        ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, clean(x)]))
        : v;
  const keepAck = existing?.noticeAckAt && JSON.stringify(existing.change) === JSON.stringify(plan.change);
  await setDoc(targetDoc(uid, plan.date), clean({
    ...plan,
    ...(keepAck ? { noticeAckAt: Timestamp.fromDate(existing!.noticeAckAt!) } : {}),
    recordedBy: 'app',
    recordedAt: existing ? Timestamp.fromDate(existing.recordedAt) : now,
    updatedAt: now,
  }) as object);
}

/** Dismiss a day's change notice. */
export async function ackTargetNotice(uid: string, date: string): Promise<void> {
  await updateDoc(targetDoc(uid, date), { noticeAckAt: serverTimestamp(), updatedAt: serverTimestamp() });
}

// ─── Consultation quota (read-only) ─────────────────────────────
// `consultationQuota/{uid}_{utcDay}` = { count }. The server owns the
// counter (admin SDK); `firestore.rules` allows a client to read only its
// OWN doc, keyed by the uid prefix.
//
// It exists so Coach can state the day's remaining consultations BEFORE one
// is spent — the count used to arrive only in a consultation's own response,
// which meant the allowance was unknowable until it was used. A missing doc
// means none used today, which is why absence reads as a full allowance
// rather than an error.
const CONSULTATION_LIMIT_FREE = 3;

/** UTC day key — must match `utcDayKey()` in `functions/src/daily-quota.ts`,
 *  which mints the doc id. UTC, not local: the quota resets at UTC midnight
 *  and a local-date key would look up the wrong doc for half the world. */
function utcDayKey(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export async function getConsultationQuota(
  uid: string,
): Promise<{ used: number; remaining: number; limit: number }> {
  const limit = CONSULTATION_LIMIT_FREE;
  const snap = await getDoc(doc(db, 'consultationQuota', `${uid}_${utcDayKey()}`));
  const used = snap.exists() ? ((snap.data() as { count?: number }).count ?? 0) : 0;
  return { used, remaining: Math.max(0, limit - used), limit };
}

// ─── Product analytics ────────────────────────────────────────────
// One doc per user per day of integer counts (`usage-events.ts` in
// @macrolog/core owns the catalogue; `firestore.rules` enforces it). The
// buffering, the flush cadence and every call site live in `analytics.ts` —
// this is only the write, kept here so the app has exactly one file that
// talks to Firestore.

/**
 * Merge a batch of counts into today's usage doc.
 *
 * `increment` rather than a read-modify-write: two devices on the same account
 * — a phone and the PWA — would otherwise clobber each other's totals, and the
 * increment is resolved server-side so neither has to know about the other. The
 * doc is created by the same call when it does not exist, which is why `merge`
 * carries the identity fields too.
 *
 * Fire-and-forget by contract. A failed analytics write must never surface to a
 * user or fail the action that produced it.
 */
export async function recordUsage(
  uid: string,
  dayKey: string,
  platform: UsagePlatform,
  counts: UsageCounts,
): Promise<void> {
  const clamped = clampUsageCounts(counts);
  if (!hasUsageCounts(clamped)) return;
  const increments: Record<string, unknown> = {};
  for (const [event, n] of Object.entries(clamped)) increments[event] = fsIncrement(n as number);
  await setDoc(
    doc(db, 'usageEvents', usageDocId(uid, dayKey)),
    { uid, day: dayKey, platform, updatedAt: serverTimestamp(), ...increments },
    { merge: true },
  );
}
