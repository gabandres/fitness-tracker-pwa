/**
 * Train audit round 2, A1 (owner, 2026-12-14): the card shows ONE number per
 * lift with the session it comes from — "never 'previous weight' without the
 * number and the date".
 */
import type { Recommendation } from '@macrolog/core';
import { basisText } from '@/components/train/recommendation-text';
import { en } from '@/i18n/en';
import type { TFn } from '@/i18n';

const t: TFn = (key, params) =>
  ((en as Record<string, string>)[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => String(params?.[k] ?? ''));
const day = (d: number) => new Date(2026, 11, d, 12);
/** The load's space is a no-break one (`formatLoad`). */
const say = (s: string | null) => s?.replace(/[\u00a0\u202f]/g, ' ') ?? null;
const md = (d: Date) => `${d.getMonth() + 1}/${d.getDate()}`;
const rec = (r: Partial<Recommendation>): Recommendation =>
  ({ action: 'hold', warnings: [], reason: { kind: 'below-max', reps: 10, max: 12, clusters: 2 }, ...r }) as Recommendation;

describe('the one-number sentence', () => {
  it('a hold names the date and the result', () => {
    const r = rec({ load: 30, basis: { date: day(7), load: 30, reps: [10, 10], rir: 1 } });
    expect(say(basisText(r, 'us', t, md))).toBe('30 lb — same as 12/7 (30 lb × 10/10).');
  });

  it('an add-load names the reps that earned it and the load they were at', () => {
    const r = rec({ action: 'add-load', load: 30, reason: { kind: 'increase', reps: 13, max: 12, nextLoad: 30, jumpPct: 0.2 } as never,
      basis: { date: day(14), load: 25, reps: [13, 11] } });
    expect(say(basisText(r, 'us', t, md))).toBe('30 lb — +5 lb: you hit 13 reps at 25 lb on 12/14.');
  });

  it('B1: back to a load already proven names both sessions', () => {
    const r = rec({ action: 'add-load', load: 30, reason: { kind: 'increase', reps: 13, max: 12, nextLoad: 30, jumpPct: 0.2, doneAtNext: 9 } as never,
      basis: { date: day(14), load: 25, reps: [13, 13], rir: 1, provenAt: { date: day(7), load: 30, reps: [10, 10] } } });
    expect(say(basisText(r, 'us', t, md))).toBe('Back to 30 lb: you hit 25 lb × 13 @RIR 1 on 12/14 and did 30 lb × 10/10 on 12/7.');
  });

  it('a read from another template says which one', () => {
    const r = rec({ load: 20, basis: { date: day(11), load: 20, reps: [8], fromTemplate: 'Pull Day' } });
    expect(say(basisText(r, 'us', t, md))).toBe('20 lb — same as 12/11 (20 lb × 8). (From Pull Day 12/11.)');
  });

  it('no basis, no sentence: the card keeps its plain line', () => {
    expect(basisText(rec({ load: 30 }), 'us', t, md)).toBeNull();
    expect(basisText(rec({ action: 'calibrate', reason: { kind: 'no-history' } as never, basis: { date: day(7), reps: [10] } }), 'us', t, md)).toBeNull();
  });
});
