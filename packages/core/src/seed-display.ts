// Display-time localization of seeded (built-in) Train content.
//
// The clone flow (`workout-seed.ts`) resolves a library exercise's name and
// cues — and a starter template's name, notes and cue overrides — for the
// locale active WHEN it is cloned, and stores the result as the user's own
// data. That text then stays in that language forever: someone who switches
// the app to Spanish keeps "Bench Press" and "Shoulder blades down and back",
// and a demo account seeded in English shows English in a Spanish capture.
//
// These helpers fix that at DISPLAY time only, and only for text the user
// never touched: a stored value is swapped for the active locale's seed text
// when it EXACTLY equals that seed entry's text in some supported locale
// (English, or any row of `SEED_L10N`). Anything else — a rename, one edited
// cue, a cue list with a line removed — is the user's and comes back as is.
// Stored data is never rewritten: names still dedupe and search on the stored
// value, and the session/template snapshots keep what was written.
//
// Untouched input comes back as the SAME reference, so a memoised list does
// not re-render because it was passed through here.

import {
  EXERCISE_LIBRARY,
  SEED_L10N,
  STARTER_TEMPLATES,
  findSeedExercise,
  seedExerciseCues,
  seedExerciseName,
  seedTemplateExerciseCues,
  seedTemplateName,
  seedTemplateNotes,
  type SeedTemplate,
} from './workout-seed';

/** English (the source) plus every registered translation. */
export function seedLocales(): string[] {
  return ['en', ...Object.keys(SEED_L10N)];
}

const sameList = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((x, i) => x === b[i]);

/** Text → every seed key whose text equals it in some locale. Built once. */
function textIndex<T>(items: readonly T[], keyOf: (t: T) => string, textsOf: (t: T) => (string | undefined)[]) {
  const m = new Map<string, Set<string>>();
  for (const it of items)
    for (const text of textsOf(it)) {
      if (!text) continue;
      let s = m.get(text);
      if (!s) m.set(text, (s = new Set()));
      s.add(keyOf(it));
    }
  return m;
}

let exerciseNameIdx: Map<string, Set<string>> | undefined;
let templateNameIdx: Map<string, Set<string>> | undefined;
let templateNotesIdx: Map<string, Set<string>> | undefined;
const allLocales = () => seedLocales();

const findTemplate = (key: string): SeedTemplate | undefined => STARTER_TEMPLATES.find((t) => t.key === key);

/**
 * The one resolution rule: pick the seed entry the stored text came from (the
 * given key when it is a known one, else every entry whose text matches),
 * and answer the active locale's text only when exactly one answer comes out.
 */
function resolveByText(
  stored: string,
  seedKey: string | null | undefined,
  locale: string,
  find: (key: string) => unknown,
  textsFor: (key: string) => (string | undefined)[],
  index: () => Map<string, Set<string>>,
  target: (key: string) => string | undefined,
): string {
  if (!stored) return stored;
  if (seedKey && find(seedKey)) {
    if (!textsFor(seedKey).includes(stored)) return stored; // edited
    return target(seedKey) ?? stored;
  }
  const keys = index().get(stored);
  if (!keys) return stored;
  const answers = new Set([...keys].map((k) => target(k) ?? stored));
  return answers.size === 1 ? [...answers][0] : stored;
}

/**
 * A catalog/template/session exercise name for display in `locale`.
 *
 * `seedKey` is the catalog doc's (`Exercise.seedKey`). Without one — a clone
 * from before `seedKey` existed, or a template/session row whose catalog entry
 * is not at hand — the name itself is matched against every library name in
 * every locale.
 */
export function localizeSeedExerciseName(
  stored: string,
  locale: string,
  seedKey?: string | null,
): string {
  const namesFor = (key: string) => {
    const ex = findSeedExercise(key);
    return ex ? allLocales().map((l) => seedExerciseName(ex, l)) : [];
  };
  return resolveByText(
    stored,
    seedKey,
    locale,
    findSeedExercise,
    namesFor,
    () =>
      (exerciseNameIdx ??= textIndex(EXERCISE_LIBRARY, (e) => e.key, (e) =>
        allLocales().map((l) => seedExerciseName(e, l)),
      )),
    (key) => {
      const ex = findSeedExercise(key);
      return ex && seedExerciseName(ex, locale);
    },
  );
}

/** A cloned starter template's name for display in `locale`. */
export function localizeSeedTemplateName(
  stored: string,
  locale: string,
  templateSeedKey?: string | null,
): string {
  const namesFor = (key: string) => {
    const t = findTemplate(key);
    return t ? allLocales().map((l) => seedTemplateName(t, l)) : [];
  };
  return resolveByText(
    stored,
    templateSeedKey,
    locale,
    findTemplate,
    namesFor,
    () =>
      (templateNameIdx ??= textIndex(STARTER_TEMPLATES, (t) => t.key, (t) =>
        allLocales().map((l) => seedTemplateName(t, l)),
      )),
    (key) => {
      const t = findTemplate(key);
      return t && seedTemplateName(t, locale);
    },
  );
}

/** A cloned starter template's notes for display in `locale`. */
export function localizeSeedTemplateNotes(
  stored: string | undefined,
  locale: string,
  templateSeedKey?: string | null,
): string | undefined {
  if (!stored) return stored;
  const notesFor = (key: string) => {
    const t = findTemplate(key);
    return t ? allLocales().map((l) => seedTemplateNotes(t, l)) : [];
  };
  return resolveByText(
    stored,
    templateSeedKey,
    locale,
    findTemplate,
    notesFor,
    () =>
      (templateNotesIdx ??= textIndex(STARTER_TEMPLATES, (t) => t.key, (t) =>
        allLocales().map((l) => seedTemplateNotes(t, l)),
      )),
    (key) => {
      const t = findTemplate(key);
      return t && seedTemplateNotes(t, locale);
    },
  );
}

/**
 * One set of seed cues an exercise can carry, in every locale: the library's
 * `defaultCues`, or one starter template's per-exercise override (the
 * `templateKey:exerciseKey` rows). `resolve` is the clone path's own resolver,
 * so a locale with no override falls through exactly as cloning would.
 */
interface CueFamily {
  exerciseKey: string;
  templateKey?: string;
  resolve: (locale: string) => string[] | undefined;
}

let cueFamilies: CueFamily[] | undefined;
function families(): CueFamily[] {
  if (cueFamilies) return cueFamilies;
  const out: CueFamily[] = EXERCISE_LIBRARY.map((ex) => ({
    exerciseKey: ex.key,
    resolve: (l: string) => seedExerciseCues(ex, l),
  }));
  for (const tpl of STARTER_TEMPLATES)
    for (const se of tpl.exercises) {
      if (!se.cues) continue; // no override: the row carries the library family
      const lib = findSeedExercise(se.key);
      out.push({
        exerciseKey: se.key,
        templateKey: tpl.key,
        resolve: (l: string) => seedTemplateExerciseCues(tpl.key, se, lib, l),
      });
    }
  return (cueFamilies = out);
}

/**
 * A cue list for display in `locale` — a catalog entry's `defaultCues`, a
 * template row's `cues`, or a session exercise's snapshot of them.
 *
 * Swapped only when the WHOLE list equals one seed cue set in some locale: a
 * list with one line edited, added or removed is the user's. `seedKey` is the
 * exercise's (via its catalog doc) and narrows the match to that movement;
 * `templateSeedKey` (the template's `seedKey`, when the list came from a
 * cloned starter) is preferred over the other sets the movement carries.
 */
export function localizeSeedCues<T extends readonly string[] | undefined>(
  stored: T,
  locale: string,
  opts?: { seedKey?: string | null; templateSeedKey?: string | null },
): T | string[] {
  if (!stored || stored.length === 0) return stored;
  const key = opts?.seedKey && findSeedExercise(opts.seedKey) ? opts.seedKey : null;
  const locales = allLocales();
  const matches = families().filter(
    (f) =>
      (!key || f.exerciseKey === key) &&
      locales.some((l) => {
        const c = f.resolve(l);
        return !!c && sameList(c, stored);
      }),
  );
  if (!matches.length) return stored;
  const preferred = opts?.templateSeedKey
    ? matches.filter((f) => f.templateKey === opts.templateSeedKey)
    : [];
  const pool = preferred.length ? preferred : matches;
  const answers = new Map<string, string[]>();
  for (const f of pool) {
    const c = f.resolve(locale);
    if (c) answers.set(c.join('\u0000'), c);
  }
  if (answers.size !== 1) return stored;
  const [only] = answers.values();
  return sameList(only, stored) ? stored : only;
}
