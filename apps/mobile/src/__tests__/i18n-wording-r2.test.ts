/** UX round 2, group 3: translation wording and the t() full-stop rule. */
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ profile: null }) }));
import { interpolate } from '@/i18n';
import { en } from '@/i18n/en';
import { esPR } from '@/i18n/es-PR';
import { ptBR } from '@/i18n/pt-BR';

describe('interpolate drops the doubled full stop', () => {
  it('an abbreviated month before the sentence end reads "jan." once', () => {
    expect(interpolate('Nesse ritmo: {goal} por volta de {date}.', { goal: 172, date: '18 de jan.' })).toBe(
      'Nesse ritmo: 172 por volta de 18 de jan.',
    );
  });

  it('a value without a dot keeps the sentence full stop; an unknown key stays as is', () => {
    expect(interpolate('Around {date}.', { date: 'Jan 18' })).toBe('Around Jan 18.');
    expect(interpolate('{x}.', {})).toBe('{x}.');
  });
});

describe('protein reads "g de proteína" like carbs and fat (X-ignia-03)', () => {
  it.each([
    ['es-PR', esPR],
    ['pt-BR', ptBR],
  ] as const)('%s', (_, dict) => {
    for (const [key, value] of Object.entries(dict)) {
      expect([key, /g proteína/.test(value)]).toEqual([key, false]);
    }
  });
});

describe('the tour says Settings is the gear (A-3.2.4)', () => {
  it('in all three locales', () => {
    expect(en['tour.map.settings']).toMatch(/gear/i);
    expect(esPR['tour.map.settings']).toMatch(/engranaje/);
    expect(ptBR['tour.map.settings']).toMatch(/engrenagem/);
    for (const dict of [en, esPR, ptBR]) expect(dict['tour.map.body']).not.toMatch(/picture|foto/i);
  });
});
