#!/usr/bin/env node
/**
 * Read an OTA back from `eas update:list --json` and write its ledger rows
 * (one iOS row, one Android row per live Android binary).
 * Called by `scripts/ota-release.sh`; `--print` shows the rows and writes nothing.
 *
 *   node scripts/ota-ledger.mjs --list <list.json> --message "<msg>" --sha <sha>
 *     --ios-runtime <hash> --ios-binary "build 75 / 1.2.11"
 *     --android-runtime <hash> --android-binary "vc 54 / 1.2.11"
 *     [--android-runtime <hash> --android-binary "vc 53 / 1.2.10" ...] [--print]
 *
 * The Android pair repeats, in order, once per pinned Android publish. It fails
 * (exit 1) when any target has no update with that message under ITS runtime:
 * a publish on the wrong runtime exits 0 and reaches nobody, so the read-back
 * is the only proof.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const arg = (name) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? undefined : args[i + 1];
};
const need = (name) => {
  const v = arg(name);
  if (!v) { console.error(`missing --${name}`); process.exit(64); }
  return v;
};

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ledgerPath = resolve(root, 'apps/mobile/docs/fingerprint-ledger.md');
const message = need('message');
const sha = need('sha');
const all = (name) => args.flatMap((a, i) => (a === `--${name}` ? [args[i + 1]] : []));
const andRuntimes = all('android-runtime');
const andBinaries = all('android-binary');
if (!andRuntimes.length || andRuntimes.length !== andBinaries.length || [...andRuntimes, ...andBinaries].some((v) => !v)) {
  console.error('need one --android-runtime and one --android-binary per Android binary, in pairs');
  process.exit(64);
}
const targets = [
  { platform: 'ios', label: 'iOS', runtime: need('ios-runtime'), binary: need('ios-binary') },
  ...andRuntimes.map((runtime, i) => ({ platform: 'android', label: 'Android', runtime, binary: andBinaries[i] })),
];

const parsed = JSON.parse(readFileSync(need('list'), 'utf8'));
const updates = Array.isArray(parsed) ? parsed : parsed.currentPage ?? [];

let ledger = readFileSync(ledgerPath, 'utf8');
const crlf = ledger.includes('\r\n');
const lines = ledger.split(/\r?\n/);
const firstRow = lines.findIndex((l) => /^\| (iOS|Android) only \|/.test(l));
if (firstRow === -1) { console.error('no OTA row found in the ledger to insert before'); process.exit(1); }

// The previous group ON THE SAME BINARY: with two Android binaries live, the
// newest Android row may belong to the other runtime.
const previousGroup = (label, binary) => {
  const row = lines.find((l) => l.startsWith(`| ${label} only | **${label} OTA on ${binary} `));
  return row?.match(/Group `([0-9a-f-]{36})`/)?.[1] ?? null;
};

// EAS hands the message back as `"<message>" (2 hours ago by <user>)`.
const bare = (s) => {
  const text = String(s ?? '').trim();
  const m = text.match(/^"([\s\S]*)" \([^()]* by [^()]*\)$/);
  return (m ? m[1] : text.replace(/^"+|"+$/g, '')).trim();
};
const sameMessage = (a, b) => bare(a) === bare(b);
const date = new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD, local
const cell = (s) => s.replace(/\|/g, '/').replace(/\s+/g, ' ').trim();
const rows = [];
for (const t of targets) {
  const mine = updates.filter((u) => String(u.platforms ?? u.platform ?? '').includes(t.platform) && sameMessage(u.message, message));
  if (!mine.length) { console.error(`READ-BACK FAILED: no ${t.platform} update with this message in the newest ${updates.length}`); process.exit(1); }
  const hit = mine.find((u) => u.runtimeVersion === t.runtime);
  if (!hit) {
    const seen = mine.map((u) => u.runtimeVersion).join(', ');
    console.error(`READ-BACK FAILED: no ${t.platform} update under ${t.runtime} (${t.binary}); it went out under ${seen} — it reaches nobody on ${t.binary}. Republish.`);
    process.exit(1);
  }
  const prev = previousGroup(t.label, t.binary);
  const rollback = prev
    ? `Rollback: republish \`${prev}\`.`
    : `First OTA on ${t.binary} in this ledger. Rollback: \`eas update:roll-back-to-embedded\` on its runtime.`;
  console.log(`READBACK ${t.platform} group ${hit.group} runtime ${hit.runtimeVersion}`);
  rows.push(
    t.platform === 'ios'
      ? `| iOS only | **iOS OTA on ${t.binary} — ${date}: ${cell(message)}. \`main\` @ \`${sha}\`** | \`${t.runtime}\` | gate = tree hash on \`winbox\` (matched, no pin); \`update:list\` read back | Group \`${hit.group}\`. JS only; gates and publish by \`scripts/ota-release.sh\`. ${rollback} |`
      : `| Android only | **Android OTA on ${t.binary} — ${date}: same commit** | \`${t.runtime}\` | PINNED (AGENTS.md artifact value), reverted (verified) | Group \`${hit.group}\`. ${rollback} |`,
  );
}

if (args.includes('--print')) {
  console.log(rows.join('\n'));
  process.exit(0);
}
lines.splice(firstRow, 0, ...rows);
writeFileSync(ledgerPath, lines.join(crlf ? '\r\n' : '\n'));
console.log(`ledger: ${rows.length} rows written above line ${firstRow + 1}`);
