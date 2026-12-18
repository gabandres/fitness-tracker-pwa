// ─── Early-life retention facts (retention lever 1, 2026-12-17) ──────
//
// `retention.ts` measures UNBOUNDED retention: "retained at D7" means the
// newest log is 7+ days after signup. That is generous — one log on day 40
// makes a user retained at D1, D7 and D30 — and it is not what published
// benchmarks mean. Three numbers are added beside it, all pure and computed
// here from a user's own log timestamps:
//
//   classic D1/D7/D30 — at least one log on a local calendar day inside
//     [N-1, N+1] after the signup day (day 0 = the signup day). D1 starts at
//     day 1, not day 0: [0, 2] would count everyone who logged at signup as
//     "back on day 1", which is the exact tourist this exists to exclude.
//     So the windows are D1 = days 1–2, D7 = days 6–8, D30 = days 29–31.
//
//   first-week days — how many distinct local days 0..6 carry a log (0..7),
//     only once day 6 is over.
//
//   activation v2 — logs on 2+ distinct local days among days 0..2
//     (Turner-McGrievy 2019: days with logging, not log count, predict
//     adherence), only once day 2 is over.
//
// "Local calendar day" uses the profile's `timezoneOffsetMin` (what the app
// writes: `Date.getTimezoneOffset()`, minutes WEST of UTC, the same field the
// weekly digest keys days by). A profile without one is read as
// America/Puerto_Rico, UTC-4 all year (no DST), so 240 — where most users are.
//
// Every fact here is FROZEN once the user's day 31 is over: no later log can
// change it. `retention.ts` caches frozen facts in `config/retentionEarly` and
// only reads logs for users still inside their first 32 days, so the per-user
// read cost does not grow with the size of the 120-day window.

export const DAY_MS = 24 * 60 * 60 * 1000;

/** America/Puerto_Rico: UTC-4, no DST. In `getTimezoneOffset()` terms. */
export const DEFAULT_TZ_OFFSET_MIN = 240;

/** Classic retention checkpoints and their local-day windows (inclusive). */
export const CLASSIC_WINDOWS = {
  d1: [1, 2],
  d7: [6, 8],
  d30: [29, 31],
} as const;
export type ClassicKey = keyof typeof CLASSIC_WINDOWS;
export const CLASSIC_KEYS = Object.keys(CLASSIC_WINDOWS) as ClassicKey[];

/** Days 0..(FIRST_WEEK_DAYS-1) form the first week. */
export const FIRST_WEEK_DAYS = 7;
/** Activation v2: logs on ACTIVATION_V2_MIN_DAYS distinct days among days 0..(ACTIVATION_V2_SPAN-1). */
export const ACTIVATION_V2_SPAN = 3;
export const ACTIVATION_V2_MIN_DAYS = 2;

/** Local days, from day 0, whose individual logs are read (covers D1, D7,
 *  the first week and activation v2). D30 comes from one count aggregation. */
export const EARLY_READ_DAYS = 9;

/** After this local day is over, nothing here can change. */
export const FROZEN_AFTER_DAY = 31;

/** A usable offset, or the Puerto Rico default. `getTimezoneOffset()` spans
 *  -840 (UTC+14) to +720 (UTC-12). */
export function tzOffsetOf(v: unknown): number {
  return typeof v === "number" && Number.isInteger(v) && v >= -840 && v <= 720 ? v : DEFAULT_TZ_OFFSET_MIN;
}

/** UTC ms of the start of the local day containing `ms`. */
export function localDayStartMs(ms: number, tzOffsetMin: number): number {
  const shifted = ms - tzOffsetMin * 60_000;
  return Math.floor(shifted / DAY_MS) * DAY_MS + tzOffsetMin * 60_000;
}

/** Local day index of `ms` relative to the local day containing `signupMs`. */
export function dayIndex(ms: number, signupMs: number, tzOffsetMin: number): number {
  return Math.round((localDayStartMs(ms, tzOffsetMin) - localDayStartMs(signupMs, tzOffsetMin)) / DAY_MS);
}

/** [fromMs, toMs) of local days [fromDay, toDay] after signup's local day. */
export function dayRangeMs(signupMs: number, tzOffsetMin: number, fromDay: number, toDay: number): { fromMs: number; toMs: number } {
  const day0 = localDayStartMs(signupMs, tzOffsetMin);
  return { fromMs: day0 + fromDay * DAY_MS, toMs: day0 + (toDay + 1) * DAY_MS };
}

/** Has local day `n` after signup finished by `nowMs`? */
export function dayOver(n: number, signupMs: number, tzOffsetMin: number, nowMs: number): boolean {
  return nowMs >= dayRangeMs(signupMs, tzOffsetMin, n, n).toMs;
}

/**
 * The cached, per-user early facts. Short keys on purpose: one map entry per
 * user in the window lives in a single doc.
 *
 * `c` — classic retained per checkpoint (absent until the window has data to
 * judge; see below). `w` — first-week days (null until day 6 is over).
 * `a` — activation v2 (null until day 2 is over). `f` — frozen.
 */
export interface EarlyFacts {
  c: Record<ClassicKey, boolean>;
  w: number | null;
  a: boolean | null;
  f: boolean;
}

/**
 * Fold one user's logs into early facts.
 *
 * `earlyLogMs` — timestamps of logs on local days 0..EARLY_READ_DAYS-1 (any
 * outside that range are ignored). `d30Count` — number of logs on local days
 * 29..31. Classic retention is reported as a boolean for every checkpoint;
 * whether the user is ELIGIBLE for a checkpoint is the caller's rule (the
 * same `ageDays >= N` rule the unbounded number uses), so a not-yet-reached
 * window simply reads false and is never counted.
 */
export function foldEarlyFacts(
  signupMs: number,
  tzOffsetMin: number,
  earlyLogMs: readonly number[],
  d30Count: number,
  nowMs: number,
): EarlyFacts {
  const days = new Set<number>();
  for (const ms of earlyLogMs) {
    const i = dayIndex(ms, signupMs, tzOffsetMin);
    if (i >= 0 && i < EARLY_READ_DAYS) days.add(i);
  }
  const anyIn = (lo: number, hi: number) => {
    for (let i = lo; i <= hi; i++) if (days.has(i)) return true;
    return false;
  };
  const c = {
    d1: anyIn(...CLASSIC_WINDOWS.d1),
    d7: anyIn(...CLASSIC_WINDOWS.d7),
    d30: d30Count > 0,
  };
  let firstWeek = 0;
  for (let i = 0; i < FIRST_WEEK_DAYS; i++) if (days.has(i)) firstWeek++;
  let firstSpan = 0;
  for (let i = 0; i < ACTIVATION_V2_SPAN; i++) if (days.has(i)) firstSpan++;
  return {
    c,
    w: dayOver(FIRST_WEEK_DAYS - 1, signupMs, tzOffsetMin, nowMs) ? firstWeek : null,
    a: dayOver(ACTIVATION_V2_SPAN - 1, signupMs, tzOffsetMin, nowMs) ? firstSpan >= ACTIVATION_V2_MIN_DAYS : null,
    f: dayOver(FROZEN_AFTER_DAY, signupMs, tzOffsetMin, nowMs),
  };
}

/** Facts for a user with no logs at all — no reads needed. */
export function noLogFacts(signupMs: number, tzOffsetMin: number, nowMs: number): EarlyFacts {
  return foldEarlyFacts(signupMs, tzOffsetMin, [], 0, nowMs);
}

/** Parse a cached entry; anything malformed is treated as missing. */
export function readEarlyFacts(v: unknown): EarlyFacts | null {
  if (!v || typeof v !== "object") return null;
  const x = v as Record<string, unknown>;
  const c = x["c"] as Record<string, unknown> | undefined;
  if (!c || typeof c !== "object" || x["f"] !== true) return null;
  if (!CLASSIC_KEYS.every((k) => typeof c[k] === "boolean")) return null;
  const w = x["w"];
  const a = x["a"];
  if (!(w === null || (typeof w === "number" && w >= 0 && w <= FIRST_WEEK_DAYS))) return null;
  if (!(a === null || typeof a === "boolean")) return null;
  return { c: { d1: c["d1"] as boolean, d7: c["d7"] as boolean, d30: c["d30"] as boolean }, w, a, f: true };
}

// ─── Aggregation ────────────────────────────────────────────────────

export interface Checkpoint {
  retained: number;
  eligible: number;
}
type CheckpointSet = Record<ClassicKey, Checkpoint>;

function emptySet(): CheckpointSet {
  return { d1: { retained: 0, eligible: 0 }, d7: { retained: 0, eligible: 0 }, d30: { retained: 0, eligible: 0 } };
}

/** What `config/retention` gains. Every existing field there is untouched. */
export interface EarlySummary {
  classic: {
    /** Local-day windows per checkpoint, so a reader sees the definition. */
    windows: typeof CLASSIC_WINDOWS;
    all: CheckpointSet;
    activated: CheckpointSet;
  };
  firstWeekDays: {
    /** Index = distinct days with a log among days 0..6; value = users. */
    all: number[];
    activated: number[];
    /** Users whose first week is over (the histogram's total). */
    eligible: number;
    eligibleActivated: number;
  };
  activationV2: {
    definition: string;
    /** Signups whose day 2 is over. */
    eligible: number;
    count: number;
    share: number | null;
    /** Unbounded (the existing rule) and classic D7/D30 of the v2 subset. */
    retained: { d7: Checkpoint; d30: Checkpoint };
    retainedClassic: { d7: Checkpoint; d30: Checkpoint };
  };
}

/** One user's input to the aggregate. */
export interface EarlyUser {
  facts: EarlyFacts;
  activated: boolean;
  ageDays: number;
  /** The existing unbounded rule, per checkpoint. */
  unbounded: Record<ClassicKey, boolean>;
  /** Has the classic window's LAST local day ended (`dayOver(window[1])`)?
   *  Only then can a user count as not retained on the classic rule. */
  classicOver: Record<ClassicKey, boolean>;
}

const CHECKPOINT_DAYS: Record<ClassicKey, number> = { d1: 1, d7: 7, d30: 30 };

export function summarizeEarly(users: readonly EarlyUser[]): EarlySummary {
  const all = emptySet();
  const act = emptySet();
  const histAll = new Array<number>(FIRST_WEEK_DAYS + 1).fill(0);
  const histAct = new Array<number>(FIRST_WEEK_DAYS + 1).fill(0);
  let v2Eligible = 0;
  let v2Count = 0;
  const v2Unb = { d7: { retained: 0, eligible: 0 }, d30: { retained: 0, eligible: 0 } };
  const v2Cls = { d7: { retained: 0, eligible: 0 }, d30: { retained: 0, eligible: 0 } };

  for (const u of users) {
    for (const k of CLASSIC_KEYS) {
      // Eligible once the whole window is over (to day 2, 8, 31): counting
      // earlier would read a user who logs on day 2 as lost on day 1.
      if (!u.classicOver[k]) continue;
      all[k].eligible++;
      if (u.facts.c[k]) all[k].retained++;
      if (u.activated) {
        act[k].eligible++;
        if (u.facts.c[k]) act[k].retained++;
      }
    }
    if (u.facts.w != null) {
      histAll[u.facts.w]++;
      if (u.activated) histAct[u.facts.w]++;
    }
    if (u.facts.a != null) {
      v2Eligible++;
      if (u.facts.a) {
        v2Count++;
        for (const k of ["d7", "d30"] as const) {
          if (u.ageDays >= CHECKPOINT_DAYS[k]) {
            v2Unb[k].eligible++;
            if (u.unbounded[k]) v2Unb[k].retained++;
          }
          if (u.classicOver[k]) {
            v2Cls[k].eligible++;
            if (u.facts.c[k]) v2Cls[k].retained++;
          }
        }
      }
    }
  }

  return {
    classic: { windows: CLASSIC_WINDOWS, all, activated: act },
    firstWeekDays: {
      all: histAll,
      activated: histAct,
      eligible: histAll.reduce((s, n) => s + n, 0),
      eligibleActivated: histAct.reduce((s, n) => s + n, 0),
    },
    activationV2: {
      definition: `logs on ${ACTIVATION_V2_MIN_DAYS}+ distinct local days among days 0-${ACTIVATION_V2_SPAN - 1}`,
      eligible: v2Eligible,
      count: v2Count,
      share: v2Eligible > 0 ? Number((v2Count / v2Eligible).toFixed(3)) : null,
      retained: v2Unb,
      retainedClassic: v2Cls,
    },
  };
}
