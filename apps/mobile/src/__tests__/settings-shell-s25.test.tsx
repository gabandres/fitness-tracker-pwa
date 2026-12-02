import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as rn from 'react-native';
import { fireEvent, renderWithProviders as render } from '@/test-utils';

/**
 * S25 Batch D — Settings, the shell and the shared sheet chrome.
 *
 * Rendered where a render can see it (the switch row, the avatar, the sheet
 * header, the pill); a source scan where the thing lives in the root layout
 * or the native header, which jest does not mount.
 */
const SRC = join(__dirname, '..');
const read = (rel: string) => readFileSync(join(SRC, rel), 'utf8');

jest.mock('@/lib/auth', () => ({
  useAuth: () => ({ user: { uid: 'u1', email: 'dana.tester@example.com', displayName: 'Dana Tester' } }),
}));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

import { HeaderAvatar } from '@/components/HeaderAvatar';
import { SheetHeader } from '@/components/SheetHeader';
import { SwitchRow } from '@/components/settings/SettingsParts';
import { TARGET } from '@/theme';

function fontScale(scale: number) {
  // The module object itself (not the import namespace), as train.sheet-close-v3 does.
  const actual = jest.requireActual<typeof import('react-native')>('react-native');
  jest.spyOn(actual, 'useWindowDimensions').mockReturnValue({ width: 390, height: 844, scale: 3, fontScale: scale });
}
afterEach(() => jest.restoreAllMocks());

describe('AND-7 — a Settings switch is its whole row', () => {
  it('the row is the switch: role, checked state, a platform target tall, and a tap anywhere flips it', async () => {
    const onChange = jest.fn();
    const ui = await render(<SwitchRow label="Water" value={false} onValueChange={onChange} testID="settings-tracker-water" />);
    const row = ui.getByTestId('settings-tracker-water-row');
    expect(row.props.accessibilityRole).toBe('switch');
    expect(row.props.accessibilityState).toMatchObject({ checked: false });
    expect(row.props.accessibilityLabel).toBe('Water');
    expect(rn.StyleSheet.flatten(row.props.style).minHeight).toBe(TARGET);
    await fireEvent.press(row);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('the switch itself is not a second stop, and keeps its testID', async () => {
    const ui = await render(<SwitchRow label="Water" value onValueChange={jest.fn()} testID="settings-tracker-water" />);
    const sw = ui.getByTestId('settings-tracker-water');
    expect(sw.props.accessible).toBe(false);
    expect(sw.props.importantForAccessibility).toBe('no');
  });
});

describe('SET-6 — Settings is findable from the avatar', () => {
  it('a gear in place of the monogram (R3 SHELL-2), named "Settings", a full platform target', async () => {
    const ui = await render(<HeaderAvatar />);
    const btn = ui.getByTestId('settings-open');
    expect(btn.props.accessibilityLabel).toBe('Settings');
    expect(ui.getByTestId('settings-open-gear')).toBeTruthy();
    // The initials are gone: "DT" read as who you are, not where Settings is.
    expect(ui.queryByText('DT')).toBeNull();
    const style = rn.StyleSheet.flatten(btn.props.style);
    expect(style.minWidth).toBe(TARGET);
    expect(style.minHeight).toBe(TARGET);
  });
});

describe('AX-5 / AX-6 — sheet headers stack at accessibility sizes', () => {
  const header = (
    <SheetHeader
      testID="hdr"
      titleTestID="hdr-title"
      title="Escribir lo que comiste"
      leading={{ label: 'Cancelar', onPress: jest.fn(), testID: 'hdr-cancel' }}
      trailing={{ label: 'Listo', onPress: jest.fn(), testID: 'hdr-done' }}
    />
  );

  it('at 1.5x the buttons take their own row above the title', async () => {
    fontScale(1.5);
    const ui = await render(header);
    const stack = ui.getByTestId('hdr');
    // Buttons row first, then the title, which keeps its testID.
    expect(stack.children).toHaveLength(2);
    expect(ui.getByTestId('hdr-title')).toHaveTextContent('Escribir lo que comiste');
    // Each button may shrink rather than push the other off the sheet.
    expect(rn.StyleSheet.flatten(ui.getByTestId('hdr-cancel').props.style).flexShrink).toBe(1);
    expect(rn.StyleSheet.flatten(ui.getByTestId('hdr-done').props.style).flexShrink).toBe(1);
  });

  it('below 1.5x it is the same shape — one header for every sheet (S25 r8 TL-8)', async () => {
    fontScale(1.3);
    const ui = await render(header);
    expect(ui.getByTestId('hdr').children).toHaveLength(2);
  });

  it('the glossaries use the shared header — no row of their own', () => {
    const src = read('components/Glossary.tsx');
    expect(src).toMatch(/<SheetHeader/);
    expect(src).toMatch(/titleTestID=\{testID\}/);
    expect(src).not.toMatch(/styles\.titleRow/);
  });
});

describe('AX-10 / DK-3 — the workout pill is chrome, on the slab', () => {
  it('caps its text at 1.3x and draws on the slab tokens', () => {
    const src = read('components/train/ActiveWorkoutPill.tsx');
    expect(src).toMatch(/const PILL_TEXT_MAX_SCALE = 1\.3;/);
    expect((src.match(/maxFontSizeMultiplier=\{PILL_TEXT_MAX_SCALE\}/g) ?? []).length).toBe(4);
    expect(src).toMatch(/backgroundColor: colors\.slab/);
    expect(src).not.toMatch(/colors\.onInk/);
  });

  // S25 r4 ADD-6 superseded DK-3 for these: four black slab pills outweighed
  // the search field, so they are a tinted wash with a control edge now —
  // themed tokens either way, never a static colour.
  it('the Quick add chips are tinted, not the slab', () => {
    const src = read('components/EntrySheet.tsx');
    expect(src).toMatch(/presetChip: \{[^}]*backgroundColor: colors\.tealSoft/);
    expect(src).toMatch(/presetChip: \{[^}]*borderColor: colors\.lineStrong/);
  });
});

describe('AND-15 / AND-17 / DK-2 — the detail header', () => {
  const root = read('app/_layout.tsx');

  // The button and the rule moved to `components/DetailHeader.tsx` (S25 R2
  // SHELL-1) so a nested stack can wear the same one; the root still uses it.
  it('Android always draws our back button: Material arrow, named in the app language', () => {
    const shared = read('components/DetailHeader.tsx');
    expect(root).toMatch(/headerLeft: needsDrawnBack\(canGoBack\)/);
    expect(shared).toMatch(/return !canGoBack \|\| Platform\.OS === 'android';/);
    expect(shared).toMatch(/Platform\.OS === 'android' \? 'arrow-back' : 'chevron-back'/);
    expect(shared).toMatch(/accessibilityLabel=\{t\('common\.back'\)\}/);
  });

  it('the navigation theme follows the app scheme, so iOS headers are not pinned to light', () => {
    expect(root).toMatch(/<NavigationThemeProvider value=\{navTheme\}>/);
    expect(root).toMatch(/dark: scheme === 'dark'/);
  });

  it('a screen that overrides its header does not wipe the Android back button', () => {
    expect(read('app/connected-apps.tsx')).not.toMatch(/headerLeft: orphan\s*\?/);
  });
});

describe('DK-1 / SHELL-8 — tab bar legibility', () => {
  const tabs = read('app/(app)/_layout.tsx');
  it('inactive tabs are muted, not faint, and the glass carries a canvas tint', () => {
    expect(tabs).not.toMatch(/focused \? colors\.ink : colors\.faint/);
    expect(tabs).toMatch(/focused \? colors\.ink : colors\.muted/);
    expect(tabs).toMatch(/glassTint: \{[^}]*GLASS_BAR_TINT_ALPHA/);
  });
});

describe('SHELL-7 — one header icon button on every tab', () => {
  it.each(['app/(app)/index.tsx', 'app/(app)/trends.tsx', 'app/(app)/body.tsx', 'app/(app)/train.tsx'])(
    '%s draws its "?" with HeaderIconButton',
    (file) => {
      const src = read(file);
      expect(src).toMatch(/<HeaderIconButton[\s\S]*?android="help-circle-outline"/);
    },
  );
});

describe('SET-10 — our own pages open in the in-app browser', () => {
  it('help, privacy and terms go through openInApp', () => {
    expect(read('app/settings.tsx')).toMatch(/openInApp\('https:\/\/ignia\.fit\/support'/);
    const account = read('app/settings-account.tsx');
    expect(account).toMatch(/openInApp\('https:\/\/ignia\.fit\/privacy'/);
    expect(account).toMatch(/openInApp\('https:\/\/ignia\.fit\/terms'/);
  });
});
