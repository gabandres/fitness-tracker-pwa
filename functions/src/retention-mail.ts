// ─── Retention mail: who may get the survey and the fresh-start email ──
//
// Pure rules shared by `scripts/retention-survey-2026-12.mts` (lever 2) and
// `fresh-start.ts` (lever 6), so the script, the hourly task and their tests
// agree on one definition. No Firestore, no Auth, no clock: callers read and
// pass the facts in. (The script runs under the ROOT copy of firebase-admin,
// so this module must not import one.)
//
// ## Where the latches live, and why not on the profile
//
// `users/{uid}/private/lifecycleMail` = `{ retentionSurveySentAt,
// freshStartEmailAt }` (Timestamps). The profile was the first choice and does
// not work: `firestore.rules` validates the profile with `keys().hasOnly(...)`
// over the WHOLE document, so a server-written field the rules do not list
// rejects every later client write to that profile, and listing two more
// fields (typed and pinned on update) pushed the profile update rule past
// Firestore's 1,000-expression ceiling (measured 2026-12-17: 18 profile-update
// rules specs failed with "maximum of 1000 expressions"). `private/**` has no
// rules block, so it is server-only by construction, and `private` is already
// in `USER_SUBCOLLECTIONS` (erased with the account, not exported).

import { tzOffsetOf } from "./retention-early";

export const DAY_MS = 24 * 60 * 60 * 1000;

/** The latch document, under the user. */
export const latchPath = (uid: string) => `users/${uid}/private/lifecycleMail`;

/** Logs-ever that make a user "activated" — `ACTIVATION_LOGS` in retention.ts. */
export const ACTIVATED_LOGS = 3;

/**
 * The owner's own account. The same address as `SEED_ADMINS` in
 * `admin-claims.ts` and the account the `owner-data` scripts write to; a parity
 * spec keeps the two in step.
 */
export const OWNER_EMAILS: readonly string[] = ["gabrielandresbermudez@gmail.com"];

/**
 * Addresses that are not a real user even when the profile lacks
 * `syntheticAccount`: the owner, Ignia's own domain (the App Store demo and
 * review logins are `@ignia.fit`), the store-screenshot and Maestro test
 * accounts (the same patterns Cuadre's app stats exclude), and reserved
 * example domains.
 */
const NOT_A_USER = [/@ignia\.fit$/i, /^maestro-/i, /^screenshots-/i, /@example\.(com|org|net)$/i, /\+test[^@]*@/i];

/** An account holding the `admin` custom claim (`admin-claims.ts`): the
 *  owner's accounts, whatever their address. Never mailed. */
export function isAdminUser(user: { customClaims?: Record<string, unknown> | null } | null | undefined): boolean {
  return user?.customClaims?.["admin"] === true;
}

export function isExcludedAddress(email: string): boolean {
  const e = email.trim().toLowerCase();
  return OWNER_EMAILS.includes(e) || NOT_A_USER.some((p) => p.test(e));
}

/** Millis of a Timestamp-like (admin SDK `Timestamp`, or anything with
 *  `toMillis`), else null. */
export function msOf(v: unknown): number | null {
  const f = (v as { toMillis?: () => number } | null | undefined)?.toMillis;
  if (typeof f !== "function") return null;
  const ms = f.call(v);
  return Number.isFinite(ms) ? ms : null;
}

export interface Latches {
  retentionSurveySentAt: number | null;
  freshStartEmailAt: number | null;
}

export function readLatches(data: Record<string, unknown> | undefined): Latches {
  return {
    retentionSurveySentAt: msOf(data?.["retentionSurveySentAt"]),
    freshStartEmailAt: msOf(data?.["freshStartEmailAt"]),
  };
}

/** What a profile alone rules out, before any log is read. */
export function profileExcluded(profile: Record<string, unknown>): "synthetic" | "unsubscribed" | null {
  if (profile["syntheticAccount"] === true) return "synthetic";
  // `weeklyDigestOptIn === false` is what the one-click unsubscribe sets, and
  // every lifecycle sender treats it as "no mail" (unsubscribe.ts).
  if (profile["weeklyDigestOptIn"] === false) return "unsubscribed";
  return null;
}

// ─── Lever 2: the survey ────────────────────────────────────────────

export const SURVEY_WINDOW_DAYS = 120;
export const SURVEY_IDLE_DAYS = 7;

export type SurveySkip =
  | "synthetic" | "unsubscribed" | "outsideWindow" | "notActivated" | "stillLogging" | "alreadySurveyed" | "recentFreshStart";

/** Why this user does NOT get the survey, or null when they do (address
 *  checks are separate: they need the Auth record). */
export function surveySkip(f: {
  profile: Record<string, unknown>;
  totalLogs: number;
  lastLogMs: number | null;
  latches: Latches;
  nowMs: number;
}): SurveySkip | null {
  const p = profileExcluded(f.profile);
  if (p) return p;
  const created = msOf(f.profile["createdAt"]);
  if (created == null || f.nowMs - created > SURVEY_WINDOW_DAYS * DAY_MS) return "outsideWindow";
  if (f.totalLogs < ACTIVATED_LOGS) return "notActivated";
  if (f.lastLogMs == null || f.nowMs - f.lastLogMs < SURVEY_IDLE_DAYS * DAY_MS) return "stillLogging";
  if (f.latches.retentionSurveySentAt != null) return "alreadySurveyed";
  // No survey the week after a fresh-start email: one mail a week at most.
  if (f.latches.freshStartEmailAt != null && f.nowMs - f.latches.freshStartEmailAt < SURVEY_QUIET_DAYS * DAY_MS) {
    return "recentFreshStart";
  }
  return null;
}

// ─── Lever 6: fresh-start ───────────────────────────────────────────

export type Landmark = "week" | "month" | "year";

/** Local hour the fresh-start email goes out. */
export const FRESH_START_LOCAL_HOUR = 9;
export const FRESH_START_MIN_IDLE_DAYS = 7;
export const FRESH_START_MAX_IDLE_DAYS = 30;
/** No fresh-start email to someone surveyed this recently. */
export const SURVEY_QUIET_DAYS = 7;

/**
 * The landmark this instant is, at 09:xx local for that offset, or null.
 * Jan 1 beats the 1st of a month beats a Monday (a Monday the 1st is a "new
 * month"). `tzOffsetMin` is `getTimezoneOffset()` (minutes WEST of UTC).
 */
export function landmarkAt(nowMs: number, tzOffsetMin: number): Landmark | null {
  const local = new Date(nowMs - tzOffsetMin * 60_000);
  if (local.getUTCHours() !== FRESH_START_LOCAL_HOUR) return null;
  if (local.getUTCDate() === 1) return local.getUTCMonth() === 0 ? "year" : "month";
  return local.getUTCDay() === 1 ? "week" : null;
}

/** Every offset (whole quarter hours, the ones that exist) for which this run
 *  is a landmark morning. Empty on most hours of the week, and then the task
 *  reads nothing. */
const OFFSETS = (() => {
  const out: number[] = [];
  for (let m = -840; m <= 720; m += 15) out.push(m);
  return out;
})();

export function landmarkOffsets(nowMs: number): number[] {
  return OFFSETS.filter((o) => landmarkAt(nowMs, o) != null);
}

export type FreshSkip =
  | "synthetic" | "unsubscribed" | "notLandmark" | "notActivated" | "notIdle" | "tooIdle"
  | "alreadyThisLapse" | "recentlySurveyed";

/**
 * Why this user does NOT get a fresh-start email now, or null when they do.
 *
 * "One per lapse": a `freshStartEmailAt` newer than the newest log means this
 * lapse already had its email; a log after the stamp means they came back,
 * and a later lapse may get one more.
 */
export function freshStartSkip(f: {
  profile: Record<string, unknown>;
  totalLogs: number;
  lastLogMs: number | null;
  latches: Latches;
  nowMs: number;
}): FreshSkip | null {
  const p = profileExcluded(f.profile);
  if (p) return p;
  if (landmarkAt(f.nowMs, tzOffsetOf(f.profile["timezoneOffsetMin"])) == null) return "notLandmark";
  if (f.totalLogs < ACTIVATED_LOGS || f.lastLogMs == null) return "notActivated";
  const idle = (f.nowMs - f.lastLogMs) / DAY_MS;
  if (idle < FRESH_START_MIN_IDLE_DAYS) return "notIdle";
  if (idle > FRESH_START_MAX_IDLE_DAYS) return "tooIdle";
  if (f.latches.freshStartEmailAt != null && f.latches.freshStartEmailAt >= f.lastLogMs) return "alreadyThisLapse";
  if (f.latches.retentionSurveySentAt != null && f.nowMs - f.latches.retentionSurveySentAt < SURVEY_QUIET_DAYS * DAY_MS) {
    return "recentlySurveyed";
  }
  return null;
}
