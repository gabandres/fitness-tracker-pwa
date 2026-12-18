import { describe, expect, it } from "vitest";
import {
  DAY_MS,
  DEFAULT_TZ_OFFSET_MIN,
  dayIndex,
  foldEarlyFacts,
  noLogFacts,
  readEarlyFacts,
  summarizeEarly,
  tzOffsetOf,
  type EarlyUser,
} from "../src/retention-early";

// Signup at 22:00 local in Puerto Rico (UTC-4) = 02:00Z the next UTC day, so
// a UTC day key and a local one disagree — the case the offset exists for.
const SIGNUP = Date.parse("2026-11-03T02:00:00Z"); // 2026-11-02 22:00 AST
const PR = DEFAULT_TZ_OFFSET_MIN;
/** An instant at local noon on day `n` after the signup day, in PR. */
const localNoon = (n: number) => Date.parse("2026-11-02T16:00:00Z") + n * DAY_MS;
const FAR = SIGNUP + 60 * DAY_MS;

describe("local days", () => {
  it("defaults to America/Puerto_Rico (240) and rejects junk", () => {
    expect(tzOffsetOf(undefined)).toBe(240);
    expect(tzOffsetOf("300")).toBe(240);
    expect(tzOffsetOf(9999)).toBe(240);
    expect(tzOffsetOf(-60)).toBe(-60);
  });

  it("counts days from the LOCAL signup day, not the UTC one", () => {
    // 23:30 local on the signup day is still day 0 in PR, day 1 in UTC.
    const lateSameDay = Date.parse("2026-11-03T03:30:00Z");
    expect(dayIndex(lateSameDay, SIGNUP, PR)).toBe(0);
    expect(dayIndex(lateSameDay, SIGNUP, 0)).toBe(0);
    // 01:00 local next day: day 1 in PR.
    expect(dayIndex(Date.parse("2026-11-03T05:00:00Z"), SIGNUP, PR)).toBe(1);
    expect(dayIndex(localNoon(7), SIGNUP, PR)).toBe(7);
  });
});

describe("foldEarlyFacts", () => {
  it("does not call a day-0-only logger retained at classic D1", () => {
    const f = foldEarlyFacts(SIGNUP, PR, [localNoon(0), localNoon(0), localNoon(0)], 0, FAR);
    expect(f.c).toEqual({ d1: false, d7: false, d30: false });
    expect(f.w).toBe(1);
    expect(f.a).toBe(false);
    expect(f.f).toBe(true);
  });

  it("uses the windows D1 = days 1–2, D7 = days 6–8, D30 from the count", () => {
    expect(foldEarlyFacts(SIGNUP, PR, [localNoon(2)], 0, FAR).c.d1).toBe(true);
    expect(foldEarlyFacts(SIGNUP, PR, [localNoon(3)], 0, FAR).c.d1).toBe(false);
    expect(foldEarlyFacts(SIGNUP, PR, [localNoon(5)], 0, FAR).c.d7).toBe(false);
    expect(foldEarlyFacts(SIGNUP, PR, [localNoon(6)], 0, FAR).c.d7).toBe(true);
    expect(foldEarlyFacts(SIGNUP, PR, [localNoon(8)], 0, FAR).c.d7).toBe(true);
    expect(foldEarlyFacts(SIGNUP, PR, [], 1, FAR).c.d30).toBe(true);
  });

  it("counts distinct first-week days, ignoring days 7+", () => {
    const f = foldEarlyFacts(SIGNUP, PR, [0, 0, 1, 3, 6, 7, 8].map(localNoon), 0, FAR);
    expect(f.w).toBe(4);
  });

  it("activation v2 needs 2 distinct days among days 0–2", () => {
    expect(foldEarlyFacts(SIGNUP, PR, [localNoon(0), localNoon(2)], 0, FAR).a).toBe(true);
    expect(foldEarlyFacts(SIGNUP, PR, [localNoon(0), localNoon(3)], 0, FAR).a).toBe(false);
  });

  it("leaves the histogram and v2 null until their days are over, and does not freeze early", () => {
    const day1 = localNoon(1);
    const f = foldEarlyFacts(SIGNUP, PR, [localNoon(0), day1], 0, day1);
    expect(f.a).toBeNull();
    expect(f.w).toBeNull();
    expect(f.f).toBe(false);
    const day3 = foldEarlyFacts(SIGNUP, PR, [localNoon(0), day1], 0, localNoon(3));
    expect(day3.a).toBe(true);
    expect(day3.w).toBeNull();
  });

  it("caches only frozen, well-formed facts", () => {
    const frozen = noLogFacts(SIGNUP, PR, FAR);
    expect(readEarlyFacts(JSON.parse(JSON.stringify(frozen)))).toEqual(frozen);
    expect(readEarlyFacts({ ...frozen, f: false })).toBeNull();
    expect(readEarlyFacts({ ...frozen, w: 9 })).toBeNull();
    expect(readEarlyFacts(null)).toBeNull();
  });
});

describe("summarizeEarly", () => {
  const user = (over: Partial<EarlyUser> & { logs?: number[] }): EarlyUser => ({
    facts: foldEarlyFacts(SIGNUP, PR, (over.logs ?? []).map(localNoon), 0, FAR),
    activated: false,
    ageDays: 60,
    unbounded: { d1: false, d7: false, d30: false },
    classicOver: {
      d1: (over.ageDays ?? 60) >= 3,
      d7: (over.ageDays ?? 60) >= 9,
      d30: (over.ageDays ?? 60) >= 32,
    },
    ...over,
  });

  it("counts a classic checkpoint only once its whole window is over", () => {
    const s = summarizeEarly([
      // Day 1 of a D1 window that runs to day 2: not judged yet.
      user({ logs: [0], ageDays: 1.5, classicOver: { d1: false, d7: false, d30: false } }),
      user({ logs: [0, 2], ageDays: 3 }),
    ]);
    expect(s.classic.all.d1).toEqual({ retained: 1, eligible: 1 });
  });

  it("splits all and activated, with the unbounded rule's eligibility", () => {
    const s = summarizeEarly([
      user({ logs: [0, 1, 6], activated: true, unbounded: { d1: true, d7: true, d30: false } }),
      user({ logs: [0] }),
      user({ logs: [], ageDays: 3 }), // too young for D7/D30
    ]);
    expect(s.classic.all.d1).toEqual({ retained: 1, eligible: 3 });
    expect(s.classic.all.d7).toEqual({ retained: 1, eligible: 2 });
    expect(s.classic.activated.d7).toEqual({ retained: 1, eligible: 1 });
    expect(s.firstWeekDays.all).toEqual([1, 1, 0, 1, 0, 0, 0, 0]);
    expect(s.firstWeekDays.activated).toEqual([0, 0, 0, 1, 0, 0, 0, 0]);
    expect(s.firstWeekDays.eligible).toBe(3);
  });

  it("reports activation v2 and its subset's D7/D30 both ways", () => {
    const s = summarizeEarly([
      user({ logs: [0, 1, 7], activated: true, unbounded: { d1: true, d7: true, d30: true } }),
      user({ logs: [0, 2] }),
      user({ logs: [0] }),
      user({ logs: [] }),
    ]);
    expect(s.activationV2.eligible).toBe(4);
    expect(s.activationV2.count).toBe(2);
    expect(s.activationV2.share).toBe(0.5);
    expect(s.activationV2.retained.d7).toEqual({ retained: 1, eligible: 2 });
    expect(s.activationV2.retainedClassic.d7).toEqual({ retained: 1, eligible: 2 });
    expect(s.activationV2.retained.d30).toEqual({ retained: 1, eligible: 2 });
    expect(s.activationV2.retainedClassic.d30).toEqual({ retained: 0, eligible: 2 });
  });

  it("is empty-safe", () => {
    const s = summarizeEarly([]);
    expect(s.activationV2.share).toBeNull();
    expect(s.firstWeekDays.eligible).toBe(0);
  });
});
