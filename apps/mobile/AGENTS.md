# Expo HAS CHANGED

Read the exact versioned docs at https://docs.expo.dev/versions/v57.0.0/ before writing any code (installed SDK is `expo@^57`; keep this URL in sync with `apps/mobile/package.json`).

# Entry point is NOT `expo-router/entry`

`package.json` `main` is a custom **`index.js`** at the app root. It imports
`expo-router/entry` for its side effect (routing behaves identically) and then
registers the Android home-screen widget's task handler — which must run at
module scope, before React mounts, because Android can wake the widget when the
UI was never started. Don't "fix" `main` back to `expo-router/entry`; it
silently kills the widget on Android. See `WIDGET.md`.

# `src/app/` holds ROUTES AND NOTHING ELSE — not even tests

Expo Router builds its route tree from a Metro `require.context` over
`src/app`, and [its regex excludes only `+api` and `+html`](https://docs.expo.dev/router/reference/testing/).
Every other file there is treated as a route **and bundled into the app**. A
colocated `*.test.tsx` therefore drags `@testing-library/react-native` into the
production bundle, which requires Node's `console`, which Metro cannot resolve:

```
Unable to resolve module console from @testing-library/react-native/dist/helpers/logger.js
```

Mobile tests live in **`src/__tests__/`** (or beside a non-route module, like
`src/components/SignInMethodsCard.test.tsx`) and import the screen through the
alias — `@/app/(app)/train`, never `./train`. Query an element that sits under
`importantForAccessibility="no-hide-descendants"` (the hero's rings and legend)
with `{ includeHiddenElements: true }`: without it the query finds nothing and
the test reads as a missing element. Jest runs silent (`jest.config.js`); for one
file's console output run `npx jest <file> --silent=false`. Pure logic a test
needs lives in a plain `.ts` module beside the screen (`weekly-volume-labels.ts`):
importing a screen or sheet loads the Firebase SDK, which fails in jest with
`SyntaxError: Unexpected token 'export'` unless the test mocks it.

**A new test that touches stored data runs the real ledger over the in-memory
Firestore** (`src/test-support/memory-firestore.ts`; two `jest.mock` lines, then
`memory.seed` / `memory.read` / `memory.writes`), so it reads back what the code
wrote. An inline `jest.mock('@/lib/ledger', () => ({…}))` or a hand-written SDK
fake fails `test-fakes-ratchet.test.ts`: those counts only go down.

**After changing a hook, run `node scripts/react-compiler-report.mjs <file>`.** The compiler skips a
function silently and it then re-renders unmemoized; nothing else reports it. Known triggers: a `try/finally`,
a closure naming a binding declared further down, and a property called `.current` on anything that is not a
`useRef` (use a method). The release script holds the app-wide count.

**`tsc --noEmit` and `jest` both pass while this is broken.** They do not run
Metro. On 2026-08-06 it took two EAS builds to the *Bundle JavaScript* phase
before anything noticed — a latent break from 2026-08-05, since no EAS build
had run in between. The cheap local gate is a real bundle, and it costs
nothing:

```sh
cd apps/mobile && npx expo export --platform android --output-dir <tmp>
```

**Run that before queueing any EAS build.** (Errored builds did not consume
plan quota in that incident — measured 7/15 before and after — but they cost
the queue wait, which on the Android free tier has run to two hours.)

**Measure the export before deleting it.** Nothing else in this repo can see
bundle size — not `tsc`, not the 340 jest tests, not Maestro, not the
fingerprint gate — and it is paid by every tester on every OTA download and
every cold start:

```sh
node scripts/perf-budget.mjs --platform android --export-dir <tmp>
```

The bundle went **11,095,849 → 13,140,531 bytes (+2.0 MB, +18%)** in the single
publish that shipped the food index, and drifted another **142,341** in the day
after with nobody noticing — which is how it was found. Baselines live in
`scripts/perf-budget.json` and a breach is either a regression to find or a
growth to accept on the record (`npm run perf:budget -- --update`, and say why
in the commit message). Raising `headroomPct` to make it pass defeats the point.

# An OTA update that misses everyone looks EXACTLY like one that worked

This app uses **EAS Update**. A JS-only change ships with `eas update` and needs
no build — but delivery is gated on `runtimeVersion`, which is the
**`fingerprint` policy** (`app.json`), derived from the native dependency graph.

**If the fingerprint changed, `eas update` still succeeds.** It publishes under a
*new* runtime version that no installed binary matches, so every tester silently
stays on old code. Nothing errors. There is no warning. The only signal is that
the bug you "fixed" keeps getting reported.

## The fingerprint is a property of the MACHINE, not just the commit

**Since 2026-11-12 the Windows PC and the Mac compute the same fingerprints and
export the same bundles, so OTAs publish from the Windows PC** (checkout
`Z:\fitness-tracker-pwa`; measured against the first Mac, sold 2026-11-13).
Binaries build on the build Mac (since 2026-11-22, driven with `mac`: the
`build-ios` / `build-android` skills); the PC's Android build path is the
fallback, unverified since vc 45. A change that moves the fingerprint still
needs one per platform.

| Platform | Gate + `eas update` from | Runtime value |
|---|---|---|
| **iOS** | the Windows PC (or any Mac) | the tree hash, which equals the live `.ipa`'s (build 75 `e6d2973e…`, both machines, 2026-11-12) |
| **Android** | the Windows PC (or any Mac) | **pinned**: `runtimeVersion` in `app.json` set to the ARTIFACT value for the publish, then reverted. No tree has reproduced a Mac-built `.aab`'s hash since vc 46 |

Measured 2026-11-12 at `f4782857`: both machines give iOS `e6d2973e…` and
Android `ce716521…` with **identical `sources` arrays**, and `expo export` gives
the same JavaScript for both platforms (apart from Sentry's Debug ID, a random
UUID that differs between two runs on one Mac too) and the same 37 assets.
Three things make it so, and **each one fails silently if it goes**:

- **`patches/@expo+fingerprint+0.20.14.patch`.** `@expo/fingerprint` 0.20 matched
  the config-plugin require graph against its ignore globs with BACKSLASH paths
  on Windows, so the globs never matched and ~283 extra files (`@expo/config-plugins`,
  `xml2js`, `@bacons/xcode`…) were hashed — the "228 entries" below. Upstream
  fixed it in 0.21 (`toPosixPath`); delete the patch with the SDK bump that
  brings 0.21+. It changes nothing on macOS (`toPosixPath` is a no-op there), and
  a root `patches/` file is not hashed (the PatchPackage sourcer reads
  `apps/mobile/patches/`).
- **The Windows-only Sentry tests in `metro.config.js`.** Two of
  `@sentry/react-native`'s exclusions test the origin path for `@sentry/core` /
  `@sentry/browser`; on Windows they miss, and the bundle carried 67 server-only
  `@sentry/core` modules and the feedback wrappers. **Not a patch-package
  patch**: `node_modules/@sentry/react-native` is hashed WHOLE (it is autolinked
  and a config plugin), so patching it moved both runtimes (measured:
  `e6d2973e…` → `0920fa91…`). `metro.config.js` is not hashed.
- **The install.** `git -c core.autocrlf=false clone` (and `core.autocrlf false`
  in the checkout: the fingerprint hashes file contents), then
  `npm ci --ignore-scripts && npx patch-package && npm rebuild @firebase/util`.
  Plain `npm ci` fails on this ARM PC (`msgpackr-extract`); with
  `--ignore-scripts` alone, `@firebase/util` keeps its unbuilt `postinstall.mjs`
  and the bundle differs.

**After an Expo, `@expo/fingerprint` or Sentry upgrade, re-check parity before
the first publish**: `fingerprint:generate` for both platforms against the
artifact values, and an `expo export --no-bytecode` diffed against the last
known-good export (`docs/COMMANDS.md`). Compare the JavaScript, not the `.hbc`:
Ignia's Hermes output differs between two runs on the same Mac.

**Bare `eas update` publishes BOTH platforms in one command — always pass
`--platform`.** `.claude/hooks/guard_eas_update.py` blocks the bare form and a
missing `--environment` everywhere.

**History, superseded by the above.** From 2026-08-17 to 2026-11-12 each
platform was gated and published only on the host that built its live binary:
iOS on the Mac; Android on Windows through vc 45 and on the Mac from vc 46
(2026-09-28, [ADR-0042](../../docs/adr/0042-android-build-host-returns-to-the-mac.md)).
The sections below explain why the hashes differed; their conclusion that
parity "is not achievable" was wrong. The cause was the backslash bug above.

The rule below is why, and it still holds — only the "which machine" answer
changed. The same commit fingerprints differently on the two machines:

| Machine | commit `c3a7333a`, android | ios |
|---|---|---|
| **`ignia-mac`** | `5758fe4f…` | `6c756c19…` |
| Windows workstation | `c0b85c15…` | `781be0c8…` |

Three commit-independent causes, found by diffing the two `sources` arrays
(516 entries on Windows, 286 on the Mac):

- ~~a stale **`apps/mobile/android/`** prebuild dir exists on Windows only — it is
  gitignored, so nothing syncs or removes it, and `dir:android` is hashed;~~
  **DISPROVEN 2026-08-17 — `dir:android` is listed as a source but contributes
  NOTHING to the hash.** Measured on the Windows workstation by generating with
  the directory present and again with it moved aside: `3d3bc410…` both times,
  521 sources vs 520. Almost certainly because `android/` is wholly gitignored
  and the fingerprinter honours that. Two builds from *different* `android/`
  contents (a stale vc-10 prebuild and a fresh vc-31 one, differing in
  versionCode, AndroidManifest.xml and gradle.properties) also embedded the
  identical fingerprint. So this is not a cause of Windows/Mac divergence, and
  deleting `android/` before a gate run is a no-op. **The general rule, measured
  2026-08-17: a `dir:` source hashes only git-TRACKED content.** Confirmed a
  second way on `dir:modules/quick-add-tile/android`, which unlike `android/` is
  a tracked directory: its 299-file untracked Gradle `build/` output was moved
  aside and the hash stayed `3d3bc410…` at 521 sources. So Gradle output sitting
  inside a hashed directory cannot strand an OTA, and neither can any other
  untracked file — "is it gitignored" was the narrower version of this;
- **CRLF vs LF** in tracked files — measured 2026-08-17 and it is **exactly two
  files**, `.gitignore` and `targets/widget/expo-target.config.js`, which are
  CRLF in the Windows worktree and LF on the Mac. `.gitattributes` already says
  `* text=auto eol=lf`, and the index is LF throughout; these two simply predate
  that file and git does not re-checkout on an attribute change. **Fixing them is
  a worktree-only act — no commit — but it MOVES the Windows fingerprint**, so do
  it in the same change as an SDK bump or another native change that moves it
  anyway, never on its own;
- ~~divergent `node_modules`, which changes which config-plugin files are walked.~~
  **DISPROVEN 2026-08-17.** The two trees are not divergent. The Windows iOS
  `sources` array carries **228 entries the Mac's does not** — every one of them a
  transitive dependency of a config plugin under a *nested* `node_modules`
  (`@bacons/apple-targets/node_modules/@expo/plist/…`, `@bacons/xcode/node_modules/xmlbuilder/…`).
  **All 228 files were then confirmed present on the Mac** (`present=228
  missing=0`), with identical `@expo/fingerprint` 0.15.5, identical
  `@bacons/apple-targets` 5.0.0 and a byte-identical `package-lock.json` that
  itself prescribes those nested paths. The Mac's array contains **zero** sources
  Windows lacks. So this is not an install difference: `@expo/fingerprint` walks
  the config-plugin require graph *across* nested package boundaries on Windows
  and stops at them on macOS. Aligning Node/npm cannot converge the two hashes,
  and `npm ci` is not a fix for a mismatch.

The backslash patch above achieved cross-host parity on 2026-11-12. One hazard
remains: **an upgrade of `@expo/fingerprint`/`expo-updates` can move the hash with no
change to this repo at all** — re-read the gate against the shipped artifacts
after any such bump, not just after a code change.

**Ground truth is inside the artifact — read it, don't compute it:**

```sh
unzip -p build-<ts>.aab base/assets/fingerprint          # Android
unzip -o -q build-<ts>.ipa -d /tmp/ipax && \
  cat /tmp/ipax/Payload/*.app/EXUpdates.bundle/fingerprint   # iOS
```

`Expo.plist` only says `EXUpdatesRuntimeVersion = file:fingerprint`; the value
is in that file. Verified 2026-08-07: vc 13's `.aab` holds `5758fe4f…` and
build 25's `.ipa` holds `6c756c19…` — the Mac's numbers, not this machine's.

**This already cost three updates.** Every OTA published on 2026-08-07 before
22:00 went out under `c0b85c15…`/`781be0c8…` (confirmed with
`eas update:list`), which is the *Windows* fingerprint and matches neither
verified binary. The "fleet split across two runtime versions" written up that
day was largely this artifact: one machine's number was being compared against
another machine's. The 22:00 update is the first one published from the Mac and
the first that provably matches a shipped binary.

So the gate before every publish runs on the machine that will publish — the
Windows PC since 2026-11-12, in Git Bash (`C:\Program Files\Git\bin\bash.exe`;
the `bash` on PATH is WSL's):

```sh
cd /z/fitness-tracker-pwa && git pull --ff-only
cd apps/mobile && npx expo-updates fingerprint:generate --platform ios
npx expo-updates fingerprint:generate --platform android
```

Compare the `hash` against the fingerprint read out of the binary testers are
running. **Same → the update lands. Different → it reaches nobody and you need a
build.** `node_modules` is NOT an input (blamed twice, disproven 2026-08-17 —
see "What does NOT move it" below); the repo-state cause that IS real is CRLF
vs LF, end of this file. Run the gate on a clean `npm ci` tree anyway.

~~**Generate it AFTER `expo prebuild`, or it does not match the artifact.**~~
**WITHDRAWN the same day — this rule was a misreading.** It was inferred from one
observation: with a stale `android/` on disk the CLI returned `5621a4fa…`, and
after a prebuild it returned `d8741525…`, matching the AAB. Prebuild was the
visible act in between, so it got the blame.

The vc 33 build then measured the gate **before and after `expo prebuild` and got
`c1c010ac…` both times.** Prebuild does not move the hash. What moved it in the
original observation was `apps/mobile/.gitignore` flipping between CRLF and LF —
see the line-endings section at the end of this file, which reproduces both values
on demand by touching nothing else.

Keep the underlying habit for a better reason: **read the fingerprint out of the
artifact, never compute it.** A computed hash can disagree with a shipped binary
for reasons that leave `git status` clean, and the artifact is the only value
that cannot.

**Current fingerprints — one row per binary that takes OTAs (iOS: the live
build; Android: every vc at or above the update-required minimum, each its own
pinned publish in `scripts/ota-release.sh`). A new binary REPLACES its
platform's row, except an Android vc whose predecessor is still at or above the
minimum: then both stay until the minimum passes the older one, and its row
leaves here and the script together.** Every OTA and build since 2026-08, with its group
id, commit, evidence and post-mortem, is the ledger in
`docs/fingerprint-ledger.md` (newest first) — **append there.** This table is
the value other files mean by "the fingerprint read out of the shipped
artifact"; which version is *live* is `STATUS.md`'s question.

| Platform | Binary | Runtime fingerprint | Read from |
|---|---|---|---|
| Android | vc 55 / 1.2.12 (in Play review from 2026-12-18) | `8a3752ae506e1a47e5d25e4392b5145dfc9e1ab2` | the `.aab` |
| Android | vc 54 / 1.2.11 | `6f26faa42da537b52e03e25b3458e6a257b0b7a8` | the `.aab` |
| Android | vc 53 / 1.2.10 (the update-required minimum; OTAs until it is raised) | `e989353d992e38a829ca883290f99d5ad08d4479` | the `.aab` |
| iOS | build 76 / 1.2.12 (in App Review from 2026-12-18; build 75 `e6d2973e…` is live until it clears and takes no more OTAs: the tree moved with the 1.2.12 bump) | `240e18e0751f31152409b15c24b97abe5512fdf6` | the `.ipa` |

Which OTA is newest on which runtime is the ledger's top rows, not this
section. **Only a value read
from the artifact is evidence** — a build log, a locally generated hash, or an
old Windows-computed number is not.

**What MOVES the fingerprint (⇒ a build per platform):**

- Any dependency with native code; an Expo SDK bump.
- `app.json`, hashed **as a whole** — an iOS-only key moved the Android hash and
  an Android-only permission moved the iOS hash, off the public binary each
  time. **Generate BOTH platforms after any `app.json` edit.** Same for the
  `plugins` array, `./plugins/*` included. (history: fingerprint-ledger.md,
  "hashed as a WHOLE")
- The `version` field in `app.json` — a version bump shuts both channels until a
  new binary per platform exists. (history: "version bump moved BOTH")
- `eas.json`, even a `submit` profile. Do not edit it between a build and its
  OTAs. (history: "`eas.json` is hashed too")
- **The `scripts` block of `apps/mobile/package.json`.** Changing `"test":
  "jest"` to `"jest --silent"` moved iOS off build 75's `e6d2973e…` to
  `8304646b…` (2026-11-20, reverted before any publish). A script change waits
  for the next binary; tool settings go in the tool's config file
  (`jest.config.js` is not hashed).
- `modules/*/ios` — an Expo Module is a `dir:` source; one Swift line there
  moves the runtime. (history: "`modules/*/ios` IS hashed")
- **`plugins/withGradleJvmArgs.js` is FROZEN** — it is a config plugin, so any
  byte of it, *including a comment*, moves both platforms. Its docstring is
  stale on purpose. (Moved here from `STATUS.md` 2026-10-16.)
- **Android-only permissions never go in `app.json`.** They go in step 4b of
  `patch-android-release.mjs` (writes the gitignored manifest; `dir:` sources
  hash only tracked files). `scripts/native-expectations.json`
  `requiredPermissions` + `verify-mobile-artifact.mjs` are the only check that
  the permission actually shipped. (history: "Android-only permissions")

**What does NOT move it:** `.ts`/`.tsx`/`.js`, UI, styles, i18n, Metro assets
(⇒ OTA). Also NOT the `android/` prebuild dir and NOT `node_modules` — both were
blamed and disproven; the only repo-state cause ever found is CRLF-vs-LF (end of
this file). (history: "2026-08-09: the gate was run")

**Swift/Kotlin under `targets/` does NOT move it, and that INVERTS the gate.**
An unchanged hash reads as "ship it OTA", but the OTA carries no native code and
fixes nothing while reporting success. The gate answers "will an OTA reach these
binaries", never "is an OTA sufficient" — a change under `targets/` or
`modules/` needs a build no matter what the hash says. (history: "inverts the
gate")

**Build numbers:**

- A build log's `Incrementing versionCode` / `Version code: N` line is the remote
  counter, not the artifact. Read vc from the `.aab` or from Play's `bundles`
  sha256. (history: "versionCode line is not evidence")
- `autoIncrement` burns a number per **attempt** — vc 14–17 and iOS builds 26,
  42, 43 do not exist. Gaps are normal. (history: "do not exist")
- **The EAS cloud worker is a third machine with a third fingerprint.** A cloud
  artifact lands on a runtime no installed binary matches. Build locally: iOS on
  the build Mac (needs the watchOS platform — the scheme embeds `IgniaWatch.app`,
  `DEV_ENVIRONMENT.md` §3.10); Android by raw Gradle + `patch-android-release.mjs` on a Mac (vc 46–53
  the first Mac, vc 54 the build Mac) or on Windows (vc 31–45, unverified since).

**Delivery:**

- `eas submit -p android` is 0-for-2 on bundles over 60 MB (Play's edit expires
  mid-upload). Use `scripts/play-upload-bundle.mjs … --track alpha --commit`,
  THEN `play-production-release.mjs --complete --commit --vc N` — the promoter
  404s if run before the upload. (history: "0-for-2")
- iOS `eas submit` works; altool is the fallback. **A build of a RELEASED version
  can never enter external TestFlight** — only the newest unreleased version's
  build can. (history: "closed for beta review")
- "Published" ≠ "delivered": `npx eas update:list --branch production --limit 3`
  prints the runtime version it went out under. Devices apply an update on the
  **next** launch. Undo a bad one with `eas update:roll-back-to-embedded`.

**iOS native traps (each cost a build):**

- App Shortcut parameters must be **optional**; one required parameter silently
  invalidates the whole `AppShortcutsProvider` — no warning, `Metadata.appintents`
  still extracts, Siri answers "I can't help with that". (history: "App
  Shortcut")
- Swift block comments **nest**: a `_shared/` + `*` glob inside `/** */` is an
  `unterminated '/*' comment` reported at the file's last brace, cascading into
  `cannot find <Type> in scope` everywhere. Write such globs in `//` comments.
  (history: "block comments NEST")

See the `build-android` skill for the full decision.

# Telling users an update exists — two mechanisms, one banner

`UpdateBanner` on Today is the only surface that tells a user their app is
stale. It covers both mechanisms, and they fail in opposite ways:

| Case | Source of truth | What the user does |
|---|---|---|
| **OTA** (JS only) | `expo-updates` — bundle already downloaded | one tap, reloads in place |
| **Binary** (native) | `public/app-version.json` on the hosting site | leaves for the store |

The OTA half is self-maintaining: `expo-updates` knows a bundle is pending and
the banner clears itself when tapped.

**The binary half cannot maintain itself, and that is its whole risk.** If
`latestVersionCode` lags what Play ships there is no error, no warning, and no
visible difference from a working feature: every install just keeps believing it
is current. Two things cover it, and neither is your memory:

```sh
node scripts/app-version-sync.mjs           # derive it from the live Play tracks
node scripts/app-version-sync.mjs --check    # report drift, change nothing
```

`npm run doctor` runs the `--check` path (*app-version.json matches what Play
ships*) and **fails** on drift, naming the fix. Never hand-edit the number —
`androidpublisher` is the authority, the same one the signing-cert check uses.
Deploying is still a separate act: `firebase deploy --only hosting`, or the
corrected file reaches nobody.

`ios.latestBuild` is `0`, which disables the iOS prompt on purpose. TestFlight
builds run ahead of the App Store, so pointing a store user at a build they
cannot install is worse than saying nothing. Set it to the **live App Store
build** — never the TestFlight one — if the iOS prompt is ever wanted.

# Which runtimes get an OTA

Every runtime still in users' hands is one more publish per OTA, one more
fingerprint gate and one more chance of shipping JS a binary cannot run. The
"update required" minimum is how the list is kept short.

**Publish a JS fix to exactly these runtimes, per platform:**

1. **the runtime of the binary that is LIVE in the public store** (Play
   production / App Store), and
2. **the newest TestFlight / Play-alpha binary's runtime, if it is newer** than
   (1).

Nothing older. A runtime below the minimum is not owed an OTA: its users are
already behind the full-screen update screen.

**Retiring older runtimes = raising the minimum.** `/admin` → Overview →
System → *Update required* sets `android.minVersionCode` (a versionCode) or
`ios.minVersion` (a marketing version) in Firestore `public/appVersion`, served
in `/app-version.json`. A binary below it shows `UpdateRequiredScreen`
(`src/lib/update-required.ts`) over everything, sign-in included, with one
action: the store listing. Unset = no gate.

- **Before raising, the minimum's binary must be LIVE in the store** — not
  uploaded, not in review, not alpha-only. A minimum above the live build sends
  every user to a store page that cannot give them what the gate demands.
  `adminSetMinAppVersion` refuses it (Android checks `productionVersionCode`,
  the newest **completed** production release — a staged `--fraction` rollout
  or a halted release does not count, and neither does the alpha
  `latestVersionCode`; iOS checks the iTunes-lookup version), and refuses when
  the live version is unknown. Run "Sync now" first after a release.
  **What the server cannot see:** Play exposes no review status, so a
  `--complete` release still in review reads as live — check the Play listing
  shows the build before raising the Android minimum. And a user whose OS is
  below the new binary's minimum OS / `minSdkVersion` cannot install it at all:
  never raise the minimum past a release that raised the OS floor.
- **To undo a wrong minimum fast:** Clear it. Devices see it within the CDN
  window below (plus up to 5 min of device HTTP cache); a gated device
  re-checks on every foreground, so the user only has to reopen the app.
- Raise it once the new binary is live, so OTAs stop being owed to the runtimes
  below it. Raising it does not move any fingerprint and needs no build.
- The client never blocks on a guess: no manifest and no cached minimum →
  no gate; Expo Go / `__DEV__` / an unreadable build number → no gate. A
  previously fetched minimum is cached and holds offline. Clearing the minimum
  reaches every device on its next online launch or foreground.
- `/app-version.json` is CDN-cached (`s-maxage=3600`), so a change can take up
  to an hour to reach devices.
- The gate is pure JS, so it reaches a runtime only through a binary or an OTA
  that carries it. A runtime that never ran that JS ignores the minimum and
  cannot be retired this way — it still only gets the dismissible store banner.

# This app is in production

Treat every change here as a production change: this app is on the iOS App Store.

**Do not read a version number out of `app.json` — it is not evidence of what
shipped.** Which version is live, which build backs it, and what is merged but
not yet in any binary all live in **`STATUS.md`**, which carries the command to
re-check each one. Nothing in this folder should restate them; a second copy is
how "planned" and "shipped" became indistinguishable here before.

## A hashed file's LINE ENDINGS can move the fingerprint with no commit at all

**Measured 2026-08-17, and it stranded a shipped binary.** `apps/mobile/.gitignore`
is a `file:` fingerprint source *and* one of the two files this repo checks out as
CRLF on Windows. vc 32 was built while it was CRLF, so the `.aab` embeds
`d8741525…`. A later `git commit` normalized it to LF — `.gitattributes` says
`* text=auto eol=lf`, and git had been warning *"CRLF will be replaced by LF the
next time Git touches it"* — and the Android fingerprint moved to `0c82dbc1…`.

Proven by flipping only that file's line endings back and forth:

| `apps/mobile/.gitignore` | android fingerprint |
|---|---|
| CRLF (48 lines) | `d8741525…` — what vc 32 ships |
| LF (55 lines) | `0c82dbc1…` — the normalized, correct tree |

Everything else was ruled out first by measurement: the JS change itself (stash
in/out, identical hash), root `engines`, the `android/` prebuild dir, and the 39
Gradle output directories the build writes inside `node_modules/*/android`. Even
checking out the exact build commit `c75352ef` gave `0c82dbc1…`, which is what
proves the drift is worktree state and not repo content.

**Three consequences.**

1. **`git status` stays clean through this.** Nothing signals the drift — the
   index was always LF; only the worktree changed. A gate run days after a build
   can silently disagree with the binary for no reason a diff will show.
2. **vc 32 is an ORPHAN runtime.** Its hash is only reproducible from a CRLF
   worktree, which is a state `.gitattributes` actively removes. **No OTA from a
   correct tree can ever reach vc 32** — do not try to recreate the CRLF to
   publish one; the next git operation undoes it. It needs a replacement build.
3. **iOS is unaffected.** Build 57 was produced on `ignia-mac`, where the checkout
   is LF already, so its `25e953e9…` was computed from the same normalized state
   the tree is in now.

The durable fix is that the worktree now matches the index. Re-normalizing is a
one-time event; once every hashed file is LF the class is closed. If a
fingerprint ever fails to match for no visible reason, **check line endings on
`.gitignore` and `targets/widget/expo-target.config.js` before anything else.**
