/**
 * A number and its unit are ONE word on screen (S25 AX-13). At the largest
 * text sizes a plain space let a line break land between them — "179.1" on
 * one line, "lb" on the next; "145" / "g protein" — so the figure read as a
 * bare number and its unit as a stray word. A no-break space (U+00A0) keeps
 * them together and is read as an ordinary space by VoiceOver and TalkBack,
 * so a spoken label is unchanged.
 *
 * Two ways in, both here so no screen joins a number to a unit by hand:
 * - {@link withUnit} for the core formatters that build "value unit" text;
 * - {@link bindUnits} for text assembled elsewhere (the app's translation
 *   templates: "{n} g protein"), which the app's `t()` runs on its output.
 */

/** U+00A0 NO-BREAK SPACE. */
export const NBSP = ' ';

/** `"179.1"` + `"lb"` → `"179.1 lb"` with a no-break space. */
export function withUnit(value: string | number, unit: string): string {
  return `${value}${NBSP}${unit}`;
}

/**
 * The units a number is glued to. Closed on purpose: only these follow a
 * digit, so "2 in a row" or "3 de 5" keep their normal breaks. Longest first,
 * so "kcal" wins over "k…" and "fl oz" over "fl". Case-sensitive: "g", never
 * "G".
 */
const UNITS = [
  'kcal',
  'cal',
  'kg',
  'lbs',
  'lb',
  'g',
  'mg',
  'ml',
  'mL',
  'fl oz',
  'oz',
  'cm',
  'in',
  'pulg',
  'pol',
  'km/h',
  'km',
  'mi',
  'mph',
  'min',
  'h',
  'hr',
  's',
  'bpm',
  'L',
  '%',
];

const escape = (u: string): string => u.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

/** A digit, ONE ordinary space, a unit, then anything but a letter — so
 *  "5 in" and "5 g." bind while "5 inches" and "3 sets" do not. */
const UNIT_GAP = new RegExp(
  `(\\d) (${[...UNITS].sort((a, b) => b.length - a.length).map(escape).join('|')})(?![\\p{L}])`,
  'gu',
);

/** Replace the ordinary space between a number and a known unit with a
 *  no-break space. Idempotent; text without such a pair comes back as is. */
export function bindUnits(text: string): string {
  return text.includes(' ') ? text.replace(UNIT_GAP, `$1${NBSP}$2`) : text;
}
