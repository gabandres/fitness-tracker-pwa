import { describe, expect, it } from 'vitest';
import { typicalBand } from './typical-band';

describe('typicalBand', () => {
  it('is null under the minimum number of logged days', () => {
    expect(typicalBand([200, 210, 220, null, null])).toBeNull();
    expect(typicalBand([])).toBeNull();
  });

  it('skips unlogged days rather than counting them as zero', () => {
    expect(typicalBand([null, 200, 210, null, 220, 230, 240])).toEqual({ low: 200, high: 240 });
  });

  it('drops the outlying tenth at each end once there are enough days', () => {
    const days = [100, 200, 205, 210, 212, 215, 218, 220, 225, 400];
    // nearest rank: p10 = 1st value, p90 = 9th — the 400 binge day is out.
    expect(typicalBand(days)).toEqual({ low: 100, high: 225 });
    const twenty = [...days, 201, 202, 203, 204, 206, 207, 208, 209, 211, 213];
    expect(typicalBand(twenty)).toEqual({ low: 200, high: 220 });
  });
});
