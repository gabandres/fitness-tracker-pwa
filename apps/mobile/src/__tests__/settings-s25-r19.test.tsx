/**
 * S25 round 19, Settings copy.
 */
import { en } from '@/i18n/en';

describe('DEL-2: Delete names what Export lists', () => {
  it('water and sleep too', () => {
    expect(en['settings.deleteConfirmBody']).toMatch(/every meal, weight, water, sleep, measurement, workout and photo/);
  });
});
