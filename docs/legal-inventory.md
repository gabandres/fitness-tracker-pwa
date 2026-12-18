# Legal data inventory (privacy policy / terms basis)

Built 2026-12-18 from the code at worktree HEAD `4609c59f5` (branch `web-revamp`). The files below that decide data
handling (`functions/src`, `firestore.rules`, `apps/mobile/app.json`, `apps/mobile/package.json`,
`apps/mobile/src/lib/features.ts`) have **no diff** against `main` at that time. Every row cites the code. Where a fact
is set outside the repo (console settings, vendor defaults) it says so and is listed under owner questions instead of
being asserted. This is the evidence for `/privacy` and `/terms`; it is not itself legal text.

Paths are repo-relative. `rules` = `firestore.rules`, `fn/` = `functions/src/`, `m/` = `apps/mobile/src/`.

## 0. Surfaces and operator

| Surface | What it is | Evidence |
|---|---|---|
| Mobile app (iOS + Android) | The product. Bundle/package `fit.ignia.app` | `apps/mobile/app.json` (`ios.bundleIdentifier`, `android.package`) |
| Website `ignia.fit` | Marketing, calculators, `/vs`, FAQ, `/privacy`, `/terms`, `/status`, `/changelog`, `/u/<slug>`, `/transformations`, `/auth/action`, `/admin` | `src/app/app.ts:215-242` |
| Web sign-in | **Admin only**: Google popup at `/admin`, "exists for one person"; a non-admin who signs in sees a "not an admin" card | `src/app/components/admin-gate/admin-gate.component.ts:4-12`, `src/app/services/auth.service.ts:48-51` |
| Web logging app | Retired; `/app/**` routes to a "retired" page | `src/app/app.ts:242`, ADR-0036 |
| Operator | Bermudez Systems LLC, a Wyoming LLC (as stated on the current pages) | `src/app/i18n/en.json` `privacy.jurisdictionBody`, `terms.lawBody` |
| Contact | `support@ignia.fit` (all current legal pages and `public/support.html:71`). Inbound is Cloudflare Email Routing to the owner | `fn/resend-client.ts:38-60` |
| Firebase project | `fitness-tracker-gb-1775407101`; Cloud Functions in `us-central1` (the coach URL) | `src/environments/environment.ts:7`, `m/lib/coach.ts:19` |

## 1. Accounts and sign-in (Firebase Authentication, Google)

| Data | Where collected | Stored / by whom | Leaves device | Retention |
|---|---|---|---|---|
| Email + password | Mobile sign-in screen, `createUserWithEmailAndPassword` / `signInWithEmailAndPassword` | Firebase Auth (Google) | Yes | Until account deletion (`fn/gdpr.ts:555` `getAuth().deleteUser`) |
| Google account (email, name, photo URL the provider shares) | Mobile Google Sign-In, both platforms (`m/lib/auth.tsx:267-383`); web `/admin` only | Firebase Auth | Yes | Same |
| Sign in with Apple (email or relay address, name if shared) | **iOS only** (`m/lib/auth.tsx:257` `appleSignInAvailable = Platform.OS === 'ios'`; credential at `:424`) | Firebase Auth; Apple refresh token at `users/{uid}/private/appleAuth` (`fn/apple-signin.ts:132-143`) | Yes | Apple token **revoked** then erased on deletion (`fn/gdpr.ts:467-480`) |
| Microsoft sign-in | **Not offered**: `MICROSOFT_ENABLED = false` | — | — | `m/lib/auth.tsx:883` |
| Anonymous auth | **Not present**: no `signInAnonymously` in `m/lib/auth.tsx` (grep) | — | — | — |
| Email verification / password reset links | Sent by Cloud Functions through Resend (§6) | Rate-limit docs: `emailRateLimits/pw_email_<sha256>` / `pw_ip_<hash>` (no plaintext address), `verify_uid_<uid>` | Yes | `verify_uid_<uid>` erased on deletion (`fn/gdpr.ts:230-232`); the hashed reset docs are not uid-keyed and are not erased (`fn/gdpr.ts:187-188`) |
| Session on device | Firebase RN persistence in AsyncStorage (`m/lib/persisted-session.ts:15-18`) | Device | No | Cleared on sign-out |
| Session backup (Android) | Google Play Services **Block Store** keeps a session copy for restore onto the user's next device (`apps/mobile/modules/block-store/index.ts:4-15, 34-39`) | Google (Play Services backup) | Yes (Google) | Cleared on deletion (`m/lib/deleteAccount.ts:16-24` `clearStoredSession`) and sign-out |
| iOS quick-add credential | Keychain envelope (refresh token + project id) so a Siri/App Intent can write to Firestore without opening the app (ADR-0020) | Device Keychain, access group `fit.ignia.app.quickAdd` | No (used to call Firestore) | `apps/mobile/modules/quick-add-credentials/index.ts:4-47`, `app.json` `keychain-access-groups` |
| Age attestation | Onboarding checkbox "I'm 16 or older" | `ageConfirmedAt` on profile | Yes | `m/i18n/en.ts:3288-3290`; profile `age` itself is validated `>= 13` in rules (`packages/core/src/profile-bounds.ts:22`) |

## 2. Firestore (Google Cloud): every collection that holds personal data

Access control is `firestore.rules`. Owner = the signed-in user; `isAdmin()` = a token with the `admin` claim
(`rules:92-94`), held by the owner's account only (`fn/admin-claims.ts`, "one admin, no grant path", `README.md:54`).
**Admin can read every user document listed below** (each block's `allow read: if isOwner(uid) || isAdmin()`).

### 2a. `users/{uid}` (profile) and subcollections (`rules:1056-1479`)

Profile fields allowed by `isValidProfileCompleted` (`rules:797+`): `email`, `age`, `sex`, `heightIn`, `activityLevel`,
`activityMultiplier`, goals and targets (`goalDirection`, `goalWeightLbs`, `targetWeightLbs`, `targetPaceLbsPerWeek`,
`manualCaloriesTarget`, `manualProteinTarget`, `proteinPerKg`, floors, `targetMode`), `unitSystem`, `preferredLocale`,
`timezoneOffsetMin`, `reminderHour`, `lastSeenAt`, `fastStartedAt`, `travelMode`, `weeklyDigestOptIn`, `expoPushToken`
(and legacy `fcmToken`, `webhookApiKey`), `publicDisplayName`, `publicSlug`, `publicProfileEnabled`, and server latches
(`welcomeEmailSentAt`, `day1NudgeSentAt`, `lastWeeklyDigestSentAt`, `firstEntryAt`, `syntheticAccount`,
`referredBy`, `compedUntil`).

Subcollections (the one list both erasure and export use, `fn/gdpr.ts:31-99`): `dailyLogs` (meals: name, kcal, protein,
carbs, fat, time), `presets`, `customFoods` (may include a barcode), `reports` (AI weekly report markdown),
`dailyWeights`, `dailyWater`, `dailySleep`, `dailyHunger`, `dailyLogged`, `healthTombstones`, `measurements` (body
measurements, body-fat %), `photos` (legacy name; nothing writes it, see §4), `workoutSessions` (incl. imported workouts
and heart rate), `workoutTemplates`, `exercises`, `templateDrafts`, `fasts`, `milestones`, `dailyActivity` (steps,
active energy from Health/Oura), `feedback`, `integrations` (Oura / cloud-export link status), `private` (credentials,
lifecycle-mail latches), `dailyTargets`, `settings` (cloud-export schedule).

- Collected in: the mobile app (ledger writes, `m/lib/ledger.ts`), Health/Oura imports (§9, §10), Cloud Functions.
- Leaves device: yes, stored in Firestore (Google Cloud). The app keeps an offline cache on device.
- Retention: until account deletion (§14). No inactivity purge exists (grep `inactive|dormant|purge` in `fn/`: only
  `gdpr.ts`).

### 2b. Top-level collections with personal data

| Collection | Content | Rules | Erased on deletion? |
|---|---|---|---|
| `usageEvents/<uid>_<day>` | Per-day integer counters, closed list (`app_open`, `signup`, onboarding steps, `log_added`, `photo_scan`, `barcode_scan`, `voice_log`, `coach_ask`, `weight_logged`, `workout_finished`, `reminders_on`, `log_secs`, ...) + `platform` | `rules:1619-1715` (client-writable own row) | Yes (`fn/gdpr.ts:146-153, 295-316`) |
| `publicSlugs/<slug>` `{uid, claimedAt}` | Slug ledger | `rules:1586-1589` (no client access) | Yes, with its mirror |
| `publicProfiles/<slug>` | World-readable mirror (§11) | `rules:1581-1584` `allow read: if true` | Yes (`fn/gdpr.ts:155-172, 528-543`) |
| `consultationQuota`, `photoQuota`, `weeklyReportQuota` (`<uid>_<day>` `{count, uid, date}`) | AI daily counts | own-read only (`rules:1512-1515`) | Yes (`fn/gdpr.ts:522` `dailyQuota.deleteAll`) |
| `photoRateLimit`, `consultationRateLimit`, `exportRateLimit`, `accessStatusRateLimit`, `foodSearchRateLimit`, `foodDetailRateLimit`, `deleteRateLimit` (`<uid>` `{lastCallAt, uid}`) | Last-call timestamps | none (catch-all deny) | Yes (`fn/gdpr.ts:211-218, 560`) |
| `cloudExportTokens/<uid>` | Cloud-storage refresh token (§12) | none | Yes (`fn/gdpr.ts:227`) |
| `auditLogs` | Admin actions, may hold the target's uid and email (`fn/audit-log.ts:10`) | admin read | **No, retained deliberately** (`fn/gdpr.ts:189-190`) |
| `config/retentionEarly` `byUid` | Per-uid booleans (D1/D7/D30 retained, first-week days) | admin read | Not erased directly; rebuilt from existing profiles on each daily run (`fn/retention.ts:390-391, 541, 672`), so a deleted uid drops out within a day |
| `aiUsage/<day>` | Aggregate token counts per feature/model, **no uid** | none | n/a (`fn/ai-usage.ts` header) |
| `foodSearchCache`, `foodDetailCache` | Search results keyed by SHA-1 of the query, 7-day TTL check, **no uid** | none | n/a (`fn/food-search.ts:420-445`) |

### 2c. Backups

`weeklyFirestoreBackup` exports **all collections** every Sunday 06:00 UTC to `gs://<project>-backups`
(`fn/ops.ts:74-89`). The 30-day deletion is a **GCS lifecycle rule set by hand**, not code (`fn/ops.ts:77-79`,
`README.md:110`); read back 2026-12-18 with gcloud: Delete at age 30 is on, bucket in US-CENTRAL1.

## 3. Cloud Functions that read or write personal data

All exported from `fn/index.ts:11-74`. Personal-data ones: `analyzePhoto`, `consultationStream`, `checkAccessStatus`,
`generateWeeklyReport` (AI, §7); `exportUserData`, `deleteAccount` (§14); `registerAppleRefreshToken`;
`enforceHealthTombstones`; `sendWelcomeEmail`, `onDailyLogCreated`, `sendPasswordReset`, `sendVerificationEmail`,
`onFeedbackCreated`, `unsubscribeWeeklyDigest`, `hourlyTasks` (weekly digest, day-1 nudge, late welcome, fresh start,
retention cohorts, cloud export, user count) (§6, `fn/hourly-tasks.ts:44-69`); Oura x6 (§10); `cloudExport` (§12);
`searchFoods`, `getFoodDetail` (§8); public-profile x4 + `ogImagePublicProfile`, `servePublicProfilePage` (§11);
admin: `listUsers`, `getRecentActivity`, `adminGetUserDetails`, `adminExportData`, `adminDeleteUser`,
`adminSuspendUser`, `adminResetPassword`, `startImpersonation` (custom token to sign in **as** a user, audit-logged,
`fn/impersonation.ts:6-38`), `adminAnnounceOta` (push, §13).

## 4. Cloud Storage

**Not used.** `storage.rules` denies every path ("Progress photos (ADR-0010) were removed; nothing reads or writes
Storage now"). `deleteAccount` still purges the legacy prefix `users/{uid}/photos/` (`fn/gdpr.ts:508-510`). No photo of
any kind is stored by Ignia.

## 5. Crash and error reporting (Sentry, US ingest)

| | Mobile (`m/lib/sentry.ts`) | Web (`src/main.ts:10-20`) |
|---|---|---|
| DSN / region | `apps/mobile/app.json` `extra.sentry.dsn` (`*.ingest.us.sentry.io`) | `src/environments/environment.ts:19-23` (`*.ingest.us.sentry.io`) |
| `sendDefaultPii` | `false` (`:134`); header: "no IP address, no request bodies" (`:13`) | not set (SDK default, false) |
| User identity | Firebase **uid only**, never email (`:14-16, 171-174`; set from `m/lib/auth.tsx:969`) | none set (no `setUser` in `src/app`) |
| Extra context | device model, brand, OS, build, install type as tags (`:150-161`); navigation route names via `navigationIntegration` (`:139`) | release, environment; analytics events as **breadcrumbs** (`src/app/services/analytics.service.ts:78-90`) |
| Performance tracing | 20% of sessions on real devices (`PROD_TRACES_SAMPLE_RATE = 0.2`, `:77, 137`) | off (no `tracesSampleRate`) |
| Replay / profiling | off (`:18-19`) | off (no replay integration) |
| Native crashes | on (`enableNativeCrashHandling`), app hangs on devices | n/a |
| Who | every app user on a real device in a release build (`:96-103`; web build of the app reports nothing) | **every website visitor** whose page throws |
| Retention | Sentry plan/project settings, not in code | same |

## 6. Email (Resend), sender `Ignia <hello@mail.ignia.fit>`, Reply-To `support@ignia.fit`

`fn/resend-client.ts:30-33` (From), `:86-87` (Reply-To). Lifecycle mail carries an RFC 8058 one-click unsubscribe
(`:140-157`); transactional mail does not (`:120-135`).

| Email | Trigger | Data in it | Consent / opt-out | File |
|---|---|---|---|---|
| Email verification | User request | verification link | transactional, no opt-out | `fn/verify-email.ts:195` |
| Password reset | User request (unauthenticated) | reset link | transactional | `fn/password-reset.ts:206` |
| Welcome | First `profileCompleted` flip, verified address only | first name (Auth `displayName`) | unsubscribe link; not gated on the opt-out flag | `fn/user-lifecycle.ts:55-84`, `fn/lifecycle-recipient.ts:25` |
| Late welcome | Hourly; verified within 14 days of onboarding | first name | skipped if `weeklyDigestOptIn === false` | `fn/late-welcome.ts:56, 127` |
| Day-1 nudge | Hourly; 20-48 h after onboarding, no log in last 20 h | first name, one of two variants | skipped if opted out | `fn/day1-nudge.ts:79, 110` |
| Weekly recap ("digest") | Sunday 10:00 local, **opt-in only** (`weeklyDigestOptIn === true`) | avg kcal, avg protein, weight change, days logged, streak | Settings toggle "Weekly recap email" (`m/app/settings.tsx:602-609`) or one-click link | `fn/weekly-digest.ts:12, 424, 540`, `fn/email-templates.ts:906-920` |
| Fresh start | Hourly; Monday / 1st / Jan 1 at 09:xx local; activated user idle 7-30 days | "N of 14 days" toward measured maintenance, first name | skipped if opted out; at most one per lapse | `fn/fresh-start.ts:48, 211`, `fn/email-templates.ts:1264-1273` |
| Retention survey | **Manual script** run by the owner (`--send`), lapsed activated users | "What made you stop logging?" | skipped if opted out; never twice | `scripts/retention-survey-2026-12.mts:1-30` |
| Feedback ping | Each in-app feedback | sent **to the owner**: the reporter's message, email and uid | n/a (not to the user) | `fn/feedback-notify.ts:197-205, 239` |

**Unsubscribe**: the link (`ignia.fit/unsubscribe?u=<uid>.<hmac>`) sets `weeklyDigestOptIn = false`
(`fn/unsubscribe.ts:82-84, 304`). Because every lifecycle sender checks that same flag, unsubscribing (or switching
the Settings toggle off) stops the digest **and** the late welcome, day-1 nudge, fresh-start and survey mails. Not
affected: verification and password reset.

## 7. AI (Google Gemini API, server-side only)

Model: **`gemini-3.5-flash-lite`** for all three features (`fn/gemini-client.ts:53`). Key is a server secret
(`fn/init.ts:21`). Anthropic `claude-haiku-4-5` is coded as an alternative for photo scan but **not active**
(`PHOTO_PROVIDER = "gemini"`, `fn/analyze-photo.ts:101-107`); its key is unbound. The project is on Gemini's **paid
tier** per `fn/cost-model.ts:310-311` (but see owner question Q4).

| Feature | Sent to Gemini | Stored by Ignia | Daily cap (free tier, UTC) |
|---|---|---|---|
| Photo scan (meal photo) and nutrition-label scan, via `analyzePhoto` | the photo(s) + server prompt | **Photo not stored** (no Storage, no write of the image). The result is returned to the app; the user saves the meal. Cloud Logging lines keep uid + recognised food names and model reasoning (`fn/analyze-photo.ts:808, 909, 937-940`) | 3 (`fn/daily-quota.ts:20-26`); org-wide spend ceiling |
| Coach ("Asesor" in es-PR, `m/i18n/es-PR.ts:1255`), `consultationStream` | the typed **question** + numbers-only context: height, age, sex, activity level, pace, goal weight, TDEE, target, trend, TDEE source, up to 14 day-rows of date/weight/kcal/protein/exercised (`packages/core/src/ai-prompt-wire.ts:47-77`) | answer streamed, **not stored** server-side; quota doc only | 3 (`fn/daily-quota.ts:28-33`) |
| Weekly report (Trends card, on demand), `generateWeeklyReport` | profile lines + 14-day table (weight, kcal, protein, meals, exercised) + trend + streak (`packages/core/src/ai-prompt-wire.ts:86-118`) | markdown saved at `users/{uid}/reports` (`fn/weekly-report.ts:100`), deletable by the user, erased with the account | 1 (`fn/daily-quota.ts:37-44`) |
| Voice logging | **No AI.** OS speech recognition: on-device when the phone supports the locale, otherwise the platform's (Apple/Google) cloud recognizer; transcript goes to a deterministic parser | not stored as audio | `m/lib/speech.ts:95-125`, `m/components/MicButton.tsx:90-97` |
| Text logging | **No AI**: deterministic parser + bundled USDA | — | `packages/core/src/meal-utterance.ts:2` |

Coach `email`, name and photos are not in the wire type (`ai-prompt-wire.ts:47-77`). Coach and photo scan require a
verified email (`fn/cost-guards.ts:89`, `m/lib/coach.ts:32`).

## 8. Food database lookups

| Lookup | Where it runs | Leaves device? To whom |
|---|---|---|
| Text search (generic foods) | **On device**, bundled USDA FoodData Central index (`m/lib/localFoodSearch.ts:14-25`, `m/lib/foodSearch.ts:41-50`) | No |
| Text search naming a **chain restaurant** (91 chain names) | `searchFoods` Cloud Function, MenuStat corpus (`m/lib/foodSearch.ts:26-30`) | Yes: query text to Ignia's function (cached by hash, no uid) |
| Barcode | Phone calls **Open Food Facts** directly: `world.openfoodfacts.org/api/v3/product/<barcode>` (`packages/core/src/off-product.ts:140`, `m/lib/barcode.ts:153`) | Yes: barcode + device IP to Open Food Facts |
| OFF detail via server | `getFoodDetail` for OFF ids (`m/lib/foodSearch.ts:60-63`, `fn/food-search.ts:116-124`, UA `MacroLog/1.0`) | Yes (server egress, no user identity) |
| FatSecret / Nutritionix / Edamam | **Not present** (grep across `m/`, `fn/`, `packages/core/src`) | — |

## 9. Apple Health and Health Connect

Collected through the Connected apps screen; imported values are **written to Firestore** (not kept only on the
device): `writeHealthScalars`, `importDailySleep`, `startSession`/`updateSession` (`m/lib/health-sync.ts:32-41`).

| | Reads | Writes |
|---|---|---|
| iOS HealthKit (`m/lib/health.ts:671-708`) | body mass, dietary water, sleep analysis, step count, active energy, walking+running distance, workouts, heart rate (for imported workouts) | body mass, dietary water, sleep, body-fat %, dietary energy, protein, carbs, total fat; strength workouts via `saveWorkoutSample` (`:904-912`) |
| Android Health Connect (`HC_PERMISSIONS`, `m/lib/health.ts:1119-1138`) | Weight, SleepSession, Hydration, ActiveCaloriesBurned, ExerciseSession (only granted where the manifest declares READ_EXERCISE) | Weight, SleepSession, Hydration, BodyFat, Nutrition, ExerciseSession |

Steps and distance are deliberately not requested on Android (`m/lib/health.ts:1114-1116`). Purpose strings:
`apps/mobile/app.json` (`NSHealthShareUsageDescription`, `NSHealthUpdateUsageDescription`). Health data appears in
AI context only as the derived numbers in §7 (weight, kcal, exercised flag); no raw Health sample is sent to Gemini.

## 10. Oura

OAuth with scopes **`workout daily`** (`fn/oura-link.ts:67`). Tokens (access + refresh) at `users/{uid}/private/oura`,
no client access (`fn/oura-link.ts:73-80, 341-346`); status at `users/{uid}/integrations/oura`. Pulled: workouts
(`fn/oura-workouts.ts:29`), daily activity (steps, active calories) and sleep periods (total sleep duration)
(`fn/oura-daily.ts:14-26`); the app saves them like Health imports. Disconnect (`unlinkOura`) deletes Ignia's copy but
does **not** revoke the grant at Oura (`fn/oura-link.ts:428-440`). Account deletion erases `private` (token gone) without
calling Oura. Available to all users (Settings → Connected apps, `m/app/settings.tsx:651`; no flag in
`m/app/connected-apps.tsx`).

## 11. Public profiles (`/u/<slug>`, `/transformations`)

Mirror fields: slug, display name (`publicDisplayName`, never the email, max 40 chars), start weight, current weight,
total change, goal weight, started-at (`fn/public-profile.ts:165-178, 255-268`). "Logs, email, age, and sex are never
copied." World-readable (`rules:1581-1584`); `/transformations` lists the newest 50
(`src/app/components/transformations/transformations.component.ts:109-111`). Opt-in only through `claimPublicSlug`
(verified accounts). **No client calls it today**: no reference in `apps/mobile/src`; the web gateway names it
(`src/app/services/callable.gateway.ts:33`) but nothing in `src/app` calls it. `fn/gdpr.ts:163-167` measured zero
profiles on 2026-09-16. So no user can currently create a public page.

## 12. Scheduled cloud export (OneDrive, Google Drive, Dropbox)

`docs/cloud-export.md:1-80`. **Admin-only rollout**: `FEATURES.cloudExport: 'admin'` (`m/lib/features.ts:87-94`), so
not visible to users. When on: daily CSV (optional JSON twin) of the same data as Settings → Export written to a folder
the user picks; refresh token in `cloudExportTokens/{uid}` (`fn/gdpr.ts:220-227`); settings at
`users/{uid}/settings/cloudExport`; failure notice by push. Google Drive scope `drive.file`; Dropbox app folder.
iCloud: not built. Disconnect revokes at Google/Dropbox, not Microsoft (`fn/cloud-export/callable.ts:23-26`); account
deletion deletes the token doc without a provider revoke.

## 13. Notifications

- **Remote push**: Expo push token stored on the profile (`expoPushToken`, `m/lib/ledger.ts:1960-1961`), registered
  once per session (`m/lib/push-token.ts:40-64`) and sent through **Expo's push service** (`exp.host`) to APNs/FCM.
  Uses: silent "OTA published" pre-download pushes (`fn/announce-ota.ts:22, 145-148`) and the cloud-export failure
  notice (`fn/cloud-export/notify.ts:13-19, 62`). Live since vc 44: CHANGELOG 2026-09 entry (`CHANGELOG.md:3990-3998`,
  "Six Android devices already held a token"; Play Data safety and ASC amended for Device ID). The header comment of
  `m/lib/push-token.ts:1-15` calling it inert is stale. Token stripped from the JSON export (`fn/gdpr.ts:412-418`).
- **Local notifications**: meal reminders, medication reminders, rest timer, session idle (`m/lib/reminders.ts`,
  `m/lib/medication-reminders.ts`, `m/lib/rest-notification-id.ts`, `m/lib/session-idle-notify.ts`): scheduled on the
  device. Live Activities (fasting, rest timer) are local.
- No FCM web push (deleted with the web app, `fn/feedback-notify.ts:25-28`).

## 14. Account deletion and data export

**In-app path (en, exact labels)**: gear icon → **Settings** (`nav.settings`) → **Your data & account**
(`settings.dataAccount`, `m/app/settings.tsx:790-792`) → **Delete account** (`settings-account.tsx:494`) → dialog
"Delete account…" (with "Export my data first" option) → final dialog **"Delete forever"**
(`m/i18n/en.ts:2485-2493`, `m/app/settings-account.tsx:117-150`). No typed confirmation. es-PR: **Ajustes → Tus datos
y tu cuenta → Eliminar cuenta → "Eliminar cuenta…" → "Eliminar para siempre"** (`m/i18n/es-PR.ts:24, 2165, 2291-2298`).

**Web path**: the `/privacy` page renders a delete button and a full JSON export button **only to a signed-in user**
(`src/app/components/privacy/privacy.component.ts:77-86, 127-152`). The only web sign-in is the admin Google popup
(§0), so in practice there is no web path for users. **No-access path**: email support (current copy promises
"within 30 days").

**What `deleteAccount` erases** (`fn/gdpr.ts:464-586`, also used by `adminDeleteUser`): revokes the Apple token; turns
the public page off; deletes every `users/{uid}` subcollection; purges legacy Storage prefix; deletes `usageEvents`,
`publicSlugs` + `publicProfiles` mirror; all quota and rate-limit docs; `cloudExportTokens`; the profile; sweeps
health tombstones again; deletes the Firebase Auth user; last, `deleteRateLimit`. The app then clears the Block Store
session (`m/lib/deleteAccount.ts:16-24`). Immediate; no grace period in code.

**What remains**: `auditLogs` (admin actions) retained by design (`fn/gdpr.ts:189-190`); weekly backups up to the
30-day lifecycle (§2c); `config/retentionEarly` entry until the next daily run (§2b); hashed password-reset rate-limit
docs; Sentry events (uid), Cloud Logging lines (uid, food names), Resend send logs (address), each under the vendor's
retention (not in code); data the user already wrote to Apple Health / Health Connect or to their own cloud folder;
Oura / Microsoft grants at the provider (§10, §12). The medication log lives only on the device (§16) and is
removed on sign-out.

**Export**: in-app = **CSV** of meals, weights, water, sleep, measurements, workouts, targets, hunger, activity, fasts
(`m/lib/dataExport.ts:1-56`; label `m/i18n/en.ts:2522-2523`). The full JSON export (`exportUserData`: profile minus
tokens, every subcollection except `private`, quota docs, `usageEvents`, `fn/gdpr.ts:375-445`) is reachable **only**
from the web `/privacy` button, i.e. not by ordinary users (Q8).

## 15. Payments

**None ship.** `PRO_ENABLED = false` (`m/lib/subscription.ts:14`); tip jar `FEATURES.tips = false`
(`m/lib/features.ts:42`), ASC consumables removed from sale (`docs/app-store-metadata.md:209-216`). The RevenueCat SDK
(`react-native-purchases`) is in the binary but `Purchases.configure` runs only inside the tip sheet
(`m/lib/purchases.ts:53-60`), which is not rendered while `tips` is false (`m/app/settings.tsx:764, 783`). Stripe
extension removed 2026-08-31 (`README.md:41`); `deleteAccount` still runs a no-op Stripe cancel
(`fn/gdpr.ts:339-367`). Photo scan quotas: 3/day for everyone (no paid tier is reachable).

## 16. On-device only data, widgets, watch

- **Medication log**: AsyncStorage only, "No Firestore collection, no health-store export, no analytics property",
  removed on sign-out (`m/lib/medication.ts:1-14, 49-77`).
- **Widgets** (iOS WidgetKit, Android `react-native-android-widget`), **Apple Watch app + complication**: share
  today's numbers through the app group `group.fit.ignia.app` / WatchConnectivity, phone → watch only, "Nothing flows
  back" (`apps/mobile/modules/watch-link/index.ts:4-15`, `app.json` app extensions). Siri / Quick Settings quick-add
  writes a meal to Firestore with the Keychain credential (§1).
- Offline cache, preferences, theme: AsyncStorage.

## 17. Usage analytics

- Mobile: `usageEvents` counters only (§2b) via `m/lib/analytics.ts`. **No Firebase Analytics, no ad SDK, no IDFA/ATT**
  (grep `firebase/analytics|getAnalytics|AppTrackingTransparency|advertisingId` in `m/`, `app.json`: none).
- Web: **no GA4/gtag, no Plausible** (`plausibleEnabled: false`, `src/environments/environment.ts:31-40`; grep
  `gtag|googletagmanager` in `src`, `public`: none). Events become Sentry breadcrumbs only.
- Web storage: `localStorage` for theme and language (`src/app/utils/theme.ts:23-31`,
  `src/app/services/translation.service.ts:36, 87`); admin-only keys for `/admin`. **No cookies set by the site**
  (grep `document.cookie`: none). Firebase Auth's own storage applies only to `/admin`.
- Retention cohorts / funnel computed server-side from profiles, logs and `usageEvents` into `config/retention*`
  (aggregates + §2b).

## 18. Third-party SDKs in `apps/mobile/package.json` that send data off the device

| SDK | Recipient | What |
|---|---|---|
| `firebase` (JS SDK) | Google | auth, Firestore, callables |
| `@react-native-google-signin/google-signin` | Google | Google sign-in; Drive consent for cloud export |
| `expo-apple-authentication` | Apple | Sign in with Apple |
| `@sentry/react-native` | Sentry | §5 |
| `expo-notifications` | Expo, Apple, Google | push token, §13 |
| `expo-updates` | Expo (EAS Update CDN) | update checks (runtime version, platform, IP) |
| `expo-speech-recognition` | Apple / Google speech service when not on-device | §7 voice |
| `expo-auth-session`, `expo-web-browser` | Microsoft, Dropbox, Oura OAuth pages | §10, §12 |
| `@kingstinct/react-native-healthkit`, `react-native-health-connect` | on-device health stores | §9 |
| `react-native-purchases` | RevenueCat | dormant, §15 |
| `apps/mobile/modules/block-store` (local module) | Google Play Services | session restore, §1 |

Others (`expo-camera`, `expo-image-picker`, `expo-image-manipulator`, `expo-sharing`, `expo-document-picker`,
`expo-store-review`, UI libraries) work on the device or hand control to the OS. `expo-camera` permission text says
barcodes only while the camera also takes meal photos (`app.json` `expo-camera.cameraPermission`).

## 19. Owner questions (code vs labels and current text; not resolved here)

The repo does not hold the full App Store App Privacy or Play Data safety answers. It records only: "health data +
email, no Photos" (`docs/app-store-metadata.md:805`) and the 2026-09 addition of Device ID on both
(`CHANGELOG.md:3990-3998`), and the listing line "No ads. No data selling. No cross-app tracking." (`:200`).

1. **Photos label.** `docs/app-store-metadata.md:805` says "no Photos". Photo scan sends meal / label photos off the
   device to Google (§7). Ignia stores none. Whether this counts as "collected" depends on Google's retention under
   the account's Gemini terms. Confirm the declaration.
2. **Undeclared types?** Code collects, and the recorded labels do not mention: crash data and performance data
   (Sentry, §5), user ID (uid in Sentry), product interaction (`usageEvents`), fitness (workouts, steps), user content
   / customer support (feedback text, coach questions), name (Auth display name in emails). Confirm ASC and Play list
   each, with "linked to user" where uid is attached.
3. **Audio.** Voice logging may send audio to Apple/Google's recognizer (§7). It is the OS's service, not Ignia's;
   confirm how the labels treat it.
4. **Gemini tier.** `fn/cost-model.ts:310` says "the project is on the paid tier"; `fn/analyze-photo.ts:76-78, 120`
   say the model "is still on the free tier". Free-tier Gemini API content can be used by Google to improve products;
   the old policy promises "We don't use your data to train any AI model". Confirm the billing tier before keeping a
   no-training promise.
5. **Countries.** Current terms say "offered only in the United States and Puerto Rico and is not directed to users
   in the EU, UK, or EEA". STATUS.md:22 says iOS ships to 175 of 175 territories; Play 158 countries (STATUS.md:24).
   The draft drops the sentence and keeps GDPR rights; confirm.
6. **"Photo" in deletion copy.** `public/support.html:86-88` and `m/i18n/en.ts:2488` say deletion erases every
   "photo you have saved"; no photo is saved anywhere (§4).
7. **Old in-app path.** Current `/privacy` says "Settings → Delete account, then type delete" (`en.json`
   `privacy.deleteStepsApp`); the real path is §14, with no typing. The same page's `signInFirst` has the right path.
8. **Full JSON export unreachable.** The policy promised a "Full JSON export"; only the web `/privacy` button calls it
   and only admins can sign in on the web. Offer it by email, add it to the app, or drop the promise (the draft says
   "ask by email").
9. **Arbitration clause** (current terms) is kept verbatim in substance in the draft; confirm, given iOS ships to
   EU/UK consumers.
10. **Minimum age.** Onboarding attests 16+ (`m/i18n/en.ts:3288`); rules accept `age >= 13`
    (`packages/core/src/profile-bounds.ts:22`). The draft says 16.
11. **Postal address.** No postal address appears on any current page; only `support@ignia.fit`. Decide whether to add
    one (some CCPA/GDPR readers expect it).
12. **Health Connect manifest.** `app.json` declares `READ_STEPS`, which `HC_PERMISSIONS` never requests
    (`m/lib/health.ts:1114-1124`), and lacks `READ_EXERCISE`, which it does request; the fingerprint ledger says vc 45's
    built manifest had READ_EXERCISE and no READ_STEPS (prebuild patches, `apps/mobile/docs/fingerprint-ledger.md:603`).
    Confirm the Play Data safety health types against the shipped manifest.
13. **iOS workout write.** `writeWorkout` calls `saveWorkoutSample` but `HKWorkoutTypeIdentifier` is not in `toShare`
    (`m/lib/health.ts:693, 698-707, 904-912`); the old policy says Ignia writes workouts. The draft says "workouts you
    log" for Health Connect and iOS; confirm iOS actually writes. The published text now claims no iOS
    workout write.
14. **Sentry IP.** Web Sentry has no explicit `sendDefaultPii` and the Sentry server can still record the sender's IP
    unless the project setting "Prevent storing of IP addresses" is on (console, not code). Confirm.
15. **Firestore location: resolved** 2026-12-18. `(default)` is in `nam5` (US multi-region), so the text says the database
    and Cloud Functions are in the United States.
16. **Oura / Microsoft grants after deletion** stay at the provider (§10, §12). The draft tells users to remove them
    there; confirm or add a revoke.
17. **Admin access.** Rules let the single admin read all user data and impersonate users (audit-logged). The old
    text said "No one else, including us, can read it without your Google login"; the draft discloses admin access.
18. **Feedback reaches the owner's mailbox** with the reporter's email (§6). The draft discloses it.

## 20. Could not determine from the repo

Vendor-side retention (Sentry, Resend, Cloud Logging, Google's Gemini abuse-monitoring window), the exact
ASC / Play label answers, and whether the retention survey has been sent (script run is manual).
