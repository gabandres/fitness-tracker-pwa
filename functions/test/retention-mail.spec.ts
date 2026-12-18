import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { Timestamp } from "firebase-admin/firestore";
import {
  DAY_MS,
  OWNER_EMAILS,
  freshStartSkip,
  isExcludedAddress,
  landmarkAt,
  landmarkOffsets,
  readLatches,
  surveySkip,
  type Latches,
} from "../src/retention-mail";
import { measuredDays } from "../src/measured-days";
import { freshStartEmail, retentionSurveyEmail } from "../src/email-templates";
import { EMAIL_LOCALE_TAGS } from "../src/locales";

const NONE: Latches = { retentionSurveySentAt: null, freshStartEmailAt: null };
const ts = (ms: number) => Timestamp.fromMillis(ms);

describe("who is not a user", () => {
  it("excludes the owner, Ignia's own domain, test and screenshot accounts", () => {
    for (const e of [
      "GabrielAndresBermudez@gmail.com", "demo@ignia.fit", "review@ignia.fit", "maestro-1@gmail.com",
      "screenshots-ios@x.com", "a@example.com", "me+test1@gmail.com",
    ]) expect(isExcludedAddress(e), e).toBe(true);
    expect(isExcludedAddress("ana@gmail.com")).toBe(false);
  });

  it("names the same owner as SEED_ADMINS in admin-claims.ts", () => {
    const src = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../src/admin-claims.ts"), "utf8");
    const seed = /const SEED_ADMINS = \[([^\]]*)\]/.exec(src)?.[1] ?? "";
    expect([...seed.matchAll(/"([^"]+)"/g)].map((m) => m[1])).toEqual([...OWNER_EMAILS]);
  });

  it("reads latches from Timestamps and ignores junk", () => {
    expect(readLatches({ retentionSurveySentAt: ts(5), freshStartEmailAt: "x" })).toEqual({ retentionSurveySentAt: 5, freshStartEmailAt: null });
    expect(readLatches(undefined)).toEqual(NONE);
  });
});

describe("survey recipients (lever 2)", () => {
  const NOW = Date.parse("2026-12-18T14:00:00Z");
  const base = { profile: { createdAt: ts(NOW - 40 * DAY_MS) }, totalLogs: 5, lastLogMs: NOW - 10 * DAY_MS, latches: NONE, nowMs: NOW };

  it("takes an activated user, signed up in 120 days, idle 7+ days", () => {
    expect(surveySkip(base)).toBeNull();
  });

  it("says why everyone else is out", () => {
    expect(surveySkip({ ...base, profile: { ...base.profile, syntheticAccount: true } })).toBe("synthetic");
    expect(surveySkip({ ...base, profile: { ...base.profile, weeklyDigestOptIn: false } })).toBe("unsubscribed");
    expect(surveySkip({ ...base, profile: { createdAt: ts(NOW - 121 * DAY_MS) } })).toBe("outsideWindow");
    expect(surveySkip({ ...base, totalLogs: 2 })).toBe("notActivated");
    expect(surveySkip({ ...base, lastLogMs: NOW - 6 * DAY_MS })).toBe("stillLogging");
    expect(surveySkip({ ...base, latches: { ...NONE, retentionSurveySentAt: NOW - 90 * DAY_MS } })).toBe("alreadySurveyed");
    expect(surveySkip({ ...base, latches: { ...NONE, freshStartEmailAt: NOW - 2 * DAY_MS } })).toBe("recentFreshStart");
    expect(surveySkip({ ...base, latches: { ...NONE, freshStartEmailAt: NOW - 8 * DAY_MS } })).toBeNull();
  });
});

describe("landmarks (lever 6)", () => {
  // Monday 2026-12-21, 13:00Z = 09:00 in Puerto Rico (offset 240).
  const MON_PR_9 = Date.parse("2026-12-21T13:00:00Z");

  it("is 09:xx local on a Monday, the 1st, or Jan 1 — Jan 1 first, then the 1st", () => {
    expect(landmarkAt(MON_PR_9, 240)).toBe("week");
    expect(landmarkAt(MON_PR_9 + 3_600_000, 240)).toBeNull(); // 10:00
    expect(landmarkAt(MON_PR_9, 300)).toBeNull(); // 08:00 in UTC-5
    expect(landmarkAt(MON_PR_9 + 86_400_000, 240)).toBeNull(); // Tuesday
    expect(landmarkAt(Date.parse("2027-01-01T13:00:00Z"), 240)).toBe("year");
    expect(landmarkAt(Date.parse("2027-02-01T13:00:00Z"), 240)).toBe("month");
    // Monday 2027-03-01: the month wins.
    expect(landmarkAt(Date.parse("2027-03-01T13:00:00Z"), 240)).toBe("month");
  });

  it("lists the offsets at a landmark now, and none on an ordinary hour", () => {
    expect(landmarkOffsets(MON_PR_9)).toEqual([195, 210, 225, 240]);
    expect(landmarkOffsets(Date.parse("2026-12-23T13:00:00Z"))).toEqual([]); // a Wednesday
  });

  const base = {
    profile: { timezoneOffsetMin: 240 }, totalLogs: 20, lastLogMs: MON_PR_9 - 10 * DAY_MS, latches: NONE, nowMs: MON_PR_9,
  };

  it("reads a profile with no offset as Puerto Rico", () => {
    expect(freshStartSkip({ ...base, profile: {} })).toBeNull();
    expect(freshStartSkip({ ...base, profile: {}, nowMs: MON_PR_9 + 3_600_000, lastLogMs: MON_PR_9 - 10 * DAY_MS })).toBe("notLandmark");
  });

  it("sends once per lapse: again only after a new log and a new lapse", () => {
    expect(freshStartSkip(base)).toBeNull();
    const stamped = { ...NONE, freshStartEmailAt: MON_PR_9 - 14 * DAY_MS };
    // Stamp after the newest log: this lapse had its email.
    expect(freshStartSkip({ ...base, latches: stamped, lastLogMs: MON_PR_9 - 21 * DAY_MS })).toBe("alreadyThisLapse");
    // They logged after the stamp and lapsed again: one more.
    expect(freshStartSkip({ ...base, latches: stamped, lastLogMs: MON_PR_9 - 10 * DAY_MS })).toBeNull();
  });

  it("keeps the 7–30 day window, the activation bar and the quiet week after a survey", () => {
    expect(freshStartSkip({ ...base, lastLogMs: MON_PR_9 - 6 * DAY_MS })).toBe("notIdle");
    expect(freshStartSkip({ ...base, lastLogMs: MON_PR_9 - 31 * DAY_MS })).toBe("tooIdle");
    expect(freshStartSkip({ ...base, totalLogs: 2 })).toBe("notActivated");
    expect(freshStartSkip({ ...base, latches: { ...NONE, retentionSurveySentAt: MON_PR_9 - 3 * DAY_MS } })).toBe("recentlySurveyed");
    expect(freshStartSkip({ ...base, latches: { ...NONE, retentionSurveySentAt: MON_PR_9 - 8 * DAY_MS } })).toBeNull();
    expect(freshStartSkip({ ...base, profile: { weeklyDigestOptIn: false } })).toBe("unsubscribed");
    expect(freshStartSkip({ ...base, profile: { syntheticAccount: true } })).toBe("synthetic");
  });
});

describe("measured days, counted by core", () => {
  const NOW = Date.parse("2026-12-21T13:00:00Z");
  const at = (daysAgo: number, hourUtc = 16) => Date.parse("2026-12-21T00:00:00Z") - daysAgo * DAY_MS + hourUtc * 3_600_000;

  it("counts a day with several meals once, and leaves out a finished day under 1,000 kcal", () => {
    const logs = [
      { ms: at(10), kcal: 600 }, { ms: at(10, 22), kcal: 900 }, // one day, 1,500
      { ms: at(9), kcal: 400 }, // under 1,000: not complete
      { ms: at(8), kcal: 2000 },
    ];
    expect(measuredDays(logs, {}, 240, NOW)).toBe(2);
    // "Day fully logged? yes" puts the small day back.
    const key9 = new Date(at(9) - 240 * 60_000).toISOString().slice(0, 10);
    expect(measuredDays(logs, { [key9]: true }, 240, NOW)).toBe(3);
  });

  it("keys days in the user's zone, not UTC", () => {
    // One Puerto Rico evening, two UTC days: 800 + 800 is one complete day in
    // the user's zone and two incomplete ones in UTC.
    const a = Date.parse("2026-12-10T23:00:00Z"); // 19:00 PR, Dec 10
    const b = Date.parse("2026-12-11T03:30:00Z"); // 23:30 PR, Dec 10
    expect(measuredDays([{ ms: a, kcal: 800 }, { ms: b, kcal: 800 }], {}, 240, NOW)).toBe(1);
    expect(measuredDays([{ ms: a, kcal: 800 }, { ms: b, kcal: 800 }], {}, 0, NOW)).toBe(0);
  });
});

describe("copy", () => {
  it("survey: one question, four numbered options, reply with a number — every locale", () => {
    for (const locale of EMAIL_LOCALE_TAGS) {
      const m = retentionSurveyEmail({ locale, displayName: "Ana López", unsubscribeUrl: "https://ignia.fit/unsubscribe?u=x" });
      for (const n of [1, 2, 3, 4]) expect(m.text, `${locale} ${n}`).toContain(`${n}.`);
      expect(m.html).toContain("https://ignia.fit/unsubscribe?u=x");
      expect(m.html).toContain("Ana");
      expect(m.subject.length).toBeGreaterThan(5);
    }
    expect(retentionSurveyEmail({ locale: "en" }).subject).toBe("What made you stop logging?");
  });

  it("fresh start: N of 14 while building, 'ready' at 14+, and never guilt", () => {
    const building = freshStartEmail({ locale: "en", landmark: "week", loggedDays: 9, neededDays: 14, unsubscribeUrl: "https://ignia.fit/unsubscribe?u=x" });
    const flat = (s: string) => s.replace(/\s+/g, " ");
    expect(flat(building.text)).toMatch(/^NEW WEEK\. =+ Hi there, Log one meal today and Ignia keeps building your measured maintenance: 9 of 14 days done\./);
    expect(building.html).toContain("https://ignia.fit/unsubscribe?u=x");
    const ready = freshStartEmail({ locale: "en", landmark: "year", loggedDays: 30, neededDays: 14 });
    expect(ready.text).toContain("NEW YEAR.");
    expect(flat(ready.text)).toContain("You've logged the 14 days Ignia needs to measure your maintenance. Log one meal today and it stays current.");
    expect(ready.text).not.toContain("30");
    for (const locale of EMAIL_LOCALE_TAGS) {
      for (const landmark of ["week", "month", "year"] as const) {
        const m = freshStartEmail({ locale, landmark, loggedDays: 3, neededDays: 14 });
        expect(flat(m.text), `${locale}/${landmark}`).toMatch(/3 (of|de) 14/);
        expect(m.text.toLowerCase()).not.toMatch(/missed|perdiste|perdeu|streak|racha/);
      }
    }
  });
});
