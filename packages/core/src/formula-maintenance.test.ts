import { describe, expect, it } from 'vitest';
import { formulaMaintenance } from './maintenance-view';
import { calculateTdee } from './tdee';
import { toProfileFields } from './targets';
import { recalibrationDigest } from './tdee-recalibration';
import type { DailyLog, Profile } from './types';

/**
 * S25 r2 TB-4: one source for the "formula estimate". Today's recalibration
 * line, the digest's `deltaVsFormula` and any screen that prints today's
 * formula figure read `formulaMaintenance`; Trends' dashed line is the same
 * formula replayed per day (`tdeeSeries`).
 */

const NOW = new Date(Date.UTC(2026, 0, 15, 12, 0, 0));
const DAY = 86_400_000;

const profile = {
  heightIn: 70,
  age: 30,
  sex: 'male',
  activityLevel: 'moderate',
  weightLbs: 190,
  targetPaceLbsPerWeek: 1.0,
  goalWeightLbs: 180,
  profileCompleted: true,
} as unknown as Profile;

describe('formulaMaintenance', () => {
  it('is exactly what the estimator says with no logs — the formula, not a copy of it', () => {
    const fields = toProfileFields(profile);
    expect(fields).not.toBeNull();
    const direct = calculateTdee([], fields, undefined, NOW);
    expect(direct.source).toBe('formula');
    expect(formulaMaintenance(profile, NOW)).toBe(direct.trueTdee);
  });

  it('is null when the profile cannot produce one — never the seed', () => {
    expect(formulaMaintenance(null, NOW)).toBeNull();
    expect(formulaMaintenance({} as Profile, NOW)).toBeNull();
  });

  it("is the figure the recalibration digest measures its delta against", () => {
    const logs: DailyLog[] = [];
    for (let d = 35; d >= 1; d--) {
      logs.push({ calories: 2000, date: new Date(NOW.getTime() - d * DAY), weight: 190 - (35 - d) * 0.1 });
    }
    const digest = recalibrationDigest(profile, logs, {}, { now: NOW.getTime() });
    expect(digest.available).toBe(true);
    expect(digest.deltaVsFormula).not.toBeNull();
    expect(digest.trueTdee - (digest.deltaVsFormula as number)).toBe(formulaMaintenance(profile, NOW));
  });
});
