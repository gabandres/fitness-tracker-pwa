import React from 'react';
import { renderWithProviders as render } from '@/test-utils';
import { MIDNIGHT, type HomePlanCheckIn } from '@macrolog/core';
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: null }) }));

import { HomeCheckInCard } from '@/components/HomePlanCards';

/**
 * Owner, 2026-11-26: chest is tracked alongside waist and neck. With no chest
 * baseline the card says "not taped yet", then shows the first reading.
 */
const checkIn: HomePlanCheckIn = {
  date: '2026-11-30',
  title: 'Tape + photo check',
  sites: ['waist', 'neck', 'chest'],
  baseline: { date: '2026-10-30', weightLb: 151.8, waistIn: 31.25, neckIn: 14.5 },
};

describe('check-in card: chest (2026-11-26)', () => {
  it('lists chest as not taped yet before the tape', async () => {
    const { getByTestId } = await render(
      <HomeCheckInCard checkIn={checkIn} todayKey="2026-11-30" weights={{}} measurements={[]} boundary={MIDNIGHT} />,
    );
    expect(getByTestId('home-checkin-waist')).toHaveTextContent('Waist: not taped yet (baseline 31.25 in)');
    expect(getByTestId('home-checkin-chest')).toHaveTextContent('Chest: not taped yet');
  });

  it('shows the first chest reading with no delta', async () => {
    const { getByTestId } = await render(
      <HomeCheckInCard
        checkIn={checkIn}
        todayKey="2026-11-30"
        weights={{}}
        measurements={[{ id: 'm', date: new Date(2026, 10, 30, 7), waist: 31, neck: 14.5, chest: 38.5 }]}
        boundary={MIDNIGHT}
      />,
    );
    expect(getByTestId('home-checkin-chest')).toHaveTextContent('Chest 38.5 in (first reading)');
    expect(getByTestId('home-checkin-waist')).toHaveTextContent('Waist 31 in (−0.25 vs 31.25)');
  });

  // S25 r19 V16-4: Body shows today's weight and the trend; the check-in leads
  // with the change since the baseline, the 7-day average is its evidence.
  it('says the weight change first, then the average it comes from', async () => {
    const weights = { '2026-11-28': 151.2, '2026-11-29': 150.8, '2026-11-30': 150.6 };
    const { getByTestId } = await render(
      <HomeCheckInCard checkIn={checkIn} todayKey="2026-11-30" weights={weights} measurements={[]} boundary={MIDNIGHT} />,
    );
    // Names it an average (S25 r22 V20-1): it sat under a single-weigh-in hero.
    // "baseline", as the Today card names it (S25 r25 V24-3; it said "start").
    expect(getByTestId('home-checkin-change')).toHaveTextContent(/^Average −0\.9 lb vs your [\d.]+ lb baseline \(Oct 30\)$/);
    expect(getByTestId('home-checkin-weight')).toHaveTextContent('7-day average 150.9 lb (3 weigh-ins), from 151.8 lb');
    const noBase = await render(
      <HomeCheckInCard checkIn={{ ...checkIn, baseline: { ...checkIn.baseline, weightLb: undefined } }} todayKey="2026-11-30" weights={weights} measurements={[]} boundary={MIDNIGHT} />,
    );
    expect(noBase.queryByTestId('home-checkin-change')).toBeNull();
    expect(noBase.getByTestId('home-checkin-weight')).toHaveTextContent('7-day average 150.9 lb (3 weigh-ins)');
  });

  it('without sites, the baseline decides: no chest line', async () => {
    const { queryByTestId } = await render(
      <HomeCheckInCard checkIn={{ ...checkIn, sites: undefined }} todayKey="2026-11-30" weights={{}} measurements={[]} boundary={MIDNIGHT} />,
    );
    expect(queryByTestId('home-checkin-chest')).toBeNull();
    expect(queryByTestId('home-checkin-neck')).not.toBeNull();
  });
});
