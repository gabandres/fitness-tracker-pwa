import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  deleteField,
} from 'firebase/firestore';

// Exercises the highest-risk invariants in firestore.rules. Each spec covers a
// rule-path that a regression could silently open up: cross-user reads, server-
// only collections (reports, quotas, config), schema validators, and the
// email-verified gate. Not exhaustive — deliberately small so the suite stays
// fast in emulator + readable for new contributors.

const RULES_PATH = join(__dirname, '..', '..', '..', 'firestore.rules');
const PROJECT_ID = 'macrolog-rules-test';

let env: RulesTestEnvironment;

// Minimal valid profile + log fixtures so schema-positive cases don't fall
// over on missing required fields unrelated to what each spec is exercising.
const baseProfile = () => ({
  email: 'a@example.com',
  createdAt: Timestamp.now(),
  lastSeenAt: Timestamp.now(),
  profileCompleted: false,
});

const validLog = () => ({
  calories: 500,
  timestamp: Timestamp.now(),
  protein: 30,
});

const validCustomFood = () => ({
  name: 'Chobani 0% Plain',
  brand: 'Chobani',
  barcode: '894700010045',
  servingSize: 170,
  servingUnit: 'g',
  calories: 100,
  protein: 17,
  carbs: 6,
  fat: 0.7,
  source: 'barcode',
  createdAt: Timestamp.now(),
});

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: readFileSync(RULES_PATH, 'utf8'),
      host: '127.0.0.1',
      port: 8080,
    },
  });
});

afterAll(async () => {
  await env?.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
});

// The email_verified claim an owner's token carries when a test does not say.
// Since 2026-11-19 (firestore.rules `isOwnerWriter`) a user's own subtree is
// writable verified or not, so the WHOLE suite runs twice, once per value:
// every positive case is then proof that an unverified owner can write that
// collection, and every negative case that it still cannot write anything
// the verified owner could not. Tests that are about verification pass it
// explicitly.
let defaultOwnerVerified = true;

function authed(uid: string, opts: { emailVerified?: boolean } = {}) {
  return env.authenticatedContext(uid, { email_verified: opts.emailVerified ?? defaultOwnerVerified }).firestore();
}
function unauthed() {
  return env.unauthenticatedContext().firestore();
}

function rulesSuite(ownerVerified: boolean) {
describe(`firestore.rules (owner token email_verified=${ownerVerified})`, () => {
  beforeAll(() => {
    defaultOwnerVerified = ownerVerified;
  });

  it('owner can create their own verified profile', async () => {
    const db = authed('alice');
    await assertSucceeds(setDoc(doc(db, 'users', 'alice'), baseProfile()));
  });

  it('allows profile creation when email is not verified (2026-11-19 policy)', async () => {
    const db = authed('alice', { emailVerified: false });
    await assertSucceeds(setDoc(doc(db, 'users', 'alice'), baseProfile()));
  });

  it('allows profile creation WITHOUT an email field (PII minimization)', async () => {
    // Email is no longer persisted on the profile doc — it lives only in
    // Firebase Auth. A verified user must be able to create a profile that
    // omits `email` entirely.
    const db = authed('alice');
    const { email, ...noEmail } = baseProfile();
    void email;
    await assertSucceeds(setDoc(doc(db, 'users', 'alice'), noEmail));
  });

  it('blocks cross-user profile reads', async () => {
    // Seed alice's profile via an admin-bypass context so the read target exists.
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'users', 'alice'), baseProfile());
    });
    const db = authed('mallory');
    await assertFails(getDoc(doc(db, 'users', 'alice')));
  });

  it('allows owner to create a valid dailyLog', async () => {
    const db = authed('alice');
    // Seed the parent profile first — writes to subcollections don't require
    // parent existence, but this keeps the fixture realistic.
    await assertSucceeds(setDoc(doc(db, 'users', 'alice'), baseProfile()));
    await assertSucceeds(addDoc(collection(db, 'users', 'alice', 'dailyLogs'), validLog()));
  });

  it('rejects a dailyLog with out-of-range calories', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertFails(
      addDoc(collection(db, 'users', 'alice', 'dailyLogs'), {
        ...validLog(),
        calories: 999999,
      }),
    );
  });

  // ── log provenance (`source`, the `first-scan` evidence — #109) ──
  //
  // The whole point of the field is that the milestone is awarded off it, so
  // the rules have to be the thing that keeps it honest: a value nothing
  // produces must not be writable, and the key must be allowed at all (it was
  // not until 2026-09-03, and an un-deployed rule rejects the write silently
  // from the client's point of view — the dev app talks to PROD Firestore).
  it("allows a dailyLog carrying source: 'photo'", async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertSucceeds(
      addDoc(collection(db, 'users', 'alice', 'dailyLogs'), { ...validLog(), source: 'photo' }),
    );
  });

  it('rejects a dailyLog with an unknown source value', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertFails(
      addDoc(collection(db, 'users', 'alice', 'dailyLogs'), { ...validLog(), source: 'manual' }),
    );
    await assertFails(
      addDoc(collection(db, 'users', 'alice', 'dailyLogs'), { ...validLog(), source: 1 }),
    );
  });

  it('allows an eyeballed travel meal, and only the enumerated quality / a literal true flag', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const logs = collection(db, 'users', 'alice', 'dailyLogs');
    await assertSucceeds(addDoc(logs, { ...validLog(), estimateQuality: 'eyeballed', proteinFirst: true }));
    await assertSucceeds(addDoc(logs, { ...validLog(), estimateQuality: 'eyeballed' }));
    await assertFails(addDoc(logs, { ...validLog(), estimateQuality: 'guessed' }));
    await assertFails(addDoc(logs, { ...validLog(), estimateQuality: true }));
    await assertFails(addDoc(logs, { ...validLog(), proteinFirst: false }));
    await assertFails(addDoc(logs, { ...validLog(), proteinFirst: 'yes' }));
  });

  it('rejects a dailyLog carrying a key outside the allow-list', async () => {
    // Pins the `hasOnly` list itself: adding `source` must not have opened the
    // door to arbitrary keys.
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertFails(
      addDoc(collection(db, 'users', 'alice', 'dailyLogs'), { ...validLog(), scanned: true }),
    );
  });

  it('lets an edit keep the source it was created with', async () => {
    // `toLogPatch` deliberately never names `source` — provenance is a fact
    // about creation, so an edit leaves it in place. Assert the rules accept
    // the resulting merged document.
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const ref = doc(db, 'users', 'alice', 'dailyLogs', 'scanned-row');
    await assertSucceeds(setDoc(ref, { ...validLog(), source: 'photo' }));
    await assertSucceeds(updateDoc(ref, { calories: 620 }));
  });

  // ── note + createdAt (2026-10-03) ──
  it('allows a dailyLog carrying a note and a createdAt', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertSucceeds(
      addDoc(collection(db, 'users', 'alice', 'dailyLogs'), {
        ...validLog(),
        note: 'Weighed. ~2.05 kcal/g cooked',
        createdAt: Timestamp.now(),
      }),
    );
    await assertSucceeds(
      addDoc(collection(db, 'users', 'alice', 'dailyLogs'), { ...validLog(), note: 'x'.repeat(500) }),
    );
  });

  it('rejects an empty, overlong or non-string note, and a non-timestamp createdAt', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const logs = collection(db, 'users', 'alice', 'dailyLogs');
    await assertFails(addDoc(logs, { ...validLog(), note: '' }));
    await assertFails(addDoc(logs, { ...validLog(), note: 'x'.repeat(501) }));
    await assertFails(addDoc(logs, { ...validLog(), note: 42 }));
    await assertFails(addDoc(logs, { ...validLog(), createdAt: '2026-10-03' }));
  });

  it('lets an edit clear a note and keep createdAt', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const ref = doc(db, 'users', 'alice', 'dailyLogs', 'noted-row');
    await assertSucceeds(setDoc(ref, { ...validLog(), note: 'logged high', createdAt: Timestamp.now() }));
    await assertSucceeds(updateDoc(ref, { calories: 620, note: deleteField() }));
  });

  // ── grams: the weight a row's numbers describe (2026-10-07) ──
  it('allows a dailyLog carrying a gram weight up to 5000, and an edit that re-weighs or clears it', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const ref = doc(db, 'users', 'alice', 'dailyLogs', 'weighed-row');
    await assertSucceeds(setDoc(ref, { ...validLog(), grams: 150 }));
    await assertSucceeds(updateDoc(ref, { calories: 640, grams: 180.5 }));
    await assertSucceeds(updateDoc(ref, { calories: 600, grams: deleteField() }));
    await assertSucceeds(
      addDoc(collection(db, 'users', 'alice', 'dailyLogs'), { ...validLog(), grams: 5000 }),
    );
  });

  it('rejects a zero, negative, over-5000 or non-number gram weight', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const logs = collection(db, 'users', 'alice', 'dailyLogs');
    await assertFails(addDoc(logs, { ...validLog(), grams: 0 }));
    await assertFails(addDoc(logs, { ...validLog(), grams: -10 }));
    await assertFails(addDoc(logs, { ...validLog(), grams: 5001 }));
    await assertFails(addDoc(logs, { ...validLog(), grams: '150' }));
  });

  // ── measurements: tape bands + the body-fat pair (ADR-0043) ──
  it('accepts tapes, a DXA %BF with its method, and both on one row', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const ms = collection(db, 'users', 'alice', 'measurements');
    await assertSucceeds(addDoc(ms, { timestamp: Timestamp.now(), waist: 32, neck: 14.5 }));
    await assertSucceeds(addDoc(ms, { timestamp: Timestamp.now(), bodyFatPct: 17.2, bodyFatMethod: 'dxa' }));
    await assertSucceeds(addDoc(ms, { timestamp: Timestamp.now(), waist: 32, bodyFatPct: 18, bodyFatMethod: 'other' }));
  });

  it('rejects a %BF without its method (and vice versa), out of band, or an unknown method', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const ms = collection(db, 'users', 'alice', 'measurements');
    await assertFails(addDoc(ms, { timestamp: Timestamp.now(), bodyFatPct: 17.2 }));
    await assertFails(addDoc(ms, { timestamp: Timestamp.now(), waist: 32, bodyFatMethod: 'dxa' }));
    await assertFails(addDoc(ms, { timestamp: Timestamp.now(), bodyFatPct: 1, bodyFatMethod: 'dxa' }));
    await assertFails(addDoc(ms, { timestamp: Timestamp.now(), bodyFatPct: 61, bodyFatMethod: 'dxa' }));
    await assertFails(addDoc(ms, { timestamp: Timestamp.now(), bodyFatPct: 17, bodyFatMethod: 'bodpod' }));
    await assertFails(addDoc(ms, { timestamp: Timestamp.now(), chest: 15 })); // the neck-in-chest typo
  });

  it('accepts %BF at exactly 2 and exactly 60 — the band is inclusive', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const ms = collection(db, 'users', 'alice', 'measurements');
    await assertSucceeds(addDoc(ms, { timestamp: Timestamp.now(), bodyFatPct: 2, bodyFatMethod: 'dxa' }));
    await assertSucceeds(addDoc(ms, { timestamp: Timestamp.now(), bodyFatPct: 60, bodyFatMethod: 'other' }));
  });

  it('rejects a %BF stored as a string', async () => {
    // A text field's raw value reaching the writer unparsed. `'17'` compares
    // as a string, so only the `is number` guard stops it.
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const ms = collection(db, 'users', 'alice', 'measurements');
    await assertFails(addDoc(ms, { timestamp: Timestamp.now(), bodyFatPct: '17', bodyFatMethod: 'dxa' }));
  });

  it('a legacy tapes-only row still takes an edit that never names the pair', async () => {
    // Every measurement written before ADR-0043 has no pair. The pairing check
    // compares absent with absent, so an ordinary tape edit must keep passing.
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const ref = doc(db, 'users', 'alice', 'measurements', 'legacy');
    await assertSucceeds(setDoc(ref, { timestamp: Timestamp.now(), waist: 32, neck: 14.5 }));
    await assertSucceeds(updateDoc(ref, { waist: 31.5 }));
  });

  it('an edit can clear the pair together, never half of it', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const ref = doc(db, 'users', 'alice', 'measurements', 'm1');
    await assertSucceeds(setDoc(ref, { timestamp: Timestamp.now(), waist: 32, bodyFatPct: 17, bodyFatMethod: 'dxa' }));
    await assertFails(updateDoc(ref, { bodyFatMethod: deleteField() }));
    await assertFails(updateDoc(ref, { bodyFatPct: deleteField() }));
    await assertSucceeds(updateDoc(ref, { bodyFatPct: deleteField(), bodyFatMethod: deleteField() }));
  });

  it('a measurement may carry a short note, kept through a client edit (2026-11-26)', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const ref = doc(db, 'users', 'alice', 'measurements', 'm1');
    await assertSucceeds(setDoc(ref, { timestamp: Timestamp.now(), waist: 31.5, note: 'Median of 3.' }));
    await assertSucceeds(updateDoc(ref, { waist: 31.25 }));
    await assertFails(setDoc(ref, { timestamp: Timestamp.now(), waist: 31.5, note: 'x'.repeat(301) }));
    await assertFails(setDoc(ref, { timestamp: Timestamp.now(), waist: 31.5, note: 3 }));
  });

  it('an unverified owner can create a profile and then a dailyLog (2026-11-19 policy)', async () => {
    // Until 2026-11-19 both writes were denied to an unverified token. The
    // owner relaxed it: own data is writable before verification; AI spend,
    // lifecycle mail and public pages stay verified-only, server-side.
    const db = authed('alice', { emailVerified: false });
    await assertSucceeds(setDoc(doc(db, 'users', 'alice'), baseProfile()));
    await assertSucceeds(addDoc(collection(db, 'users', 'alice', 'dailyLogs'), validLog()));
  });

  it('blocks client writes to users/{uid}/reports (server-only collection)', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertFails(
      addDoc(collection(db, 'users', 'alice', 'reports'), {
        markdown: 'forged',
        generatedAt: Timestamp.now(),
      }),
    );
  });

  it('allows owner to create a valid customFood at a barcode doc id', async () => {
    const db = authed('alice');
    await assertSucceeds(
      setDoc(doc(db, 'users', 'alice', 'customFoods', '894700010045'), validCustomFood()),
    );
  });

  it('allows a minimal customFood (auto-id, no optional fields)', async () => {
    const db = authed('alice');
    await assertSucceeds(
      addDoc(collection(db, 'users', 'alice', 'customFoods'), {
        name: 'Brown rice',
        servingSize: 100,
        servingUnit: 'g',
        calories: 111,
        source: 'text',
        createdAt: Timestamp.now(),
      }),
    );
  });

  it('rejects a customFood with an invalid source enum', async () => {
    const db = authed('alice');
    await assertFails(
      addDoc(collection(db, 'users', 'alice', 'customFoods'), {
        ...validCustomFood(),
        source: 'guess',
      }),
    );
  });

  it('rejects a customFood missing a required field (servingUnit)', async () => {
    const db = authed('alice');
    await assertFails(
      setDoc(doc(db, 'users', 'alice', 'customFoods', 'x'), {
        name: 'No unit',
        servingSize: 100,
        calories: 100,
        source: 'text',
        createdAt: Timestamp.now(),
      }),
    );
  });

  it("blocks writing another user's customFoods", async () => {
    const db = authed('alice');
    await assertFails(
      setDoc(doc(db, 'users', 'bob', 'customFoods', 'x'), validCustomFood()),
    );
  });

  it('blocks client reads + writes to config/accessList', async () => {
    const db = authed('alice');
    await assertFails(getDoc(doc(db, 'config', 'accessList')));
    await assertFails(setDoc(doc(db, 'config', 'accessList'), { compedEmails: [] }));
  });

  it('blocks client writes to consultationQuota', async () => {
    const db = authed('alice');
    await assertFails(
      setDoc(doc(db, 'consultationQuota', 'alice_2026-04-17'), {
        count: 0,
        uid: 'alice',
        date: '2026-04-17',
      }),
    );
  });

  // Reads are uid-scoped so Coach can show the day's remaining consultations
  // before one is spent. The doc id is `<uid>_<day>`, so the prefix is the
  // tenant key — these two cases are the whole contract.
  it('allows a client to read its OWN consultationQuota doc', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'consultationQuota', 'alice_2026-04-17'), {
        count: 2,
        uid: 'alice',
        date: '2026-04-17',
      });
    });
    await assertSucceeds(getDoc(doc(authed('alice'), 'consultationQuota', 'alice_2026-04-17')));
  });

  it("blocks a client from reading ANOTHER user's consultationQuota doc", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'consultationQuota', 'bob_2026-04-17'), {
        count: 2,
        uid: 'bob',
        date: '2026-04-17',
      });
    });
    await assertFails(getDoc(doc(authed('alice'), 'consultationQuota', 'bob_2026-04-17')));
    // A uid that merely PREFIXES another's must not slip through a
    // startsWith-style check — this is why the rule splits on '_'.
    await assertFails(getDoc(doc(authed('ali'), 'consultationQuota', 'alice_2026-04-17')));
  });

  // ── usageEvents ────────────────────────────────────────────────
  // The one client-WRITABLE counter in the file, so its guards carry more
  // weight than the deny-write ones around it. Each case below is a way the
  // collection could stop being "counts, scoped to me, for the day named in the
  // id" — which is the entire claim the privacy copy makes about it.
  // TODAY in UTC: since 2026-10-15 the rules bound `day` near request.time,
  // so a hard-coded date would age out of the window.
  const USAGE_DAY = new Date().toISOString().slice(0, 10);
  const usageDoc = (day = USAGE_DAY) => ({
    uid: 'alice',
    day,
    platform: 'ios',
    updatedAt: serverTimestamp(),
    log_added: 3,
  });

  it('allows a client to write its OWN usageEvents doc', async () => {
    await assertSucceeds(
      setDoc(doc(authed('alice'), 'usageEvents', `alice_${USAGE_DAY}`), usageDoc()),
    );
  });

  it("blocks writing another user's usageEvents doc", async () => {
    await assertFails(
      setDoc(doc(authed('alice'), 'usageEvents', `bob_${USAGE_DAY}`), {
        ...usageDoc(),
        uid: 'bob',
      }),
    );
    // A prefixing uid must not slip through, same as consultationQuota.
    await assertFails(
      setDoc(doc(authed('ali'), 'usageEvents', `alice_${USAGE_DAY}`), usageDoc()),
    );
  });

  it('blocks a doc id that disagrees with the day inside it', async () => {
    // Otherwise one day's activity could be spread across arbitrary documents,
    // or a streak backfilled after the fact.
    await assertFails(
      setDoc(doc(authed('alice'), 'usageEvents', `alice_${USAGE_DAY}`), usageDoc('2026-01-01')),
    );
  });

  it('accepts the onboarding funnel step events (2026-08-31 additions)', async () => {
    // These pin the rules half of the catalogue: the client fires them from
    // onboarding.tsx, and because validUsageDoc is hasOnly over the whole doc,
    // a missing field here rejects the entire day's flush, not just one count.
    await assertSucceeds(
      setDoc(doc(authed('alice'), 'usageEvents', `alice_${USAGE_DAY}`), {
        ...usageDoc(),
        onboarding_start: 1,
        onboarding_step_body: 1,
        onboarding_step_plan: 1,
      }),
    );
  });

  it('accepts log_secs up to a day, and no further (2026-09-02, retention lever 3)', async () => {
    // Seconds, not taps: a heavy day passes the 2000 tally cap honestly, so
    // this field carries its own ceiling. Both directions pinned, because a
    // rejected doc drops the whole flush — every counter, not just this one.
    const at = doc(authed('alice'), 'usageEvents', `alice_${USAGE_DAY}`);
    await assertSucceeds(setDoc(at, { ...usageDoc(), log_secs: 5_000 }));
    await assertSucceeds(setDoc(at, { ...usageDoc(), log_secs: 86_400 }));
    await assertFails(setDoc(at, { ...usageDoc(), log_secs: 86_401 }));
    await assertFails(setDoc(at, { ...usageDoc(), log_secs: -1 }));
    await assertFails(setDoc(at, { ...usageDoc(), log_secs: 12.5 }));
  });

  it('accepts reminders_on — the opt-in counter (2026-09-10)', async () => {
    // Added in three places (catalogue, rules, here) like every event; the
    // rule is what makes the flush land, and a rejected doc drops the whole
    // day's counters with it.
    await assertSucceeds(
      setDoc(doc(authed('alice'), 'usageEvents', `alice_${USAGE_DAY}`), { ...usageDoc(), reminders_on: 1 }),
    );
  });

  it('accepts composition_view — Trends views of the composition line (ADR-0043, 2026-10-04)', async () => {
    const at = doc(authed('alice'), 'usageEvents', `alice_${USAGE_DAY}`);
    await assertSucceeds(setDoc(at, { ...usageDoc(), composition_view: 3 }));
    await assertFails(setDoc(at, { ...usageDoc(), composition_view: 2001 }));
  });

  it('blocks an event name outside the catalogue', async () => {
    await assertFails(
      setDoc(doc(authed('alice'), 'usageEvents', `alice_${USAGE_DAY}`), {
        ...usageDoc(),
        meal_label: 'Chicken and rice',
      }),
    );
  });

  it('blocks counts that are negative, fractional, or past the cap', async () => {
    const at = doc(authed('alice'), 'usageEvents', `alice_${USAGE_DAY}`);
    await assertFails(setDoc(at, { ...usageDoc(), log_added: -1 }));
    await assertFails(setDoc(at, { ...usageDoc(), log_added: 2.5 }));
    await assertFails(setDoc(at, { ...usageDoc(), log_added: 2001 }));
  });

  it('blocks re-pointing an existing doc at another uid or day', async () => {
    const at = doc(authed('alice'), 'usageEvents', `alice_${USAGE_DAY}`);
    await assertSucceeds(setDoc(at, usageDoc()));
    // The id still matches `uid_day`, so only the immutability clause can
    // reject this one.
    await assertFails(updateDoc(at, { day: '2026-08-13' }));
  });

  it("blocks reading another user's usageEvents doc", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'usageEvents', `bob_${USAGE_DAY}`), {
        uid: 'bob',
        day: USAGE_DAY,
        platform: 'web',
        log_added: 1,
      });
    });
    await assertFails(getDoc(doc(authed('alice'), 'usageEvents', `bob_${USAGE_DAY}`)));
    await assertSucceeds(getDoc(doc(authed('alice'), 'usageEvents', `alice_${USAGE_DAY}`)));
  });

  // opsBudget holds the org-wide spend ceiling and the per-feature
  // kill-switch. Both directions matter and for different reasons: a
  // client-writable switch is a denial-of-service primitive (turn the
  // feature off for every user), and a client-writable counter lets anyone
  // zero the meter and spend straight past the ceiling. Reads are denied
  // too so the doc can't be used to probe org-wide usage.
  it('blocks client reads + writes to opsBudget', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'opsBudget', 'photo'), {
        date: '2026-08-03',
        used: 7,
        limit: 2000,
        killed: false,
      });
    });
    const db = authed('alice');
    await assertFails(getDoc(doc(db, 'opsBudget', 'photo')));
    await assertFails(setDoc(doc(db, 'opsBudget', 'photo'), { used: 0 }));
    await assertFails(setDoc(doc(db, 'opsBudget', 'photo'), { killed: true }));
  });

  // Deliberately stricter than /config, which admins CAN read directly to
  // render panel tabs. This one goes through adminGetSpendCeilings instead,
  // so every change lands in the audit log rather than as a silent client
  // write. If this test ever starts failing because someone opened the doc
  // up to admins, that audit trail is what was traded away.
  it('blocks even an admin-claim client from opsBudget', async () => {
    const db = env
      .authenticatedContext('owner', { email_verified: true, admin: true })
      .firestore();
    await assertFails(getDoc(doc(db, 'opsBudget', 'photo')));
    await assertFails(setDoc(doc(db, 'opsBudget', 'photo'), { killed: false }));
  });

  it('allows public read of status/heartbeat', async () => {
    // Seed the doc via the admin path so the read target exists.
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'status', 'heartbeat'), {
        lastPulseAt: Timestamp.now(),
      });
    });
    const db = unauthed();
    await assertSucceeds(getDoc(doc(db, 'status', 'heartbeat')));
  });

  it('blocks client writes to status/heartbeat', async () => {
    const db = authed('alice');
    await assertFails(
      setDoc(doc(db, 'status', 'heartbeat'), { lastPulseAt: Timestamp.now() }),
    );
  });

  // `public/appVersion` carries the "update required" minimums. A client that
  // could write it could brick the fleet (a minimum above the live store
  // build) or silently lift the gate — so even the admin goes through
  // `adminSetMinAppVersion`, which validates against the live store and
  // writes the audit log. Public READ stays: the admin page reads it fresh.
  it('allows public read of public/appVersion but no client write, admin included', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'public', 'appVersion'), { android: { latestVersionCode: 50 } });
    });
    await assertSucceeds(getDoc(doc(unauthed(), 'public', 'appVersion')));
    const admin = env.authenticatedContext('owner', { email_verified: true, admin: true }).firestore();
    await assertFails(setDoc(doc(admin, 'public', 'appVersion'), { android: { minVersionCode: 999 } }, { merge: true }));
    await assertFails(setDoc(doc(authed('alice'), 'public', 'appVersion'), { android: { minVersionCode: 999 } }, { merge: true }));
  });

  it('accepts ageConfirmedAt as a timestamp on a completed profile', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertSucceeds(
      setDoc(doc(db, 'users', 'alice'), {
        ...baseProfile(),
        profileCompleted: true,
        heightIn: 70,
        age: 33,
        sex: 'male',
        activityLevel: 'moderate',
        targetPaceLbsPerWeek: 1.0,
        ageConfirmedAt: Timestamp.now(),
      }),
    );
  });

  it('rejects a non-timestamp ageConfirmedAt on a completed profile', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertFails(
      setDoc(doc(db, 'users', 'alice'), {
        ...baseProfile(),
        profileCompleted: true,
        heightIn: 70,
        age: 33,
        sex: 'male',
        activityLevel: 'moderate',
        targetPaceLbsPerWeek: 1.0,
        ageConfirmedAt: 'not-a-timestamp',
      }),
    );
  });

  // ─── The onboarding write, after UX_AUDIT F1/F2 ─────────────────────────
  // Onboarding now collects sex/height/age/activity itself and writes them
  // alongside the heuristic targets. Nothing in `firestore.rules` changed for
  // it — the fields were already on the completed-profile allowlist and the
  // strict branch already validated them — and THAT is the claim worth
  // pinning: "no rules deploy needed" is exactly the belief that, when wrong,
  // rejects every new client's very first write.

  it('accepts the full onboarding-v2 write with the Mifflin-St Jeor set', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertSucceeds(
      setDoc(doc(db, 'users', 'alice'), {
        ...baseProfile(),
        profileCompleted: true,
        goalDirection: 'lose',
        targetWeightLbs: 165,
        goalWeightLbs: 165,
        manualCaloriesTarget: 1500,
        manualProteinTarget: 130,
        targetMode: 'auto',
        onboardingV2CompletedAt: Timestamp.now(),
        // The five that used to arrive only from Settings → Refine targets.
        sex: 'female',
        heightIn: 64,
        age: 45,
        activityLevel: 'light',
        targetPaceLbsPerWeek: 1,
        targetsRefinedAt: Timestamp.now(),
      }),
    );
  });

  it('rejects a HALF-written Mifflin-St Jeor set, which is why the client writes it as a group', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertFails(
      setDoc(doc(db, 'users', 'alice'), {
        ...baseProfile(),
        profileCompleted: true,
        goalDirection: 'lose',
        manualCaloriesTarget: 1500,
        manualProteinTarget: 130,
        // `heightIn` present flips the rule to its strict branch, which then
        // demands age, sex, activityLevel and a pace. A skipped body step must
        // therefore write NONE of them, not the ones it happens to have.
        heightIn: 64,
        sex: 'female',
      }),
    );
  });

  it('still accepts the skipped-body shape: heuristic targets and no profile fields', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertSucceeds(
      setDoc(doc(db, 'users', 'alice'), {
        ...baseProfile(),
        profileCompleted: true,
        goalDirection: 'lose',
        manualCaloriesTarget: 1980,
        manualProteinTarget: 130,
        targetMode: 'auto',
        onboardingV2CompletedAt: Timestamp.now(),
      }),
    );
  });

  // ─── syntheticAccount: the seeded-account marker ────────────────────────
  // Written by scripts/seed-demo-account.mjs over the admin SDK to keep the
  // demo/review logins out of the retention cohorts. Two things must hold: a
  // client can still edit a profile that carries it (or the demo account App
  // Review signs into becomes read-only), and a client can never change it.

  const completedProfile = () => ({
    ...baseProfile(),
    profileCompleted: true,
    heightIn: 70,
    age: 33,
    sex: 'male',
    activityLevel: 'moderate',
    targetPaceLbsPerWeek: 1.0,
  });

  // ─── Minimum age 16 (2026-12-18; it was 13) ─────────────────────────────
  // Enforced where an age is set, never on the merged doc: an account that
  // stored 13-15 before the change must keep every other profile write.

  it('refuses a new profile under 16 and accepts 16', async () => {
    const ref = doc(authed('alice'), 'users', 'alice');
    await assertFails(setDoc(ref, { ...completedProfile(), age: 15 }));
    await assertSucceeds(setDoc(ref, { ...completedProfile(), age: 16 }));
  });

  it('refuses an age under 16 on the onboarding update of an existing doc', async () => {
    const ref = doc(authed('alice'), 'users', 'alice');
    await assertSucceeds(setDoc(ref, baseProfile()));
    await assertFails(setDoc(ref, { ...completedProfile(), age: 15 }));
    await assertSucceeds(setDoc(ref, { ...completedProfile(), age: 16 }));
    await assertFails(updateDoc(ref, { age: 15 }));
  });

  it('keeps an account that already stores 14 writable, but not to another age under 16', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'users', 'alice'), { ...completedProfile(), age: 14 });
    });
    const ref = doc(authed('alice'), 'users', 'alice');
    await assertSucceeds(updateDoc(ref, { manualCaloriesTarget: 2200 }));
    await assertSucceeds(updateDoc(ref, { age: 14, heightIn: 66 }));
    await assertFails(updateDoc(ref, { age: 15 }));
    await assertFails(updateDoc(ref, { age: 13 }));
    await assertSucceeds(updateDoc(ref, { age: 16 }));
  });

  it('lets a client update a profile that already carries syntheticAccount', async () => {
    // The demo account is seeded with the flag; it must stay usable. Before
    // the field was added to the hasOnly() allowlist this failed, which would
    // have locked App Review out of every profile write in the app.
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'users', 'alice'), {
        ...completedProfile(),
        syntheticAccount: true,
      });
    });
    const db = authed('alice');
    await assertSucceeds(
      setDoc(doc(db, 'users', 'alice'), {
        ...completedProfile(),
        syntheticAccount: true,
        manualCaloriesTarget: 2200,
      }),
    );
  });

  // ─── Legacy `webhookApiKey` (logWebhook deleted 2026-10-15) ──────────────
  // Nothing reads or writes it any more, but old profiles may carry one and
  // `hasOnly` checks the whole doc — so it stays storable, frozen: keep or
  // delete, never set or change, never on create.
  describe('legacy webhookApiKey', () => {
    const KEY = '123e4567-e89b-12d3-a456-426614174000';
    const seed = (extra: Record<string, unknown> = {}) =>
      env.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), 'users', 'alice'), { ...completedProfile(), ...extra });
      });

    it('lets a profile that carries one keep updating', async () => {
      await seed({ webhookApiKey: KEY });
      await assertSucceeds(
        updateDoc(doc(authed('alice'), 'users', 'alice'), { manualCaloriesTarget: 2100 }),
      );
    });

    it('lets the client delete it', async () => {
      await seed({ webhookApiKey: KEY });
      await assertSucceeds(
        updateDoc(doc(authed('alice'), 'users', 'alice'), { webhookApiKey: deleteField() }),
      );
    });

    it('rejects changing it', async () => {
      await seed({ webhookApiKey: KEY });
      await assertFails(
        updateDoc(doc(authed('alice'), 'users', 'alice'), { webhookApiKey: KEY.replace('1', '9') }),
      );
    });

    it('rejects adding one to a profile without it', async () => {
      await seed();
      await assertFails(
        updateDoc(doc(authed('alice'), 'users', 'alice'), { webhookApiKey: KEY }),
      );
    });

    it('rejects creating a profile with one', async () => {
      await assertFails(
        setDoc(doc(authed('alice'), 'users', 'alice'), { ...completedProfile(), webhookApiKey: KEY }),
      );
    });
  });

  // ─── A profile with no `createdAt` can never be updated ─────────────────
  // Raising the calorie floor from Settings against a local emulator failed
  // with:
  //   PERMISSION_DENIED: Unable to evaluate the expression as the maximum of
  //   1000 expressions to evaluate has been reached. for 'update' @ L444
  // That message names a platform limit and reads like the ruleset has simply
  // grown too big — it is not. Bisected 2026-08-11: a 31-field profile updates
  // fine, and the trigger is the **absence of `createdAt`**, which
  // `hasProfileBase` requires. Adding it alone fixes the write; `email` is
  // irrelevant (deliberately not stored since 2026-07-07).
  //
  // Nothing in production creates such a doc — both client create paths write
  // `createdAt` — but `scripts/seed-emulators.mjs` did, so every settings write
  // in local dev failed against the seeded account. The specs below pin both
  // halves so the next person reads "missing field", not "we hit a Firestore
  // ceiling".
  const fullProfile = () => ({
    ...completedProfile(),
    goalDirection: 'lose',
    goalWeightLbs: 175,
    targetWeightLbs: 175,
    manualCaloriesTarget: 1990,
    manualProteinTarget: 130,
    proteinPerKg: 1.8,
    calorieFloor: 1850,
    proteinFloor: 120,
    onboardingV2CompletedAt: Timestamp.now(),
    targetsRefinedAt: Timestamp.now(),
    firstEntryAt: Timestamp.now(),
    ageConfirmedAt: Timestamp.now(),
    welcomeEmailSentAt: Timestamp.now(),
    day1NudgeSentAt: Timestamp.now(),
    reminderHour: 19,
    timezoneOffsetMin: 240,
    fcmToken: 'f'.repeat(160),
    preferredLocale: 'es-PR',
    unitSystem: 'us',
    travelMode: false,
    weeklyDigestOptIn: true,
    hiddenRecentLabels: ['oatmeal', 'protein shake'],
    // Legacy (logWebhook deleted 2026-10-15) — kept here so the expression
    // budget is still measured against a profile that carries it.
    webhookApiKey: '0'.repeat(36),
    targetMode: 'auto',
  });

  // ─── targetMode + in-app feedback (2026-08-21) ──────────────────────────
  // `targetMode` decides whether the estimator is overridden, so an
  // unrecognised value must not be storable at all — the client is not the
  // control here.
  it('lets a profile switch to custom targets', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'users', 'alice'), fullProfile());
    });
    const db = authed('alice');
    await assertSucceeds(
      updateDoc(doc(db, 'users', 'alice'), {
        targetMode: 'custom',
        manualCaloriesTarget: 2000,
        lastSeenAt: Timestamp.now(),
      }),
    );
  });

  // ─── Day boundary (ADR-0030, 2026-08-25) ───────────────────────────────
  // Rules cannot iterate a list, so these pin what IS checkable: the field is
  // storable, it must be a list, and it is capped. Per-element shape is
  // deliberately NOT enforced here because it cannot be — `sanitizeDayBoundary`
  // in packages/core owns that, and its tests own proving it.
  it('lets a user store a day boundary history', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'users', 'alice'), fullProfile());
    });
    const db = authed('alice');
    await assertSucceeds(
      updateDoc(doc(db, 'users', 'alice'), {
        dayBoundary: [{ from: '2026-08-25', hour: 3 }],
        lastSeenAt: Timestamp.now(),
      }),
    );
  });

  it('lets a user append a second boundary change', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'users', 'alice'), {
        ...fullProfile(),
        dayBoundary: [{ from: '2026-08-25', hour: 3 }],
      });
    });
    const db = authed('alice');
    await assertSucceeds(
      updateDoc(doc(db, 'users', 'alice'), {
        dayBoundary: [
          { from: '2026-08-25', hour: 3 },
          { from: '2026-09-01', hour: 5 },
        ],
      }),
    );
  });

  it('rejects a day boundary that is not a list', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'users', 'alice'), fullProfile());
    });
    const db = authed('alice');
    await assertFails(updateDoc(doc(db, 'users', 'alice'), { dayBoundary: 3 }));
  });

  // An append-only list on a doc read at every app open is a cost problem
  // before it is a correctness one, which is what the cap is actually for.
  it('rejects a day boundary longer than the cap', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'users', 'alice'), fullProfile());
    });
    const db = authed('alice');
    await assertFails(
      updateDoc(doc(db, 'users', 'alice'), {
        dayBoundary: Array.from({ length: 25 }, (_, i) => ({
          from: `2026-01-${String(i + 1).padStart(2, '0')}`,
          hour: 3,
        })),
      }),
    );
  });

  it('accepts a day boundary on profile create', async () => {
    const db = authed('carol');
    await assertSucceeds(
      setDoc(doc(db, 'users', 'carol'), {
        ...baseProfile(),
        dayBoundary: [{ from: '2026-08-25', hour: 4 }],
      }),
    );
  });

  it('rejects a targetMode outside the closed set', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'users', 'alice'), fullProfile());
    });
    const db = authed('alice');
    await assertFails(
      updateDoc(doc(db, 'users', 'alice'), { targetMode: 'manual' }),
    );
  });

  it('lets a user file feedback about themselves', async () => {
    const db = authed('alice');
    await assertSucceeds(
      addDoc(collection(db, 'users', 'alice', 'feedback'), {
        message: 'the speed dial covers the scan result',
        category: 'bug',
        createdAt: Timestamp.now(),
        appVersion: '1.2.1',
        platform: 'android',
        locale: 'es-PR',
      }),
    );
  });

  it('lets a user file feedback with no category chosen', async () => {
    // An unset chip must stay a legitimate submission — the chooser is
    // optional by design, and a rule that quietly required it would turn a
    // "just tell me what you think" box into a form.
    const db = authed('alice');
    await assertSucceeds(
      addDoc(collection(db, 'users', 'alice', 'feedback'), {
        message: 'love the app',
        createdAt: Timestamp.now(),
      }),
    );
  });

  it('refuses feedback filed into someone else’s subcollection', async () => {
    const db = authed('alice');
    await assertFails(
      addDoc(collection(db, 'users', 'bob', 'feedback'), {
        message: 'not mine to write',
        createdAt: Timestamp.now(),
      }),
    );
  });

  it('caps the message length in the RULE, not only in the client', async () => {
    // This is the one collection any authenticated user can append to at
    // will, so the cap has to hold where the client cannot reach it.
    const db = authed('alice');
    await assertFails(
      addDoc(collection(db, 'users', 'alice', 'feedback'), {
        message: 'x'.repeat(4001),
        createdAt: Timestamp.now(),
      }),
    );
  });

  it('refuses an empty feedback message', async () => {
    const db = authed('alice');
    await assertFails(
      addDoc(collection(db, 'users', 'alice', 'feedback'), {
        message: '',
        createdAt: Timestamp.now(),
      }),
    );
  });

  it('does not let the reporter read back what they sent', async () => {
    // Deliberate: there is no in-app inbox, and a readable copy would imply
    // one. The owner reads these through the admin panel.
    let id = '';
    await env.withSecurityRulesDisabled(async (ctx) => {
      const ref = await addDoc(collection(ctx.firestore(), 'users', 'alice', 'feedback'), {
        message: 'sent earlier',
        createdAt: Timestamp.now(),
      });
      id = ref.id;
    });
    const db = authed('alice');
    await assertFails(getDoc(doc(db, 'users', 'alice', 'feedback', id)));
  });

  it('does not let the reporter edit or delete a filed report', async () => {
    let id = '';
    await env.withSecurityRulesDisabled(async (ctx) => {
      const ref = await addDoc(collection(ctx.firestore(), 'users', 'alice', 'feedback'), {
        message: 'sent earlier',
        createdAt: Timestamp.now(),
      });
      id = ref.id;
    });
    const db = authed('alice');
    await assertFails(updateDoc(doc(db, 'users', 'alice', 'feedback', id), { message: 'rewritten' }));
    await assertFails(deleteDoc(doc(db, 'users', 'alice', 'feedback', id)));
  });

  it('lets a real-shaped profile change its calorie floor', async () => {
    // The write behind Settings → calorie floor, and the one the Refine-targets
    // note now tells users to go make. `updateDoc`, not `setDoc`, because that
    // is what the app issues — and because rebuilding the whole doc would move
    // the server-pinned `welcomeEmailSentAt` / `firstEntryAt` and fail for a
    // completely different (correct) reason.
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'users', 'alice'), fullProfile());
    });
    const db = authed('alice');
    await assertSucceeds(
      updateDoc(doc(db, 'users', 'alice'), {
        calorieFloor: 1950,
        lastSeenAt: Timestamp.now(),
      }),
    );
  });

  it('pins the day-1 nudge latch to the server — the owner cannot move or clear it', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'users', 'alice'), fullProfile());
    });
    const db = authed('alice');
    await assertFails(updateDoc(doc(db, 'users', 'alice'), { day1NudgeSentAt: Timestamp.fromMillis(0), lastSeenAt: Timestamp.now() }));
    await assertFails(updateDoc(doc(db, 'users', 'alice'), { day1NudgeSentAt: deleteField(), lastSeenAt: Timestamp.now() }));
    // Leaving it alone is fine.
    await assertSucceeds(updateDoc(doc(db, 'users', 'alice'), { calorieFloor: 1950, lastSeenAt: Timestamp.now() }));
  });

  // ─── expoPushToken (#114, silent OTA pre-download push) ─────────────────
  // Unlike the latches above this one is CLIENT-writable: the device is the
  // only party that knows its own Expo push token. It must also be clearable
  // (null or delete) so disabling notifications can actually take effect.
  it('lets the owner write, replace, and clear their expoPushToken', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'users', 'alice'), fullProfile());
    });
    const db = authed('alice');
    await assertSucceeds(
      updateDoc(doc(db, 'users', 'alice'), {
        expoPushToken: 'ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]',
        lastSeenAt: Timestamp.now(),
      }),
    );
    await assertSucceeds(
      updateDoc(doc(db, 'users', 'alice'), {
        expoPushToken: 'ExponentPushToken[yyyyyyyyyyyyyyyyyyyyyy]',
        lastSeenAt: Timestamp.now(),
      }),
    );
    await assertSucceeds(
      updateDoc(doc(db, 'users', 'alice'), { expoPushToken: null, lastSeenAt: Timestamp.now() }),
    );
    await assertSucceeds(
      updateDoc(doc(db, 'users', 'alice'), { expoPushToken: deleteField(), lastSeenAt: Timestamp.now() }),
    );
  });

  it('accepts an expoPushToken on an INCOMPLETE profile too', async () => {
    // Registration runs on auth-ready in the app shell, which can precede
    // onboarding completing — so the initial-branch validator must list it.
    const db = authed('alice');
    await assertSucceeds(
      setDoc(doc(db, 'users', 'alice'), {
        ...baseProfile(),
        expoPushToken: 'ExponentPushToken[zzzzzzzzzzzzzzzzzzzzzz]',
      }),
    );
  });

  it('rejects a malformed expoPushToken (wrong type, empty, oversized)', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'users', 'alice'), fullProfile());
    });
    const db = authed('alice');
    await assertFails(
      updateDoc(doc(db, 'users', 'alice'), { expoPushToken: 12345, lastSeenAt: Timestamp.now() }),
    );
    await assertFails(
      updateDoc(doc(db, 'users', 'alice'), { expoPushToken: '', lastSeenAt: Timestamp.now() }),
    );
    await assertFails(
      updateDoc(doc(db, 'users', 'alice'), { expoPushToken: 'x'.repeat(301), lastSeenAt: Timestamp.now() }),
    );
  });

  it('lets a real-shaped profile save the Refine-targets sheet', async () => {
    // The heaviest legitimate profile write in the app: the Mifflin inputs,
    // the pace and the protein basis at once, on a fully populated account.
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'users', 'alice'), fullProfile());
    });
    const db = authed('alice');
    await assertSucceeds(
      updateDoc(doc(db, 'users', 'alice'), {
        heightIn: 71,
        age: 34,
        activityLevel: 'active',
        targetPaceLbsPerWeek: 0.9,
        proteinPerKg: 2.0,
        targetsRefinedAt: Timestamp.now(),
        lastSeenAt: Timestamp.now(),
      }),
    );
  });

  it('cannot update a profile that has no createdAt — this is the 1000-expression error', async () => {
    // The exact doc `scripts/seed-emulators.mjs` used to write. The denial is
    // correct (hasProfileBase requires createdAt); only its wording is not.
    const { createdAt: _dropped, ...noCreatedAt } = fullProfile();
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'users', 'alice'), noCreatedAt);
    });
    const db = authed('alice');
    await assertFails(
      updateDoc(doc(db, 'users', 'alice'), {
        calorieFloor: 1950,
        lastSeenAt: Timestamp.now(),
      }),
    );
  });

  it('and updates fine the moment createdAt is present', async () => {
    // Same doc, one field added — the whole difference between a dev loop that
    // silently rejects every setting and one that works.
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'users', 'alice'), {
        ...fullProfile(),
        createdAt: Timestamp.now(),
      });
    });
    const db = authed('alice');
    await assertSucceeds(
      updateDoc(doc(db, 'users', 'alice'), {
        calorieFloor: 1950,
        lastSeenAt: Timestamp.now(),
      }),
    );
  });

  it('blocks a client from marking itself syntheticAccount at CREATE time', async () => {
    // The update rule pins the field, but create is a separate path: a brand
    // new verified user setting it on their first write would permanently
    // remove themselves from every cohort, and the update pin would then hold
    // that choice in place. Pinning update alone left this open.
    const db = authed('alice');
    await assertFails(
      setDoc(doc(db, 'users', 'alice'), { ...baseProfile(), syntheticAccount: true }),
    );
  });

  it('still allows an ordinary profile create', async () => {
    // Guards the fix above against over-reach: forbidding the key must not
    // break the normal first-write path every new user takes.
    const db = authed('alice');
    await assertSucceeds(setDoc(doc(db, 'users', 'alice'), baseProfile()));
  });

  it('blocks a client from marking itself syntheticAccount', async () => {
    // Self-marking would delete the user from every cohort the project
    // measures — a metrics flag, not a user setting.
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertFails(
      setDoc(doc(db, 'users', 'alice'), { ...completedProfile(), syntheticAccount: true }),
    );
  });

  it('blocks a client from clearing syntheticAccount', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'users', 'alice'), {
        ...completedProfile(),
        syntheticAccount: true,
      });
    });
    const db = authed('alice');
    // Dropping the field puts the seeded 83-log account back in the numbers.
    await assertFails(setDoc(doc(db, 'users', 'alice'), completedProfile()));
  });

  it('accepts an in-range calorieFloor on a completed profile', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertSucceeds(
      setDoc(doc(db, 'users', 'alice'), {
        ...baseProfile(),
        profileCompleted: true,
        heightIn: 70,
        age: 33,
        sex: 'male',
        activityLevel: 'moderate',
        targetPaceLbsPerWeek: 1.0,
        calorieFloor: 1850,
      }),
    );
  });

  it('rejects an out-of-range calorieFloor on a completed profile', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertFails(
      setDoc(doc(db, 'users', 'alice'), {
        ...baseProfile(),
        profileCompleted: true,
        heightIn: 70,
        age: 33,
        sex: 'male',
        activityLevel: 'moderate',
        targetPaceLbsPerWeek: 1.0,
        calorieFloor: 500, // below the 1000 rule minimum
      }),
    );
  });

  it('accepts an in-range activityMultiplier on a completed profile', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertSucceeds(
      setDoc(doc(db, 'users', 'alice'), {
        ...baseProfile(),
        profileCompleted: true,
        heightIn: 70,
        age: 33,
        sex: 'male',
        activityLevel: 'moderate',
        targetPaceLbsPerWeek: 1.0,
        // The FAO/WHO/UNU free-living floor, and what a real account's
        // device window resolves to.
        activityMultiplier: 1.4,
      }),
    );
  });

  it('rejects an out-of-range activityMultiplier on a completed profile', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    for (const bad of [0.5, 3.0]) {
      await assertFails(
        setDoc(doc(db, 'users', 'alice'), {
          ...baseProfile(),
          profileCompleted: true,
          heightIn: 70,
          age: 33,
          sex: 'male',
          activityLevel: 'moderate',
          targetPaceLbsPerWeek: 1.0,
          activityMultiplier: bad, // outside the 1.0..2.5 sanity band
        }),
      );
    }
  });

  it('rejects a non-numeric activityMultiplier', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertFails(
      setDoc(doc(db, 'users', 'alice'), {
        ...baseProfile(),
        profileCompleted: true,
        heightIn: 70,
        age: 33,
        sex: 'male',
        activityLevel: 'moderate',
        targetPaceLbsPerWeek: 1.0,
        activityMultiplier: 'moderate',
      }),
    );
  });

  it('accepts the training settings on a completed profile', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    for (const trainingPhase of ['cut', 'maintenance', 'bulk']) {
      await assertSucceeds(
        setDoc(doc(db, 'users', 'alice'), {
          ...completedProfile(), trainingPhase, autoApplyProgression: true, volumeGateLb: 185,
        }),
      );
    }
    // The band edges.
    await assertSucceeds(setDoc(doc(db, 'users', 'alice'), { ...completedProfile(), volumeGateLb: 50 }));
    await assertSucceeds(setDoc(doc(db, 'users', 'alice'), { ...completedProfile(), volumeGateLb: 1000 }));
    await assertSucceeds(setDoc(doc(db, 'users', 'alice'), { ...completedProfile(), autoApplyProgression: false }));
    // Program v2.1 (2026-10-15): the dumbbell step and an accepted deload.
    await assertSucceeds(setDoc(doc(db, 'users', 'alice'), { ...completedProfile(), dumbbellHalfSteps: false, deloadStartedAt: Timestamp.now() }));
    // Protein-first mode (2026-11-20).
    await assertSucceeds(setDoc(doc(db, 'users', 'alice'), { ...completedProfile(), proteinFirst: true }));
    await assertSucceeds(setDoc(doc(db, 'users', 'alice'), { ...completedProfile(), proteinFirst: false }));
  });

  it('rejects malformed training settings on a completed profile', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    for (const extra of [
      { trainingPhase: 'recomp' },
      { trainingPhase: 1 },
      { autoApplyProgression: 'on' },
      { dumbbellHalfSteps: 'yes' },
      { proteinFirst: 'on' },
      { proteinFirst: 1 },
      { deloadStartedAt: '2026-10-16' },
      { volumeGateLb: 49 },
      { volumeGateLb: 1001 },
      { volumeGateLb: '185' },
    ]) {
      await assertFails(setDoc(doc(db, 'users', 'alice'), { ...completedProfile(), ...extra }));
    }
  });

  it('accepts travel periods on a completed profile, as a capped list', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const bolivia = {
      start: '2026-10-31', end: '2026-11-18', label: 'Bolivia', usualSteps: 6200,
      altitude: { place: 'Cochabamba', meters: 2577, arrival: '2026-11-01' },
    };
    await assertSucceeds(setDoc(doc(db, 'users', 'alice'), { ...completedProfile(), travelPeriods: [bolivia] }));
    await assertSucceeds(setDoc(doc(db, 'users', 'alice'), { ...completedProfile(), travelPeriods: [] }));
    await assertSucceeds(setDoc(doc(db, 'users', 'alice'), { ...completedProfile(), travelPeriods: Array(24).fill(bolivia) }));
    await assertFails(setDoc(doc(db, 'users', 'alice'), { ...completedProfile(), travelPeriods: Array(25).fill(bolivia) }));
    await assertFails(setDoc(doc(db, 'users', 'alice'), { ...completedProfile(), travelPeriods: bolivia }));
    await assertFails(setDoc(doc(db, 'users', 'alice'), { ...baseProfile(), travelPeriods: [bolivia] }));
  });

  it('accepts a one-time unit question on a completed profile (2026-11-05)', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const ask = { gym: 'Haven Gym', question: 'Haven dumbbells — kg or lb?', exerciseIds: ['a', 'b'], relabelSessionId: 's1' };
    await assertSucceeds(setDoc(doc(db, 'users', 'alice'), { ...completedProfile(), unitAsk: ask }));
    await assertFails(setDoc(doc(db, 'users', 'alice'), { ...completedProfile(), unitAsk: { ...ask, extra: 1 } }));
    await assertFails(setDoc(doc(db, 'users', 'alice'), { ...completedProfile(), unitAsk: { ...ask, exerciseIds: Array(41).fill('x') } }));
    await assertFails(setDoc(doc(db, 'users', 'alice'), { ...completedProfile(), unitAsk: 'kg' }));
  });

  it('accepts a gym-equipment note on a completed profile, and a client merge over it (2026-11-26)', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertSucceeds(setDoc(doc(db, 'users', 'alice'), { ...completedProfile(), gymEquipment: 'Paramount MP Series.' }));
    await assertSucceeds(setDoc(doc(db, 'users', 'alice'), { reminderHour: 9 }, { merge: true }));
    await assertFails(setDoc(doc(db, 'users', 'alice'), { ...completedProfile(), gymEquipment: 'x'.repeat(1001) }));
    await assertFails(setDoc(doc(db, 'users', 'alice'), { ...completedProfile(), gymEquipment: ['a'] }));
  });

  it('rejects training settings on an incomplete profile (only Settings writes them)', async () => {
    const db = authed('alice');
    await assertFails(setDoc(doc(db, 'users', 'alice'), { ...baseProfile(), trainingPhase: 'cut' }));
  });

  it('accepts an in-range proteinFloor on a completed profile', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertSucceeds(
      setDoc(doc(db, 'users', 'alice'), {
        ...baseProfile(),
        profileCompleted: true,
        heightIn: 70,
        age: 33,
        sex: 'male',
        activityLevel: 'moderate',
        targetPaceLbsPerWeek: 1.0,
        proteinFloor: 150,
      }),
    );
  });

  it('rejects an out-of-range proteinFloor on a completed profile', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertFails(
      setDoc(doc(db, 'users', 'alice'), {
        ...baseProfile(),
        profileCompleted: true,
        heightIn: 70,
        age: 33,
        sex: 'male',
        activityLevel: 'moderate',
        targetPaceLbsPerWeek: 1.0,
        proteinFloor: 1200, // above the 1000 g rule ceiling
      }),
    );
  });

  it('rejects a zero proteinFloor — "off" is an absent field, not 0', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertFails(
      setDoc(doc(db, 'users', 'alice'), {
        ...baseProfile(),
        profileCompleted: true,
        heightIn: 70,
        age: 33,
        sex: 'male',
        activityLevel: 'moderate',
        targetPaceLbsPerWeek: 1.0,
        proteinFloor: 0,
      }),
    );
  });

  it('accepts a completed profile with no proteinFloor at all', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertSucceeds(
      setDoc(doc(db, 'users', 'alice'), {
        ...baseProfile(),
        profileCompleted: true,
        heightIn: 70,
        age: 33,
        sex: 'male',
        activityLevel: 'moderate',
        targetPaceLbsPerWeek: 1.0,
      }),
    );
  });

  it('accepts a catalog exercise carrying a seedKey', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertSucceeds(
      addDoc(collection(db, 'users', 'alice', 'exercises'), {
        name: 'Barbell Bench Press',
        muscles: ['chest', 'triceps'],
        defaultCues: ['Retract scapula'],
        logStyle: 'weight-reps',
        seedKey: 'barbell-bench-press',
        createdAt: Timestamp.now(),
      }),
    );
  });

  it('accepts the progression-engine equipment fields on a catalog exercise', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertSucceeds(
      addDoc(collection(db, 'users', 'alice', 'exercises'), {
        name: 'Chest Dip (forward lean)',
        muscles: ['chest'],
        defaultCues: [],
        logStyle: 'weight-reps',
        availableLoads: [20, 30, 40, 50],
        assisted: true,
        createdAt: Timestamp.now(),
      }),
    );
  });

  it('accepts the ADR-0039 lift settings: an effort standard and a manual rep band', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertSucceeds(
      addDoc(collection(db, 'users', 'alice', 'exercises'), {
        name: 'Smith squat',
        effortStandard: 'rir1',
        targetRepBand: { addLoadAt: 12, holdLo: 10, holdHi: 11 },
        createdAt: Timestamp.now(),
      }),
    );
    await assertSucceeds(
      addDoc(collection(db, 'users', 'alice', 'exercises'), {
        name: 'Seated Cable Row', effortStandard: 'failure', createdAt: Timestamp.now(),
      }),
    );
    // Program v2.2 (2026-10-22): two reps in reserve.
    await assertSucceeds(
      addDoc(collection(db, 'users', 'alice', 'exercises'), {
        name: 'DB Romanian deadlift', effortStandard: 'rir2', setStructure: 'straight', createdAt: Timestamp.now(),
      }),
    );
    // repBandFrom(1): every edge collapses to 1 and the order still holds.
    await assertSucceeds(
      addDoc(collection(db, 'users', 'alice', 'exercises'), {
        name: 'Dips', targetRepBand: { addLoadAt: 1, holdLo: 1, holdHi: 1 }, createdAt: Timestamp.now(),
      }),
    );
  });

  it('rejects an unknown effort standard and a malformed or out-of-order rep band', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const bad = (extra: Record<string, unknown>) =>
      assertFails(addDoc(collection(db, 'users', 'alice', 'exercises'), { name: 'X', createdAt: Timestamp.now(), ...extra }));
    await bad({ effortStandard: 'rir3' });
    await bad({ effortStandard: 2 });
    await bad({ targetRepBand: 12 });
    await bad({ targetRepBand: { addLoadAt: 12 } });
    await bad({ targetRepBand: { addLoadAt: 12, holdLo: 10, holdHi: 11, extra: 1 } });
    await bad({ targetRepBand: { addLoadAt: 12.5, holdLo: 10, holdHi: 11 } });
    await bad({ targetRepBand: { addLoadAt: 9, holdLo: 10, holdHi: 11 } });
    await bad({ targetRepBand: { addLoadAt: 12, holdLo: 0, holdHi: 11 } });
    await bad({ targetRepBand: { addLoadAt: 101, holdLo: 99, holdHi: 100 } });
  });

  it('accepts the rewritten engine\'s per-lift configuration on a catalog exercise', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    for (const category of ['compound', 'isolation', 'core', 'bodyweight']) {
      await assertSucceeds(
        addDoc(collection(db, 'users', 'alice', 'exercises'), {
          name: `Lift ${category}`, category, createdAt: Timestamp.now(),
        }),
      );
    }
    await assertSucceeds(
      addDoc(collection(db, 'users', 'alice', 'exercises'), {
        name: 'Smith squat',
        category: 'compound',
        repRange: { min: 6, max: 12 },
        availableLoads: [5, 10, 15],
        smithBarEffectiveLb: 15,
        microplates: true,
        createdAt: Timestamp.now(),
      }),
    );
    // The edges: a one-rep range, 1..100, a bar that counts for nothing,
    // and a bodyweight lift that takes added load.
    await assertSucceeds(
      addDoc(collection(db, 'users', 'alice', 'exercises'), {
        name: 'Pull-up', category: 'bodyweight', repRange: { min: 1, max: 1 },
        loadable: true, microplates: false, createdAt: Timestamp.now(),
      }),
    );
    await assertSucceeds(
      addDoc(collection(db, 'users', 'alice', 'exercises'), {
        name: 'Edge', repRange: { min: 1, max: 100 }, smithBarEffectiveLb: 0, createdAt: Timestamp.now(),
      }),
    );
    await assertSucceeds(
      addDoc(collection(db, 'users', 'alice', 'exercises'), {
        name: 'Edge high', smithBarEffectiveLb: 200, createdAt: Timestamp.now(),
      }),
    );
  });

  it('accepts a per-gym unit memory on a catalog exercise, as a small map (2026-11-05)', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const col = collection(db, 'users', 'alice', 'exercises');
    await assertSucceeds(addDoc(col, { name: 'X', createdAt: Timestamp.now(), unitByGym: { home: 'lb', 'Haven Gym': 'kg' } }));
    await assertFails(addDoc(col, { name: 'X', createdAt: Timestamp.now(), unitByGym: 'kg' }));
    await assertFails(addDoc(col, { name: 'X', createdAt: Timestamp.now(), unitByGym: Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`g${i}`, 'kg'])) }));
  });

  it('rejects a malformed per-lift configuration', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const bad = (extra: Record<string, unknown>) =>
      assertFails(addDoc(collection(db, 'users', 'alice', 'exercises'), { name: 'X', createdAt: Timestamp.now(), ...extra }));
    await bad({ category: 'accessory' });
    await bad({ category: 1 });
    await bad({ repRange: 8 });
    await bad({ repRange: { min: 8 } });
    await bad({ repRange: { min: 8, max: 12, extra: 1 } });
    await bad({ repRange: { min: 8.5, max: 12 } });
    await bad({ repRange: { min: 12, max: 8 } });
    await bad({ repRange: { min: 0, max: 8 } });
    await bad({ repRange: { min: 8, max: 101 } });
    await bad({ smithBarEffectiveLb: -1 });
    await bad({ smithBarEffectiveLb: 201 });
    await bad({ smithBarEffectiveLb: '15' });
    await bad({ loadable: 'yes' });
    await bad({ microplates: 1 });
  });

  it('accepts every ADR-0040 set structure on a catalog exercise, and absence', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    for (const setStructure of
      ['straight', 'myoreps', 'rest-pause', 'cluster', 'drop', 'superset', 'hit']) {
      await assertSucceeds(
        addDoc(collection(db, 'users', 'alice', 'exercises'), {
          name: `Lift ${setStructure}`, setStructure, createdAt: Timestamp.now(),
        }),
      );
    }
    // Absent is the migration path (ADR-0040 decision 2): the engine infers.
    await assertSucceeds(
      addDoc(collection(db, 'users', 'alice', 'exercises'), {
        name: 'No structure stated', createdAt: Timestamp.now(),
      }),
    );
  });

  it('rejects an unknown or malformed set structure', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const bad = (extra: Record<string, unknown>) =>
      assertFails(addDoc(collection(db, 'users', 'alice', 'exercises'), { name: 'X', createdAt: Timestamp.now(), ...extra }));
    await bad({ setStructure: 'myo-reps' });   // the spelling the engine does not use
    await bad({ setStructure: 'restpause' });
    await bad({ setStructure: '' });
    await bad({ setStructure: 7 });
    await bad({ setStructure: ['straight'] });
  });

  it('rejects a non-list availableLoads and a non-bool assisted', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertFails(
      addDoc(collection(db, 'users', 'alice', 'exercises'), {
        name: 'Smith squat', availableLoads: 5, createdAt: Timestamp.now(),
      }),
    );
    await assertFails(
      addDoc(collection(db, 'users', 'alice', 'exercises'), {
        name: 'Dips', assisted: 'yes', createdAt: Timestamp.now(),
      }),
    );
  });

  it('rejects a catalog exercise with a non-string seedKey', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertFails(
      addDoc(collection(db, 'users', 'alice', 'exercises'), {
        name: 'Barbell Bench Press',
        seedKey: 42,
        createdAt: Timestamp.now(),
      }),
    );
  });

  it('accepts a workout template carrying a seedKey', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertSucceeds(
      addDoc(collection(db, 'users', 'alice', 'workoutTemplates'), {
        name: 'Push Day',
        exercises: [],
        seedKey: 'push-day',
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
      }),
    );
  });

  // ── Cardio blocks on sessions + templates (ADR-0025) ──
  // `isValidWorkoutSession` validates with hasOnly(), which is an ALLOW-LIST:
  // before this rule shipped, a session carrying `cardio` was not partially
  // accepted and the field was not silently stripped — the ENTIRE write was
  // rejected, logged strength sets included. The dev app talks to PROD
  // Firestore, so these must be deployed before any client writes the field.

  const validSession = (extra: Record<string, unknown> = {}) => ({
    status: 'completed',
    timestamp: Timestamp.now(),
    exercises: [],
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
    ...extra,
  });

  const validTemplate = (extra: Record<string, unknown> = {}) => ({
    name: 'Push Day',
    exercises: [],
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
    ...extra,
  });

  const cardioBlock = () => ({
    modality: 'run',
    durationSec: 1930,
    distanceM: 8046,
    avgHr: 148,
    source: 'manual',
  });

  it('accepts a template time cap, and only its two fields (2026-11-05)', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const col = collection(db, 'users', 'alice', 'workoutTemplates');
    await assertSucceeds(addDoc(col, validTemplate({ timeCap: { minutes: 65, drop: ['3rd lateral', '2nd rear delt', 'leg curl'] } })));
    await assertFails(addDoc(col, validTemplate({ timeCap: { minutes: 65, drop: [], extra: 1 } })));
    await assertFails(addDoc(col, validTemplate({ timeCap: { minutes: 0, drop: [] } })));
    await assertFails(addDoc(col, validTemplate({ timeCap: { minutes: 65, drop: 'leg curl' } })));
  });

  it('accepts template tags + expectedMin, a session reentryRule, catalog pickerHidden/context and a homePlan (2026-11-18)', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const tpls = collection(db, 'users', 'alice', 'workoutTemplates');
    const ref = await assertSucceeds(addDoc(tpls, validTemplate({ tags: ['travel kit'], expectedMin: 60 })));
    // Unarchive / archive by the app re-validates the whole doc.
    await assertSucceeds(updateDoc(ref, { archivedAt: serverTimestamp(), updatedAt: serverTimestamp() }));
    await assertFails(addDoc(tpls, validTemplate({ tags: 'travel kit' })));
    await assertFails(addDoc(tpls, validTemplate({ tags: Array(11).fill('x') })));
    await assertFails(addDoc(tpls, validTemplate({ expectedMin: 0 })));
    await assertFails(addDoc(tpls, validTemplate({ expectedMin: '60' })));

    const ses = collection(db, 'users', 'alice', 'workoutSessions');
    await assertSucceeds(addDoc(ses, validSession({ reentry: 'post-travel', reentryRule: { loadPct: 10, rir: 2, label: 'Re-entry — legs: −10%, RIR 2' } })));
    await assertSucceeds(addDoc(ses, validSession({ reentry: 'post-travel', reentryRule: { loadPct: 5, round: 'nearest' } })));
    await assertFails(addDoc(ses, validSession({ reentryRule: { loadPct: 60 } })));
    await assertFails(addDoc(ses, validSession({ reentryRule: { loadPct: 5, rir: 1.5 } })));
    await assertFails(addDoc(ses, validSession({ reentryRule: { loadPct: 5, round: 'up' } })));
    await assertFails(addDoc(ses, validSession({ reentryRule: { loadPct: 5, extra: true } })));

    const exs = collection(db, 'users', 'alice', 'exercises');
    const ex = { name: 'Seated Leg Curl', muscles: ['hamstrings'], defaultCues: [], createdAt: Timestamp.now() };
    await assertSucceeds(addDoc(exs, { ...ex, pickerHidden: true, context: 'Haven' }));
    await assertFails(addDoc(exs, { ...ex, pickerHidden: 'yes' }));
    await assertFails(addDoc(exs, { ...ex, context: 'x'.repeat(41) }));

    await assertSucceeds(setDoc(doc(db, 'users', 'alice'), { ...completedProfile(), homePlan: { label: 'Home v2.4', trainingDays: [1, 3, 5] } }));
    await assertFails(setDoc(doc(db, 'users', 'alice'), { ...completedProfile(), homePlan: 'v2.4' }));
  });

  it('accepts gymBusy and a one-off template, and lets the client archive one (2026-11-16)', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const col = collection(db, 'users', 'alice', 'workoutTemplates');
    const ref = await assertSucceeds(addDoc(col, validTemplate({ gymBusy: true, oneOff: { archiveOn: '2026-11-19' } })));
    // The app's auto-archive is an update of THIS doc: the whole doc is re-validated.
    await assertSucceeds(updateDoc(ref, { archivedAt: serverTimestamp(), updatedAt: serverTimestamp() }));
    await assertFails(addDoc(col, validTemplate({ gymBusy: 'yes' })));
    await assertFails(addDoc(col, validTemplate({ oneOff: { archiveOn: '19/11/2026' } })));
    await assertFails(addDoc(col, validTemplate({ oneOff: { archiveOn: '2026-11-19', extra: 1 } })));
    await assertFails(addDoc(col, validTemplate({ oneOff: '2026-11-19' })));
  });

  it('accepts re-entry and not-comparable sessions (travel mode), enumerated', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const col = collection(db, 'users', 'alice', 'workoutSessions');
    await assertSucceeds(addDoc(col, validSession({ reentry: 'travel', notComparable: true })));
    await assertSucceeds(addDoc(col, validSession({ reentry: 'post-travel' })));
    await assertFails(addDoc(col, validSession({ reentry: 'holiday' })));
    await assertFails(addDoc(col, validSession({ reentry: true })));
    await assertFails(addDoc(col, validSession({ notComparable: 'yes' })));
  });

  it('accepts paused sessions, segments and a partial close (pause / resume)', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const col = collection(db, 'users', 'alice', 'workoutSessions');
    const t = Timestamp.now();
    await assertSucceeds(addDoc(col, validSession({ status: 'paused', segments: [{ start: t, end: t }] })));
    await assertSucceeds(addDoc(col, validSession({ segments: [{ start: t, end: t }, { start: t }], partial: { closedAt: t, skipped: ['E1 Skull Crusher'] } })));
    await assertFails(addDoc(col, validSession({ status: 'partial' })));
    await assertFails(addDoc(col, validSession({ segments: 'one' })));
    await assertFails(addDoc(col, validSession({ segments: Array.from({ length: 21 }, () => ({ start: t })) })));
    await assertFails(addDoc(col, validSession({ partial: { closedAt: t, skipped: [], extra: 1 } })));
    await assertFails(addDoc(col, validSession({ partial: { closedAt: 'tonight', skipped: [] } })));
    // A corrected duration says how (2026-11-05).
    await assertSucceeds(addDoc(col, validSession({ durationMin: 43, durationNote: 'auto-corrected: 901 → 43 min' })));
    await assertFails(addDoc(col, validSession({ durationNote: 901 })));
    await assertFails(addDoc(col, validSession({ durationNote: 'x'.repeat(301) })));
    // A note on the whole session (2026-11-10), and the auto-stop's per-set
    // `loggedAt` (inside `exercises`, not validated per set).
    await assertSucceeds(addDoc(col, validSession({ sessionNote: 'machines busy — supersets done out of order' })));
    await assertFails(addDoc(col, validSession({ sessionNote: 7 })));
    await assertFails(addDoc(col, validSession({ sessionNote: 'x'.repeat(501) })));
  });

  it('a session carries its template label and the draft marker (2026-11-26)', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const col = collection(db, 'users', 'alice', 'workoutSessions');
    await assertSucceeds(addDoc(col, validSession({ templateVersion: 'v2.4', programVersion: 'v2' })));
    await assertSucceeds(addDoc(col, validSession({ templateVersion: 'v2' })));
    await assertFails(addDoc(col, validSession({ templateVersion: '' })));
    await assertFails(addDoc(col, validSession({ templateVersion: 'v'.repeat(17) })));
    await assertFails(addDoc(col, validSession({ templateVersion: 'v2.4', programVersion: 'v2.4' })));
  });

  it('accepts a workout session with no cardio field at all', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertSucceeds(
      addDoc(collection(db, 'users', 'alice', 'workoutSessions'), validSession()),
    );
  });

  it('accepts a workout session carrying an empty cardio list', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertSucceeds(
      addDoc(collection(db, 'users', 'alice', 'workoutSessions'), validSession({ cardio: [] })),
    );
  });

  it('accepts a strength session that also carries a cardio finisher', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertSucceeds(
      addDoc(
        collection(db, 'users', 'alice', 'workoutSessions'),
        validSession({
          exercises: [{ exerciseId: 'x1', name: 'Bench Press', cues: [], sets: [] }],
          cardio: [cardioBlock()],
        }),
      ),
    );
  });

  it('accepts a standalone cardio session — zero exercises, one block', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertSucceeds(
      addDoc(
        collection(db, 'users', 'alice', 'workoutSessions'),
        validSession({ exercises: [], cardio: [cardioBlock()] }),
      ),
    );
  });

  it('rejects a workout session with more than 20 cardio blocks', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertFails(
      addDoc(
        collection(db, 'users', 'alice', 'workoutSessions'),
        validSession({ cardio: Array.from({ length: 21 }, cardioBlock) }),
      ),
    );
  });

  it('rejects a workout session whose cardio is a map, not a list', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertFails(
      addDoc(
        collection(db, 'users', 'alice', 'workoutSessions'),
        validSession({ cardio: { modality: 'run', durationSec: 1930 } }),
      ),
    );
  });

  // The allow-list must stay closed. If widening it for `cardio` had been done
  // by dropping hasOnly rather than extending it, every test above would still
  // pass and this one would not.
  it('still rejects a workout session carrying an unknown sibling field', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertFails(
      addDoc(
        collection(db, 'users', 'alice', 'workoutSessions'),
        validSession({ cardio: [cardioBlock()], vo2max: 51.2 }),
      ),
    );
  });

  it('accepts a workout template prescribing cardio blocks', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertSucceeds(
      addDoc(
        collection(db, 'users', 'alice', 'workoutTemplates'),
        validTemplate({ cardioBlocks: [{ modality: 'run', targetDurationSec: 1800 }] }),
      ),
    );
  });

  it('rejects a workout template with more than 20 cardio blocks', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertFails(
      addDoc(
        collection(db, 'users', 'alice', 'workoutTemplates'),
        validTemplate({
          cardioBlocks: Array.from({ length: 21 }, () => ({
            modality: 'run',
            targetDurationSec: 1800,
          })),
        }),
      ),
    );
  });

  it('rejects a workout template whose cardioBlocks is a string', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertFails(
      addDoc(
        collection(db, 'users', 'alice', 'workoutTemplates'),
        validTemplate({ cardioBlocks: 'run 30 min' }),
      ),
    );
  });

  // ── dailySleep provenance (manual vs imported) ──
  //
  // `source` is what lets an automatic import decline to overwrite a night the
  // user typed. Enforcing the enum in rules is the point: a free-form string
  // would let an importer claim `manual` and defeat the protection, and rules
  // are the only access-control layer this app has.

  it('accepts a dailySleep doc with no source — every doc written before 2026-08-24', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertSucceeds(
      setDoc(doc(db, 'users', 'alice', 'dailySleep', '2026-08-24'), { hours: 7.5 }),
    );
  });

  it.each(['manual', 'import'])('accepts a dailySleep source of %s', async (source) => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertSucceeds(
      setDoc(doc(db, 'users', 'alice', 'dailySleep', '2026-08-24'), { hours: 7.5, source }),
    );
  });

  it('rejects a dailySleep source outside the enum', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertFails(
      setDoc(doc(db, 'users', 'alice', 'dailySleep', '2026-08-24'), {
        hours: 7.5,
        source: 'oura',
      }),
    );
  });

  it('rejects an unknown field alongside dailySleep hours', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertFails(
      setDoc(doc(db, 'users', 'alice', 'dailySleep', '2026-08-24'), { hours: 7.5, note: 'x' }),
    );
  });

  // ── healthTombstones (2026-10-20): server-written, owner-readable ──

  it('lets the owner read their health tombstones and nobody write one', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertSucceeds(getDocs(collection(db, 'users', 'alice', 'healthTombstones')));
    await assertFails(setDoc(doc(db, 'users', 'alice', 'healthTombstones', 'X'), { sourceId: 'X' }));
    await assertFails(deleteDoc(doc(db, 'users', 'alice', 'healthTombstones', 'X')));
    await assertFails(getDocs(collection(authed('bob'), 'users', 'alice', 'healthTombstones')));
  });

  // ── dailyHunger (2026-10-20): one whole number 0–10 per day ──

  it.each([0, 7, 10])('accepts an evening hunger rating of %s', async (level) => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertSucceeds(setDoc(doc(db, 'users', 'alice', 'dailyHunger', '2026-10-20'), { level }));
  });

  it('lets the owner edit the day\'s rating (same doc, new value)', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertSucceeds(setDoc(doc(db, 'users', 'alice', 'dailyHunger', '2026-10-20'), { level: 8 }));
    await assertSucceeds(setDoc(doc(db, 'users', 'alice', 'dailyHunger', '2026-10-20'), { level: 5 }));
  });

  it.each([[-1], [11], [6.5], ['7']])('rejects an evening hunger rating of %p', async (level) => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertFails(setDoc(doc(db, 'users', 'alice', 'dailyHunger', '2026-10-20'), { level }));
  });

  it('rejects an unknown field beside the hunger level, and another user\'s write', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertFails(setDoc(doc(db, 'users', 'alice', 'dailyHunger', '2026-10-20'), { level: 5, note: 'x' }));
    await assertFails(setDoc(doc(authed('bob'), 'users', 'alice', 'dailyHunger', '2026-10-20'), { level: 5 }));
  });

  // ── dailyLogged (2026-10-24): "Day fully logged?", { complete, updatedAt } ──

  it.each([true, false])('accepts a day marked complete: %s, and lets the owner read it back', async (complete) => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const ref = doc(db, 'users', 'alice', 'dailyLogged', '2026-10-24');
    await assertSucceeds(setDoc(ref, { complete, updatedAt: serverTimestamp() }));
    await assertSucceeds(getDoc(ref));
  });

  it('lets the owner flip the answer and clear it (unset is a delete)', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const ref = doc(db, 'users', 'alice', 'dailyLogged', '2026-10-24');
    await assertSucceeds(setDoc(ref, { complete: true, updatedAt: serverTimestamp() }));
    await assertSucceeds(setDoc(ref, { complete: false, updatedAt: serverTimestamp() }));
    await assertSucceeds(deleteDoc(ref));
  });

  it.each([
    [{ complete: 'yes', updatedAt: 'server' }],
    [{ complete: 1, updatedAt: 'server' }],
    [{ complete: true }],
    [{ updatedAt: 'server' }],
    [{ complete: true, updatedAt: 'server', kcal: 900 }],
  ])('rejects a dailyLogged doc shaped %p', async (shape) => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const data: Record<string, unknown> = { ...shape };
    if (data.updatedAt === 'server') data.updatedAt = serverTimestamp();
    await assertFails(setDoc(doc(db, 'users', 'alice', 'dailyLogged', '2026-10-24'), data));
  });

  it('rejects a client-chosen updatedAt and a doc id that is not a day', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertFails(
      setDoc(doc(db, 'users', 'alice', 'dailyLogged', '2026-10-24'), { complete: true, updatedAt: Timestamp.fromMillis(0) }),
    );
    await assertFails(
      setDoc(doc(db, 'users', 'alice', 'dailyLogged', 'yesterday'), { complete: true, updatedAt: serverTimestamp() }),
    );
  });

  it('keeps dailyLogged owner-only: another user cannot read, write or clear it', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await setDoc(doc(db, 'users', 'alice', 'dailyLogged', '2026-10-24'), { complete: true, updatedAt: serverTimestamp() });
    const bob = authed('bob');
    await assertFails(getDoc(doc(bob, 'users', 'alice', 'dailyLogged', '2026-10-24')));
    await assertFails(getDocs(collection(bob, 'users', 'alice', 'dailyLogged')));
    await assertFails(setDoc(doc(bob, 'users', 'alice', 'dailyLogged', '2026-10-24'), { complete: false, updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(doc(bob, 'users', 'alice', 'dailyLogged', '2026-10-24')));
  });

  // ── settings/cloudExport (2026-12-14): the scheduled cloud export ──
  const cloudSettings = (over: Record<string, unknown> = {}) => ({
    enabled: true,
    provider: 'onedrive',
    folderPath: 'Family/Health/Gabriel/Ignia Exports',
    localTime: '03:00',
    timeZone: 'America/Puerto_Rico',
    keep: 30,
    jsonTwin: false,
    updatedAt: serverTimestamp(),
    ...over,
  });

  it('accepts a whole cloud-export settings doc; the owner reads, changes and deletes it', async () => {
    const db = authed('alice');
    const ref = doc(db, 'users', 'alice', 'settings', 'cloudExport');
    await assertSucceeds(setDoc(ref, cloudSettings()));
    await assertSucceeds(getDoc(ref));
    await assertSucceeds(setDoc(ref, cloudSettings({ enabled: false, keep: 365, jsonTwin: true, timeZone: 'America/Argentina/Buenos_Aires' })));
    await assertSucceeds(setDoc(ref, cloudSettings({ keep: 1, localTime: '23:59', folderPath: 'Ignia' })));
    await assertSucceeds(deleteDoc(ref));
  });

  it.each([
    ['an unknown key', { token: 'x' }],
    ['keep 0', { keep: 0 }],
    ['keep 366', { keep: 366 }],
    ['keep 1.5', { keep: 1.5 }],
    ['24:00', { localTime: '24:00' }],
    ['3:00', { localTime: '3:00' }],
    ['a .. segment', { folderPath: 'a/../b' }],
    ['a leading ..', { folderPath: '../b' }],
    ['a colon', { folderPath: 'C:/x' }],
    ['a backslash', { folderPath: 'a\\b' }],
    ['an empty path', { folderPath: '' }],
    ['a 401-char path', { folderPath: 'x'.repeat(401) }],
    ['an unknown provider', { provider: 'box' }],
    ['a zone with a space', { timeZone: 'America/New York' }],
    ['a string enabled', { enabled: 'yes' }],
    ['a client updatedAt', { updatedAt: Timestamp.fromMillis(0) }],
  ])('rejects cloud-export settings with %s', async (_label, over) => {
    await assertFails(setDoc(doc(authed('alice'), 'users', 'alice', 'settings', 'cloudExport'), cloudSettings(over)));
  });

  it('rejects a cloud-export settings doc missing a key, and any other settings doc id', async () => {
    const { keep: _k, ...noKeep } = cloudSettings();
    await assertFails(setDoc(doc(authed('alice'), 'users', 'alice', 'settings', 'cloudExport'), noKeep));
    await assertFails(setDoc(doc(authed('alice'), 'users', 'alice', 'settings', 'other'), cloudSettings()));
  });

  it('keeps cloud-export settings owner-only', async () => {
    await setDoc(doc(authed('alice'), 'users', 'alice', 'settings', 'cloudExport'), cloudSettings());
    const bob = authed('bob');
    await assertFails(getDoc(doc(bob, 'users', 'alice', 'settings', 'cloudExport')));
    await assertFails(setDoc(doc(bob, 'users', 'alice', 'settings', 'cloudExport'), cloudSettings()));
    await assertFails(deleteDoc(doc(bob, 'users', 'alice', 'settings', 'cloudExport')));
  });

  it('denies every client the cloud-export token, run state and ledger; status is owner-read, server-write', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'cloudExportTokens/alice'), { uid: 'alice', refreshToken: 'rt_secret' });
      await setDoc(doc(ctx.firestore(), 'users/alice/private/cloudExport'), { ledger: [] });
      await setDoc(doc(ctx.firestore(), 'users/alice/integrations/cloudExport'), { connected: true });
    });
    const alice = authed('alice');
    await assertFails(getDoc(doc(alice, 'cloudExportTokens/alice')));
    await assertFails(getDocs(collection(alice, 'cloudExportTokens')));
    await assertFails(setDoc(doc(alice, 'cloudExportTokens/alice'), { refreshToken: 'forged' }));
    await assertFails(getDoc(doc(alice, 'users/alice/private/cloudExport')));
    await assertFails(setDoc(doc(alice, 'users/alice/private/cloudExport'), { ledger: [{ itemId: 'foreign' }] }));
    await assertSucceeds(getDoc(doc(alice, 'users/alice/integrations/cloudExport')));
    await assertFails(setDoc(doc(alice, 'users/alice/integrations/cloudExport'), { connected: true, attention: null }));
    await assertFails(getDoc(doc(authed('bob'), 'users/alice/integrations/cloudExport')));
  });

  // ── workoutTemplates notes cap (2026-10-08) ──
  // The owner's templates carry 2.8–4.1k chars of dated history; at a 2,000
  // cap every client save of them was refused.
  const tplDoc = (notes: string) => ({
    name: 'Push Day', notes, exercises: [], restMiniSec: 10, restClusterSec: 150,
    createdAt: new Date(), updatedAt: new Date(),
  });
  it('accepts a template whose notes are 4,095 chars (the owner\'s Push Day)', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertSucceeds(setDoc(doc(db, 'users', 'alice', 'workoutTemplates', 't1'), tplDoc('x'.repeat(4095))));
  });
  it('still rejects template notes over 10,000 chars', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertFails(setDoc(doc(db, 'users', 'alice', 'workoutTemplates', 't1'), tplDoc('x'.repeat(10001))));
  });

  // ── templateVersion (Program v2.2, 2026-10-22) ──
  // Written by the admin SDK; it must not make the CLIENT's next save fail.
  it('accepts a template carrying templateVersion, and a client merge-save over it', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const ref = doc(db, 'users', 'alice', 'workoutTemplates', 't1');
    await assertSucceeds(setDoc(ref, { ...tplDoc('n'), templateVersion: 'v2.2' }));
    await assertSucceeds(setDoc(ref, { name: 'Leg Day', exercises: [], updatedAt: new Date() }, { merge: true }));
  });
  it('rejects a templateVersion that is not a short string', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const ref = doc(db, 'users', 'alice', 'workoutTemplates', 't1');
    await assertFails(setDoc(ref, { ...tplDoc('n'), templateVersion: 2.2 }));
    await assertFails(setDoc(ref, { ...tplDoc('n'), templateVersion: '' }));
    await assertFails(setDoc(ref, { ...tplDoc('n'), templateVersion: 'v'.repeat(17) }));
  });

  // ── archivedAt (2026-10-24): archive, never delete ──
  it('archives a template with a server timestamp and unarchives it by deleting the field', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const ref = doc(db, 'users', 'alice', 'workoutTemplates', 't1');
    await assertSucceeds(setDoc(ref, tplDoc('n')));
    await assertSucceeds(updateDoc(ref, { archivedAt: serverTimestamp(), updatedAt: serverTimestamp() }));
    // A client merge-save of an archived template still passes.
    await assertSucceeds(setDoc(ref, { name: 'Leg Day', exercises: [], updatedAt: new Date() }, { merge: true }));
    await assertSucceeds(updateDoc(ref, { archivedAt: deleteField(), updatedAt: serverTimestamp() }));
  });
  it('accepts a template created already archived', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertSucceeds(setDoc(doc(db, 'users', 'alice', 'workoutTemplates', 't1'), { ...tplDoc('n'), archivedAt: new Date() }));
  });
  it('rejects an archivedAt that is not a timestamp', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const ref = doc(db, 'users', 'alice', 'workoutTemplates', 't1');
    await assertFails(setDoc(ref, { ...tplDoc('n'), archivedAt: true }));
    await assertFails(setDoc(ref, { ...tplDoc('n'), archivedAt: '2026-10-24' }));
    await assertFails(setDoc(ref, { ...tplDoc('n'), archivedAt: null }));
  });

  // ── templateDrafts (2026-10-11): superset drafts ──
  const body = (name: string) => ({ name, exercises: [{ exerciseId: 'e1', name: 'DB Flat Press', plannedSets: [], supersetGroup: 'A', pairPosition: 1 }] });
  const draftDoc = (over: Record<string, unknown> = {}) => ({
    draftOf: 't1', label: 'Push Day — superset draft', status: 'draft', template: body('Push Day'),
    createdAt: new Date(), updatedAt: new Date(), ...over,
  });
  it('lets the owner create, activate and delete a template draft', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const ref = doc(db, 'users', 'alice', 'templateDrafts', 'd1');
    await assertSucceeds(setDoc(ref, draftDoc()));
    await assertSucceeds(setDoc(ref, draftDoc({ status: 'active', previous: body('Push Day'), activatedAt: '2026-10-11T15:00:00.000Z' })));
    await assertSucceeds(deleteDoc(ref));
  });
  it('rejects a draft with an unknown status, a stray field, or no template', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const ref = doc(db, 'users', 'alice', 'templateDrafts', 'd1');
    await assertFails(setDoc(ref, draftDoc({ status: 'live' })));
    await assertFails(setDoc(ref, draftDoc({ owner: 'x' })));
    const { template: _t, ...noTemplate } = draftDoc();
    await assertFails(setDoc(ref, noTemplate));
  });
  it('keeps another user out of a template draft', async () => {
    const owner = authed('alice');
    await setDoc(doc(owner, 'users', 'alice'), baseProfile());
    await setDoc(doc(owner, 'users', 'alice', 'templateDrafts', 'd1'), draftDoc());
    const db = authed('mallory');
    await assertFails(getDoc(doc(db, 'users', 'alice', 'templateDrafts', 'd1')));
    await assertFails(setDoc(doc(db, 'users', 'alice', 'templateDrafts', 'd2'), draftDoc()));
  });

  // ── Program v2 (2026-10-11) ──
  it('accepts a Program v2 draft: program, reason, kept baselines, the one-time automatic switch', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const ref = doc(db, 'users', 'alice', 'templateDrafts', 'v2push');
    await assertSucceeds(setDoc(ref, draftDoc({
      program: 'v2', reason: 'Program v2: Push supersets, Lateral ×2', keepBaselines: ['e9'],
      autoActivate: { afterTemplateId: 't1', after: '2026-10-11T22:00:00.000Z' },
    })));
    await assertSucceeds(setDoc(ref, draftDoc({
      program: 'v2', reason: 'Program v2: Push supersets, Lateral ×2', status: 'active', previous: body('Push Day'),
      activatedAt: '2026-10-13T19:00:00.000Z', autoActivatedAt: '2026-10-13T19:00:00.000Z',
    })));
  });
  it('rejects a draft with an unknown program, or an autoActivate with stray keys', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const ref = doc(db, 'users', 'alice', 'templateDrafts', 'v2push');
    await assertFails(setDoc(ref, draftDoc({ program: 'v3' })));
    await assertFails(setDoc(ref, draftDoc({ autoActivate: { afterTemplateId: 't1', after: 'x', by: 'me' } })));
  });
  it('accepts dismissedSourceIds as a list of at most 50 (2026-10-15)', async () => {
    // Imported cardio blocks the user removed: the import skips these ids.
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const col = collection(db, 'users', 'alice', 'workoutSessions');
    await assertSucceeds(addDoc(col, validSession({ dismissedSourceIds: ['24D8F0AB-583D-46D3-8E78-C735547D0358'] })));
    await assertFails(addDoc(col, validSession({ dismissedSourceIds: 'one' })));
    await assertFails(addDoc(col, validSession({ dismissedSourceIds: Array.from({ length: 51 }, (_, i) => `id${i}`) })));
  });

  it('accepts a session deload flag as a bool only (Program v2.1)', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const col = collection(db, 'users', 'alice', 'workoutSessions');
    await assertSucceeds(addDoc(col, validSession({ deload: true })));
    await assertFails(addDoc(col, validSession({ deload: 'yes' })));
  });

  it('accepts a session templateVersion as a short label (v1, v2, v2.4) and nothing else', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const col = collection(db, 'users', 'alice', 'workoutSessions');
    await assertSucceeds(addDoc(col, validSession({ templateVersion: 'v2' })));
    await assertSucceeds(addDoc(col, validSession({ templateVersion: 'v1' })));
    await assertFails(addDoc(col, validSession({ templateVersion: 2 })));
  });
  it('accepts bedtime / wake time on a dailySleep doc as HH:MM, and refuses anything else', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const ref = doc(db, 'users', 'alice', 'dailySleep', '2026-10-11');
    await assertSucceeds(setDoc(ref, { hours: 6.8, source: 'manual', bedtime: '23:40', wakeTime: '06:25' }));
    await assertSucceeds(setDoc(ref, { hours: 7.1, wakeTime: '07:05' }));
    await assertFails(setDoc(ref, { hours: 7.1, bedtime: '24:10' }));
    await assertFails(setDoc(ref, { hours: 7.1, wakeTime: '7:5' }));
    await assertFails(setDoc(ref, { hours: 7.1, bedtime: 2340 }));
  });

  // ── dailyTargets (2026-10-08): the targets in effect each day ──
  const targetDoc = (over: Record<string, unknown> = {}) => ({
    date: '2026-10-09', kcalTarget: 1850, kcalSource: 'auto', proteinTarget: 140, proteinSource: 'user',
    maintenanceEstimate: 2023, maintenanceSource: 'measured',
    basis: { weightLb: 153.6, proteinPerKg: 1.9, paceLbPerWeek: 0.8, calorieFloor: 1850 },
    change: { protein: { from: 130, to: 140, fromSource: 'auto', toSource: 'user' }, reasons: [{ kind: 'user-set', field: 'protein' }] },
    recordedBy: 'app', recordedAt: new Date(), updatedAt: new Date(),
    ...over,
  });

  it('accepts a dailyTargets record filed under its own date, and its notice ack', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertSucceeds(setDoc(doc(db, 'users', 'alice', 'dailyTargets', '2026-10-09'), targetDoc()));
    await assertSucceeds(setDoc(doc(db, 'users', 'alice', 'dailyTargets', '2026-10-09'), targetDoc({ noticeAckAt: new Date() })));
    await assertSucceeds(getDoc(doc(db, 'users', 'alice', 'dailyTargets', '2026-10-09')));
  });

  it('accepts the maintenance display record, and only as numbers in range', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const ref = doc(db, 'users', 'alice', 'dailyTargets', '2026-10-09');
    await assertSucceeds(setDoc(ref, targetDoc({ maintenanceRaw: 2258, maintenanceDisplayed: 2176 })));
    await assertFails(setDoc(ref, targetDoc({ maintenanceRaw: '2258' })));
    await assertFails(setDoc(ref, targetDoc({ maintenanceDisplayed: 20001 })));
  });

  it('rejects a dailyTargets record filed under another day', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertFails(setDoc(doc(db, 'users', 'alice', 'dailyTargets', '2026-10-08'), targetDoc()));
  });

  it.each([
    ['a source outside the enum', { proteinSource: 'coach' }],
    ['an unknown field', { note: 'x' }],
    ['a protein target out of range', { proteinTarget: 5000 }],
    ['a missing source', { kcalSource: undefined }],
  ])('rejects a dailyTargets record with %s', async (_label, over) => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    const data = Object.fromEntries(Object.entries(targetDoc(over)).filter(([, v]) => v !== undefined));
    await assertFails(setDoc(doc(db, 'users', 'alice', 'dailyTargets', '2026-10-09'), data));
  });

  it("does not let another user read someone's targets", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'users', 'alice', 'dailyTargets', '2026-10-09'), targetDoc());
    });
    await assertFails(getDoc(doc(authed('bob'), 'users', 'alice', 'dailyTargets', '2026-10-09')));
  });

  // ── dailyActivity (Health steps / active-energy import) ──
  // The dev app talks to PROD Firestore, so these rules must be deployed
  // before any client writes the new collection.

  it('accepts a dailyActivity doc with both activity fields', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertSucceeds(
      setDoc(doc(db, 'users', 'alice', 'dailyActivity', '2026-07-23'), {
        steps: 8432,
        activeKcal: 512,
      }),
    );
  });

  it.each([['steps', { steps: 8432 }], ['activeKcal', { activeKcal: 512 }]])(
    'accepts a dailyActivity doc carrying only %s (the two importers merge)',
    async (_label, data) => {
      const db = authed('alice');
      await setDoc(doc(db, 'users', 'alice'), baseProfile());
      await assertSucceeds(
        setDoc(doc(db, 'users', 'alice', 'dailyActivity', '2026-07-23'), data),
      );
    },
  );

  it('accepts the 2026-11-06 steps fields: distanceM, source, updatedAt, tz', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertSucceeds(
      setDoc(doc(db, 'users', 'alice', 'dailyActivity', '2026-11-04'), {
        steps: 10641,
        distanceM: 7613,
        source: 'healthkit',
        tz: 'America/La_Paz',
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it.each([
    ['an unknown source', { steps: 1, source: 'fitbit' }],
    ['absurd distanceM', { distanceM: 300001 }],
    ['negative distanceM', { distanceM: -1 }],
    ['a string updatedAt', { steps: 1, updatedAt: '2026-11-06' }],
    ['an empty tz', { steps: 1, tz: '' }],
    ['an over-long tz', { steps: 1, tz: 'x'.repeat(65) }],
  ])('rejects dailyActivity with %s', async (_label, data) => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertFails(setDoc(doc(db, 'users', 'alice', 'dailyActivity', '2026-11-04'), data));
  });

  it('rejects a dailyActivity doc with an unknown field', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertFails(
      setDoc(doc(db, 'users', 'alice', 'dailyActivity', '2026-07-23'), {
        steps: 8432,
        distanceKm: 6.2,
      }),
    );
  });

  it.each([
    ['negative steps', { steps: -1 }],
    ['absurd steps', { steps: 200001 }],
    ['negative activeKcal', { activeKcal: -1 }],
    ['absurd activeKcal', { activeKcal: 20001 }],
    ['non-numeric steps', { steps: '8432' }],
  ])('rejects dailyActivity with %s', async (_label, data) => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertFails(
      setDoc(doc(db, 'users', 'alice', 'dailyActivity', '2026-07-23'), data),
    );
  });

  it("rejects writing another user's dailyActivity", async () => {
    const db = authed('mallory');
    await assertFails(
      setDoc(doc(db, 'users', 'alice', 'dailyActivity', '2026-07-23'), { steps: 1 }),
    );
  });

  // ── Regression proof for Sentry IGNIA-MOBILE-9 / -A (2026-08-17) ──
  //
  // The mobile entry sheet hand-built these payloads and skipped every bound the
  // rules enforce, so Firestore rejected the CREATE and the row was silently
  // lost. These specs run the REAL payloads — the rejected ones, and the ones
  // packages/core now produces — against the real rules. The "before" cases must
  // fail, or the fix is being proven against a bug that was never there.
  describe('preset / custom-food write bounds (the silently-lost-row bug)', () => {
    const LONG = 'x'.repeat(240); // a dictated or photo-scanned label, easily >100

    it('REJECTS the pre-fix preset payload (raw label, unclamped macros)', async () => {
      const db = authed('u1');
      await assertFails(
        addDoc(collection(db, 'users/u1/presets'), {
          name: LONG,
          calories: 999_999,
          protein: 5_000,
        }),
      );
    });

    it('ACCEPTS what buildMealPreset produces from that same input', async () => {
      const db = authed('u1');
      // buildMealPreset({ name: LONG, calories: 999999, protein: 5000 })
      await assertSucceeds(
        addDoc(collection(db, 'users/u1/presets'), {
          name: LONG.slice(0, 100),
          calories: 19_999,
          protein: 999,
        }),
      );
    });

    it('REJECTS the pre-fix custom-food payload (raw name, unclamped calories)', async () => {
      const db = authed('u1');
      await assertFails(
        addDoc(collection(db, 'users/u1/customFoods'), {
          name: LONG,
          servingSize: 1,
          servingUnit: 'serving',
          calories: 50_000,
          source: 'manual',
          createdAt: Timestamp.now(),
        }),
      );
    });

    it('ACCEPTS what buildCustomFood produces for the same manual save', async () => {
      const db = authed('u1');
      await assertSucceeds(
        addDoc(collection(db, 'users/u1/customFoods'), {
          name: LONG.slice(0, 100),
          servingSize: 1,
          servingUnit: 'serving',
          calories: 19_999,
          source: 'manual',
          createdAt: Timestamp.now(),
        }),
      );
    });
  });

  describe('Oura link — the credential must be unreachable from a client', () => {
    // `users/{uid}/private/oura` holds an Oura REFRESH TOKEN. It is protected
    // by the ABSENCE of a match block: nothing in firestore.rules names
    // `private/**`, so the `match /{document=**} { allow read, write: if
    // false }` catch-all denies it. Protection-by-absence is invisible when
    // reading the file, which is exactly why it is asserted here — someone
    // adding a convenience `match /private/{doc}` would open a refresh token
    // to the client and nothing else in the repo would complain.

    it('denies the OWNER reading their own stored Oura credential', async () => {
      await env.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), 'users/alice/private/oura'), {
          accessToken: 'at_forged',
          refreshToken: 'rt_forged',
          expiresAt: Timestamp.now(),
        });
      });
      await assertFails(getDoc(doc(authed('alice'), 'users/alice/private/oura')));
    });

    it('denies a client writing a forged Oura credential', async () => {
      await assertFails(
        setDoc(doc(authed('alice'), 'users/alice/private/oura'), { refreshToken: 'rt_forged' }),
      );
    });

    it('lets the owner READ their integration status', async () => {
      // The client half: enough to render "Connected since <date>" and a
      // Disconnect button, and nothing more.
      await env.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), 'users/alice/integrations/oura'), {
          connected: true,
          scope: 'workout',
          connectedAt: Timestamp.now(),
        });
      });
      await assertSucceeds(getDoc(doc(authed('alice'), 'users/alice/integrations/oura')));
    });

    it('denies the owner WRITING integration status — server-only', async () => {
      // A client that could write here could claim to be connected with no
      // token behind it, or forge connectedAt.
      await assertFails(
        setDoc(doc(authed('alice'), 'users/alice/integrations/oura'), { connected: true }),
      );
    });

    it('denies another user reading the integration status', async () => {
      await env.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), 'users/alice/integrations/oura'), { connected: true });
      });
      await assertFails(getDoc(doc(authed('mallory'), 'users/alice/integrations/oura')));
    });
  });

  // ── fasts (completed-fast archive, ADR-0032 / #97) ──
  //
  // These rules exist BEFORE any client writes the collection, which is the
  // whole point of writing them first: the dev app talks to PROD Firestore, so
  // an un-deployed rule rejects the very first write and reads like a broken
  // feature rather than a missing deploy. That is the trap #61 exists for.
  //
  // The interval bounds matter more here than in most validators. `breakFast`
  // is a batch — create the fast, null `fastStartedAt`, one commit — so a
  // document these rules REJECT does not merely fail to save: it fails the
  // whole batch and leaves the user's timer running forever. The writer
  // therefore has to agree with these bounds exactly, and these specs are what
  // pin the agreement.

  describe('fasts — the completed-fast archive', () => {
    const validFast = () => ({
      startedAt: Timestamp.fromMillis(Date.parse('2026-08-25T20:00:00Z')),
      endedAt: Timestamp.fromMillis(Date.parse('2026-08-26T12:00:00Z')),
    });

    const writeFast = (db: ReturnType<typeof authed>, data: object) =>
      setDoc(doc(db, 'users', 'alice', 'fasts', 'f1'), data);

    it('accepts a completed fast that crosses midnight', async () => {
      const db = authed('alice');
      await setDoc(doc(db, 'users', 'alice'), baseProfile());
      await assertSucceeds(writeFast(db, validFast()));
    });

    it.each(['timer', 'manual'])('accepts a source of %s', async (source) => {
      const db = authed('alice');
      await setDoc(doc(db, 'users', 'alice'), baseProfile());
      await assertSucceeds(writeFast(db, { ...validFast(), source }));
    });

    it('rejects a source outside the enum', async () => {
      // A free-form string would let a hand-entered fast claim the timer
      // measured it — the same reasoning that enumerates dailySleep.source.
      const db = authed('alice');
      await setDoc(doc(db, 'users', 'alice'), baseProfile());
      await assertFails(writeFast(db, { ...validFast(), source: 'import' }));
    });

    it('rejects a fast with no endedAt — a document exists only once it is over', async () => {
      const db = authed('alice');
      await setDoc(doc(db, 'users', 'alice'), baseProfile());
      await assertFails(writeFast(db, { startedAt: Timestamp.now() }));
    });

    it('rejects an inverted interval', async () => {
      const db = authed('alice');
      await setDoc(doc(db, 'users', 'alice'), baseProfile());
      await assertFails(
        writeFast(db, { startedAt: validFast().endedAt, endedAt: validFast().startedAt }),
      );
    });

    it('rejects a zero-length fast — not a short fast, a corrupt one', async () => {
      const db = authed('alice');
      await setDoc(doc(db, 'users', 'alice'), baseProfile());
      const t = Timestamp.fromMillis(Date.parse('2026-08-26T12:00:00Z'));
      await assertFails(writeFast(db, { startedAt: t, endedAt: t }));
    });

    it('accepts a 20-minute fast — no minimum length, deliberately', async () => {
      // ADR-0032 refuses to discard a fast for being short. Zero and Simple do,
      // and the review complaints the ADR quotes are the result.
      const db = authed('alice');
      await setDoc(doc(db, 'users', 'alice'), baseProfile());
      const start = Date.parse('2026-08-26T12:00:00Z');
      await assertSucceeds(
        writeFast(db, {
          startedAt: Timestamp.fromMillis(start),
          endedAt: Timestamp.fromMillis(start + 20 * 60_000),
        }),
      );
    });

    it('accepts a fast one second under the 14-day ceiling', async () => {
      const db = authed('alice');
      await setDoc(doc(db, 'users', 'alice'), baseProfile());
      const start = Date.parse('2026-08-01T00:00:00Z');
      await assertSucceeds(
        writeFast(db, {
          startedAt: Timestamp.fromMillis(start),
          endedAt: Timestamp.fromMillis(start + 14 * 86_400_000 - 1000),
        }),
      );
    });

    it('rejects a fast past the 14-day ceiling — a corruption guard, not a product opinion', async () => {
      const db = authed('alice');
      await setDoc(doc(db, 'users', 'alice'), baseProfile());
      const start = Date.parse('2026-08-01T00:00:00Z');
      await assertFails(
        writeFast(db, {
          startedAt: Timestamp.fromMillis(start),
          endedAt: Timestamp.fromMillis(start + 14 * 86_400_000 + 1000),
        }),
      );
    });

    it('rejects an unknown field alongside the interval', async () => {
      const db = authed('alice');
      await setDoc(doc(db, 'users', 'alice'), baseProfile());
      await assertFails(writeFast(db, { ...validFast(), hours: 16 }));
    });

    it('rejects a non-timestamp interval', async () => {
      const db = authed('alice');
      await setDoc(doc(db, 'users', 'alice'), baseProfile());
      await assertFails(
        writeFast(db, { startedAt: '2026-08-25T20:00:00Z', endedAt: '2026-08-26T12:00:00Z' }),
      );
    });

    it('lets the owner correct and delete a fast', async () => {
      // Editing is the feature, not the polish (ADR-0032 decision 3): a fast
      // the user forgot to end has to be fixable, or the archive records the
      // forgetting rather than the fast.
      const db = authed('alice');
      await setDoc(doc(db, 'users', 'alice'), baseProfile());
      await assertSucceeds(writeFast(db, validFast()));
      await assertSucceeds(writeFast(db, { ...validFast(), source: 'manual' }));
      await assertSucceeds(deleteDoc(doc(db, 'users', 'alice', 'fasts', 'f1')));
    });

    it('denies another user reading or writing a fast', async () => {
      await env.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), 'users/alice/fasts/f1'), validFast());
      });
      await assertFails(getDoc(doc(authed('mallory'), 'users/alice/fasts/f1')));
      await assertFails(setDoc(doc(authed('mallory'), 'users/alice/fasts/f2'), validFast()));
    });
  });
  // ── milestones (the retrospective record, #108/#109/#110) ──
  //
  // Written and deployed BEFORE the client writes the collection, for the same
  // reason the fasts block above was: the dev app talks to PROD Firestore, so
  // an un-deployed rule rejects the first write and reads like a broken feature.
  //
  // The write-once case is the one that carries product meaning rather than
  // hygiene. `UX_AUDIT.md` §S12 rejects streak-break punishment; this record is
  // permitted precisely because nothing can take an entry away. `allow update:
  // if false` is what makes that true in the database rather than in a comment —
  // and it also stops `earnedAt` moving, which would re-fire the Today
  // celebration for something that happened weeks ago.

  describe('milestones — the retrospective record', () => {
    const earned = (at = '2026-08-20T10:00:00Z') => ({
      earnedAt: Timestamp.fromMillis(Date.parse(at)),
    });

    const writeMilestone = (db: ReturnType<typeof authed>, key: string, data: object) =>
      setDoc(doc(db, 'users', 'alice', 'milestones', key), data);

    it('accepts a known milestone key', async () => {
      const db = authed('alice');
      await setDoc(doc(db, 'users', 'alice'), baseProfile());
      await assertSucceeds(writeMilestone(db, 'streak-7', earned()));
      await assertSucceeds(writeMilestone(db, 'goal-reached', earned()));
    });

    it('denies a key outside the closed union', async () => {
      // A client bug must not be able to invent entries in an archive the user
      // has no easy way to clean.
      const db = authed('alice');
      await setDoc(doc(db, 'users', 'alice'), baseProfile());
      await assertFails(writeMilestone(db, 'streak-9999', earned()));
      await assertFails(writeMilestone(db, 'lost-50-lbs', earned()));
    });

    it('denies extra fields', async () => {
      const db = authed('alice');
      await setDoc(doc(db, 'users', 'alice'), baseProfile());
      await assertFails(
        writeMilestone(db, 'streak-7', { ...earned(), note: 'nice work' }),
      );
    });

    it('denies a non-timestamp earnedAt', async () => {
      const db = authed('alice');
      await setDoc(doc(db, 'users', 'alice'), baseProfile());
      await assertFails(writeMilestone(db, 'streak-7', { earnedAt: '2026-08-20' }));
    });

    it('denies a FUTURE earnedAt', async () => {
      // The Today row renders while `earnedAt` is inside the current day and
      // expires by itself. A future date would pin the celebration on screen
      // with no dismiss control to escape it.
      const db = authed('alice');
      await setDoc(doc(db, 'users', 'alice'), baseProfile());
      await assertFails(
        writeMilestone(db, 'streak-7', {
          earnedAt: Timestamp.fromMillis(Date.now() + 7 * 24 * 60 * 60 * 1000),
        }),
      );
    });

    it('is WRITE-ONCE — the second attempt is denied, not merged', async () => {
      // Clients re-attempt idempotently and swallow the rejection. This test
      // pins that the rejection is real: without it `earnedAt` could move.
      const db = authed('alice');
      await setDoc(doc(db, 'users', 'alice'), baseProfile());
      await assertSucceeds(writeMilestone(db, 'streak-7', earned()));
      await assertFails(writeMilestone(db, 'streak-7', earned('2026-08-28T10:00:00Z')));
    });

    it('lets the owner delete one', async () => {
      const db = authed('alice');
      await setDoc(doc(db, 'users', 'alice'), baseProfile());
      await assertSucceeds(writeMilestone(db, 'first-scan', earned()));
      await assertSucceeds(
        deleteDoc(doc(db, 'users', 'alice', 'milestones', 'first-scan')),
      );
    });

    it('denies another user reading or writing a milestone', async () => {
      await env.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), 'users/alice/milestones/streak-7'), earned());
      });
      await assertFails(getDoc(doc(authed('mallory'), 'users/alice/milestones/streak-7')));
      await assertFails(
        setDoc(doc(authed('mallory'), 'users/alice/milestones/streak-14'), earned()),
      );
    });
  });

  // ── the profile validator's expression budget (#100) ──
  //
  // `isValidProfile` is `isValidProfileInitial(data) || isValidProfileCompleted(data)`.
  // A write that satisfies NEITHER branch evaluates both, and the two together
  // used to exceed Firestore's documented ceiling of **1,000 expressions per
  // request**. The emulator names that exactly; PRODUCTION returns a bare
  // `PERMISSION_DENIED`, indistinguishable from a rule that simply rejected the
  // data — so the failure was invisible on the platform where it mattered.
  //
  // Two fixes, and this pins both. `data.keys()` was called 46 times across the
  // two validators and each call re-materialises the key list; it is now one
  // `let` binding per function. And `fastStartedAt` was listed in the Completed
  // branch only, which is what sent an incomplete profile through both.

  it('accepts fastStartedAt on an INCOMPLETE profile — the write that blew the budget', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertSucceeds(
      updateDoc(doc(db, 'users', 'alice'), { fastStartedAt: Timestamp.now() }),
    );
    await assertSucceeds(updateDoc(doc(db, 'users', 'alice'), { fastStartedAt: null }));
  });

  it('still rejects a non-timestamp fastStartedAt on an incomplete profile', async () => {
    // The cheaper validator must not also be a laxer one.
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertFails(updateDoc(doc(db, 'users', 'alice'), { fastStartedAt: 'yesterday' }));
  });

  it('still rejects an unknown field on an incomplete profile', async () => {
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertFails(updateDoc(doc(db, 'users', 'alice'), { notAField: 1 }));
  });

  it('evaluates a two-branch MISS without running out of expressions', async () => {
    // The worst case: a completed-only field on an incomplete profile, so both
    // branches run to completion. It must fail as a VALIDATION failure and not
    // by exhausting the budget — which from the client looks identical, and is
    // why this asserts the neighbouring writes above still succeed.
    const db = authed('alice');
    await setDoc(doc(db, 'users', 'alice'), baseProfile());
    await assertFails(updateDoc(doc(db, 'users', 'alice'), { heightIn: 70 }));
    await assertSucceeds(updateDoc(doc(db, 'users', 'alice'), { lastSeenAt: Timestamp.now() }));
  });

  // ─── dailyWeights ────────────────────────────────────────────
  it('owner can create and DELETE their own dailyWeight; a stranger can do neither', async () => {
    const alice = authed('alice');
    const ref = doc(alice, 'users', 'alice', 'dailyWeights', '2026-01-15');
    await assertSucceeds(setDoc(ref, { weight: 180.4 }));
    await assertFails(setDoc(ref, { weight: 0 }));
    // Travel mode (2026-10-26): a weigh-in may say it came off a travel scale;
    // nothing else rides along, and the note is bounded.
    await assertSucceeds(setDoc(ref, { weight: 180, note: 'travel scale — not comparable' }));
    await assertFails(setDoc(ref, { weight: 180, note: '' }));
    await assertFails(setDoc(ref, { weight: 180, note: 'x'.repeat(101) }));
    await assertFails(setDoc(ref, { weight: 180, note: 1 }));
    await assertFails(setDoc(ref, { weight: 180, source: 'gym' }));

    const mallory = authed('mallory');
    const foreign = doc(mallory, 'users', 'alice', 'dailyWeights', '2026-01-15');
    await assertFails(getDoc(foreign));
    await assertFails(deleteDoc(foreign));
    await assertFails(deleteDoc(doc(unauthed(), 'users', 'alice', 'dailyWeights', '2026-01-15')));

    // The `write` rule reads request.resource, which a delete does not carry;
    // the explicit `allow delete` is what lets the owner remove a weigh-in.
    await assertSucceeds(deleteDoc(ref));
    await assertSucceeds(deleteDoc(ref)); // idempotent on a missing doc
  });


  // ─── 2026-10-15 security audit ──────────────────────────────────────────
  describe('profile CREATE cannot carry server-only fields', () => {
    // `caller-access.ts` trusts `compedUntil` for unlimited AI; `publicSlug`
    // was a slug-takeover primitive; the latches suppress mail or forge
    // metrics. The UPDATE rule pins all of them, but CREATE had no previous
    // value to pin against.
    const serverOnly: Record<string, unknown> = {
      compedUntil: Timestamp.fromMillis(Date.now() + 365 * 86_400_000),
      referralRewardGrantedAt: Timestamp.now(),
      publicSlug: 'someone-else',
      publicProfileEnabled: true,
      lastWeeklyDigestSentAt: Timestamp.now(),
      day1NudgeSentAt: Timestamp.now(),
      welcomeEmailSentAt: Timestamp.now(),
      dayThreeCoachPushSent: true,
      firstEntryAt: Timestamp.now(),
      syntheticAccount: true,
    };

    for (const [field, value] of Object.entries(serverOnly)) {
      it(`rejects ${field} on an incomplete-profile create`, async () => {
        const db = authed('alice');
        await assertFails(setDoc(doc(db, 'users', 'alice'), { ...baseProfile(), [field]: value }));
      });
      it(`rejects ${field} on a completed-profile create`, async () => {
        const db = authed('alice');
        await assertFails(
          setDoc(doc(db, 'users', 'alice'), {
            ...baseProfile(),
            profileCompleted: true,
            manualCaloriesTarget: 2000,
            [field]: value,
          }),
        );
      });
    }

    it('still accepts exactly what the mobile ensureProfile writes', async () => {
      const now = Timestamp.now();
      await assertSucceeds(
        setDoc(doc(authed('alice'), 'users', 'alice'), {
          createdAt: now,
          lastSeenAt: now,
          profileCompleted: false,
        }),
      );
    });

    it('still accepts referredBy at create — client-set by design', async () => {
      await assertSucceeds(
        setDoc(doc(authed('alice'), 'users', 'alice'), {
          ...baseProfile(),
          referredBy: 'r'.repeat(28),
        }),
      );
    });
  });

  // ─── 2026-11-19: own data is writable before verification ─────────────
  // Replaces the 2026-10-15 'verified email is required for every user-
  // subtree write' block. The rest of the suite also runs with an unverified
  // owner by default (see `rulesSuite`); these pin the policy by name.
  describe('an unverified owner writes its own data, and nothing more', () => {
    it('creates a profile with a valid shape', async () => {
      const db = authed('alice', { emailVerified: false });
      const now = Timestamp.now();
      await assertSucceeds(
        setDoc(doc(db, 'users', 'alice'), { createdAt: now, lastSeenAt: now, profileCompleted: false }),
      );
    });

    it('still cannot create a profile with an invalid shape', async () => {
      const db = authed('alice', { emailVerified: false });
      await assertFails(setDoc(doc(db, 'users', 'alice'), { ...baseProfile(), profileCompleted: 'yes' }));
    });

    for (const [field, value] of Object.entries({
      compedUntil: Timestamp.fromMillis(Date.now() + 365 * 86_400_000),
      referralRewardGrantedAt: Timestamp.now(),
      publicSlug: 'someone-else',
      publicProfileEnabled: true,
      lastWeeklyDigestSentAt: Timestamp.now(),
      day1NudgeSentAt: Timestamp.now(),
      welcomeEmailSentAt: Timestamp.now(),
      dayThreeCoachPushSent: true,
      firstEntryAt: Timestamp.now(),
      syntheticAccount: true,
      webhookApiKey: 'k'.repeat(32),
    } as Record<string, unknown>)) {
      it(`cannot set server-only ${field} at create`, async () => {
        const db = authed('alice', { emailVerified: false });
        await assertFails(setDoc(doc(db, 'users', 'alice'), { ...baseProfile(), [field]: value }));
      });
    }

    it('cannot flip a server-only latch on update', async () => {
      await env.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), 'users', 'alice'), baseProfile());
      });
      const db = authed('alice', { emailVerified: false });
      await assertFails(updateDoc(doc(db, 'users', 'alice'), { publicProfileEnabled: true }));
      await assertFails(updateDoc(doc(db, 'users', 'alice'), { compedUntil: Timestamp.now() }));
    });

    it('writes a dailyLog, a weigh-in, a profile update and its push token', async () => {
      await env.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), 'users', 'alice'), baseProfile());
      });
      const db = authed('alice', { emailVerified: false });
      await assertSucceeds(addDoc(collection(db, 'users', 'alice', 'dailyLogs'), validLog()));
      await assertSucceeds(setDoc(doc(db, 'users', 'alice', 'dailyWeights', '2026-01-15'), { weight: 180 }));
      await assertSucceeds(updateDoc(doc(db, 'users', 'alice'), { lastSeenAt: Timestamp.now() }));
      await assertSucceeds(updateDoc(doc(db, 'users', 'alice'), { expoPushToken: 'ExponentPushToken[abc]' }));
    });

    it('files feedback (it pings the owner, under the function send budget)', async () => {
      const db = authed('alice', { emailVerified: false });
      await assertSucceeds(
        addDoc(collection(db, 'users', 'alice', 'feedback'), {
          message: 'I am stuck on the verify screen',
          createdAt: Timestamp.now(),
        }),
      );
    });

    it("cannot write another uid's log, weigh-in or profile", async () => {
      await env.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), 'users', 'bob'), baseProfile());
      });
      for (const verified of [false, true]) {
        const db = authed('alice', { emailVerified: verified });
        await assertFails(addDoc(collection(db, 'users', 'bob', 'dailyLogs'), validLog()));
        await assertFails(setDoc(doc(db, 'users', 'bob', 'dailyLogs', 'l1'), validLog()));
        await assertFails(setDoc(doc(db, 'users', 'bob', 'dailyWeights', '2026-01-15'), { weight: 180 }));
        await assertFails(updateDoc(doc(db, 'users', 'bob'), { lastSeenAt: Timestamp.now() }));
        await assertFails(
          addDoc(collection(db, 'users', 'bob', 'feedback'), { message: 'x', createdAt: Timestamp.now() }),
        );
      }
    });

    it('server-only and public paths stay closed to it', async () => {
      const db = authed('alice', { emailVerified: false });
      await assertFails(setDoc(doc(db, 'users', 'alice', 'private', 'oura'), { refreshToken: 'x' }));
      await assertFails(getDoc(doc(db, 'users', 'alice', 'private', 'oura')));
      await assertFails(setDoc(doc(db, 'users', 'alice', 'reports', 'r1'), { markdown: 'x' }));
      await assertFails(setDoc(doc(db, 'users', 'alice', 'integrations', 'oura'), { connectedAt: Timestamp.now() }));
      await assertFails(setDoc(doc(db, 'users', 'alice', 'healthTombstones', 't1'), { at: Timestamp.now() }));
      await assertFails(setDoc(doc(db, 'publicProfiles', 'alice'), { slug: 'alice', displayName: 'A' }));
      await assertFails(setDoc(doc(db, 'publicSlugs', 'alice'), { uid: 'alice' }));
      await assertFails(setDoc(doc(db, 'consultationQuota', 'alice_2026-11-19'), { count: 0 }));
      await assertFails(setDoc(doc(db, 'opsBudget', 'photo'), { units: 0 }));
    });

    it('users/{uid}/private/** is denied to everyone, verified or not', async () => {
      for (const verified of [false, true]) {
        const db = authed('alice', { emailVerified: verified });
        await assertFails(setDoc(doc(db, 'users', 'alice', 'private', 'appleAuth'), { t: 'x' }));
        await assertFails(getDoc(doc(db, 'users', 'alice', 'private', 'appleAuth')));
      }
    });

    it('verified behaviour is unchanged', async () => {
      const db = authed('alice', { emailVerified: true });
      await assertSucceeds(setDoc(doc(db, 'users', 'alice'), baseProfile()));
      await assertSucceeds(addDoc(collection(db, 'users', 'alice', 'dailyLogs'), validLog()));
      await assertFails(setDoc(doc(db, 'users', 'alice', 'dailyLogs', 'bad'), { ...validLog(), calories: 999999 }));
      await assertFails(updateDoc(doc(db, 'users', 'alice'), { publicSlug: 'mine' }));
    });

    it('still lets an unverified owner DELETE their own data', async () => {
      await env.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), 'users', 'alice', 'dailyLogs', 'l1'), validLog());
      });
      const db = authed('alice', { emailVerified: false });
      await assertSucceeds(deleteDoc(doc(db, 'users', 'alice', 'dailyLogs', 'l1')));
    });
  });

  describe('a completed profile with no formula inputs and no manual calories', () => {
    // toOnboardingV2Patch deletes manualCaloriesTarget on a redo that edits
    // only protein from auto mode. Without heightIn the old loose branch
    // demanded manualCaloriesTarget, so the save failed both validators.
    it('accepts a protein-only redo from auto mode (manualCaloriesTarget deleted)', async () => {
      await env.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), 'users', 'alice'), {
          ...baseProfile(),
          profileCompleted: true,
          goalDirection: 'lose',
          manualCaloriesTarget: 1980,
          manualProteinTarget: 130,
          targetMode: 'auto',
          onboardingV2CompletedAt: Timestamp.now(),
        });
      });
      const db = authed('alice');
      await assertSucceeds(
        updateDoc(doc(db, 'users', 'alice'), {
          goalDirection: 'lose',
          manualProteinTarget: 150,
          manualCaloriesTarget: deleteField(),
          targetMode: 'custom',
          onboardingV2CompletedAt: Timestamp.now(),
          profileCompleted: true,
          lastSeenAt: Timestamp.now(),
          targetsRefinedAt: deleteField(),
        }),
      );
    });

    it('still range-checks manualCaloriesTarget when present', async () => {
      const db = authed('alice');
      await setDoc(doc(db, 'users', 'alice'), baseProfile());
      await assertFails(
        updateDoc(doc(db, 'users', 'alice'), { profileCompleted: true, manualCaloriesTarget: 0 }),
      );
    });
  });

  describe('usageEvents.day is a real, recent date', () => {
    const today = new Date().toISOString().slice(0, 10);
    const dayDoc = (day: string) => ({
      uid: 'alice', day, platform: 'ios', updatedAt: serverTimestamp(), log_added: 1,
    });
    const shift = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

    it('accepts today and yesterday', async () => {
      const db = authed('alice');
      await assertSucceeds(setDoc(doc(db, 'usageEvents', `alice_${today}`), dayDoc(today)));
      const y = shift(-1);
      await assertSucceeds(setDoc(doc(db, 'usageEvents', `alice_${y}`), dayDoc(y)));
    });

    // Every day of the window must pass — including zero-padded ones
    // ("2026-10-05"), which exercise `int('05')` in the rule. A rule that
    // mis-parsed a padded month/day would reject a live client's flush on
    // the 1st-9th of every month and in January-September, silently.
    it('accepts every day from 13 days back to 2 days ahead, zero-padded ones included', async () => {
      const db = authed('alice');
      for (let k = -13; k <= 2; k++) {
        const day = shift(k);
        await assertSucceeds(setDoc(doc(db, 'usageEvents', `alice_${day}`), dayDoc(day)));
      }
    });

    it('rejects a non-date, an impossible date, a far-future and a stale day', async () => {
      const db = authed('alice');
      for (const day of ['zzzz', '9999-99-99', '2026-13-45', shift(10), shift(-60), '2026-1-01']) {
        await assertFails(setDoc(doc(db, 'usageEvents', `alice_${day}`), dayDoc(day)));
      }
    });
  });

  describe('Stripe extension rules are gone', () => {
    it('denies client checkout_sessions writes and product reads', async () => {
      const db = authed('alice');
      await assertFails(
        setDoc(doc(db, 'customers', 'alice', 'checkout_sessions', 's1'), { price: 'p' }),
      );
      await assertFails(getDoc(doc(db, 'products', 'p1')));
      await assertFails(getDoc(doc(db, 'customers', 'alice')));
    });
  });

  describe('expoPushToken must look like an Expo token', () => {
    it('accepts both Expo token spellings and rejects arbitrary strings', async () => {
      await env.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), 'users', 'alice'), baseProfile());
      });
      const db = authed('alice');
      const ref = doc(db, 'users', 'alice');
      await assertSucceeds(updateDoc(ref, { expoPushToken: 'ExponentPushToken[abc-DEF_123]' }));
      await assertSucceeds(updateDoc(ref, { expoPushToken: 'ExpoPushToken[abcDEF123]' }));
      await assertFails(updateDoc(ref, { expoPushToken: 'https://evil.example/hook' }));
      await assertFails(updateDoc(ref, { expoPushToken: 'ExponentPushToken[]' }));
      await assertFails(updateDoc(ref, { expoPushToken: 'ExponentPushToken[a b]' }));
    });
  });

});
}

rulesSuite(true);
rulesSuite(false);
