/**
 * S25 round 18, Train: the re-score's small fixes that have no other home.
 */
import { STARTER_TEMPLATES } from '@macrolog/core';
import { en } from '@/i18n/en';

describe('TRN-9 — the rep range a starter names covers every lift in it', () => {
  it.each([
    ['push-day', 'push'],
    ['pull-day', 'pull'],
    ['leg-day', 'legs'],
    ['full-body', 'fullBody'],
  ])('%s', (key, descKey) => {
    const tpl = STARTER_TEMPLATES.find((x) => x.key === key)!;
    const m = en[`train.starterDesc.${descKey}` as keyof typeof en].match(/(\d+)–(\d+) reps/)!;
    const [lo, hi] = [Number(m[1]), Number(m[2])];
    for (const ex of tpl.exercises) {
      const reps = ex.progression?.targetReps;
      if (reps == null) continue;
      expect(reps).toBeGreaterThanOrEqual(lo);
      expect(reps).toBeLessThanOrEqual(hi);
    }
  });
});
