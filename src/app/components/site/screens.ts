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
export type ScreenId = 'today' | 'trends' | 'train' | 'search' | 'scan' | 'coach' | 'body' | 'fasting';
export type ScreenLocale = 'en' | 'es';
export type ScreenTheme = 'light' | 'dark';

export interface ScreenSize {
  readonly w: number;
  readonly h: number;
}

/** id → the variants that exist (`en-dark`, `es-light`, …) and the 390-px size. */
export const SCREENS: Partial<Record<ScreenId, { size: ScreenSize; variants: readonly `${ScreenLocale}-${ScreenTheme}`[] }>> = {};

export const SCREEN_WIDTHS = [390, 780] as const;

export function screenSrcset(id: ScreenId, variant: string, ext: 'avif' | 'webp'): string {
  return SCREEN_WIDTHS.map((w) => `/screens/${id}-${variant}-${w}.${ext} ${w}w`).join(', ');
}
