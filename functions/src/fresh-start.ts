import { type Firestore, Timestamp } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";
import { freshStartEmail } from "./email-templates";
import { emailLocale } from "./locales";
import { baseSendOptions, getResend, resendApiKey } from "./resend-client";
import { lifecycleRecipient } from "./lifecycle-recipient";
import { unsubscribeUrl } from "./unsubscribe";
import { LOG_WINDOW_ROWS, MEASURED_MIN_DAYS, measuredDays } from "./measured-days";
import { DEFAULT_TZ_OFFSET_MIN, tzOffsetOf } from "./retention-early";
import {
  FRESH_START_MAX_IDLE_DAYS,
  FRESH_START_MIN_IDLE_DAYS,
  DAY_MS,
  freshStartSkip,
  isAdminUser,
  isExcludedAddress,
  landmarkAt,
  landmarkOffsets,
  latchPath,
  msOf,
  profileExcluded,
  readLatches,
  type FreshSkip,
} from "./retention-mail";

/**
 * Fresh-start email (retention lever 6, `docs/research/retention-levers.md`).
 * Plain async task run by the hourly dispatcher (`hourly-tasks.ts`); no
 * scheduled job of its own.
 *
 * On a temporal landmark — a Monday, the 1st of a month, Jan 1 — at 09:xx in
 * the user's local time (`timezoneOffsetMin`; America/Puerto_Rico, UTC-4, when
 * the profile has none), an activated user whose newest log is 7–30 days old
 * gets ONE calm email: "New week. Log one meal today and Ignia keeps building
 * your measured maintenance: N of 14 days done." (Dai, Milkman & Riis 2014:
 * people take up goals at landmarks.)
 *
 * ## At most one per lapse
 *
 * `freshStartEmailAt` in `users/{uid}/private/lifecycleMail` (why not the
 * profile: `retention-mail.ts`). A stamp newer than the newest log means this
 * lapse already had its email; a log after it starts a new lapse. Latched in a
 * transaction BEFORE the send, like the day-1 nudge: one missed email is
 * cheaper than two.
 *
 * ## Never to
 *
 * Unsubscribed (`weeklyDigestOptIn === false`), synthetic, the owner or a
 * test/demo address (`isExcludedAddress`), an unverified or disabled Auth
 * address (`lifecycleRecipient`), or anyone surveyed in the last 7 days.
 *
 * ## Cost
 *
 * On 160+ of the week's 168 hours no zone is at a landmark 09:00 and this
 * returns before any read. On a landmark hour: one `in` query over the
 * profiles in the matching offsets (plus, on Puerto Rico's own landmark hour,
 * one read of logged profiles to find those with no offset stored), then per
 * logged profile one 1-doc newest-log read; only the 7–30-day idle ones go on
 * to a count, the latch doc, Auth, and — just before a send — the ≤400-row
 * read that counts the days. Hard caps below; a capped run says so.
 */

/** Profiles examined per run, at most. */
const MAX_EXAMINED_PER_RUN = 1500;
/** Emails sent per run, at most. The rest wait for the next landmark. */
const MAX_SENDS_PER_RUN = 100;
/** "Day fully logged?" answers read per user. */
const MAX_DAY_ANSWERS = 500;

export interface FreshStartReport {
  offsets: number[];
  examined: number;
  sent: number;
  wouldSend: number;
  failed: number;
  skipped: Partial<Record<FreshSkip | "neverLogged" | "noAddress" | "excludedAddress" | "claimed", number>>;
  capped: boolean;
}

/**
 * Set `FRESH_START_DRY_RUN=1` in the functions environment to log who would
 * be emailed without sending or stamping anything.
 */
/** Pause after each send (Resend: 2 requests a second, account-wide). */
const SEND_GAP_MS = 500;

export async function runFreshStart(db: Firestore, nowMs = Date.now(), dryRun = process.env.FRESH_START_DRY_RUN === "1"): Promise<FreshStartReport | null> {
  const offsets = landmarkOffsets(nowMs);
  if (offsets.length === 0) return null;

  const report: FreshStartReport = { offsets, examined: 0, sent: 0, wouldSend: 0, failed: 0, skipped: {}, capped: false };
  const skip = (k: keyof FreshStartReport["skipped"]) => { report.skipped[k] = (report.skipped[k] ?? 0) + 1; };

  // Profiles whose stored offset is at a landmark 09:00 now.
  const FIELDS = ["createdAt", "firstEntryAt", "syntheticAccount", "weeklyDigestOptIn", "timezoneOffsetMin", "preferredLocale", "displayName"];
  const byOffset = await db.collection("users").where("timezoneOffsetMin", "in", offsets)
    .select(...FIELDS).limit(MAX_EXAMINED_PER_RUN).get();
  const docs = [...byOffset.docs];
  // Profiles with NO usable offset are read as Puerto Rico's; they can only be
  // found by a wider read, so it happens only on Puerto Rico's landmark hour.
  if (landmarkAt(nowMs, DEFAULT_TZ_OFFSET_MIN) != null) {
    const logged = await db.collection("users").where("firstEntryAt", ">=", Timestamp.fromMillis(0))
      .select(...FIELDS).limit(MAX_EXAMINED_PER_RUN).get();
    for (const d of logged.docs) {
      if (tzOffsetOf(d.get("timezoneOffsetMin")) === DEFAULT_TZ_OFFSET_MIN && d.get("timezoneOffsetMin") !== DEFAULT_TZ_OFFSET_MIN) docs.push(d);
    }
  }
  report.capped = byOffset.size === MAX_EXAMINED_PER_RUN;

  for (const doc of docs) {
    if (report.sent + report.wouldSend >= MAX_SENDS_PER_RUN) { report.capped = true; break; }
    report.examined++;
    try {
      const outcome = await considerOne(db, doc.id, doc.data(), nowMs, dryRun);
      if (outcome === "sent") {
        report.sent++;
        // Resend allows 2 requests a second, shared with the digest and nudges.
        await new Promise((r) => setTimeout(r, SEND_GAP_MS));
      }
      else if (outcome === "wouldSend") report.wouldSend++;
      else skip(outcome);
    } catch (err) {
      report.failed++;
      console.error(`freshStart: failed uid=${doc.id}`, err instanceof Error ? err.message : err);
    }
  }

  // One report line per landmark run, sends or not (uids and counts only).
  console.log(
    `freshStart${dryRun ? " [DRY RUN]" : ""}: offsets ${offsets.join(",")} · examined ${report.examined} · ` +
      `${dryRun ? `would send ${report.wouldSend}` : `sent ${report.sent}`} · failed ${report.failed} · ` +
      `skipped ${JSON.stringify(report.skipped)}${report.capped ? " · CAPPED" : ""}`,
  );
  return report;
}

async function considerOne(
  db: Firestore,
  uid: string,
  profile: Record<string, unknown>,
  nowMs: number,
  dryRun: boolean,
): Promise<"sent" | "wouldSend" | keyof FreshStartReport["skipped"]> {
  // Cheap profile-only checks first: the synthetic, the unsubscribed, the
  // wrong hour for this user's own zone, and anyone who never logged.
  const excluded = profileExcluded(profile);
  if (excluded) return excluded;
  if (landmarkAt(nowMs, tzOffsetOf(profile["timezoneOffsetMin"])) == null) return "notLandmark";
  if (profile["firstEntryAt"] == null) return "neverLogged";

  const logs = db.collection(`users/${uid}/dailyLogs`);
  const newest = await logs.orderBy("timestamp", "desc").limit(1).select("timestamp").get();
  const lastLogMs = msOf(newest.docs[0]?.get("timestamp"));
  if (lastLogMs == null) return "neverLogged";
  const idleDays = (nowMs - lastLogMs) / DAY_MS;
  // Out of the window: no further reads.
  if (idleDays < FRESH_START_MIN_IDLE_DAYS) return "notIdle";
  if (idleDays > FRESH_START_MAX_IDLE_DAYS) return "tooIdle";

  const latchRef = db.doc(latchPath(uid));
  const [countSnap, latchSnap] = await Promise.all([logs.count().get(), latchRef.get()]);
  const why = freshStartSkip({
    profile,
    totalLogs: countSnap.data().count,
    lastLogMs,
    latches: readLatches(latchSnap.data()),
    nowMs,
  });
  if (why) return why;

  // Auth record only — never the client-writable profile `email` field.
  const user = await getAuth().getUser(uid).catch(() => null);
  const email = lifecycleRecipient(user);
  if (!user || !email) return "noAddress";
  if (isExcludedAddress(email) || isAdminUser(user)) return "excludedAddress";

  const tz = tzOffsetOf(profile["timezoneOffsetMin"]);
  const [rows, answers] = await Promise.all([
    logs.orderBy("timestamp", "desc").limit(LOG_WINDOW_ROWS).select("timestamp", "calories").get(),
    db.collection(`users/${uid}/dailyLogged`).select("complete").limit(MAX_DAY_ANSWERS).get(),
  ]);
  const loggedDays = measuredDays(
    rows.docs.flatMap((d) => {
      const ms = msOf(d.get("timestamp"));
      const kcal = d.get("calories");
      return ms == null ? [] : [{ ms, kcal: typeof kcal === "number" && Number.isFinite(kcal) ? kcal : 0 }];
    }),
    Object.fromEntries(answers.docs.flatMap((d) => (typeof d.get("complete") === "boolean" ? [[d.id, d.get("complete") as boolean]] : []))),
    tz,
    nowMs,
  );
  const landmark = landmarkAt(nowMs, tz)!;
  if (dryRun) {
    console.log(`freshStart [DRY RUN]: would email uid=${uid} landmark=${landmark} days=${loggedDays}/${MEASURED_MIN_DAYS}`);
    return "wouldSend";
  }

  // Latch first. A second worker, or a retried hour, sees the stamp and stops.
  const claimed = await db.runTransaction(async (tx) => {
    const fresh = readLatches((await tx.get(latchRef)).data());
    if (fresh.freshStartEmailAt != null && fresh.freshStartEmailAt >= lastLogMs) return false;
    tx.set(latchRef, { freshStartEmailAt: Timestamp.fromMillis(nowMs) }, { merge: true });
    return true;
  });
  if (!claimed) return "claimed";

  const locale = emailLocale(profile["preferredLocale"] as string | undefined);
  const unsub = unsubscribeUrl(uid, resendApiKey.value());
  const displayName = (profile["displayName"] as string | undefined) ?? user.displayName ?? null;
  const mail = freshStartEmail({ locale, landmark, loggedDays, neededDays: MEASURED_MIN_DAYS, displayName, unsubscribeUrl: unsub });
  const { error } = await getResend().emails.send({ ...baseSendOptions(unsub), to: email, subject: mail.subject, html: mail.html, text: mail.text });
  if (error) throw new Error(`send failed: ${JSON.stringify(error)}`);
  console.log(`freshStart: sent uid=${uid} landmark=${landmark} locale=${locale} days=${loggedDays}`);
  return "sent";
}
