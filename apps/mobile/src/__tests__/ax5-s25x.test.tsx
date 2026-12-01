import { act, render } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import * as RN from 'react-native';
import { StyleSheet } from 'react-native';
import { NBSP } from '@macrolog/core';
import { Heading } from '@/components/Heading';
import { SwitchRow } from '@/components/settings/SettingsParts';
import { interpolate } from '@/i18n';
import { ThemeProvider } from '@/lib/theme-context';
import {
  HERO_TEXT_MAX_SCALE,
  headingMaxScale,
  legendGlyphScale,
  MIN_TEXT_CAP,
  ONE_COLUMN_FONT_SCALE,
  STACK_FONT_SCALE,
  wordEm,
} from '@/lib/font-scale';

/**
 * S25 cross-variant (AX5) fixes, round 3 frames r3-en-ax5-s:
 * - AX-3 a heading's words never split ("Maintenan / ce", "Measure / ments");
 * - AX-4 a switch row puts its switch under the label at large text;
 * - AX-13 a filled-in number keeps its unit on its line;
 * - AX-14 a legend's swatch grows with its label.
 */

jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: null, profile: null }) }));

/** Through `Dimensions.set`, as `fontscale-s21-relayout` does: the real hook. */
async function setFontScale(fontScale: number) {
  const window = { width: 390, height: 844, scale: 3, fontScale };
  await act(async () => {
    RN.Dimensions.set({ window, screen: window });
  });
}

const withTheme = (ui: ReactElement) => render(<ThemeProvider>{ui}</ThemeProvider>);

afterAll(() => setFontScale(2));

describe('headingMaxScale (AX-3)', () => {
  it('lowers the cap until the longest word fits, never under 1.3', () => {
    // "Maintenance history" at 17 pt in a card on a 390-dp phone.
    const cap = headingMaxScale('h3', 'Maintenance history', 390 - 80, 17);
    expect(cap).toBeLessThan(3);
    expect(wordEm('Maintenance') * 17 * cap).toBeLessThanOrEqual(310);
    expect(cap).toBeGreaterThanOrEqual(MIN_TEXT_CAP);
    // A word that cannot fit even at the floor keeps the floor.
    expect(headingMaxScale('h2', 'Supercalifragilisticexpialidocious', 200, 24)).toBe(MIN_TEXT_CAP);
  });

  it('keeps the level ceiling for short words', () => {
    expect(headingMaxScale('h3', 'Fat', 310, 20)).toBe(3);
    expect(headingMaxScale('h2', 'Fat', 310, 24)).toBe(2.5);
    expect(headingMaxScale('display', 'Fat', 310, 30)).toBe(2.1);
  });

  it('Heading renders the cap and the header role', async () => {
    await setFontScale(3.571);
    const ui = await render(<Heading level="h3" testID="h">Measurements</Heading>);
    const node = ui.getByTestId('h');
    expect(node.props.accessibilityRole).toBe('header');
    expect(node.props.maxFontSizeMultiplier).toBe(headingMaxScale('h3', 'Measurements', 310, 20));
  });
});

describe('SwitchRow at AX5 (AX-4)', () => {
  const flat = (n: { props: Record<string, unknown> }) => StyleSheet.flatten(n.props.style as never) as { flexDirection?: string };

  it('stacks the switch under the label past STACK_FONT_SCALE, and keeps its testIDs', async () => {
    await setFontScale(STACK_FONT_SCALE);
    const ui = await withTheme(<SwitchRow label="Meal reminders" value onValueChange={() => {}} testID="sw" />);
    expect(flat(ui.getByTestId('sw-row'))).toMatchObject({ flexDirection: 'column' });
    expect(ui.getByTestId('sw')).toBeTruthy();
  });

  it('stays a row at default size', async () => {
    await setFontScale(1);
    const ui = await withTheme(<SwitchRow label="Meal reminders" value onValueChange={() => {}} testID="sw" />);
    expect(flat(ui.getByTestId('sw-row')).flexDirection).toBe('row');
  });
});

describe('number and unit (AX-13)', () => {
  it('t() binds a filled-in number to its unit, in every locale shape', () => {
    expect(interpolate('{n} g protein', { n: '145' })).toBe(`145${NBSP}g protein`);
    expect(interpolate('{n} g de proteína', { n: '145' })).toBe(`145${NBSP}g de proteína`);
    expect(interpolate('de {n} kcal', { n: '2.332' })).toBe(`de 2.332${NBSP}kcal`);
    // No number, nothing bound.
    expect(interpolate('Hi {name}', { name: 'Ana' })).toBe('Hi Ana');
  });

  it('a screen reader reads the no-break space as a space', () => {
    // RNTL's default normalizer (and VoiceOver/TalkBack) treat U+00A0 as
    // whitespace, so a label query with an ordinary space still matches.
    expect(`145${NBSP}g`.replace(/\s/g, ' ')).toBe('145 g');
  });
});

describe('scales', () => {
  it('legend swatches follow the text, 1× to 3× (AX-14)', () => {
    expect(legendGlyphScale(0.85)).toBe(1);
    expect(legendGlyphScale(2)).toBe(2);
    expect(legendGlyphScale(3.571)).toBe(3);
  });

  it('caps and thresholds stay where the rules put them', () => {
    expect(HERO_TEXT_MAX_SCALE).toBe(1.5);
    expect(ONE_COLUMN_FONT_SCALE).toBeGreaterThan(STACK_FONT_SCALE);
    expect(MIN_TEXT_CAP).toBeGreaterThanOrEqual(1.3);
  });
});
