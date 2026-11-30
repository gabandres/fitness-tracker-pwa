/**
 * S25 LOG-4: the "21" in Today's flame chip was never explained, and the
 * archive showed every milestone "Recorded Nov 30, 2026" — the first run's
 * backfill. The archive now says what the streak counts (when the chip hands
 * it over) and why backfilled rows share a date. Write-once records cannot be
 * re-dated, so the screen explains rather than rewrites.
 */
let mockParams: Record<string, string> = {};
let mockEarned: Record<string, Date> = {};

jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useLocalSearchParams: () => mockParams,
}));
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: null }) }));
jest.mock('@/hooks/useMilestones', () => ({
  useMilestoneRecord: () => ({ earned: mockEarned, ready: true }),
}));

import React from 'react';
import { renderWithProviders as render } from '@/test-utils';
import MilestonesScreen from '@/app/milestones';

const backfill = new Date(2026, 10, 30, 8, 48);

it('explains the streak the chip showed', async () => {
  mockParams = { streak: '21' };
  mockEarned = { 'streak-7': backfill };
  const view = await render(<MilestonesScreen />);
  expect(view.getByTestId('milestones-streak')).toHaveTextContent(/21-day logging streak/);
  expect(view.getByTestId('milestones-streak')).toHaveTextContent(/Days in a row/);
});

it('no streak handed over: no header', async () => {
  mockParams = {};
  mockEarned = { 'streak-7': backfill };
  const view = await render(<MilestonesScreen />);
  expect(view.queryByTestId('milestones-streak')).toBeNull();
});

it('says why backfilled milestones share their first date', async () => {
  mockParams = {};
  mockEarned = { 'first-weigh-in': backfill, 'first-workout': backfill, 'streak-7': backfill };
  const view = await render(<MilestonesScreen />);
  expect(view.getByTestId('milestones-backfill-note')).toHaveTextContent(/began keeping this record on Nov 30, 2026/);
});

it('no note when each milestone has its own date', async () => {
  mockParams = {};
  mockEarned = { 'first-weigh-in': new Date(2026, 9, 2), 'streak-7': new Date(2026, 9, 9) };
  const view = await render(<MilestonesScreen />);
  expect(view.queryByTestId('milestones-backfill-note')).toBeNull();
});
