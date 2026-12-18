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

describe('BAR-1: the scanner says what a scan does', () => {
  it('a new food opens to check; a saved one is added right away', () => {
    // Trimmed in S25 r22 (Barcode): the review of a new food speaks for itself.
    // S25 r24 BAR-2: plain words for "My Foods" and "at once", and both cases.
    expect(en['barcode.pointNext']).toBe('It scans by itself. Foods you saved are added straight away; others open to check.');
    const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'components/BarcodeScanner.tsx'), 'utf8') as string;
    expect(src).toContain("<Text style={styles.hintNext} maxFontSizeMultiplier={2}>{t('barcode.pointNext')}</Text>");
  });
});
