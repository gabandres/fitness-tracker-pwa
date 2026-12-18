// The store routing behind /download and /es/download (the print flyer's QR
// target). The module lives in public/ because the static pages load it as-is.
import {
  APPLE_PROVIDER_TOKEN,
  applyStoreLinks,
  sanitizeCampaign,
  storeTargets,
} from '../../../public/js/store-link-v1.mjs';

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const IPAD_AS_MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
const PIXEL =
  'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const DESKTOP =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const FLYER_EN = '?utm_source=flyer&utm_medium=print&utm_campaign=gym-2027-01-en';
const PT = '117931002';
const PLAIN_IOS = 'https://apps.apple.com/app/id6788589414';
const PLAIN_PLAY = 'https://play.google.com/store/apps/details?id=fit.ignia.app';

describe('storeTargets', () => {
  it('uses the owner-supplied provider token by default', () => {
    expect(APPLE_PROVIDER_TOKEN).toBe(PT);
    expect(storeTargets(FLYER_EN, IPHONE, 'iPhone', 5).ios).toContain(`pt=${PT}`);
  });

  it('iPhone with the flyer UTM: App Store campaign link, redirected', () => {
    const t = storeTargets(FLYER_EN, IPHONE, 'iPhone', 5, PT);
    expect(t.ios).toBe(`https://apps.apple.com/app/apple-store/id6788589414?pt=${PT}&ct=gym-2027-01-en&mt=8`);
    expect(t.redirect).toBe(t.ios);
  });

  it('iPhone without UTM: campaign link with no ct', () => {
    const t = storeTargets('', IPHONE, 'iPhone', 5, PT);
    expect(t.ios).toBe(`https://apps.apple.com/app/apple-store/id6788589414?pt=${PT}&mt=8`);
    expect(t.redirect).toBe(t.ios);
  });

  it('ct falls back to utm_source when there is no utm_campaign', () => {
    expect(storeTargets('?utm_source=flyer', IPHONE, 'iPhone', 5, PT).ios).toContain('&ct=flyer&mt=8');
  });

  it('empty provider token: the plain listing, no pt/ct/mt', () => {
    const t = storeTargets(FLYER_EN, IPHONE, 'iPhone', 5, '');
    expect(t.ios).toBe(PLAIN_IOS);
    expect(t.redirect).toBe(PLAIN_IOS);
  });

  it('iPad reporting as a Mac with touch is treated as iOS', () => {
    expect(storeTargets(FLYER_EN, IPAD_AS_MAC, 'MacIntel', 5, PT).redirect).toContain('apps.apple.com/app/apple-store/');
  });

  it('a real Mac (no touch) is not redirected', () => {
    expect(storeTargets(FLYER_EN, IPAD_AS_MAC, 'MacIntel', 0, PT).redirect).toBeNull();
  });

  it('Android with the flyer UTM: Play listing with an encoded referrer', () => {
    const t = storeTargets(FLYER_EN, PIXEL, 'Linux armv81', 5, PT);
    expect(t.android).toBe(
      `${PLAIN_PLAY}&referrer=utm_source%3Dflyer%26utm_medium%3Dprint%26utm_campaign%3Dgym-2027-01-en`,
    );
    expect(decodeURIComponent(new URL(t.android).searchParams.get('referrer') ?? '')).toBe(
      'utm_source=flyer&utm_medium=print&utm_campaign=gym-2027-01-en',
    );
    expect(t.redirect).toBe(t.android);
  });

  it('Android without UTM: plain listing, no referrer param', () => {
    const t = storeTargets('', PIXEL, 'Linux armv81', 5, PT);
    expect(t.android).toBe(PLAIN_PLAY);
    expect(t.redirect).toBe(PLAIN_PLAY);
  });

  it('Android referrer carries only the utm params present', () => {
    const t = storeTargets('?utm_campaign=x&foo=bar', PIXEL, 'Linux', 5, PT);
    expect(new URL(t.android).searchParams.get('referrer')).toBe('utm_campaign=x');
  });

  it('desktop: no redirect, both links tagged', () => {
    const t = storeTargets(FLYER_EN, DESKTOP, 'Win32', 0, PT);
    expect(t.redirect).toBeNull();
    expect(t.ios).toContain('ct=gym-2027-01-en');
    expect(t.android).toContain('referrer=');
  });

  it('sanitizes a long or unsafe campaign to [A-Za-z0-9._-], max 40', () => {
    const t = storeTargets(
      '?utm_campaign=' + encodeURIComponent('<script>alert(1)</script> gym/2027 ' + 'x'.repeat(60)),
      IPHONE, 'iPhone', 5, PT,
    );
    const ct = new URL(t.ios).searchParams.get('ct') ?? '';
    expect(ct).toMatch(/^[A-Za-z0-9._-]{1,40}$/);
    expect(t.ios).not.toMatch(/[<>"' ]/);
    expect(sanitizeCampaign('gym 2027/01 (en)')).toBe('gym-2027-01-en');
    expect(sanitizeCampaign('a'.repeat(50))).toHaveLength(40);
    expect(sanitizeCampaign('!!!')).toBe('');
  });
});

describe('applyStoreLinks', () => {
  function fakePage() {
    const ios = { href: PLAIN_IOS };
    const android = { href: PLAIN_PLAY };
    const note = { hidden: true };
    const doc = {
      querySelectorAll: (sel: string) =>
        sel.includes('"ios"') ? [ios] : sel.includes('"android"') ? [android] : sel.includes('redirect-note') ? [note] : [],
    } as unknown as Document;
    return { ios, android, note, doc };
  }

  it('desktop: upgrades both badges and does not navigate', () => {
    const p = fakePage();
    const replace = vi.fn();
    applyStoreLinks(p.doc, { search: FLYER_EN, replace }, { userAgent: DESKTOP, platform: 'Win32', maxTouchPoints: 0 });
    expect(p.ios.href).toContain('ct=gym-2027-01-en');
    expect(p.android.href).toContain('referrer=');
    expect(replace).not.toHaveBeenCalled();
    expect(p.note.hidden).toBe(true);
  });

  it('phone: location.replace (no history entry) and shows the note', () => {
    const p = fakePage();
    const replace = vi.fn();
    applyStoreLinks(p.doc, { search: '', replace }, { userAgent: PIXEL, platform: 'Linux', maxTouchPoints: 5 });
    expect(replace).toHaveBeenCalledWith(PLAIN_PLAY);
    expect(p.note.hidden).toBe(false);
  });
});
