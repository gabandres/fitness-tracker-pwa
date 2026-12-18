import { onSchedule } from "firebase-functions/v2/scheduler";
import { resendApiKey } from "./resend-client";
import { runWeeklyDigest } from "./weekly-digest";
import { runDay1Nudge } from "./day1-nudge";
import { runLateWelcome } from "./late-welcome";
import { runFreshStart } from "./fresh-start";
import { runPublishUserCount } from "./ops";
import { runRetentionCohorts } from "./retention";
import { runSpendCeilingWatch } from "./spend-ceiling";
import { runSyncAppVersion } from "./app-version";
import { db } from "./init";
import { runCloudExportTick } from "./cloud-export/runner";
import { runDataRetention } from "./data-retention";

// ─── Hourly dispatcher ──────────────────────────────────────────────
//
// Consolidates what used to be separate hourly scheduled functions
// (sendWeeklyDigest, publishUserCount, and until 2026-08-30 the two web
// push reminders) into ONE Cloud Scheduler job. Cloud Scheduler's free
// tier is 3 jobs/project; folding them into one keeps us within it
// (this + statusPulse + weeklyFirestoreBackup).
//
// The web push tasks (`sendDailyReminders`, `sendDayThreeCoachPush`,
// `push-reminders.ts`) were DELETED with the web logging app (ADR-0036,
// #112): the only client that ever wrote `fcmToken` was the PWA, 0 of 43
// accounts held one, and the send path had never delivered a push. Mobile
// push, when it comes, gets its own field (`expoPushToken`) and its own
// sender — do not resurrect the web-shaped one.
//
// Each task runs independently via allSettled so a failure in one does
// not block the others — same isolation the standalone functions had.
// Config is the union of what the sub-tasks need: the resend secret
// (weekly digest) and the 512MiB / 540s budget the per-user digest
// aggregation requires. The cheaper tasks tolerate that envelope fine.
export const hourlyTasks = onSchedule(
  {
    schedule: "every 1 hours",
    timeZone: "UTC",
    secrets: [resendApiKey],
    timeoutSeconds: 540,
    memory: "512MiB",
  },
  async () => {
    const tasks: Array<[string, () => Promise<void>]> = [
      ["publishUserCount", runPublishUserCount],
      ["sendWeeklyDigest", runWeeklyDigest],
      // One email ~24 h after onboarding; latched per user (day1-nudge.ts).
      ["day1Nudge", runDay1Nudge],
      // The welcome mail for an account that verified AFTER onboarding: the
      // trigger only fires on the completion flip (late-welcome.ts).
      ["lateWelcome", runLateWelcome],
      // Retention lever 6: one calm email to a lapsed activated user on a
      // Monday / 1st / Jan 1 at 09:00 their time, once per lapse
      // (fresh-start.ts). Reads nothing on hours that are no zone's landmark.
      ["freshStart", async () => { await runFreshStart(db); }],
      // Self-gating: returns immediately except on its one UTC hour a day.
      ["retentionCohorts", () => runRetentionCohorts(db)],
      // A kill-switch with no alarm is a trap: without this, the first sign
      // that an AI feature is serving nobody is a support email — and the
      // daily ceiling silently re-opens at UTC midnight, so the evidence
      // rolls over before anyone looks. Two Firestore reads an hour.
      ["spendCeilingWatch", () => runSpendCeilingWatch(db)],
      // What the newest store binary is, so the app's update banner never
      // waits on a person remembering to sync a file (app-version.ts). Two
      // outbound reads an hour, no secret.
      ["syncAppVersion", async () => { await runSyncAppVersion(db, "hourly"); }],
      // Scheduled cloud export (docs/cloud-export.md): each connected account
      // whose local export time has passed and whose date has no success yet.
      // Returns at once while `CLOUD_EXPORT_ENABLED` is false.
      ["cloudExport", () => runCloudExportTick(db)],
      // Two-year retention of audit logs and in-app feedback. Self-gating:
      // one UTC hour a day, capped per run (data-retention.ts).
      ["dataRetention", () => runDataRetention(db)],
    ];

    const results = await Promise.allSettled(tasks.map(([, fn]) => fn()));
    results.forEach((r, i) => {
      if (r.status === "rejected") {
        console.error(`hourlyTasks: ${tasks[i][0]} failed:`, r.reason);
      }
    });
  },
);
