import type { Locale } from '@/i18n';
import { formatDecimal } from '@/lib/entry-input';

/**
 * The food database's portion names, in the app's language (UX round 7,
 * walk-es-pr-search-X-ignia-03-1). USDA writes them in English only, so the
 * es-PR row read "Añade 1 cup (5.9 oz)": the portion sat inside the app's own
 * sentence. A food's NAME stays as the database has it; a portion word is ours.
 *
 * A closed list on purpose. A name that holds one word this table does not
 * know is not half-translated: `portionName` returns null and the caller shows
 * the weight, as it already does for a label that is a sentence.
 */

/** [singular, plural, feminine] */
type Noun = readonly [string, string, boolean];
type Lang = Exclude<Locale, 'en'>;

const NOUNS: Record<Lang, Record<string, Noun>> = {
  'es-PR': {
    cup: ['taza', 'tazas', true],
    tablespoon: ['cucharada', 'cucharadas', true],
    teaspoon: ['cucharadita', 'cucharaditas', true],
    slice: ['rebanada', 'rebanadas', true],
    piece: ['pedazo', 'pedazos', false],
    serving: ['porción', 'porciones', true],
    unit: ['unidad', 'unidades', true],
    can: ['lata', 'latas', true],
    bottle: ['botella', 'botellas', true],
    glass: ['vaso', 'vasos', false],
    bowl: ['tazón', 'tazones', false],
    jar: ['frasco', 'frascos', false],
    package: ['paquete', 'paquetes', false],
    packet: ['sobre', 'sobres', false],
    container: ['envase', 'envases', false],
    bag: ['bolsa', 'bolsas', true],
    bar: ['barra', 'barras', true],
    sandwich: ['sándwich', 'sándwiches', false],
    pizza: ['pizza', 'pizzas', true],
    cookie: ['galleta', 'galletas', true],
    cracker: ['galleta', 'galletas', true],
    muffin: ['muffin', 'muffins', false],
    roll: ['panecillo', 'panecillos', false],
    egg: ['huevo', 'huevos', false],
    fruit: ['fruta', 'frutas', true],
    leaf: ['hoja', 'hojas', true],
    drink: ['bebida', 'bebidas', true],
    fillet: ['filete', 'filetes', false],
    steak: ['bistec', 'bistecs', false],
    chop: ['chuleta', 'chuletas', true],
    breast: ['pechuga', 'pechugas', true],
    thigh: ['muslo', 'muslos', false],
    wing: ['ala', 'alas', true],
  },
  'pt-BR': {
    cup: ['xícara', 'xícaras', true],
    tablespoon: ['colher de sopa', 'colheres de sopa', true],
    teaspoon: ['colher de chá', 'colheres de chá', true],
    slice: ['fatia', 'fatias', true],
    piece: ['pedaço', 'pedaços', false],
    serving: ['porção', 'porções', true],
    unit: ['unidade', 'unidades', true],
    can: ['lata', 'latas', true],
    bottle: ['garrafa', 'garrafas', true],
    glass: ['copo', 'copos', false],
    bowl: ['tigela', 'tigelas', true],
    jar: ['pote', 'potes', false],
    package: ['pacote', 'pacotes', false],
    packet: ['sachê', 'sachês', false],
    container: ['embalagem', 'embalagens', true],
    bag: ['saquinho', 'saquinhos', false],
    bar: ['barra', 'barras', true],
    sandwich: ['sanduíche', 'sanduíches', false],
    pizza: ['pizza', 'pizzas', true],
    cookie: ['biscoito', 'biscoitos', false],
    cracker: ['biscoito', 'biscoitos', false],
    muffin: ['muffin', 'muffins', false],
    roll: ['pãozinho', 'pãezinhos', false],
    egg: ['ovo', 'ovos', false],
    fruit: ['fruta', 'frutas', true],
    leaf: ['folha', 'folhas', true],
    drink: ['bebida', 'bebidas', true],
    fillet: ['filé', 'filés', false],
    steak: ['bife', 'bifes', false],
    chop: ['costeleta', 'costeletas', true],
    breast: ['peito', 'peitos', false],
    thigh: ['sobrecoxa', 'sobrecoxas', true],
    wing: ['asa', 'asas', true],
  },
};

/** Other spellings of the same portion. */
const ALIAS: Record<string, string> = {
  tbsp: 'tablespoon', tsp: 'teaspoon', portion: 'serving', item: 'unit', whole: 'unit', each: 'unit',
  'individual container': 'container', cups: 'cup', tablespoons: 'tablespoon', teaspoons: 'teaspoon',
  slices: 'slice', pieces: 'piece', servings: 'serving', units: 'unit', cookies: 'cookie', crackers: 'cracker',
  eggs: 'egg', leaves: 'leaf', bars: 'bar', cans: 'can',
};

/** [masculine, feminine]; the plural adds an s. */
const SIZES: Record<Lang, Record<string, readonly [string, string]>> = {
  'es-PR': { small: ['pequeño', 'pequeña'], medium: ['mediano', 'mediana'], large: ['grande', 'grande'] },
  'pt-BR': { small: ['pequeno', 'pequena'], medium: ['médio', 'média'], large: ['grande', 'grande'] },
};

/** How the food was cut — only forms that do not agree with a food whose
 *  gender nobody told us. */
const CUTS: Record<Lang, Record<string, string>> = {
  'es-PR': { diced: 'en cubos', cubes: 'en cubos', cubed: 'en cubos', sliced: 'en rebanadas', slices: 'en rebanadas', pieces: 'en pedazos' },
  'pt-BR': { diced: 'em cubos', cubes: 'em cubos', cubed: 'em cubos', sliced: 'em fatias', slices: 'em fatias', pieces: 'em pedaços' },
};

/** The survey's "not further specified" notes: they say nothing to a reader. */
const SILENT = new Set(['nfs', 'any size', 'ns as to size']);
/** Units the app writes the same way in every language. */
const MEASURES = new Set(['g', 'oz', 'lb', 'fl oz', 'ml']);

/**
 * A portion's name in `locale` ("1 cup, diced" → "1 taza, en cubos"), or null
 * when a word in it has no translation here. English comes back untouched.
 */
export function portionName(name: string, locale: Locale): string | null {
  if (locale === 'en') return name;
  const m = /^\s*(\d+(?:\.\d+)?)\s+(.+?)\s*$/.exec(name);
  if (!m) return null;
  const n = Number(m[1]);
  const count = formatDecimal(n, locale);
  const [head, ...rest] = m[2].toLowerCase().split(/\s*,\s*/);
  const cuts: string[] = [];
  for (const part of rest) {
    if (SILENT.has(part)) continue;
    const cut = CUTS[locale][part];
    if (!cut) return null;
    cuts.push(cut);
  }
  if (MEASURES.has(head)) return cuts.length === 0 ? `${count} ${head}` : null;

  const words = head.split(/\s+/);
  const size = SIZES[locale][words[0]];
  // "1 large" names no portion at all: it is one of the food.
  const noun = size ? words.slice(1).join(' ') || 'unit' : head;
  const found = NOUNS[locale][ALIAS[noun] ?? noun];
  if (!found) return null;
  const [one, many, feminine] = found;
  const plural = n > 1;
  const sized = size ? ` ${size[feminine ? 1 : 0]}${plural ? 's' : ''}` : '';
  return [`${count} ${plural ? many : one}${sized}`, ...cuts].join(', ');
}
