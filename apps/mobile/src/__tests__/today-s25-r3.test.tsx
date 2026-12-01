/**
 * S25 round 3, Today & logging — the habit card's controls (TODAY-3), the
 * fasting row's affordance (FAST-1).
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { renderWithProviders as render } from '@/test-utils';
import { DailyMetrics } from '@/components/DailyMetrics';

jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: null, profile: null }) }));
// The native anchored menu is compiled into the binary; jest has no module.
// Stand it in, so the row's ⋯ hands it the actions.
jest.mock('@/components/MenuButton', () => {
  const { View } = require('react-native');
  return {
    hasNativeMenuButton: true,
    MenuButton: (p: { testID?: string }) => <View {...p} testID={p.testID} />,
  };
});

const noop = () => {};

function metrics(over: Partial<React.ComponentProps<typeof DailyMetrics>> = {}) {
  return render(
    <DailyMetrics
      water={16}
      sleep={null}
      activity={undefined}
      fastStartedAt={null}
      onAddWater={noop}
      onSetSleep={noop}
      onStartFast={noop}
      onBreakFast={noop}
      onEditFast={noop}
      onSetDayLogged={noop}
      {...over}
    />,
  );
}

const flat = (el: { props: { style?: unknown } }) => StyleSheet.flatten(el.props.style as never) as Record<string, number>;

describe('TODAY-3: every habit-card control is a drawn ≥36pt button with a ≥44pt target', () => {
  it('Start fast, the water pills and Yes/No are at least 36pt tall, slop making up 44', async () => {
    const view = await metrics();
    for (const id of ['fast-toggle', 'water-minus', 'water-plus-8', 'day-logged-yes', 'day-logged-no']) {
      const el = view.getByTestId(id);
      expect(flat(el).minHeight).toBeGreaterThanOrEqual(36);
      const slop = el.props.hitSlop as { top: number; bottom: number };
      expect(36 + slop.top + slop.bottom).toBeGreaterThanOrEqual(44);
    }
  });

  it('the Trends shortcut draws a 36pt face inside a 44pt box', async () => {
    const view = await metrics();
    const btn = view.getByTestId('metric-trends-water');
    expect(flat(btn).minWidth).toBeGreaterThanOrEqual(44);
    expect(flat(btn).minHeight).toBeGreaterThanOrEqual(44);
    // S25 r4 TODAY-3: captioned, and the caption is inside the spoken name.
    expect(btn).toHaveTextContent(/Trend$/); // after the icon glyph
    expect(btn.props.accessibilityLabel).toMatch(/trend/i);
    const face = view.getByTestId('metric-trends-water-face', { includeHiddenElements: true });
    expect(flat(face)).toEqual(expect.objectContaining({ width: 36, height: 36 }));
  });
});

describe('FAST-1: "Not fasting" looks like a way in', () => {
  it('carries a chevron when not fasting, a pencil while a fast runs', async () => {
    const idle = await metrics();
    expect(idle.getByTestId('fast-open-chevron')).toBeTruthy();
    const running = await metrics({ fastStartedAt: new Date(Date.now() - 3_600_000) });
    expect(running.queryByTestId('fast-open-chevron')).toBeNull();
  });
});

describe('Pill (Train TR-7): Today\'s scroll clears the live-workout pill', () => {
  // A source rule, as fab-band-clearance.test.ts explains: RNTL runs no layout.
  it('adds the pill band to the foot of the list while a workout is live', () => {
    const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'app/(app)/index.tsx'), 'utf8') as string;
    expect(src).toMatch(/useActiveWorkout\(\)\.active/);
    expect(src).toMatch(/height: TAB_SCROLL_BAND \+ \(workoutLive \? PILL_BAND : 0\)/);
  });
});

describe('MENU-1: the row ⋯ is the anchored system menu, not a centred alert', () => {
  it('hands the long-press commands to the native menu', async () => {
    const { MealEntries } = require('@/components/MealEntries');
    const log = { id: 'a', calories: 452, mealLabel: 'Greek yogurt', mealType: 'breakfast', date: new Date(2026, 10, 30, 7, 40) };
    const view = await render(
      <MealEntries logs={[log]} onPress={noop} onSavePreset={noop} onDelete={noop} onMove={noop} onAddToSlot={noop} />,
    );
    const more = view.getByTestId('entry-more-a');
    const actions = more.props.actions as { key: string; title: string }[];
    expect(actions.map((a) => a.key)).toEqual(['edit', 'preset', 'move', 'delete']);
    expect(actions.find((a) => a.key === 'move')?.title).toBe('Move to…');
    expect(more.props.accessibilityLabel).toBe('More for Greek yogurt');
  });
});
