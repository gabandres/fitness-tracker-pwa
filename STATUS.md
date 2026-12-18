# STATUS — what is true right now

**Updated:** 2026-11-20 · **Owns:** current state only. Not history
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
| **App Store (iOS)** | **1.2.11 / build 75 LIVE** since 2026-11-06 21:49Z, runtime `e6d2973e…`. 175 of 175 territories. A **1.2.12 *Prepare for Submission* draft** holds the new screenshots (§3) |
| **TestFlight** | **Not re-read since 2026-09-08.** Read the group's builds AND each build's `externalBuildState` (`asc-testflight-external.mjs`) — `VALID` + in the group ≠ installable |
| **Play** | **Production: vc 54 / 1.2.11 committed 2026-12-06, in review** (`androidpublisher` production and alpha tracks both read back 54, `completed`; carries TB-5 and `main` @ `2d28a8d1`). Until review clears, **vc 53 / 1.2.10** is what the store serves (live since 2026-11-20). The tracks API cannot tell "in review" from "live", so the store page is the read. Upload path: `play-upload-bundle.mjs`, then `play-production-release.mjs --complete --commit --vc N`; `eas submit` has exited 0 on failure three times |
| **Web `ignia.fit`** | **Shell + `/admin`** (ADR-0036). 113 prerendered pages, EN + es-PR, both store badges. Grep `public/` as well as `src/` before claiming copy is gone |
| **Cloud Functions / rules** | Deployed, project `fitness-tracker-gb-1775407101`. Last deployed 2026-12-14 (rules: `cloudExport` settings + server-only `cloudExportTokens`; functions: the `cloudExport` callable and its pass in `hourlyTasks`, redeployed with CSV schema 3 for Train round 2). Dropbox app "Ignia Export" (key in `public/cloudExport.dropboxAppKey`) created 2026-12-14. **Scheduled cloud export is ON for the owner only** (`FEATURES.cloudExport: 'admin'`; Azure app "Ignia Export", `docs/cloud-export.md`) |
| **Photo-scan** | **ON and free, both platforms** (ADR-0017), macros from the bundled USDA DB (ADR-0019). Tiering server-side only: `dailyQuota` 3/day free · 30/day paid, plus the `photo` `spendCeiling`. **A nutrition-label read is the same function (`mode: 'label'`) and spends the same scans** |
| **Food search** | Bundled USDA DB (13,272 foods) + restaurant corpus (25,126 items / 91 chains, ADR-0027). **Text search makes NO network call**; Open Food Facts serves barcode only |
| **OTA (EAS Update)** | **Three runtimes take OTAs: iOS build 75 (`e6d2973e…`), Android vc 54 (`6f26faa4…`, PINNED) and Android vc 53 (`e989353d…`, PINNED) — `ota-release.sh` publishes Android once per pinned runtime until the minimum passes vc 53.** Update-required minimum: iOS `1.2.11`, Android vc `53` (raised 2026-11-20; read from the live `app-version.json`). Every OTA comes from `main` and reaches every user who is not behind the update screen. **Newest: 2026-12-14, Train round 2: one suggested weight with the dated session it is based on (own template lineage first), the drop set named after the last cluster, L/R lifts as "2 rounds × L+R", a set keeps its first logged time (`lastEditedAt` for edits), hidden program notes, one Health workout per session, CSV schema 3 (`b89bdb1f`; iOS group `a215ce5c…`, Android vc 54 `c55a8e62…`, vc 53 `47effd03…`), after 2026-12-14, cloud export to Google Drive and Dropbox as well as OneDrive, owner only (`6e01525a…`), after 2026-12-14, Scheduled cloud export shown to the owner (`726f06a0…`), after 2026-12-14, Train audit: v2.5 tri-sets run in the spec's order (`roundAlign: 'end'`), L/R clusters ranked per side, a load already lifted cleanly is called as add-load, weekly volume by delt head, CSV schema v2 (`f9568733`; iOS group `4ba3c13d…`, Android vc 54 `df2a9bf1…`, vc 53 `7dfb34da…`), after 2026-12-14, UX round 6: the History calendar keeps 7 columns on iPhone SE, the large-text barcode scanner and session-start sheet scroll, Protein says "Today shows here tomorrow" after a first log, "Log food on N more days", es-PR "Mis alimentos" / "Marina de EE. UU." (`2432e0a2`; iOS group `e4ea9086…`, Android vc 54 `9f5fe084…`, vc 53 `dba270c6…`), after 2026-12-13, UX round 5: the weekly budget counts from the account's first day, shorter Trends/Body/Train, large-text Train, pt-BR worded date pills, Quick add "Atajos"/"Atalhos" (`96853c7e`; iOS group `467b487e…`, Android vc 54 `81f4f5e0…`, vc 53 `fe3adb89…`), after 2026-12-13, UX round 4: Trends' line starts on the account's first day, Weekly budget under the answer, progression copy names the template's load, large-text Edit entry and measurement sheet, es-PR "registro" (`dd22901b`; iOS group `ff7db1f6…`, Android vc 54 `a8ed0dc9…`, vc 53 `2561fd2e…`), after 2026-12-13, UX round 3: Trends' sleep, water and fasting collapse into one section, the iOS Add sheet opens keyboard-down, sign-up keeps the next field above the keyboard, es-PR "registrar", large-text steppers and day header (`2e23bd55`; iOS group `b022ee10…`, Android vc 54 `95eb196d…`, vc 53 `398edd57…`), after 2026-12-12, UX round 2: plan figures lead Settings, Daily targets and Advanced, the weekly budget caps a day at the plan ceiling, Trends counts today, locale numbers (pt-BR "179,8 lb"), large-text layouts, a shorter first run, "Log today's weight" on Today (`e0917d88`; iOS group `acc50589…`, Android vc 54 `0094f459…`, vc 53 `b4668bf6…`), after 2026-12-12, UX round 1: plan figures agree across History, Trends and Settings, glossary plan terms, kcal units, shorter Trends/Train/Body (`dc5feda4`; iOS group `0a81125a…`, Android vc 54 `6c5028c9…`, vc 53 `3af17923…`), after 2026-12-11, a plan calorie range reads "under floor" / "over ceiling", a past day's protein is flagged only under the plan's minimum, Today shows the 7-day average beside a plan's weekly guide, plans keep 30 notes, and the 25 kcal range slack is reverted (`a264eaa1`; iOS group `d8345949…`, Android vc 54 `8eb57ecc…`, vc 53 `2d1fcf0e…`), after 2026-12-10, a plan note's `{maintenance}` reads Today's measured maintenance (`dd4298d0`; iOS group `0c10cdc9…`, Android vc 54 `17896b25…`, vc 53 `5c7d2122…`), after 2026-12-09, the range strings' broken characters fixed (`4faf34d0`; iOS group `2592a79f…`, Android vc 54 `f43f5284…`, vc 53 `d54e1943…`), after 2026-12-09, past days keep their own target, a plan calorie range reads as a range, the recomp card needs two tapes for "gaining fat" (`8f81004d`; iOS group `04854d3d…`, Android vc 54 `2bc7e2e5…`, vc 53 `49881b36…`), after 2026-12-06, S25 round 27, twenty-second UX polish and the loop's last, final nit cleanup: mark guides break around chart labels (V26-1) and "Measured from here" sits at its line (TR-26) (`54fb5c6f`; iOS group `07346864…`, Android vc 54 `8e263df5…`, vc 53 `de60b9d7…`), after 2026-12-06, S25 round 26, twenty-first UX polish, the "Held for travel" label moves off the maintenance line (V25-1) and the week's last day says "Today ends your week" (TR-25) (`01812dba`; iOS group `89dc6379…`, Android vc 54 `7aa4291f…`, vc 53 `5a0229ed…`), after 2026-12-06, S25 round 25, twentieth UX polish, a trip's or plan's calories read only from its first day (V23-3) and a stepped protein target says when it moved (V24-1) (`09d582b0`; iOS group `1a6a1314…`, Android vc 54 `fe40ae06…`, vc 53 `9d9f10d4…`), after 2026-12-06, S25 round 24, nineteenth UX polish, Milestones shows "21 of 30 days" (MIL-1) and the fasting sheet's Save is there from the start (FAST-5) (`35153628`; iOS group `d8907abe…`, Android vc 54 `8b3fb969…`, vc 53 `e5a5ba33…`), after 2026-12-06, S25 round 23, eighteenth UX polish, an unlogged past day says "Nothing logged" (DAY-3) and Finish says a seen step goes back (TRN-45) (`bbf58d66`; iOS group `f2d903e8…`, Android vc 54 `63165b66…`, vc 53 `86ec4906…`), after 2026-12-06, S25 round 22, seventeenth UX polish, a day's share of the weekly budget capped at maintenance (TR-1c) (`cde4d1f4`; iOS group `6706f2b1…`, Android vc 54 `8af3a347…`, vc 53 `c1504107…`), after 2026-12-06, S25 round 21, sixteenth UX polish, the template editor opens at the next session's load (`ec3c5f51`; iOS group `bc468b17…`, Android vc 54 `7ceb68ab…`, vc 53 `cd674091…`), after 2026-12-06, S25 round 20, fifteenth UX polish, the day-complete question from 5 PM (`37ae5c51`; iOS group `f1f0885a…`, Android `0dcd583a…`), after 2026-12-05, S25 round 19, fourteenth UX polish and a kept Finish load holds the next session (`a9ac53ac`; iOS group `b7732408…`, Android `cccb6fd9…`), after 2026-12-05, S25 round 18, every entry form confirms from the header plus round-17 polish (`0ccf301a`; iOS group `278eefcd…`, Android `06dc82ce…`), after 2026-12-05, Write it in: a tap on the faint header Add points at Calories (`7a7eca46`; iOS group `d206f439…`, Android `27f36790…`), after 2026-12-05, S25 round 17, round-16 polish plus TalkBack fixes (`d9cfb764`; iOS group `66a758b4…`, Android `6f3dbf3d…`), after 2026-12-04, S25 round 16, two round-15 follow-ups (`2b33490c`; iOS group `4490efac…`, Android `ee0f2043…`), after 2026-12-04, S25 round 15, ten UX fixes (`632f5833`; iOS group `48db64d7…`, Android `b8f20aa4…`), after 2026-12-04, S25 round 14, vacation mode round 2 (`f47ac93b`; iOS group `caf5d82c…`, Android `762f8c39…`), after 2026-12-03, S25 round 13 with the vacation-mode fixes (`77ae0f09`; iOS group `9bfab7f3…`, Android `7485386b…`), after 2026-12-03, the home plan's estimated-meal button opens its sheet (`60f181c1`; iOS group `7ccfb2e5…`, Android `8c38edc8…`), after 2026-12-03, S25 round 12 (`f499510e`; iOS group `1259aa15…`, Android `87186d1f…`), after 2026-12-02, S25 round 11 (`809d7a3b`; iOS group `b50684d2…`, Android `a97f3b7c…`), after 2026-12-02, S25 round 10, screen-reader fixes from Apple's accessibility audit (`53adf5de`; iOS group `47354a94…`, Android `7bbdbbbc…`), after 2026-12-02, S25 round 9 (`7b9c688a`; iOS group `567a63b0…`, Android `e34f148f…`), after 2026-12-02, S25 rounds 6–8 (`77d314bc`; iOS group `42dd0559…`, Android `a0d3fe06…`: `UX_AUDIT.md` §S25, `CHANGELOG.md` 2026-12-02; seen on the iOS 27.2 simulator), after 2026-12-01, S25 round 5 (`e1252300`; iOS group `0c24b707…`, Android `ca4075c3…`), after the S25 UX rebuild (`34d28dcb`; iOS group `ec8b1a13…`, Android `c87ba176…`: `UX_AUDIT.md` §S25, `CHANGELOG.md` 2026-12-01; seen on the iOS 27.2 simulator, NOT yet on a phone), after 2026-11-26, a session records its template's version label, "v2.4" (`93020444`), after an edit of a deleted row saying so instead of erroring and HealthKit Code=100 not reported (`26e83448`, IGNIA-MOBILE-1A / -1B), after Health connect's expected-state fix (`11f10e8b`, IGNIA-MOBILE-19), after the Finish sheet's header and note (`5fe49251`) and the no-binary backlog (`43241025`: goal weight on Daily targets, template editor cards on Android, four darker light-theme colours, the keyboard bar ids, a deleted workout's old food-log row), on top of the Train card fix (`dd53fea7`) and the medication log, protein first and label scan (`f2576113`).** Android vc 52 is below the minimum and owed nothing more (its last JS: `25a93848`, tag `archive/ota/vc52-2026-11-10`). "Published" ≠ "delivered": a device applies an OTA on the launch AFTER the download, and on foreground only after 30+ min in the background. The ledger is the record and wins |
| **`app-version.json`** | **Self-driving** — served from Firestore `public/appVersion`, refreshed hourly by `hourlyTasks` and by `/admin` → System → **Sync now**. `npm run doctor` compares the live URL with both stores |

**Publishing:** OTAs for both platforms go out from the Windows PC (`winbox`,
checkout `Z:\fitness-tracker-pwa`) with `bash scripts/ota-release.sh "<what
changed>"`: tests, the fingerprint gate, the size budget, one publish per
runtime, the read-back and the ledger rows (`build-android` skill for the why).
Current artifact fingerprints: the table in `apps/mobile/AGENTS.md`.

**Builds: the build Mac, since 2026-11-22** (driven from the PC with `mac`;
`build-ios` / `build-android` skills, `Z:\machines\README.md`). Its first binary
is Android vc 54 (2026-12-06); no iOS build yet (the first checks the watchOS
platform, `build-ios` Step 1). The Windows raw-Gradle path is the fallback,
unverified since vc 45. Build 75's `.ipa` and the first
Mac's git-ignored files are in `C:\Users\gabri\build-artifacts`. Native screens
can be looked at on the build Mac's simulators and emulator (`.maestro/README.md`;
a release binary loads only PUBLISHED updates); on the PC the Android emulator
needs the Windows Hypervisor Platform, which is OFF (owner call, §3), and the
rendered check is the app in a browser (`test-mobile-web` skill).

## 2. Merged, on `main`, and not delivered everywhere

- **TB-5, Android only (`b2e202b6`):** the formSheet scrim out of TalkBack's tree, an Android build step
  (`patch-android-release.mjs` step 6). **In vc 54 (Play production + alpha, in review 2026-12-06)**, proven in its
  dex; vc 53 users do not get it until they update. Device TalkBack check on the OnePlus still owed.

**iOS regression suite: 21 of 21** (2026-09-22, simulator). It predates every
Train change since and **cannot be re-run without a Mac**
(`apps/mobile/.maestro/regression/README.md`).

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

- **New App Store screenshots** — ten frames (en-US 5, es-MX 5) sit in the
  1.2.12 draft in ASC (id `30305a82…`) and go live with the next iOS binary,
  which must be 1.2.12. What's New is empty and must be written first
  (`docs/app-store-metadata.md`, *Screenshots on file*).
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
`docs/research/retention-levers.md`. **Re-read `config/retention` before
claiming anything moved**: at ~4 activated users a week no A/B is readable,
and the denominator is signups IN WINDOW.

| # | Lever | State |
|---|---|---|
| 5 | **Verify the zero-friction triggers** | Android widget VERIFIED 2026-09-08; watch/Siri open, owner with an iPhone |
| 6 | **Guest mode (`UX_AUDIT.md` N5)** | Deferred; the verification wall came down 2026-11-19 (§S24-1). Re-measure "ever logged" before building this |
| 10 | **Ask for reminders AFTER the first log lands** | **Open, not built** — the ask is still an onboarding step (`UX_AUDIT.md` §S24-3) |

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
