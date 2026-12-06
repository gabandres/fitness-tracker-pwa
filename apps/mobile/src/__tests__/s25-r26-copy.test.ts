/**
 * S25 round 26: copy that has to fit, or say less.
 */
import { en } from '@/i18n/en';

describe('MS-6: the measure sheet\'s "adds to today" line is one line on a phone', () => {
  // About 50 characters of font.small fit across the sheet on a 375 pt
  // phone (r25 frame: "Adds to today's measurements. Waist and neck give"
  // filled the line). Two lines put the second half under the keypad's bar.
  const ONE_LINE = 48;
  it.each(['body.measureBfSitesShortMale', 'body.measureBfSitesShortFemale'] as const)('%s', (key) => {
    const line = `${en['body.measureAddsToday']} ${en[key]}`;
    expect(line.length).toBeLessThanOrEqual(ONE_LINE);
  });
});
