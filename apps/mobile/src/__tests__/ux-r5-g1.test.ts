// UX round 5, group 1: Today's first-log scroll clears the tab bar's fade.
import { readFileSync } from 'fs';
import { join } from 'path';
import { firstLogScrollTarget } from '@/lib/first-log-scroll';

function glassWith(available: boolean) {
  let mod: typeof import('@/lib/glass') | undefined;
  jest.isolateModules(() => {
    jest.doMock('expo-glass-effect', () => ({ isLiquidGlassAvailable: () => available }));
    mod = require('@/lib/glass');
  });
  return mod!;
}

describe('tabReadableBottom (UX r5 ignia-f-30-U-EMPTY-3-1)', () => {
  it('under glass, clears the capsule AND the fade that rises above it', () => {
    const g = glassWith(true);
    // The fade starts TAB_FADE_ABOVE over the capsule's top; the band clears it.
    expect(g.tabReadableBottom(34)).toBeGreaterThanOrEqual(g.tabBarOverlap(34) + g.TAB_FADE_ABOVE);
    // …and is never less than the tail band the scroll content already pads.
    expect(g.tabReadableBottom(34)).toBeGreaterThanOrEqual(g.tabTailBand(34));
  });

  it('under the opaque bar, is the tail band (no fade drawn)', () => {
    const g = glassWith(false);
    expect(g.tabReadableBottom(34)).toBe(g.tabTailBand(34));
  });

  it("the tab bar's fade reads its height from the same constant", () => {
    const src = readFileSync(join(__dirname, '..', 'app/(app)/_layout.tsx'), 'utf8');
    expect(src).toMatch(/TAB_FADE_ABOVE[^;]*from '@\/lib\/glass'/);
    expect(src).not.toMatch(/const TAB_FADE_ABOVE = /);
  });
});

describe("Today's first-log scroll follows the new row", () => {
  const src = readFileSync(join(__dirname, '..', 'app/(app)/index.tsx'), 'utf8');

  it('clears the readable band, not just the tail band', () => {
    expect(src).toMatch(/coveredBottom: tabReadableBottom\(insets\.bottom\)/);
  });

  it('scrolls again when the meals block re-lays out after the first pass', () => {
    // The block's layout handler re-runs the scroll while the follow window is open.
    expect(src).toMatch(/onLayout=\{onMealsLayout\}/);
    expect(src).toMatch(/if \(firstLogFollow\.current && [^)]*\)\) scrollToMeals\(\)/);
  });

  it('a block that grew by the new row scrolls further, to its new bottom', () => {
    const base = { viewportH: 717, coveredBottom: 146, currentY: 0, topClear: 16 };
    const before = firstLogScrollTarget({ ...base, blockY: 600, blockH: 230 })!;
    const after = firstLogScrollTarget({ ...base, blockY: 600, blockH: 290, currentY: before })!;
    expect(after).toBe(600 + 290 - (717 - 146));
    expect(after).toBeGreaterThan(before);
  });
});
