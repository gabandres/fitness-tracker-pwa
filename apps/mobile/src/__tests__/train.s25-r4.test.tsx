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
    // No "Skip" chip since S25 r21 TRN-40: Done with nothing picked is the skip.
    expect(ui.queryByTestId('set-sheet-rir-none')).toBeNull();
    expect(ui.queryByTestId('set-sheet-rir-clear-hint')).toBeNull();
    for (const v of [0, 1, 2, 3, 4, 5]) {
      expect(ui.getByTestId(`set-sheet-rir-${v}`).props.accessibilityState).toEqual({ selected: false, checked: false });
    }
  });

  it('a logged RIR is the one chip picked', async () => {
    const ui = await render(
      <SetRowSheet visible set={{ kind: 'working', rir: 2 } as WorkoutSet} label="1" onClose={jest.fn()} onKind={jest.fn()} onRir={jest.fn()} onRemove={jest.fn()} />,
    );
    expect(ui.getByTestId('set-sheet-rir-2').props.accessibilityState).toEqual({ selected: true, checked: true });
    expect(ui.getByTestId('set-sheet-rir-clear-hint')).toHaveTextContent('Tap the picked one again to clear it.');
  });

  // S25 r21 TRN-40: "Skip" and Done both closed the sheet with no value. The
  // Skip chip is gone; tapping the picked chip again clears it.
  it('six even chips, and a second tap on the picked one clears it (S25 r21 TRN-40)', async () => {
    const onRir = jest.fn();
    const ui = await render(
      <SetRowSheet visible set={{ kind: 'working', rir: 2 } as WorkoutSet} label="1" onClose={jest.fn()} onKind={jest.fn()} onRir={onRir} onRemove={jest.fn()} />,
    );
    const ids = ui.getAllByRole('radio').map((n) => n.props.testID);
    expect(ids.slice(0, 6)).toEqual([0, 1, 2, 3, 4, 5].map((v) => `set-sheet-rir-${v}`));
    const { StyleSheet } = require('react-native');
    for (const id of ['set-sheet-rir-0', 'set-sheet-rir-5']) {
      expect(StyleSheet.flatten(ui.getByTestId(id).props.style)).toMatchObject({ flexBasis: '30%', flexGrow: 1 });
    }
    await fireEvent.press(ui.getByTestId('set-sheet-rir-2'));
    expect(onRir).toHaveBeenLastCalledWith(undefined);
    await fireEvent.press(ui.getByTestId('set-sheet-rir-3'));
    expect(onRir).toHaveBeenLastCalledWith(3);
  });

  // S25 r24 TRN-47: six equal chips gave a first-timer no anchor. Last time's
  // answer is outlined and named, still not picked.
  it('outlines and names last time\'s RIR, without picking it', async () => {
    const { StyleSheet } = require('react-native');
    const onRir = jest.fn();
    const ui = await render(
      <SetRowSheet visible set={{ kind: 'working' } as WorkoutSet} lastRir={2} label="1" onClose={jest.fn()} onKind={jest.fn()} onRir={onRir} onRemove={jest.fn()} />,
    );
    expect(ui.getByTestId('set-sheet-rir-last')).toHaveTextContent('Last time: 2 left.');
    const last = ui.getByTestId('set-sheet-rir-2');
    expect(last.props.accessibilityState).toEqual({ selected: false, checked: false });
    // Dashed, a hint and not a pick (S25 r25 TRN-51): a solid 2-pt ink border
    // read as a selection.
    expect(StyleSheet.flatten(last.props.style)).toMatchObject({ borderWidth: 1.5, borderStyle: 'dashed' });
    expect(StyleSheet.flatten(ui.getByTestId('set-sheet-rir-3').props.style).borderWidth).toBe(1);
    expect(StyleSheet.flatten(ui.getByTestId('set-sheet-rir-3').props.style).borderStyle).toBeUndefined();
    expect(onRir).not.toHaveBeenCalled();
  });

  it('once a RIR is logged, the hint and outline step aside', async () => {
    const { StyleSheet } = require('react-native');
    const ui = await render(
      <SetRowSheet visible set={{ kind: 'working', rir: 3 } as WorkoutSet} lastRir={2} label="1" onClose={jest.fn()} onKind={jest.fn()} onRir={jest.fn()} onRemove={jest.fn()} />,
    );
    expect(ui.queryByTestId('set-sheet-rir-last')).toBeNull();
    expect(StyleSheet.flatten(ui.getByTestId('set-sheet-rir-2').props.style).borderWidth).toBe(1);
  });
});

// S25 r24 TRN-49: the exercise sheet's "Merge" row carries a chevron, like
// "Rename or change muscles"; an ellipsis as well was two conventions at once.
describe('the merge row has one "more" cue (TRN-49)', () => {
  it('no ellipsis on the chevron row, in any locale', () => {
    const { esPR } = require('@/i18n/es-PR');
    const { ptBR } = require('@/i18n/pt-BR');
    for (const dict of [en, esPR, ptBR]) expect(dict['train.mergeWith']).not.toMatch(/(…|\.\.\.)$/);
    const src = readFileSync(join(__dirname, '..', 'components/train/ExerciseDetailSheet.tsx'), 'utf8');
    const row = src.slice(src.indexOf("t('train.mergeWith')"), src.indexOf("t('train.mergeWith')") + 400);
    expect(row).toMatch(/chevron-forward/);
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
