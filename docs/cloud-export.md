# Scheduled cloud export

Opt-in: once a day, the user's full Ignia CSV (the same file as Settings → Export) is written to a folder in their
cloud storage: **OneDrive, Google Drive or Dropbox**, one at a time. Built 2026-12-14; on for the owner
(`FEATURES.cloudExport: 'admin'`). iCloud Drive is not built (below).

## What runs where

| Piece | Where | File |
|---|---|---|
| Schedule, DST, once-per-date, retention selection, retry schedule, failure-notice rule, JSON twin | `@macrolog/core` (pure) | `packages/core/src/cloud-export.ts` |
| Raw Firestore docs → `buildCsv` input, through core's mappers | `@macrolog/core` (pure) | `packages/core/src/export-dataset.ts` |
| The run: read the account, build the CSV, upload, prune, record | Cloud Functions, **inside the existing hourly dispatcher** | `functions/src/cloud-export/runner.ts`, `hourly-tasks.ts` |
| OneDrive (Graph), token endpoint, chunked upload | Cloud Functions | `functions/src/cloud-export/onedrive.ts` |
| Google Drive (Drive v3, resumable upload) | Cloud Functions | `functions/src/cloud-export/googledrive.ts`, `google-client.ts` |
| Dropbox (API v2, app folder) | Cloud Functions | `functions/src/cloud-export/dropbox.ts` |
| Provider interface (refresh, ensureFolder, upload, delete, revoke) | Cloud Functions | `functions/src/cloud-export/provider.ts` |
| Connect / disconnect / export now | ONE callable, `cloudExport` | `functions/src/cloud-export/callable.ts` |
| Push on failure | Cloud Functions (Expo push API) | `functions/src/cloud-export/notify.ts` |
| Settings screen, consent (auth code + PKCE) | the app | `apps/mobile/src/app/settings-cloud-export.tsx`, `src/lib/cloud-export.ts` |

### How the server runs core

`functions/` is not a workspace and could not import `@macrolog/core` (ADR-0012); every earlier shared rule was
hand-mirrored with a parity spec. `buildCsv` and the ~50 modules under it are too much to mirror, so
`functions/scripts/vendor-core.mjs` (run by `npm --prefix functions run build`, so also by the deploy's `predeploy`)
walks the import graph from `cloud-export.ts`, `export-dataset.ts` and `csv-export.ts` and copies exactly those files
into `functions/src/_core/` (**generated, git-ignored**); `tsc` compiles them with the rest. The copy is regenerated on
every build, so it cannot drift. When `packages/core` is absent (a build of the uploaded `functions/` alone) the
existing copy is kept. Specs resolve `_core` to `packages/core/src` through an alias in `functions/vitest.config.ts`.

### The CSV is dated in the user's zone

`buildCsv` uses local-time getters; a Cloud Function runs in UTC, so a 21:30 meal in Puerto Rico would be dated
tomorrow. The runner builds the CSV with `process.env.TZ` set to the account's zone (`inTimeZone`); `buildCsv` is
synchronous, so nothing else runs while the zone is switched. Pinned by `functions/test/cloud-export.spec.ts`.

## Data flow

1. **Settings** — the app writes `users/{uid}/settings/cloudExport`: `enabled, provider, folderPath, localTime (HH:MM),
   timeZone (IANA, the device's), keep (1–365, default 30), jsonTwin (default false), updatedAt`. The whole doc on
   every write; `firestore.rules` (`isValidCloudExportSettings`) accepts nothing else.
2. **Connect** — sends a one-time code to the `cloudExport` callable (`action: 'connect'`, `provider`), which redeems
   it, keeps only the refresh token in `cloudExportTokens/{uid}`, and writes `users/{uid}/integrations/cloudExport`
   `{ connected: true, provider, … }`. Connecting a different provider than the last one empties the retention ledger
   (`ledgerProvider`): item ids from one drive mean nothing in another.
   - **OneDrive / Dropbox**: the app reads the client id / app key from `public/cloudExport`, runs auth code + PKCE in
     the system browser (`expo-auth-session` `AuthRequest`, redirect `ignia://cloud-export-return`) and sends `code`,
     `codeVerifier`, `redirectUri`. Redeemed with no secret at `login.microsoftonline.com/{tenant}/oauth2/v2.0/token` /
     `api.dropboxapi.com/oauth2/token` (`token_access_type=offline`).
   - **Google Drive**: no browser round trip. The Google Sign-In SDK already in the binary is re-configured for one
     sign-in with `scopes: [drive.file]`, `offlineAccess`, `forceCodeForRefreshToken`, which returns a
     `serverAuthCode`; the SDK is then put back to its sign-in configuration and signed out. The server redeems the
     code with Firebase Auth's own Google web client (below), `redirect_uri: ""`, and refuses a grant without
     `drive.file` or without a refresh token (it revokes what it got).
3. **The hourly tick** (`runCloudExportTick`, one more entry in `hourlyTasks`' `allSettled` list): lists
   `cloudExportTokens` (connected accounts only), reads each one's settings and run state, and for an account whose
   local time has passed today and whose local date has no success yet (`runDue`), runs it.
4. **A run** (`runForUser`, also what "Export now" calls): takes a 5-minute lease
   (`users/{uid}/private/cloudExport`, transaction) so the tick and Export now never overlap; refreshes the access token
   (Microsoft rotates the refresh token, Google and Dropbox keep theirs; a new one is stored); reads the 14 collections the app's export reads, with
   the app's own query shapes; builds the CSV with `exportDataFromDocs` + `buildCsv`; ensures the folder (creating
   missing segments); uploads `ignia-export-YYYY-MM-DD.csv` (local date of the run), `ignia-export-latest.csv`
   (overwritten) and, if on, `ignia-export-YYYY-MM-DD.json` (`{ exportSchemaVersion, rows: [{column: value}] }`);
   records each uploaded item id in the ledger; deletes the dated files past `keep`; records the outcome.
5. **Retention** deletes ONLY item ids in the ledger whose name is a dated export whose date matches the entry
   (`selectRetentionDeletes`). It never lists the folder and never deletes by name: `-latest`, a renamed file, or
   anything the user put in the folder is never touched. A failed delete stays in the ledger for next time and does
   not fail the run.

### Schedule rules (core, tested)

- Local time in the stored IANA zone. A time that does not exist (spring-forward gap) runs at the same wall time read
  with the pre-gap offset (02:30 on 2026-03-08 New York → 03:30 EDT); a time that happens twice (fall-back) is the
  first one. Temporal's `'compatible'`.
- **Once per local date**: the date key decides "done", so the fall-back day's two 01:30s run once.
- A failed date is retried on the next hourly tick, at most 6 scheduled runs per date.
- The tick runs on the UTC hour, so a run lands within the hour after the chosen time.

### Reliability

- Inside a run, each request retries 429 / 5xx / network errors after 1 s, 4 s, 16 s, or after the server's
  `Retry-After` (up to 60 s; longer → the run fails `rate-limited` and the next tick tries). 4xx is never retried.
  A 401 refreshes the token once and retries. A full drive (`storageQuotaExceeded`, `insufficient_space`, Graph 507)
  is `quota-exceeded`.
- Stored per account: `lastSuccessAt`, `lastFailureAt`, `lastError` (a code from `CLOUD_EXPORT_ERROR_CODES`, never a
  message), `consecutiveFailures` (failed runs), `consecutiveFailedDays` (failed local dates).
- **Notice**: on the failure that makes two consecutive failed DATES (not per retry, not per run), once per streak; a
  success re-arms it. `invalid_grant` (and `interaction_required`, `consent_required`, `invalid_client`) = the grant is
  dead: the token doc is deleted, status becomes `connected: false, attention: 'disconnected'`, notice once (the tick
  stops finding the account, so it cannot repeat).
- **Channel**: always the in-app `attention` field on `integrations/cloudExport` (the Settings screen shows it); plus a
  visible Expo push when the profile holds an `expoPushToken` (the same Expo API `announce-ota.ts` uses silently),
  in en / es-PR / pt-BR by `preferredLocale`, naming no file, folder, date or number.

## Security

- **Google Drive**: `drive.file` only (non-sensitive, on the consent screen's Data Access since 2026-12-14): Ignia sees
  only the files and folders it created. The folder path is walked by name from My Drive, created as needed.
- **Dropbox**: an app-folder app, scopes `files.content.write files.metadata.read`: Ignia reaches only
  `Apps/Ignia Export/`, and the typed folder sits inside it.
- **OneDrive scopes (delegated, least privilege)**, chosen at Connect:
  - `Files.ReadWrite.AppFolder` + `offline_access` — Ignia can reach only `Apps/<app registration name>/`. The typed
    folder is ignored. Least privilege; the location is fixed.
  - `Files.ReadWrite` + `offline_access` — needed for a user-chosen path such as `Family/Health/Gabriel/Ignia
    Exports/`. The grant reaches the whole drive (Graph has no "one folder" delegated scope); the code writes only to
    the chosen folder and deletes only ledger ids.
  - No `User.Read`: nothing reads the profile.
- **Tokens**: the refresh token exists only in `cloudExportTokens/{uid}` (top-level, server-only: no rules block, so
  the catch-all denies every client — pinned by a rules spec). Access tokens live in memory for one run. Nothing
  token-like reaches the device.
- **At rest**: stored as is under Firestore's own encryption. App-level encryption needs a key: Cloud KMS bills per key
  version and per operation, and a Secret Manager secret is a 7th active version (Ignia sits exactly at the 6-version
  free tier). **Owner's call.** The hook is `TokenCodec` in `functions/src/cloud-export/store.ts`: each doc records the
  codec that sealed it, so an envelope codec (KMS-wrapped data key, AES-GCM) drops in without a migration.
- **Logs and URLs**: log lines carry the trigger and an error code only (`cloudExport: scheduled run failed
  (network)`) — never a uid, email, path, file name, provider message or row. The only URLs built are Microsoft's,
  carrying the user's own folder path and item ids to the user's own drive (Graph, Drive v3, Dropbox API v2).
- **Callable**: signed-in callers only, always acting on their own uid. The redirect URI must be `ignia://…`; the PKCE
  verifier is shape-checked; Export now has a 2-minute cooldown and shares the run lease.
- **Disconnect** revokes the grant where the provider allows it (Google `oauth2.googleapis.com/revoke`, Dropbox
  `auth/token/revoke`), then deletes the token doc. Microsoft has no endpoint that revokes ONE app's refresh token
  (`revokeSignInSessions` signs the user out everywhere), so the user removes the app's access at
  account.live.com/consent/Manage (personal) or myapps.microsoft.com (work). Files already written stay.
- **GDPR**: `settings` joined `USER_SUBCOLLECTIONS` (erased and exported); `cloudExportTokens/{uid}` is erased with the
  account (`UID_KEYED_SERVER_DOCS` in `gdpr.ts`) and never exported (a bearer token); `private` and `integrations`
  were already covered.

## Cost

- **No new Cloud Scheduler job** (the free 3 are spent): one entry in the existing hourly dispatcher.
- **No new secret.** OneDrive and Dropbox are public clients (PKCE, no secret). Google's code redemption needs a client
  secret: the server reads Firebase Auth's own Google provider config (Identity Toolkit admin API,
  `defaultSupportedIdpConfigs/google.com`, with the function's service account; cached per instance) instead of a 7th
  Secret Manager version. Rotating that secret in the Firebase console therefore rotates this one too.
- **Drive API** enabled on the project (`drive.googleapis.com`; no charge).
- **One new Cloud Run service**, the `cloudExport` callable (connect, disconnect and export now in one function
  rather than three); no `minInstances`, so idle costs nothing.
- **Firestore reads**, while the server flag is on:
  - per hour, per connected account: 1 (token list) + 1 (settings) + 1 (run state) when not due → ~72/day;
  - per run: lease transaction (1 read, 1 write) + settings + token + profile (3) + **every document the account has
    in the 14 exported collections** (one read each) + ~3 writes (state, status, rotated token). An account with
    10,000 documents spends ~10,010 reads per run — a fifth of the 50,000/day free tier — once a day, plus once per
    Export now. The JSON twin and retention add no reads.
- Egress: one ~1–3 MB file (two with JSON) a day to the user's provider.
- The hourly dispatcher's envelope (512 MiB, 540 s) holds; the tick stops starting new runs after 360 s.

## Flags to flip

| Flag | Where | Now |
|---|---|---|
| `CLOUD_EXPORT_ENABLED` | `functions/src/cloud-export/runner.ts` | `true` since 2026-12-14 (`false`: the tick returns at once, the callable refuses) |
| `FEATURES.cloudExport` | `apps/mobile/src/lib/features.ts` | `'admin'` (owner only) since 2026-12-14; `false` hides the row and the screen |
| `public/cloudExport` | Firestore doc | `microsoftClientId`, `microsoftTenant`, `dropboxAppKey` (a missing key: that provider's Connect says "isn't set up yet") |

## Owner steps to connect OneDrive

Done 2026-12-14 (steps 1–6, from the PC with the owner signed in to the Azure portal):
- **Azure app "Ignia Export"** in the bermudezpr.com tenant, client id `a82869ef-c5c7-48e3-becd-8579a835b650`.
  - Account types: any Entra tenant + personal Microsoft accounts (`common`).
  - Public client redirect `ignia://cloud-export-return`; no secret.
  - Delegated Graph permissions: `Files.ReadWrite`, `Files.ReadWrite.AppFolder`, `offline_access`, `User.Read`.
  - Admin consent granted for bermudezpr.com. The tenant blocks user consent to unverified multitenant apps, so another
    work tenant's admin would have to consent; personal accounts consent themselves.
- **`public/cloudExport`** holds `{ microsoftClientId, microsoftTenant: "common" }`.
- **Rules and functions** are deployed, with `CLOUD_EXPORT_ENABLED = true`.
- **`FEATURES.cloudExport`** is `'admin'` (owner only), shipped by OTA.

Left for the owner, in the app: Settings → Your data & account → Scheduled cloud export → pick folder access → **Connect
OneDrive** → sign in → turn **Daily export** on → check the folder, time and keep → **Export now** to see the first file.
Set `FEATURES.cloudExport: true` (and OTA) to open it to everyone. "Allow public client flows" stays off unless the
code redemption fails with `AADSTS7000218`.

## Google Drive and Dropbox setup

Done 2026-12-14:
- **Google**: no new client. Firebase Auth's Google web client
  (`647810616435-jkiccn16plimkv9smp7ki8m90ghhocsh.apps.googleusercontent.com`) redeems the code; `drive.file` added
  under Google Auth Platform → Data Access; Audience is "In production", so no test-user list and no verification
  (a non-sensitive scope).
- **Dropbox**: app "Ignia Export" (Scoped access, App folder) in the owner's Dropbox developer console; permissions
  `files.content.write`, `files.metadata.read`; redirect URI `ignia://cloud-export-return`; its app key in
  `public/cloudExport.dropboxAppKey`. A development-status Dropbox app accepts up to 500 users; past that it needs
  Dropbox's production approval.

## Not built / out of scope
- **iCloud Drive**: no server API. It needs a native module (an iCloud Documents container entitlement, file
  coordination) and `BGTaskScheduler` to run without the app open — a new binary per platform. The fallback, if ever
  wanted, is "export at the next app open" from the device; not built.
- **The app's own export path** (`apps/mobile/src/lib/dataExport.ts` → `buildExportCsv`) still reads through
  `ledger.ts`; the server reads through `exportDataFromDocs`. Both use core's mappers, except that `ledger.ts` keeps its
  own private `toFast` / `toTemplateDraftDoc` (`instanceof Timestamp`), duplicated as duck-typed `fastFromDoc` /
  `templateDraftFromDoc` in core. Moving `buildExportCsv` onto `exportDataFromDocs` would make the two one path.
