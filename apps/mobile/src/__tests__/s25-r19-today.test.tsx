/**
 * S25 round 19, Today and logging: copy checks.
 */
import { en } from '@/i18n/en';
import { esPR } from '@/i18n/es-PR';
import { ptBR } from '@/i18n/pt-BR';

describe('GLOS-4: Maintenance in Numbers explained is short', () => {
  it('says what it is, what eating at it does, and that small moves are noise, in three sentences', () => {
    expect(en['numbers.glossary.maintenanceBody']).toBe(
      'What you burn on an average day, training included. Eat that and your weight holds; eat less and you lose. A change of 50–100 kcal is noise.',
    );
    for (const dict of [en, esPR, ptBR] as Record<string, string>[]) {
      expect(dict['numbers.glossary.maintenanceBody'].length).toBeLessThan(160);
    }
  });
});
