---
name: build-android
description: Ship an Android change — decide between an over-the-air EAS Update (free, instant, no build) and a real build, run the fingerprint gate that decides whether an OTA can land, and submit to the Play alpha track. Use for "ship this to Android", "cut an Android build", "push a fix to testers", or any mobile fix headed for Play. OTAs for both platforms publish from the Windows PC (`Z:\fitness-tracker-pwa`), Android with `runtimeVersion` pinned to the artifact value. Release builds run on the build Mac, driven from the PC with `mac` (ADR-0042); the Windows raw-Gradle path (vc 31-45) is the fallback while the Mac is away, unverified since vc 45. iOS is the `build-ios` skill. After ANY Gradle build, restore the masked-view manifest before an iOS gate or build (Step 3b).
---

# Ship an Android change

**OTAs publish from the Windows PC since 2026-11-12** (checkout
`Z:\fitness-tracker-pwa`). It computes the Mac's fingerprints and exports the
Mac's bundles exactly (`apps/mobile/AGENTS.md`).

**Builds (Step 3 on) run on the build Mac** at zero EAS quota, sent from the PC
with `mac` (`mac sync`, `mac run '<cmd>'`, `mac bg <name> '<cmd>'` + `mac wait
<name>`; the machine and the rules for using it: `Z:\machines\README.md`).
vc 46–53 were built on the first Mac (sold 2026-11-13); the build Mac came
2026-11-22 and built vc 54 (2026-12-06, the Step 3 raw-Gradle route, 5m 19s). Android once built on this Windows PC (vc 31–45, raw Gradle): the
fallback while the Mac is away, not re-verified since, and Gradle there takes
most of the PC's memory.

`REFERENCE.md` in this directory holds the evidence behind every rule below — the
measurement, the incident, the wrong conclusion it replaced. **Read it when a rule
looks arbitrary, when a failure is not covered here, or before re-proposing
anything.** Do not re-derive; it has all been measured once already.

## Step 1 — the fingerprint gate

A JS-only change ships over the air. An OTA published against a *changed*
fingerprint **succeeds and reaches nobody** — that is the expensive direction.

```sh
cd apps/mobile && npx expo-updates fingerprint:generate --platform android \
  | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(JSON.parse(s).hash))"
```

Compare against the binaries testers run — the current-state table in
`apps/mobile/AGENTS.md` (values read from the artifact; the full history is
`apps/mobile/docs/fingerprint-ledger.md`).

| Result | Meaning |
|---|---|
| Same hash | an OTA reaches that binary → Step 2 is *available* |
| Different hash | an OTA reaches nobody → build, Step 3 |

Rules, all measured (`REFERENCE.md` → *The fingerprint gate*):

- **Generate on the machine that will PUBLISH**, after the install that machine
  needs (`apps/mobile/AGENTS.md`). Since 2026-11-12 the Windows PC and the Mac
  agree; before that a hash from the wrong host matched no binary. (Prebuild does *not* affect it — a rule saying so was
  written and withdrawn on 2026-08-17; the real mover was line endings.)
- **A computed hash can drift with a clean `git status`.** `.gitignore` and
  `targets/widget/expo-target.config.js` are hashed sources *and* the two files
  Windows checks out as CRLF; git normalizing them moves the fingerprint with no
  commit. If a gate disagrees for no visible reason, check line endings first.
- **The gate answers "will an OTA reach these binaries", never "is an OTA
  enough".** If you touched `targets/` or `modules/`, you need a build whatever
  the hash says — `targets/` Swift does not move it, and an OTA carries no native
  code.
- **`app.json` is hashed whole** — an iOS-only key moves the Android hash.
  Generate both platforms after any edit to it.
- **Also moves it:** native dependencies, `eas.json`, the `plugins` array, an SDK
  upgrade. **Does not:** `.ts`/`.tsx`/`.js`, UI, styles, i18n, Metro assets.
- **The two hosts agree since 2026-11-12** (this line said "they cannot" until
  then; the cause was a backslash bug, `AGENTS.md`). Re-check after an Expo,
  `@expo/fingerprint` or Sentry upgrade.

## Step 2 — OTA (no build, no queue, no review)

Owns OTA publishing for **both** platforms; `build-ios` links here. It is **one
publish per live runtime** (iOS, then each pinned Android vc at or above the minimum), all from the Windows PC — this said "each from
its own host" until 2026-11-19.

Announce it first — an OTA reaches the device with no store involvement, so the
in-app banner is the **only** user-facing channel:

| What | Where |
|---|---|
| Version constant (bumping it is what makes the banner fire) | `apps/mobile/src/lib/whatsNew.ts` → `WHATS_NEW_VERSION` |
| Copy, **all THREE locales**, flat keys | `apps/mobile/src/i18n/{en,es-PR,pt-BR}.ts` → `whatsNew.*` |

Run the Metro gate — `tsc` and `jest` both pass while bundling is broken:

```sh
cd apps/mobile && npx expo export --platform android --output-dir <tmp>
```

**Then measure that export before you delete it — it is the only free chance.**

```sh
node scripts/perf-budget.mjs --platform android --export-dir <tmp>
```

Bundle size is invisible to `tsc`, to the 340 jest tests, to Maestro and to the
fingerprint gate, and it is paid by every tester on every OTA download and every
cold start. It grew **+2.0 MB in one publish** when the food index shipped
(2026-08-21) and drifted another 142 KB unnoticed in the day after. Exit 1 means
either a regression to find or a growth to accept on the record with
`npm run perf:budget -- --update` — never by raising `headroomPct`.

**Publish with the script**, in Git Bash on the Windows PC (`C:\Program Files\Git\bin\bash.exe`; the
`bash` on PATH is WSL's), from a clean tree at the commit to ship:

```sh
bash scripts/ota-release.sh --dry-run "<what changed>"   # every gate, publishes nothing
bash scripts/ota-release.sh "<what changed>"
```

It refuses on a dirty tree, red tests (core, mobile `tsc`, mobile `jest`), a function React Compiler newly skips
(`COMPILER_SKIPS_MAX` at the top of the script; it only goes down), an iOS fingerprint that is not the
live binary's, a failed export or a bundle over budget. Then it publishes iOS and, for **each** live Android
binary (`AND_RTS`/`AND_BINS`, every vc at or above the update-required minimum), pins `runtimeVersion` in
`app.json` to that artifact value, publishes Android and restores `app.json`; it reads every group back from
EAS (failing if any went out under another runtime) and writes the rows (one iOS, one per Android binary) at the
top of `apps/mobile/docs/fingerprint-ledger.md`. Commit the ledger, then `CHANGELOG.md` and the OTA row of
`STATUS.md` §1. A new binary changes the runtime constants at the top of the script and the `AGENTS.md` table
together; a raised Android minimum drops the pairs below it from both.

What it runs, one runtime per command, for when a step has to be done by hand:

```sh
# iOS — the tree hash IS the live runtime (gate above), no pin
npx eas update --platform ios --branch production \
  --environment production --message '<what changed>'
# Android — pin runtimeVersion to the ARTIFACT value (AGENTS.md table), publish, revert
node -e "const f='app.json',j=require('./'+f);j.expo.runtimeVersion='<artifact hash>';require('fs').writeFileSync(f,JSON.stringify(j,null,2)+'\n')"
npx eas update --platform android --branch production \
  --environment production --message '<what changed>'
git checkout app.json
# confirm WHICH RUNTIME each went out under
npx eas update:list --branch production --limit 3
```

- **`--platform` is mandatory** — bare `eas update` publishes both in one
  command, with no per-platform pin. **`--environment` is mandatory** from SDK 55 on.
  `.claude/hooks/guard_eas_update.py` enforces both.
- Testers get it on the **next** launch. Undo with
  `eas update:roll-back-to-embedded`. `--message` is for the dashboard, not users.

## Step 3 — build, on the build Mac, free

`eas build --local` is the sanctioned path and the only one that writes the EAS
Update channel, signs with `credentials/dev.keystore` (`credentialsSource:
"local"`) and takes the remote versionCode — the three things raw Gradle
omits. It refuses Windows, which is why Step 3 (Windows) below exists.

From the PC, at the commit to ship (`mac sync` sends the working tree and runs
`npm ci` on the Mac when the lockfile changed; the Mac never `npm install`s):

```sh
git rev-parse HEAD                                   # record it; never pipe this
mac bg android-build 'cd apps/mobile &&
  set -a && . ../../.env.local && set +a &&          # SENTRY_AUTH_TOKEN for the Gradle source-map task
  npx eas build --local -p android --profile production --non-interactive \
    --output ~/build-artifacts/ignia-<version>-vc<N>.aab'
mac wait android-build                               # as a background command
```

- `JAVA_HOME`/`ANDROID_HOME` come from the Mac's shell config
  (`Z:\machines\README.md`) — do not export them by hand, and if `java -version`
  is not 17 the shell is wrong, not the SDK.
- **Always `mac bg`, never `mac run`**: past any foreground timeout, and a
  timeout kill looks exactly like a failure. Measured 2026-09-17 on the first
  Mac (M1 Air), first-ever run, `preview` APK,
  all four ABIs: **Gradle 21m42s** of which ~8 min was an empty `~/.gradle`
  filling to 4.7 GB — expect a warm production AAB well under that. The log
  sits at `:expo-updates-gradle-plugin:jar` with a flat task count for the
  whole download; that is not the socket hang, check `du -sh ~/.gradle`
  before assuming it is.
- `--profile production` **autoIncrements the remote versionCode** on every
  run, including failed ones — a retry costs a number. For a toolchain check
  use `--profile preview` (APK, no increment, EAS's stray keystore; **never
  ship it**).
- Verify exactly as below (`verify-mobile-artifact.mjs` runs on macOS as-is)
  and read the fingerprint **from the artifact**.
- 16 GB RAM: do not run the iOS build or the emulator at the same time
  (`mac jobs` lists what runs).

## Step 3 (raw Gradle + `patch-android-release.mjs`) — THE ROUTE THAT SHIPPED vc 46

**Measured 2026-09-28 on the first Mac: `eas build --local -p android --profile
production` is NOT sufficient on its own.** It prebuilds in its own temp copy,
so nothing under the gitignored `android/` — and nothing
`patch-android-release.mjs` does — reaches it. The artifact it produced
(`ignia-1.2.4-android-1790600304.aab`) failed `verify-mobile-artifact.mjs` on
four counts (READ_EXERCISE missing, READ_STEPS present, both Health Connect
intent filters missing) and carried **versionCode 32**, because EAS's remote
counter had never been advanced past the Windows-built vc 33–45 (fixed the same
day: `eas build:version:set` → 46). Four ABIs, 104 MB. **Do not submit that
route's output without the verifier passing.** What did ship vc 46 is the
section below, run on the Mac (the macOS `local.properties` line, not the
Windows one). On the build Mac, put the block in one `mac bg android-build
'…'` (it runs at the repo root; the PC-side `app-version-sync --check` stays on
the PC):

`eas build --local` refuses to run on Windows, so raw Gradle is the only path —
and it omits three things that each fail **silently**: the EAS Update channel
(shipped once as vc 10), release signing, and the versionCode.
`patch-android-release.mjs` supplies all three.

```sh
node scripts/app-version-sync.mjs --check            # live versionCode; pass the next one
cd apps/mobile/android && ./gradlew --stop || true   # NOT optional

# --- prebuild is CONDITIONAL. See "When to skip --clean" below. ---
cd .. && npx expo prebuild -p android --clean --no-install   # only when the fingerprint moved
# `--no-install` is LOAD-BEARING and was MISSING here until 2026-09-17. Without
# it prebuild runs `npm install`. On Windows that is allowed (it owns the
# lockfile) and this is harmless; on the Mac it moves BOTH fingerprints and
# shuts both OTA channels SILENTLY. Measured on the first Mac that day:
#   clean tree     ios 52802bba...  android 7514d026...  <- matches live build 64
#   after prebuild ios 700258fd...  android d98ccb24...  <- both channels shut
#   after npm ci   ios 52802bba...  android 7514d026...  <- restored exactly
# The flag is added here rather than only in a Mac copy because this section
# becomes the Mac's path the moment raw Gradle is used there. CLAUDE.md already
# says the Mac never runs `npm install`; this is the line that broke that rule.
# If a prebuild ever ran without it: `npm ci`, then RE-GATE before publishing.
#
# prebuild DELETES android/local.properties - restore it or Gradle reports
# "SDK location not found", which reads like a missing SDK install.
# The path is PER HOST. The build Mac (the Android build host since vc 46):
[ -f android/local.properties ] || echo "sdk.dir=$HOME/Library/Android/sdk" > android/local.properties
# Windows fallback only (pre-vc-46 host):
# [ -f android/local.properties ] || echo "sdk.dir=Z:/packages/android-sdk" > android/local.properties

node scripts/patch-android-release.mjs <versionCode> production   # safe to re-run
cd android && ./gradlew bundleRelease                              # on the Mac (inside mac bg)
# Windows fallback: run bundleRelease via the runner in REFERENCE.md. Two details
# are load-bearing there: an explicit .\gradlew.bat, and deleting
# NoDefaultCurrentDirectoryInExePath - without both, cmd.exe reports
# "not recognized" and the wrapper still EXITS 0.
```

### When to skip `--clean` - it costs 8m 48s

Measured 2026-08-19: a full release build is **10m 29s**; `bundleRelease` again
on the same tree with no prebuild is **1m 41s**. `--clean` deletes `android/`
outright, so 84% of the build is work Gradle could have reused.

**The rule is mechanical - do not eyeball it:**

```sh
# what the last build shipped, read from its artifact:
unzip -p apps/mobile/android/app/build/outputs/bundle/release/app-release.aab base/assets/fingerprint
# what the tree computes now:
cd apps/mobile && npx expo-updates fingerprint:generate --platform android
```

| Fingerprints | Meaning | Prebuild |
|---|---|---|
| **Differ** | native config moved (`app.json`, plugins, native deps, SDK) | **`--clean`** |
| **Match** | nothing native changed - a retry, a versionCode-only rebuild, local iteration | **skip prebuild entirely** |

That mapping is not a convenience. What `--clean` actually protects against is a
stale artifact from a **removed** plugin sitting in `android/`, which is
generated and gitignored and therefore invisible to `git status` and to every
test. If the fingerprint did not move, no plugin was removed, and there is
nothing stale to protect against.

**Skipping is safe from the patch script's side, verified rather than assumed:**
`patch-android-release.mjs` guards every mutation (`if (!props.includes(...))`,
`if (!gradle.includes(...))`, `if (manifest.includes(HEADERS_KEY))`) and logs
*already present* on a re-run, and the versionCode rewrite matches
`/versionCode\s+\d+/` rather than the template's literal `1`, so it re-stamps an
already-patched `build.gradle` correctly. Re-run it either way - it is cheap and
it is what supplies the channel, the signing config and the number.

Caveat: 1m 41s is a no-op incremental. A JS change adds the bundle task, so
expect a few minutes - still far below a full rebuild.

- **Run Gradle detached** (`run_in_background`) — ~20 min on SDK 57, well past a
  foreground timeout, and a timeout kill looks exactly like a failure.
- **`SENTRY_AUTH_TOKEN` must reach Gradle** or you lose the build at the *last*
  task, after all the C++. A plain PowerShell invocation does not read
  `.env.local`, and `npm run doctor` is green anyway.
- **`./gradlew --stop` first**, or a stale daemon fails a random task with
  `Unable to delete file '…classes.jar'`.
- `CMAKE_OBJECT_PATH_MAX` is a **warning**, not a failure. Build anyway; insist on
  device QA.
- **The release ABI set is TWO, and it lives in `patch-android-release.mjs`.**
  Step 1b of that script writes `reactNativeArchitectures=armeabi-v7a,arm64-v8a`
  into the **gitignored** `android/gradle.properties`, so a release build no
  longer compiles `x86`/`x86_64`. Each ABI is a full native compile, and on this
  workstation every one runs **emulated** — the NDK ships `windows-x86_64` only,
  there is no `windows-aarch64`, and this box is a Snapdragon X. Measured
  2026-08-19: **16m 04s → 10m 29s**, AAB **101 MB → 66 MB**. Play serves
  per-device splits, so the dropped ABIs never cost a user a byte;
  `armeabi-v7a` stays because `minSdkVersion` is 26.

  For a **local check only**, override on the invocation — a `-P` flag beats
  `gradle.properties`, and one ABI is
  [~75% off native build time](https://reactnative.dev/docs/build-speed):

  ```sh
  ./gradlew bundleRelease -PreactNativeArchitectures=arm64-v8a   # never submit this
  ```

  **Do NOT move it back into `plugins/withGradleJvmArgs.js`, and do not put it in
  `eas.json` either — both are hashed fingerprint sources.** It lived in the
  plugin for one day (`1ddb51fa`, reverted 2026-08-19) and that shut **iOS**:
  a config plugin's file *contents* are hashed (reason `expoConfigPlugins`), so
  an Android-only tweak moved the iOS runtime `7b347b0f…` → `6670f678…` while
  build 60 sat in App Store review on `7b347b0f…` — 1.2.1 heading for release
  with no OTA fix path. Even a *comment* in that file moves the hash
  (`ae526937…` → `e84ab503…`). The gitignored `android/` is the correct home for
  Android-only build config, which is the same rule that already keeps the
  update channel and the signing config out of `app.json`.

### Verify — gate on the exit code

```sh
mac run -n 'node scripts/verify-mobile-artifact.mjs \
  apps/mobile/android/app/build/outputs/bundle/release/app-release.aab'
```

Its `aab-preflight` check needs macOS, so on the Windows fallback it fails that
check by design; run the rest **from Git Bash** — it shells out to `unzip`/`sh`, which PowerShell does
not provide (it reports `spawnSync unzip ENOENT` and a bogus missing-fingerprint
error). It asserts the signer is `CN=Macro Log Dev`, `expo-channel-name` is
present, the quick-add services survived the manifest merge, and prints the
fingerprint **from the artifact** — the only value `AGENTS.md` may record.

**Non-zero exit → do not submit.** New native service? Add it to
`scripts/native-expectations.json` in the same commit.

**Never read the versionCode from the build log** — it prints the *next* number.

## Step 3b — after ANY Gradle build: undo what Gradle did to `node_modules`

Measured 2026-09-28 (ledger, *A Gradle build mutates `node_modules`*): the
release build rewrites
`node_modules/@react-native-masked-view/masked-view/android/src/main/AndroidManifest.xml`
in place (AGP 8 drops the `package=` attribute). Android does not care — its
gate is the artifact. **iOS does**: that package is hashed whole, so the next
iOS fingerprint gate reads a new hash on a clean tree and an iOS OTA is blocked
(or, worse, published on a runtime nobody has), and an iOS build on that tree
embeds a runtime the PC does not compute. `patch-android-release.mjs` step 6
also edits `node_modules/react-native-screens` on purpose (TB-5, the sheet
scrim out of TalkBack's tree; hashed whole into iOS too: `e6d2973e…` →
`21ca988d…` while it is there), so the same restore is what takes it back
out. It also means the tree hash never matches the artifact's for the
*When to skip `--clean`* rule: compare after running the patch script, or
just prebuild `--clean`. On the machine that ran Gradle,
before any iOS gate or iOS build there:

```sh
mac run -n 'npm ci'                 # the build Mac
# Windows fallback: npm ci --ignore-scripts && npx patch-package && npm rebuild @firebase/util
# or the targeted restore in docs/COMMANDS.md § OTA (npm pack the installed version, copy the manifest back)
```

Then re-run `npx expo-updates fingerprint:generate --platform ios` and expect
the live value. If it still differs, `eas fingerprint:compare <live-runtime>`
names the source — do that before reasoning about it.

## Step 4 — submit

```sh
mac run -n 'cd apps/mobile && npx eas submit -p android --profile production \
  --path android/app/build/outputs/bundle/release/app-release.aab --non-interactive'
```

Goes to the **alpha** track, `releaseStatus: "completed"` — rolled out to the
tester list, not a draft. No build quota. **Over 60 MB it is 0-for-2** (Play's
edit expires mid-upload): use `node scripts/play-upload-bundle.mjs <aab> --track
alpha --commit` instead (`apps/mobile/AGENTS.md`, *Delivery*). Submit from the
host that built the artifact — nothing comes back from the Mac, so a Mac-built
AAB is submitted there (`mac run -n '…'`). It needs the git-ignored
`apps/mobile/credentials/play-service-account.json` in that checkout
(`Z:\machines\README.md` says what the Mac clone holds).

## After shipping

Nothing to deploy for the update banner any more. `app-version.json` is served
from Firestore `public/appVersion`, which the hourly dispatcher refreshes from
the Play tracks API (and `/admin` → System → **Sync now** refreshes on demand);
`npm run doctor` compares the live URL with Play and fails on drift
(`functions/src/app-version.ts`, since 2026-09-05). The static file is gone —
do not recreate `public/app-version.json`, a static file wins over the rewrite.

Then prepend a row to `apps/mobile/docs/fingerprint-ledger.md`, replace the
Android row of the current-state table in `apps/mobile/AGENTS.md` if a new
binary shipped (value read from the artifact), and update `STATUS.md`. **A merged fix reaches nobody until it is in a binary
or an update** — say which, and which cohort, when reporting.

Shipping a binary does **not** deliver an OTA: a device becomes OTA-capable only
once running a binary containing `expo-updates`, and testers on an older
versionCode receive nothing until they install the new one.
