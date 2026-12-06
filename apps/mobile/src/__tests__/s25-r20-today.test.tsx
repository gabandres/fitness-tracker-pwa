/**
 * S25 round 20, Today and logging.
 */
import { readFileSync } from 'fs';
import { join } from 'path';

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');

describe('REC-2: Add ingredient is a row button, not a text link', () => {
  it('outlined, full width, ink text', () => {
    const src = read('components/RecipeBuilder.tsx');
    const style = src.slice(src.indexOf('  addIng: {'), src.indexOf('  addIngText:'));
    expect(style).toMatch(/borderWidth: 1/);
    expect(style).not.toMatch(/alignSelf: 'flex-start'/);
    expect(src).toMatch(/addIngText: \{[^}]*color: colors\.ink/);
  });
});

describe('DIAL-1: one glyph for Write it in (owner pick: the pencil)', () => {
  it('the Add food button and the log dial both draw the pencil', () => {
    const sheet = read('components/EntrySheet.tsx');
    const block = sheet.slice(sheet.indexOf('onPress={() => openCustomBlank()}'), sheet.indexOf("{t('entry.writeItYourself')}</Text>"));
    expect(block).toMatch(/<Glyph sf="square\.and\.pencil" ion="create-outline"/);
    const dial = read('components/LogSpeedDial.tsx');
    expect(dial).toMatch(/icon: 'square\.and\.pencil'/);
    expect(dial).toMatch(/<Ionicons name="create-outline"/);
  });
});

describe('BD-13: the past day\'s ◀ ▶ are drawn round buttons, as Back is', () => {
  it('a bordered circle with a 44 pt target', () => {
    const src = read('app/history/[date].tsx');
    const style = src.slice(src.indexOf('  dayArrow: {'), src.indexOf('  dayArrowOff:'));
    expect(style).toMatch(/borderRadius: \(TARGET - 8\) \/ 2/);
    expect(style).toMatch(/borderWidth: 1/);
    expect((src.match(/style=\{\[?styles\.dayArrow[^\n]*\n\s*hitSlop=\{4\}/g) ?? []).length).toBe(2);
  });
});
