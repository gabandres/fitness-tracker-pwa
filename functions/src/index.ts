// Entry point — a pure export hub. Each feature lives in its own
// module; shared admin-SDK bootstrap + the CallerAccess / DailyQuota
// singletons live in ./init.
//
// ORDERING: ./init must be imported FIRST. It calls initializeApp(),
// and some satellites (food-search.ts) call getFirestore() at module
// scope — evaluating one of those before init would throw at deploy.
import "./init";

// ─── Feature modules (formerly inline here) ────────────────────────
export { analyzePhoto } from "./analyze-photo";
export { consultationStream, checkAccessStatus } from "./consultation";
export { exportUserData, deleteAccount } from "./gdpr";
export { enforceHealthTombstones } from "./health-tombstones";
export { registerAppleRefreshToken } from "./apple-signin";
export { generateWeeklyReport } from "./weekly-report";
export { statusPulse, weeklyFirestoreBackup } from "./ops";
export { hourlyTasks } from "./hourly-tasks";
// `onSubscriptionWritten` (referral reward on a Stripe subscription doc) was
// deleted 2026-09-28: it listened on `users/{uid}/subscriptions`, a path nothing
// has written since the Stripe extension was removed 2026-08-31. Referral
// CFs stay dormant; if IAP subscriptions ever ship the grant is re-made then.
export { sendWelcomeEmail, onDailyLogCreated } from "./user-lifecycle";
export { sendPasswordReset } from "./password-reset";
export { onFeedbackCreated } from "./feedback-notify";
export { sendVerificationEmail } from "./verify-email";
export { unsubscribeWeeklyDigest } from "./unsubscribe";
export { beginOuraLink, completeOuraLink, unlinkOura, ouraCallback } from "./oura-link";
export { fetchOuraWorkouts } from "./oura-workouts";
export { fetchOuraDaily } from "./oura-daily";
export { cloudExport } from "./cloud-export/callable";

// ─── Satellite modules ──────────────────────────────────────────────
export {
  claimPublicSlug,
  releasePublicSlug,
  onUserUpdateMirrorPublicProfile,
  onDailyWeightWriteMirrorPublicProfile,
} from "./public-profile";
export { searchFoods, getFoodDetail } from "./food-search";
export { ogImagePublicProfile, servePublicProfilePage } from "./og-image";
export { bootstrapAdmin, adminNoteSession } from "./admin-claims";
export { adminGetCostModel, adminGetBilling, adminSetCostLedger } from "./cost-model";
export { startImpersonation, stopImpersonation } from "./impersonation";
export {
  listUsers,
  getPlatformStats,
  getRecentActivity,
  getAuditLogs,
  adminSuspendUser,
  adminDeleteUser,
  adminResetPassword,
  adminOverridePlan,
  adminSetCompedEmail,
  adminListCompedEmails,
  adminResetQuotas,
  adminGetSpendCeilings,
  adminGetUsageSeries,
  adminSetSpendCeiling,
  adminExportData,
  adminGetUserDetails,
} from "./admin-ops";
// Silent OTA pre-download push (#112/#114) — invoked by scripts/announce-ota.mjs.
export { adminAnnounceOta } from "./announce-ota";
export { adminSetMinAppVersion, adminSyncAppVersion, appVersionJson } from "./app-version";
