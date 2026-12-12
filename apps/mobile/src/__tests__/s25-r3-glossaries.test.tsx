import React from 'react';
import { renderWithProviders as render } from '@/test-utils';

jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: null }) }));
// The glossaries are `native` sheets, and jest runs as iOS — they would publish
// to the native-sheet portal and render nothing in place. Draw the JS sheet.
jest.mock('@/components/BottomSheet', () => {
  const actual = jest.requireActual('@/components/BottomSheet');
  return { ...actual, NATIVE_SHEETS: false, BottomSheet: (p: object) => actual.BottomSheet({ ...p, native: false }) };
});

import { NumbersGlossary } from '@/components/NumbersGlossary';
import { BodyGlossary } from '@/components/body/BodyGlossary';
import { DailyMetrics } from '@/components/DailyMetrics';

/** The text of the whole sheet, in reading order. */
function text(view: Awaited<ReturnType<typeof render>>): string {
  // A definition is one Text holding its first sentence as a nested Text
  // (S25 r21 GL-3): flatten the children rather than String() them.
  type Node = { type?: string; children?: (Node | string)[] | null } | string | null;
  const flat = (n: Node): string => (typeof n === 'string' ? n : (n?.children ?? []).map(flat).join(''));
  const out: string[] = [];
  const walk = (n: Node) => {
    if (!n || typeof n === 'string') return;
    if (n.type === 'Text') {
      const s = flat(n);
      if (s.trim()) out.push(s);
      return;
    }
    (n.children ?? []).forEach(walk);
  };
  const json = view.toJSON() as Node | Node[];
  (Array.isArray(json) ? json : [json]).forEach(walk);
  return out.join(' | ');
}

describe('S25 r21 GL-3: each definition leads with its answer', () => {
  it('splits at the first sentence end, never inside a number or a range', () => {
    const { splitLead } = jest.requireActual('@/components/Glossary');
    expect(splitLead('Grams of protein a day. Set from your weight.')).toEqual(['Grams of protein a day.', 'Set from your weight.']);
    expect(splitLead('About 0.82 g per lb. More text.')).toEqual(['About 0.82 g per lb.', 'More text.']);
    expect(splitLead('Likely 2,600–2,850 kcal is the range.')).toEqual(['Likely 2,600–2,850 kcal is the range.', '']);
    expect(splitLead('¿Qué es? ¡Esto!')).toEqual(['¿Qué es?', '¡Esto!']);
  });

  it('draws the first sentence in ink, the rest muted', async () => {
    const view = await render(<NumbersGlossary visible onClose={() => undefined} />);
    const answer = view.getByText('Grams of protein a day.');
    const { StyleSheet } = jest.requireActual('react-native');
    const { palettes } = jest.requireActual('@/theme');
    expect([palettes.light.colors.ink, palettes.dark.colors.ink]).toContain(StyleSheet.flatten(answer.props.style).color);
  });
});

describe('S25 r20 GL-2: the glossary\'s range example cannot break at its dash', () => {
  it('holds "2,607–2,855" with word joiners, as the Trends answer does', async () => {
    const all = text(await render(<NumbersGlossary visible onClose={() => undefined} from="trends" range={{ low: '2,607', high: '2,855' }} />));
    expect(all).toMatch(/Likely\s2,607\u2060–\u20602,855\skcal/);
  });
});

describe('S25 r3 glossaries', () => {
  it('from Trends the sheet opens on its own section, not "On Today" (TR-9)', async () => {
    const trends = text(await render(<NumbersGlossary visible onClose={() => undefined} from="trends" />));
    expect(trends.indexOf('On Trends')).toBeGreaterThanOrEqual(0);
    expect(trends.indexOf('On Trends')).toBeLessThan(trends.indexOf('On Today'));
    const today = text(await render(<NumbersGlossary visible onClose={() => undefined} />));
    expect(today.indexOf('On Today')).toBeLessThan(today.indexOf('On Trends'));
  });

  // S25 r17 TR-8: in the order Trends shows them at rest; "Logging
  // completeness" (only inside the hero's method) and the ◆ marks last.
  it('lists the Trends terms in screen order, conditional ones last (S25 r17 TR-8)', async () => {
    const all = text(await render(<NumbersGlossary visible onClose={() => undefined} from="trends" />));
    const order = ['Likely range', 'Pace', 'On-target run', 'Solid and dashed lines', 'Weight trend', 'Weekly budget', 'Counted at target', 'Milestone marks (◆)', 'Logging completeness'].map((term) =>
      all.indexOf(` ${term} `) >= 0 ? all.indexOf(` ${term} `) : all.indexOf(term),
    );
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  // S25 r17 GL-2: History marks "on target (±25 kcal)" and "under target"
  // apart; the run's definition names both and the same 25 kcal.
  it('defines the on-target run in History\'s two marks and its 25 kcal (S25 r17 GL-2)', async () => {
    const all = text(await render(<NumbersGlossary visible onClose={() => undefined} from="trends" />));
    expect(all).toMatch(/at or under your calorie target, give or take 25(\s| )kcal; on days with a plan calorie range, at or under its ceiling\./);
  });

  it('one name and one ingredient list for the formula estimate, and the budget row named as on Trends (TR-4, TR-1)', async () => {
    const all = text(await render(<NumbersGlossary visible onClose={() => undefined} from="trends" />));
    // "Measured" no longer lists the inputs (S25 r18 GLOS-1): the dashed line's
    // entry is the one place that does.
    expect(all).toMatch(/part of it is still a formula estimate, and that part shrinks with each logged day/);
    expect(all).toMatch(/dashed line is the formula estimate \(weight, height, age, sex and activity\)/);
    expect(all.match(/weight, height, age, sex and activity/g)).toHaveLength(1);
    // One name for maintenance (GLOS-3): no "Trends calls it…" alias.
    expect(all).not.toMatch(/calls it your maintenance estimate/);
    expect(all).not.toMatch(/estimate from your profile/);
    // S25 r6 TR-1: the card's two rows, named as on Trends, and that the
    // first one IS Today's number.
    expect(all).toMatch(/"Left today" is today’s share minus what you have logged/);
    expect(all).toMatch(/"Each day" is what each day after today can eat/);
    // Four short sentences since S25 r21 GLOS-5 (it was five, dense).
    expect(all).not.toMatch(/so Remaining is what today has left/);
  });

  it('Today\'s sleep chip uses the Trends format, "7 h 42 min" not "7.7 h" (TR-6, core formatSleepDuration)', async () => {
    const noop = () => {};
    const view = await render(
      <DailyMetrics water={16} sleep={7.7} activity={undefined} fastStartedAt={null} onAddWater={noop} onSetSleep={noop} onStartFast={noop} onBreakFast={noop} />,
    );
    const chip = view.getByTestId('sleep-value');
    expect(chip).toHaveTextContent(/7 h 42 min/);
    expect(chip.props.accessibilityLabel).toBe('Sleep, 7 h 42 min');
  });

  it('Body defines goal progress — what it reads — only when the hero shows it (BD-3)', async () => {
    const withGoal = text(await render(<BodyGlossary visible onClose={() => undefined} goal />));
    expect(withGoal).toMatch(/Goal progress/);
    expect(withGoal).toMatch(/It reads the trend, not today's scale/);
    const without = text(await render(<BodyGlossary visible onClose={() => undefined} />));
    expect(without).not.toMatch(/Goal progress/);
  });

  // S25 r25 BD-13: a row's "−0.6 lb" had no "vs previous" anywhere.
  it('Body says what each weigh-in row\'s change is measured from (BD-13)', async () => {
    const view = text(await render(<BodyGlossary visible onClose={() => undefined} />));
    expect(view).toMatch(/Change on each weigh-in/);
    expect(view).toMatch(/is from the weigh-in before it, not from your start/);
  });
});

describe('S25 r22 TRN-43: a hairline under the title once the terms scroll', () => {
  it('no edge at rest; an edge after a scroll, as the tab headers have', async () => {
    const { fireEvent } = require('@testing-library/react-native');
    const view = await render(<NumbersGlossary visible onClose={() => undefined} />);
    expect(view.queryByTestId('glossary-header-edge')).toBeNull();
    await fireEvent.scroll(view.getByTestId('numbers-glossary-title-scroll'), { nativeEvent: { contentOffset: { y: 40 } } });
    expect(view.getByTestId('glossary-header-edge')).toBeTruthy();
  });
});
