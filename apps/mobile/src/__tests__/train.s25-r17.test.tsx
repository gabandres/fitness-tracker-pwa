/**
 * S25 round 17, Train: the re-score's small fixes that have no other home.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { en } from '@/i18n/en';
import { esPR } from '@/i18n/es-PR';
import { ptBR } from '@/i18n/pt-BR';

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');

describe('TRN-16 — the open grid says which number the next session uses', () => {
  it('a line under the grid, shown exactly when the row says the next session starts elsewhere', () => {
    const src = read('components/train/TemplateEditorModal.tsx');
    expect(src).toMatch(/\{nextStart && start\?\.load != null \? \(\s*<Text style=\{styles\.tplExMeta\} testID=\{`template-grid-next-\$\{i\}`\}>/);
    expect(src).toMatch(/t\('train\.editor\.gridNextStart', \{ load: formatLoad\(start\.load, unitSystem\) \}\)/);
    // One sentence since S25 r18 TRN-16b; the row above names both weights.
    expect(en['train.editor.gridNextStart']).toBe('Type a weight here to start at it next time instead of {load}.');
    expect(en['train.editor.nextStart']).toBe('next session {load}');
    // On the meta line since S25 r19 TRN-16c: the template's load is said once.
    expect(src).toContain('const metaWithNext = nextStart ? `${metaLine} → ${nextStart}` : metaLine;');
    expect(src).not.toContain('template-ex-next-');
  });
});

describe('TRN-11 — Lift settings says what it holds', () => {
  it('the exercise menu row carries a subtitle, as Rest timer does', () => {
    expect(read('components/train/ActiveSession.tsx')).toMatch(
      /row\('lift', 'options-outline', 'train\.lift\.title', \{ descKey: 'train\.lift\.menuDesc' \}\)/,
    );
    expect(en['train.lift.menuDesc']).toBe('Effort, load steps, plates and warm-up, kg or lb');
    for (const dict of [esPR, ptBR] as Record<string, string>[]) expect(dict['train.lift.menuDesc']).toBeTruthy();
  });
});
