/**
 * "Day fully logged?" on Today (2026-10-24): a tri-state row in the daily
 * metrics card. Yes / No are two chips, the chosen one checked; tapping the
 * chosen one again takes the answer back (unset). The rule the answer feeds is
 * pinned in `packages/core/src/complete-day.test.ts`, the storage in the rules
 * spec and `day-logged-ledger.test.ts`, and the hook wiring in
 * `today-day-listeners.test.tsx`; this pins what the user sees and what the
 * row hands the store.
 */
import React from 'react';
import { fireEvent, renderWithProviders as render } from '@/test-utils';
import { DailyMetrics } from '@/components/DailyMetrics';

jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: null, profile: null }) }));

const noop = () => {};

function today(dayLogged: boolean | null, onSetDayLogged = jest.fn()) {
  return render(
    <DailyMetrics water={0} sleep={8} dayLogged={dayLogged} onSetDayLogged={onSetDayLogged} activity={undefined}
      fastStartedAt={null} onAddWater={noop} onSetSleep={noop} onStartFast={noop} onBreakFast={noop} />,
  );
}

describe('Today: "Day fully logged?"', () => {
  it('starts unset: neither chip checked, and says what unset means', async () => {
    const view = await today(null);
    expect(view.getByText('Did you log everything today?')).toBeTruthy();
    expect(view.getByTestId('day-logged-state')).toHaveTextContent('Complete days make your maintenance more accurate.');
    expect(view.getByTestId('day-logged-yes').props.accessibilityState).toMatchObject({ checked: false });
    expect(view.getByTestId('day-logged-no').props.accessibilityState).toMatchObject({ checked: false });
  });

  it('on a trip day gives a reason that is true: maintenance is held (S25 r14 F5)', async () => {
    const view = await render(
      <DailyMetrics water={0} sleep={8} dayLogged={null} onSetDayLogged={jest.fn()} activity={undefined} travelDay
        fastStartedAt={null} onAddWater={noop} onSetSleep={noop} onStartFast={noop} onBreakFast={noop} />,
    );
    expect(view.getByTestId('day-logged-state')).toHaveTextContent('Complete days keep your weekly pace honest.');
  });

  // S25 r19 V18-1: with an estimated Lunch, "everything" had no rule.
  it('on a day with an estimated meal, says estimates count', async () => {
    const view = await render(
      <DailyMetrics water={0} sleep={8} dayLogged={null} onSetDayLogged={jest.fn()} activity={undefined} estimatedDay
        fastStartedAt={null} onAddWater={noop} onSetSleep={noop} onStartFast={noop} onBreakFast={noop} />,
    );
    expect(view.getByTestId('day-logged-state')).toHaveTextContent('Estimated meals count. Tap Yes if every meal is in.');
    const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'app/(app)/index.tsx'), 'utf8') as string;
    expect(src).toContain("estimatedDay={!eveningIsYesterday && todayLogs.some((l) => l.estimateQuality === 'eyeballed')}");
  });

  it('Yes and No answer the day', async () => {
    const onSet = jest.fn();
    const view = await today(null, onSet);
    await fireEvent.press(view.getByTestId('day-logged-yes'));
    expect(onSet).toHaveBeenLastCalledWith(true);
    await fireEvent.press(view.getByTestId('day-logged-no'));
    expect(onSet).toHaveBeenLastCalledWith(false);
  });

  it('shows the answer, and switching it sends the other one', async () => {
    const onSet = jest.fn();
    const view = await today(true, onSet);
    expect(view.getByTestId('day-logged-yes').props.accessibilityState).toMatchObject({ checked: true });
    expect(view.getByTestId('day-logged-state')).toHaveTextContent('Counts toward maintenance');
    await fireEvent.press(view.getByTestId('day-logged-no'));
    expect(onSet).toHaveBeenCalledWith(false);
  });

  it('tapping the chosen answer again takes it back (unset)', async () => {
    const onSet = jest.fn();
    const view = await today(false, onSet);
    expect(view.getByTestId('day-logged-state')).toHaveTextContent('Left out of maintenance');
    expect(view.getByTestId('day-logged-no').props.accessibilityHint).toBe('Tap again to clear your answer');
    await fireEvent.press(view.getByTestId('day-logged-no'));
    expect(onSet).toHaveBeenCalledWith(null);
  });

  it('no row without a setter (callers that do not offer it)', async () => {
    const view = await render(
      <DailyMetrics water={0} sleep={null} activity={undefined} fastStartedAt={null}
        onAddWater={noop} onSetSleep={noop} onStartFast={noop} onBreakFast={noop} />,
    );
    expect(view.queryByTestId('day-logged-row')).toBeNull();
  });
});

// S25 r8 TODAY-3: at 12:05 AM both evening rows asked about a new, empty day.
describe('just after midnight, the evening rows are about yesterday', () => {
  it('says "yesterday" and "last night" while eveningIsYesterday', async () => {
    const view = await render(
      <DailyMetrics water={0} sleep={8} dayLogged={null} onSetDayLogged={jest.fn()} onSetHunger={jest.fn()} eveningIsYesterday
        activity={undefined} fastStartedAt={null} onAddWater={noop} onSetSleep={noop} onStartFast={noop} onBreakFast={noop} />,
    );
    expect(view.getByText('Did you log everything yesterday?')).toBeTruthy();
    expect(view.queryByText('Did you log everything today?')).toBeNull();
    expect(view.getByTestId('hunger-row')).toHaveTextContent(/Last night's hunger/);
  });
});

// S25 r20 TODAY-3: the daily card held seven asks; this one cannot be answered
// at breakfast, so Today asks it from the evening on.
describe('Today asks "Did you log everything today?" from the evening on', () => {
  const { askDayLoggedNow, DAY_LOGGED_FROM_HOUR } = jest.requireActual('@/components/DailyMetrics');
  const at = (h: number) => new Date(2026, 11, 5, h, 30);
  it('not in the morning, yes from 5 PM', () => {
    expect(DAY_LOGGED_FROM_HOUR).toBe(17);
    expect(askDayLoggedNow({ now: at(9), eveningIsYesterday: false, answered: false })).toBe(false);
    expect(askDayLoggedNow({ now: at(16), eveningIsYesterday: false, answered: false })).toBe(false);
    expect(askDayLoggedNow({ now: at(17), eveningIsYesterday: false, answered: false })).toBe(true);
  });
  it('after midnight it is about yesterday, and an answer stays changeable', () => {
    expect(askDayLoggedNow({ now: at(1), eveningIsYesterday: true, answered: false })).toBe(true);
    expect(askDayLoggedNow({ now: at(9), eveningIsYesterday: false, answered: true })).toBe(true);
  });
});
