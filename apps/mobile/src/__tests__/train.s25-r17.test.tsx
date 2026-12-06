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
    expect(src).toMatch(/\{startShown \? \(\s*<Text style=\{styles\.tplExMeta\} testID=\{`template-grid-next-\$\{i\}`\}>/);
    expect(src).toMatch(/t\('train\.editor\.gridNextStart', \{ from: formatLoad\(startShown\.lb, unitSystem\) \}\)/);
    // Since S25 r21 TRN-37 the boxes hold the next session's load; the line
    // says where it came from (behaviour: train.s25-r21).
    expect(en['train.editor.gridNextStart']).toBe('Ignia moved this from {from} after your last session. Type another weight to start there instead.');
    // On the meta line, in the preview's words (S25 r21 TRN-38).
    expect(src).toContain('const metaWithNext = nextWhy ? `${metaLine} · ${nextWhy}` : metaLine;');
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
