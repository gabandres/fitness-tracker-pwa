/**
 * Retention lever 2 (`docs/research/retention-levers.md`): ask the people who
 * stopped. One short email, "What made you stop logging?", four numbered
 * answers, "just reply with a number, or tell me more". Replies go to
 * `REPLY_TO` (support@ignia.fit, which forwards to the owner) — the same
 * Reply-To every lifecycle email uses.
 *
 *   npx jiti scripts/retention-survey-2026-12.mts           # DRY RUN: counts + one sample per locale
 *   npx jiti scripts/retention-survey-2026-12.mts --send    # sends, and stamps each recipient
 *
 * Recipients (`surveySkip` in functions/src/retention-mail.ts, shared with
 * its spec): a profile created in the last 120 days, activated (3+ logs),
 * newest log 7+ days old, never surveyed; not seeded (`syntheticAccount`),
 * not unsubscribed (`weeklyDigestOptIn === false`, what the one-click
 * unsubscribe sets); the Auth record's address, verified and enabled
 * (`lifecycleRecipient`), and not the owner or a test/demo address
 * (`isExcludedAddress`).
 *
 * Never twice: `retentionSurveySentAt` is stamped in
 * `users/{uid}/private/lifecycleMail` in a transaction BEFORE each send (why
 * not on the profile: `retention-mail.ts`), so a re-run, or a run killed half
 * way, skips everyone already asked. Re-runnable: a dry run after `--send`
 * reports those as `alreadySurveyed`.
 *
 * Reads: one `users` range query, then per profile in the window that ever
 * logged one newest-log read and one count, one latch doc, Auth `getUsers` in
 * pages of 100. The dry run writes nothing and needs no secret. `--send` reads
 * RESEND_API_KEY from the environment, else from Secret Manager through
 * `gcloud` (never printed). Auth: ADC (`gcloud auth application-default login`).
 * Prints counts and uids only, never an address.
 */
process.env.TZ = 'America/Puerto_Rico';

import { execFileSync } from 'node:child_process';
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';

import { retentionSurveyEmail } from '../functions/src/email-templates.ts';
import { EMAIL_LOCALE_TAGS, emailLocale, type EmailLocale } from '../functions/src/locales.ts';
import { lifecycleRecipient } from '../functions/src/lifecycle-recipient.ts';
import { baseSendOptions } from '../functions/src/resend-client.ts';
import { unsubscribeUrl } from '../functions/src/unsubscribe.ts';
import {
  DAY_MS,
  SURVEY_WINDOW_DAYS,
  isAdminUser,
  isExcludedAddress,
  latchPath,
  msOf,
  profileExcluded,
  readLatches,
  surveySkip,
} from '../functions/src/retention-mail.ts';

const PROJECT_ID = 'fitness-tracker-gb-1775407101';
const SEND = process.argv.includes('--send');
/** Resend's default rate limit is 2 requests a second. */
const SEND_GAP_MS = 600;

initializeApp({ credential: applicationDefault(), projectId: PROJECT_ID });
const db = getFirestore();
const nowMs = Date.now();

const profiles = await db.collection('users')
  .where('createdAt', '>=', Timestamp.fromMillis(nowMs - SURVEY_WINDOW_DAYS * DAY_MS))
  .select('createdAt', 'firstEntryAt', 'syntheticAccount', 'weeklyDigestOptIn', 'preferredLocale', 'displayName')
  .get();

const skipped: Record<string, number> = {};
const skip = (why: string) => { skipped[why] = (skipped[why] ?? 0) + 1; };
interface Candidate { uid: string; locale: EmailLocale; displayName: string | null }
const pending: Candidate[] = [];

for (const doc of profiles.docs) {
  const profile = doc.data();
  // Profile-only exclusions, then: no first log stamped means no logs (the
  // latch has existed since 2026-04-30, before this window opened). Both save
  // the three reads below.
  const excluded = profileExcluded(profile);
  if (excluded) { skip(excluded); continue; }
  if (profile['firstEntryAt'] == null) { skip('notActivated'); continue; }
  const logs = db.collection(`users/${doc.id}/dailyLogs`);
  const [count, newest, latch] = await Promise.all([
    logs.count().get(),
    logs.orderBy('timestamp', 'desc').limit(1).select('timestamp').get(),
    db.doc(latchPath(doc.id)).get(),
  ]);
  const why = surveySkip({
    profile,
    totalLogs: count.data().count,
    lastLogMs: msOf(newest.docs[0]?.get('timestamp')),
    latches: readLatches(latch.data()),
    nowMs,
  });
  if (why) { skip(why); continue; }
  pending.push({
    uid: doc.id,
    locale: emailLocale(profile['preferredLocale'] as string | undefined),
    displayName: (profile['displayName'] as string | undefined) ?? null,
  });
}

// The address: Auth's record only, verified and enabled, never the profile.
const recipients: Array<Candidate & { email: string }> = [];
for (let i = 0; i < pending.length; i += 100) {
  const page = await getAuth().getUsers(pending.slice(i, i + 100).map((c) => ({ uid: c.uid })));
  const byUid = new Map(page.users.map((u) => [u.uid, u]));
  for (const c of pending.slice(i, i + 100)) {
    const user = byUid.get(c.uid);
    const email = lifecycleRecipient(user);
    if (!user || !email) { skip('noVerifiedAddress'); continue; }
    if (isExcludedAddress(email) || isAdminUser(user)) { skip('excludedAddress'); continue; }
    recipients.push({ ...c, email, displayName: c.displayName ?? user.displayName ?? null });
  }
}

const byLocale = Object.fromEntries(EMAIL_LOCALE_TAGS.map((l) => [l, recipients.filter((r) => r.locale === l).length]));
console.log(`${SEND ? 'SEND' : 'DRY RUN'} retention-survey-2026-12 — ${new Date(nowMs).toString()}`);
console.log(`Profiles created in the last ${SURVEY_WINDOW_DAYS} days: ${profiles.size}`);
console.log(`Recipients: ${recipients.length} · by locale ${JSON.stringify(byLocale)}`);
console.log(`Not sent: ${JSON.stringify(skipped)}`);

if (!SEND) {
  // One sample per locale, with a placeholder name and link: no real
  // recipient's details are printed.
  for (const locale of EMAIL_LOCALE_TAGS) {
    const m = retentionSurveyEmail({ locale, displayName: 'Ana', unsubscribeUrl: 'https://ignia.fit/unsubscribe?u=SAMPLE' });
    console.log(`\n──── sample ${locale} ────\nSubject: ${m.subject}\n\n${m.text}`);
  }
  console.log('\nDry run: nothing sent, nothing stamped. Re-run with --send to send.');
  process.exit(0);
}

const apiKey = process.env.RESEND_API_KEY
  || execFileSync('gcloud', ['secrets', 'versions', 'access', 'latest', '--secret=RESEND_API_KEY', `--project=${PROJECT_ID}`], { encoding: 'utf8', shell: process.platform === 'win32' }).trim();
if (!apiKey) throw new Error('No RESEND_API_KEY');

let sent = 0;
let failed = 0;
for (const r of recipients) {
  const ref = db.doc(latchPath(r.uid));
  // Latch first: a second run, or this one retried, sees the stamp and stops.
  const claimed = await db.runTransaction(async (tx) => {
    if (readLatches((await tx.get(ref)).data()).retentionSurveySentAt != null) return false;
    tx.set(ref, { retentionSurveySentAt: Timestamp.fromMillis(Date.now()) }, { merge: true });
    return true;
  });
  if (!claimed) { console.log(`skip uid=${r.uid}: already surveyed`); continue; }

  const unsub = unsubscribeUrl(r.uid, apiKey);
  const mail = retentionSurveyEmail({ locale: r.locale, displayName: r.displayName, unsubscribeUrl: unsub });
  const opts = baseSendOptions(unsub);
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: opts.from, reply_to: opts.replyTo, headers: opts.headers,
      to: r.email, subject: mail.subject, html: mail.html, text: mail.text,
    }),
  });
  if (res.ok) { sent++; console.log(`sent uid=${r.uid} locale=${r.locale}`); }
  else { failed++; console.error(`FAILED uid=${r.uid}: ${res.status} ${await res.text()}`); }
  await new Promise((done) => setTimeout(done, SEND_GAP_MS));
}
// A failed send stays stamped (one missed survey is cheaper than two); its
// uid is printed above for a hand retry.
console.log(`\nSent ${sent}, failed ${failed}, of ${recipients.length}.`);
