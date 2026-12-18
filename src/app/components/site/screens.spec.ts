import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SCREENS, hasScreen } from './screens';

describe('screens', () => {
  it('ships the Spanish Train re-capture and keeps English food names off Spanish pages', () => {
    expect(hasScreen('train-session', 'en')).toBe(true);
    expect(hasScreen('train-session', 'es-PR')).toBe(true);
    expect(hasScreen('train-next-up', 'es-PR')).toBe(true);
    expect(hasScreen('add-food-search', 'en')).toBe(true);
    expect(hasScreen('add-food-search', 'es-PR')).toBe(false);
  });

  it('has every declared file in public/screens', () => {
    for (const [id, s] of Object.entries(SCREENS)) {
      for (const v of s?.variants ?? []) for (const w of [390, 780]) for (const ext of ['avif', 'webp']) {
        expect(existsSync(`public/screens/${id}-${v}-${w}.${ext}`), `${id}-${v}-${w}.${ext}`).toBe(true);
      }
    }
  });
});
