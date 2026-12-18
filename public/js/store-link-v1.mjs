/**
 * Store routing for /download and /es/download (the print flyer's QR target).
 *
 * A phone is sent straight to its own store with the flyer's campaign attached,
 * so installs are counted on both stores:
 *   - iPhone / iPad (iPadOS reports itself as a Mac with touch): an App Store
 *     campaign link, `pt` = APPLE_PROVIDER_TOKEN, `ct` = utm_campaign
 *     (else utm_source). While the token is empty it is the plain listing.
 *   - Android: the Play listing with the utm_* params in `referrer`, which
 *     Play Console reports as the install's campaign.
 *   - Anything else: no redirect; the page's badges get the same tagged links.
 *
 * The HTML carries plain store links (it works with JavaScript off); this
 * module upgrades them. `location.replace` keeps /download out of history, so
 * Back from the store does not bounce the visitor into the store again.
 *
 * Hosting caches *.mjs for a year as immutable (firebase.json): never edit this
 * file in place once deployed — copy it to store-link-v2.mjs and re-point the
 * two pages. Spec: src/app/utils/store-link.spec.ts.
 */

/**
 * Apple's App Analytics provider token (App Store Connect → Analytics →
 * Acquisition → Campaigns → "Generate a campaign link": the `pt=` value).
 * Bermudez Systems LLC's provider ID (public: it is in every campaign link).
 * Empty = no campaign attribution on iOS; links go to the plain listing.
 */
export const APPLE_PROVIDER_TOKEN = '117931002';

export const APP_STORE_ID = '6788589414';
export const PLAY_PACKAGE = 'fit.ignia.app';

const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign'];
const MAX_CAMPAIGN = 40; // App Store Connect's limit for `ct`
const MAX_UTM_VALUE = 100;

/** An App Store `ct` value: [A-Za-z0-9._-] only, at most 40 characters. */
export function sanitizeCampaign(value) {
  return String(value ?? '')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_CAMPAIGN)
    .replace(/-+$/, '');
}

/**
 * The two store URLs for this visit, and where (if anywhere) to send it.
 *
 * @param {string} search         location.search ("?utm_source=…" or "")
 * @param {string} ua             navigator.userAgent
 * @param {string} platform       navigator.platform
 * @param {number} maxTouchPoints navigator.maxTouchPoints
 * @param {string} [providerToken] defaults to APPLE_PROVIDER_TOKEN
 * @returns {{ ios: string, android: string, redirect: string | null }}
 */
export function storeTargets(search, ua, platform, maxTouchPoints, providerToken = APPLE_PROVIDER_TOKEN) {
  const params = new URLSearchParams(search || '');
  const utm = [];
  for (const key of UTM_KEYS) {
    const value = (params.get(key) || '').trim().slice(0, MAX_UTM_VALUE);
    if (value) utm.push([key, value]);
  }
  const get = (key) => utm.find(([k]) => k === key)?.[1] || '';

  let ios = `https://apps.apple.com/app/id${APP_STORE_ID}`;
  const pt = String(providerToken || '').trim();
  if (pt) {
    const ct = sanitizeCampaign(get('utm_campaign') || get('utm_source'));
    ios = `https://apps.apple.com/app/apple-store/id${APP_STORE_ID}?pt=${encodeURIComponent(pt)}` +
      (ct ? `&ct=${ct}` : '') + '&mt=8';
  }

  let android = `https://play.google.com/store/apps/details?id=${PLAY_PACKAGE}`;
  if (utm.length) {
    const referrer = utm.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
    android += `&referrer=${encodeURIComponent(referrer)}`;
  }

  const agent = String(ua || '');
  const isIOS = /iPhone|iPad|iPod/.test(agent) || (platform === 'MacIntel' && Number(maxTouchPoints) > 1);
  const isAndroid = !isIOS && /Android/i.test(agent);

  return { ios, android, redirect: isIOS ? ios : isAndroid ? android : null };
}

/**
 * Point the page's `a[data-store]` links at the tagged URLs and send a phone
 * to its store. Returns the targets (for tests and debugging).
 */
export function applyStoreLinks(doc = document, loc = location, nav = navigator) {
  const t = storeTargets(loc.search, nav.userAgent, nav.platform, nav.maxTouchPoints);
  for (const a of doc.querySelectorAll('a[data-store="ios"]')) a.href = t.ios;
  for (const a of doc.querySelectorAll('a[data-store="android"]')) a.href = t.android;
  if (t.redirect) {
    for (const el of doc.querySelectorAll('[data-redirect-note]')) el.hidden = false;
    loc.replace(t.redirect);
  }
  return t;
}
