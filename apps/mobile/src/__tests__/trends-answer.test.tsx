import { Text } from 'react-native';
import { fireEvent, renderWithProviders as render } from '@/test-utils';

jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: null }) }));

import { trendsAnswer } from '@/components/charts/trend-copy';
import { TrendsAnswerCard } from '@/components/TrendsAnswerCard';
import { en } from '@/i18n/en';
import type { TFn } from '@/i18n';

/**
 * UX_AUDIT S24-5 (2026-11-19): Trends says the answer first — which way the
 * weight is going and how the eating compares with the target — or, below the
 * insight gate, the two things that produce that answer.
 */

const t = ((key: keyof typeof en, vars?: Record<string, string | number>) =>
  String(en[key]).replace(/\{(\w+)\}/g, (_, k) => String(vars?.[k] ?? ''))) as unknown as TFn;

const base = { loggedThisWeek: 5, weighIns: 4, hasTarget: true, unitSystem: 'us' as const, t, locale: 'en' as const };
// NBSP to a space; the range's word joiners (S25 r19 V18-3) dropped.
const plain = (s: string) => s.replace(/ /g, ' ').replace(/\u2060/g, '');

describe('trendsAnswer', () => {
  it('says losing and under target in plain sentences, the pace with its window', () => {
    const a = trendsAnswer({ ...base, insights: { avgUnderTarget: 148, weightSlopeLbPerWeek: -0.52 } });
    if (a.kind !== 'sentence') throw new Error('expected a sentence');
    // THE pace's words (S25 r2 TB-1), the window named.
    expect(plain(a.weight!)).toBe('Losing 0.5 lb a week (last 4 weeks).');
    expect(plain(a.eating!)).toBe('Over the last 7 days you ate about 150 kcal a day under your target.');
    expect(a.needsWeighIns).toBe(false);
  });

  it('with the 4-week intake, the eating sentence reads the pace\'s window (S25 r15 TR-3)', () => {
    const a = trendsAnswer({ ...base, insights: { avgUnderTarget: 148, weightSlopeLbPerWeek: -0.52 }, leadInsights: { avgUnderTarget: 212 } });
    if (a.kind !== 'sentence') throw new Error('expected a sentence');
    expect(plain(a.weight!)).toBe('Losing 0.5 lb a week (last 4 weeks).');
    expect(plain(a.eating!)).toBe('In that time you ate about 210 kcal a day under your target.');
    expect(a.eating).not.toMatch(/7 days/);
    // S25 r17 CO-1: the Coach reads 14 days of meals; its question does not quote the 4-week 210.
    expect(plain(a.coachQuestion!)).toBe('I’m losing 0.5 lb a week. What should I focus on?');
    const on = trendsAnswer({ ...base, insights: { avgUnderTarget: 148, weightSlopeLbPerWeek: -0.52 }, leadInsights: { avgUnderTarget: -5 } });
    if (on.kind !== 'sentence') throw new Error('expected a sentence');
    expect(on.eating).toBe('In that time you ate right at your target.');
    // S25 r17 TR-10: with no pace sentence to point back to, it names the window itself.
    const noPace = trendsAnswer({ ...base, insights: { avgUnderTarget: 148, weightSlopeLbPerWeek: null }, leadInsights: { avgUnderTarget: 212 } });
    if (noPace.kind !== 'sentence') throw new Error('expected a sentence');
    expect(plain(noPace.eating!)).toBe('Over the last 4 weeks you ate about 210 kcal a day under your target.');
  });

  it('shows the rate in kilograms to a metric user', () => {
    const a = trendsAnswer({ ...base, unitSystem: 'metric', insights: { avgUnderTarget: -210, weightSlopeLbPerWeek: 1.1 } });
    if (a.kind !== 'sentence') throw new Error('expected a sentence');
    expect(plain(a.weight!)).toBe('Gaining 0.5 kg a week (last 4 weeks).');
    expect(plain(a.eating!)).toBe('Over the last 7 days you ate about 210 kcal a day over your target.');
  });

  it('calls a flat trend steady and a gap inside the dead band on target', () => {
    const a = trendsAnswer({ ...base, insights: { avgUnderTarget: 12, weightSlopeLbPerWeek: 0.04 } });
    if (a.kind !== 'sentence') throw new Error('expected a sentence');
    expect(a.weight).toBe('Holding steady (last 4 weeks).');
    expect(a.eating).toBe('Over the last 7 days you ate right at your target.');
  });

  it('asks for weigh-ins instead of inventing a direction', () => {
    const a = trendsAnswer({ ...base, weighIns: 1, insights: { avgUnderTarget: 300, weightSlopeLbPerWeek: null } });
    if (a.kind !== 'sentence') throw new Error('expected a sentence');
    expect(a.weight).toBeNull();
    expect(a.needsWeighIns).toBe(true);
  });

  it('says nothing about eating without a target', () => {
    const a = trendsAnswer({ ...base, hasTarget: false, insights: { avgUnderTarget: 300, weightSlopeLbPerWeek: -1 } });
    if (a.kind !== 'sentence') throw new Error('expected a sentence');
    expect(a.eating).toBeNull();
  });

  it('asks the Coach in the user\'s own voice, no windows quoted (S25 r5 CO-1)', () => {
    const a = trendsAnswer({ ...base, insights: { avgUnderTarget: 238, weightSlopeLbPerWeek: -1.4 } });
    if (a.kind !== 'sentence') throw new Error('expected a sentence');
    expect(plain(a.coachQuestion!)).toBe('I’m losing 1.4 lb a week, about 240 kcal a day under my target. What should I focus on?');
    expect(a.coachQuestion).not.toMatch(/last \d|About my trends|"/);
    const steady = trendsAnswer({ ...base, insights: { avgUnderTarget: 5, weightSlopeLbPerWeek: 0.02 } });
    if (steady.kind !== 'sentence') throw new Error('expected a sentence');
    expect(steady.coachQuestion).toBe('My weight is holding steady, eating right at my target. What should I focus on?');
    const noTarget = trendsAnswer({ ...base, hasTarget: false, insights: { avgUnderTarget: 0, weightSlopeLbPerWeek: 0.7 } });
    if (noTarget.kind !== 'sentence') throw new Error('expected a sentence');
    expect(plain(noTarget.coachQuestion!)).toBe('I’m gaining 0.7 lb a week. What should I focus on?');
    const noWeight = trendsAnswer({ ...base, weighIns: 1, insights: { avgUnderTarget: -300, weightSlopeLbPerWeek: null } });
    if (noWeight.kind !== 'sentence') throw new Error('expected a sentence');
    expect(plain(noWeight.coachQuestion!)).toBe('I’m about 300 kcal a day over my target. What should I focus on?');
  });

  it('is a checklist below the insight gate, with counts capped at what is needed', () => {
    expect(trendsAnswer({ ...base, insights: null, loggedThisWeek: 1, weighIns: 5 })).toEqual({
      kind: 'checklist',
      foodDays: 1,
      foodNeeded: 3,
      weighIns: 2,
      weighInsNeeded: 2,
    });
  });
});

describe('trendsAnswer — protein first', () => {
  const pf = { source: 'setting' as const, proteinTarget: 140, proteinFloor: 120, kcalMin: 1850, kcalMax: 2150 };
  const week = { avgUnderTarget: 300, weightSlopeLbPerWeek: -0.6, avgCalories: 1550, avgProtein: 127.6 };

  it('talks about protein, and places the calories in the range', () => {
    const a = trendsAnswer({ ...base, insights: week, proteinFirst: pf });
    if (a.kind !== 'sentence') throw new Error('expected sentences');
    expect(plain(a.eating ?? '')).toBe(
      'Over the last 7 days protein averaged 128 g a day; your target is 140 g. Calories are averaging 1,550 kcal, below your 1,850–2,150 kcal range.',
    );
    expect(a.eating).not.toMatch(/under your target|over your target/);
  });

  it('says inside and above without a verdict', () => {
    const inside = trendsAnswer({ ...base, insights: { ...week, avgCalories: 2000 }, proteinFirst: pf });
    const above = trendsAnswer({ ...base, insights: { ...week, avgCalories: 2300 }, proteinFirst: pf });
    if (inside.kind !== 'sentence' || above.kind !== 'sentence') throw new Error('expected sentences');
    expect(plain(inside.eating ?? '')).toMatch(/inside your 1,850–2,150 kcal range/);
    expect(plain(above.eating ?? '')).toMatch(/above your 1,850–2,150 kcal range/);
  });

  it('prints a trip range rounded to 50, the top rounded down; the state uses the exact range (S25 r15 N6)', () => {
    const a = trendsAnswer({ ...base, insights: { ...week, avgCalories: 2320 }, proteinFirst: { ...pf, kcalMin: 1500, kcalMax: 2329 } });
    if (a.kind !== 'sentence') throw new Error('expected sentences');
    expect(plain(a.eating ?? '')).toMatch(/inside your 1,500–2,300 kcal range/);
    // One unbreakable range (S25 r19 V18-3).
    expect(a.eating).toContain('1,500\u2060–\u20602,300');
  });

  it('reads the pace\'s 4 weeks when they are there, so the card speaks one window (S25 r16)', () => {
    const a = trendsAnswer({
      ...base,
      insights: week,
      leadInsights: { avgUnderTarget: 100, avgCalories: 2000, avgProtein: 141.2 },
      proteinFirst: pf,
    });
    if (a.kind !== 'sentence') throw new Error('expected sentences');
    expect(plain(a.eating ?? '')).toBe(
      'In that time protein averaged 141 g a day; your target is 140 g. Calories are averaging 2,000 kcal, inside your 1,850–2,150 kcal range.',
    );
    // The Coach reads 14 days: its question never quotes the 4-week figure (S25 r17 CO-1).
    expect(a.coachQuestion).not.toMatch(/141/);
  });

  it('a range that is one number says only the protein sentence', () => {
    const a = trendsAnswer({ ...base, insights: week, proteinFirst: { ...pf, kcalMin: 1850, kcalMax: 1850 } });
    if (a.kind !== 'sentence') throw new Error('expected sentences');
    expect(plain(a.eating ?? '')).toBe('Over the last 7 days protein averaged 128 g a day; your target is 140 g.');
  });

  // S25 r17 N10: 160 g on a home week, 145 g on a trip, and nothing said why.
  it('says where a plan\'s or a trip\'s protein target comes from', () => {
    const plan = trendsAnswer({ ...base, insights: week, proteinFirst: { ...pf, source: 'plan', kcalMin: 1850, kcalMax: 1850 } });
    if (plan.kind !== 'sentence') throw new Error('expected sentences');
    // The plan's own name, as Today and Train label it (S25 r18 V17-1).
    // Whose target it is (S25 r19 V18-2): a plan with no protein target of its
    // own keeps the usual one, and says so, as the trip line does.
    expect(plain(plan.eating ?? '')).toBe('Over the last 7 days protein averaged 128 g a day; your target is 140 g. That is your usual target, kept during your home plan.');
    const named = trendsAnswer({ ...base, insights: week, planLabel: 'No-gym week', proteinFirst: { ...pf, source: 'plan', kcalMin: 1850, kcalMax: 1850 } });
    if (named.kind !== 'sentence') throw new Error('expected sentences');
    expect(plain(named.eating ?? '')).toMatch(/That is your usual target, kept during your no-gym week\.$/);
    const own = trendsAnswer({ ...base, insights: week, planLabel: 'No-gym week', proteinFirst: { ...pf, source: 'plan', ownTarget: true, kcalMin: 1850, kcalMax: 1850 } });
    if (own.kind !== 'sentence') throw new Error('expected sentences');
    expect(plain(own.eating ?? '')).toMatch(/That is your no-gym week's own target, not your usual one\.$/);
    const trip = trendsAnswer({ ...base, insights: week, proteinFirst: { ...pf, source: 'trip', kcalMin: 1850, kcalMax: 1850 } });
    if (trip.kind !== 'sentence') throw new Error('expected sentences');
    expect(plain(trip.eating ?? '')).toMatch(/That is your usual target, kept on the trip\.$/);
  });

  // S25 r25 V24-1: "averaged 155 g; your target is 160 g" read as short of the
  // plan's target, beside a chart counting most days against the usual 145 g.
  it('a plan with its own target sets the average against the usual one and names the plan\'s apart', () => {
    const own = { ...pf, source: 'plan' as const, ownTarget: true, proteinTarget: 160, kcalMin: 1850, kcalMax: 1850 };
    const a = trendsAnswer({ ...base, insights: week, planLabel: 'No-gym week', usualProteinTarget: 145, proteinFirst: own });
    if (a.kind !== 'sentence') throw new Error('expected sentences');
    expect(plain(a.eating ?? '')).toBe(
      "Your no-gym week sets its own protein target: 160 g, with a 120 g minimum. Over the last 7 days protein averaged 128 g a day; your usual target is 145 g.",
    );
    // The same target as the usual one, or no usual known: the sentence it was.
    const same = trendsAnswer({ ...base, insights: week, planLabel: 'No-gym week', usualProteinTarget: 160, proteinFirst: own });
    if (same.kind !== 'sentence') throw new Error('expected sentences');
    expect(plain(same.eating ?? '')).toMatch(/your target is 160 g\. That is your no-gym week's own target, not your usual one\.$/);
    const unknown = trendsAnswer({ ...base, insights: week, planLabel: 'No-gym week', proteinFirst: own });
    if (unknown.kind !== 'sentence') throw new Error('expected sentences');
    expect(plain(unknown.eating ?? '')).toMatch(/your target is 160 g\./);
  });

  // S25 r25 V23-3: a 4-week average, mostly before the trip, set against the
  // trip's range. Only the range's own days are averaged, and it says since when.
  it('a range that began inside the window averages only its own days, and says since when', () => {
    const trip = { ...pf, source: 'trip' as const };
    const a = trendsAnswer({ ...base, insights: week, proteinFirst: trip, rangeSince: { from: '2026-12-04', avgCalories: 2410 } });
    if (a.kind !== 'sentence') throw new Error('expected sentences');
    expect(plain(a.eating ?? '')).toMatch(/Since Dec 4, calories are averaging 2,410 kcal, above your 1,850–2,150 kcal range\.$/);
    expect(plain(a.eating ?? '')).not.toMatch(/1,550/);
    // No finished day in the range yet: no calories sentence at all.
    const none = trendsAnswer({ ...base, insights: week, proteinFirst: trip, rangeSince: { from: '2026-12-06', avgCalories: null } });
    if (none.kind !== 'sentence') throw new Error('expected sentences');
    expect(plain(none.eating ?? '')).not.toMatch(/Calories|calories are/);
  });

  it('without the mode, the sentence is the one it always was', () => {
    const a = trendsAnswer({ ...base, insights: week, proteinFirst: null });
    if (a.kind !== 'sentence') throw new Error('expected sentences');
    expect(plain(a.eating ?? '')).toMatch(/under your target/);
  });
});

describe('TrendsAnswerCard', () => {
  it('opens the add sheet and the weigh-in sheet from the two open steps', async () => {
    const onLogFood = jest.fn();
    const onLogWeight = jest.fn();
    const ui = await render(
      <TrendsAnswerCard
        answer={{ kind: 'checklist', foodDays: 1, foodNeeded: 3, weighIns: 0, weighInsNeeded: 2 }}
        onLogFood={onLogFood}
        onLogWeight={onLogWeight}
      />,
    );
    expect(ui.getByText(en['trends.answer.checklistTitle'])).toBeTruthy();
    await fireEvent.press(ui.getByTestId('trends-step-food'));
    await fireEvent.press(ui.getByTestId('trends-step-weigh'));
    expect(onLogFood).toHaveBeenCalledTimes(1);
    expect(onLogWeight).toHaveBeenCalledTimes(1);
  });

  it('a finished step is a statement, not a button', async () => {
    const ui = await render(
      <TrendsAnswerCard
        answer={{ kind: 'checklist', foodDays: 1, foodNeeded: 3, weighIns: 2, weighInsNeeded: 2 }}
        onLogFood={jest.fn()}
        onLogWeight={jest.fn()}
      />,
    );
    expect(ui.getByTestId('trends-step-weigh').props.accessibilityRole).toBeUndefined();
    expect(ui.getByTestId('trends-step-food').props.accessibilityRole).toBe('button');
  });

  it('draws the sentences and offers the weigh-in when the direction is unknown', async () => {
    const onLogWeight = jest.fn();
    const ui = await render(
      <TrendsAnswerCard
        answer={{ kind: 'sentence', weight: null, eating: "You're eating right at your target.", needsWeighIns: true, coachQuestion: null }}
        onLogFood={jest.fn()}
        onLogWeight={onLogWeight}
      />,
    );
    expect(ui.getByTestId('trends-answer-eating')).toHaveTextContent("You're eating right at your target.");
    await fireEvent.press(ui.getByTestId('trends-answer-weigh'));
    expect(onLogWeight).toHaveBeenCalledTimes(1);
  });
  it('offers the Coach about this answer, with the question typed but not sent (S25 TB-15)', async () => {
    const onAskCoach = jest.fn();
    const ui = await render(
      <TrendsAnswerCard
        answer={{ kind: 'sentence', weight: "You're losing about 1.4 lb a week.", eating: null, needsWeighIns: false, coachQuestion: 'I’m losing 1.4 lb a week. What should I focus on?' }}
        onLogFood={jest.fn()}
        onLogWeight={jest.fn()}
        onAskCoach={onAskCoach}
      />,
    );
    const link = ui.getByTestId('trends-answer-coach');
    expect(link.props.accessibilityLabel).toBe('Ask the Coach about this');
    await fireEvent.press(link);
    expect(onAskCoach).toHaveBeenCalledWith('I’m losing 1.4 lb a week. What should I focus on?');
  });

  it('carries the week inside it, with ONE action (S25 r2 structural)', async () => {
    const ui = await render(
      <TrendsAnswerCard
        answer={{ kind: 'sentence', weight: 'Losing 1.4 lb a week (last 4 weeks).', eating: "You're eating about 240 kcal a day under your target.", needsWeighIns: false, coachQuestion: null }}
        onLogFood={jest.fn()}
        onLogWeight={jest.fn()}
        onAskCoach={jest.fn()}
      >
        <Text testID="week-stats">stats</Text>
      </TrendsAnswerCard>,
    );
    expect(ui.getByTestId('week-stats')).toBeTruthy();
    expect(ui.getByTestId('trends-answer-coach')).toBeTruthy();
    expect(ui.queryByTestId('trends-answer-weigh')).toBeNull();
  });

  it('while the direction is unknown the one action is the weigh-in, not the Coach', async () => {
    const ui = await render(
      <TrendsAnswerCard
        answer={{ kind: 'sentence', weight: null, eating: "You're eating right at your target.", needsWeighIns: true, coachQuestion: null }}
        onLogFood={jest.fn()}
        onLogWeight={jest.fn()}
        onAskCoach={jest.fn()}
      />,
    );
    expect(ui.getByTestId('trends-answer-weigh')).toBeTruthy();
    expect(ui.queryByTestId('trends-answer-coach')).toBeNull();
  });

  it('has no Coach entry when the Coach is not offered', async () => {
    const ui = await render(
      <TrendsAnswerCard
        answer={{ kind: 'sentence', weight: "You're losing about 1.4 lb a week.", eating: null, needsWeighIns: false, coachQuestion: null }}
        onLogFood={jest.fn()}
        onLogWeight={jest.fn()}
      />,
    );
    expect(ui.queryByTestId('trends-answer-coach')).toBeNull();
  });
});
