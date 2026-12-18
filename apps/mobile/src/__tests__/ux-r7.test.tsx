/**
 * UX review round 7 (2026-12-18): the High and Medium findings fixed together.
 * Each block names the finding it pins. The Cloud export screen has its own
 * file (`settings-cloud-export.test.tsx`); the raised load's expected reps are
 * core's (`train-plan.test.ts`).
 */
import React, { act } from 'react';
import * as RN from 'react-native';
import { fireEvent, renderHook, renderWithProviders as render } from '@/test-utils';

jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: null }) }));
jest.mock('expo-camera', () => ({
  useCameraPermissions: () => [{ granted: true, canAskAgain: true, status: 'granted' }, jest.fn()],
  CameraView: () => null,
}));
jest.mock('@/lib/barcode', () => ({ lookupProduct: jest.fn() }));
const mockSetStyle = jest.fn();
jest.mock('expo-status-bar', () => ({ StatusBar: () => null, setStatusBarStyle: (s: string) => mockSetStyle(s) }));
jest.mock('@/components/BottomSheet', () => {
  const actual = jest.requireActual('@/components/BottomSheet');
  return { ...actual, NATIVE_SHEETS: false, BottomSheet: (p: object) => actual.BottomSheet({ ...p, native: false }) };
});

import { normalizeCloudExportSettings, type CloudExportSettings } from '@macrolog/core';
import { BarcodeScanner } from '@/components/BarcodeScanner';
import { headerTitleSize } from '@/components/DetailHeader';
import { shortServingLabel } from '@/components/FoodHitText';
import { MeasuredReadyCard } from '@/components/RetentionCards';
import { FinishSheet } from '@/components/train/FinishSheet';
import { templateExerciseSummary } from '@/components/train/template-draft';
import { LOCALE_DEFS, type Locale } from '@/i18n/registry';
import { nextExport, timeFromDate, timeWindow, wallClockDate } from '@/lib/cloud-export-schedule';
import { portionName } from '@/lib/portion-words';
import { REAPPLY_MS, useStatusBarStyle } from '@/lib/status-bar';
import type { WorkoutSession } from '@/lib/workout';

async function setFontScale(fontScale: number) {
  const window = { width: 390, height: 844, scale: 3, fontScale };
  await act(async () => {
    RN.Dimensions.set({ window, screen: window });
  });
}
afterAll(() => setFontScale(2));
const flat = (style: unknown) => RN.StyleSheet.flatten(style as never) as Record<string, unknown>;
const nb = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ');
const dict = (l: Locale) => LOCALE_DEFS[l].dict as Record<string, string>;
const LOCALES: Locale[] = ['en', 'es-PR', 'pt-BR'];

describe('t-today-A-2-5-3-1: the meal chip is spoken with the words it shows', () => {
  it.each(LOCALES)('%s', (l) => {
    for (const key of ['today.copySlotRow', 'today.copySlotRowSlot']) {
      const visible = dict(l)[key];
      const start = visible.slice(0, visible.indexOf('·')).trim();
      expect(dict(l)[`${key}A11y`].startsWith(start)).toBe(true);
    }
  });
});

describe('walk-es-pr-search-X-ignia-03-1: portion words in the app language', () => {
  it('translates the common portions, with number, size and cut', () => {
    expect(portionName('1 cup', 'es-PR')).toBe('1 taza');
    expect(portionName('2 slices', 'es-PR')).toBe('2 rebanadas');
    expect(portionName('1 tbsp', 'es-PR')).toBe('1 cucharada');
    expect(portionName('1 medium slice', 'es-PR')).toBe('1 rebanada mediana');
    expect(portionName('1 large', 'es-PR')).toBe('1 unidad grande');
    expect(portionName('1 cup, diced', 'es-PR')).toBe('1 taza, en cubos');
    expect(portionName('1 cup, nfs', 'pt-BR')).toBe('1 xícara');
    expect(portionName('0.5 cup', 'pt-BR')).toBe('0,5 xícara');
    expect(portionName('2 pieces', 'pt-BR')).toBe('2 pedaços');
  });
  it('says nothing it cannot translate, and leaves English alone', () => {
    expect(portionName('4 oz crumbled', 'es-PR')).toBeNull();
    expect(portionName('1 cubic inch', 'es-PR')).toBeNull();
    expect(portionName('1 cup, shelled', 'pt-BR')).toBeNull();
    expect(portionName('4 oz crumbled', 'en')).toBe('4 oz crumbled');
  });
  it('a result row shows the weight for a portion with no translation', () => {
    const row = (label: string, grams: number, l: Locale, s: 'us' | 'metric') => nb(shortServingLabel({ label, grams }, l, s));
    expect(row('1 cup (167 g)', 167, 'es-PR', 'us')).toBe('1 taza (5.9 oz)');
    expect(row('1 cup (167 g)', 167, 'pt-BR', 'metric')).toBe('1 xícara (167 g)');
    expect(row('4 oz crumbled (113 g)', 113, 'es-PR', 'us')).toBe('4 oz (113 g)');
    expect(row('4 oz crumbled (113 g)', 113, 'pt-BR', 'metric')).toBe('113 g');
  });
});

describe('r2-preview-W-TERM-1: the preview counts an L/R lift in rounds, as the editor does', () => {
  const t = ((k: string, v: Record<string, unknown> = {}) => (dict('en')[k] ?? k).replace(/\{(\w+)\}/g, (_, n: string) => String(v[n]))) as never;
  it('reads the side labels', () => {
    const side = (label: string, group: number) => [{ kind: 'activation' as const, group, label }, { kind: 'mini' as const, group }];
    const ex = { plannedSets: [...side('L', 1), ...side('R', 2), ...side('L', 3), ...side('R', 4)] };
    expect(templateExerciseSummary(ex, [], t, 'en', 'us', 'lb')).toBe('2 rounds × L+R');
  });
});

describe('cloud export: when the next file comes (U-WALK-4-1)', () => {
  const settings = (over: Partial<CloudExportSettings> = {}): CloudExportSettings => ({
    ...normalizeCloudExportSettings({}, 'America/Puerto_Rico'), enabled: true, localTime: '21:00', timeZone: 'America/Puerto_Rico', ...over,
  });
  const at = (iso: string) => new Date(iso);
  it('today at the chosen hour while it is still ahead', () => {
    const next = nextExport(at('2026-12-18T16:00:00Z'), settings(), { connected: true });
    expect(next).toEqual({ soon: false, at: at('2026-12-19T01:00:00Z') });
  });
  it('tomorrow once today is saved; nothing when off', () => {
    const now = at('2026-12-19T02:00:00Z');
    expect(nextExport(now, settings(), { connected: true, lastSuccessAt: Date.parse('2026-12-19T01:05:00Z') })?.at).toEqual(at('2026-12-20T01:00:00Z'));
    expect(nextExport(now, settings({ enabled: false }), { connected: true })).toBeNull();
  });
  it('the picker and the stored HH:MM are the same wall clock', () => {
    expect(timeFromDate(wallClockDate('04:05'))).toBe('04:05');
    expect(timeFromDate(timeWindow('23:30').to)).toBe('00:30');
  });
});

describe('c-off-P-AND-05-1: the Android title fits at large text', () => {
  it('shrinks only what would be cut, and leaves iOS and the default size alone', () => {
    const size = headerTitleSize('Your data & account', 360, 2, 'android')!;
    expect(size).toBeGreaterThan(0);
    expect(size * 2).toBeLessThan(44);
    expect(headerTitleSize('Your data & account', 360, 2, 'ios')).toBeUndefined();
    expect(headerTitleSize('Your data & account', 360, 1, 'android')).toBeUndefined();
  });
});

describe('t-today-P-AND-01-1: the status bar keeps Ignia\'s style', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
  it('says it again after the night mode switch and on return to the foreground', async () => {
    const listeners: ((s: string) => void)[] = [];
    const spy = jest.spyOn(RN.AppState, 'addEventListener').mockImplementation(((_: string, cb: (s: string) => void) => {
      listeners.push(cb);
      return { remove: jest.fn() };
    }) as never);
    mockSetStyle.mockClear();
    const hook = await renderHook(() => useStatusBarStyle('light', 'dark'));
    await act(async () => jest.advanceTimersByTime(REAPPLY_MS[1]));
    expect(mockSetStyle.mock.calls).toEqual([['light'], ['light']]);
    await act(async () => listeners.forEach((l) => l('background')));
    expect(mockSetStyle).toHaveBeenCalledTimes(2);
    await act(async () => listeners.forEach((l) => l('active')));
    expect(mockSetStyle).toHaveBeenCalledTimes(3);
    await hook.unmount();
    spy.mockRestore();
  });
});

describe('s-barcode-P-IOS-01-1: the ways out stay on screen at large text', () => {
  const scanner = () => <BarcodeScanner visible onClose={jest.fn()} onPick={jest.fn()} onDenied={jest.fn()} />;
  const inScroll = (ui: Awaited<ReturnType<typeof render>>) => {
    let node = ui.getByTestId('barcode-cancel').parent;
    while (node) {
      if (node.props.testID === 'barcode-overlay') return true;
      node = node.parent;
    }
    return false;
  };
  it('AX5: pinned under the scroll, until a number is being typed; clear of the clock', async () => {
    await setFontScale(3.571);
    const ui = await render(scanner());
    expect(inScroll(ui)).toBe(false);
    expect(flat(ui.getByTestId('barcode-screen').props.style)).toMatchObject({ paddingTop: 47, paddingBottom: 34 });
    await fireEvent.press(ui.getByTestId('barcode-type'));
    expect(inScroll(ui)).toBe(true);
  });
  it('the default size is as it was', async () => {
    await setFontScale(1);
    expect(inScroll(await render(scanner()))).toBe(true);
  });
});

describe('t-today-P-IOS-01-1: a retention card at accessibility sizes', () => {
  const card = () => <MeasuredReadyCard kcal={2400} userTarget={false} onOpenTargets={jest.fn()} onDismiss={jest.fn()} />;
  it('close above a full-width title, text capped', async () => {
    await setFontScale(3.1);
    const ui = await render(card());
    expect(flat(ui.getByTestId('measured-ready-dismiss').props.style).alignSelf).toBe('flex-end');
    expect(flat(ui.getByTestId('measured-ready-dismiss').parent!.props.style).flexDirection).toBe('column-reverse');
    expect(ui.getByTestId('measured-ready-kcal').props.maxFontSizeMultiplier).toBe(1.6);
  });
  it('beside it at the default size', async () => {
    await setFontScale(1);
    const ui = await render(card());
    expect(flat(ui.getByTestId('measured-ready-dismiss').parent!.props.style).flexDirection).toBe('row');
  });
});

describe('walk-lifter-android-U-WALK-2-1: Finish says the next weights are below', () => {
  const set = (weight: number, reps: number) => ({ kind: 'working' as const, weight, reps, done: true });
  const lift = { exerciseId: 'bench', name: 'Bench', logStyle: 'weight-reps', cues: [], sets: [set(100, 8), set(100, 8)], progression: { targetReps: 8 } };
  const past = { id: 'p', status: 'completed', date: new Date(2026, 11, 1), exercises: [lift] } as unknown as WorkoutSession;
  const live = { id: 'live', status: 'active', date: new Date(Date.now() - 50 * 60_000), exercises: [lift] } as unknown as WorkoutSession;
  const layout = (y: number, height: number) => ({ nativeEvent: { layout: { x: 0, y, width: 350, height } } });

  it('a line over the button while they are under the fold, gone once scrolled to', async () => {
    await setFontScale(1);
    const call = { exerciseId: 'bench', name: 'Bench', logged: 2, planned: 2, today: 100, rec: { action: 'add-load', load: 105, currentLoad: 100, last: [], assisted: false, approximate: false, warnings: [], reason: { kind: 'increase', reps: 8, max: 8, nextLoad: 105, jumpPct: 0.05 } } };
    const ui = await render(
      <FinishSheet visible session={live} recentSessions={[past]} invalid={[]} calls={[call] as never} onFinish={jest.fn()} onClose={jest.fn()} />,
    );
    expect(ui.queryByTestId('finish-more-calls')).toBeNull();
    await fireEvent(ui.getByTestId('finish-calls'), 'layout', layout(260, 200));
    await fireEvent(ui.getByTestId('finish-scroll'), 'layout', layout(0, 270));
    expect(ui.getByTestId('finish-more-calls', { includeHiddenElements: true })).toHaveTextContent(/Next.weights/);
    await fireEvent.scroll(ui.getByTestId('finish-scroll'), { nativeEvent: { contentOffset: { x: 0, y: 190 } } });
    expect(ui.queryByTestId('finish-more-calls', { includeHiddenElements: true })).toBeNull();
  });
});
