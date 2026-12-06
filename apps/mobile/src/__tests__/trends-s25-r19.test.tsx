/**
 * S25 round 19, Trends + Coach.
 */
import fs from 'fs';
import path from 'path';

describe('CO-2: the Coach question counter is text, not a link', () => {
  it('is muted, not the link teal that read as tappable', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'app/coach.tsx'), 'utf8');
    expect(src).toMatch(/counter: \{ fontSize: font\.small, color: colors\.muted,/);
  });
});
