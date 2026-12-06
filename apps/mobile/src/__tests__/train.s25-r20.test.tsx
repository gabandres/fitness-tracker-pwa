/**
 * S25 round 20, Train.
 */
import { en } from '@/i18n/en';
import type { I18nKey, TFn } from '@/i18n';
import { durationMinutes } from '@/components/train/train-summary';

const t: TFn = ((key: I18nKey, vars?: Record<string, string | number>) =>
  en[key].replace(/\{(\w+)\}/g, (_, k: string) => String(vars?.[k] ?? `{${k}}`))) as TFn;

describe('TRN-24c: Zone 2 names one band, not a percentage beside it', () => {
  it('drops the % of max heart rate clause', () => {
    expect(en['train.glossary.zone2Body']).not.toMatch(/%/);
    expect(en['train.glossary.zone2Body']).toMatch(/^Easy cardio: a pace you could hold a conversation at\. A session counts as Zone 2 when its average heart rate is 120–130 bpm/);
  });
});

describe('TRN-33: one duration format across Train', () => {
  it('a usual or planned length past an hour reads "1 h 1 min", as the session does', () => {
    expect(durationMinutes(61, t)).toBe('1 h 1 min');
    expect(durationMinutes(45, t)).toBe('45 min');
    expect(t('train.tplMinutesUsual', { d: durationMinutes(61, t) })).toBe('usually 1 h 1 min');
    expect(t('train.tplMinutes', { d: durationMinutes(66, t) })).toBe('≈ 1 h 6 min');
  });
});

describe('V19-1: a no-gym week offers one empty-workout start, not two', () => {
  it('StartView hides "Empty workout" while a home-plan week note is on', () => {
    const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'components/train/StartView.tsx'), 'utf8') as string;
    const row = src.slice(src.indexOf('<View style={styles.secondaryRow}>'), src.indexOf('testID="start-workout"'));
    expect(row).toMatch(/!trip && activeHomeNotes\(homePlan, today\)\.length > 0 \? null/);
  });
});
