import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Text } from 'react-native';
import { renderWithProviders as render } from '@/test-utils';
import { DetailScrollView } from '@/components/DetailHeader';
import { LOCALES, LOCALE_DEFS } from '@/i18n/registry';

jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: null }) }));

/**
 * S25 round 5, Settings & shell. Rendered where the piece renders alone
 * (the scroll edge); source and copy checks where the screen needs a world.
 *
 *  - SET-2: one voice — "Ignia" for the app, "I" only on Feedback.
 *  - SET-5: Connected apps has no footer.
 *  - SET-7: every pushed Settings screen scrolls under a hairline.
 *  - SET-8: the Shortcuts empty state says how Quick add is filled elsewhere.
 *  - SET-9: delete step two names what it does.
 *  - SET-10: About you and Protein first are one line each.
 *  - SHELL-1: the tab bar's fade is near-opaque by the raised + .
 */
const SRC = join(__dirname, '..');
const read = (rel: string) => readFileSync(join(SRC, rel), 'utf8');
const en = LOCALE_DEFS.en.dict as Record<string, string>;
const dict = (l: string) => LOCALE_DEFS[l as keyof typeof LOCALE_DEFS].dict as Record<string, string>;

describe('SET-7 — the header edge on pushed screens', () => {
  it('draws a hairline at the top that starts hidden, and the content scrolls', async () => {
    const ui = await render(
      <DetailScrollView contentContainerStyle={{ padding: 1 }} testID="scroller">
        <Text>Row</Text>
      </DetailScrollView>,
    );
    expect(ui.getByText('Row')).toBeTruthy();
    expect(ui.getByTestId('scroller').props.scrollEventThrottle).toBe(16);
    const edge = ui.getByTestId('detail-scroll-edge');
    expect(edge.props.pointerEvents).toBe('none');
  });

  it.each([
    'app/settings.tsx',
    'app/settings-account.tsx',
    'app/settings-advanced.tsx',
    'app/settings-quick-add.tsx',
    'app/daily-targets.tsx',
    'app/refine-targets.tsx',
    'app/connected-apps.tsx',
    'app/feedback.tsx',
    'app/milestones.tsx',
  ])('%s scrolls in DetailScrollView, not a bare ScrollView', (file) => {
    const src = read(file);
    expect(src).toContain('<DetailScrollView');
    expect(src).not.toMatch(/<ScrollView\b/);
  });
});

describe('copy', () => {
  it('SET-2: settings speak of "Ignia", never "we" or "our"', () => {
    for (const key of [
      'settings.deleteFailed',
      'refine.activityConnect',
      'activity.windowProgress',
      'activity.stepsOnlyIos',
      'oura.revokeNote',
      'oura.needsReconnect',
      'health.workoutsOn',
    ]) {
      expect(en[key]).not.toMatch(/\b(we|we’ll|we'll|our|us|I)\b/i);
    }
    expect(en['settings.deleteFailed']).toBe("Your account wasn't deleted. Check your connection and try again, or email support.");
    // Feedback keeps its "I" — it is the one page written as the developer.
    expect(en['feedback.privacy']).toMatch(/\bI\b/);
  });

  it('SET-5: Connected apps has no footer, in code or in any locale', () => {
    expect(read('app/connected-apps.tsx')).not.toContain('connected.footnote');
    for (const l of LOCALES) expect(dict(l)).not.toHaveProperty('connected.footnote');
  });

  it('SET-6: medication data never leaves the phone, said plainly', () => {
    expect(en['medication.privacy']).toBe('Never leaves this phone. Signing out removes it.');
  });

  it('SET-8: the Shortcuts empty state matches "press and hold any meal"', () => {
    expect(en['settings.quickAddNoPresets']).toMatch(/press and hold any meal on Today/);
    expect(en['settings.quickAddNoPresets']).not.toMatch(/tap Log/);
  });

  it('SET-9: delete step two names the act, in every locale', () => {
    expect(en['settings.deleteFinalTitle']).toBe('Delete your account forever?');
    for (const l of LOCALES) {
      expect(dict(l)['settings.deleteFinalTitle']).toMatch(/\?$/);
      expect(dict(l)['settings.deleteFinalTitle']).not.toMatch(/^(Are you sure|¿Estás seguro|Tem certeza)/);
    }
  });

  it('SET-10: About you is one short line; Protein first says what it does (r6 SET-5)', () => {
    // ~33 characters is one line beside a chevron at the default text size.
    expect(en['settings.refineSub'].length).toBeLessThanOrEqual(33);
    // r6 SET-5: "Protein leads" defined nothing. It names where it shows and
    // still says the targets do not move.
    expect(en['settings.proteinFirstSub']).toMatch(/Today and Trends/);
    expect(en['settings.proteinFirstSub']).toMatch(/targets/);
  });

  it('STORE-1: the notification action is title case on iOS only; es/pt keep sentence case', () => {
    expect(en['train.idle.notifActionEnd']).toBe('End Workout');
    expect(dict('es-PR')['train.idle.notifActionEnd']).toBe(dict('es-PR')['train.idle.actionEnd']);
    expect(dict('pt-BR')['train.idle.notifActionEnd']).toBe(dict('pt-BR')['train.idle.actionEnd']);
  });
});

describe('SHELL-1 — the tab bar fade', () => {
  it('reaches further above the capsule and is near-opaque at the + ', () => {
    // TAB_FADE_ABOVE moved to lib/glass in UX r5 (Today's first-log scroll clears it too).
    const src = read('app/(app)/_layout.tsx') + read('lib/glass.ts');
    const num = (name: string) => Number(new RegExp(`const ${name} = ([\\d.]+);`).exec(src)?.[1]);
    expect(num('TAB_FADE_ABOVE')).toBeGreaterThanOrEqual(40);
    expect(num('TAB_FADE_AT_FAB')).toBeGreaterThanOrEqual(0.9);
    // The ramp ends at the + 's top, whatever height the stack has.
    expect(num('TAB_FADE_ABOVE') - num('TAB_FAB_PROUD')).toBeGreaterThan(0);
  });

  it('is solid from the capsule\'s top down (r6 SHELL-1)', () => {
    const src = read('app/(app)/_layout.tsx');
    expect(src).not.toMatch(/TAB_FADE_FLOOR/);
    expect(src).toMatch(/<View style=\{\[fadeBodyStyle, \{ backgroundColor: color \}\]\}/);
  });
});
