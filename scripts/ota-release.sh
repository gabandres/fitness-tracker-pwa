#!/usr/bin/env bash
# Publish the committed JS to every live runtime, one runtime per command.
#
#   bash scripts/ota-release.sh [--dry-run] "<what changed>"
#
# Run it in Git Bash on the publishing machine (`winbox`), from a clean tree.
# It refuses rather than publish something no binary will take:
#   1. clean tree, and every runtime constant still in apps/mobile/AGENTS.md
#   2. core tests, mobile tsc and mobile jest green at this commit, and React
#      Compiler skipping no more functions than it did
#   3. the iOS tree fingerprint equals the live binary's
#   4. a real Android export, measured against scripts/perf-budget.json
# Then: publish iOS; for EACH live Android binary pin app.json to its artifact
# runtime, publish Android, restore app.json; read every group back from EAS
# and write the ledger rows (one iOS, one per Android binary). `--dry-run` does
# 1-4 and the pins/restores, and publishes nothing.
#
# Why each step exists: the `build-android` skill. Rollback: `eas update:republish
# --group <the previous group>` per platform (the ledger row names it).
set -u

# The binaries that take OTAs. A new binary changes these blocks AND the table
# in apps/mobile/AGENTS.md; step 1 fails until they agree. Android lists every
# versionCode at or above the update-required minimum (STATUS.md §1, OTA row),
# newest first, one pinned publish each: an older vc keeps its own runtime, and
# an OTA pinned only to the newest reaches nobody on it. Drop a pair (here and
# its AGENTS.md row) when the minimum is raised past it.
IOS_RT="240e18e0751f31152409b15c24b97abe5512fdf6"
IOS_BIN="build 76 / 1.2.12"
AND_RTS=("8a3752ae506e1a47e5d25e4392b5145dfc9e1ab2" "6f26faa42da537b52e03e25b3458e6a257b0b7a8" "e989353d992e38a829ca883290f99d5ad08d4479")
AND_BINS=("vc 55 / 1.2.12" "vc 54 / 1.2.11" "vc 53 / 1.2.10")
# Functions React Compiler skips today (apps/mobile/scripts/react-compiler-report.mjs).
COMPILER_SKIPS_MAX=7

DRY=0
if [ "${1:-}" = "--dry-run" ]; then DRY=1; shift; fi
MSG="${1:-}"
[ -n "$MSG" ] || { echo 'usage: bash scripts/ota-release.sh [--dry-run] "<what changed>"' >&2; exit 64; }

REPO="$(cd "$(dirname "$0")/.." && pwd)"
APP="$REPO/apps/mobile"
LOG="$(mktemp -d)"
die() { echo "REFUSED: $*" >&2; exit 1; }
step() { echo; echo "== $*"; }
cd "$REPO" || exit 1

step "1. tree and runtimes"
[ -z "$(git status --porcelain)" ] || die "the tree is not clean (git status --short)"
SHA="$(git rev-parse HEAD)"
echo "HEAD $(git rev-parse --short=8 HEAD) on $(git rev-parse --abbrev-ref HEAD)"
grep -q "$IOS_RT" apps/mobile/AGENTS.md || die "IOS_RT is not in the apps/mobile/AGENTS.md table"
[ "${#AND_RTS[@]}" -ge 1 ] && [ "${#AND_RTS[@]}" = "${#AND_BINS[@]}" ] || die "AND_RTS and AND_BINS must pair up"
for rt in "${AND_RTS[@]}"; do
  grep -q "$rt" apps/mobile/AGENTS.md || die "Android runtime $rt is not in the apps/mobile/AGENTS.md table"
done

step "2. tests"
STAMP="$(git rev-parse --git-dir)/ota-tests-green"
if [ "$(cat "$STAMP" 2>/dev/null)" = "$SHA" ]; then
  echo "green at this commit already (stamp)"
else
  npm --prefix packages/core test >"$LOG/core.log" 2>&1 || { tail -30 "$LOG/core.log"; die "packages/core tests are red"; }
  echo "core: $(grep -E '^ *Tests ' "$LOG/core.log" | tail -1)"
  (cd "$APP" && npx tsc --noEmit) >"$LOG/tsc.log" 2>&1 || { tail -30 "$LOG/tsc.log"; die "mobile tsc is red"; }
  echo "mobile tsc: clean"
  if (cd "$APP" && npx jest --silent) >"$LOG/jest.log" 2>&1; then
    echo "mobile jest: $(grep -E '^Tests:' "$LOG/jest.log")"
  else
    # This PC is shared with other sessions, and some suites assert on wall-clock
    # time. The suites that failed get ONE more run, one at a time: a real
    # failure fails again, a starved timer does not. Both runs are named.
    grep -E '^FAIL' "$LOG/jest.log" | sort -u
    echo "re-running the failed suites one at a time"
    (cd "$APP" && npx jest --silent --onlyFailures --runInBand) >"$LOG/jest-retry.log" 2>&1 || { grep -E '^(FAIL|Tests:|Test Suites:)' "$LOG/jest-retry.log" | sort -u; die "mobile jest is red twice ($LOG/jest.log, $LOG/jest-retry.log)"; }
    echo "mobile jest: $(grep -E '^Tests:' "$LOG/jest.log") — the failed suites passed when run alone: $(grep -E '^Tests:' "$LOG/jest-retry.log")"
  fi
  # A hook React Compiler newly skips re-renders unmemoized, and tsc, jest and
  # lint all stay green. COMPILER_SKIPS_MAX only goes down.
  (cd "$APP" && node scripts/react-compiler-report.mjs --max "$COMPILER_SKIPS_MAX") >"$LOG/compiler.log" 2>&1 || { tail -25 "$LOG/compiler.log"; die "React Compiler skips more than $COMPILER_SKIPS_MAX functions"; }
  echo "react compiler: $(tail -1 "$LOG/compiler.log")"
  echo "$SHA" >"$STAMP"
fi

step "3. iOS fingerprint gate"
HASH="$(cd "$APP" && npx expo-updates fingerprint:generate --platform ios 2>/dev/null | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{console.log(JSON.parse(s).hash)})")"
echo "tree: $HASH"
[ "$HASH" = "$IOS_RT" ] || die "the iOS fingerprint is not $IOS_BIN's ($IOS_RT). docs/COMMANDS.md, 'OTA — the fingerprint gate', names the file that moved it"

step "4. Android export and size budget"
OUT="$(mktemp -d)"
(cd "$APP" && npx expo export --platform android --output-dir "$OUT") >"$LOG/export.log" 2>&1 || { tail -30 "$LOG/export.log"; die "expo export failed"; }
node scripts/perf-budget.mjs --platform android --export-dir "$OUT" >"$LOG/budget.log" 2>&1
BUDGET=$?
tail -6 "$LOG/budget.log"
[ "$BUDGET" = "0" ] || die "the bundle is over budget (find the growth, or accept it on the record: npm run perf:budget -- --update)"

# From here app.json gets pinned; restore it however the script ends.
restore() { git -C "$REPO" checkout -q -- apps/mobile/app.json; }
trap restore EXIT

publish() { # <platform> [log suffix]
  local log="$LOG/publish-$1${2:-}.log"
  (cd "$APP" && npx eas update --platform "$1" --branch production --environment production --non-interactive --message "$MSG") >"$log" 2>&1
  local code=$?
  grep -iE "runtime version|update group ID|^Platform|error" "$log"
  [ "$code" = "0" ] || die "eas update --platform $1 exited $code ($log)"
}

pin() { # <runtime>
  node -e "
const fs = require('fs');
const f = process.argv[1];
const s = fs.readFileSync(f, 'utf8');
const block = /\"runtimeVersion\": \{\s*\"policy\": \"fingerprint\"\s*\}/;
if (!block.test(s)) { console.error('runtimeVersion block not found in app.json'); process.exit(1); }
fs.writeFileSync(f, s.replace(block, '\"runtimeVersion\": \"' + process.argv[2] + '\"'));
" "$APP/app.json" "$1" || die "could not pin app.json to $1"
  grep -q "\"runtimeVersion\": \"$1\"" "$APP/app.json" || die "the pin to $1 did not land in app.json"
}

step "5. iOS publish"
if [ "$DRY" = "1" ]; then echo "dry run: not published"; else publish ios; fi

step "6. Android publish, pinned to each of: ${AND_BINS[*]}"
for i in "${!AND_RTS[@]}"; do
  echo "-- ${AND_BINS[$i]} (${AND_RTS[$i]})"
  pin "${AND_RTS[$i]}"
  if [ "$DRY" = "1" ]; then echo "dry run: pinned, not published"; else publish android "-$i"; fi
  restore
  [ -z "$(git status --porcelain)" ] || die "app.json was not restored after ${AND_BINS[$i]} (git status --short)"
done
trap - EXIT
echo "app.json restored"

step "7. read back and ledger"
if [ "$DRY" = "1" ]; then
  echo "dry run: nothing to read back. Gates passed at $(git rev-parse --short=8 HEAD)."
  exit 0
fi
AND_ARGS=()
for i in "${!AND_RTS[@]}"; do AND_ARGS+=(--android-runtime "${AND_RTS[$i]}" --android-binary "${AND_BINS[$i]}"); done
(cd "$APP" && npx eas update:list --branch production --limit 8 --non-interactive --json 2>/dev/null) >"$LOG/list.json"
node scripts/ota-ledger.mjs --list "$LOG/list.json" --message "$MSG" --sha "$(git rev-parse --short=8 HEAD)" \
  --ios-runtime "$IOS_RT" --ios-binary "$IOS_BIN" "${AND_ARGS[@]}" \
  || die "published, but the read-back or the ledger write failed: check 'npx eas update:list --branch production' by hand"
echo
echo "Done. Commit apps/mobile/docs/fingerprint-ledger.md, then CHANGELOG.md and STATUS.md §1 (the OTA row)."
