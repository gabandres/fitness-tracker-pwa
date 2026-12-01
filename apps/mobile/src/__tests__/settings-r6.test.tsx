import { readFileSync } from 'fs';
import { join } from 'path';
import { en } from '@/i18n/en';
import { esPR } from '@/i18n/es-PR';
import { ptBR } from '@/i18n/pt-BR';
import { WHATS_NEW_ITEMS, whatsNewItemsFor } from '@/lib/whatsNew';

/**
 * S25 round 6, Settings + shell (batch D): the copy and source checks a
 * render cannot make cheaply. The behaviour (the protein switch, the gate's
 * placeholder, the selected styles) is pinned in the screens' own suites.
 */

const read = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8');
const DICTS = { en, 'es-PR': esPR, 'pt-BR': ptBR } as Record<string, Record<string, string>>;

describe('SET-4: About you names the health store', () => {
  it.each(Object.keys(DICTS))('%s: the connect copy takes {store}, never a bare "Health"', (loc) => {
    const d = DICTS[loc];
    for (const k of ['refine.activityFromHealth', 'refine.activityConnect', 'refine.activityConnectCta']) {
      expect(d[k]).toContain('{store}');
    }
    expect(d['refine.activityConnectCtaAndroid']).toContain('Health Connect');
  });

  it('the screen passes the platform store', () => {
    const src = read('app/refine-targets.tsx');
    expect(src).toMatch(/t\('refine\.activityConnectCta', \{ store \}\)/);
    expect(src).toMatch(/t\('refine\.activityConnect', \{ store \}\)/);
  });
});

describe('SET-6: Connected apps has no filled Connect', () => {
  it('both provider rows are secondary (outlined)', () => {
    const src = read('app/connected-apps.tsx');
    const rows = src.match(/<ConnectRow[\s\S]*?\/>/g) ?? [];
    expect(rows).toHaveLength(2);
    for (const r of rows) expect(r).toMatch(/\bsecondary\b/);
  });
});

describe('SET-7: one punctuation rule for Settings row subtitles', () => {
  const src = read('app/settings.tsx');
  const keys = Array.from(src.matchAll(/sub=\{(?:[^{}]*\? )?t\('([\w.]+)'/g)).map((m) => m[1]);
  const trackerKeys = Array.from(src.matchAll(/: '(settings\.tracker\w+Sub)'/g)).map((m) => m[1]);
  it.each(Object.keys(DICTS))('%s: no closing period and no "&"', (loc) => {
    const d = DICTS[loc];
    expect(keys.length).toBeGreaterThan(8);
    for (const k of [...keys, ...trackerKeys]) {
      expect([k, d[k]]).toEqual([k, expect.not.stringMatching(/\.$|&/)]);
    }
  });
});

describe('SHELL-2 / SHELL-3: the tab icons and the header controls', () => {
  it('every tab has a filled face distinct from its outline (Trends was trending-up both ways)', () => {
    const src = read('app/(app)/_layout.tsx');
    const pairs = Array.from(src.matchAll(/\{ outline: '([\w-]+)', filled: '([\w-]+)' \}/g));
    expect(pairs).toHaveLength(4);
    for (const [, outline, filled] of pairs) {
      expect(outline).toBe(`${filled}-outline`);
      expect(filled).not.toBe('trending-up');
    }
  });

  it('the Settings gear is drawn as its neighbour "?" is: header size, muted, no ringed disc', () => {
    const src = read('components/HeaderAvatar.tsx');
    expect(src).toMatch(/size=\{HEADER_ICON_SIZE\} color=\{colors\.muted\}/);
    expect(src).not.toMatch(/borderRadius: SIZE/);
    expect(src).not.toMatch(/backgroundColor: colors\.card/);
  });
});

describe('SET-10: What\'s new says it as Medication does, and links there', () => {
  it.each(Object.keys(DICTS))('%s: the medication item uses the Medication page\'s phrase, with no "Settings →" text', (loc) => {
    const d = DICTS[loc];
    const privacyLead = d['medication.privacy'].split('.')[0];
    expect(d['whatsNew.medication.body'].toLowerCase()).toContain(privacyLead.toLowerCase());
    expect(d['whatsNew.medication.body']).not.toMatch(/→|Ignia\./);
    expect(d['whatsNew.medication.link']).toBeTruthy();
  });

  it('the item carries a link to /medication, and the screen draws it as a link', () => {
    expect(WHATS_NEW_ITEMS[0].link).toEqual({ labelKey: 'whatsNew.medication.link', href: '/medication' });
    expect(whatsNewItemsFor('ios')[0].link?.href).toBe('/medication');
    expect(read('app/whats-new.tsx')).toMatch(/accessibilityRole="link"/);
  });
});
