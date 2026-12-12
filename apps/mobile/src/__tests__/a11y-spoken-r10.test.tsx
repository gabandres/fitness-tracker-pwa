import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fireEvent } from '@testing-library/react-native';
import { renderWithProviders as render } from '@/test-utils';
import { GoalPaceFields } from '@/components/GoalPaceFields';
import { LOCALE_DEFS } from '@/i18n/registry';

/**
 * S25 round 10, batch S — what VoiceOver reads, and the targets it measured
 * (Apple's `performAccessibilityAudit` on the iOS release build).
 *
 * Rendered where a render can see it (the pace stepper); a source scan where
 * the thing sits inside a tab screen jest does not mount whole.
 */
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' } }) }));

const SRC = join(__dirname, '..');
const read = (rel: string) => readFileSync(join(SRC, rel), 'utf8');

describe('the weekly pace is one adjustable element, spoken in words', () => {
  const fields = (over: Partial<React.ComponentProps<typeof GoalPaceFields>> = {}) => (
    <GoalPaceFields
      goal="lose"
      pace={0.8}
      onGoal={jest.fn()}
      onPace={jest.fn()}
      unitSystem="us"
      tdee={null}
      profile={null}
      {...over}
    />
  );

  it('reads "Weekly pace, losing 0.8 pounds a week", not "−0.80 lb/wk"', async () => {
    const ui = await render(fields());
    const el = ui.getByTestId('refine-pace-adjust');
    expect(el.props.accessible).toBe(true);
    expect(el.props.accessibilityRole).toBe('adjustable');
    expect(el.props.accessibilityLabel).toBe('Weekly pace');
    expect(el.props.accessibilityValue).toEqual({ text: 'losing 0.8 pounds a week' });
  });

  it('a gain reads "gaining", metric reads kilograms', async () => {
    let ui = await render(fields({ goal: 'gain', pace: 0.5 }));
    expect(ui.getByTestId('refine-pace-adjust').props.accessibilityValue.text).toBe('gaining 0.5 pounds a week');
    ui = await render(fields({ unitSystem: 'metric', pace: 1 }));
    expect(ui.getByTestId('refine-pace-adjust').props.accessibilityValue.text).toBe('losing 0.45 kilograms a week');
  });

  it('swipe up/down steps the pace by a quarter-pound, inside 0.25–2', async () => {
    const onPace = jest.fn();
    let ui = await render(fields({ onPace }));
    const act = (name: string) =>
      fireEvent(ui.getByTestId('refine-pace-adjust'), 'accessibilityAction', { nativeEvent: { actionName: name } });
    await act('increment');
    expect(onPace).toHaveBeenLastCalledWith(1.05);
    await act('decrement');
    expect(onPace).toHaveBeenLastCalledWith(0.55);
    ui = await render(fields({ onPace, pace: 2 }));
    await act('increment');
    expect(onPace).toHaveBeenLastCalledWith(2);
  });

  it('the two buttons stay for touch and are out of the reader\'s way', async () => {
    const ui = await render(fields());
    for (const id of ['refine-pace-minus', 'refine-pace-plus']) {
      const b = ui.getByTestId(id);
      expect(b.props.importantForAccessibility).toBe('no');
    }
  });

  it('every locale has the spoken forms', () => {
    for (const [code, def] of Object.entries(LOCALE_DEFS)) {
      const dict = def.dict as Record<string, string>;
      for (const k of ['refine.paceSpokenLose', 'refine.paceSpokenGain', 'body.bodyFatValueA11y', 'trends.budgetWeekA11y']) {
        expect([code, k, typeof dict[k]]).toEqual([code, k, 'string']);
      }
    }
  });
});

describe('spoken labels with no symbol read aloud', () => {
  const en = LOCALE_DEFS.en.dict as Record<string, string>;

  it('Trends\' week line is spoken without "×"', () => {
    // UX r1: the plan's guide and ceiling have their own spoken lines.
    for (const k of ['trends.budgetWeekA11y', 'trends.budgetWeekGuideA11y', 'trends.budgetWeekCeilingA11y'] as const) {
      expect(en[k]).not.toMatch(/×/);
    }
    expect(read('app/(app)/trends.tsx')).toMatch(/accessibilityLabel=\{t\(basis === 'target' \? 'trends\.budgetWeekA11y'/);
  });

  it('Body\'s body-fat number is "Body fat 15.1 percent", not "15.1%"', () => {
    expect(en['body.bodyFatValueA11y']).toBe('Body fat {pct} percent');
    expect(read('components/body/BodyFatCard.tsx')).toMatch(/accessibilityLabel=\{shown \? t\('body\.bodyFatValueA11y'/);
  });
});

describe('targets the audit measured under 44pt', () => {
  it('the goal progress bar is a 44pt element around the 8pt track', () => {
    const body = read('app/(app)/body.tsx');
    expect(body).toMatch(/goalTrackA11y: \{ paddingVertical: \(TARGET - 8\) \/ 2, marginVertical: -\(TARGET - 8\) \/ 2 \}/);
    expect(body).toMatch(/style=\{styles\.goalTrackA11y\}\s+accessible\s+accessibilityRole="progressbar"/);
  });

  it('the Today habit rows (Fasting, Water, Sleep, Evening hunger) take the pill slop', () => {
    const src = read('components/DailyMetrics.tsx');
    const sloped = src.match(/style=\{styles\.left\}\n\s+hitSlop=\{PILL_SLOP\}/g) ?? [];
    expect(sloped).toHaveLength(4);
  });
});

describe('Dynamic Type caps the audit flagged', () => {
  it('manual-entry fields scale to 2×, the food search to 1.6×, the hero kcal to 1.3×', () => {
    expect(read('components/EntrySheet.tsx')).toMatch(/placeholderTextColor=\{colors\.faint\}\n\s+maxFontSizeMultiplier=\{2\}/);
    expect(read('components/FoodSearch.tsx')).toMatch(/testID="food-search-input"[\s\S]{0,400}maxFontSizeMultiplier=\{1\.6\}/);
    expect(read('components/HeroRings.tsx')).toMatch(/testID="hero-kcal"[\s\S]{0,300}maxFontSizeMultiplier=\{1\.3\}/);
  });
});
