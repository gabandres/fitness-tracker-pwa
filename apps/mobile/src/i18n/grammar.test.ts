import { en } from './en';
import { capitalizeFirst, plural, pluralCategory, pluralKeyFor } from './grammar';
import type { TFn } from './index';
import { LOCALE_DEFS, type Locale } from './registry';
import { measureUnitLabel } from '@/lib/unit-labels';

/**
 * The plural engine and sentence-case helper (UX_AUDIT Today review, Copy and
 * bug #3). Both replace something the copy used to fake: "weigh-in(s)" and
 * `textTransform: 'capitalize'`.
 */

/** The real dictionaries, the real interpolation — not a key echo. */
const tFor =
  (locale: Locale): TFn =>
  (key, params) =>
    (LOCALE_DEFS[locale].dict[key] ?? en[key]).replace(/\{(\w+)\}/g, (_, k) => String(params?.[k] ?? `{${k}}`));

describe('pluralCategory', () => {
  it('follows CLDR per locale, not "n === 1"', () => {
    expect(pluralCategory('en', 1)).toBe('one');
    expect(pluralCategory('en', 0)).toBe('other');
    expect(pluralCategory('en', 2)).toBe('other');
    // Portuguese puts 0 in "one" — the case a hand-rolled `n === 1` gets wrong.
    expect(pluralCategory('pt-BR', 0)).toBe('one');
    expect(pluralCategory('es-PR', 1)).toBe('one');
  });
});

describe('pluralKeyFor', () => {
  it('reads .one and .other', () => {
    expect(pluralKeyFor('today.measureWeighIns', 'en', 1)).toBe('today.measureWeighIns.one');
    expect(pluralKeyFor('today.measureWeighIns', 'en', 3)).toBe('today.measureWeighIns.other');
  });

  it('falls back to .other for a category the table does not carry (es "many")', () => {
    expect(pluralCategory('es-PR', 1_000_000)).not.toBe('one');
    expect(pluralKeyFor('today.measureWeighIns', 'es-PR', 1_000_000)).toBe('today.measureWeighIns.other');
  });
});

describe('plural', () => {
  it('picks the form and fills {n} in every locale', () => {
    expect(plural(tFor('en'), 'en', 'today.measureWeighIns', 1)).toBe(
      '1 more weigh-in and it unlocks — the trend needs two',
    );
    expect(plural(tFor('en'), 'en', 'today.measureWeighIns', 2)).toBe(
      '2 more weigh-ins and it unlocks — the trend needs two',
    );
    expect(plural(tFor('es-PR'), 'es-PR', 'today.measureWeighIns', 1)).toMatch(/^1 pesada más/);
    expect(plural(tFor('es-PR'), 'es-PR', 'today.measureWeighIns', 2)).toMatch(/^2 pesadas más/);
    expect(plural(tFor('pt-BR'), 'pt-BR', 'today.measureWeighIns', 2)).toMatch(/^Mais 2 pesagens /);
    expect(plural(tFor('es-PR'), 'es-PR', 'offline.queuedCount', 3)).toBe(
      '3 registros guardados sin conexión, esperando sincronizar.',
    );
  });

  it('formats {n} with the locale’s grouping', () => {
    expect(plural(tFor('pt-BR'), 'pt-BR', 'offline.queuedCount', 1200)).toMatch(/^1\.200 registros/);
    expect(plural(tFor('en'), 'en', 'offline.queuedCount', 1200)).toMatch(/^1,200 entries/);
  });

  it('carries no parenthesised plural anywhere in the plural keys', () => {
    for (const locale of Object.keys(LOCALE_DEFS) as Locale[]) {
      for (const [key, value] of Object.entries(LOCALE_DEFS[locale].dict)) {
        if (/\.(one|other)$/.test(key)) expect(value).not.toMatch(/\((s|es|ns)\)/);
      }
    }
  });
});

describe('capitalizeFirst', () => {
  it('upper-cases only the first letter — "café da manhã", not "Café Da Manhã"', () => {
    expect(capitalizeFirst('café da manhã', 'pt-BR')).toBe('Café da manhã');
    expect(capitalizeFirst('desayuno', 'es-PR')).toBe('Desayuno');
    expect(capitalizeFirst('ébano', 'es-PR')).toBe('Ébano');
    expect(capitalizeFirst('', 'en')).toBe('');
  });
});

/**
 * The es-PR term table (S25 cross-variant review, ES-1..ES-10), held as
 * key-pattern checks so a later string cannot drift back. One concept, one
 * word:
 *
 * | concept                                 | es-PR            | pt-BR            |
 * |-----------------------------------------|------------------|------------------|
 * | goal (lose / maintain / build, weight)  | objetivo         | objetivo         |
 * | target (the daily numbers, a rep goal)  | meta             | meta / alvo      |
 * | workout                                 | entrenamiento    | treino           |
 * | carbs                                   | Carbohidratos    | Carboidratos     |
 * | the iOS health app                      | Salud            | Saúde            |
 * | inches                                  | pulg             | pol              |
 * | estimate                                | estimado         | estimativa       |
 * | "log again"                             | Registrar otra vez | Registrar de novo |
 *
 * "Meta" was both the daily target and the goal ("Sale de tu mantenimiento y
 * de tu meta"), so the reader could not tell which number moved. The checks
 * read the English string to know which concept a key carries.
 */
describe('es-PR term table (S25 ES)', () => {
  const en = LOCALE_DEFS.en.dict as Record<string, string>;
  const es = LOCALE_DEFS['es-PR'].dict as Record<string, string>;
  const pt = LOCALE_DEFS['pt-BR'].dict as Record<string, string>;
  const keys = Object.keys(en);
  const offenders = (pred: (k: string) => boolean) => keys.filter(pred);

  it('a goal is "objetivo", never "meta" (es and pt)', () => {
    const goalOnly = (k: string) => /\bgoals?\b/i.test(en[k]) && !/\btargets?\b/i.test(en[k]);
    expect(offenders((k) => goalOnly(k) && /\bmetas?\b/i.test(es[k]))).toEqual([]);
    expect(offenders((k) => goalOnly(k) && /\bmetas?\b/i.test(pt[k]))).toEqual([]);
    expect(es['onboarding.goal']).toBe('Objetivo');
    expect(es['targets.goalWeight']).toBe('Peso objetivo');
  });

  it('a target is "meta", never "objetivo" (es and pt)', () => {
    const targetOnly = (k: string) => /\btargets?\b/i.test(en[k]) && !/\bgoals?\b/i.test(en[k]);
    expect(offenders((k) => targetOnly(k) && /\bobjetivos?\b/i.test(es[k]))).toEqual([]);
    expect(offenders((k) => targetOnly(k) && /\bobjetivos?\b/i.test(pt[k]))).toEqual([]);
    expect(es['settings.dailyTargets']).toBe('Metas diarias');
  });

  it('one word each for workout, carbs, the health app and the estimate', () => {
    expect(offenders((k) => /\bentrenos?\b/i.test(es[k]))).toEqual([]);
    expect(offenders((k) => /\bcarbos?\b/i.test(es[k]))).toEqual([]);
    expect(offenders((k) => /\bcarbo\b/i.test(pt[k]))).toEqual([]);
    // "Health Connect" and "Samsung Health" are product names; bare "Health"
    // and "Apple Health" are the iOS app, which Spanish iOS calls "Salud".
    const bareHealth = /(?<!Samsung )\bHealth\b(?! Connect)|Apple Sa[uú]de?/;
    expect(offenders((k) => bareHealth.test(es[k]))).toEqual([]);
    expect(offenders((k) => bareHealth.test(pt[k]))).toEqual([]);
    expect(offenders((k) => /estimaci[oó]n/i.test(es[k]))).toEqual([]);
  });

  it('inches read in the reader’s language (the unit is code, so it is checked through the helper)', () => {
    expect(measureUnitLabel('us', tFor('es-PR'))).toBe('pulg');
    expect(measureUnitLabel('us', tFor('pt-BR'))).toBe('pol');
    expect(measureUnitLabel('us', tFor('en'))).toBe('in');
    expect(measureUnitLabel('metric', tFor('es-PR'))).toBe('cm');
  });

  it('an action label is an imperative in es, never an infinitive with an object', () => {
    // A bare one-word button ("Buscar", "Importar") is the platform's own
    // convention and stays; "Escanear comida" beside "Escanea un código"
    // was two moods in one menu (ES-3).
    const infinitive = /^(Escanear|Buscar|Tomar|Elegir|Escribir|Crear|Importar) \S/;
    expect(offenders((k) => infinitive.test(es[k]))).toEqual([]);
  });

  it('"Registrar otra vez", never "Registrar de nuevo" (truncated in the sheet title, ES-4)', () => {
    expect(offenders((k) => /Registrar de nuevo/.test(es[k]))).toEqual([]);
  });

  it('no shaming words and no English left in es (ES-6, ES-8)', () => {
    expect(offenders((k) => /\bpeor\b/i.test(es[k]))).toEqual([]);
    expect(offenders((k) => /\bpior\b/i.test(pt[k]))).toEqual([]);
    expect(offenders((k) => /\bworst\b/i.test(en[k]))).toEqual([]);
    expect(offenders((k) => /\b(Coach|coach|coaching|Train)\b/.test(es[k]))).toEqual([]);
    expect(offenders((k) => /\bTrain\b/.test(pt[k]))).toEqual([]);
    // Puerto Rico writes the clock as "a.m." / "p.m." (ES-7).
    expect(offenders((k) => /\b(AM|PM)\b/.test(es[k]))).toEqual([]);
  });

  it('one hunger scale (ES-9)', () => {
    expect(offenders((k) => /muerto de hambre/.test(es[k]))).toEqual([]);
  });
});
