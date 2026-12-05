import React from 'react';
import { readFileSync } from 'fs';
import { join } from 'path';
import { fireEvent, renderWithProviders as render } from '@/test-utils';
import { RestNotifyPrompt } from '@/components/train/RestNotifyPrompt';
import { SetRowSheet } from '@/components/train/SetRowSheet';
import { elapsedText } from '@/components/train/train-summary';
import { en } from '@/i18n/en';
import type { WorkoutSet } from '@/lib/workout';

jest.mock('@/components/BottomSheet', () => {
  const actual = jest.requireActual('@/components/BottomSheet');
  return { ...actual, NATIVE_SHEETS: false, BottomSheet: (p: object) => actual.BottomSheet({ ...p, native: false }) };
});
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: null }) }));
jest.mock('@/lib/haptics', () => ({ tap: jest.fn(), success: jest.fn(), warning: jest.fn() }));

/**
 * S25 round 4, Train — the pieces with no screen suite of their own. The rest
 * fill after a relaunch (TR-5) is in `train.lock-screen-done-set` and
 * `train.rest-span`; the template preview (TR-2) in `train.review`; Finish's
 * choice (TR-4) in `train.finish-progression`; the starters (TR-3/10/11) in
 * `train.home-fix-h`; the ⋯ → Lift settings move (TR-9) in
 * `train.live-session-ux`; the past session (TR-13) in
 * `train.ux-home-progression`; e1RM (TR-7) in `train.rescore`.
 */

const t = (k: string, p?: Record<string, unknown>) => {
  let s = (en as Record<string, string>)[k];
  for (const [name, v] of Object.entries(p ?? {})) s = s.replace(`{${name}}`, String(v));
  return s;
};

describe('the rest-notification ask (TR-1)', () => {
  it('proceeds with "Continue", never the system\'s own "Allow", and keeps "Not now"', async () => {
    const onAllow = jest.fn();
    const onNotNow = jest.fn();
    const ui = await render(<RestNotifyPrompt onAllow={onAllow} onNotNow={onNotNow} />);
    expect(ui.getByTestId('rest-notify-allow')).toHaveTextContent('Yes');
    expect(ui.getByTestId('rest-notify-not-now')).toHaveTextContent('Not now');
    expect(ui.queryByText('Allow')).toBeNull();
    await fireEvent.press(ui.getByTestId('rest-notify-allow'));
    expect(onAllow).toHaveBeenCalled();
  });
});

describe('the RIR sheet preselects nothing (TR-12)', () => {
  it('a blank RIR opens with no chip picked, under the plain term', async () => {
    const ui = await render(
      <SetRowSheet visible set={{ kind: 'working' } as WorkoutSet} label="1" onClose={jest.fn()} onKind={jest.fn()} onRir={jest.fn()} onRemove={jest.fn()} />,
    );
    expect(ui.getByText('RIR — reps in reserve (optional)')).toBeTruthy();
    expect(ui.queryByText(/left in the tank/)).toBeNull();
    expect(ui.getByTestId('set-sheet-rir-none').props.accessibilityState).toEqual({ selected: false, checked: false });
    for (const v of [0, 1, 2, 3, 4, 5]) {
      expect(ui.getByTestId(`set-sheet-rir-${v}`).props.accessibilityState).toEqual({ selected: false, checked: false });
    }
  });

  it('a logged RIR is the one chip picked', async () => {
    const ui = await render(
      <SetRowSheet visible set={{ kind: 'working', rir: 2 } as WorkoutSet} label="1" onClose={jest.fn()} onKind={jest.fn()} onRir={jest.fn()} onRemove={jest.fn()} />,
    );
    expect(ui.getByTestId('set-sheet-rir-2').props.accessibilityState).toEqual({ selected: true, checked: true });
    expect(ui.getByTestId('set-sheet-rir-none').props.accessibilityState).toEqual({ selected: false, checked: false });
  });

  it('"No RIR" is the clear, last in the row — not a "Not tracking" setting first (S25 r7 TRN-4)', async () => {
    const ui = await render(
      <SetRowSheet visible set={{ kind: 'working', rir: 2 } as WorkoutSet} label="1" onClose={jest.fn()} onKind={jest.fn()} onRir={jest.fn()} onRemove={jest.fn()} />,
    );
    const ids = ui.getAllByRole('radio').map((n) => n.props.testID);
    expect(ids.at(-1)).toBe('set-sheet-rir-none');
    expect(ids[0]).toBe('set-sheet-rir-0');
    expect(ui.getByTestId('set-sheet-rir-none')).toHaveTextContent('Skip');
    // Two even rows, 4 + 3 (S25 r18): every chip grows from the same basis.
    const { StyleSheet } = require('react-native');
    for (const id of ['set-sheet-rir-0', 'set-sheet-rir-5', 'set-sheet-rir-none']) {
      expect(StyleSheet.flatten(ui.getByTestId(id).props.style)).toMatchObject({ flexBasis: '22%', flexGrow: 1 });
    }
  });
});

describe('the workout pill says a duration, not a clock (TR-14)', () => {
  it('"55 s", then whole minutes, then hours', () => {
    expect(elapsedText(55.4, t as never)).toBe('55 s');
    expect(elapsedText(12 * 60 + 40, t as never)).toBe('12 min');
    expect(elapsedText(65 * 60, t as never)).toBe('1 h 5 min');
  });
});

describe('the Train glossary opens at full height (TR-15)', () => {
  it('passes one full-height detent; the shared glossary opens full too (S25 r11 TB-8)', () => {
    const src = readFileSync(join(__dirname, '../components/TrainGlossary.tsx'), 'utf8');
    expect(src).toMatch(/const FULL_HEIGHT = \[1\];/);
    expect(src).toMatch(/detents=\{FULL_HEIGHT\}/);
    const shared = readFileSync(join(__dirname, '../components/Glossary.tsx'), 'utf8');
    expect(shared).toMatch(/const FULL_HEIGHT = \[1\];/);
    expect(shared).toMatch(/detents = FULL_HEIGHT/);
  });
});
