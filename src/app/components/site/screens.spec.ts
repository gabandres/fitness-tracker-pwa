import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SCREENS, hasScreen } from './screens';

describe('screens', () => {
  it('keeps the es-PR Train captures out until the re-capture lands', () => {
    expect(hasScreen('train-session', 'en')).toBe(true);
    expect(hasScreen('train-session', 'es-PR')).toBe(false);
    expect(hasScreen('trends-week', 'es-PR')).toBe(true);
  });

  it('has every declared file in public/screens', () => {
    for (const [id, s] of Object.entries(SCREENS)) {
      for (const v of s?.variants ?? []) for (const w of [390, 780]) for (const ext of ['avif', 'webp']) {
        expect(existsSync(`public/screens/${id}-${v}-${w}.${ext}`), `${id}-${v}-${w}.${ext}`).toBe(true);
      }
    }
  });
});
