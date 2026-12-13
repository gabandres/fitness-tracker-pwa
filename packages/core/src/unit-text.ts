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

/**
 * The BCP-47 tag display numbers are written in (`'pt-BR'` → `179,8`,
 * `2.731`). Core stays framework-free, so it cannot read the app's locale:
 * the app sets it once per locale change (`I18nProvider`), and every core
 * formatter that prints a number (`formatBodyWeight`, `formatLoad`) reads it
 * here. Before this, pt-BR read "Peso 179.8 lb" and "Volume 30,735 lb" beside
 * "2.008 kcal" on the same screen (UX round 2, X-ignia-04).
 */
let numberLocale = 'en-US';
const numberFormats = new Map<string, Intl.NumberFormat>();

export function setNumberLocale(tag: string): void {
  numberLocale = tag;
}

export function getNumberLocale(): string {
  return numberLocale;
}

/** A display number in the app's locale, with at most `maxDecimals` decimals
 *  and the locale's grouping: `30735` → `"30.735"` in pt-BR. Falls back to
 *  the plain JS form if `Intl` cannot build a formatter. */
export function formatDisplayNumber(value: number, maxDecimals = 1): string {
  const key = `${numberLocale}|${maxDecimals}`;
  let f = numberFormats.get(key);
  if (!f) {
    try {
      f = new Intl.NumberFormat(numberLocale, { maximumFractionDigits: maxDecimals });
    } catch {
      return String(value);
    }
    numberFormats.set(key, f);
  }
  return f.format(value);
}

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
