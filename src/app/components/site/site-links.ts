import type { AppLang } from '../../i18n/transloco.providers';
import { langFromPath, localizedPath, stripLangPrefix } from '../../i18n/locale-path';
import { CALC_VARIANTS, MACRO_BRACKETS, VS_PAGES } from '../../seo/seo-routes';
import { VS_PROFILES } from '../vs-page/vs-data';

/**
 * Link data the shared header and footer render. The footer mirrors the
 * groups `scripts/prerender-seo.mjs` writes into every prerendered page's
 * static footer (`footerGroups`), so a page looks the same whichever of the
 * two footers it ends up with (see SiteFooterComponent).
 */

export interface SiteLink {
  readonly href: string;
  /** An i18n key, or literal text when `literal` is set (brand names). */
  readonly label: string;
  readonly literal?: boolean;
}

/** `/calculator` → `/es/calculator` for a Spanish visitor. */
export function lp(path: string, lang: AppLang): string {
  return localizedPath(path, lang);
}

/** The same page in the other language: the visible half of the hreflang pair. */
export function otherLangHref(pathname: string): string {
  const bare = stripLangPrefix(pathname) || '/';
  if (langFromPath(pathname)) return bare;
  return bare === '/' ? '/es/' : `/es${bare}`;
}

/** Display names for the comparison pages, in published order. */
export const VS_LINKS = VS_PAGES.map((v) => ({
  slug: v.slug,
  name: VS_PROFILES.find((p) => p.slug === v.slug)?.name ?? v.slug,
}));

export const CALCULATOR_KEYS = CALC_VARIANTS.map((v) => ({ slug: v.slug, key: v.key }));

/** One seed per goal at 150 / 180 / 200 lb — the same set the static footer uses off a bracket page. */
export const TARGET_SEEDS = MACRO_BRACKETS.flatMap((g) =>
  [150, 180, 200]
    .filter((w) => (g.weightsLb as readonly number[]).includes(w))
    .map((w) => ({ goal: g.goal, weight: w })),
);

/** "Cutting Calculator · Calorie Deficit & Protein · Ignia" → "Cutting Calculator". */
export function variantLabel(title: string): string {
  return title.split('·')[0].trim();
}
