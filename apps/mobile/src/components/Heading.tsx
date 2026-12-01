import type { ReactNode } from 'react';
import { type StyleProp, Text, type TextProps, type TextStyle, useWindowDimensions } from 'react-native';
import { HEADING_INSET, headingMaxScale, type HeadingLevel } from '@/lib/font-scale';
import { font } from '@/theme';

/** The size each level is drawn at, for the fit estimate. A caller's style
 *  may set another `fontSize`; pass it as `size` then. */
const LEVEL_SIZE: Record<HeadingLevel, number> = { display: font.h1, h2: font.h2, h3: font.h3 };

/**
 * A heading whose words never split (S25 AX-3). At AX5 an uncapped 20-pt
 * heading is 71 pt, and a long word wider than its card broke letter by
 * letter: "Maintenan / ce history", "Measure / ments", the tour's "numbe / rs".
 *
 * It caps the OS text scale the way `largeTitleFor` caps a page title — a
 * `maxFontSizeMultiplier` — but per heading: the level's own ceiling, lowered
 * until the LONGEST WORD fits the width the heading has (`headingMaxScale`).
 * The line still wraps between words; it never wraps inside one. At standard
 * text sizes the cap sits above the OS scale and changes nothing.
 *
 * The width is the window less `inset` (the horizontal padding around the
 * heading: screen gutters, plus a card's own padding). It is not measured:
 * a heading in a row sizes to its own text, and measuring that would shrink
 * the cap each layout until it hit the floor.
 *
 * Text only (a string child); `accessibilityRole="header"` by default.
 */
export function Heading({
  level = 'h2',
  size,
  inset = HEADING_INSET,
  style,
  children,
  accessibilityRole = 'header',
  ...rest
}: Omit<TextProps, 'children' | 'style' | 'maxFontSizeMultiplier'> & {
  level?: HeadingLevel;
  /** The rendered font size, when the style sets one other than the level's. */
  size?: number;
  /** dp of horizontal padding between the window edge and the heading, both
   *  sides together. Defaults to a card in a padded screen. */
  inset?: number;
  style?: StyleProp<TextStyle>;
  children: string;
}): ReactNode {
  const { width } = useWindowDimensions();
  const cap = headingMaxScale(level, children, width - inset, size ?? LEVEL_SIZE[level]);
  return (
    <Text {...rest} accessibilityRole={accessibilityRole} style={style} maxFontSizeMultiplier={cap}>
      {children}
    </Text>
  );
}
