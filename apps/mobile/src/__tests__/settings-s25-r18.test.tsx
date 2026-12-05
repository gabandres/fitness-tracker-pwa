/**
 * S25 round 18, Settings: the re-score's small fixes that have no other home.
 */
import { readFileSync } from 'fs';
import { join } from 'path';

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');

describe('REF-1 — About you\'s Connect is a button, as on Connected apps', () => {
  it('an outlined secondary button, not a bare teal line', () => {
    const src = read('app/refine-targets.tsx');
    expect(src).toMatch(/healthBtn: \{[^}]*borderWidth: 1,[^}]*borderColor: colors\.lineStrong,[^}]*backgroundColor: colors\.inputBg,/);
    expect(src).toMatch(/healthBtnText: \{ color: colors\.ink,/);
  });
});

describe('SET-14 — Units sits on its caption like every other row', () => {
  it('title and caption share one block, so the card gap is not between them', () => {
    expect(read('app/settings.tsx')).toMatch(
      /<View testID="settings-units-head">\s*<Text style=\{styles\.rowLabel\}>\{t\('settings\.portionDisplay'\)\}<\/Text>\s*<Text style=\{styles\.rowValue\}>\{t\('settings\.portionDisplaySub'\)\}<\/Text>\s*<\/View>/,
    );
  });
});
