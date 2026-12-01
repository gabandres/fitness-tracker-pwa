/**
 * S25 STORE-1 (A87): the "Still training?" notification carries one action,
 * "End workout". A "Keep going" button could only open the app, which tapping
 * the notification already does, so it promised an action it did not take.
 * The category is registered from JS (expo-notifications), so the fix ships
 * over the air.
 */
const mockSetCategory = jest.fn((_id: string, _actions: unknown[]) => Promise.resolve(null));
jest.mock('expo-notifications', () => ({
  setNotificationCategoryAsync: (id: string, actions: unknown[]) => mockSetCategory(id, actions),
}));

import { ensureIdleCategory, SESSION_IDLE_CATEGORY, IDLE_ACTION_END } from '@/lib/session-idle-notify';
import { en } from '@/i18n/en';

const t = ((key: string) => (en as Record<string, string>)[key] ?? key) as never;

it('registers only the "End workout" action, which opens the app', async () => {
  await ensureIdleCategory(t);
  expect(mockSetCategory).toHaveBeenCalledTimes(1);
  const [id, actions] = mockSetCategory.mock.calls[0];
  expect(id).toBe(SESSION_IDLE_CATEGORY);
  expect(actions).toEqual([
    { identifier: IDLE_ACTION_END, buttonTitle: 'End workout', options: { opensAppToForeground: true } },
  ]);
});
