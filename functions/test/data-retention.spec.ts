import { Timestamp } from "firebase-admin/firestore";
import { beforeEach, describe, expect, it } from "vitest";
import { freshUid, testDb } from "./helpers";
import { PURGE_AT_UTC_HOUR, purgeOldRecords, retentionCutoff, runDataRetention } from "../src/data-retention";

/** A clock far in the past, so other specs' "now" documents are never old. */
const NOW = new Date(Date.UTC(2010, 5, 15, PURGE_AT_UTC_HOUR, 20));
const CUTOFF = Date.UTC(2008, 5, 15, PURGE_AT_UTC_HOUR, 20);

async function seed(ms: number) {
  const db = testDb();
  const uid = freshUid("ret");
  const audit = db.doc(`auditLogs/${uid}`);
  const feedback = db.doc(`users/${uid}/feedback/f1`);
  await audit.set({ action: "x", timestamp: Timestamp.fromMillis(ms) });
  await feedback.set({ message: "m", createdAt: Timestamp.fromMillis(ms) });
  return { audit, feedback };
}
const exists = async (r: FirebaseFirestore.DocumentReference) => (await r.get()).exists;

describe("two-year retention (emulator)", () => {
  beforeEach(async () => { await purgeOldRecords(testDb(), NOW); });

  it("the cutoff is two calendar years back", () => {
    expect(retentionCutoff(new Date("2026-12-18T04:00:00Z")).toISOString()).toBe("2024-12-18T04:00:00.000Z");
  });

  it("deletes audit logs and feedback past the cutoff and keeps the rest", async () => {
    const old = await seed(CUTOFF - 1);
    const edge = await seed(CUTOFF);
    expect(await purgeOldRecords(testDb(), NOW)).toEqual({ auditLogs: 1, feedback: 1 });
    expect([await exists(old.audit), await exists(old.feedback)]).toEqual([false, false]);
    expect([await exists(edge.audit), await exists(edge.feedback)]).toEqual([true, true]);
  });

  it("stops at the per-run cap, oldest first, and the next run drains the rest", async () => {
    const newer = await seed(CUTOFF - 1_000);
    const oldest = await seed(CUTOFF - 2_000);
    expect(await purgeOldRecords(testDb(), NOW, 1)).toEqual({ auditLogs: 1, feedback: 1 });
    expect([await exists(oldest.audit), await exists(newer.audit)]).toEqual([false, true]);
    expect(await purgeOldRecords(testDb(), NOW, 1)).toEqual({ auditLogs: 1, feedback: 1 });
    expect(await exists(newer.feedback)).toBe(false);
  });

  it("runs on one UTC hour a day", async () => {
    const old = await seed(CUTOFF - 1);
    await runDataRetention(testDb(), new Date(NOW.getTime() + 3_600_000));
    expect(await exists(old.audit)).toBe(true);
    await runDataRetention(testDb(), NOW);
    expect(await exists(old.audit)).toBe(false);
  });
});
