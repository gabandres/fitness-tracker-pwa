/**
 * S25 STORE-1 (A87): the "Still training?" notification carries one action,
 * End Workout. A "Keep going" button could only open the app, which tapping
 * the notification already does, so it promised an action it did not take.
 * The category is registered from JS (expo-notifications), so the fix ships
 * over the air.
 *
 * r5: the label follows each platform's case (iOS title case per the HIG,
 * Android sentence case), and the body no longer says a tap can end the
 * workout — a tap only continues.
 */
const mockSetCategory = jest.fn((_id: string, _actions: unknown[]) => Promise.resolve(null));
const mockSchedule = jest.fn((_req: { content: { body: string } }) => Promise.resolve('id'));
jest.mock('expo-notifications', () => ({
  setNotificationCategoryAsync: (id: string, actions: unknown[]) => mockSetCategory(id, actions),
  getAllScheduledNotificationsAsync: () => Promise.resolve([]),
  getPresentedNotificationsAsync: () => Promise.resolve([]),
  getPermissionsAsync: () => Promise.resolve({ status: 'granted' }),
  scheduleNotificationAsync: (req: { content: { body: string } }) => mockSchedule(req),
  SchedulableTriggerInputTypes: { DATE: 'date' },
}));

import { en } from '@/i18n/en';

const t = ((key: string) => (en as Record<string, string>)[key] ?? key) as never;

type Mod = typeof import('@/lib/session-idle-notify');
/** A fresh module per platform: the category promise is cached per run. */
function load(os: 'ios' | 'android'): Mod {
  let mod!: Mod;
  jest.isolateModules(() => {
    jest.doMock('react-native', () => ({ Platform: { OS: os } }));
    mod = require('@/lib/session-idle-notify') as Mod;
  });
  return mod;
}

beforeEach(() => {
  mockSetCategory.mockClear();
  mockSchedule.mockClear();
});
afterEach(() => jest.dontMock('react-native'));

it('iOS registers one title-case "End Workout" action, which opens the app', async () => {
  const { ensureIdleCategory, SESSION_IDLE_CATEGORY, IDLE_ACTION_END } = load('ios');
  await ensureIdleCategory(t);
  expect(mockSetCategory).toHaveBeenCalledTimes(1);
  const [id, actions] = mockSetCategory.mock.calls[0];
  expect(id).toBe(SESSION_IDLE_CATEGORY);
  expect(actions).toEqual([
    { identifier: IDLE_ACTION_END, buttonTitle: 'End Workout', options: { opensAppToForeground: true } },
  ]);
});

it('Android keeps Material sentence case: "End workout"', async () => {
  const { ensureIdleCategory } = load('android');
  await ensureIdleCategory(t);
  const [, actions] = mockSetCategory.mock.calls[0] as [string, Array<{ buttonTitle: string }>];
  expect(actions.map((a) => a.buttonTitle)).toEqual(['End workout']);
});

it.each(['ios', 'android'] as const)('the %s body says a tap keeps going, never that a tap ends', async (os) => {
  const { scheduleIdleNotification } = load(os);
  await scheduleIdleNotification('s1', new Date(Date.now() + 60_000), t);
  const body = mockSchedule.mock.calls[0][0].content.body;
  expect(body).toMatch(/^Tap to keep going, or /);
  expect(body).toContain(os === 'ios' ? 'hold for End Workout' : 'tap End workout');
  expect(body).not.toMatch(/continue or end/);
});
