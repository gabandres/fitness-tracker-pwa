import React, { type ReactNode } from 'react';
import { act, renderHook } from '@testing-library/react-native';

/**
 * S25 r4 #18 — the confirmation moment. Every add surface ends in the add
 * receipt; the receipt emits ONE log tick per landed add, and Today's hero
 * answers it with a brief ring tick (Reduce-Motion-safe, in HeroRings).
 * Refused writes, edits and deletes never tick.
 */

jest.mock('@/components/Toast', () => ({ useToast: () => ({ show: jest.fn(), hide: jest.fn() }) }));
jest.mock('@/lib/pending-logs', () => ({ undoAdds: jest.fn(async () => undefined) }));
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: null }) }));

import { useAddReceipt } from '@/hooks/useAddReceipt';
import { I18nProvider } from '@/i18n';
import { emitLogTick, subscribeLogTick } from '@/lib/log-tick';

const wrapper = ({ children }: { children: ReactNode }) => <I18nProvider>{children}</I18nProvider>;

let ticks: jest.Mock;
let off: () => void;
beforeEach(() => {
  ticks = jest.fn();
  off = subscribeLogTick(ticks);
});
afterEach(() => off());

it('ticks once for a landed add, however often its receipt is shown', async () => {
  const { result } = await renderHook(() => useAddReceipt(), { wrapper });
  await act(async () => result.current.showAdded({ outcome: 'logged', id: 'tick-a' }, { label: 'Oats', calories: 300 }));
  // The optimistic receipt, then the honest "saved offline" one: still one log.
  await act(async () => result.current.showAdded({ outcome: 'queued', id: 'tick-a' }, { label: 'Oats', calories: 300 }));
  expect(ticks).toHaveBeenCalledTimes(1);
});

it('never ticks for a write the rules refused', async () => {
  const { result } = await renderHook(() => useAddReceipt(), { wrapper });
  await act(async () => result.current.showAdded({ outcome: 'rejected', id: 'tick-b' }, { label: 'Oats', calories: 300 }));
  expect(ticks).not.toHaveBeenCalled();
});

it('ticks for "Add all" and for a copy from yesterday', async () => {
  const { result } = await renderHook(() => useAddReceipt(), { wrapper });
  await act(async () =>
    result.current.showAddedMany(
      [
        { outcome: 'logged', id: 'tick-c1' },
        { outcome: 'logged', id: 'tick-c2' },
      ],
      600,
    ),
  );
  await act(async () => result.current.showCopied(['tick-d1']));
  expect(ticks).toHaveBeenCalledTimes(2);
});

it('a listener that unsubscribes hears nothing more', () => {
  off();
  emitLogTick();
  expect(ticks).not.toHaveBeenCalled();
});
