/**
 * S25 round 22, vacation mode copy.
 */
import { en } from '@/i18n/en';
import { esPR } from '@/i18n/es-PR';
import { ptBR } from '@/i18n/pt-BR';

describe('V21-3: the trip training check in plain words', () => {
  it('"maintenance" already means calories on Trends; "~⅓ of normal" was jargon', () => {
    expect(en['trends.travelCheck.title']).toBe('Training while away');
    expect(en['trends.travelCheck.headline']).toBe('{ok} of {of} muscles got at least a third of their usual sets');
    for (const dict of [en, esPR, ptBR]) {
      expect(dict['trends.travelCheck.title']).not.toMatch(/[Mm]aint|[Mm]anten|[Mm]anuten/);
      expect(dict['trends.travelCheck.headline']).not.toMatch(/⅓/);
    }
  });
});
