#!/usr/bin/env node
/**
 * Seeds the App Store **demo account** with a realistic history.
 *
 * Two jobs, one account:
 *   1. Screenshots — the capture checklist calls for populated data (empty
 *      rings and a blank Trends tab sell nothing), and it must not be the
 *      owner's own account, which carries real PII.
 *   2. App Review — App Store Connect's review notes need working demo
 *      credentials; a missing one is a common avoidable rejection.
 *
 * This writes to **PRODUCTION Firestore** (there is no app server; prod is
 * where the shipped iOS binary looks). It only ever touches documents under
 * the one target uid, and refuses to run against an account that already has
 * a real history unless you pass --force.
 *
 * Auth: Admin SDK via Application Default Credentials.
 *     gcloud auth application-default login
 *   or  GOOGLE_APPLICATION_CREDENTIALS=path/to/service-account.json
 *
 * Usage:
 *   node scripts/seed-demo-account.mjs --email demo@ignia.fit --password '…'
 *   node scripts/seed-demo-account.mjs --email demo@ignia.fit --dry-run
 *   node scripts/seed-demo-account.mjs --email demo@ignia.fit --reset
 *   node scripts/seed-demo-account.mjs --email demo@ignia.fit --force
 *   node scripts/seed-demo-account.mjs --email review@ignia.fit --mark-only
 *   node scripts/seed-demo-account.mjs --email demo@ignia.fit --reset --any-hour
 *   node scripts/seed-demo-account.mjs --email demo@ignia.fit --reset --locale es-PR
 *
 * `--locale en|es-PR|pt-BR` (default `en`) sets the profile's app language and
 * writes the Train data in it: the lifts are shipped library movements
 * (`seedKey` set), named and cued through core's own seed resolvers, exactly
 * as cloning them in that language would store them. Without it an es-PR
 * capture showed "Bench Press" and English cues (2026-12-18). The demo's own
 * template/session names come from a small per-locale table below. Meal
 * labels and presets stay English: they are typed text, not seed data.
 *
 * `--any-hour` writes today's partial day even when its meal times are still
 * ahead of the clock. Without it a screenshot run before 07:40 gets an empty
 * Today, because future meals are skipped. Use it for capture runs only.
 *
 * `--mark-only` writes just `syntheticAccount: true` on the profile and
 * returns — the backfill path for accounts seeded before that marker existed.
 * It is what keeps the demo logins out of the retention cohorts, and it does
 * not touch the account's data, so it is safe on review@ (whose hand-made rows
 * a real re-seed would overwrite).
 *
 * **Deploy firestore.rules BEFORE marking any account.** The Admin SDK
 * bypasses rules, so this write always succeeds — but the profile validators
 * are `hasOnly()` allowlists, so against an older deployed ruleset the field
 * is unlisted and every subsequent CLIENT profile write on that account is
 * rejected. On review@ that locks App Review out of the app.
 *     firebase deploy --only firestore:rules
 *
 * `--reset` empties the day-keyed collections before writing. Seeding alone
 * cannot clean them: those docs are keyed by DATE, so anything outside the
 * seeded window survives, and **Apple Health sync will import the phone
 * owner's real weight history the moment you sign in on a device** — which
 * both leaks real PII into a demo account and wrecks the adaptive-TDEE math,
 * because one stray weigh-in inside the window flips the regression slope.
 * Turn Health sync OFF on this account, then --reset.
 *
 * `--reset` also REPLACES every seeded document below the profile (sessions,
 * templates, exercises, presets, the day-keyed rows) instead of merging into
 * it, so a field an older seed wrote and this one no longer does is gone
 * (S25 r25: two Lower A sessions kept `templateId: demo-template-upper` from
 * before r24 and the Upper A card read "usually 1 h 1 min"). The profile doc
 * itself is still merged: fields the app writes there (settings, Health
 * sync, `syntheticAccount`) survive. Without --reset every write merges, as
 * before. Documents the seed does not write are never touched by this.
 *
 * Idempotent: doc ids are derived, not random, and the data is generated from
 * a fixed seed, so re-running overwrites the same rows with the same values
 * instead of piling up a second history.
 *
 * Doc shapes mirror apps/mobile/src/lib/ledger.ts / FirestoreLedgerCore and
 * satisfy firestore.rules — the Admin SDK bypasses rules, but the account has
 * to stay editable from the client afterwards, so the shapes must still pass.
 */
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
// Node 24 strips TS types natively; workout-seed.ts has only type imports, so
// the library and its per-locale resolvers load with no build step.
import {
  SEED_L10N,
  findSeedExercise,
  seedExerciseCues,
  seedExerciseName,
} from '../packages/core/src/workout-seed.ts';

const PROJECT_ID = 'fitness-tracker-gb-1775407101';

// How much history to fabricate. Weights run longer than logs so the Trends
// weight-trend line has a slope before the logging history starts.
const LOG_DAYS = 21;
const WEIGHT_DAYS = 28;

// ─── Args ──────────────────────────────────────────────────────────────
const argv = process.argv.slice(2);
const arg = (n) => {
  const i = argv.indexOf(`--${n}`);
  return i === -1 ? null : argv[i + 1];
};
const has = (n) => argv.includes(`--${n}`);

const email = arg('email');
const password = arg('password');
const dryRun = has('dry-run');
const force = has('force');
const reset = has('reset');
const markOnly = has('mark-only');
const anyHour = has('any-hour');
const locale = arg('locale') ?? 'en';
const SEED_LOCALES = ['en', ...Object.keys(SEED_L10N)];

/**
 * Collections `--reset` empties first. Day-keyed, so a plain re-seed leaves
 * anything dated outside the window in place — including whatever Apple
 * Health imported. Training data, presets and custom foods are deliberately
 * NOT here: they are id-keyed, the seed overwrites its own, and wiping them
 * would throw away a workout someone started on the device.
 */
const DAY_KEYED = [
  'dailyLogs',
  'dailyWeights',
  'dailySleep',
  'dailyWater',
  'dailyActivity',
  'measurements',
];

if (!email) {
  console.error(
    'Usage: node scripts/seed-demo-account.mjs --email <demo address> [--password <pw>] [--locale en|es-PR|pt-BR] [--dry-run] [--force]',
  );
  process.exit(1);
}

if (!SEED_LOCALES.includes(locale)) {
  console.error(`--locale must be one of: ${SEED_LOCALES.join(', ')}`);
  process.exit(1);
}

// Cheap typo guard. The whole point of this account is that it is NOT a real
// user's, and a fat-fingered address here would write 100+ documents into
// someone's live history.
if (!/(demo|test|review|appstore)/i.test(email) && !force) {
  console.error(
    `Refusing to seed "${email}" — the address doesn't look like a demo account.\n` +
      'Use an address containing demo/test/review/appstore, or pass --force if you are sure.',
  );
  process.exit(1);
}

// ─── Deterministic generator ───────────────────────────────────────────
// A fixed-seed LCG, not Math.random: re-running must produce byte-identical
// data or "idempotent" is a lie and every run leaves a slightly different
// history behind the same doc ids.
let _seed = 20260728;
const rnd = () => {
  _seed = (_seed * 1103515245 + 12345) % 2147483648;
  return _seed / 2147483648;
};
/** Symmetric jitter in ±amount. */
const jitter = (amount) => (rnd() * 2 - 1) * amount;
const round = (n, dp = 0) => Number(n.toFixed(dp));

/** Local (not UTC) YYYY-MM-DD — the app's day-key convention. */
const dateKey = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** `daysAgo` days before today, at the given local hour. */
const dayAt = (daysAgo, hour, minute = 0) => {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, minute, 0, 0);
  return d;
};

// ─── The demo persona ──────────────────────────────────────────────────
// A lifter on a moderate cut — the exact user the store listing addresses,
// so the screenshots show the app doing the thing the copy claims.
const PROFILE = {
  heightIn: 70,
  age: 32,
  sex: 'male',
  activityLevel: 'moderate',
  goalDirection: 'lose',
  targetPaceLbsPerWeek: 0.8,
  goalWeightLbs: 172,
  targetWeightLbs: 172,
  manualCaloriesTarget: 2180,
  manualProteinTarget: 165,
  proteinPerKg: 1.8,
  unitSystem: 'us',
  preferredLocale: locale,
  weeklyDigestOptIn: true,
};

const START_WEIGHT = 184.2;
const END_WEIGHT = 178.9;

/** Meal rotation — plausible, protein-forward, never the same day twice. */
const MEALS = [
  [
    { mealType: 'breakfast', mealLabel: 'Greek yogurt, berries, granola', calories: 430, protein: 34, carbs: 52, fat: 8, hour: 7, minute: 40 },
    { mealType: 'lunch', mealLabel: 'Chicken burrito bowl', calories: 720, protein: 52, carbs: 78, fat: 20, hour: 12, minute: 30 },
    { mealType: 'snack', mealLabel: 'Whey shake + banana', calories: 280, protein: 28, carbs: 34, fat: 3, hour: 16, minute: 10 },
    { mealType: 'dinner', mealLabel: 'Salmon, rice, broccoli', calories: 690, protein: 48, carbs: 62, fat: 26, hour: 19, minute: 20 },
  ],
  [
    { mealType: 'breakfast', mealLabel: 'Egg white omelette, toast', calories: 390, protein: 32, carbs: 38, fat: 10, hour: 8, minute: 5 },
    { mealType: 'lunch', mealLabel: 'Turkey sandwich, apple', calories: 610, protein: 41, carbs: 72, fat: 16, hour: 12, minute: 50 },
    { mealType: 'snack', mealLabel: 'Cottage cheese, almonds', calories: 260, protein: 24, carbs: 12, fat: 14, hour: 15, minute: 45 },
    { mealType: 'dinner', mealLabel: 'Steak, sweet potato, salad', calories: 780, protein: 56, carbs: 58, fat: 32, hour: 19, minute: 40 },
  ],
  [
    { mealType: 'breakfast', mealLabel: 'Overnight oats, whey', calories: 460, protein: 36, carbs: 58, fat: 10, hour: 7, minute: 15 },
    { mealType: 'lunch', mealLabel: 'Poke bowl', calories: 660, protein: 44, carbs: 74, fat: 18, hour: 13, minute: 10 },
    { mealType: 'snack', mealLabel: 'Protein bar', calories: 210, protein: 20, carbs: 22, fat: 7, hour: 16, minute: 30 },
    { mealType: 'dinner', mealLabel: 'Chicken thighs, jasmine rice', calories: 740, protein: 52, carbs: 68, fat: 26, hour: 20, minute: 0 },
  ],
];

/** Presets — the "log in five seconds" story needs saved rows to exist. */
const PRESETS = [
  { id: 'demo-preset-shake', name: 'Whey shake + banana', calories: 280, protein: 28, carbs: 34, fat: 3 },
  { id: 'demo-preset-yogurt', name: 'Greek yogurt bowl', calories: 430, protein: 34, carbs: 52, fat: 8 },
  { id: 'demo-preset-chicken', name: 'Chicken + rice (meal prep)', calories: 610, protein: 55, carbs: 64, fat: 14 },
  { id: 'demo-preset-eggs', name: '3 eggs + toast', calories: 380, protein: 26, carbs: 30, fat: 18 },
];

/** Demo doc id → shipped library movement. Names, cues and muscles come from
 *  the library in `--locale`, as the app's clone path stores them. */
const LIFTS = {
  'demo-ex-squat': 'back-squat',
  'demo-ex-bench': 'barbell-bench-press',
  'demo-ex-row': 'barbell-row',
  'demo-ex-ohp': 'overhead-press',
  'demo-ex-rdl': 'romanian-deadlift',
};
const lib = (id) => {
  const ex = findSeedExercise(LIFTS[id]);
  if (!ex) throw new Error(`no library movement for ${id}`);
  return ex;
};
const liftName = (id) => seedExerciseName(lib(id), locale);
const liftCues = (id) => seedExerciseCues(lib(id), locale);

const EXERCISES = Object.keys(LIFTS).map((id) => ({
  id,
  name: liftName(id),
  muscles: lib(id).muscles,
  defaultCues: liftCues(id),
  seedKey: LIFTS[id],
}));

/** The demo persona's own words, which a user in that language would type. */
const TEXT = {
  en: { upper: 'Upper A', lower: 'Lower A', upperNotes: 'Bench → row → press. Add 5 lb when all sets hit the top of the rep range.' },
  'es-PR': { upper: 'Tren Superior A', lower: 'Tren Inferior A', upperNotes: 'Banca → remo → press. Súbele 5 lb cuando todos los sets lleguen al tope del rango de reps.' },
  'pt-BR': { upper: 'Superiores A', lower: 'Inferiores A', upperNotes: 'Supino → remada → desenvolvimento. Some 5 lb quando todas as séries chegarem ao topo da faixa de reps.' },
}[locale];

/** Progressive sessions: the load creeps up week over week, which is what
 *  makes the Train screenshot read as a real training history rather than
 *  four identical days. */
const SESSIONS = [
  { id: 'demo-session-1', templateId: 'demo-template-upper', daysAgo: 12, name: TEXT.upper, durationMin: 58, lifts: [['demo-ex-bench', 165], ['demo-ex-row', 155], ['demo-ex-ohp', 105]] },
  { id: 'demo-session-2', daysAgo: 10, name: TEXT.lower, durationMin: 64, lifts: [['demo-ex-squat', 225], ['demo-ex-rdl', 185]] },
  { id: 'demo-session-3', templateId: 'demo-template-upper', daysAgo: 5, name: TEXT.upper, durationMin: 61, lifts: [['demo-ex-bench', 170], ['demo-ex-row', 160], ['demo-ex-ohp', 105]] },
  { id: 'demo-session-4', daysAgo: 3, name: TEXT.lower, durationMin: 66, lifts: [['demo-ex-squat', 235], ['demo-ex-rdl', 190]] },
  { id: 'demo-session-5', templateId: 'demo-template-upper', daysAgo: 1, name: TEXT.upper, durationMin: 59, lifts: [['demo-ex-bench', 170], ['demo-ex-row', 165], ['demo-ex-ohp', 110]] },
];

// ─── Build the document set ────────────────────────────────────────────
/** Every write this run will make: [path, data]. Built before anything is
 *  sent so --dry-run can print the exact plan. */
function buildDocs(uid) {
  const docs = [];
  const now = new Date();
  const createdAt = dayAt(WEIGHT_DAYS + 2, 9);

  docs.push([
    `users/${uid}`,
    {
      ...PROFILE,
      createdAt: Timestamp.fromDate(createdAt),
      lastSeenAt: Timestamp.fromDate(now),
      profileCompleted: true,
      // Excludes this account from retention cohorts (functions/src/retention.ts).
      // A seeded account is a perfect user by construction — 83 logs against a
      // back-dated createdAt — so at this project's sample size it is the single
      // largest distortion in the metric. Client-immutable per firestore.rules.
      syntheticAccount: true,
      onboardingV2CompletedAt: Timestamp.fromDate(createdAt),
      ageConfirmedAt: Timestamp.fromDate(createdAt),
      targetsRefinedAt: Timestamp.fromDate(dayAt(WEIGHT_DAYS - 3, 9)),
      timezoneOffsetMin: -new Date().getTimezoneOffset(),
    },
  ]);

  // Weight: a real cut is a noisy downward line, not a ruler. The trend has
  // to survive the noise — that is the whole claim of the first screenshot.
  for (let d = WEIGHT_DAYS - 1; d >= 0; d--) {
    const progress = (WEIGHT_DAYS - 1 - d) / (WEIGHT_DAYS - 1);
    const weight = START_WEIGHT + (END_WEIGHT - START_WEIGHT) * progress + jitter(0.7);
    docs.push([`users/${uid}/dailyWeights/${dateKey(dayAt(d, 7))}`, { weight: round(weight, 1) }]);
  }

  // Logs. Today is deliberately PARTIAL — a full day leaves nothing left in
  // the rings, and "calories left" is the number the app is about.
  for (let d = LOG_DAYS - 1; d >= 0; d--) {
    const day = MEALS[(LOG_DAYS - d) % MEALS.length];
    const meals = d === 0 ? day.slice(0, 3) : day;
    for (const [i, m] of meals.entries()) {
      const ts = dayAt(d, m.hour, m.minute);
      if (ts > new Date() && !(anyHour && d === 0)) continue; // don't write meals in the future
      docs.push([
        `users/${uid}/dailyLogs/demo-${dateKey(ts)}-${i}`,
        {
          calories: Math.round(m.calories + jitter(35)),
          protein: Math.round(m.protein + jitter(4)),
          carbs: Math.round(m.carbs + jitter(6)),
          fat: Math.round(m.fat + jitter(3)),
          mealLabel: m.mealLabel,
          mealType: m.mealType,
          timestamp: Timestamp.fromDate(ts),
        },
      ]);
    }
    docs.push([`users/${uid}/dailyWater/${dateKey(dayAt(d, 12))}`, { flOz: Math.round(72 + jitter(20)) }]);
    docs.push([`users/${uid}/dailySleep/${dateKey(dayAt(d, 7))}`, { hours: round(7 + jitter(1), 1) }]);
  }

  for (const p of PRESETS) {
    const { id, ...data } = p;
    docs.push([`users/${uid}/presets/${id}`, data]);
  }

  for (const e of EXERCISES) {
    const { id, ...data } = e;
    docs.push([
      `users/${uid}/exercises/${id}`,
      { ...data, createdAt: Timestamp.fromDate(dayAt(WEIGHT_DAYS, 18)) },
    ]);
  }

  docs.push([
    `users/${uid}/workoutTemplates/demo-template-upper`,
    {
      name: TEXT.upper,
      notes: TEXT.upperNotes,
      exercises: [
        { exerciseId: 'demo-ex-bench', name: liftName('demo-ex-bench'), targetLoad: 170, cues: liftCues('demo-ex-bench'), plannedSets: [{ kind: 'working' }, { kind: 'working' }, { kind: 'working' }], progression: { targetReps: 8, holdSessions: 2, incrementLb: 5 } },
        { exerciseId: 'demo-ex-row', name: liftName('demo-ex-row'), targetLoad: 165, cues: liftCues('demo-ex-row'), plannedSets: [{ kind: 'working' }, { kind: 'working' }, { kind: 'working' }] },
        { exerciseId: 'demo-ex-ohp', name: liftName('demo-ex-ohp'), targetLoad: 110, cues: liftCues('demo-ex-ohp'), plannedSets: [{ kind: 'working' }, { kind: 'working' }, { kind: 'working' }] },
      ],
      createdAt: Timestamp.fromDate(dayAt(WEIGHT_DAYS, 18)),
      updatedAt: Timestamp.fromDate(dayAt(6, 18)),
    },
  ]);

  for (const s of SESSIONS) {
    const ts = dayAt(s.daysAgo, 18, 15);
    docs.push([
      `users/${uid}/workoutSessions/${s.id}`,
      {
        status: 'completed',
        // Only the Upper A sessions came from the Upper A template (S25 r24,
        // TRN-12 capture note): tagging the Lower A ones too put their 64/66
        // min into the template card's "usually" duration. Lower A has no
        // template in this seed, so its sessions carry none.
        ...(s.templateId ? { templateId: s.templateId } : {}),
        templateName: s.name,
        timestamp: Timestamp.fromDate(ts),
        durationMin: s.durationMin,
        bodyweight: round(START_WEIGHT + (END_WEIGHT - START_WEIGHT) * ((WEIGHT_DAYS - s.daysAgo) / WEIGHT_DAYS), 1),
        sleepHours: round(7 + jitter(0.8), 1),
        exercises: s.lifts.map(([exerciseId, load]) => ({
          exerciseId,
          name: liftName(exerciseId),
          targetLoad: load,
          cues: [],
          // No warm-up row: the template has three working sets, and a seeded
          // warm-up at index 0 became set 1's PREV ("94×8") in the Train frame.
          sets: [
            { kind: 'working', weight: load, reps: 8, rir: 2, done: true },
            { kind: 'working', weight: load, reps: 8, rir: 1, done: true },
            { kind: 'working', weight: load, reps: rnd() > 0.5 ? 7 : 8, rir: 0, done: true },
          ],
        })),
        createdAt: Timestamp.fromDate(ts),
        updatedAt: Timestamp.fromDate(new Date(ts.getTime() + s.durationMin * 60_000)),
      },
    ]);
  }

  for (const [i, daysAgo] of [WEIGHT_DAYS - 1, 14, 0].entries()) {
    const ts = dayAt(daysAgo, 7, 30);
    docs.push([
      `users/${uid}/measurements/demo-measurement-${i}`,
      {
        timestamp: Timestamp.fromDate(ts),
        waist: round(34.5 - i * 0.6, 1),
        chest: round(41 + i * 0.1, 1),
        neck: 15.5,
      },
    ]);
  }

  assertWritable(docs);
  return docs;
}

/** Firestore rejects `undefined` and NaN at write time, which on a 171-doc
 *  batch means a half-seeded account. Catch it while it is still cheap —
 *  --dry-run runs this too, so a bad edit surfaces before any credentials. */
function assertWritable(docs) {
  const walk = (value, path) => {
    if (value === undefined) throw new Error(`undefined at ${path}`);
    if (typeof value === 'number' && !Number.isFinite(value)) throw new Error(`non-finite number at ${path}`);
    if (value instanceof Timestamp || value === null) return;
    if (Array.isArray(value)) return value.forEach((v, i) => walk(v, `${path}[${i}]`));
    if (typeof value === 'object') return Object.entries(value).forEach(([k, v]) => walk(v, `${path}.${k}`));
  };
  for (const [docPath, data] of docs) walk(data, docPath);
}

/** Whether a seeded write replaces the document instead of merging into it:
 *  under --reset, every document below the profile; the profile never. */
function replacesDoc(path, resetting) {
  return resetting && path.split('/').length > 2;
}

// ─── Run ───────────────────────────────────────────────────────────────
async function main() {
  // --dry-run touches neither Auth nor Firestore, so it needs no credentials
  // and cannot write anything. Build the plan and print it.
  if (dryRun) {
    const docs = buildDocs('DRY-RUN-UID');
    const byCollection = {};
    for (const [path] of docs) {
      const col = path.split('/').slice(0, -1).join('/').replace('DRY-RUN-UID', '{uid}');
      byCollection[col] = (byCollection[col] ?? 0) + 1;
    }
    console.log(`(dry run) ${docs.length} document(s) for ${email}:`);
    for (const [col, n] of Object.entries(byCollection)) {
      console.log(`  ${String(n).padStart(4)}  ${col}${replacesDoc(`${col}/x`, reset) ? '  (replaced whole: --reset)' : ''}`);
    }
    console.log('\nNothing was written. Drop --dry-run to apply.');
    return;
  }

  initializeApp({ credential: applicationDefault(), projectId: PROJECT_ID });
  const auth = getAuth();
  const db = getFirestore();

  // `--mark-only` exists for accounts that predate the `syntheticAccount`
  // marker. A full re-seed would also stamp it, but review@ holds hand-made
  // rows and re-seeding it needs --force, i.e. overwriting them. This writes
  // the one field and nothing else.
  if (markOnly) {
    const { uid: markUid } = await auth.getUserByEmail(email);
    await db.doc(`users/${markUid}`).set({ syntheticAccount: true }, { merge: true });
    console.log(`✓ marked ${email} (uid ${markUid}) syntheticAccount=true — no other field touched`);
    console.log('  It will drop out of config/retention on the next 09:00 UTC pass.');
    return;
  }

  let uid;
  let created = false;
  try {
    ({ uid } = await auth.getUserByEmail(email));
  } catch (e) {
    if (e.code !== 'auth/user-not-found') throw e;
    if (!password) {
      console.error(
        `No account exists for ${email} and no --password given.\n` +
          'Pass --password to create it (App Review needs credentials that actually work).',
      );
      process.exit(1);
    }
    ({ uid } = await auth.createUser({ email, password, emailVerified: true }));
    created = true;
  }

  // Guard: never overwrite an account with a real history by mistake. The
  // seed's own rows are recognisable by their `demo-` id prefix, so a re-seed
  // of this same account still passes.
  if (!force) {
    const existing = await db.collection(`users/${uid}/dailyLogs`).limit(400).get();
    const foreign = existing.docs.filter((d) => !d.id.startsWith('demo-')).length;
    if (foreign > 0) {
      console.error(
        `Refusing to seed: ${email} already has ${foreign} log(s) this script did not write.\n` +
          'That looks like a real account. Pass --force only if you are certain.',
      );
      process.exit(1);
    }
  }

  if (reset) {
    for (const col of DAY_KEYED) {
      const snap = await db.collection(`users/${uid}/${col}`).get();
      if (snap.empty) continue;
      for (let i = 0; i < snap.docs.length; i += 450) {
        const batch = db.batch();
        for (const d of snap.docs.slice(i, i + 450)) batch.delete(d.ref);
        await batch.commit();
      }
      console.log(`  reset ${col}: deleted ${snap.size}`);
    }
  }

  const docs = buildDocs(uid);

  // 450, not 500: Firestore's cap is 500 writes per batch and the same margin
  // the ledger's importLogs uses.
  for (let i = 0; i < docs.length; i += 450) {
    const batch = db.batch();
    for (const [path, data] of docs.slice(i, i + 450)) {
      if (replacesDoc(path, reset)) batch.set(db.doc(path), data);
      else batch.set(db.doc(path), data, { merge: true });
    }
    await batch.commit();
  }

  if (password && !created) await auth.updateUser(uid, { password, emailVerified: true });

  console.log(`✓ seeded ${docs.length} docs for ${email} (uid ${uid})${created ? ' — account created' : ''}`);
  console.log('\nNext:');
  console.log('  1. Sign in on the phone, confirm Today/Trends/Train look right');
  console.log('  2. Capture into store-assets/raw/<locale>/ (see store-assets/README.md)');
  console.log('  3. Put these credentials in the App Review notes — docs/app-store-metadata.md §1');
}

main().catch((e) => {
  console.error('seed failed:', e);
  process.exit(1);
});
