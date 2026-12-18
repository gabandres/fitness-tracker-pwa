/**
 * Two more of Today's retention cards (2026-12-18): the one-time "your
 * maintenance is measured" moment and the Monday review of last week — their
 * pure gates, their place in the one-Nudge queue, their per-device memory,
 * their copy rules, what renders, and the review's data hook over the REAL
 * ledger on the in-memory Firestore (a date window, not the row window).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import React from 'react';
import { act, fireEvent, renderHook, renderWithProviders as render } from '@/test-utils';

jest.mock('firebase/firestore', () => require('@/test-support/memory-firestore').firestoreModule);
jest.mock('@/lib/firebase', () => ({ db: {}, auth: {} }));
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: null }) }));
const mockUpdate = { value: false };
jest.mock('@/components/UpdateBanner', () => ({ useUpdateVisible: () => mockUpdate.value }));

import { Timestamp } from 'firebase/firestore';
import { memory } from '@/test-support/memory-firestore';
import { MIDNIGHT, type WeeklyReview } from '@macrolog/core';
import { useTodayNudge } from '@/hooks/useTodayNudge';
import { useWeeklyReview } from '@/hooks/useWeeklyReview';
import { resetFirstMeasuredDayCache, useFirstMeasuredDay } from '@/hooks/useFirstMeasuredDay';
import { MeasuredReadyCard, WeeklyReviewCard } from '@/components/RetentionCards';
import {
  answeredDayKey,
  measuredReadyKey,
  useMeasuredReadyMemory,
  useWeeklyReviewMemory,
  weeklyReviewKey,
} from '@/lib/retention-cards';
import {
  MEASURED_READY_DAYS,
  wantsMeasuredReady,
  wantsWeeklyReview,
  weeklyReviewOpen,
} from '@/lib/today-gate';
import { withDerivedMilestones } from '@/lib/milestone-dates';
import { en } from '@/i18n/en';
import { LOCALES, LOCALE_DEFS } from '@/i18n/registry';

beforeEach(async () => {
  await AsyncStorage.clear();
  memory.reset();
  resetFirstMeasuredDayCache();
  mockUpdate.value = false;
});

describe('wantsMeasuredReady', () => {
  const base = { isToday: true, measured: true, daysAgo: 0, done: false };
  it('in the week after the first measured day', () => {
    expect(wantsMeasuredReady(base)).toBe(true);
    expect(wantsMeasuredReady({ ...base, daysAgo: MEASURED_READY_DAYS })).toBe(true);
  });
  it('not for an older measurement — an account measured before this shipped', () => {
    expect(wantsMeasuredReady({ ...base, daysAgo: MEASURED_READY_DAYS + 1 })).toBe(false);
  });
  it('not before measured, not once closed, and unknown never shows', () => {
    expect(wantsMeasuredReady({ ...base, measured: false })).toBe(false);
    expect(wantsMeasuredReady({ ...base, done: true })).toBe(false);
    expect(wantsMeasuredReady({ ...base, done: null })).toBe(false);
    expect(wantsMeasuredReady({ ...base, daysAgo: null })).toBe(false);
    expect(wantsMeasuredReady({ ...base, daysAgo: -1 })).toBe(false);
  });
});

describe('weeklyReviewOpen / wantsWeeklyReview', () => {
  const base = { isToday: true, dayOfWeek: 0, weekFrom: '2026-12-14', reviewedWeek: null, missedDays: 0 };
  it('Monday and Tuesday only', () => {
    expect(weeklyReviewOpen(base)).toBe(true);
    expect(weeklyReviewOpen({ ...base, dayOfWeek: 1 })).toBe(true);
    expect(weeklyReviewOpen({ ...base, dayOfWeek: 2 })).toBe(false);
    expect(weeklyReviewOpen({ ...base, dayOfWeek: 6 })).toBe(false);
  });
  it('once per week: closed for this week stays closed; last week’s close does not count', () => {
    expect(weeklyReviewOpen({ ...base, reviewedWeek: '2026-12-14' })).toBe(false);
    expect(weeklyReviewOpen({ ...base, reviewedWeek: '2026-12-07' })).toBe(true);
    expect(weeklyReviewOpen({ ...base, reviewedWeek: undefined })).toBe(false);
  });
  it('never for a lapser — welcome back owns that open', () => {
    expect(weeklyReviewOpen({ ...base, missedDays: 3 })).toBe(false);
    expect(weeklyReviewOpen({ ...base, missedDays: 2 })).toBe(true);
    expect(weeklyReviewOpen({ ...base, missedDays: null })).toBe(true);
  });
  it('no card for a week with nothing logged', () => {
    expect(wantsWeeklyReview({ ...base, daysLogged: 0 })).toBe(false);
    expect(wantsWeeklyReview({ ...base, daysLogged: 1 })).toBe(true);
  });
});

describe('one Nudge at a time: welcome back > measured ready > recalibration > weekly review > tour > reminders > widget', () => {
  async function nudge(a: { recal?: boolean; reminder?: boolean; tour?: boolean; welcome?: boolean; widget?: boolean; measured?: boolean; review?: boolean }) {
    const { result } = await renderHook(() =>
      useTodayNudge(!!a.recal, false, !!a.reminder, !!a.tour, !!a.welcome, !!a.widget, !!a.measured, !!a.review),
    );
    return result.current;
  }
  it('holds the documented order', async () => {
    expect(await nudge({ welcome: true, measured: true, review: true })).toBe('welcomeBack');
    expect(await nudge({ measured: true, recal: true, review: true })).toBe('measuredReady');
    expect(await nudge({ recal: true, review: true })).toBe('recalibration');
    expect(await nudge({ review: true, tour: true, reminder: true, widget: true })).toBe('weeklyReview');
    expect(await nudge({ tour: true, widget: true })).toBe('tour');
  });
  it('both sit under the update banner', async () => {
    mockUpdate.value = true;
    expect(await nudge({ measured: true, review: true })).toBe('update');
  });
});

describe('per-device memory', () => {
  it('measured ready: closed for good, and counts as today’s answer', async () => {
    const hook = await renderHook(() => useMeasuredReadyMemory('u1', '2026-12-21'));
    await act(async () => {});
    expect(hook.result.current.done).toBe(false);
    await act(async () => {
      hook.result.current.close();
    });
    expect(hook.result.current.done).toBe(true);
    expect(await AsyncStorage.getItem(measuredReadyKey('u1'))).toBe('1');
    expect(await AsyncStorage.getItem(answeredDayKey('u1'))).toBe('2026-12-21');
  });
  it('measured ready: retiring an old measurement stores it, but answers nothing', async () => {
    const hook = await renderHook(() => useMeasuredReadyMemory('u1', '2026-12-21'));
    await act(async () => {});
    await act(async () => {
      hook.result.current.retire();
    });
    expect(hook.result.current.done).toBe(true);
    expect(await AsyncStorage.getItem(answeredDayKey('u1'))).toBeNull();
  });
  it('weekly review: remembers the week it was closed for', async () => {
    const hook = await renderHook(() => useWeeklyReviewMemory('u1', '2026-12-21'));
    await act(async () => {});
    expect(hook.result.current.reviewedWeek).toBeNull();
    await act(async () => {
      hook.result.current.dismiss('2026-12-14');
    });
    expect(hook.result.current.reviewedWeek).toBe('2026-12-14');
    expect(await AsyncStorage.getItem(weeklyReviewKey('u1'))).toBe('2026-12-14');
  });
});

describe('MeasuredReadyCard', () => {
  it('names the number, says the target follows it, and that steps are not part of it', async () => {
    const onOpen = jest.fn();
    const onDismiss = jest.fn();
    const ui = await render(<MeasuredReadyCard kcal={2412.4} userTarget={false} onOpenTargets={onOpen} onDismiss={onDismiss} />);
    // The unit rides with its number (a no-break space from the i18n layer).
    expect(ui.getByTestId('measured-ready-kcal').props.children).toMatch(/^About 2,412[\s\u00a0]kcal a day, from your own logs and weigh-ins\.$/);
    expect(ui.getByText(en['measuredReady.auto'])).toBeTruthy();
    await fireEvent.press(ui.getByTestId('measured-ready-open'));
    expect(onOpen).toHaveBeenCalledTimes(1);
    await fireEvent.press(ui.getByTestId('measured-ready-dismiss'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(ui.getByTestId('measured-ready-dismiss').props.accessibilityLabel).toBe(en['common.dismiss']);
  });
  it('a target the user set stays theirs, and the card says so', async () => {
    const ui = await render(<MeasuredReadyCard kcal={2400} userTarget onOpenTargets={() => {}} onDismiss={() => {}} />);
    expect(ui.getByText(en['measuredReady.user'])).toBeTruthy();
    expect(ui.queryByText(en['measuredReady.auto'])).toBeNull();
  });
});

describe('WeeklyReviewCard', () => {
  const review: WeeklyReview = {
    from: '2026-12-14',
    to: '2026-12-20',
    daysLogged: 5,
    proteinDays: 3,
    weight: { lbPerWeek: -1.1, direction: 'down', readings: 4 },
    workouts: 2,
  };
  it('reads the week back line by line, as one block for a screen reader', async () => {
    const ui = await render(<WeeklyReviewCard review={review} unitSystem="us" onDismiss={() => {}} />);
    const lines = [0, 1, 2, 3].map((i) => ui.getByTestId(`weekly-review-line-${i}`).props.children);
    expect(lines).toEqual([
      '5 of 7 days logged',
      'Protein target reached on 3 days',
      'Weight trend: losing 1.1\u00a0lb a week',
      '2 workouts finished',
    ]);
    const label = ui.getByTestId('weekly-review-summary').props.accessibilityLabel as string;
    expect(label).toContain('5 of 7 days logged');
    expect(label).toContain('2 workouts finished');
  });
  it('leaves out a line with nothing to say — never a zero for a miss', async () => {
    const ui = await render(
      <WeeklyReviewCard review={{ ...review, proteinDays: 0, weight: null, workouts: 0 }} unitSystem="us" onDismiss={() => {}} />,
    );
    expect(ui.getByTestId('weekly-review-line-0').props.children).toBe('5 of 7 days logged');
    expect(ui.queryByTestId('weekly-review-line-1')).toBeNull();
  });
  it('states weight in the user’s unit', async () => {
    const ui = await render(<WeeklyReviewCard review={{ ...review, proteinDays: null, workouts: 0 }} unitSystem="metric" onDismiss={() => {}} />);
    expect(ui.getByTestId('weekly-review-line-1').props.children).toBe('Weight trend: losing 0.5\u00a0kg a week');
  });
  it('one tap closes it', async () => {
    const onDismiss = jest.fn();
    const ui = await render(<WeeklyReviewCard review={review} unitSystem="us" onDismiss={onDismiss} />);
    await fireEvent.press(ui.getByTestId('weekly-review-dismiss'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});

describe('the copy is a record, in every locale', () => {
  // Lever 9's rule and the milestone copy's (`milestones-copy.test.ts`): no
  // streak, nothing to go, nothing about a miss.
  const BANNED: Record<string, RegExp> = {
    en: /\b(next|remaining|until|to go|left to|keep it up|almost|so close|streak|missed|don't break|only)\b/i,
    'es-PR': /\b(próximo|próxima|siguiente|faltan?|restante|quedan?|sigue así|casi|racha|perdiste|no pierdas|solo)\b/i,
    'pt-BR': /\b(próximo|próxima|faltam?|restante|continue assim|quase|sequência|perdeu|não perca|só)\b/i,
  };
  it.each(LOCALES)('%s', (locale) => {
    const dict = LOCALE_DEFS[locale as keyof typeof LOCALE_DEFS].dict as Record<string, string>;
    const keys = Object.keys(en).filter((k) => k.startsWith('weeklyReview.') || k.startsWith('measuredReady.'));
    expect(keys.length).toBeGreaterThan(10);
    for (const k of keys) expect(dict[k]).toBeTruthy();
    const offenders = keys.filter((k) => BANNED[locale].test(dict[k])).map((k) => `${k}: ${dict[k]}`);
    expect(offenders).toEqual([]);
  });
});

describe('first-measured, derived from the target history', () => {
  const ts = (d: Date) => Timestamp.fromDate(d);
  const record = (date: string, maintenanceSource: string) => ({
    date,
    kcalTarget: 2000,
    kcalSource: 'auto',
    proteinTarget: 150,
    proteinSource: 'auto',
    maintenanceSource,
    recordedBy: 'app',
    recordedAt: ts(new Date(2026, 11, 1)),
    updatedAt: ts(new Date(2026, 11, 1)),
  });

  it('is the earliest measured record (one read), or null before any', async () => {
    memory.seed('users/u1/dailyTargets/2026-12-10', record('2026-12-10', 'formula'));
    const none = await renderHook(() => useFirstMeasuredDay('u1'));
    await act(async () => {});
    expect(none.result.current).toBeNull();

    memory.seed('users/u1/dailyTargets/2026-12-12', record('2026-12-12', 'measured'));
    memory.seed('users/u1/dailyTargets/2026-12-15', record('2026-12-15', 'measured'));
    resetFirstMeasuredDayCache();
    const hook = await renderHook(() => useFirstMeasuredDay('u2'));
    await act(async () => {});
    expect(hook.result.current).toBeNull(); // another account's records are not this one's
    const mine = await renderHook(() => useFirstMeasuredDay('u1'));
    await act(async () => {});
    expect(mine.result.current).toBe('2026-12-12');
  });

  it('asks nothing while disabled', async () => {
    memory.seed('users/u1/dailyTargets/2026-12-12', record('2026-12-12', 'measured'));
    const hook = await renderHook(() => useFirstMeasuredDay('u1', false));
    await act(async () => {});
    expect(hook.result.current).toBeUndefined();
  });

  it('joins the archive and the chart marks without touching the stored record', () => {
    const stored = { 'streak-7': new Date(2026, 10, 1) };
    const merged = withDerivedMilestones(stored, '2026-12-12');
    expect(Object.keys(merged).sort()).toEqual(['first-measured', 'streak-7']);
    expect(merged['first-measured'].getDate()).toBe(12);
    expect(withDerivedMilestones(stored, null)).toBe(stored);
    expect(stored).not.toHaveProperty('first-measured');
  });
});

describe('useWeeklyReview reads a DATE window of its own', () => {
  const ts = (d: Date) => Timestamp.fromDate(d);
  const at = (key: string, hh = 12) => {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d, hh);
  };
  const log = (id: string, key: string, calories: number, protein: number) =>
    memory.seed(`users/u1/dailyLogs/${id}`, { timestamp: ts(at(key)), calories, protein });

  it('counts last Monday–Sunday only, against each day’s own protein target', async () => {
    log('a', '2026-12-13', 900, 200); // the week before
    log('b', '2026-12-14', 900, 160);
    log('c', '2026-12-15', 900, 100);
    log('d', '2026-12-20', 900, 210);
    log('e', '2026-12-21', 900, 200); // today
    memory.seed('users/u1/dailyTargets/2026-12-20', {
      date: '2026-12-20', kcalTarget: 2000, kcalSource: 'auto', proteinTarget: 220, proteinSource: 'auto',
      recordedBy: 'app', recordedAt: ts(new Date()), updatedAt: ts(new Date()),
    });
    memory.seed('users/u1/dailyWeights/2026-12-14', { weight: 180 });
    memory.seed('users/u1/dailyWeights/2026-12-17', { weight: 179.5 });
    memory.seed('users/u1/dailyWeights/2026-12-20', { weight: 179 });

    const hook = await renderHook(() =>
      useWeeklyReview({ uid: 'u1', todayKey: '2026-12-21', boundary: MIDNIGHT, enabled: true, fallbackProtein: 150 }),
    );
    await act(async () => {});
    await act(async () => {});
    const r = hook.result.current;
    expect(r?.from).toBe('2026-12-14');
    expect(r?.daysLogged).toBe(3);
    // 12-14: 160 ≥ 150 (today's target, no record); 12-15: 100 < 150;
    // 12-20: 210 < its own recorded 220.
    expect(r?.proteinDays).toBe(1);
    expect(r?.weight?.direction).toBe('down');
    expect(r?.workouts).toBe(0);
  });

  it('opens nothing while closed', async () => {
    log('b', '2026-12-14', 900, 160);
    const hook = await renderHook(() =>
      useWeeklyReview({ uid: 'u1', todayKey: '2026-12-21', boundary: MIDNIGHT, enabled: false, fallbackProtein: 150 }),
    );
    await act(async () => {});
    expect(hook.result.current).toBeNull();
  });
});
