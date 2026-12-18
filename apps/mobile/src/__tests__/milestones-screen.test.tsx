/**
 * S25 LOG-4: the "21" in Today's flame chip was never explained, and the
 * archive showed every milestone "Recorded Nov 30, 2026" — the first run's
 * backfill. The archive now says what the streak counts (when the chip hands
 * it over) and why backfilled rows share a date. Write-once records cannot be
 * re-dated, so the screen explains rather than rewrites.
 */
let mockParams: Record<string, string> = {};
let mockEarned: Record<string, Date> = {};
let mockDates: Record<string, unknown> = {};
let mockAsked: string[] = [];
let mockFirstMeasured: string | null | undefined;

jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useLocalSearchParams: () => mockParams,
}));
jest.mock('@/lib/auth', () => ({
  useAuth: () => ({ user: { uid: 'u1', metadata: { creationTime: 'Sun, 20 Sep 2026 14:00:00 GMT' } }, profile: null }),
}));
jest.mock('@/hooks/useMilestoneEvidenceDates', () => ({
  useMilestoneEvidenceDates: (_uid: string, wanted: string[]) => {
    mockAsked = [...wanted];
    return mockDates;
  },
}));
// Each glyph as its name, so a row's icon can be read (S25 r7 SET-8).
jest.mock('@expo/vector-icons/Ionicons', () => {
  const { Text } = jest.requireActual('react-native');
  const { createElement } = jest.requireActual('react');
  return { __esModule: true, default: ({ name }: { name: string }) => createElement(Text, null, name) };
});
// The derived `first-measured` (2026-12-18): the target history's first
// measured day, read by its own hook.
jest.mock('@/hooks/useFirstMeasuredDay', () => ({ useFirstMeasuredDay: () => mockFirstMeasured }));
jest.mock('@/hooks/useMilestones', () => ({
  useMilestoneRecord: () => ({ earned: mockEarned, ready: true }),
}));

import React from 'react';
import { renderWithProviders as render } from '@/test-utils';
import { StyleSheet } from 'react-native';
import MilestonesScreen from '@/app/milestones';

const backfill = new Date(2026, 10, 30, 8, 48);

beforeEach(() => {
  mockDates = {};
  mockAsked = [];
  mockFirstMeasured = undefined;
});

// 2026-12-18: "Maintenance measured" is a derived row with a real date of its
// own — never stored, never part of the first-run backfill.
it('shows the derived first-measured row, recorded on its own day', async () => {
  mockParams = {};
  mockEarned = { 'first-weigh-in': backfill, 'streak-7': backfill };
  mockFirstMeasured = '2026-11-30';
  const view = await render(<MilestonesScreen />);
  expect(view.getByTestId('milestone-first-measured')).toHaveTextContent(/Maintenance measured/);
  expect(view.getByTestId('milestone-first-measured')).toHaveTextContent(/Recorded Nov 30, 2026/);
  expect(view.getByTestId('milestone-first-weigh-in')).toHaveTextContent(/Earned · the start of your record$/);
});

it('no first-measured row before maintenance is measured', async () => {
  mockParams = {};
  mockEarned = { 'streak-7': backfill };
  mockFirstMeasured = null;
  const view = await render(<MilestonesScreen />);
  expect(view.queryByTestId('milestone-first-measured')).toBeNull();
});

it('explains the streak the chip showed', async () => {
  mockParams = { streak: '21' };
  mockEarned = { 'streak-7': backfill };
  const view = await render(<MilestonesScreen />);
  expect(view.getByTestId('milestones-streak')).toHaveTextContent(/21-day logging streak/);
  expect(view.getByTestId('milestones-streak')).toHaveTextContent(/Days in a row/);
});

// S25 r17 (the owner relaxed the copy rule): under the streak, ONE line names
// the next streak milestone — no count of days, no locked rows.
it('names the next streak milestone under the streak, and no count to go', async () => {
  mockParams = { streak: '21' };
  mockEarned = { 'streak-7': backfill, 'streak-14': backfill };
  const view = await render(<MilestonesScreen />);
  expect(view.getByTestId('milestones-next')).toHaveTextContent(/^Next milestone: 30 days of logging\.$/);
  expect(view.queryByText(/\d+ (more|days to go)/)).toBeNull();
  expect(view.queryByTestId('milestone-streak-30')).toBeNull();
});

// S25 r24 MIL-1: the streak against that milestone's length, as a bar and
// "21 of 30 days"; still no "to go" and no locked rows. A footer says how the
// record grows.
it('shows the streak as days of the next milestone, with a bar', async () => {
  mockParams = { streak: '21' };
  mockEarned = { 'streak-7': backfill, 'streak-14': backfill };
  const view = await render(<MilestonesScreen />);
  expect(view.getByTestId('milestones-progress')).toHaveTextContent(/^21 of 30 days$/);
  const fill = StyleSheet.flatten(view.getByTestId('milestones-progress-fill', { includeHiddenElements: true }).props.style);
  expect(fill.width).toBe('70%');
  expect(view.queryByText(/to go|more to/)).toBeNull();
  expect(view.getByTestId('milestones-footer')).toHaveTextContent(/appear here on their own/);
});

it('past the last streak milestone, no next line', async () => {
  mockParams = { streak: '120' };
  mockEarned = { 'streak-100': backfill };
  const view = await render(<MilestonesScreen />);
  expect(view.queryByTestId('milestones-next')).toBeNull();
  expect(view.queryByTestId('milestones-progress')).toBeNull();
});

it('no streak handed over: no header', async () => {
  mockParams = {};
  mockEarned = { 'streak-7': backfill };
  const view = await render(<MilestonesScreen />);
  expect(view.queryByTestId('milestones-streak')).toBeNull();
});

it('a backfilled row says "Earned", no date — the backfill day was never when it happened (S25 r4 MS-2)', async () => {
  mockParams = {};
  const later = new Date(2026, 11, 3);
  mockEarned = { 'first-weigh-in': backfill, 'first-workout': backfill, 'goal-reached': backfill, 'streak-7': backfill, 'streak-14': later };
  const view = await render(<MilestonesScreen />);
  // S25 r26 MIL-3: an undated first-* row says it was the first, not a bare
  // "Earned"; a row with nothing more to say keeps "Earned".
  expect(view.getByTestId('milestone-first-weigh-in')).toHaveTextContent(/Earned · the start of your record$/);
  expect(view.getByTestId('milestone-first-workout')).toHaveTextContent(/Earned · the start of your record$/);
  expect(view.getByTestId('milestone-goal-reached')).toHaveTextContent(/Earned$/);
  expect(view.getByTestId('milestone-first-weigh-in')).not.toHaveTextContent(/Nov 30/);
  expect(view.getByTestId('milestone-streak-7').props.accessibilityLabel).toMatch(/Earned/);
  // S25 r25 MIL-2: an undated streak row says what it took, no guessed date.
  expect(view.getByTestId('milestone-streak-7')).toHaveTextContent(/Earned · 7 days in a row$/);
  expect(view.queryByText(/on or before/)).toBeNull();
  // One earned after the backfill keeps its own date, as recorded.
  expect(view.getByTestId('milestone-streak-14')).toHaveTextContent(/Recorded Dec 3, 2026/);
  expect(view.queryByTestId('milestones-backfill-note')).toBeNull();
});

// S25 r7 SET-8: an icon per EARNED row, hidden from the screen reader; still
// only earned rows — nothing locked, nothing "next".
it('each earned row carries its own icon, and only earned rows are drawn', async () => {
  mockParams = {};
  mockEarned = { 'first-weigh-in': new Date(2026, 9, 2), 'first-workout': new Date(2026, 9, 4), 'streak-7': new Date(2026, 9, 9) };
  const view = await render(<MilestonesScreen />);
  const well = (key: string) => view.getByTestId(`milestone-${key}-icon`, { includeHiddenElements: true });
  // The Ionicons stub below prints the glyph's name.
  expect(well('first-weigh-in')).toHaveTextContent('scale-outline');
  expect(well('first-workout')).toHaveTextContent('barbell-outline');
  expect(well('streak-7')).toHaveTextContent('flame-outline');
  expect(view.getByTestId('milestone-streak-7').props.accessibilityLabel).not.toMatch(/flame/i);
  expect(view.queryByTestId('milestone-streak-14')).toBeNull();
  expect(view.queryByTestId('milestone-streak-14-icon', { includeHiddenElements: true })).toBeNull();
});

it('every row is "Recorded" when each milestone has its own date', async () => {
  mockParams = {};
  mockEarned = { 'first-weigh-in': new Date(2026, 9, 2), 'streak-7': new Date(2026, 9, 9) };
  const view = await render(<MilestonesScreen />);
  expect(view.getByTestId('milestone-first-weigh-in')).toHaveTextContent(/Recorded Oct 2, 2026/);
  expect(view.queryByText(/on or before/)).toBeNull();
});

it('each earned row carries its own mark, and only earned rows exist (S25 r7 TL-11)', async () => {
  mockParams = {};
  mockEarned = { 'first-weigh-in': new Date(2026, 9, 2), 'streak-7': new Date(2026, 9, 9) };
  const view = await render(<MilestonesScreen />);
  expect(view.getByTestId('milestone-first-weigh-in-icon', { includeHiddenElements: true })).toBeTruthy();
  expect(view.getByTestId('milestone-streak-7-icon', { includeHiddenElements: true })).toBeTruthy();
  expect(view.queryByTestId('milestone-streak-14-icon', { includeHiddenElements: true })).toBeNull();
  // The mark is decoration: the row's spoken name is unchanged.
  expect(view.getByTestId('milestone-first-weigh-in').props.accessibilityLabel).toBe('First weigh-in, Recorded Oct 2, 2026');
});

// S25 r5: where the data holds the day it happened, a backfilled row shows it.
it('a backfilled row with a real date in the data shows that date; streaks stay undated (S25 r25 MIL-2: with what they took)', async () => {
  mockParams = {};
  mockEarned = { 'first-weigh-in': backfill, 'first-workout': backfill, 'streak-7': backfill };
  mockDates = { firstWeighInKey: '2026-10-02', firstWorkoutAt: new Date(2026, 9, 5, 18) };
  const view = await render(<MilestonesScreen />);
  expect(mockAsked).toEqual(['first-weigh-in', 'first-workout']);
  expect(view.getByTestId('milestone-first-weigh-in')).toHaveTextContent(/Earned Oct 2, 2026$/);
  expect(view.getByTestId('milestone-first-workout')).toHaveTextContent(/Earned Oct 5, 2026$/);
  expect(view.getByTestId('milestone-first-workout').props.accessibilityLabel).toBe('First workout finished, Earned Oct 5, 2026');
  expect(view.getByTestId('milestone-streak-7')).toHaveTextContent(/Earned · 7 days in a row$/);
});

it('a data date from before the account existed is not shown', async () => {
  mockParams = {};
  mockEarned = { 'first-weigh-in': backfill, 'streak-7': backfill };
  mockDates = { firstWeighInKey: '2019-03-03' };
  const view = await render(<MilestonesScreen />);
  expect(view.getByTestId('milestone-first-weigh-in')).toHaveTextContent(/Earned · the start of your record$/);
});

it('rows with their own recorded dates ask the data for nothing', async () => {
  mockParams = {};
  mockEarned = { 'first-weigh-in': new Date(2026, 9, 2), 'streak-7': new Date(2026, 9, 9) };
  await render(<MilestonesScreen />);
  expect(mockAsked).toEqual([]);
});

// S25 r6 TL-11: from Settings (no param) the screen still explains the streak
// Today last showed — the same screen from either door.
it('from Settings, the streak Today last computed', async () => {
  const { noteStreak } = jest.requireActual<typeof import('@/lib/known-streak')>('@/lib/known-streak');
  noteStreak(21);
  try {
    mockParams = {};
    mockEarned = { 'streak-7': backfill };
    const view = await render(<MilestonesScreen />);
    expect(view.getByTestId('milestones-streak')).toHaveTextContent(/21-day logging streak/);
    expect(view.getByText('What you have earned')).toBeTruthy();
    // A section heading, in Settings' style (S25 r18 MIL-1).
    expect(view.getByText('What you have earned').props.accessibilityRole).toBe('header');
  } finally {
    noteStreak(0);
  }
});

// S25 r27 (MIL-4): "First weigh-in — Earned · your first one" said "first"
// twice. The undated first-* subtitle names what it began instead, in every
// locale, and never repeats the title's "first".
it('the undated first-* subtitle does not repeat "first" in any locale', () => {
  const { en } = require('@/i18n/en');
  const { esPR } = require('@/i18n/es-PR');
  const { ptBR } = require('@/i18n/pt-BR');
  expect(en['milestones.earnedFirst']).toBe('Earned · the start of your record');
  for (const dict of [en, esPR, ptBR]) {
    expect(dict['milestones.earnedFirst']).not.toMatch(/first|primer|primeir/i);
    expect(dict['milestones.earnedFirst'].startsWith(dict['milestones.earnedUndated'])).toBe(true);
  }
});
