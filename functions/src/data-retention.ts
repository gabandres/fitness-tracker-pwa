import { Timestamp, type Firestore } from "firebase-admin/firestore";
import { deleteRefsInChunks } from "./gdpr";

/**
 * Two-year retention (owner, 2026-12-18; stated in the privacy policy):
 * `auditLogs` entries and in-app feedback older than {@link RETENTION_YEARS}
 * are deleted. A task of the hourly dispatcher, never its own Cloud Scheduler
 * job (`docs/cost-discipline.md`).
 *
 * Cost: one run a day, at most {@link PURGE_LIMIT} documents per collection,
 * so at most 800 reads and 800 deletes; a day with nothing old costs two
 * empty queries. A backlog larger than the cap drains over the next days.
 *
 * Indexes: `auditLogs.timestamp` is Firestore's automatic single-field index;
 * the `feedback` collection group on `createdAt` is in `firestore.indexes.json`
 * (the admin panel's query already uses it).
 */
export const RETENTION_YEARS = 2;
export const PURGE_LIMIT = 400;
/** 04:00 UTC: away from the 09:00 retention cohorts. */
export const PURGE_AT_UTC_HOUR = 4;

export function retentionCutoff(now: Date): Date {
  const d = new Date(now);
  d.setUTCFullYear(d.getUTCFullYear() - RETENTION_YEARS);
  return d;
}

/** Delete what is past the cutoff, oldest first. Testable at any hour. */
export async function purgeOldRecords(
  db: Firestore,
  now: Date,
  limit: number = PURGE_LIMIT,
): Promise<{ auditLogs: number; feedback: number }> {
  const cutoff = Timestamp.fromDate(retentionCutoff(now));
  const purge = async (query: FirebaseFirestore.Query, field: string): Promise<number> => {
    // `select()` returns the references only, not the report's text.
    const snap = await query.where(field, "<", cutoff).orderBy(field, "asc").limit(limit).select().get();
    await deleteRefsInChunks(db, snap.docs.map((d) => d.ref));
    return snap.size;
  };
  // Independent: one failing must not keep the other's old records.
  const [auditLogs, feedback] = await Promise.allSettled([
    purge(db.collection("auditLogs"), "timestamp"),
    purge(db.collectionGroup("feedback"), "createdAt"),
  ]);
  const failed = [auditLogs, feedback].find((r) => r.status === "rejected");
  if (failed) throw (failed as PromiseRejectedResult).reason;
  return {
    auditLogs: (auditLogs as PromiseFulfilledResult<number>).value,
    feedback: (feedback as PromiseFulfilledResult<number>).value,
  };
}

/** The hourly dispatcher's task: returns at once on 23 hours of the day. */
export async function runDataRetention(db: Firestore, now: Date = new Date()): Promise<void> {
  if (now.getUTCHours() !== PURGE_AT_UTC_HOUR) return;
  const n = await purgeOldRecords(db, now);
  if (n.auditLogs + n.feedback > 0) console.log(`runDataRetention: deleted ${n.auditLogs} audit logs, ${n.feedback} feedback`);
}
