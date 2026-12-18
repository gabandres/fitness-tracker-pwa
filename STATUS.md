# STATUS — what is true right now

**Updated:** 2026-12-18 · **Owns:** current state only. Not history
(`CHANGELOG.md`), rationale (`docs/adr/`), vocabulary (`CONTEXT.md`), commands
(`docs/COMMANDS.md`), build tooling (`docs/build-infrastructure.md`) or
fingerprints (`apps/mobile/AGENTS.md`, `apps/mobile/docs/fingerprint-ledger.md`).

If a statement here conflicts with any other file in this repo, **this file
wins** — or the other file is stale and should be deleted.

**Budget: 200 lines and 35 KB; `npm run doctor` fails past either.** When
something ships, its entry is *deleted* and the outcome goes to `CHANGELOG.md`.
A row that would break the budget means something above has already shipped.

## 1. Live right now

Read from the APIs, never edited from memory (`docs/COMMANDS.md`);
`node scripts/app-version-sync.mjs --check` reads both stores (last run 2026-11-19).

| Surface | State |
|---|---|
| **App Store (iOS)** | **1.2.12 / build 76 LIVE** (`READY_FOR_SALE`, read 2026-12-18 20:50Z; submitted 05:09Z the same day, AFTER_APPROVAL), runtime `240e18e0…`. 174 territories: China mainland removed 2026-12-18 (Apple's 2027-01-31 security-assessment + AIGC filing rules). Before it: 1.2.11 / build 75 (`e6d2973e…`). **Next version 1.2.13 created 2026-12-18 (`d736f772…`, `PREPARE_FOR_SUBMISSION`, AFTER_APPROVAL, no build yet)**: it holds the 2026-12-18 screenshots and the age rating with "Health or Wellness Topics" = Yes (editable appInfo `94e39ee6…`; the live appInfo refuses edits, 409). Both reach the store only with the next iOS binary |
| **TestFlight** | **Not re-read since 2026-09-08.** Read the group's builds AND each build's `externalBuildState` (`asc-testflight-external.mjs`) — `VALID` + in the group ≠ installable |
| **Play** | **Production + alpha: vc 55 / 1.2.12 committed 2026-12-18, in review** (`play-production-release.mjs --complete --commit --vc 55`, 158 countries, alpha reads back 55). Before it: vc 54 / 1.2.11 (committed 2026-12-06, carries TB-5) and vc 53 / 1.2.10. The tracks API cannot tell "in review" from "live", so the store page is the read. Upload path: `play-upload-bundle.mjs`, then `play-production-release.mjs --complete --commit --vc N`; `eas submit` has exited 0 on failure three times |
| **Web `ignia.fit`** | **Shell + `/admin`** (ADR-0036). 113 prerendered pages, EN + es-PR, both store badges. Grep `public/` as well as `src/` before claiming copy is gone |
| **Cloud Functions / rules** | Deployed, project `fitness-tracker-gb-1775407101`. Last deployed 2026-12-18: `hourlyTasks` (retention levers 1 and 6: classic D1/D7/D30, first-week days and two-day activation in `config/retention`, frozen facts in `config/retentionEarly`; the `freshStart` email to lapsed activated users on a Monday or the 1st) and hosting (`/admin` shows them). Rules last 2026-12-14 (`cloudExport`). Dropbox app "Ignia Export" (key in `public/cloudExport.dropboxAppKey`). **Scheduled cloud export is ON for the owner only** (`FEATURES.cloudExport: 'admin'`; `docs/cloud-export.md`) |
| **Photo-scan** | **ON and free, both platforms** (ADR-0017), macros from the bundled USDA DB (ADR-0019). Tiering server-side only: `dailyQuota` 3/day free · 30/day paid, plus the `photo` `spendCeiling`. **A nutrition-label read is the same function (`mode: 'label'`) and spends the same scans** |
| **Food search** | Bundled USDA DB (13,272 foods) + restaurant corpus (25,126 items / 91 chains, ADR-0027). **Text search makes NO network call**; Open Food Facts serves barcode only |
| **OTA (EAS Update)** | **`ota-release.sh` publishes to iOS build 76 (`240e18e0…`) and Android vc 55 (`8a3752ae…`, PINNED): both live, both the update-required minimum since 2026-12-18 (iOS `1.2.12`, Android vc `55`; older binaries show "Update required").** **iOS build 75 takes no more OTAs**: the 1.2.12 bump moved the tree, so its users get new JS only by updating to 1.2.12. Update-required minimum: iOS `1.2.11`, Android vc `53` (read from the live `app-version.json`); raise them (owner, /admin → Overview → System → Update required): iOS to `1.2.12` now that it is live, Android to vc `55` once the Play listing shows 1.2.12. Every OTA comes from `main`. **Newest: 2026-12-18, the UX round 7 High + Medium fixes (`d26a4674`): iOS build 76 `3aaa6e45…`, Android vc 55 `44ee148d…`, vc 54 `edc263cc…`, vc 53 `93004263…`.** Earlier publishes: the ledger (`apps/mobile/docs/fingerprint-ledger.md`) and `CHANGELOG.md`. "Published" ≠ "delivered": a device applies an OTA on the launch AFTER the download, and on foreground only after 30+ min in the background. The ledger is the record and wins |
| **`app-version.json`** | **Self-driving** — served from Firestore `public/appVersion`, refreshed hourly by `hourlyTasks` and by `/admin` → System → **Sync now**. `npm run doctor` compares the live URL with both stores |

**Publishing:** OTAs for both platforms go out from the Windows PC (`winbox`,
checkout `Z:\fitness-tracker-pwa`) with `bash scripts/ota-release.sh "<what
changed>"`: tests, the fingerprint gate, the size budget, one publish per
runtime, the read-back and the ledger rows (`build-android` skill for the why).
Current artifact fingerprints: the table in `apps/mobile/AGENTS.md`.

**Builds: the build Mac, since 2026-11-22** (driven from the PC with `mac`;
`build-ios` / `build-android` skills, `Z:\machines\README.md`). Its first binary
is Android vc 54 (2026-12-06); its first iOS binary is build 76 (2026-12-18,
Xcode 27C47, watchOS 27.3 SDK present, fastlane from brew). The Windows raw-Gradle path is the fallback,
unverified since vc 45. Build 76's `.ipa` and vc 55's `.aab` are in the Mac's `~/build-artifacts`. Build 75's `.ipa` and the first
Mac's git-ignored files are in `C:\Users\gabri\build-artifacts`. Native screens
can be looked at on the build Mac's simulators and emulator (`.maestro/README.md`;
a release binary loads only PUBLISHED updates); on the PC the Android emulator
needs the Windows Hypervisor Platform, which is OFF (owner call, §3), and the
rendered check is the app in a browser (`test-mobile-web` skill).

## 2. Merged, on `main`, and not delivered everywhere

- **TB-5, Android only (`b2e202b6`, `patch-android-release.mjs` step 6):** in vc 54 and vc 55, not vc 53. Device TalkBack check on the OnePlus still owed.
- **1.2.12 (iOS build 76 live 2026-12-18; Android vc 55 still in Play review):** the retention JS embedded, so a fresh install's first session gets the reminder ask; also fixes IGNIA-MOBILE-13 in the embedded bundle.
- **Day-14 "maintenance is measured" card + Monday "Last week" card (`709bc77e`):** OTA'd 2026-12-18 to build 76 and vc 53–55; iOS build 75 users get it only by updating to 1.2.12.

**iOS regression suite: 21 of 21** (2026-09-22, simulator), older than every Train change since; re-run on the build Mac (`apps/mobile/.maestro/regression/README.md`).

## 3. Open work, and what each is blocked on

### UX + competitive audit, 2026-11-19 — all OTA

Verdict: **the feature set is at or past parity; what is missing is activation
and legibility** (≈ 77 against the 92 rules of
`docs/research/app-ux-standards.md`; findings in `UX_AUDIT.md` §S24). The
audit's batches and their follow-ups, through protein-first mode, shipped
2026-11-19 / 20 on build 75 + vc 53 (`CHANGELOG.md`). All but the first were
checked rendered in a browser only: safe areas, the keyboard, native menus and
both screen readers are unseen.

**Open, in order:** exercise stills, blocked on a licence the owner would have
to accept (S24-18); the portrait lock, which waits for a binary (S24-28).
**Re-measure activation** with `npx jiti scripts/activation-reading.mts` once
there are signups to read: one since 2026-11-19 as of 11/21.
**Seen on the OnePlus 8T, 2026-11-20 / 21 (vc 53 from Play, throwaway accounts):**
the medication log end to end (add, the Today card, the reminder firing —
about 14 minutes after the hour, Android's inexact alarm — one-tap log, sign-out
removing the log and its reminders), protein first on the hero, on Trends and
on the Android widget, the label scan up to "couldn't read a label" (the lens
was covered), a workout started, logged and finished, and a workout completed
from the server leaving the phone in seconds. **Still unseen:** a real label
in front of the lens, and all of it on iOS.

### Blocked on a Mac

- **App Store screenshots: the 2026-12-18 re-shoot is on 1.2.13, not live.** Uploaded 2026-12-18 to 1.2.13's en-US and es-MX 6.9" sets (5 each, COMPLETE, 1320×2868, new order; the copied 11-08 frames deleted; watch sets untouched). Live 1.2.12 keeps the 11-08 set until the next iOS binary ships as 1.2.13. Play en-US has them since 2026-12-18; frame 01 was recomposited that day from the caption-fix retake and replaced on Play the same evening (edit 16967010908022058498, 5 shots, order read back).
- **Background steps** — the HealthKit plugin's AppDelegate hook does not match
  Expo 57's multi-line `didFinishLaunching`, so observers register from
  `index.js` → `steps-background.ts` a second or two into each launch. If
  deliveries stop, the fix is a config plugin (native).
- **S23-8** lock-screen Done set / Android promoted Live Update, Apple Watch
  logging, a share extension, exercise video (`expo-video` is not in the binary).

### Device QA owed (owner's phone; no simulator exists now)

- **1.2.11:** steps update with Ignia closed for an hour or more (Settings →
  Connected apps says "update in the background").
- **1.2.10 changes, live in 1.2.11 / vc 53:** Sentry init and tracing, Reanimated
  sheets, keyboard handling; a real iPhone Duo in the partly-folded pose.
- **Train, simulator/jest only so far:** progression rules (ADR-0044),
  supersets + Program v2/v2.1, pause / resume, the kg / unit work, the workout
  timer, everything in the 2026-11-17 and 2026-11-19 OTAs; lock-screen Done set
  on an iPhone and the OnePlus 8T; the VoiceOver / TalkBack pass (S23-9).
- **`ExerciseLibrarySheet` needs one real finger on an iPhone** — rows were
  dead inside the JS sheet's `Modal` (2026-09-17), revived as a native sheet
  2026-10-04, proven only by a Maestro tap. Fallback: the home screen's rows.
- **Hosts:** the OnePlus 8T (serial `49bae1ea`, on `winbox` by adb) holds **vc 53
  installed by the Play Store** since 2026-11-20, so Play updates it and OTAs
  land. Drive it with `apps/mobile/scripts/phone.py` (`docs/COMMANDS.md`). Other
  projects use the same phone: check what is in the foreground first. The
  Maestro suite WRITES: `apps/mobile/.maestro/regression/README.md`.

### Bugs known and not fixed

- **Predictive back is OFF on Android** despite `predictiveBackGestureEnabled:
  true` in `app.json` (`patch-android-release.mjs` step 4e; with it on, back
  from History backgrounded the app). Leave `app.json` alone until the next
  binary of BOTH platforms.
- Open JS items from the Train audit: `UX_AUDIT.md` §S23.

### Owner calls

- **Enable the Windows Hypervisor Platform + reboot** so the Android emulator
  can run: `Enable-WindowsOptionalFeature -Online -FeatureName
  HypervisorPlatform -All` in an elevated PowerShell.
- **Travel mode for everyone?** Decide once maintenance leaves "Rebuilding
  n/14" (14 complete days home after 2026-11-18): `FEATURES.travelMode`.
- **`FEATURES.maintenanceDisplay`** (7-day mean + 95% range on the hero) is
  `'admin'`; rollout waits on the owner, because the range can read wide (one
  account: 1,775..3,242).
- **Program v2.1 (2026-10-15):** Seated DB Shoulder Press 70 → 80 per the spec
  (the engine had called 72.5); Leg Curls at 100 while the saved stack is
  70/80/90; the three v2 drafts still hold pre-v2.1 copies.
- **Coach on `GEMINI_MODEL` (flash-lite)** since 2026-10-15 — confirm quality.
  Check `emailRateLimits/pw_ip_*` differ per caller.
- **S23-13:** red on status surfaces ("WORKOUT IN PROGRESS"); "Next up" picks
  never-done templates first.

### Small and open

- **Age rating:** "Health or Wellness Topics" = Yes was set 2026-12-18 on 1.2.13's appInfo (rides the next binary); "Location Sharing" + "Dating" answered No earlier (Apple's 2027-01-15 deadline). Update-required minimums raised 2026-12-18 (iOS `1.2.12`, Android vc `55`).
- Flip `ACCEPT_LEGACY_PROMPT_SHAPE` to `false` (`functions/src/ai-prompt-input.ts`
  + spec) once `legacyPromptShape` stops appearing in the functions logs.
- Health nutrition samples exported before 2026-10-15 carry no Ignia id;
  undo/edit of those older entries cannot reach Health.

### Retention — the standing focus (owner's call, 2026-09-02)

**The daily habit is the problem now, not the first log.**
`config/retention` re-read 2026-12-17 (120-day window, `insufficientSample:
true`): 83 signups → 42 ever logged (51%, was 33% on 09-16) → **31 activated
(37%)**; `timeToFirstLog` median **5 m 15 s** (was 34 m); activated retained
past D1 / D7 / D30 **61% / 22% / 9%** (unbounded: last log ≥ N days after
signup); **0.16 logs per activated user per day**; `secsPerLog` 41.2 s;
reminders on for **5 of 31 activated**. Levers and evidence:
`docs/research/retention-levers.md`. **Its levers 1–9 all shipped 2026-12-18** (server 1, 2, 6 deployed; mobile 3–5, 7–9
by OTA and in 1.2.12 / vc 55; lever 3 is this table's old lever 10, the reminder ask after the first log). Lever 2, the
"what made you stop?" email, went to 27 (en 26, es-PR 1); replies reach support@ignia.fit. **Next: read the replies,
then re-read `config/retention` in January** (the doc's §5 says what counts as moved). **Re-read `config/retention` before
claiming anything moved**: at ~4 activated users a week no A/B is readable,
and the denominator is signups IN WINDOW.

| # | Lever | State |
|---|---|---|
| 5 | **Verify the zero-friction triggers** | Android widget VERIFIED 2026-09-08; watch/Siri open, owner with an iPhone |
| 6 | **Guest mode (`UX_AUDIT.md` N5)** | Deferred; the verification wall came down 2026-11-19 (§S24-1). Re-measure "ever logged" before building this |

| Work | Blocked on |
|---|---|
| **Photo scan — `measured` never seen on a device** | **Owner, with a phone and a real scale under the plate.** Seams: `spendCeiling` counts IMAGES (solvency), `dailyQuota` counts SCANS (fairness); `measured` drops if `clampGrams` altered the number. **Owner call:** should a matched repeat land on an editable draft instead of logging straight to Today? |
| **Photo-scan validation gate** | 30–50 real photos, judging the **item list and portions**, never the macros — `scripts/validate-photo-itemiser.mjs` (ADR-0015 §2) |
| **Oura — a cardio record via Oura never observed** | The ring's owner recording a walk/run/cycle. **Seam:** an imported `kcal` never reaches a target (ADR-0024 decision 4) |
| **Android widget — two checks left** | Midnight blanking (ColorOS refuses a clock change from adb) and the es-PR wording. Flows: `.maestro/capture/widget-*.yaml` |
| **Watch complication + Siri quick-add** | **UNVERIFIED on hardware.** A WidgetKit complication cannot be woken (ADR-0023) — what ships is an hourly pull. Read *Settings → Apple Watch* on a device before writing more code |
| **Website indexing** | **Wait and re-measure** (`node scripts/gsc.mjs inspect`). Router/SSR migration DEFERRED. Tables: `docs/seo-status.md` |
| **MenuStat permission — sent 2026-08-24, no reply** | **Owner, awaiting NYC DOHMH.** Licence risk in `docs/research/restaurant-foods-menustat.md`. Replies land in the `bermudezpr.com` M365 tenant |

## 4. Decided and deliberately not happening

Do not re-propose these without new information; the reasoning is in the linked ADR or note.

- **Pro tier / subscriptions** — v1 is free; `PRO_ENABLED = false` on mobile. **Stripe is GONE** (2026-08-31); a paid tier would be Apple/Google IAP only. (ADR-0015)
- **Watch app reading Firestore directly** — there is no watchOS Firestore client. (`docs/research/watch-complication-transport.md`)
- **Real-time push to a WidgetKit complication** — Apple-side, FB12926788. (ADR-0023)
- **Activity feeding measured-mode TDEE** — would double-count. Formula mode only.
- **Shared subscription cache in mobile** — per-hook subscriptions are intentional. (ADR-0016)
- **A 4th scheduled Cloud Function** — Cloud Scheduler's free 3 jobs are spent; fold into `hourly-tasks.ts`.
- **A Strava integration** — its June 2026 API Agreement forbids AI/ML use of API data. (`docs/research/connected-apps-candidates.md`)
- **A fourth connected-apps provider** — Withings only, and iOS already aggregates it.
- **Social feed / challenges / leaderboards** — needs a server and moderation, and contradicts "calm". (`UX_AUDIT.md` N8; re-confirmed against Hevy's gym leaderboards 2026-11-19)
- **A paid or generative-AI program builder** — a rule-based picker is the shape if one ships (`UX_AUDIT.md` §S24-13).
- **A Google Group for the Play tester list** — reCAPTCHA on every member-add, no public API.
- **Deleting the website** — Apple needs the privacy URL, Play the delete-account URL, plus the Oura redirect, `app-version.json`, `/admin`. (ADR-0036)
- **A web logging surface** — retired on ADR-0022's own measurement (2.9% of active days). (ADR-0036)
- **Transferring `bermudezsystems.com` off Northwest** — owner's call 2026-09-05. **Revisit when the LLC has income.**

## 5. App Store submission — standing rules

`docs/app-store-metadata.md` §"Standing submission rules": read them before every submit
(demo account, review notes, unverified features, `supportsTablet`, frozen builds, Play's review-restart).
