import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderWithProviders as render } from '@/test-utils';
import { openingTags } from './jsx-scan';

/**
 * Settings and the screens it opens, after the S21 UX review.
 *
 * Mostly a source scan — the shape `a11y-roles.test.ts` uses, for its reason:
 * it reaches the controls behind conditional branches (Pro, tips, the
 * reminder rows) that no render here would mount. Settings itself is not
 * rendered: it pulls in a dozen native-backed cards whose own suites cover
 * them, and what is pinned here is wiring a scan can see.
 */
const SRC = join(__dirname, '..');
const read = (rel: string) => readFileSync(join(SRC, rel), 'utf8');

/** Every file this review brought up to "every control says what it is". */
const FILES = [
  'app/settings.tsx',
  // Settings' two sub-pages and their shared rows (S25 SET-2).
  'app/settings-account.tsx',
  'app/settings-advanced.tsx',
  'components/settings/SettingsParts.tsx',
  'components/GoalPaceFields.tsx',
  'app/daily-targets.tsx',
  'app/refine-targets.tsx',
  'app/feedback.tsx',
  'app/coach.tsx',
  'app/milestones.tsx',
  'app/connected-apps.tsx',
  'components/SignInMethodsCard.tsx',
  'components/UpdateBanner.tsx',
];
const TOUCHABLES = ['TouchableOpacity', 'Pressable', 'PressScale', 'Touchable'];

describe('S21-2 — every control announces what it is', () => {
  it.each(FILES)('%s: no touchable without an accessibilityRole', (file) => {
    const bad = openingTags(read(file), TOUCHABLES)
      .filter((tag) => !tag.attrs.includes('accessibilityRole'))
      .map((tag) => `${file}:${tag.line}`);
    expect(bad).toEqual([]);
  });

  it.each(FILES)('%s: every Switch is named, and its off track is lineStrong (S21-3)', (file) => {
    for (const tag of openingTags(read(file), ['Switch'])) {
      // A bare Switch reads "switch, off" — on WHAT?
      expect(tag.attrs).toMatch(/accessibilityLabel=/);
      // `line` measured 1.1–1.2:1 against the card: an off switch that is
      // nearly invisible (WCAG 1.4.11 wants 3:1 for a control's boundary).
      expect(tag.attrs).toMatch(/false:\s*colors\.lineStrong/);
    }
  });

  it.each(FILES)('%s: every text field has a label', (file) => {
    for (const tag of openingTags(read(file), ['TextInput'])) {
      expect(tag.attrs).toMatch(/accessibilityLabel=/);
    }
  });

  it('every Settings section label is a header', () => {
    // One component draws every heading on the three pages (S25 SET-2).
    const parts = read('components/settings/SettingsParts.tsx');
    expect(parts).toMatch(/<Text style=\{styles\.section\} accessibilityRole="header">/);
    for (const file of ['app/settings.tsx', 'app/settings-account.tsx', 'app/settings-advanced.tsx']) {
      expect(read(file)).not.toMatch(/style=\{styles\.section\}/);
    }
    expect((read('app/settings.tsx').match(/<SettingsSection>/g) ?? []).length).toBeGreaterThanOrEqual(7);
  });

  it('steppers say what they change, not just "Lower" / "Raise"', () => {
    const src = read('app/settings.tsx') + read('app/settings-advanced.tsx') + read('components/GoalPaceFields.tsx');
    expect(src).not.toMatch(/accessibilityLabel=\{t\('settings\.(lower|raise|earlier|later)'\)\}/);
    expect(src).toMatch(/settings\.stepLower', \{ what: label \}/);
    expect(src).toMatch(/label=\{t\('settings\.calorieFloor'\)\}/);
    expect(src).toMatch(/settings\.stepEarlier', \{ what: meal \}/);
  });
});

describe('S21-4 / S25 SET-2 — Settings reads top to bottom in the order people look', () => {
  const src = read('app/settings.tsx');
  const account = read('app/settings-account.tsx');
  const advanced = read('app/settings-advanced.tsx');
  const at = (needle: string, text = src) => {
    const i = text.indexOf(needle);
    if (i < 0) throw new Error(`missing ${needle}`);
    return i;
  };

  // S25 R2 SET-8: Preferences second. S25 R3 SET-1: Help & feedback just
  // above More, and Quick add one row.
  it('targets, preferences, Today trackers, reminders, quick add, records, help, then the two sub-pages — in that order', () => {
    const order = [
      "t('settings.profileTargetsSection')",
      "t('settings.preferencesSection')",
      "t('settings.trackersTitle')",
      "t('settings.remindersShortcutsSection')",
      'testID="settings-quick-add"',
      "t('settings.appsSection')",
      'testID="settings-connected-apps"',
      "t('settings.recordsSection')",
      'testID="settings-milestones"',
      "t('settings.helpFeedbackSection')",
      'testID="settings-data-account"',
      'testID="settings-advanced"',
      'testID="settings-build"',
    ].map((n) => at(n));
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('owner-level controls left the main page for Advanced', () => {
    for (const id of ['settings-training', 'settings-auto-apply', 'settings-dumbbell-half-steps', 'settings-volume-gate', 'calorie-floor-minus', 'protein-floor-plus', 'settings-day-start-', 'settings-redo-setup']) {
      expect(src).not.toContain(id);
      expect(advanced).toContain(id);
    }
    expect(advanced).toContain('<ProgramVersionCard');
  });

  it('data and account controls left the main page for Your data & account', () => {
    for (const id of ['settings-export', 'settings-import', 'settings-privacy', 'settings-terms', 'settings-signout', 'settings-delete-account']) {
      expect(src).not.toContain(`"${id}"`);
      expect(account).toContain(`"${id}"`);
    }
    expect(account).toContain('<SignInMethodsCard />');
  });

  it('the everyday items stay on the main page', () => {
    for (const id of ['settings-daily-targets', 'settings-refine', 'settings-unit-', 'settings-theme-', 'settings-lang-', 'reminder-toggle', 'settings-connected-apps', 'settings-whats-new', 'settings-help', 'settings-tour', 'settings-feedback']) {
      expect(src).toContain(id);
    }
  });

  it('the target doors share one group, each with its own subtitle', () => {
    const group = src.slice(at("t('settings.profileTargetsSection')"), at("t('settings.preferencesSection')"));
    for (const id of ['settings-daily-targets', 'settings-refine', 'settings-protein-first']) {
      expect(group).toContain(`testID="${id}"`);
    }
    expect(group).toContain("t('settings.refineSub')");
  });

  it('on Your data & account: Sign out sits above Delete account, and Delete account is the last control', () => {
    expect(at('settings-signout', account)).toBeLessThan(at('settings-delete-account', account));
    const testIDs = [...account.matchAll(/testID=\{?["'`]([^"'`]+)["'`]/g)].map((m) => m[1]);
    expect(testIDs[testIDs.length - 1]).toBe('settings-delete-account');
  });

  it('S25 r8: Sign out and Delete account share the Account card, after About & legal', () => {
    expect(at("t('settings.aboutLegalSection')", account)).toBeLessThan(at("t('settings.account')", account));
    const accountCard = account.slice(at("t('settings.account')", account));
    expect(accountCard).toContain('testID="settings-signout"');
    expect(accountCard).toContain('testID="settings-delete-account"');
    expect(accountCard).not.toContain('<SettingsSection>');
  });

  it('no section heading repeats the title of the one row under it', () => {
    // MILESTONES over "Milestones", SEND FEEDBACK over "Send feedback",
    // CONNECTED APPS over "Connected apps", HELP and ABOUT & HELP both.
    expect(src).not.toMatch(/<SettingsSection>\{t\('(milestones\.title|feedback\.title|oura\.section|settings\.help|settings\.aboutSection|settings\.connectedApps)'\)/);
  });

  it.each(['app/settings.tsx', 'app/settings-account.tsx', 'app/settings-advanced.tsx'])(
    "%s hosts its own confirms — the tab layout's host is underneath it (S21-1)",
    (file) => {
      expect(read(file)).toMatch(/<ConfirmHost \/>/);
    },
  );

  it.each(['app/settings.tsx', 'app/settings-account.tsx', 'app/settings-advanced.tsx'])(
    '%s draws no header of its own — the native one is the title (S21-1/9)',
    (file) => {
      expect(read(file)).not.toMatch(/testID="settings-back"/);
      expect(read(file)).not.toMatch(/edges=\{\['top'/);
    },
  );
});

describe('S21-5 — Connected apps names the health store', () => {
  it('the Settings row interpolates the platform store', () => {
    expect(read('app/settings.tsx')).toMatch(/settings\.connectedAppsSub', \{ store: healthStore \}/);
  });

  it.each(['en', 'es-PR', 'pt-BR'])('%s copy leads with {store}, and no card says "Connect Health Connect"', (loc) => {
    const dict = read(`i18n/${loc}.ts`);
    // S25 R3 SET-6: exactly the two it connects, not "and other services".
    // r6 SET-7: a row subtitle closes with no period.
    expect(dict).toMatch(/'settings\.connectedAppsSub': '\{store\} (and|y|e) Oura'/);
    expect(dict).not.toMatch(/Connect(ar)?( o)? Health Connect/);
  });
});

describe('S21-6 — the targets screens', () => {
  it.each(['app/daily-targets.tsx', 'app/refine-targets.tsx'])('%s: Save is a button with a disabled state', (file) => {
    const src = read(file);
    // In the native header since S25 r21 FORM-1 (`useHeaderSave`); the button
    // itself is HeaderSaveButton's: a role and a disabled state.
    expect(src).toMatch(/useHeaderSave\(\{[\s\S]*?disabled: !canSave,[\s\S]*?testID: '(targets|refine)-save',/);
    const btn = openingTags(read('components/HeaderSaveButton.tsx'), ['Btn']).find((tag) => /testID=\{testID\}/.test(tag.attrs));
    expect(btn?.attrs).toMatch(/accessibilityRole="button"/);
    expect(btn?.attrs).toMatch(/accessibilityState=\{\{ disabled:/);
  });

  it.each(['app/daily-targets.tsx', 'app/refine-targets.tsx'])('%s: field borders are lineStrong', (file) => {
    const input = read(file).match(/\binput: \{[\s\S]*?\n {2,4}\},/);
    expect(input?.[0]).toMatch(/borderColor: colors\.lineStrong/);
  });

  it('Refine no longer works around being a tab', () => {
    const src = read('app/refine-targets.tsx');
    expect(src).not.toMatch(/BackHandler/);
    expect(src).not.toMatch(/router\.replace\(returnTo\)/);
  });

  it('the pace (on Daily targets since S25) is shown in the user\'s unit and locale', () => {
    const src = read('components/GoalPaceFields.tsx');
    expect(src).not.toMatch(/pace\.toFixed/);
    expect(src).toMatch(/bodyWeightUnit\(unitSystem\)/);
  });
});

describe('S21-8 — the update banner stays compact', () => {
  const src = read('components/UpdateBanner.tsx');
  it('caps the text scale and keeps title and body to two lines each', () => {
    const texts = openingTags(src, ['Text']).filter((tag) => /styles\.(title|body)/.test(tag.attrs));
    expect(texts.length).toBe(4);
    for (const tag of texts) {
      expect(tag.attrs).toMatch(/numberOfLines=\{2\}/);
      expect(tag.attrs).toMatch(/maxFontSizeMultiplier=\{BANNER_MAX_SCALE\}/);
    }
    expect(src).toMatch(/const BANNER_MAX_SCALE = 2\.0;/);
  });

  it('the dismiss button is TARGET (44pt / 48dp) on its own and labelled', () => {
    expect(src).toMatch(/dismiss: \{ minWidth: TARGET, minHeight: TARGET/);
    const dismiss = openingTags(src, ['TouchableOpacity']).find((tag) => tag.attrs.includes('store-update-dismiss'));
    expect(dismiss?.attrs).toMatch(/accessibilityLabel=\{t\('common\.dismiss'\)\}/);
  });
});

// ── Render: the sign-in methods card names the provider (S21-2) ──────────

jest.mock('@/components/ConfirmSheet', () => ({ confirm: jest.fn() }));
let mockLinked = ['password'];
jest.mock('@/lib/auth', () => ({
  useAuth: () => ({
    user: { uid: 'u1', email: 'a@b.co' },
    linkedProviders: mockLinked,
    linkProvider: jest.fn(),
    linkPassword: jest.fn(),
    unlinkProvider: jest.fn(),
    appleAvailable: false,
  }),
}));

import { SignInMethodsCard } from '@/components/SignInMethodsCard';

describe('S21-2 — Sign-in methods', () => {
  it('Connect / Disconnect name the provider and are buttons', async () => {
    mockLinked = ['password', 'google.com'];
    const ui = await render(<SignInMethodsCard />);
    const google = ui.getByTestId('signin-methods-disconnect-google.com');
    expect(google.props.accessibilityRole).toBe('button');
    expect(google.props.accessibilityLabel).toBe('Disconnect Google');
    expect(ui.getByTestId('signin-methods-disconnect-password').props.accessibilityLabel).toBe(
      'Disconnect Email',
    );
  });

  it('an unconnected provider reads "Connect Google"', async () => {
    mockLinked = ['password'];
    const ui = await render(<SignInMethodsCard />);
    expect(ui.getByTestId('signin-methods-connect-google.com').props.accessibilityLabel).toBe('Connect Google');
  });

  // The shared connect row since S25 R2 SET-4: its button is the platform
  // target (TARGET = 44 iOS / 48 Android), and the card draws no other.
  it('the controls are at least 44pt tall', () => {
    expect(read('components/SignInMethodsCard.tsx')).toContain('<ConnectRow');
    expect(read('components/ConnectRow.tsx')).toMatch(/btn: \{\s*minHeight: TARGET,/);
  });
});

describe('S21 simulator QA — cosmetic', () => {
  it('Minimums: the two rows have distinct titles in every locale', () => {
    /* eslint-disable @typescript-eslint/no-require-imports */
    const dicts = [require('@/i18n/en').en, require('@/i18n/es-PR').esPR, require('@/i18n/pt-BR').ptBR] as Record<string, string>[];
    /* eslint-enable @typescript-eslint/no-require-imports */
    for (const dict of dicts) {
      expect(dict['settings.calorieFloor']).toBeTruthy();
      expect(dict['settings.calorieFloor']).not.toBe(dict['settings.proteinFloor']);
    }
  });

  it('the targets summary spaces its grams ("145 g"), like the rest of the app', () => {
    const src = read('app/settings.tsx');
    expect(src).toMatch(/\$\{formatNumber\(protein, locale\)\} \$\{t\('settings\.proteinUnit'\)\}/);
    expect(src).not.toMatch(/\$\{protein\}\$\{t\('settings\.proteinUnit'\)\}/);
  });

  it.each(['app/(app)/trends.tsx', 'app/(app)/body.tsx', 'components/train/train-styles.ts'])(
    '%s: the header row, not the title, carries the top padding — icons centre on the title line',
    (file) => {
      const src = read(file);
      expect(src).toMatch(/headerRow: \{[^}]*paddingTop: space\.md/);
      expect(src).not.toMatch(/title: \{ fontFamily: type\.display, fontSize: font\.h1[^}]*paddingTop/);
    },
  );
});
