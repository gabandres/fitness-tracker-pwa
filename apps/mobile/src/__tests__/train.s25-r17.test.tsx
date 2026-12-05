/**
 * S25 round 17, Train: the re-score's small fixes that have no other home.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { en } from '@/i18n/en';
import { esPR } from '@/i18n/es-PR';
import { ptBR } from '@/i18n/pt-BR';

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');

describe('TRN-11 — Lift settings says what it holds', () => {
  it('the exercise menu row carries a subtitle, as Rest timer does', () => {
    expect(read('components/train/ActiveSession.tsx')).toMatch(
      /row\('lift', 'options-outline', 'train\.lift\.title', \{ descKey: 'train\.lift\.menuDesc' \}\)/,
    );
    expect(en['train.lift.menuDesc']).toBe('Effort, load steps, plates and warm-up, kg or lb');
    for (const dict of [esPR, ptBR] as Record<string, string>[]) expect(dict['train.lift.menuDesc']).toBeTruthy();
  });
});
