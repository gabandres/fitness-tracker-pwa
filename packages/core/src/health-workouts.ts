/**
 * Health workouts — the pure mapping layer for the OS health store's EVENT
 * stream ([ADR-0026](../../../docs/adr/0026-oura-through-the-os-health-store.md)).
 *
 * The sibling of `./health-mapping`, which owns the DAILY SCALARS (weight,
 * sleep, water, steps, active energy) and says in its own header that
 * "per-event exports (nutrition, workouts) don't fit the daily-scalar shape".
 * This is that other shape, given a home.
 *
 * A workout is an event with a start, an end and a modality. Folding it
 * through `reduceImportedSamples`' one-value-per-day model would destroy
 * exactly the information that makes it a cardio session, so nothing here
 * touches `HealthKind`, `DAILY_FOLD` or `valuesToApply`.
 *
 * No native imports and no Firebase: the per-frontend adapter
 * (`apps/mobile/src/lib/health.ts`) reads HealthKit / Health Connect and hands
 * over {@link HealthWorkout}; everything from there is unit-testable with zero
 * devices, which matters because there is exactly one Oura ring available to
 * this project.
 */
import type { CardioBlock, CardioModality, CardioProvider, CardioSource } from './cardio';
import { clampCardioKcal, clampDistanceM, clampHr, isZone2 } from './cardio';

/**
 * One workout as the adapter reads it, normalized to neutral units but NOT
 * yet to our domain.
 *
 * `activityType` is whatever the platform called it, stringified — HealthKit's
 * `'running'`, Health Connect's `'RUNNING'` or `'EXERCISE_TYPE_RUNNING'`. It is
 * deliberately a string rather than a union: the platforms have ~80 values
 * each, they gain more every release, and an unknown one must degrade to
 * `other` rather than fail to typecheck.
 */
export interface HealthWorkout {
  /** Stable id from the platform's own store — the dedup key. */
  id: string;
  activityType: string;
  startMs: number;
  endMs: number;
  distanceM?: number;
  kcal?: number;
  avgHr?: number;
  /** Peak heart rate over the workout, bpm (iOS `getStatistic`, 2026-10-20). */
  maxHr?: number;
  /** HealthKit's `HKIndoorWorkout` metadata: true indoor, false outdoor,
   *  absent when the recorder did not say. Names the block the way the Watch
   *  does ("Outdoor Walk"). */
  indoor?: boolean;
  /** HealthKit `sourceRevision.source.bundleIdentifier` / Health Connect
   *  `metadata.dataOrigin.packageName`. */
  sourceBundleId?: string;
  /** HealthKit `sourceRevision.source.name`. Health Connect exposes no
   *  equivalent, so this is iOS-only and only ever a fallback. */
  sourceName?: string;
  /** True when the writing app was us — see `health-mapping`'s `fromUs`. Our
   *  own `writeWorkout` exports must never be re-imported as cardio. */
  fromUs: boolean;
  /**
   * Who recorded it, when the transport TOLD us rather than left us to guess.
   *
   * The OS health store never sets this: there, provenance is inferred from a
   * bundle id by {@link normalizeProvider}, which is a guess against a lookup
   * table. A record fetched from Oura's own API is not a guess — it came from
   * Oura, by construction — so that path sets this and the table is not
   * consulted at all.
   *
   * That asymmetry is worth knowing when a "via Oura" chip renders as `other`:
   * on the health path it means the pattern table missed, and on the cloud
   * path it cannot happen.
   */
  provider?: CardioProvider;
  /** Which transport delivered it. Absent means the OS health store, which is
   *  the only source that existed when this interface was written. */
  source?: CardioSource;
  /**
   * The user's own name for the effort, when the transport carries one.
   *
   * Oura's workout record has a `label` field; neither HealthKit nor Health
   * Connect has an equivalent, so this is cloud-only. It is USER DATA and is
   * never translated (ADR-0007, the precedent cues set), and it is used only
   * where {@link toCardioBlockFromHealth} would otherwise have to invent a
   * name — see there.
   */
  label?: string;
}

// ─── Provider provenance ────────────────────────────────────────

/**
 * Vendor patterns, matched against the lowercased bundle id AND the
 * human-readable source name.
 *
 * **Word-boundary regexes rather than substrings**, and that is not
 * fastidiousness. Both halves of the haystack have to work: a bundle id is
 * dot-separated (`com.ouraring.oura`, and Garmin ships
 * `com.garmin.connect.mobile` on iOS against
 * `com.garmin.android.apps.connectmobile` on Android), while HealthKit's
 * `source.name` is a bare display string — plain `'Oura'`. A substring table
 * tuned to bundle ids silently fails the name case, which is the one that
 * carries when a record arrives without a bundle id at all.
 *
 * A dot is a non-word character, so `\b` lands exactly on the segment
 * boundaries a bundle id already has.
 *
 * **Order is load-bearing.** Apple sits last because its identifiers are the
 * broadest — the Watch writes through `com.apple.health`, `com.apple.workout`
 * and others — so an earlier position would swallow a third-party app whose
 * own id merely mentions Apple.
 */
const PROVIDER_PATTERNS: readonly (readonly [CardioProvider, RegExp])[] = [
  ['oura', /\boura(ring)?\b/],
  ['whoop', /\bwhoop\b/],
  ['garmin', /\bgarmin\b/],
  ['apple-watch', /\bapple\b/],
];

/**
 * Which wearable authored a record. Display provenance only — it is what lets
 * the UI say "via Oura" rather than "via Apple Health", which is the whole
 * difference between reading as an integration and reading as a settings
 * toggle.
 *
 * Falls back to `other` rather than guessing. An unrecognized provider is a
 * fact about our table, not about the data, and labelling a Polar chest strap
 * "Apple Watch" is worse than labelling it nothing.
 */
export function normalizeProvider(
  bundleId: string | undefined,
  sourceName?: string,
): CardioProvider {
  const haystack = `${bundleId ?? ''} ${sourceName ?? ''}`.toLowerCase();
  if (!haystack.trim()) return 'other';
  for (const [provider, pattern] of PROVIDER_PATTERNS) {
    if (pattern.test(haystack)) return provider;
  }
  return 'other';
}

// ─── Modality ───────────────────────────────────────────────────

/**
 * Collapse a platform activity-type name to a comparison key: lowercase,
 * alphanumerics only. `'EXERCISE_TYPE_RUNNING'`, `'running'` and
 * `'HKWorkoutActivityTypeRunning'` all become `'exercisetyperunning'`,
 * `'running'` and `'hkworkoutactivitytyperunning'` — which is why matching
 * below is by *substring* rather than equality.
 */
function typeKey(activityType: string): string {
  return activityType.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Substring → modality, most specific first.
 *
 * Order is load-bearing and not alphabetical. `'stairclimbing'` must be tested
 * before `'climbing'`-like fragments, and `'walking'` before `'running'` would
 * be wrong for `'runningwalking'`-style compound names, so the specific
 * compounds sit above the bare words they contain.
 */
const MODALITY_PATTERNS: readonly (readonly [string, CardioModality])[] = [
  ['stairclimbing', 'stair'],
  ['stairs', 'stair'],
  ['stepper', 'stair'],
  ['elliptical', 'elliptical'],
  ['hiking', 'hike'],
  ['hike', 'hike'],
  ['walking', 'walk'],
  ['walk', 'walk'],
  ['running', 'run'],
  ['run', 'run'],
  ['cycling', 'ride'],
  ['biking', 'ride'],
  ['bike', 'ride'],
  ['swimming', 'swim'],
  ['swim', 'swim'],
  ['rowing', 'row'],
  ['row', 'row'],
];

/**
 * Platform activity type → our modality, falling back to `other`.
 *
 * The fallback is not a failure: `other` plus the raw name kept as the block's
 * label preserves everything the platform told us, and it is what keeps this
 * table from needing an entry per release. Strength training, yoga and the
 * rest legitimately land there — they are not cardio, and the import path
 * filters them separately rather than mislabelling them as a run.
 */
export function toCardioModality(activityType: string): CardioModality {
  const key = typeKey(activityType);
  for (const [fragment, modality] of MODALITY_PATTERNS) {
    if (key.includes(fragment)) return modality;
  }
  return 'other';
}

/**
 * A human-ish label for a block whose modality degraded to `other`, so the row
 * says "Functional Strength Training" rather than nothing.
 *
 * `'EXERCISE_TYPE_HIGH_INTENSITY_INTERVAL_TRAINING'` → `'High Intensity
 * Interval Training'`. Deliberately NOT translated: it is data from the
 * platform, and ADR-0007 already settled that user-and-source-authored strings
 * are never run through i18n.
 */
export function humanizeActivityType(activityType: string): string {
  return activityType
    .replace(/^(EXERCISE_TYPE_|HKWorkoutActivityType)/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .trim()
    .toLowerCase()
    .replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

/** The Watch's short names for its common workout types. */
const WATCH_NAMES: readonly (readonly [string, string])[] = [
  ['walk', 'Walk'],
  ['run', 'Run'],
  ['cycl', 'Cycle'],
  ['hik', 'Hike'],
  ['swim', 'Swim'],
  ['row', 'Row'],
];

/** "Outdoor Walk" / "Indoor Run" — the name the Watch shows for a workout. */
export function watchWorkoutName(activityType: string, indoor: boolean): string {
  const key = typeKey(activityType);
  const name = WATCH_NAMES.find(([f]) => key.includes(f))?.[1] ?? humanizeActivityType(activityType);
  return `${indoor ? 'Indoor' : 'Outdoor'} ${name}`;
}

// ─── Mapping ────────────────────────────────────────────────────

/** Duration in whole seconds, floored at zero. A record whose end precedes its
 *  start is corrupt; it becomes 0 and is then dropped by the caller's
 *  `isLoggedCardioBlock` gate rather than storing negative time. */
export function workoutDurationSec(w: Pick<HealthWorkout, 'startMs' | 'endMs'>): number {
  return Math.max(0, Math.round((w.endMs - w.startMs) / 1000));
}

/**
 * One imported workout → one cardio block.
 *
 * Every measured field goes through the same clamps a hand-typed block does.
 * That is not belt-and-braces: a health store is a shared bucket that any app
 * on the phone can write to, so its contents are no more trustworthy than a
 * text input, and `firestore.rules` cannot iterate a list to check them.
 */
export function toCardioBlockFromHealth(w: HealthWorkout): CardioBlock {
  const modality = toCardioModality(w.activityType);
  return {
    modality,
    // Only label the ones the table could not place. A block that mapped
    // cleanly to `run` renders its modality name from i18n, and a redundant
    // English "Running" beside it would defeat the translation.
    //
    // Where the transport carried the user's OWN name for it, that wins over
    // humanizing the platform's activity string — "Padel with Ana" beats
    // "Racquet Sports", and unlike the humanized form it needs no translation
    // because the user wrote it.
    ...(modality === 'other'
      ? { label: w.label?.trim() || humanizeActivityType(w.activityType) }
      : w.indoor != null
        // The Watch's own name for it — "Outdoor Walk", "Indoor Run" — when
        // the recorder said which (owner, 2026-10-20). Platform data, never
        // translated (ADR-0007), like the `other` label above.
        ? { label: watchWorkoutName(w.activityType, w.indoor) }
        : {}),
    durationSec: workoutDurationSec(w),
    distanceM: clampDistanceM(w.distanceM),
    avgHr: clampHr(w.avgHr),
    maxHr: clampHr(w.maxHr),
    kcal: clampCardioKcal(w.kcal),
    // Two transports, one mapper (issue #72). An Oura-cloud record states its
    // own provenance; a health-store record leaves it to be inferred.
    source: w.source ?? 'health',
    provider: w.provider ?? normalizeProvider(w.sourceBundleId, w.sourceName),
    sourceId: w.id,
    startedAt: new Date(w.startMs),
  };
}

/**
 * The workouts worth importing, in start order.
 *
 * Drops two classes: our own exports (`fromUs`, so a re-sync never re-imports
 * what we wrote — the same idempotency `health-mapping` buys on the scalar
 * side), and zero-length records, which both platforms emit for a workout that
 * was started and immediately cancelled.
 */
export function importableWorkouts(workouts: readonly HealthWorkout[]): HealthWorkout[] {
  return workouts
    .filter((w) => !w.fromUs && workoutDurationSec(w) > 0)
    .slice()
    .sort((a, b) => a.startMs - b.startMs);
}

// ─── Dedup: suggest, never merge ────────────────────────────────

/**
 * How much two blocks must overlap in time before they are treated as
 * candidates for the same effort.
 *
 * Expressed as a fraction of the SHORTER block, so a 30-minute run recorded by
 * hand and a 32-minute auto-detected one still match — the ring starts before
 * you do and stops after. A fraction of the longer one would miss exactly that
 * case, which is the common one.
 */
export const OVERLAP_MERGE_THRESHOLD = 0.5;

interface Span {
  startMs: number;
  endMs: number;
}

/** Overlapping fraction of the shorter span, 0..1. Zero-length spans never
 *  match, which keeps a prescription scaffold out of the dedup. */
export function overlapRatio(a: Span, b: Span): number {
  const aLen = a.endMs - a.startMs;
  const bLen = b.endMs - b.startMs;
  if (aLen <= 0 || bLen <= 0) return 0;
  const overlap = Math.min(a.endMs, b.endMs) - Math.max(a.startMs, b.startMs);
  if (overlap <= 0) return 0;
  return overlap / Math.min(aLen, bLen);
}

/** The time span a block occupies, or null when it has no start to anchor to
 *  (a hand-logged block need not carry one). */
export function blockSpan(b: Pick<CardioBlock, 'startedAt' | 'durationSec'>): Span | null {
  if (!b.startedAt || !(b.durationSec > 0)) return null;
  const startMs = b.startedAt.getTime();
  return { startMs, endMs: startMs + b.durationSec * 1000 };
}

/**
 * Do these two blocks look like the same effort recorded twice?
 *
 * **This is a SUGGESTION, never an instruction.** ADR-0026 decision 4 follows
 * the precedent `findDuplicateExercise` set in `./workout`: a false positive
 * destroys a real training record, so the UI offers a one-tap merge and the
 * user decides. A visible duplicate is an annoyance; a wrong merge is data
 * loss.
 *
 * Two blocks that came from the same `sourceId` are not "duplicates" — they are
 * the same record, and the importer updates in place rather than asking.
 *
 * ## The two-ids case, and why the old short-circuit was wrong
 *
 * This used to return `false` whenever BOTH blocks carried a `sourceId`, on
 * the reasoning that ids come from one store, so two different ids are two
 * different efforts. **That premise died when a second import transport
 * arrived** (issue #72): the same run can reach us through the OS health store
 * AND through the Oura Cloud API, carrying a HealthKit UUID in one copy and an
 * Oura document id in the other. Both have ids, neither matches, and
 * `mergeImportedBlocks` adds both — a visible duplicate of one run, with no
 * prompt offered, because the prompt was suppressed by exactly this line.
 *
 * So the short-circuit now applies only WITHIN a transport, which is where the
 * original reasoning actually holds: two ids from the same store are two
 * records. Across transports, ids say nothing, and the overlap test decides —
 * as it already does for a hand-logged block against an imported one.
 *
 * Still a suggestion either way. Nothing here merges anything.
 */
/**
 * What this comparison needs from a block.
 *
 * `source` is REQUIRED on `CardioBlock` but optional here, and the difference
 * is deliberate rather than sloppy. Read-path blocks arrive by spreading a
 * Firestore document (`toCardioBlock`), which validates nothing, so a document
 * written before ADR-0025 settled — or by anything with a bug — can reach this
 * function without one. Declaring it required would make the `?? 'health'`
 * below unreachable through the type system while leaving it reachable at
 * runtime, which is the worst of both: a guard nobody can test.
 */
type EffortShape = Pick<CardioBlock, 'startedAt' | 'durationSec' | 'sourceId'> &
  Partial<Pick<CardioBlock, 'source'>>;

export function looksLikeSameEffort(a: EffortShape, b: EffortShape): boolean {
  // Same store: two ids are two records — and ONE id twice is one record
  // stored twice (train audit 2026-12-14: the 10/09 walk sat on Push Day and
  // on its own session, doubling that day's cardio, and nothing said so).
  if (a.sourceId && b.sourceId && (a.source ?? 'health') === (b.source ?? 'health')) return a.sourceId === b.sourceId;
  const spanA = blockSpan(a);
  const spanB = blockSpan(b);
  if (!spanA || !spanB) return false;
  return overlapRatio(spanA, spanB) > OVERLAP_MERGE_THRESHOLD;
}

/**
 * Fold imported blocks into the ones already stored on a session.
 *
 * Matching is by `sourceId` ONLY, which is what makes a re-import idempotent:
 * the same run read twice updates its block instead of adding a second copy.
 * Blocks that merely *overlap* an existing manual entry are still added — they
 * are a different record of the same effort, and collapsing them here would be
 * the silent merge ADR-0026 refuses. Surfacing them is
 * {@link looksLikeSameEffort}'s job, on screen, where a person can answer.
 *
 * Returns the merged list plus whether anything actually changed, so a caller
 * can skip a Firestore write that would be a no-op.
 */
export function mergeImportedBlocks(
  existing: readonly CardioBlock[],
  incoming: readonly CardioBlock[],
  /** `sourceId`s the user removed from this session — never re-added
   *  (`WorkoutSession.dismissedSourceIds`, 2026-10-15). */
  dismissed: readonly string[] = [],
): { blocks: CardioBlock[]; changed: boolean } {
  const blocks = existing.slice();
  const gone = new Set(dismissed);
  let changed = false;
  for (const block of incoming) {
    if (block.sourceId && gone.has(block.sourceId)) continue;
    const at = block.sourceId
      ? blocks.findIndex((b) => b.sourceId != null && b.sourceId === block.sourceId)
      : -1;
    if (at >= 0) {
      // Preserve anything the user added to an imported block by hand — notes
      // and RPE are theirs, and a re-sync must not wipe them just because the
      // ring has nothing to say about either.
      const merged: CardioBlock = {
        ...block,
        ...(blocks[at].notes !== undefined ? { notes: blocks[at].notes } : {}),
        ...(blocks[at].rpe !== undefined ? { rpe: blocks[at].rpe } : {}),
        // Heart rate is read only for recent workouts (iOS `getStatistic` per
        // workout is a native round trip), so an older re-read arrives without
        // it — and must not erase what an earlier read stored.
        ...(block.avgHr === undefined && blocks[at].avgHr !== undefined ? { avgHr: blocks[at].avgHr } : {}),
        ...(block.maxHr === undefined && blocks[at].maxHr !== undefined ? { maxHr: blocks[at].maxHr } : {}),
        ...(block.label === undefined && blocks[at].label !== undefined ? { label: blocks[at].label } : {}),
      };
      if (JSON.stringify(merged) !== JSON.stringify(blocks[at])) {
        blocks[at] = merged;
        changed = true;
      }
    } else {
      blocks.push(block);
      changed = true;
    }
  }
  return { blocks, changed };
}

// ─── Routing: which session an imported workout belongs to (2026-10-20) ──

/** Slack after a session's end in which a Health workout still belongs to it —
 *  the Zone 2 walk that closes a lift runs past the logged duration. */
export const SESSION_WINDOW_SLACK_MS = 15 * 60_000;

/** How close an imported workout's length must be to the logged Zone 2 for the
 *  two to be one effort: ±25 % of the logged duration. */
export const ZONE2_MERGE_TOLERANCE = 0.25;

/** A cardio-only session with no `durationMin` is as long as its cardio; with
 *  neither, this. */
const DEFAULT_SESSION_MS = 90 * 60_000;

/** What routing reads from a stored session. */
export interface RoutableSession {
  date: Date;
  durationMin?: number;
  status?: string;
  exercises?: readonly unknown[];
  cardio?: readonly CardioBlock[];
}

/**
 * The span an imported workout must touch to belong to `session`: from the
 * session's start to its end plus {@link SESSION_WINDOW_SLACK_MS}. The end is
 * the logged duration; without one, a LIFTING session is 90 min (at least its
 * cardio) and a cardio-only one is its cardio.
 *
 * The lifting case was "its cardio" too, and that cut an older Pull Day with
 * no `durationMin` (8/18, lifts from 07:40) to 21 min — so its own 08:18
 * treadmill walk read as outside it.
 */
export function sessionWindow(session: RoutableSession): Span {
  const startMs = session.date.getTime();
  const cardioMs = (session.cardio ?? []).reduce((a, b) => a + (b.durationSec > 0 ? b.durationSec * 1000 : 0), 0);
  const lifting = (session.exercises?.length ?? 0) > 0;
  const lengthMs = session.durationMin != null && session.durationMin > 0
    ? session.durationMin * 60_000
    : lifting
      ? Math.max(cardioMs, DEFAULT_SESSION_MS)
      : cardioMs || DEFAULT_SESSION_MS;
  return { startMs, endMs: startMs + lengthMs + SESSION_WINDOW_SLACK_MS };
}

/** True when the block starts or ends inside the session's window (owner's
 *  rule, 2026-10-20), or spans it. A block with no start belongs nowhere. */
export function inSessionWindow(session: RoutableSession, block: Pick<CardioBlock, 'startedAt' | 'durationSec'>): boolean {
  const span = blockSpan(block);
  if (!span) return false;
  const w = sessionWindow(session);
  const inside = (t: number) => t >= w.startMs && t <= w.endMs;
  return inside(span.startMs) || inside(span.endMs) || (span.startMs <= w.startMs && span.endMs >= w.endMs);
}

/** The manually logged Zone 2 block an imported workout would duplicate, as an
 *  index into `session.cardio`, or -1. Typed by hand (no `sourceId`), Zone 2
 *  by label or prescribed band, and within {@link ZONE2_MERGE_TOLERANCE} of
 *  the import's length. Only for an import already inside the window. */
export function zone2MergeIndex(session: RoutableSession, block: CardioBlock): number {
  if (!inSessionWindow(session, block)) return -1;
  return (session.cardio ?? []).findIndex((b) =>
    !b.sourceId
    && (b.source ?? 'manual') === 'manual'
    && (isZone2(b) || b.targetHrMin != null)
    && b.durationSec > 0
    && Math.abs(block.durationSec - b.durationSec) <= ZONE2_MERGE_TOLERANCE * b.durationSec,
  );
}

/**
 * Fold a Watch recording of the Zone 2 walk into the block the user logged.
 *
 * The user's block stays the record — its label, band, RPE and notes are
 * theirs. The Watch contributes what it measured: its duration always, and
 * heart rate, distance, energy and start time where the user's block has
 * none. Zone 2 "in band" is read from `avgHr` (`zone2Check`), so it follows.
 */
export function mergeIntoZone2(manual: CardioBlock, watch: CardioBlock): CardioBlock {
  const fill = <K extends 'avgHr' | 'maxHr' | 'distanceM' | 'kcal' | 'startedAt'>(k: K) =>
    manual[k] === undefined && watch[k] !== undefined ? { [k]: watch[k] } : {};
  return {
    ...manual,
    durationSec: watch.durationSec,
    ...fill('avgHr'),
    ...fill('maxHr'),
    ...fill('distanceM'),
    ...fill('kcal'),
    ...fill('startedAt'),
    ...(watch.sourceId && !(manual.mergedSourceIds ?? []).includes(watch.sourceId)
      ? { mergedSourceIds: [...(manual.mergedSourceIds ?? []), watch.sourceId] }
      : {}),
  };
}

/**
 * A later read of a Watch workout already merged into `stored`: add the heart
 * rate it now carries where the block has none (the HR backfill reaches a walk
 * merged before HR was read). Nothing else moves — the merge already took the
 * duration, and the block is the user's. Returns `stored` itself when there is
 * nothing to add.
 */
export function fillMergedHr(stored: CardioBlock, watch: Pick<CardioBlock, 'avgHr' | 'maxHr'>): CardioBlock {
  const avg = stored.avgHr === undefined && watch.avgHr !== undefined;
  const max = stored.maxHr === undefined && watch.maxHr !== undefined;
  if (!avg && !max) return stored;
  return { ...stored, ...(avg ? { avgHr: watch.avgHr } : {}), ...(max ? { maxHr: watch.maxHr } : {}) };
}
