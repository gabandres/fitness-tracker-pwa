import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { StyleSheet } from 'react-native';
import { fireEvent, renderWithProviders as render, waitFor } from '@/test-utils';
import { ConfirmHost, confirm } from '@/components/ConfirmSheet';
import { ConnectRow } from '@/components/ConnectRow';
import { palettes } from '@/theme';

jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: null }) }));

/**
 * S25 round 4, Settings & shell — the behaviour each fix promises:
 *
 *  - SET-7: the first delete step's button is an outlined red "Continue"; the
 *    filled red is kept for "Delete forever".
 *  - Delight: "Connected ✓" — a tick on the row after ITS OWN Connect, never
 *    for a status that merely loads as connected.
 *  - SET-1 / SET-2 / SET-4 / SET-5 / SET-6 / SET-8 / SHELL-1: source and copy
 *    checks where the screen needs a world to render.
 */
const SRC = join(__dirname, '..');
const read = (rel: string) => readFileSync(join(SRC, rel), 'utf8');
const flat = (st: unknown) => StyleSheet.flatten(st as never) as Record<string, unknown>;

describe('SET-7 — delete step one is an outlined "Continue"', () => {
  it('an outlined destructive confirm draws a danger outline, not a danger fill', async () => {
    const ui = await render(<ConfirmHost />);
    confirm({ title: 'Delete account', confirmText: 'Continue', destructive: true, outlined: true, onConfirm: jest.fn() });
    await waitFor(() => expect(ui.getByText('Continue')).toBeTruthy());
    const light = palettes.light.colors;
    const go = flat(ui.getByTestId('confirm-go').props.style);
    expect(go.backgroundColor).not.toBe(light.danger);
    expect(go.borderColor).toBe(light.danger);
    expect(flat(ui.getByText('Continue').props.style).color).toBe(light.danger);
  });

  it('a plain destructive confirm keeps the fill', async () => {
    const ui = await render(<ConfirmHost />);
    confirm({ title: 'Are you sure?', confirmText: 'Delete forever', destructive: true, onConfirm: jest.fn() });
    await waitFor(() => expect(ui.getByText('Delete forever')).toBeTruthy());
    expect(flat(ui.getByTestId('confirm-go').props.style).backgroundColor).toBe(palettes.light.colors.danger);
  });

  it('Your data & account asks step one outlined, with the verb (r6 SET-3: "Delete account…") in every locale', () => {
    const src = read('app/settings-account.tsx');
    expect(src).toMatch(/confirmText: t\('settings\.deleteConfirmCta'\),\s+destructive: true,[\s\S]{0,400}outlined: true/);
    expect(read('i18n/en.ts')).toContain("'settings.deleteConfirmCta': 'Delete account…',");
    expect(read('i18n/es-PR.ts')).toContain("'settings.deleteConfirmCta': 'Eliminar cuenta…',");
    expect(read('i18n/pt-BR.ts')).toContain("'settings.deleteConfirmCta': 'Excluir conta…',");
  });

  it('sign-out confirms in ink, not red: it can be undone (r6 SET-3)', () => {
    const src = read('app/settings-account.tsx');
    const block = src.slice(src.indexOf('function confirmSignOut'), src.indexOf('function confirmSignOut') + 1500);
    expect(block).toContain("confirmText: t('settings.signOut')");
    expect(block).not.toMatch(/destructive: true/);
  });
});

describe('Delight — Connected ✓', () => {
  it('ticks after this row’s own Connect lands', async () => {
    const onPress = jest.fn();
    const ui = await render(<ConnectRow name="Oura" connected={false} onPress={onPress} testID="row" actionTestID="go" />);
    await fireEvent.press(ui.getByTestId('go'));
    expect(onPress).toHaveBeenCalledTimes(1);
    await ui.rerender(<ConnectRow name="Oura" connected onPress={onPress} testID="row" actionTestID="go" />);
    expect(ui.getByTestId('row-just-connected')).toBeTruthy();
    expect(ui.getByTestId('row-status')).toHaveTextContent(/Connected$/);
  });

  it('does not tick for a status that loads as connected without a press', async () => {
    const ui = await render(<ConnectRow name="Oura" connected={false} onPress={jest.fn()} testID="row" actionTestID="go" />);
    await ui.rerender(<ConnectRow name="Oura" connected onPress={jest.fn()} testID="row" actionTestID="go" />);
    expect(ui.queryByTestId('row-just-connected')).toBeNull();
  });
});

describe('SET-1 / SET-2 / SET-4 / SET-5 / SET-6 / SET-8 / SHELL-1', () => {
  const en = read('i18n/en.ts');

  it('SET-1: Shortcuts names where the meals log from, on the row and the page alike', () => {
    expect(read('app/settings.tsx')).toContain('label={t(SHORTCUTS_TITLE_KEY)}');
    expect(read('app/_layout.tsx')).toContain("{ name: 'settings-quick-add', titleKey: SHORTCUTS_TITLE_KEY");
    expect(en).toContain("'settings.shortcutsIos': 'Home screen & Siri',");
  });

  it('SET-2: Advanced speaks plainly, and explains Phase in place', () => {
    expect(en).toContain("'settings.autoApply': 'Raise weights for me after each workout',");
    expect(en).toContain("'settings.dumbbellHalfSteps': 'My gym has 2.5-lb dumbbell steps',");
    // r5 SET-1: it names body weight, and one set (r7 SET-11: in one line;
    // r8 SET-18: what it does, a goal weight).
    expect(en).toContain(`'settings.volumeGate': 'Add a set when I reach…',`); // r15 SET-11
    const adv = read('app/settings-advanced.tsx');
    // The per-phase explanation sits beside "what a phase is", not behind the link.
    expect(adv).toMatch(/\{t\('settings\.trainingPhaseWhat'\)\} \{t\('settings\.trainingPhaseSub'\)\}/);
    expect(adv.match(/settings\.trainingPhaseSub/g)).toHaveLength(1);
  });

  it('SET-4: the version footer says the version alone on the built-in bundle', () => {
    expect(read('app/settings.tsx')).toContain("t('settings.buildLineEmbedded'");
    expect(en).not.toContain('no update yet');
  });

  it('SET-5: the disclaimer is body size, and Sign out is neutral', () => {
    const parts = read('components/settings/SettingsParts.tsx');
    expect(parts).toContain('legalBody: { fontSize: font.body');
    // r6 SET-9: Sign out is the page's outlined button, ink on the field fill.
    expect(parts).toContain("secondaryBtnText: { color: colors.ink");
    expect(read('app/settings-account.tsx')).toMatch(/style=\{\[styles\.secondaryBtn, styles\.selfStart\]\}\s+onPress=\{confirmSignOut\}/);
    expect(read('app/settings-account.tsx')).toContain("<Text style={styles.legalBody}>{t('settings.medicalDisclaimer')}</Text>");
  });

  it('SET-6: Redo setup says the logs stay and targets change only at the end', () => {
    expect(en).toContain("'settings.redoSetupSub': 'Every question again. Your logs stay; targets change only when you finish.',");
  });

  it('SET-8: the empty medication list shows an example', () => {
    // r8 Visual: the title is its own line now; the example stays.
    expect(en).toContain("'medication.emptyTitle': 'Nothing here yet',");
    expect(en).toContain("'medication.empty': 'For example: ");
  });

  it('SHELL-1: the floating bar has a soft backing that takes no touches', () => {
    const layout = read('app/(app)/_layout.tsx');
    // Not while the workout pill insets the scene (S25 r7 TRN-13): the
    // content already stops at the stack's top there.
    expect(layout).toContain('{floating && !pillShown ? <TabBarFade color={colors.paper} /> : null}');
    expect(layout).toMatch(/<View pointerEvents="none" style=\{fadeStyle\}/);
  });
});
