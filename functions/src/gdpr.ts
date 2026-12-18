import { Timestamp } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";
import { getStorage } from "firebase-admin/storage";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { ErrorCode } from "./error-codes";
import { callerAccess, dailyQuota, db } from "./init";
import { redactProfileSecrets } from "./redact";
import { APPLE_SECRETS, revokeAppleToken } from "./apple-signin";
import { ouraClientSecret } from "./oura-link";
import { revokeProviderGrants } from "./revoke-grants";

// ─── GDPR: data export (Art. 20) + account deletion (Art. 17) ──────

const DELETE_ACCOUNT_MIN_INTERVAL_MS = 5_000;
const EXPORT_DATA_MIN_INTERVAL_MS = 30_000;

/**
 * Every subcollection under `users/{uid}` — the single list that Art. 17
 * (erasure) and Art. 20 (portability) both derive from.
 *
 * **It is one list because keeping two in step by hand already failed.** The
 * erasure list used to be missing `workoutSessions`, `workoutTemplates` and
 * `exercises`; that was found and fixed. The export list was missing the same
 * three, and *stayed* missing them — the fix was applied to one obligation and
 * not the other, which is invisible from either function on its own. Firestore
 * does not cascade, and nothing enumerates subcollections for us, so a name
 * that is absent here is data we keep forever (Art. 17) or refuse to hand over
 * (Art. 20), silently in both directions.
 *
 * Adding a subcollection? Add it here and it is covered by both. That is the
 * whole point of the shape.
 */
export const USER_SUBCOLLECTIONS = [
  "dailyLogs",
  "presets",
  "customFoods",
  "reports",
  "dailyWeights",
  "dailyWater",
  "dailySleep",
  // Evening hunger ratings (2026-10-20) — added with the collection.
  "dailyHunger",
  // "Day fully logged?" answers (2026-10-24, `complete-day.ts`) — the user's
  // own statement about their diary, so erasable and portable. Added with the
  // collection.
  "dailyLogged",
  // Deleted Health / Oura workouts, by sourceId (2026-10-20,
  // `health-tombstones.ts`) — written by the server, about the user's own
  // health records, so erasable and portable. Swept AGAIN after the profile
  // is deleted (step 3c), because erasing sessions fires the trigger.
  "healthTombstones",
  "measurements",
  "photos",
  "workoutSessions",
  "workoutTemplates",
  "exercises",
  // Superset drafts of templates (2026-10-11) — the user's own programme, so
  // erasable and portable like `workoutTemplates`. Added with the collection.
  "templateDrafts",
  // Completed fasts (ADR-0032, #97). Added in the same change that created the
  // collection, which is the point of `gdpr-collection-parity.spec.ts`: the
  // workout trio was erasable for months before anyone made it portable,
  // because the two lists were maintained by hand and drifted.
  "fasts",
  // The retrospective milestone record (#108/#109/#110). Added in the same
  // change that created the collection — and it was `gdpr-collection-parity`
  // that made that happen rather than diligence: the rules block was written
  // first and this list was forgotten, exactly the drift the spec exists for.
  "milestones",
  // ── Added 2026-08-26 (#99). These three existed in `firestore.rules` and in
  // neither obligation, which is the exact failure this constant was created
  // to end — it ended it for the collections that were in the list, and nobody
  // re-derived the list from the rules afterwards.
  //
  // Steps and active energy imported from Apple Health / Health Connect. Health
  // data about a person, so both erasable and portable.
  "dailyActivity",
  // Text the user wrote, under their own uid.
  "feedback",
  // The client-READABLE half of a provider link: connected, connectedAt,
  // lastSyncedAt, lastRecordCount. Erased by nothing until now, so a deleted
  // account left a record saying it had been connected to Oura and when it
  // last synced.
  //
  // **It holds no credential, and that is worth stating because the first
  // reading of this gap said it did.** The Oura refresh token lives at
  // `users/{uid}/private/oura` (`oura-link.ts`), and `private` has been in this
  // list all along — so the token was always erased. What survived was status,
  // which is a real Art. 17 gap and not a leaked secret. It is exported like
  // any other personal data for the same reason: withholding it would need the
  // bearer-token argument that applies to `private` and does not apply here.
  "integrations",
  "private",
  // The calorie/protein targets in effect each day, and why they moved
  // (2026-10-08, `packages/core/src/target-history.ts`). Derived from the
  // user's own data and goals — personal, so erasable and portable.
  "dailyTargets",
  // Scheduled cloud export settings (2026-12-14, `docs/cloud-export.md`):
  // the user's own schedule and folder path. Added with the collection.
  "settings",
] as const;

/**
 * Subcollections deliberately withheld from the Art. 20 export, and why.
 *
 * Art. 20 covers *personal data*, not bearer tokens. `private` holds the Apple
 * refresh token — handing it back in a downloadable JSON widens its blast
 * radius for no portability benefit, the same reasoning `redactProfileSecrets`
 * applies to the profile doc. Erasure still covers it; only export skips it.
 *
 * **Withheld from EXPORT is not withheld from ERASURE**, and that distinction
 * is the whole reason this set exists separately from `USER_SUBCOLLECTIONS`.
 *
 * `integrations` was briefly added here while fixing #99, on the belief that it
 * held the Oura grant. It does not — it is the client-READABLE half of a
 * provider link (connected, connectedAt, lastSyncedAt), and the token is in
 * `private`. It is exported, because excluding it would have rested on an
 * argument that turned out not to apply to it.
 */
/** Subcollections erased a SECOND time, after the profile is gone, because a
 *  trigger fired by step 1's deletes can write to them (step 3c). Each is
 *  also in {@link USER_SUBCOLLECTIONS}. */
export const SWEPT_AFTER_PROFILE = ["healthTombstones"] as const;

export const EXPORT_EXCLUDED: ReadonlySet<string> = new Set(["private"]);

/**
 * Personal data that is NOT under `users/{uid}`.
 *
 * `USER_SUBCOLLECTIONS` made the two obligations agree with each other. It can
 * only ever reach children of `users/{uid}`, and that limit was known: the
 * parity spec's own comment records that an earlier pass saw `publicSlugs` and
 * `usageEvents`, correctly refused to add them to that list (doing so would
 * have deleted another user's slug reservation), and stopped there. Refusing
 * to put them in the subcollection list was right. Concluding that they
 * therefore needed no erasure was the part nobody asked.
 *
 * `firestore.rules` had already written down the intent for one of them —
 * *"Deletion is the account-deletion path, which runs in the admin SDK and
 * bypasses these rules"* — against a delete path that never touched the
 * collection. Measured 2026-09-16: 7 `usageEvents` documents belonging to 3
 * accounts that no longer exist in Firebase Auth.
 *
 * Each entry says how a document is traced back to a uid, because that is the
 * part that differs — a doc id prefix, a `uid` field, or a second collection
 * keyed by a value the first one holds.
 */
export const UID_KEYED_TOP_LEVEL = [
  {
    /** `usageEvents/<uid>_<YYYY-MM-DD>` — per-day product counters. Integer
     *  counts only, but they are counts OF one identified person's behaviour,
     *  which is what makes them personal data rather than statistics. */
    collection: "usageEvents",
    by: "uid-field",
  },
  {
    /** `publicSlugs/<slug>` = `{ uid, claimedAt }`, and `publicProfiles/<slug>`
     *  is the world-readable mirror keyed by that same slug.
     *
     *  **This is the more dangerous of the two and the less obvious.** The
     *  mirror is maintained by `onUserUpdate`, an `onDocumentUpdated` trigger,
     *  and `deleteAccount` DELETES `users/{uid}` — a delete does not fire an
     *  update trigger, and there is no `onDocumentDeleted` anywhere in
     *  `functions/src`. So a deleted account's display name, start weight,
     *  current weight and goal would stay readable by anyone, forever, at
     *  `ignia.fit/u/<slug>`. No live orphan exists today only because no
     *  account currently has a public profile (measured 2026-09-16: zero
     *  documents in both collections) — the gap is latent, not absent, and
     *  `/u/**` is a kept surface (ADR-0036). */
    collection: "publicSlugs",
    by: "uid-field",
    /** Deleted alongside, keyed by the slug (the `publicSlugs` doc id). */
    mirror: "publicProfiles",
  },
] as const;

/**
 * Every OTHER top-level collection in `firestore.rules`, and why erasure does
 * not touch it. A reason, not an omission — the parity spec requires each one
 * to appear either here or above, so a new top-level collection cannot be
 * added without someone deciding which it is.
 */
export const TOP_LEVEL_NOT_ERASED: Readonly<Record<string, string>> = {
  users: "the account root itself — erased by deleteAccount, subcollections via USER_SUBCOLLECTIONS",
  consultationQuota:
    "uid-keyed, and already erased — dailyQuota.deleteAll(uid) covers the photo, consultation and weekly-report counters",
  customers:
    "Stripe extension, REMOVED 2026-08-31 (CLAUDE.md); zero documents as of 2026-09-16. If subscriptions ever ship they go through Apple/Google IAP and this decision is re-made then",
  emailRateLimits:
    "mostly not uid-keyed: password-reset ids are a hash of the address or IP (`pw_email_<hash>`, `pw_ip_<hash>`), which is the point — the limiter never stores what it throttles. The ONE uid-keyed id, `verify_uid_<uid>` (verify-email.ts), IS erased — see UID_KEYED_RATE_LIMIT_DOCS",
  auditLogs:
    "record of ADMIN actions, retained deliberately for two years (data-retention.ts deletes older entries). An accountability log that the subject of an action can erase is not an accountability log; retention here is the legitimate-interest basis, not an oversight",
  config: "server-side configuration and aggregates; no personal data",
  opsBudget: "org-wide spend ceiling and kill-switch; no personal data",
  products: "Stripe catalog data; no personal data",
  status: "the /status heartbeat; no personal data",
  public: "public aggregate stats and app-version; no personal data",
  publicProfiles: "erased as the mirror of publicSlugs — see UID_KEYED_TOP_LEVEL",
};

/**
 * Rate-limit documents keyed by the uid itself — `<collection>/<uid>` — each
 * holding `{ lastCallAt, uid }` (`CallerAccess.enforceRateLimit`,
 * `food-search.ts`). None of these collections appears in `firestore.rules`
 * (they are server-only and fall to the catch-all deny), which is exactly why
 * the rules-derived parity spec could never see them and erasure missed them
 * until 2026-10-15: a deleted account left a last-used timestamp per feature.
 *
 * `deleteRateLimit` is deliberately NOT here: it is the limiter of the very
 * call doing the erasing, so it is removed last, after the Auth user — see
 * {@link eraseUserData}.
 */
export const UID_KEYED_RATE_LIMITS = [
  "photoRateLimit",
  "consultationRateLimit",
  "exportRateLimit",
  "accessStatusRateLimit",
  "foodSearchRateLimit",
  "foodDetailRateLimit",
] as const;

/**
 * Server-only docs keyed by the uid that are not rate limits, erased with
 * them. `cloudExportTokens/<uid>` holds the scheduled cloud export's refresh
 * token (`functions/src/cloud-export/store.ts`): top-level so the hourly tick
 * can list connected accounts without an index. A bearer token, so erased and
 * never exported — the same reasoning as `private`.
 */
export const UID_KEYED_SERVER_DOCS = ["cloudExportTokens"] as const;

/** Rate-limit docs whose id EMBEDS the uid rather than being it. */
export function uidKeyedRateLimitDocs(uid: string): string[] {
  return [`emailRateLimits/verify_uid_${uid}`];
}

/** Firestore's hard cap is 500 writes per batch; stay well under it. */
export const DELETE_BATCH_SIZE = 400;

/**
 * Delete `refs` in batches of at most {@link DELETE_BATCH_SIZE}.
 *
 * Every erasure path used to build ONE batch for a whole query result. A user
 * with 500+ `usageEvents` days (a year and a half of opening the app) or quota
 * docs then made `batch.commit()` throw `INVALID_ARGUMENT` — and account
 * deletion, a legal obligation, failed outright for the most engaged users.
 */
export async function deleteRefsInChunks(
  firestore: FirebaseFirestore.Firestore,
  refs: FirebaseFirestore.DocumentReference[],
  chunkSize: number = DELETE_BATCH_SIZE,
): Promise<number> {
  let batches = 0;
  for (let i = 0; i < refs.length; i += chunkSize) {
    const batch = firestore.batch();
    for (const ref of refs.slice(i, i + chunkSize)) batch.delete(ref);
    await batch.commit();
    batches++;
  }
  return batches;
}

/**
 * Recursively delete all documents in a subcollection in batches of 500
 * (Firestore's max batch size). Firestore doesn't cascade on user or doc
 * deletion, so we have to walk each subcollection manually.
 */
async function deleteSubcollection(
  parentPath: string,
  subPath: string,
): Promise<void> {
  const collRef = db.collection(`${parentPath}/${subPath}`);
  const pageSize = 500;
  while (true) {
    const snap = await collRef.limit(pageSize).get();
    if (snap.empty) return;
    const batch = db.batch();
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    if (snap.size < pageSize) return;
  }
}

/**
 * Erase the uid-keyed TOP-LEVEL collections (see {@link UID_KEYED_TOP_LEVEL}).
 *
 * Driven off the constant for the same reason the subcollection path is: a
 * collection named in code and not in a list is the drift this file has
 * already paid for twice.
 *
 * Deliberately NOT folded into `USER_SUBCOLLECTIONS`. These are siblings of
 * `users/{uid}`, not children, and `deleteSubcollection` would resolve
 * `users/{uid}/publicSlugs` — a path that does not exist — while the real
 * documents survived. Worse, an earlier reading of that idea would have had
 * the delete walk `publicSlugs` wholesale and take other users' slug
 * reservations with it.
 */
async function deleteUidKeyedTopLevel(uid: string): Promise<string[]> {
  const mirrored: string[] = [];
  for (const entry of UID_KEYED_TOP_LEVEL) {
    const snap = await db.collection(entry.collection).where("uid", "==", uid).get();
    if (snap.empty) continue;
    const refs: FirebaseFirestore.DocumentReference[] = [];
    for (const d of snap.docs) {
      refs.push(d.ref);
      // The mirror is keyed by THIS document's id (the slug), not by the uid,
      // so it can only be found from here.
      const mirror = (entry as { mirror?: string }).mirror;
      if (mirror) {
        refs.push(db.doc(`${mirror}/${d.id}`));
        mirrored.push(`${mirror}/${d.id}`);
      }
    }
    // Chunked: one batch per collection overflowed Firestore's 500-write cap
    // for any account with 500+ `usageEvents` days.
    await deleteRefsInChunks(db, refs);
  }
  return mirrored;
}

/** Erase the uid-keyed rate-limit docs ({@link UID_KEYED_RATE_LIMITS}). */
async function deleteUidKeyedRateLimits(uid: string): Promise<void> {
  const refs = [
    ...UID_KEYED_RATE_LIMITS.map((c) => db.collection(c).doc(uid)),
    ...UID_KEYED_SERVER_DOCS.map((c) => db.collection(c).doc(uid)),
    ...uidKeyedRateLimitDocs(uid).map((path) => db.doc(path)),
  ];
  await deleteRefsInChunks(db, refs);
}

/**
 * Best-effort cancellation of any active Stripe subscriptions before the
 * Firebase Auth user is deleted. Writes `cancel_at_period_end: true` onto
 * the extension-managed subscription doc — the firestore-stripe-payments
 * extension picks up the write and mirrors it to Stripe, which is the
 * safe path that doesn't require us to hold the Stripe secret key here.
 *
 * Never throws: account deletion is a GDPR right-to-erasure path and
 * should not be blocked on a Stripe API blip. Any failure is logged so
 * operators can reconcile manually.
 */
async function cancelStripeSubscriptions(uid: string): Promise<void> {
  try {
    // Fetch all subscription docs and filter in memory. A `.where("status",
    // "in", [...])` would require a composite index on the subscriptions
    // subcollection that the Stripe extension doesn't create — without it
    // the query throws FAILED_PRECONDITION on first run. Subscription lists
    // per user are tiny (usually 0-2 docs), so the in-memory filter is free.
    const snap = await db
      .collection("customers")
      .doc(uid)
      .collection("subscriptions")
      .get();
    if (snap.empty) return;
    const ACTIVE = new Set(["trialing", "active", "past_due"]);
    const toCancel = snap.docs.filter((d) => ACTIVE.has(d.data()?.status as string));
    if (toCancel.length === 0) return;
    const batch = db.batch();
    toCancel.forEach((d) => {
      batch.set(d.ref, { cancel_at_period_end: true }, { merge: true });
    });
    await batch.commit();
    console.log(`cancelStripeSubscriptions: marked ${toCancel.length} sub(s) cancel_at_period_end for uid=${uid}`);
  } catch (err) {
    console.warn(
      `cancelStripeSubscriptions failed for uid=${uid} — Stripe customer may need manual cleanup in the dashboard.`,
      err,
    );
  }
}

// ─── GDPR Art. 20 data export ──────────────────────────────────────
// Returns a full JSON snapshot of everything we hold for the caller
// across `users/{uid}` + quota docs. CSV export in the dashboard covers
// daily logs only — this closes the "portability of all personal data"
// requirement. Response is inline JSON; the heaviest real-world account
// fits comfortably under the 10 MB callable response cap.
export const exportUserData = onCall({ maxInstances: 5 }, async (request) => {
  const { uid } = await callerAccess.resolveCaller(request, {
    collection: "exportRateLimit",
    minIntervalMs: EXPORT_DATA_MIN_INTERVAL_MS,
    errorCode: ErrorCode.RATE_LIMITED,
  });
  const userRef = db.doc(`users/${uid}`);

  const dumpCollection = async (name: string) => {
    const snap = await userRef.collection(name).get();
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  };

  // Driven off USER_SUBCOLLECTIONS so a new collection is exported the day it
  // is erasable, rather than the day someone notices. `workoutSessions`,
  // `workoutTemplates` and `exercises` join the payload here for the first
  // time — they were erasable but not portable.
  const exported = USER_SUBCOLLECTIONS.filter((name) => !EXPORT_EXCLUDED.has(name));
  // Art. 17 and Art. 20 cover the same data, and that is this file's whole
  // doctrine — so the usage counters join the payload the same day they become
  // erasable, rather than the day someone notices the asymmetry. They are
  // observed rather than volunteered, which does not exclude them: the test is
  // whether the data is about an identified person, and a per-day counter
  // under their uid is. The public-profile mirror is not exported: it is a
  // projection of the profile fields already in `profile`, and it is world-
  // readable, so there is nothing to hand back that the user cannot read.
  const [profileSnap, collections, photoQuota, consultationQuota, weeklyReportQuota, usageEvents] = await Promise.all([
    userRef.get(),
    Promise.all(exported.map((name) => dumpCollection(name))),
    dailyQuota.dump(uid, "photo"),
    dailyQuota.dump(uid, "consultation"),
    dailyQuota.dump(uid, "weeklyReport"),
    db.collection("usageEvents").where("uid", "==", uid).get()
      .then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() }))),
  ]);
  const byName = Object.fromEntries(exported.map((name, i) => [name, collections[i]]));

  // Redact credentials — GDPR Art. 20 scope is personal data, not bearer
  // tokens. `fcmToken` (push channel) and a legacy `webhookApiKey`
  // are stripped by the shared redactor so a downloadable JSON can't widen
  // their blast radius. See redact.ts.
  const profile = redactProfileSecrets(
    profileSnap.exists ? (profileSnap.data() as Record<string, unknown>) : null,
  );

  // Key order and names are unchanged for the eight collections that were
  // already here, so an existing consumer of the JSON sees only additions.
  const payload = {
    exportedAt: Timestamp.now().toDate().toISOString(),
    uid,
    profile,
    ...byName,
    photoQuota,
    consultationQuota,
    weeklyReportQuota,
    usageEvents,
  };

  // Callable response cap is ~10 MB. Reject early with a typed error so
  // the client can tell the user why — the default overflow surfaces as
  // a generic internal error that's impossible to act on.
  const serialized = JSON.stringify(payload);
  if (serialized.length > 9_000_000) {
    throw new HttpsError(
      "resource-exhausted",
      "Your data is too large for an inline export. Contact support to receive a download link.",
      { code: ErrorCode.RATE_LIMITED, sizeBytes: serialized.length },
    );
  }
  return payload;
});

/**
 * Erase everything the project holds for `uid`, then the Auth user itself.
 *
 * **The one erasure path.** `adminDeleteUser` (admin-ops.ts) used to carry its
 * own copy of this sequence with a hand-written list of SEVEN subcollections
 * against the seventeen in {@link USER_SUBCOLLECTIONS}, no Storage purge, no
 * `usageEvents` / `publicSlugs` sweep and no Apple revoke — so an account the
 * owner deleted from the console kept its custom foods, progress photos,
 * workouts, fasts, milestones, health imports, feedback, Oura link and public
 * profile mirror, forever. That is the same drift `USER_SUBCOLLECTIONS` was
 * created to end, reappearing one file over. Both callables now call this.
 *
 * Order matters and is unchanged from the owner-initiated flow: read the Apple
 * token, and revoke the provider grants, before `private` is wiped; delete the Auth user LAST so a failure
 * midway leaves an account that can retry rather than an orphaned tree with
 * no owner to retry it.
 */
export async function eraseUserData(uid: string): Promise<void> {
  const userPath = `users/${uid}`;

  // 0. Revoke the Sign in with Apple token (App Review 5.1.1(v)). Read it
  //    before step 1 wipes `private`. Best-effort: a revoke failure (or the
  //    Apple secrets not being mounted on the calling function) must never
  //    block deletion — deletion is the hard requirement, revocation the
  //    soft one.
  try {
    const appleSnap = await db.doc(`${userPath}/private/appleAuth`).get();
    const refreshToken = appleSnap.get("refreshToken");
    if (typeof refreshToken === "string" && refreshToken) {
      await revokeAppleToken(refreshToken);
    }
  } catch (e) {
    console.warn(`Apple token revoke failed for uid=${uid} (non-fatal):`, e);
  }

  // 0a. End the Oura and cloud-storage grants at the provider, while their
  //     tokens still exist: step 1 deletes Oura's (`private`), step 2 the
  //     cloud export's (`cloudExportTokens`). Never throws, never retries.
  await revokeProviderGrants(db, uid);

  // 0b. Take the public page down BEFORE deleting anything. Step 1 deletes
  //     `dailyWeights` one doc at a time and every delete fires
  //     `onDailyWeightWriteMirrorPublicProfile`, which rebuilds the mirror for
  //     any profile still marked public — so a trigger landing between step
  //     1c and step 3 could re-create the page this function just erased.
  //     With the flag off the trigger bails; the final sweep below catches
  //     anything already in flight. Best-effort: a missing profile is fine.
  const userSnap = await db.doc(userPath).get().catch(() => null);
  const profileSlug = userSnap?.exists ? (userSnap.data()?.["publicSlug"] as string | undefined) : undefined;
  if (userSnap?.exists) {
    await db.doc(userPath).update({ publicProfileEnabled: false }).catch((e: unknown) => {
      console.warn(`eraseUserData: could not disable public page uid=${uid} (non-fatal):`, e);
    });
  }

  // 1. Delete every subcollection under users/{uid}. The list lives in
  //    USER_SUBCOLLECTIONS above — Firestore does NOT cascade, so a name
  //    missing from it orphans that data forever (GDPR Art. 17 gap), which
  //    is exactly what happened to the workout* + exercises trio once.
  await Promise.all(
    USER_SUBCOLLECTIONS.map((name) => deleteSubcollection(userPath, name)),
  );

  // 1b. Purge progress-photo BYTES from Storage (ADR-0010). The Firestore
  //     index docs above don't cascade to the Storage objects, so without
  //     this the photos linger after account deletion — a GDPR Art. 17 gap.
  await getStorage()
    .bucket()
    .deleteFiles({ prefix: `users/${uid}/photos/` });

  // 1c. Purge the uid-keyed TOP-LEVEL collections. Firestore does not
  //     cascade and these are siblings of `users/{uid}`, so nothing above
  //     reaches them: `usageEvents` counters, and the public-profile slug
  //     plus its world-readable mirror. `firestore.rules` has claimed since
  //     it was written that this path deletes the usage counters; until now
  //     it did not.
  const mirrored = await deleteUidKeyedTopLevel(uid);

  // 2. Delete quota docs (photo + consultation + weekly report), and the
  //    uid-keyed rate-limit docs, which no list reached until 2026-10-15.
  await dailyQuota.deleteAll(uid);
  await deleteUidKeyedRateLimits(uid);

  // 3. Delete the user profile doc itself.
  await db.doc(userPath).delete();

  // 3b. Sweep the public mirror AGAIN, now that the profile is gone. A
  //     dailyWeights trigger that read the profile before step 0b can still
  //     have been mid-flight; from here on every trigger bails (no profile)
  //     and `writeMirrorIfOwned` refuses inside its own transaction. Only a
  //     slug nobody else holds is touched — a slug released in step 1c can in
  //     principle have been claimed by someone new in the meantime.
  const slugs = new Set<string>(mirrored.map((p) => p.split("/")[1]));
  if (profileSlug) slugs.add(profileSlug);
  for (const slug of slugs) {
    await db.runTransaction(async (tx) => {
      const slugSnap = await tx.get(db.doc(`publicSlugs/${slug}`));
      if (!slugSnap.exists || slugSnap.data()?.["uid"] === uid) {
        tx.delete(db.doc(`publicProfiles/${slug}`));
      }
    }).catch((e: unknown) => console.warn(`eraseUserData: final mirror sweep failed uid=${uid}:`, e));
  }

  // 3c. Sweep `healthTombstones` again. Step 1 deletes `workoutSessions`, and
  //     each delete fires `enforceHealthTombstones`, which records the
  //     session's imported workouts. It writes only inside a transaction that
  //     sees the profile, so anything it wrote landed BEFORE step 3 — and is
  //     caught here; from here on it writes nothing.
  for (const name of SWEPT_AFTER_PROFILE) await deleteSubcollection(userPath, name);

  // 4. Delete the Firebase Auth user. This signs them out of all
  //    sessions and prevents future logins. After this point the
  //    client's ID token is invalid.
  await getAuth().deleteUser(uid);

  // 5. Last of all, the limiter of the delete call itself. Removed after the
  //    Auth user so a deletion that failed midway still rate-limits its own
  //    retries; best-effort because the account is already gone.
  await db.collection("deleteRateLimit").doc(uid).delete().catch((e: unknown) => {
    console.warn(`eraseUserData: deleteRateLimit cleanup failed uid=${uid} (non-fatal):`, e);
  });
}

/** Every secret the shared erasure path reads; each callable that erases binds
 *  them. All existing versions, so no Secret Manager cost. */
export const ERASURE_SECRETS = [...APPLE_SECRETS, ouraClientSecret];

export const deleteAccount = onCall({ secrets: ERASURE_SECRETS }, async (request) => {
  const { uid } = await callerAccess.resolveCaller(request, {
    collection: "deleteRateLimit",
    minIntervalMs: DELETE_ACCOUNT_MIN_INTERVAL_MS,
    errorCode: ErrorCode.RATE_LIMITED,
  });

  try {
    // Flag any active Stripe subscriptions to cancel at period end so a
    // deleted user doesn't keep getting billed. The extension's own
    // auto-delete trigger handles the Stripe customer doc when the Auth
    // user is deleted, but doesn't cancel live subscriptions.
    await cancelStripeSubscriptions(uid);
    await eraseUserData(uid);

    console.log(`Account deleted for uid=${uid}`);
    return { success: true };
  } catch (err) {
    console.error(`deleteAccount failed for uid=${uid}:`, err);
    throw new HttpsError("internal", "Account deletion failed. Please contact support.", { code: ErrorCode.ACCOUNT_DELETE_FAILED });
  }
});
