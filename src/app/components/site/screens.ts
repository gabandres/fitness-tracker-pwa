/**
 * Real captures of the current app, the only product imagery the site uses.
 * Where they come from (commit, date, device) is recorded in
 * docs/ux/web-revamp-direction.md § Product imagery; the files live in
 * `public/screens/`, one AVIF + one WebP per width.
 *
 * File name: `/screens/<id>-<locale>-<theme>-<width>.<ext>`, widths 390 and 780.
 * Width/height are the capture's own pixels at the 390 size, so every <img>
 * carries explicit dimensions (CLS).
 *
 * An empty table is valid: the device frame then renders an honest empty
 * screen with the app icon instead of fabricated UI.
 */
export type ScreenId = 'today-hero' | 'trends-maintenance' | 'trends-week' | 'train-session' | 'train-next-up' | 'add-food-search' | 'coach';
export type ScreenLocale = 'en' | 'es';
export type ScreenTheme = 'light' | 'dark';

export interface ScreenSize {
  readonly w: number;
  readonly h: number;
}

/** id → the variants that exist (`en-dark`, `es-light`, …) and the 390-px size. */
const FULL = ['en-light', 'en-dark', 'es-light', 'es-dark'] as const;
/** The coach capture ships dark only by choice. */
const DARK_ONLY = ['en-dark', 'es-dark'] as const;
/** Food search: the bundled USDA names are English by nature, so the es-PR
 *  capture would put English on a Spanish page. English dark only; the Spanish
 *  bento tile drops the shot and goes wide. */
const EN_DARK_ONLY = ['en-dark'] as const;
const SIZE: ScreenSize = { w: 390, h: 847 };

/** Captures of 2026-12-18 (app commit 15c122d63, 1.2.12; the es-PR Train pair
 *  re-captured at 548722267 with Spanish seed data; the four Today shots
 *  retaken at b4eb3a765 after the ring-caption fix), iPhone 16 Pro Max
 *  simulator, synthetic seeded account — see the direction doc. */
export const SCREENS: Partial<Record<ScreenId, { size: ScreenSize; variants: readonly `${ScreenLocale}-${ScreenTheme}`[] }>> = {
  'today-hero': { size: SIZE, variants: FULL },
  'trends-maintenance': { size: SIZE, variants: FULL },
  'trends-week': { size: SIZE, variants: FULL },
  'train-session': { size: SIZE, variants: FULL },
  'train-next-up': { size: SIZE, variants: FULL },
  'add-food-search': { size: SIZE, variants: EN_DARK_ONLY },
  coach: { size: SIZE, variants: DARK_ONLY },
};

export const SCREEN_WIDTHS = [390, 780] as const;

export function screenSrcset(id: ScreenId, variant: string, ext: 'avif' | 'webp'): string {
  return SCREEN_WIDTHS.map((w) => `/screens/${id}-${variant}-${w}.${ext} ${w}w`).join(', ');
}

/** Whether a capture exists in this language (no fallback to another). */
export function hasScreen(id: ScreenId, lang: string): boolean {
  const loc: ScreenLocale = lang.startsWith('es') ? 'es' : 'en';
  return !!SCREENS[id]?.variants.some((v) => v.startsWith(loc + '-'));
}
