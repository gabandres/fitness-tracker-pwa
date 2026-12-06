import { readFileSync } from 'fs';
import { join } from 'path';

// S25 r24 SRCH-5: the food search's × showed only while the field had focus
// on iOS, so a query left after the keyboard went down had no way to clear it
// but select-all. Android draws its own × whenever there is text.
describe('SRCH-5: the search clear button', () => {
  it('iOS draws it whenever the field holds text', () => {
    const src = readFileSync(join(__dirname, '..', 'components/FoodSearch.tsx'), 'utf8');
    expect(src).toContain('clearButtonMode="always"');
    expect(src).not.toContain('clearButtonMode="while-editing"');
  });
});
