/**
 * Today's retention cards (2026-12-17, `docs/research/retention-levers.md`):
 * the welcome back (lever 5) and the widget ask (lever 8) — their pure gates,
 * their per-device memory, their place in the one-Nudge queue (5 > 3 > 8), and
 * what renders. The reminders ask (lever 3) is in `today-activation-*`.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import React from 'react';
import { act, fireEvent, renderHook, renderWithProviders as render } from '@/test-utils';

jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: null }) }));
const mockUpdate = { value: false };
jest.mock('@/components/UpdateBanner', () => ({ useUpdateVisible: () => mockUpdate.value }));

import { useTodayNudge } from '@/hooks/useTodayNudge';
import { WelcomeBackCard, WidgetAskCard, widgetSteps } from '@/components/RetentionCards';
import {
  answeredDayKey,
  noteCardAnswered,
  useWelcomeBackMemory,
  useWidgetAskMemory,
  welcomeBackKey,
  widgetAskKey,
} from '@/lib/retention-cards';
import { wantsWelcomeBack, wantsWidgetAsk } from '@/lib/today-gate';
import { en } from '@/i18n/en';
import { LOCALES, LOCALE_DEFS } from '@/i18n/registry';

beforeEach(async () => {
  await AsyncStorage.clear();
  mockUpdate.value = false;
});

describe('wantsWelcomeBack (lever 5)', () => {
  const base = { isToday: true, todayEntries: 0, missedDays: 3, lapseKey: '2026-12-11', dismissedFor: null };
  it('after 3+ whole days away, on an empty today', () => {
    expect(wantsWelcomeBack(base)).toBe(true);
    expect(wantsWelcomeBack({ ...base, missedDays: 10 })).toBe(true);
  });
  it('not after 2 days (a weekend), not once today has an entry', () => {
    expect(wantsWelcomeBack({ ...base, missedDays: 2 })).toBe(false);
    expect(wantsWelcomeBack({ ...base, todayEntries: 1 })).toBe(false);
  });
  it('never for an account that has not logged before', () => {
    expect(wantsWelcomeBack({ ...base, missedDays: null, lapseKey: null })).toBe(false);
  });
  it('once per lapse: closed for this lapse stays closed; a new lapse shows again', () => {
    expect(wantsWelcomeBack({ ...base, dismissedFor: '2026-12-11' })).toBe(false);
    expect(wantsWelcomeBack({ ...base, dismissedFor: '2026-11-20' })).toBe(true);
  });
  it('unknown memory never shows', () => {
    expect(wantsWelcomeBack({ ...base, dismissedFor: undefined })).toBe(false);
  });
});

describe('wantsWidgetAsk (lever 8)', () => {
  const base = { isToday: true, todayEntries: 1, loggedDays: 2, seen: false, otherAnsweredToday: false };
  it('after a log on the 2nd logged day, through the first week', () => {
    expect(wantsWidgetAsk(base)).toBe(true);
    expect(wantsWidgetAsk({ ...base, loggedDays: 7 })).toBe(true);
  });
  it('not on day 1, not after the first week, not before a log today', () => {
    expect(wantsWidgetAsk({ ...base, loggedDays: 1 })).toBe(false);
    expect(wantsWidgetAsk({ ...base, loggedDays: 8 })).toBe(false);
    expect(wantsWidgetAsk({ ...base, todayEntries: 0 })).toBe(false);
  });
  it('never again once seen; not on a day another card was answered; unknown never', () => {
    expect(wantsWidgetAsk({ ...base, seen: true })).toBe(false);
    expect(wantsWidgetAsk({ ...base, otherAnsweredToday: true })).toBe(false);
    expect(wantsWidgetAsk({ ...base, seen: null })).toBe(false);
    expect(wantsWidgetAsk({ ...base, otherAnsweredToday: null })).toBe(false);
  });
});

describe('one Nudge at a time: welcome back > reminders ask > widget ask', () => {
  async function nudge(args: { reminder?: boolean; welcome?: boolean; widget?: boolean; recal?: boolean; tour?: boolean }) {
    const { result } = await renderHook(() =>
      useTodayNudge(!!args.recal, false, !!args.reminder, !!args.tour, !!args.welcome, !!args.widget),
    );
    return result.current;
  }
  it('fixed priority among the three', async () => {
    expect(await nudge({ welcome: true, reminder: true, widget: true })).toBe('welcomeBack');
    expect(await nudge({ reminder: true, widget: true })).toBe('reminderAsk');
    expect(await nudge({ widget: true })).toBe('widgetAsk');
  });
  it('welcome back sits under the update banner and over the recalibration card', async () => {
    expect(await nudge({ welcome: true, recal: true })).toBe('welcomeBack');
    mockUpdate.value = true;
    expect(await nudge({ welcome: true })).toBe('update');
  });
  it('the widget ask waits for the tour offer and the recalibration card', async () => {
    expect(await nudge({ widget: true, tour: true })).toBe('tour');
    expect(await nudge({ widget: true, recal: true })).toBe('recalibration');
  });
});

describe('per-device memory', () => {
  it('welcome back: unknown until read, then remembers the lapse it was closed for', async () => {
    const hook = await renderHook(() => useWelcomeBackMemory('u1', '2026-12-17'));
    await act(async () => {});
    expect(hook.result.current.dismissedFor).toBeNull();
    await act(async () => {
      hook.result.current.dismiss('2026-12-11');
    });
    expect(hook.result.current.dismissedFor).toBe('2026-12-11');
    expect(await AsyncStorage.getItem(welcomeBackKey('u1'))).toBe('2026-12-11');
    expect(await AsyncStorage.getItem(answeredDayKey('u1'))).toBe('2026-12-17');
  });

  it('widget ask: open steps → stored seen but still showing; done → gone', async () => {
    const hook = await renderHook(() => useWidgetAskMemory('u1', '2026-12-17'));
    await act(async () => {});
    expect(hook.result.current).toMatchObject({ seen: false, otherAnsweredToday: false, expanded: false });
    await act(async () => {
      hook.result.current.expand();
    });
    expect(hook.result.current.expanded).toBe(true);
    expect(await AsyncStorage.getItem(widgetAskKey('u1'))).toBe('1');
    await act(async () => {
      hook.result.current.done();
    });
    expect(hook.result.current).toMatchObject({ seen: true, expanded: false });
  });

  it('another card answered today, even on screen now, holds the widget ask for the day', async () => {
    const hook = await renderHook(() => useWidgetAskMemory('u1', '2026-12-17'));
    await act(async () => {});
    expect(hook.result.current.otherAnsweredToday).toBe(false);
    await act(async () => {
      noteCardAnswered('u1', '2026-12-17');
    });
    expect(hook.result.current.otherAnsweredToday).toBe(true);
    const tomorrow = await renderHook(() => useWidgetAskMemory('u1', '2026-12-18'));
    await act(async () => {});
    expect(tomorrow.result.current.otherAnsweredToday).toBe(false);
  });
});

describe('WelcomeBackCard', () => {
  it('one calm line and the add action; a labelled close', async () => {
    const onLog = jest.fn();
    const onDismiss = jest.fn();
    const view = await render(<WelcomeBackCard onLog={onLog} onDismiss={onDismiss} />);
    expect(view.getByText(en['welcomeBack.title'])).toBeTruthy();
    expect(view.getByText(en['welcomeBack.body'])).toBeTruthy();
    await fireEvent.press(view.getByTestId('welcome-back-log'));
    expect(onLog).toHaveBeenCalledTimes(1);
    const close = view.getByTestId('welcome-back-dismiss');
    expect(close.props.accessibilityLabel).toBe(en['common.dismiss']);
    await fireEvent.press(close);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('never counts the missed days, asks to backfill, or scolds — in any locale', () => {
    const banned: Record<string, RegExp> = {
      en: /\d|missed|streak|catch up|yesterday|lost|broke|back on track|fill in/i,
      'es-PR': /\d|perdi|racha|ponerte al día|ayer|rompi|rellena/i,
      'pt-BR': /\d|perdeu|sequência|recuperar|ontem|quebrou|preencha/i,
    };
    for (const locale of LOCALES) {
      const dict = LOCALE_DEFS[locale as keyof typeof LOCALE_DEFS].dict as Record<string, string>;
      for (const k of ['welcomeBack.title', 'welcomeBack.body', 'welcomeBack.log']) {
        expect(dict[k]).toBeTruthy();
        expect(dict[k]).not.toMatch(banned[locale]);
      }
    }
  });
});

describe('WidgetAskCard', () => {
  it('a labelled picture, then the steps for this platform behind one tap', async () => {
    const onExpand = jest.fn();
    const view = await render(<WidgetAskCard expanded={false} onExpand={onExpand} onDone={jest.fn()} />);
    const pic = view.getByTestId('widget-ask-picture');
    expect(pic.props.accessibilityRole).toBe('image');
    expect(pic.props.accessibilityLabel).toBe(en['widgetAsk.pictureA11y']);
    expect(view.queryByTestId('widget-ask-steps')).toBeNull();
    await fireEvent.press(view.getByTestId('widget-ask-how'));
    expect(onExpand).toHaveBeenCalled();
  });

  it('expanded: numbered steps and Done', async () => {
    const onDone = jest.fn();
    const view = await render(<WidgetAskCard expanded onExpand={jest.fn()} onDone={onDone} />);
    expect(view.getByTestId('widget-ask-steps')).toBeTruthy();
    expect(view.getByText(new RegExp(`^1\\. ${en['widgetAsk.ios1'].slice(0, 20)}`))).toBeTruthy();
    expect(view.queryByTestId('widget-ask-dismiss')).toBeNull();
    await fireEvent.press(view.getByTestId('widget-ask-done'));
    expect(onDone).toHaveBeenCalled();
  });

  it('Android gets the launcher steps', () => {
    expect(widgetSteps('android')[0]).toBe('widgetAsk.android1');
    expect(widgetSteps('ios')[0]).toBe('widgetAsk.ios1');
  });
});

// Lever 9: the week line is a RECORD (UX_AUDIT §S13): days logged of the
// week's 7 and nothing else — no "to go", no streak-break word, no nudge.
describe('the week record copy', () => {
  const shape: Record<string, RegExp> = {
    en: /^\{n\} of 7 days logged this week$/,
    'es-PR': /^\{n\} de 7 días registrados esta semana$/,
    'pt-BR': /^\{n\} de 7 dias registrados nesta semana$/,
  };
  it.each(LOCALES)('%s says "{n} of 7 days logged this week" and nothing more', (locale) => {
    const dict = LOCALE_DEFS[locale as keyof typeof LOCALE_DEFS].dict as Record<string, string>;
    expect(dict['today.weekRecord']).toMatch(shape[locale]);
  });
});
