/**
 * Seeded Train text is stored in the language active when it was cloned.
 * These helpers re-localize it at display time — only while the user has
 * never edited it.
 */
import { describe, it, expect } from 'vitest';
import {
  localizeSeedCues,
  localizeSeedExerciseName,
  localizeSeedTemplateName,
  localizeSeedTemplateNotes,
} from './seed-display';
import {
  EXERCISE_LIBRARY,
  STARTER_TEMPLATES,
  findSeedExercise,
  seedExerciseCues,
  seedExerciseName,
  seedLocales,
  seedTemplateExerciseCues,
  seedTemplateName,
} from './index';

const bench = findSeedExercise('barbell-bench-press')!;

describe('localizeSeedExerciseName', () => {
  it('swaps an untouched English clone for the active locale', () => {
    expect(localizeSeedExerciseName('Barbell Bench Press', 'es-PR', 'barbell-bench-press')).toBe('Press de Banca con Barra');
    expect(localizeSeedExerciseName('Barbell Bench Press', 'pt-BR', 'barbell-bench-press')).toBe('Supino Reto com Barra');
  });

  it('swaps back from a Spanish clone to English and Portuguese', () => {
    expect(localizeSeedExerciseName('Press de Banca con Barra', 'en', 'barbell-bench-press')).toBe('Barbell Bench Press');
    expect(localizeSeedExerciseName('Press de Banca con Barra', 'pt-BR', 'barbell-bench-press')).toBe('Supino Reto com Barra');
  });

  it('leaves a renamed exercise exactly as the user wrote it', () => {
    expect(localizeSeedExerciseName('Bench (comp grip)', 'es-PR', 'barbell-bench-press')).toBe('Bench (comp grip)');
    // Case and spacing count as an edit: the match is exact.
    expect(localizeSeedExerciseName('barbell bench press', 'es-PR', 'barbell-bench-press')).toBe('barbell bench press');
  });

  it('matches a pre-seedKey clone by its name', () => {
    expect(localizeSeedExerciseName('Barbell Bench Press', 'es-PR')).toBe('Press de Banca con Barra');
    expect(localizeSeedExerciseName('Supino Reto com Barra', 'en', null)).toBe('Barbell Bench Press');
  });

  it('leaves a free-typed name that is no library name alone', () => {
    expect(localizeSeedExerciseName('Bench Press', 'es-PR')).toBe('Bench Press');
  });

  it('falls back to the name match for a seedKey the library does not carry', () => {
    expect(localizeSeedExerciseName('Barbell Bench Press', 'es-PR', 'no-such-key')).toBe('Press de Banca con Barra');
    expect(localizeSeedExerciseName('no-such-key', 'es-PR', 'no-such-key')).toBe('no-such-key');
  });

  it('answers English for a locale with no seed row', () => {
    expect(localizeSeedExerciseName('Press de Banca con Barra', 'fr', 'barbell-bench-press')).toBe('Barbell Bench Press');
  });

  it('round-trips every library name in every locale', () => {
    for (const ex of EXERCISE_LIBRARY)
      for (const from of seedLocales())
        for (const to of seedLocales())
          expect(localizeSeedExerciseName(seedExerciseName(ex, from), to, ex.key)).toBe(seedExerciseName(ex, to));
  });

  it('round-trips every library name by name alone (no two entries share a name)', () => {
    for (const ex of EXERCISE_LIBRARY)
      for (const from of seedLocales())
        expect(localizeSeedExerciseName(seedExerciseName(ex, from), 'es-PR')).toBe(seedExerciseName(ex, 'es-PR'));
  });
});

describe('localizeSeedCues', () => {
  it('swaps untouched library defaults', () => {
    expect(localizeSeedCues(seedExerciseCues(bench, 'en'), 'es-PR', { seedKey: bench.key })).toEqual(
      seedExerciseCues(bench, 'es-PR'),
    );
    expect(localizeSeedCues(seedExerciseCues(bench, 'es-PR'), 'pt-BR', { seedKey: bench.key })).toEqual(
      seedExerciseCues(bench, 'pt-BR'),
    );
  });

  it('leaves an edited cue list alone, and returns the same reference', () => {
    const edited = ['Retract scapula, slight arch', 'Bar to nipple line', 'Drive feet into floor', 'My own cue'];
    expect(localizeSeedCues(edited, 'es-PR', { seedKey: bench.key })).toBe(edited);
    const oneChanged = ['Retract scapula, slight arch', 'Bar lower', 'Drive feet into floor'];
    expect(localizeSeedCues(oneChanged, 'es-PR', { seedKey: bench.key })).toBe(oneChanged);
  });

  it('treats a partial list (a line removed) as edited', () => {
    const partial = seedExerciseCues(bench, 'en').slice(0, 2);
    expect(localizeSeedCues(partial, 'es-PR', { seedKey: bench.key })).toBe(partial);
  });

  it('passes empty and absent lists through', () => {
    const empty: string[] = [];
    expect(localizeSeedCues(empty, 'es-PR', { seedKey: bench.key })).toBe(empty);
    expect(localizeSeedCues(undefined, 'es-PR', { seedKey: bench.key })).toBeUndefined();
  });

  it('localizes a starter template cue override', () => {
    const tpl = STARTER_TEMPLATES.find((t) => t.key === 'chest-tri-sh-cluster')!;
    const se = tpl.exercises.find((e) => e.key === 'paramount-supine-chest-press')!;
    const lib = findSeedExercise(se.key);
    const en = seedTemplateExerciseCues(tpl.key, se, lib, 'en')!;
    expect(localizeSeedCues(en, 'es-PR', { seedKey: se.key, templateSeedKey: tpl.key })).toEqual(
      seedTemplateExerciseCues(tpl.key, se, lib, 'es-PR'),
    );
    // Without the template key the override still identifies itself.
    expect(localizeSeedCues(en, 'pt-BR', { seedKey: se.key })).toEqual(seedTemplateExerciseCues(tpl.key, se, lib, 'pt-BR'));
    // And without the exercise's seedKey (a session row, catalog not loaded).
    expect(localizeSeedCues(en, 'pt-BR')).toEqual(seedTemplateExerciseCues(tpl.key, se, lib, 'pt-BR'));
  });

  it('localizes an override that is identical in two locales ("Drop set OK")', () => {
    expect(localizeSeedCues(['Drop set OK'], 'pt-BR', { seedKey: 'overhead-db-extension' })).toEqual(['Drop set liberado']);
    const same = ['Drop set OK'];
    expect(localizeSeedCues(same, 'es-PR', { seedKey: 'overhead-db-extension' })).toBe(same);
  });

  it('ignores a seedKey the library does not carry and matches by text', () => {
    expect(localizeSeedCues(seedExerciseCues(bench, 'en'), 'es-PR', { seedKey: 'no-such-key' })).toEqual(
      seedExerciseCues(bench, 'es-PR'),
    );
  });

  it('does not cross movements when the seedKey says otherwise', () => {
    const cues = seedExerciseCues(bench, 'en');
    expect(localizeSeedCues(cues, 'es-PR', { seedKey: 'back-squat' })).toBe(cues);
  });

  it('round-trips every library default cue list', () => {
    for (const ex of EXERCISE_LIBRARY)
      for (const from of seedLocales())
        for (const to of seedLocales())
          expect(localizeSeedCues(seedExerciseCues(ex, from), to, { seedKey: ex.key })).toEqual(seedExerciseCues(ex, to));
  });
});

describe('localizeSeedTemplateName / Notes', () => {
  const push = STARTER_TEMPLATES.find((t) => t.key === 'push-day')!;

  it('swaps an untouched starter name and notes', () => {
    expect(localizeSeedTemplateName(push.name, 'es-PR', push.key)).toBe('Día de Empuje');
    expect(localizeSeedTemplateName('Día de Empuje', 'en', push.key)).toBe(push.name);
    expect(localizeSeedTemplateNotes(push.notes, 'es-PR', push.key)).toBe(
      'Pecho, hombros, tríceps. 3 sets de trabajo cada uno, ~8–12 reps @ RIR 1–2.',
    );
  });

  it('matches a pre-seedKey starter by name', () => {
    expect(localizeSeedTemplateName('Día de Empuje', 'pt-BR')).toBe(seedTemplateName(push, 'pt-BR'));
  });

  it('leaves a renamed template and edited notes alone', () => {
    expect(localizeSeedTemplateName('Push (heavy)', 'es-PR', push.key)).toBe('Push (heavy)');
    expect(localizeSeedTemplateNotes('my notes', 'es-PR', push.key)).toBe('my notes');
    expect(localizeSeedTemplateNotes(undefined, 'es-PR', push.key)).toBeUndefined();
  });
});
