import { fitForm } from '@/lib/form-fit';

/**
 * S25 r7 TL-1: the Edit entry form overflowed by ~15pt, so a fling clamped at
 * 15 and left the macro captions cut under the header. The end of the scroll
 * must itself be a place a row starts.
 */
describe('fitForm', () => {
  const base = { snaps: [0, 100, 190], basePad: 40, minPad: 8 };

  it('trims the bottom padding so a form that nearly fits does not scroll at all', () => {
    // natural 625 + 40 pad in a 650 view = 15pt of overflow, all padding.
    const pad = fitForm({ ...base, natural: 625, viewH: 650 });
    expect(pad).toBe(25);
    expect(625 + pad - 650).toBe(0);
  });

  it('pads an end that falls inside a row down to the next row top', () => {
    // natural 700 + 40 - 650 = 90: between 0 and 100.
    const pad = fitForm({ ...base, natural: 700, viewH: 650 });
    expect(700 + pad - 650).toBe(100);
  });

  it('leaves the padding alone where the form already fits or scrolls freely', () => {
    expect(fitForm({ ...base, natural: 500, viewH: 650 })).toBe(40);
    expect(fitForm({ ...base, natural: 900, viewH: 650 })).toBe(40);
  });

  it('does nothing before the first layout', () => {
    expect(fitForm({ ...base, natural: 0, viewH: 650 })).toBe(40);
    expect(fitForm({ ...base, natural: 700, viewH: 0 })).toBe(40);
  });
});
