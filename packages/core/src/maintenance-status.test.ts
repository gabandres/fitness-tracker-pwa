import { describe, expect, it } from 'vitest';
import { maintenanceStatus, maintenanceView } from './maintenance-view';
import { measuredTdeeFixture as measured } from './tdee.test-utils';

/**
 * S25 TODAY-1: Today's hero, the note under it and Trends' badge must name the
 * same status for the same number — the screen said "formula" on one card and
 * "measured" on the next.
 */
describe('maintenanceStatus', () => {
  it('a full-strength measured estimate is "measured"', () => {
    expect(maintenanceStatus(measured())).toBe('measured');
  });

  it('confidence below 1 is "settling", not a formula estimate', () => {
    expect(maintenanceStatus(measured({ confidence: 0.8 }))).toBe('settling');
  });

  it('a patchy record is "settling" even at full confidence', () => {
    expect(maintenanceStatus(measured({ reliable: false }))).toBe('settling');
  });

  it('holding wins over settling', () => {
    expect(maintenanceStatus(measured({ estimateState: 'holding', confidence: 0.5, reliable: false }))).toBe('holding');
  });

  it('formula, seed, a zero figure and nothing at all are "estimate"', () => {
    expect(maintenanceStatus({ ...measured(), source: 'formula' })).toBe('estimate');
    expect(maintenanceStatus({ trueTdee: 2450, newDailyTarget: 1800, weightChangeTrend: 0, source: 'seed' })).toBe('estimate');
    expect(maintenanceStatus(measured({ trueTdee: 0 }))).toBe('estimate');
    expect(maintenanceStatus(null)).toBe('estimate');
  });

  it('the TDEE result and the view built from it always agree (Trends vs Today)', () => {
    const cases = [
      measured(),
      measured({ confidence: 0.6 }),
      measured({ reliable: false }),
      measured({ estimateState: 'holding' }),
      measured({ estimateState: 'measuring', confidence: 0.99 }),
    ];
    for (const tdee of cases) {
      expect(maintenanceStatus(maintenanceView(tdee, 1500))).toBe(maintenanceStatus(tdee));
    }
  });
});
