import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';
import { SAW_APPLE_WATCH_KEY } from './health-reconnect-rule';
import { AppState, Linking, Platform } from 'react-native';
import {
  type WritableKind,
  type DayBoundary,
  type HealthSample,
  dropOverriddenSamples,
  importableWorkouts,
  isLoggedCardioBlock,
  calendarDateKey,
  dayKeyAt,
  latestSampleEndByDay,
  fillMergedHr,
  inSessionWindow,
  mergeImportedBlocks,
  mergeIntoZone2,
  parseYmd,
  reduceImportedSamples,
  normalizeProvider,
  toCardioBlockFromHealth,
  valuesToApply,
  zone2MergeIndex,
  stepDaysToWrite,
  MIDNIGHT,
  type ActivitySource,
} from '@macrolog/core';
import { deviceTimeZone } from './device-tz';
import type { CardioBlock } from '@macrolog/core/cardio';
import type { HealthWorkout } from '@macrolog/core/health-workouts';
import {
  getActivityWindow,
  getHealthScalarsOnce,
  getRecentSessionsSince,
  getHealthTombstones,
  getDayBoundaryOnce,
  importDailySleep,
  startSession,
  updateSession,
  writeHealthScalars,
} from './ledger';
import { mapBounded } from './map-bounded';
import type { WorkoutSession } from './workout';
import { isExpectedHealthState } from './health-errors';
import { health, type NutritionExport, type ReadableKind, type WorkoutExport } from './health';
import { type OverrideKind, readManualOverrides, recordManualOverride } from './health-overrides';
import {
  HEALTH_CONNECTED_KEY,
  type HealthLastSync,
  noteHealthConnected,
  recordHealthSync,
  useHealthStatus,
} from './health-status';
import { flushPendingBody } from './pending-body';
import { forgetNutritionTags, getNutritionTag, markNutritionTagged } from './health-nutrition-tags';

/**
 * Health sync orchestration — the glue between the pure `health-mapping` brain,
 * the native `health` adapter, and the Firestore `ledger`.
 *
 * Import (Health → app): read each two-way kind, fold to one value/day
 * (`reduceImportedSamples`), keep only days that differ from the app's current
 * value (`valuesToApply`), write those to Firestore. Idempotent — our own
 * exports are dropped on read (`fromUs`) and unchanged days are skipped.
 *
 * Export (app → Health): thin guarded wrappers the log/weight/workout paths
 * call fire-and-forget; a Health failure never fails the Firestore write.
 *
 * "Connected" is a device preference (AsyncStorage), not user data — it never
 * goes to Firestore. All native calls are `tsc`-verified only; QA needs a build.
 */

/** Owned by `health-status.ts`, which screens read without importing this. */
const CONNECTED_KEY = HEALTH_CONNECTED_KEY;

/**
 * Which set of scopes the stored grant covers.
 *
 * Bump this whenever a new read type is added. `connectHealth` re-prompts when
 * the stored number is older, and that re-prompt is the only thing standing
 * between an existing user and silence:
 *
 * **Neither platform errors on an unauthorized read.** HealthKit returns an
 * empty array by design; Health Connect refuses and our adapter converts that
 * to `[]` for the same reason. So a user who connected before cardio existed
 * would import nothing, forever, with no error anywhere to find it by — and
 * "no workouts" and "no permission" would be indistinguishable in the UI as
 * well as in the code.
 *
 * Version 2 adds the workout read (ADR-0026). Version 3 adds heart rate on
 * iOS (2026-10-20), so an imported workout carries its avg / peak HR —
 * iOS only: Health Connect's heart-rate permission is a manifest entry, so
 * Android's scope did not move and must not ask its users to reconnect.
 * Version 4 (iOS, 2026-11-06) adds walking + running distance; Android does
 * not read it (`HC_SKIPPED_KINDS`), so its scope again did not move.
 */
const HEALTH_SCOPE_VERSION = Platform.OS === 'ios' ? 4 : 2;
const SCOPE_VERSION_KEY = 'ignia.health.scopeVersion';

/**
 * How far back workouts are imported, in DAYS.
 *
 * Deliberately far shorter than {@link IMPORT_DAYS}, and the asymmetry is the
 * point. Weight history is imported over 400 days because measured-mode TDEE
 * genuinely reads it. Cardio is NOT an input to any estimate (ADR-0024
 * decision 4), so its window is chosen for what a person wants to look at
 * rather than for what the math needs — and a shorter window bounds the
 * per-session aggregate calls Health Connect requires on a first import.
 */
const WORKOUT_IMPORT_DAYS = 90;

/** How many recent sessions the merge looks at — a cap on the read, which is
 *  also bounded below by the oldest incoming block's day
 *  (`getRecentSessionsSince`). Comfortably more than
 *  {@link WORKOUT_IMPORT_DAYS} of daily training, so a same-day match is never
 *  missed for want of reading far enough back. */
const SESSION_SCAN_LIMIT = 200;
/** How far before the oldest incoming block the session read starts. A block
 *  is routed only into a session of its own day (`dayKeyAt` under the
 *  account's boundary), and that day can begin up to a day before the block
 *  and a few hours either side of calendar midnight; two days covers both. */
const SESSION_LOOKBEHIND_MS = 2 * 86_400_000;
/** Full-scan history depth, in DAYS — the first import, and the weekly
 *  re-scan ({@link FULL_RESCAN_MS}). Numerically equal to core's
 *  `LOG_WINDOW_ROWS` and deliberately not derived from it — that one counts
 *  ROWS, and conflating the two is the ADR-0004 footgun in miniature. Sized so
 *  measured-mode TDEE benefits from imported weight immediately. */
const IMPORT_DAYS = 400;

const DAY_MS = 86_400_000;

/**
 * The import's window, and why it is not 400 days every time (2026-10-21).
 *
 * Until this date every run — app open and EVERY foreground, unthrottled —
 * re-read {@link IMPORT_DAYS} of all five kinds: sleep and water as raw
 * samples, which from an Apple Watch is thousands of objects across the
 * bridge, then diffed them against four whole Firestore collections. It is the
 * single heaviest thing the app does, and it ran beside Today's first paint.
 *
 * **What the 400-day re-read was actually buying.** Not the removal of a day:
 * the import never deletes a stored day — `valuesToApply` walks the IMPORTED
 * days only, so a day emptied in Apple Health was never reconciled back, and
 * nothing here changes that. Not overrides either: a manual act is a per-day
 * record (`health-overrides.ts`) honoured whatever the window. What it did buy
 * is that a CHANGED value for an OLD day reached the app on the next
 * foreground —
 *
 * - a scale or watch that syncs days late (a watch away from its phone);
 * - an app newly installed that backfills its history into Health;
 * - an old sample edited or deleted in Health — a day that keeps other
 *   samples reaches the app as its new sum / latest value;
 * - a read type the user switched on in the OS settings after connecting
 *   (an unauthorized read is an empty list on both platforms, never an
 *   error, so there is no event to react to);
 * - an old day lost from Firestore that Health still holds.
 *
 * None of those is urgent, and all of them are rare. So: the full window runs
 * on the first import, after any (re)connect (`connectHealth` clears the
 * marks), on a scope or account change, on Connected apps' *Sync now*, and
 * at least weekly. Every other run reads from its last COMPLETED run minus
 * {@link OVERLAP_DAYS} — the days a watch is still revising, a night still
 * being finalised, a timezone hop re-keying a sample. The worst case for the
 * rare cases above is a week's delay, against a cost paid on every foreground.
 */
const OVERLAP_DAYS = 3;
/** Even an incremental run re-reads the full window this often. */
const FULL_RESCAN_MS = 7 * DAY_MS;
/**
 * Days read from Health BEFORE the window, then dropped.
 *
 * A read from `now − N days` starts mid-day, so the window's first day comes
 * back partial — and for a `sum` (water, sleep, steps) a partial day is a
 * smaller number that `valuesToApply` would write over the whole one. At the
 * 400-day edge nobody saw it; three days back it would corrupt this week. So
 * the read starts two days early and only days from `sinceKey` on — each read
 * whole, a night included (it is keyed by its wake day) — are applied.
 */
const EDGE_SLACK_DAYS = 2;
/**
 * The workout window never shrinks below the iOS heart-rate re-read window
 * (`HR_READ_WINDOW_MS` in `./health`, 7 days — not imported, because the tests
 * mock that module wholesale). Within it, every run re-reads a workout's HR,
 * and that is how HR that syncs after the workout was imported reaches it.
 */
const WORKOUT_MIN_WINDOW_DAYS = 7;
/** An automatic (foreground) run this soon after the last complete one is
 *  skipped. The store moves on a scale of hours; a user flicking between apps
 *  foregrounds Ignia dozens of times. Anyone ASKING — pull to refresh, Sync
 *  now, a connect — is never throttled. Oura's is an hour (`lib/oura.ts`). */
const AUTO_IMPORT_MIN_GAP_MS = 15 * 60_000;
/** Nights written at once. Each is a guarded read-then-write
 *  (`importDailySleep`), so it cannot join the batch the other kinds use. */
const SLEEP_WRITE_CONCURRENCY = 4;

/** The two halves of the import, each with its own window — `importHealth`
 *  (Body's refresh) runs the scalar half alone, so one mark cannot serve both. */
type ImportRoad = 'scalars' | 'workouts';
const IMPORT_MARK_KEY: Record<ImportRoad, string> = {
  scalars: 'ignia.health.importMark.scalars.v1',
  workouts: 'ignia.health.importMark.workouts.v1',
};

/** When a half last ran to completion, and when it last read the full window.
 *  Device-local like the connected flag, and keyed to the ACCOUNT and the
 *  scope set: a second account signing in on this phone, or a grant that now
 *  covers more types, starts over from a full read. */
export interface ImportMark {
  uid: string;
  scope: number;
  atMs: number;
  fullAtMs: number;
}

async function readImportMark(road: ImportRoad, uid: string): Promise<ImportMark | null> {
  try {
    const raw = await AsyncStorage.getItem(IMPORT_MARK_KEY[road]);
    const m = raw ? (JSON.parse(raw) as Partial<ImportMark>) : null;
    if (!m || m.uid !== uid || m.scope !== HEALTH_SCOPE_VERSION) return null;
    if (!Number.isFinite(m.atMs) || !Number.isFinite(m.fullAtMs)) return null;
    return { uid, scope: HEALTH_SCOPE_VERSION, atMs: Number(m.atMs), fullAtMs: Number(m.fullAtMs) };
  } catch {
    return null;
  }
}

/** Stamped with the run's START: a sample landing while it ran is then inside
 *  the next run's window rather than just behind it. */
async function writeImportMark(road: ImportRoad, uid: string, full: boolean, atMs: number): Promise<void> {
  const prev = full ? null : await readImportMark(road, uid);
  const mark: ImportMark = { uid, scope: HEALTH_SCOPE_VERSION, atMs, fullAtMs: full ? atMs : (prev?.fullAtMs ?? 0) };
  await AsyncStorage.setItem(IMPORT_MARK_KEY[road], JSON.stringify(mark));
}

async function clearImportMarks(): Promise<void> {
  await Promise.all(Object.values(IMPORT_MARK_KEY).map((k) => AsyncStorage.removeItem(k)));
}

/**
 * How many days a run reads, and whether that is the full window. Pure;
 * exported for the test.
 *
 * Full when asked, when there is no usable mark, when the clock reads earlier
 * than a mark (a clock moved back cannot be trusted to bound anything), when
 * the last full read is a week old, or when the incremental window would reach
 * the full one anyway (a phone left untouched for a year). Otherwise: the days
 * since the last completed run, rounded up, plus {@link OVERLAP_DAYS}, and
 * never fewer than `minDays`.
 */
export function importWindow(
  mark: Pick<ImportMark, 'atMs' | 'fullAtMs'> | null,
  fullDays: number,
  nowMs: number,
  opts: { full?: boolean; minDays?: number } = {},
): { days: number; full: boolean } {
  if (opts.full || !mark || !(mark.atMs <= nowMs) || !(mark.fullAtMs <= nowMs)) return { days: fullDays, full: true };
  if (!(nowMs - mark.fullAtMs < FULL_RESCAN_MS)) return { days: fullDays, full: true };
  const days = Math.max(opts.minDays ?? 0, Math.ceil((nowMs - mark.atMs) / DAY_MS) + OVERLAP_DAYS);
  return days >= fullDays ? { days: fullDays, full: true } : { days, full: false };
}

/** True unless BOTH halves completed for this account within
 *  {@link AUTO_IMPORT_MIN_GAP_MS}. Both, because Body's refresh runs the scalar
 *  half alone, and a fresh scalar mark must not hold back the workouts. */
export async function autoImportDue(uid: string, nowMs: number = Date.now()): Promise<boolean> {
  const [s, w] = await Promise.all([readImportMark('scalars', uid), readImportMark('workouts', uid)]);
  if (!s || !w) return true;
  const last = Math.min(s.atMs, w.atMs);
  return !(last <= nowMs && nowMs - last < AUTO_IMPORT_MIN_GAP_MS);
}

/** How a run was started. Nothing set = someone asked: never throttled,
 *  incremental window. */
export interface ImportOptions {
  /** The automatic foreground run — throttled ({@link AUTO_IMPORT_MIN_GAP_MS}). */
  auto?: boolean;
  /** Read the full window whatever the marks say — *Sync now*. */
  full?: boolean;
}

/** Per-kind "already equal" tolerance for `valuesToApply` — unit round-trips
 *  and the ledger's own rounding (½-hour sleep, whole fl oz) aren't exact. */
const EPSILON: Record<ReadableKind, number> = {
  weight: 0.05,
  sleep: 0.25,
  water: 1,
  // Both store as whole numbers, so anything below 1 is the same value. Health
  // keeps revising the current day's activity as the watch syncs, and a
  // sub-unit epsilon would rewrite the same doc all day for no visible change.
  steps: 1,
  activeEnergy: 1,
  // Metres; stored whole.
  distance: 1,
};

/**
 * What one import RUN knows that a single day-value does not.
 *
 * Only the sleep writer reads it, and only because of issue #80: the guard that
 * protects a hand-typed night has to look at the key the user would have typed
 * under, which is a function of the account's day boundary and of when the
 * sleeper woke. Both are per-run facts — one profile read and one pass over the
 * samples — so they are gathered once and threaded, never fetched per night.
 */
interface ImportRun {
  boundary: DayBoundary;
  /** `dateKey → epoch ms` of the day's latest sleep sample end. Empty for
   *  every other kind, which is why `writeImportedDays` can take one shape. */
  wokeAt: Record<string, number>;
}

/**
 * Write one import run's changed days of one kind.
 *
 * Every kind but sleep is a plain overwrite, so its days go out as
 * `writeBatch`es (`writeHealthScalars`, 2026-10-21) — one round trip and one
 * snapshot for Today's listeners, where the import used to await the server
 * once per day and re-render Today once per write. Each kind clamps/rounds to
 * its own canonical unit there, exactly as the one-day writers do.
 *
 * Sleep is guarded: an OS-store night must not overwrite one the user typed.
 * Same rule the Oura importer follows — see `importDailySleep`. That guard
 * reads before it writes, so it cannot join a batch; the nights instead run
 * {@link SLEEP_WRITE_CONCURRENCY} at a time. Each night is its own document
 * and its own guard, so their order never mattered. The boolean it returns is
 * unused, as it always was.
 */
async function writeImportedDays(
  uid: string,
  kind: ReadableKind,
  days: Record<string, number>,
  run: ImportRun,
): Promise<void> {
  const entries = Object.entries(days);
  if (!entries.length) return;
  if (kind !== 'sleep') {
    await writeHealthScalars(uid, kind, days, ACTIVITY_SOURCE);
    return;
  }
  await mapBounded(entries, SLEEP_WRITE_CONCURRENCY, async ([dateKey, value]) => {
    await importDailySleep(uid, dateKey, value, { wakeAt: run.wokeAt[dateKey], boundary: run.boundary });
  });
}

/** Who the OS store is, on the steps / distance days it writes. */
const ACTIVITY_SOURCE: ActivitySource = Platform.OS === 'ios' ? 'healthkit' : 'healthconnect';

/** Every kind the importer pulls, in the order it pulls them. */
const IMPORT_KINDS: ReadableKind[] = ['weight', 'sleep', 'water', 'steps', 'activeEnergy', 'distance'];

let connectedCache: boolean | null = null;

export async function isHealthConnected(): Promise<boolean> {
  if (connectedCache != null) return connectedCache;
  connectedCache = (await AsyncStorage.getItem(CONNECTED_KEY)) === '1';
  return connectedCache;
}

async function setConnectedFlag(v: boolean): Promise<void> {
  connectedCache = v;
  await AsyncStorage.setItem(CONNECTED_KEY, v ? '1' : '0');
  await noteHealthConnected(v);
}

/**
 * True when the user connected under an OLDER scope set, so the app is asking
 * for something the stored grant does not cover.
 *
 * Only meaningful while connected — a disconnected user needs a connect, not a
 * re-prompt.
 */
export async function needsHealthReauth(): Promise<boolean> {
  if (!(await isHealthConnected())) return false;
  const stored = Number(await AsyncStorage.getItem(SCOPE_VERSION_KEY) ?? 0);
  return !Number.isFinite(stored) || stored < HEALTH_SCOPE_VERSION;
}

/** Prompt for OS health permissions; persist "connected" only if granted. */
export async function connectHealth(): Promise<boolean> {
  const ok = await health.requestPermissions();
  if (ok) {
    await setConnectedFlag(true);
    // Steps in the background (2026-11-06): ask once the grant exists.
    await health.setStepsBackground?.(true).catch(() => false);
    // Stamped only on success. A declined prompt must leave the stored version
    // behind so the next connect asks again rather than assuming.
    await AsyncStorage.setItem(SCOPE_VERSION_KEY, String(HEALTH_SCOPE_VERSION));
    // A (re)connect may have just granted heart rate: read it again for the
    // walks already stored.
    await AsyncStorage.removeItem(HR_BACKFILL_KEY);
    // …and may have granted any other type, which an incremental run would
    // only read from today back: the next run reads the full window.
    await clearImportMarks();
  }
  return ok;
}

export async function disconnectHealth(): Promise<void> {
  await setConnectedFlag(false);
  // Stop iOS waking the app for steps nobody imports any more.
  await health.setStepsBackground?.(false).catch(() => false);
}

/** Days the steps-only import reads: today, yesterday (final at 03:00 today,
 *  core `isStepDayFinal`) and the day before, for a watch that synced late. */
const RECENT_STEP_DAYS = 3;

/**
 * Steps and their distance for the last {@link RECENT_STEP_DAYS} days ONLY —
 * what a HealthKit background delivery, a Today focus and the observer run
 * (2026-11-06). The full import (`importAll`) reads six kinds and the
 * workouts; this reads two statistics queries and one Firestore range, small
 * enough for the seconds iOS gives a background launch.
 *
 * iOS only (Health Connect does not read steps, `HC_SKIPPED_KINDS`). Shares
 * the full import's rules: only changed days are written, and a final day
 * stored in another zone is kept (`stepDaysToWrite`). Returns days written.
 */
export async function importRecentSteps(uid: string): Promise<number> {
  if (Platform.OS !== 'ios' || !uid || !(await isHealthConnected())) return 0;
  const now = new Date();
  const fromKey = calendarDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - (RECENT_STEP_DAYS - 1)));
  const toKey = calendarDateKey(now);
  const stored = await getActivityWindow(uid, fromKey, toKey);
  let written = 0;
  for (const kind of ['steps', 'distance'] as const) {
    const samples = (await health.readSamples(kind, RECENT_STEP_DAYS, MIDNIGHT)).filter((x) => x.dateKey >= fromKey);
    const current: Record<string, number> = {};
    for (const [k, a] of Object.entries(stored)) {
      const v = kind === 'steps' ? a.steps : a.distanceM;
      if (v != null) current[k] = v;
    }
    const changed = valuesToApply(reduceImportedSamples(samples), current, EPSILON[kind]);
    const toWrite = stepDaysToWrite(changed, stored, deviceTimeZone(), now);
    await writeHealthScalars(uid, kind, toWrite, ACTIVITY_SOURCE);
    written += Object.keys(toWrite).length;
  }
  return written;
}

let importing = false;

/**
 * Pull every readable kind from the OS health store into Firestore. Returns the
 * number of day-values written. No-op (returns 0) when disconnected or when an
 * import is already in flight (guard against overlapping app-open + Sync-now).
 */
export async function importHealth(uid: string): Promise<number> {
  // The flag is taken BEFORE the first await: checked after one, two calls in
  // the same tick both read `false` and both ran.
  if (importing || !uid) return 0;
  importing = true;
  try {
    if (!(await isHealthConnected())) return 0;
    const n = await importScalars(uid);
    await recordHealthSync(n);
    return n;
  } finally {
    importing = false;
  }
}

/** The kinds a user can correct by hand, whose manual acts the import must
 *  honour (`health-overrides.ts`). Steps and active energy are import-only —
 *  there is no hand-typed value for a sample to overwrite. */
const OVERRIDABLE = new Set<ReadableKind>(['weight', 'sleep', 'water']);

/**
 * Which water days the import writes, honouring in-app edits.
 *
 * Water was OVERRIDABLE in name only until 2026-10-15: nothing recorded a
 * water override, so another app's total for a day silently replaced the
 * water the user logged in Ignia on every foreground. Recording one is not
 * enough on its own, because `dropOverriddenSamples` keeps the samples AFTER
 * the act — right for weight (`latest`), wrong for a `sum`, where those later
 * sips alone would replace the whole in-app total with a few ounces.
 *
 * So a day the user edited in-app (override at T) is owned by the app value,
 * and only samples ending after T are ADDED to it; `consumedAt` is the newest
 * of them, which the caller records as the new override so the next run does
 * not add them twice. A day with no override folds exactly as before.
 * Ignia's own exports are dropped either way (`fromUs`). Pure; exported for
 * the test.
 */
export function waterToApply(
  samples: readonly HealthSample[],
  overrides: Readonly<Record<string, number>>,
  current: Readonly<Record<string, number>>,
): { apply: Record<string, number>; consumedAt: Record<string, number> } {
  const plain = samples.filter((s) => overrides[s.dateKey] == null);
  const apply = valuesToApply(reduceImportedSamples(plain), current, EPSILON.water);
  const consumedAt: Record<string, number> = {};
  const added: Record<string, number> = {};
  for (const s of samples) {
    const at = overrides[s.dateKey];
    // `!(s.endMs > at)` rather than `s.endMs <= at`: a NaN end compares false
    // both ways, and would be added again on every run (and poison the
    // watermark with NaN).
    if (at == null || s.fromUs || !Number.isFinite(s.value) || s.value <= 0 || !(s.endMs > at)) continue;
    added[s.dateKey] = (added[s.dateKey] ?? 0) + s.value;
    consumedAt[s.dateKey] = Math.max(consumedAt[s.dateKey] ?? 0, s.endMs);
  }
  for (const [dateKey, extra] of Object.entries(added)) apply[dateKey] = (current[dateKey] ?? 0) + extra;
  return { apply, consumedAt };
}

/** The scalar import itself, WITHOUT the in-flight guard, so {@link importAll}
 *  can hold one guard across both halves instead of two that can interleave.
 *  Reads {@link importWindow}'s days, not always {@link IMPORT_DAYS}. */
async function importScalars(uid: string, opts: ImportOptions = {}): Promise<number> {
  {
    const startedAt = Date.now();
    const window = importWindow(await readImportMark('scalars', uid), IMPORT_DAYS, startedAt, opts);
    // The first day applied, and the Firestore bound with it. `undefined` on a
    // full read, which keeps the exact pre-window behaviour: every stored day,
    // and the whole Health window.
    const sinceKey = window.full ? undefined : calendarDateKey(new Date(startedAt - window.days * DAY_MS));
    const readDays = window.full ? IMPORT_DAYS : window.days + EDGE_SLACK_DAYS;
    const [current, boundary] = await Promise.all([
      getHealthScalarsOnce(uid, sinceKey),
      // One profile read per run, for the sleep guard alone (#80). It falls
      // back to MIDNIGHT on failure, under which the guard is exactly what it
      // was before — so this cannot block an import.
      getDayBoundaryOnce(uid),
    ]);
    let applied = 0;
    for (const kind of IMPORT_KINDS) {
      const all = await health.readSamples(kind, readDays, boundary);
      // The slack days are read only so the window's first day is read whole
      // ({@link EDGE_SLACK_DAYS}); they are not applied, and Firestore was not
      // read for them. Keys are `YYYY-MM-DD`, so string order is date order.
      const read = sinceKey ? all.filter((s) => s.dateKey >= sinceKey) : all;
      if (kind === 'water') {
        // Water is a SUM: an override cannot simply drop older samples the
        // way it does for weight, or the later sips alone would overwrite the
        // in-app total. See `waterToApply`.
        const overrides = await readManualOverrides(uid, 'water');
        const { apply, consumedAt } = waterToApply(read, overrides, current.water);
        await writeImportedDays(uid, 'water', apply, { boundary, wokeAt: {} });
        // Move each day's watermark past what was just added, so the next run
        // does not add the same samples again — only once the write landed,
        // as before batching: a failed write leaves the samples to add again.
        for (const dateKey of Object.keys(apply)) {
          if (consumedAt[dateKey] != null) await recordManualOverride(uid, 'water', dateKey, consumedAt[dateKey]);
          applied++;
        }
        continue;
      }
      // A day the user deleted or retyped by hand is THEIRS: samples that
      // ended before that act are superseded by it (Body review, bug 1). Done
      // before the fold, because the fold throws the sample times away.
      const samples = OVERRIDABLE.has(kind)
        ? dropOverriddenSamples(read, await readManualOverrides(uid, kind as OverrideKind))
        : read;
      const reduced = reduceImportedSamples(samples);
      // `reduceImportedSamples` folds sleep per source (largest source wins)
      // and throws the sample times away with it. The wake instant is not part of the value and is not
      // stored — it only tells the guard which document could hold the manual
      // twin of this night.
      const run: ImportRun = {
        boundary,
        wokeAt: kind === 'sleep' ? latestSampleEndByDay(samples) : {},
      };
      const changed = valuesToApply(reduced, current[kind], EPSILON[kind]);
      // Steps and their distance are bucketed at midnight in the device's
      // CURRENT zone: a final day counted in another zone stays as it was
      // (core `stepDaysToWrite`, 2026-11-06).
      const toApply = kind === 'steps' || kind === 'distance'
        ? stepDaysToWrite(changed, current.activityTz ?? {}, deviceTimeZone(), new Date())
        : changed;
      await writeImportedDays(uid, kind, toApply, run);
      applied += Object.keys(toApply).length;
    }
    // Only a run that got here moves the window: a failure anywhere above
    // leaves the last good mark, so the next run re-reads from there.
    await writeImportMark('scalars', uid, window.full, startedAt);
    return applied;
  }
}

/**
 * Pull workouts from the OS health store and fold them into Train history
 * (ADR-0025 / ADR-0026).
 *
 * Shape of the result: an imported workout becomes a `WorkoutSession` with
 * `exercises: []` and one `CardioBlock`, unless a session already exists on
 * that local day — in which case the block joins it, so a lifting day with a
 * ring-detected finisher stays ONE history row.
 *
 * Idempotent by `sourceId`: re-importing the same run updates its block instead
 * of adding a second copy. A block that merely OVERLAPS a hand-logged one is
 * still added, deliberately — that is a question for the user, and
 * `looksLikeSameEffort` is what the UI asks it with. Silently collapsing them
 * here is the merge ADR-0026 decision 4 refuses, because a false positive
 * destroys a real training record.
 *
 * Returns the number of sessions written.
 */
export async function importHealthWorkouts(uid: string, opts: ImportOptions = {}): Promise<number> {
  if (!uid || !(await isHealthConnected())) return 0;
  // The same incremental window as the scalars (see {@link OVERLAP_DAYS}),
  // over {@link WORKOUT_IMPORT_DAYS} and never under the HR re-read window.
  // Re-reading 90 days bought nothing a week's re-scan does not: a workout
  // deleted in Health was never removed here (the import only adds and
  // updates by `sourceId`), and a deletion HERE is held by `dismissedSourceIds`
  // and `healthTombstones` whatever the window. On Android it was 2 aggregate
  // calls per workout, per foreground.
  const startedAt = Date.now();
  const window = importWindow(await readImportMark('workouts', uid), WORKOUT_IMPORT_DAYS, startedAt, {
    ...opts,
    minDays: WORKOUT_MIN_WINDOW_DAYS,
  });

  // Heart rate is read for the last week only — except once, after the HR
  // scope is granted (2026-10-20), when it is read for a YEAR so the walks
  // already stored get theirs, merged Zone 2 blocks included (owner: "past
  // walks too"). Past the normal 90-day window the backfill only updates what
  // is stored. It counts as done only with the scope current — a run before
  // the reconnect reads no HR — and only after the write, so an interrupted
  // run tries again; a reconnect clears it (`connectHealth`).
  const backfill = !(await AsyncStorage.getItem(HR_BACKFILL_KEY));
  // Remembered for the Today reconnect prompt: only someone whose workouts
  // come from a Watch gains anything from granting heart rate.
  const readSawWatch = (list: readonly HealthWorkout[]) =>
    list.some((w) => normalizeProvider(w.sourceBundleId, w.sourceName) === 'apple-watch');
  const days = backfill ? HR_BACKFILL_DAYS : window.days;
  const raw = await health.readWorkouts(days, backfill ? { hrWindowMs: HR_BACKFILL_DAYS * 86_400_000 } : undefined);
  if (readSawWatch(raw)) await AsyncStorage.setItem(SAW_APPLE_WATCH_KEY, '1');
  const written = await writeImportedBlocks(
    uid,
    toImportableBlocks(raw),
    backfill ? { storedOnlyBefore: new Date(Date.now() - WORKOUT_IMPORT_DAYS * 86_400_000) } : {},
  );
  if (backfill && raw.length && !(await needsHealthReauth())) await AsyncStorage.setItem(HR_BACKFILL_KEY, '1');
  // The backfill read a year, which covers the full 90-day window too.
  await writeImportMark('workouts', uid, backfill || window.full, startedAt);
  return written;
}

/** Set once the one-time workout heart-rate backfill has run with the HR
 *  scope granted. v2: v1 (`c2850e48`) read 90 days and did not reach merged
 *  blocks, so it runs again. */
export const HR_BACKFILL_KEY = 'ignia.health.hrBackfill.v2';
/** How far back the one-time backfill reads. */
const HR_BACKFILL_DAYS = 365;
// The Today reconnect prompt's rule and keys live in `./health-reconnect-rule`
// (dependency-free, so screens and tests reach it without this module).
export {
  RECONNECT_SNOOZE_KEY,
  RECONNECT_SNOOZE_MS,
  SAW_APPLE_WATCH_KEY,
  shouldPromptReconnect,
} from './health-reconnect-rule';

/**
 * The shared tail of both import transports: raw workout records → the blocks
 * worth storing.
 *
 * Split out when the Oura Cloud API became a second reader (issue #72). Both
 * transports produce `HealthWorkout`, so both filter identically — and they
 * must, or "what counts as importable" quietly forks per road and the same run
 * is kept by one path and dropped by the other.
 */
export function toImportableBlocks(raw: readonly HealthWorkout[]): CardioBlock[] {
  return partitionImportable(raw).blocks;
}

/**
 * The same pipeline as {@link toImportableBlocks}, but it also says how many
 * records were **deliberately declined for not being cardio**.
 *
 * That count exists because of #102, and the bug there was a reporting one
 * rather than a logic one. The one real Oura ring on this project was
 * connected, syncing, and returning two workouts on every call — and nothing
 * appeared in Train. Both records were `strengthTraining` and `other`, so the
 * filter below dropped them, exactly as intended. The system was working.
 *
 * **What was wrong is that it looked identical to a broken integration.** The
 * screen said "no workouts", the same words it would use for a ring that had
 * recorded nothing, and the user has no way to tell those apart. That is the
 * empty-state rule ADR-0026 sets for this integration, failing in a case
 * nobody had anticipated: not "connected vs no data", but "declined vs no
 * data".
 *
 * `nonCardio` is counted BEFORE `isLoggedCardioBlock` so it means what it says
 * — a strength session, not a prescription nobody performed.
 */
export function partitionImportable(raw: readonly HealthWorkout[]): {
  blocks: CardioBlock[];
  nonCardio: number;
} {
  const mapped = importableWorkouts(raw).map(toCardioBlockFromHealth);
  // Anything the modality table could not place is NOT imported. Oura and
  // the Watch both record strength training, and importing those as cardio
  // would duplicate the sessions the user logs in Train by hand — with no
  // way to tell the copies apart afterwards. A missed import is recoverable;
  // a duplicated history is not.
  const nonCardio = mapped.filter((b) => b.modality === 'other').length;
  return {
    blocks: mapped.filter((b) => b.modality !== 'other').filter(isLoggedCardioBlock),
    nonCardio,
  };
}

/**
 * Fold imported blocks into Train history — the write half, shared by both
 * transports.
 *
 * See {@link importHealthWorkouts} for the shape and the idempotency rules;
 * this is that function's body from the grouping step down, given a name so
 * the Oura Cloud path (`importOuraWorkouts` in `./oura`) reaches the same
 * writes rather than growing a parallel set of them.
 *
 * The one thing worth restating here: matching is by `sourceId`, and the two
 * transports have DIFFERENT id namespaces for the same run. That is not this
 * function's problem to solve — `mergeImportedBlocks` correctly adds both, and
 * `looksLikeSameEffort` is what surfaces the pair to the user, on screen,
 * where a person can answer. Collapsing them here would be the silent merge
 * ADR-0026 decision 4 refuses.
 */
/** Firestore's rejection for an `updateDoc` whose target no longer exists. */
function isNotFound(err: unknown): boolean {
  return (err as { code?: unknown } | null)?.code === 'not-found';
}

/**
 * One imported-block write at a time, across BOTH transports.
 *
 * `importAll`'s in-flight flag guards only the Health road. Oura's automatic
 * import, Oura's *Sync now* and the Health import all end here, and two of them
 * running together each read the same sessions, each find no `sourceId` match
 * and each write the run — a duplicate session per overlap. The read has to sit
 * inside the lock with the write, so the second run sees the first one's work.
 */
let blockChain: Promise<unknown> = Promise.resolve();

export function writeImportedBlocks(
  uid: string,
  blocks: CardioBlock[],
  opts: ImportWriteOptions = {},
): Promise<number> {
  if (!blocks.length) return Promise.resolve(0);
  const run = blockChain.then(
    () => writeImportedBlocksNow(uid, blocks, opts),
    () => writeImportedBlocksNow(uid, blocks, opts),
  );
  blockChain = run.catch(() => undefined);
  return run;
}

/**
 * Route each incoming block to the session it belongs in on its day.
 *
 * Every same-day session is consulted, not just the newest (2026-10-15 audit):
 * a block already stored in an OLDER session of the day — or dismissed from
 * one — was re-added to the newest, resurrecting what the user removed. So:
 *
 * - a `sourceId` dismissed from ANY session of the day, or tombstoned on the
 *   account (`healthTombstones`, 2026-10-20 — a deletion that outlives the
 *   session it was removed from, a reinstall, and an older build), is dropped;
 * - a `sourceId` already stored updates THAT session in place;
 * - a new block joins a COMPLETED session only when it starts or ends inside
 *   that session's window — its start to its end + 15 min (core
 *   `inSessionWindow`, owner 2026-10-20). Until then it joined the newest
 *   completed session of the day whatever the hour, so a 20:33 walk sat on the
 *   morning's Push Day;
 * - inside the window, a block within ±25 % of the session's hand-logged
 *   Zone 2 IS that walk recorded by the Watch, and is MERGED into it
 *   (`zone2MergeIndex` / `mergeIntoZone2`) rather than stored beside it. Its
 *   `sourceId` is recorded as dismissed so the import never adds it as a row.
 *   This is the one automatic merge, and the owner asked for it: the
 *   suggest-never-merge rule (ADR-0026 decision 4) still holds everywhere
 *   else;
 * - a new block that ends after an ACTIVE session of the day began waits: that
 *   session is live on the device, its Zone 2 may not be typed yet, and it is
 *   not a candidate until it completes. The next import routes the block. Until
 *   2026-10-30 it became a standalone session on the spot, and a re-read then
 *   finds it by `sourceId`, so it never reached the merge: the 10/27 Leg Day
 *   walk, imported 13 s before the session was finished, is the case that
 *   found it;
 * - anything else gets its own completed session, with no template — never an
 *   active one, which is live on the device.
 */
export function routeImportedBlocks(
  daySessions: readonly WorkoutSession[],
  incoming: readonly CardioBlock[],
  tombstones: ReadonlySet<string> = new Set(),
): {
  updates: Map<WorkoutSession, CardioBlock[]>;
  merges: Map<WorkoutSession, { index: number; block: CardioBlock }[]>;
  /** A re-read of a workout already MERGED into a hand-logged block: its
   *  heart rate, for that block (`fillMergedHr`). */
  hrFills: Map<WorkoutSession, { index: number; block: CardioBlock }[]>;
  fresh: CardioBlock[];
} {
  const dismissed = new Set(daySessions.flatMap((s) => s.dismissedSourceIds ?? []));
  const updates = new Map<WorkoutSession, CardioBlock[]>();
  const merges = new Map<WorkoutSession, { index: number; block: CardioBlock }[]>();
  const hrFills = new Map<WorkoutSession, { index: number; block: CardioBlock }[]>();
  const fresh: CardioBlock[] = [];
  const push = <V>(m: Map<WorkoutSession, V[]>, s: WorkoutSession, v: V) => {
    const list = m.get(s);
    if (list) list.push(v);
    else m.set(s, [v]);
  };
  // Lifting sessions first: a walk inside both a lift's window and a
  // cardio-only session's belongs with the lift.
  const candidates = daySessions
    .filter((s) => s.id && s.status !== 'active')
    .slice()
    .sort((a, b) => (b.exercises?.length ? 1 : 0) - (a.exercises?.length ? 1 : 0));
  for (const b of incoming) {
    // Merged before: never a row again (it is dismissed and tombstoned), but
    // its heart rate still belongs to the block it was merged into.
    const mergedHome = b.sourceId
      ? daySessions.find((s) => (s.cardio ?? []).some((c) => c.mergedSourceIds?.includes(b.sourceId!)))
      : undefined;
    if (mergedHome) {
      if (mergedHome.id && mergedHome.status !== 'active' && (b.avgHr !== undefined || b.maxHr !== undefined)) {
        const index = (mergedHome.cardio ?? []).findIndex((c) => c.mergedSourceIds?.includes(b.sourceId!));
        push(hrFills, mergedHome, { index, block: b });
      }
      continue;
    }
    if (b.sourceId && (dismissed.has(b.sourceId) || tombstones.has(b.sourceId))) continue;
    const home = b.sourceId
      ? daySessions.find((s) => (s.cardio ?? []).some((c) => c.sourceId === b.sourceId))
      : undefined;
    if (home) {
      // Already stored. An active session is left alone; it is re-merged once
      // it completes, on the next import.
      if (home.id && home.status !== 'active') push(updates, home, b);
      continue;
    }
    const target = candidates.find((s) => inSessionWindow(s, b));
    if (!target) {
      if (daySessions.some((s) => s.status === 'active' && endsAfterStart(s, b))) continue;
      fresh.push(b);
      continue;
    }
    const taken = new Set((merges.get(target) ?? []).map((m) => m.index));
    const index = zone2MergeIndex(target, b);
    if (index >= 0 && !taken.has(index)) push(merges, target, { index, block: b });
    else push(updates, target, b);
  }
  return { updates, merges, hrFills, fresh };
}

/** The block ended after `session` began. A block with no start cannot say. */
function endsAfterStart(session: WorkoutSession, block: CardioBlock): boolean {
  const start = block.startedAt?.getTime();
  return start != null && Number.isFinite(start) && start + block.durationSec * 1000 >= session.date.getTime();
}

export interface ImportWriteOptions {
  /** Workouts that started before this only UPDATE what is already stored
   *  (by `sourceId` or `mergedSourceIds`) — the HR backfill reads a year,
   *  and a year-old walk nobody imported must not appear as a new entry. */
  storedOnlyBefore?: Date;
}

/** Where the session read for `blocks` starts: {@link SESSION_LOOKBEHIND_MS}
 *  before the oldest block. A block with no start is filed under today (see
 *  the grouping below), and an unreadable start cannot bound anything, so
 *  both count as now. Exported for the test. */
export function sessionsSince(blocks: readonly CardioBlock[], nowMs: number = Date.now()): Date {
  let oldest = nowMs;
  for (const b of blocks) {
    const t = b.startedAt?.getTime();
    if (t != null && Number.isFinite(t) && t < oldest) oldest = t;
  }
  return new Date(oldest - SESSION_LOOKBEHIND_MS);
}

async function writeImportedBlocksNow(uid: string, blocks: CardioBlock[], opts: ImportWriteOptions = {}): Promise<number> {

  // ADR-0030 Q5. These two keys are MATCHED AGAINST EACH OTHER to decide
  // whether an imported run folds into a session the user already logged, so
  // they move together or not at all — converting one and not the other would
  // stop a 00:30 run finding the session it belongs to and write a duplicate
  // day instead. That coupling is why this was left until the decision existed.
  //
  // The three reads are independent, so they go out together (2026-10-21).
  // The session read starts at the oldest incoming block's day: a block is
  // only ever routed into a session of its own day, so an older session can
  // change nothing — unbounded, it read the newest 200 sessions, exercises and
  // all, to place one walk from this morning.
  //
  // Account-level deletions (written server-side, `healthTombstones`). A read
  // that fails imports as before rather than not at all: the per-session
  // `dismissedSourceIds` still hold, and the server strips a tombstoned block.
  const [boundary, sessions, tombstones] = await Promise.all([
    getDayBoundaryOnce(uid),
    getRecentSessionsSince(uid, sessionsSince(blocks), SESSION_SCAN_LIMIT),
    Promise.resolve()
      .then(() => getHealthTombstones(uid))
      .catch(() => new Set<string>()),
  ]);
  // Sessions come back newest-first, and each day's list keeps that order.
  const byDay = new Map<string, WorkoutSession[]>();
  for (const s of sessions) {
    const key = dayKeyAt(s.date, boundary);
    const list = byDay.get(key);
    if (list) list.push(s);
    else byDay.set(key, [s]);
  }

  const cutoff = opts.storedOnlyBefore?.getTime();
  const stored = new Set(sessions.flatMap((s) => (s.cardio ?? []).flatMap((c) => [c.sourceId, ...(c.mergedSourceIds ?? [])])));
  const wanted = cutoff == null
    ? blocks
    : blocks.filter((b) => !b.startedAt || b.startedAt.getTime() >= cutoff || (b.sourceId != null && stored.has(b.sourceId)));

  // Group by day first so two runs on one day become one write, not two.
  const perDay = new Map<string, CardioBlock[]>();
  for (const b of wanted) {
    const key = dayKeyAt(b.startedAt ?? new Date(), boundary);
    const list = perDay.get(key);
    if (list) list.push(b);
    else perDay.set(key, [b]);
  }

  let written = 0;
  for (const [dayKey, incoming] of perDay) {
    const { updates, merges, hrFills, fresh } = routeImportedBlocks(byDay.get(dayKey) ?? [], incoming, tombstones);
    for (const existing of new Set([...updates.keys(), ...merges.keys(), ...hrFills.keys()])) {
      let cardio = (existing.cardio ?? []).slice();
      let dismissedIds = existing.dismissedSourceIds ?? [];
      let filled = false;
      for (const { index, block } of hrFills.get(existing) ?? []) {
        const next = fillMergedHr(cardio[index], block);
        if (next !== cardio[index]) {
          cardio[index] = next;
          filled = true;
        }
      }
      const folded = merges.get(existing) ?? [];
      for (const { index, block } of folded) {
        cardio[index] = mergeIntoZone2(cardio[index], block);
        if (block.sourceId && !dismissedIds.includes(block.sourceId)) dismissedIds = [...dismissedIds, block.sourceId];
      }
      const { blocks: merged, changed } = mergeImportedBlocks(cardio, updates.get(existing) ?? [], dismissedIds);
      cardio = merged;
      if ((!changed && !folded.length && !filled) || !existing.id) continue;
      try {
        await updateSession(uid, existing.id, {
          cardio,
          ...(folded.length ? { dismissedSourceIds: dismissedIds } : {}),
        });
      } catch (err) {
        // The session was read a moment ago and is gone now — the user
        // discarded or deleted it while the (slow, on Android) health read
        // was in flight. That is their call, not a failure; the import runs
        // again on the next foreground. Anything else still propagates.
        if (isNotFound(err)) continue;
        throw err;
      }
      written++;
    }
    // One standalone session per workout, at its own start: a morning run and
    // an evening walk are two entries, not one session holding both. The
    // session alone makes the day a trained one for the streak and History
    // (core `trainedDayRows`); no marker row is written since 2026-10-15.
    for (const b of fresh) {
      await startSession(uid, { status: 'completed', date: b.startedAt ?? parseYmd(dayKey), exercises: [], cardio: [b] });
      written++;
    }
  }
  return written;
}

/**
 * Both halves of the import, under ONE in-flight guard.
 *
 * The guard has to wrap the pair rather than each half: `useHealthAutoImport`
 * fires on every foreground and Settings offers a manual *Sync now*, so two
 * runs can overlap — and two concurrent workout imports would each read the
 * same sessions, find no `sourceId` match, and write the same run twice. The
 * scalar half has been guarded since it shipped; the workout half needs it
 * more, because its writes create documents rather than overwrite them.
 *
 * Workouts run second on purpose. The scalar import is the one a user is
 * waiting on (a fresh scale reading on Today), and a slow per-session
 * aggregate on Android must not hold it up.
 *
 * `opts.auto` is the foreground hook alone: it is skipped inside
 * {@link AUTO_IMPORT_MIN_GAP_MS} of the last complete run, and returns 0
 * without stamping a sync. Every other caller — Today's pull to refresh, Body,
 * Connected apps, a connect — is a person asking, and is never throttled.
 */
export async function importAll(uid: string, opts: ImportOptions = {}): Promise<number> {
  // Taken before the first await — see `importHealth`.
  if (importing || !uid) return 0;
  importing = true;
  try {
    if (!(await isHealthConnected())) return 0;
    if (opts.auto && !(await autoImportDue(uid))) return 0;
    const scalars = await importScalars(uid, opts);
    const workouts = await importHealthWorkouts(uid, opts);
    // Recorded only for a run that FINISHED: a locked-device failure halfway
    // through must not stamp "synced just now" on the Connected apps card.
    await recordHealthSync(scalars + workouts);
    return scalars + workouts;
  } finally {
    importing = false;
  }
}

// ── Export wrappers — guarded + swallow (never fail the Firestore write) ──

/** Exports that delete-then-write run one at a time: two quick water taps
 *  interleaved as delete, delete, write, write and left two samples. */
let exportChain: Promise<unknown> = Promise.resolve();
function serialExport(fn: () => Promise<void>): Promise<void> {
  const run = exportChain.then(fn, fn);
  exportChain = run.catch(() => undefined);
  return run;
}

/**
 * Mirror a day's value to Health.
 *
 * With `manual`, the value is one the USER entered in Ignia (Today's water and
 * sleep, Finish-sheet and onboarding weigh-ins — 2026-10-15 audit), and two
 * things follow:
 *
 * - **It REPLACES what Ignia exported for that day.** The value is the day's
 *   total, so writing it beside the previous export stacked them — Health sums
 *   water, and every tap added another whole-day total.
 * - **The importer is told** (`health-overrides.ts`) for weight and water, so
 *   a scale's or another app's sample stops overwriting it. Sleep needs no
 *   record: a typed night is `source: 'manual'` and `importDailySleep` already
 *   refuses to overwrite it.
 */
export async function exportDaily(
  kind: WritableKind,
  dateKey: string,
  value: number,
  manual?: { uid: string },
): Promise<void> {
  if (!manual || kind === 'bodyFat') {
    try {
      if (await isHealthConnected()) await health.writeDaily(kind, dateKey, value);
    } catch {
      /* Health write is best-effort; the Firestore write already succeeded. */
    }
    return;
  }
  if (kind === 'weight' || kind === 'water') await recordManualOverride(manual.uid, kind, dateKey);
  await serialExport(async () => {
    try {
      if (!(await isHealthConnected())) return;
      try {
        await health.deleteDaily(kind, dateKey);
      } catch {
        /* A failed tidy-up still exports the new value. */
      }
      // Zero is "nothing that day": the delete already said it.
      if (value > 0) await health.writeDaily(kind, dateKey, value);
    } catch {
      /* best-effort */
    }
  });
}

/**
 * Export a hand-typed weigh-in, replacing what Ignia exported for that day
 * before, and record the manual act for the importer.
 *
 * Two fixes in one call, both from the Body review. The override is bug 1's
 * other half: a correction typed over a scale's reading used to be reverted to
 * the scale's number on the next foreground import. The replace is the
 * export-side twin — every edit of a past day exported ANOTHER sample, so
 * Apple Health showed each correction stacked beside the value it corrected.
 * The delete only ever reaches our own samples (`HealthPort.deleteDaily`).
 *
 * Best-effort like every export: nothing here can fail the Firestore write.
 */
export async function exportManualWeight(uid: string, dateKey: string, lb: number): Promise<void> {
  await exportDaily('weight', dateKey, lb, { uid });
}

/**
 * The Health half of deleting a weigh-in (Body review, bug 1).
 *
 * Records the manual act, so a scale's sample for the day stops resurrecting
 * it on every foreground, then removes the sample Ignia itself exported. True
 * when that sample was removed — what the delete receipt says "also from Apple
 * Health" on (C4). False when Health is off or the platform declined, which is
 * not an error: the weigh-in is gone from Ignia either way.
 */
export async function forgetHealthWeight(uid: string, dateKey: string): Promise<boolean> {
  await recordManualOverride(uid, 'weight', dateKey);
  try {
    if (!(await isHealthConnected())) return false;
    return await health.deleteDaily('weight', dateKey);
  } catch {
    return false;
  }
}

/**
 * Where a user fixes a denied Health permission. Neither OS lets an app
 * re-show its permission prompt once declined, so "Permission denied" with no
 * way forward was a dead end (Body review, U11).
 *
 * iOS: the Health app (Sharing → Apps → Ignia is where the toggles are); the
 * app's own Settings page if the URL is refused. Android: Health Connect's own
 * settings screen, lazily required like every other Health Connect call.
 */
export async function openHealthPermissions(): Promise<void> {
  if (Platform.OS === 'android') {
    try {
      const HC = await import('react-native-health-connect');
      HC.openHealthConnectSettings();
      return;
    } catch {
      /* fall through to the app's settings */
    }
  } else if (Platform.OS === 'ios') {
    try {
      await Linking.openURL('x-apple-health://');
      return;
    } catch {
      /* fall through */
    }
  }
  await Linking.openSettings().catch(() => {});
}

/** A Health op that could not run — permission refused, store locked, Health
 *  Connect absent. Expected, so a log line and not Sentry; never a throw. */
function noteHealthNoop(where: string, e: unknown): void {
  console.warn(`[health] ${where} skipped`, (e as Error)?.message ?? e);
}

/**
 * Mirror one logged meal to Health, tagged with its log id so an undo, delete
 * or edit can reach it later ({@link forgetNutrition}, {@link replaceNutrition}).
 *
 * Serialized on the same chain as the daily exports: an add and an Undo tapped
 * a second later must reach the store in that order, or the delete runs first,
 * finds nothing, and the write lands behind it for good.
 *
 * The tag is recorded BEFORE the write, so a write that half-landed (energy
 * saved, fat refused) is still known to be tagged and an edit replaces it.
 */
export async function exportNutrition(entry: NutritionExport): Promise<void> {
  await serialExport(async () => {
    try {
      if (!(await isHealthConnected())) return;
      if (entry.logId) await markNutritionTagged(entry.logId, entry.at);
      await health.writeNutrition(entry);
    } catch (e) {
      noteHealthNoop('exportNutrition', e);
    }
  });
}

/**
 * Remove what Ignia exported to Health for these logs — the Health half of an
 * undo or a delete. Only Ignia's own samples can go (the platforms' rule), and
 * only tagged ones are matched: a meal exported before tagging (2026-10-15)
 * stays in Health. Best-effort and never throws; a refused permission is a
 * logged no-op.
 */
export async function forgetNutrition(logIds: readonly string[]): Promise<void> {
  if (logIds.length === 0) return;
  await serialExport(async () => {
    try {
      if (!(await isHealthConnected())) return;
      for (const id of logIds) {
        try {
          await health.deleteNutrition(id);
        } catch (e) {
          noteHealthNoop('deleteNutrition', e);
        }
      }
      await forgetNutritionTags(logIds);
    } catch (e) {
      noteHealthNoop('forgetNutrition', e);
    }
  });
}

/** An edit's new values. `at` is optional: an edit that did not retime the
 *  row carries no time, and the tagged export's own instant is reused. */
export type NutritionReplacement = Omit<NutritionExport, 'at' | 'logId'> & { at?: Date };

/**
 * The Health half of an edit: delete the log's tagged samples, then export the
 * new values (`entry`; `null` or 0 kcal = the row no longer carries a meal).
 *
 * Writes ONLY when the old export is known to have been tagged — this device
 * recorded the tag (`health-nutrition-tags.ts`), or HealthKit's delete counted
 * something. An untagged (pre-2026-10-15, or never-exported) log is left
 * exactly as it was: its samples cannot be found, so writing the new values
 * would put the meal in Health twice. A failed delete writes nothing for the
 * same reason, and so does an edit whose time cannot be known (no time on the
 * edit and no tag to take it from) — it would re-date the meal to now.
 */
export async function replaceNutrition(
  logId: string,
  entry: NutritionReplacement | null,
): Promise<void> {
  await serialExport(async () => {
    try {
      if (!(await isHealthConnected())) return;
      const tag = await getNutritionTag(logId);
      const writes = !!entry && entry.kcal > 0;
      const at = entry?.at ?? (tag ? new Date(tag.at) : undefined);
      if (writes && !at) return;
      // No tag on file and a delete that cannot say whether it found anything
      // (Health Connect): the export may still be in Health tagged — the tag
      // was lost to a reinstall or the cap — and deleting it here would
      // remove the meal outright, since nothing proves it may be rewritten.
      // Leave it as it was, like any untagged export.
      if (!tag && writes && !health.nutritionDeleteCounts) return;
      let removed: number | undefined;
      try {
        removed = await health.deleteNutrition(logId);
      } catch (e) {
        noteHealthNoop('deleteNutrition', e);
        return;
      }
      if (!tag && !((removed ?? 0) > 0)) return;
      if (writes && entry && at) {
        await markNutritionTagged(logId, at);
        await health.writeNutrition({ ...entry, at, logId });
      } else {
        await forgetNutritionTags([logId]);
      }
    } catch (e) {
      noteHealthNoop('replaceNutrition', e);
    }
  });
}

/** Session starts already written to Health (train audit #18, round 2): a
 *  replayed finish — the pending-write retry, a second tap — has the same
 *  start, and wrote a second workout. Kept on the device, last few only. */
export const HEALTH_EXPORTED_WORKOUTS_KEY = 'health.exportedWorkouts.v1';
const EXPORTED_KEEP = 30;

export async function exportWorkout(w: WorkoutExport): Promise<void> {
  try {
    if (!(await isHealthConnected())) return;
    const key = w.start.toISOString();
    const raw = await AsyncStorage.getItem(HEALTH_EXPORTED_WORKOUTS_KEY);
    const done: string[] = raw ? (JSON.parse(raw) as string[]) : [];
    if (done.includes(key)) return;
    await health.writeWorkout(w);
    await AsyncStorage.setItem(HEALTH_EXPORTED_WORKOUTS_KEY, JSON.stringify([...done, key].slice(-EXPORTED_KEEP)));
  } catch {
    /* best-effort */
  }
}

// ── Hooks ──

/**
 * Settings control surface: availability + connection state, connect/disconnect,
 * and a manual "Sync now". Connecting runs an immediate import so the user sees
 * their Health weight land right away.
 */
export function useHealthSync(uid: string | undefined) {
  const [available, setAvailable] = useState(false);
  const [connected, setConnected] = useState(false);
  const [syncing, setSyncing] = useState(false);
  /** Connected, but under a scope set that predates cardio import. The UI has
   *  to state this, because an unauthorized read returns an empty list on both
   *  platforms — so "reconnect to import workouts" cannot be inferred from the
   *  data and must be tracked here. */
  const [needsReauth, setNeedsReauth] = useState(false);
  /** When the last import finished and what it wrote — the evidence the
   *  Connected apps card promised and never had for Health (bug 14). */
  const status = useHealthStatus();
  const lastSync: HealthLastSync | null = status?.lastSync ?? null;

  useEffect(() => {
    let alive = true;
    void health.isAvailable().then((a) => alive && setAvailable(a));
    void isHealthConnected().then((c) => alive && setConnected(c));
    void needsHealthReauth().then((n) => alive && setNeedsReauth(n));
    return () => {
      alive = false;
    };
  }, []);

  const connect = useCallback(async () => {
    const ok = await connectHealth();
    setConnected(ok);
    if (ok && uid) {
      setSyncing(true);
      // `.finally`, not `try/finally` (here and in `syncNow`): the React
      // Compiler skips a hook holding the statement form. Same outcome — the
      // flag clears either way and a rejection still propagates.
      await importAll(uid).finally(() => setSyncing(false));
    }
    setNeedsReauth(await needsHealthReauth());
    return ok;
  }, [uid]);

  const disconnect = useCallback(async () => {
    await disconnectHealth();
    setConnected(false);
    setNeedsReauth(false);
  }, []);

  // `full`: Connected apps' *Sync now* is the one place a user can say
  // "something old is missing" (a scale's backfill, a type switched on in the
  // OS settings) — the cases the incremental window defers to the weekly
  // re-scan. Rare and asked for, so it pays for the whole window, as every
  // run did before 2026-10-21.
  const syncNow = useCallback(async () => {
    if (!uid) return 0;
    setSyncing(true);
    return await importAll(uid, { full: true }).finally(() => setSyncing(false));
  }, [uid]);

  return { available, connected, syncing, needsReauth, lastSync, connect, disconnect, syncNow };
}

/**
 * App-shell auto-import: pull from Health once after launch and whenever the
 * app returns to the foreground (guarded/no-op when disconnected). Mount once
 * high in the authed tree so a fresh scale reading shows up without opening
 * Settings.
 *
 * **It waits its turn (2026-10-21).** It used to start on mount — the same
 * instant Today opened its listeners — and every foreground, unthrottled, ran
 * the heaviest work the app does: a Health read of every kind, the Firestore
 * reads to diff against, and a write per changed day, each of which re-fired
 * Today's listeners mid-render. Now:
 *
 * - the launch run waits {@link LAUNCH_IMPORT_DELAY_MS} and then for an idle
 *   frame, so Today paints from its own listeners first;
 * - a foreground run also waits for an idle frame, and is skipped inside
 *   {@link AUTO_IMPORT_MIN_GAP_MS} of the last complete one (`opts.auto`);
 * - going to the background cancels a run that has not started yet, for the
 *   same reason the trigger is "active" only (below).
 *
 * The flush of parked body writes is NOT deferred: it is the user's own data
 * waiting on a socket, it is a no-op when nothing is parked, and it never
 * touches the health store.
 */
/**
 * HealthKit refuses every read while the device is locked, and says so with
 * `com.apple.healthkit Code=6 "Protected health data is inaccessible"`. That
 * is documented Apple behaviour, not a failure — the encryption key for the
 * health store is derived from the passcode and simply is not in memory.
 *
 * It reached Sentry anyway, from a real user's phone (build 60, 2026-08-23),
 * because `void promise` DISCARDS THE VALUE WITHOUT CATCHING THE REJECTION.
 * The two read the same at a glance and they are not the same thing: an
 * unhandled rejection in React Native is reported exactly like a crash.
 *
 * So this swallows the locked-device case by name and lets anything else
 * through to Sentry, where a real HealthKit fault still belongs.
 */

/** How long after launch the first automatic import waits before it even
 *  asks for an idle frame: past Today's first paint and its first snapshots. */
const LAUNCH_IMPORT_DELAY_MS = 3_000;

/**
 * Run `fn` on an idle frame; returns its cancel. `requestIdleCallback`, not
 * `InteractionManager.runAfterInteractions` — RN 0.86 deprecates the latter
 * and warns on first use, naming this as the replacement — with a timeout
 * where the runtime has none, like `useTrends`'s `idle`.
 */
function whenIdle(fn: () => void): () => void {
  const g = globalThis as {
    requestIdleCallback?: (cb: () => void) => number;
    cancelIdleCallback?: (h: number) => void;
  };
  if (g.requestIdleCallback && g.cancelIdleCallback) {
    const h = g.requestIdleCallback(fn);
    return () => g.cancelIdleCallback?.(h);
  }
  const h = setTimeout(fn, 0);
  return () => clearTimeout(h);
}

export function useHealthAutoImport(uid: string | undefined): void {
  useEffect(() => {
    if (!uid) return;
    let launch: ReturnType<typeof setTimeout> | undefined;
    let cancelIdle: (() => void) | undefined;
    const flush = (): void => {
      // Weigh-ins and measurements parked offline land on the same foreground
      // the import runs on (`pending-body.ts`). Independent of the import —
      // offline the flush waits on the socket, and the import is local.
      flushPendingBody(uid).catch(() => {
        /* Stays parked; the next foreground retries. */
      });
    };
    const cancelPending = (): void => {
      if (launch) clearTimeout(launch);
      launch = undefined;
      cancelIdle?.();
      cancelIdle = undefined;
    };
    const importWhenIdle = (): void => {
      cancelPending();
      cancelIdle = whenIdle(() => {
        cancelIdle = undefined;
        importAll(uid, { auto: true }).catch((err: unknown) => {
          if (isExpectedHealthState(err)) return;
          throw err;
        });
      });
    };
    flush();
    launch = setTimeout(importWhenIdle, LAUNCH_IMPORT_DELAY_MS);
    const sub = AppState.addEventListener('change', (state) => {
      // Only on the way back IN. A read fired as the app backgrounds is the
      // one guaranteed to hit a locked store — which is also why leaving
      // cancels a run still waiting for its idle frame. `inactive` (Control
      // Centre, a system alert over the launch) is not leaving.
      if (state === 'background') {
        cancelPending();
        return;
      }
      if (state !== 'active') return;
      flush();
      // A launch run still counting down covers this foreground; restarting
      // it here would only pull it back into the first paint.
      if (!launch) importWhenIdle();
    });
    return () => {
      cancelPending();
      sub.remove();
    };
  }, [uid]);
}
