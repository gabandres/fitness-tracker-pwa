/**
 * UX round 2, group 2 (layout, scaling, logging sheets): the pure rules
 * behind each fix. Screen-level checks live beside their screens' tests.
 */
// The modules under test reach Firebase Auth only through the i18n provider.
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: null }) }));

import { showLogWeightRow } from '@/components/LogWeightRow';
import { measureAboveRoom, measureBelowRoom } from '@/components/body/MeasurementSheet';
import { revealTarget } from '@/lib/use-reveal-focused-input';
import { CAPTION_MAX_FONT_SCALE, CAPTION_MAX_W, CAPTION_MIN_SCALE } from '@/components/HeroRings';
import { space } from '@/theme';

describe('Today offers the weigh-in (ignia-walk-weigh-in-U-EFF-1-1)', () => {
  it('for someone who weighs in, until today has one', () => {
    expect(showLogWeightRow({ weighedInBeforeToday: true, todayWeightLb: null, planCheckIn: false })).toBe(true);
    expect(showLogWeightRow({ weighedInBeforeToday: true, todayWeightLb: 180, planCheckIn: false })).toBe(false);
  });
  it('never to someone who has never weighed in, nor beside the plan check-in', () => {
    expect(showLogWeightRow({ weighedInBeforeToday: false, todayWeightLb: null, planCheckIn: false })).toBe(false);
    expect(showLogWeightRow({ weighedInBeforeToday: true, todayWeightLb: null, planCheckIn: true })).toBe(false);
  });
});

describe('the tape sheet keeps a field\'s label in sight (ignia-s-measure-P-MOB-A34-1)', () => {
  const base = { offset: 100, viewTop: 200, viewBottom: 800, keyboardTop: 500, margin: space.md, inside: true };
  it('a field near the top edge is moved down to show the label lines over it', () => {
    // Box at 210: 10 under the top edge; without aboveRoom only the margin counted.
    const without = revealTarget({ ...base, inputTop: 210, inputBottom: 254 });
    const withLabel = revealTarget({ ...base, inputTop: 210, inputBottom: 254, aboveRoom: measureAboveRoom(40) });
    expect(without).toBe(100 + (210 - 200 - space.md));
    expect(withLabel).toBe(100 + (210 - 200 - space.md - (40 + space.xs)));
  });
  it('the label wins over the room asked for below', () => {
    const t = revealTarget({ ...base, keyboardTop: 350, inputTop: 260, inputBottom: 304, belowRoom: measureBelowRoom(80), aboveRoom: measureAboveRoom(40) });
    // Moved up only as far as the label lines allow, never past them.
    expect(t).toBe(100 + (260 - (200 + space.md + 40 + space.xs)));
  });
  it('an unmeasured label still counts two lines', () => {
    expect(measureAboveRoom(0)).toBeGreaterThanOrEqual(34);
  });
});

describe('the hero caption fits the ring (t-today-01, three findings)', () => {
  it('wraps inside the chord below the number and never shrinks under 11 pt', () => {
    expect(CAPTION_MAX_W).toBeLessThan(112);
    expect(14 * CAPTION_MIN_SCALE).toBeGreaterThanOrEqual(11);
    expect(CAPTION_MAX_FONT_SCALE).toBeLessThanOrEqual(1.3);
  });
});

describe('Body shows 1 weigh-in inline (ignia-t-body-M-LEN-2-1, r3 → r5)', () => {
  it('the chart plots the rest', () => {
    jest.isolateModules(() => {
      // Read from the source: the screen module pulls the whole Body tree.
      const src = require('fs').readFileSync(require('path').join(__dirname, '../app/(app)/body.tsx'), 'utf8');
      expect(src).toMatch(/const WEIGH_PREVIEW = 1;/);
      // r5: the hero chart is shorter too (140 → 116).
      const chart = require('fs').readFileSync(require('path').join(__dirname, '../components/body/WeightChart.tsx'), 'utf8');
      expect(chart).toMatch(/export const WEIGHT_CHART_HEIGHT = 116;/);
    });
  });
});
