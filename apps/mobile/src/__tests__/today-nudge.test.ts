import { renderHook } from '@testing-library/react-native';

/**
 * Today shows at most one Nudge (UX_AUDIT §S14 TD1).
 *
 * The failure this prevents is not a crash — it is three cards stacked above
 * the rings, which is what the screen exists for. Web has had the gate since
 * `c824b99d`; this is the mobile half, and these tests pin the priority so the
 * two cannot drift.
 */

const mockUpdate = { value: false };
const mockRecal = { value: false };

jest.mock('@/components/UpdateBanner', () => ({
  useUpdateVisible: () => mockUpdate.value,
}));

import { useTodayNudge } from '@/hooks/useTodayNudge';

beforeEach(() => {
  mockUpdate.value = false;
  mockRecal.value = false;
});

// `renderHook` is async in this RNTL version — the same shape `log-writes`
// uses.
async function activeNudge() {
  const { result } = await renderHook(() => useTodayNudge(mockRecal.value));
  return result.current;
}

describe('useTodayNudge', () => {
  it('leaves the slot to the + tip when nothing else wants it (S25 r13 TODAY-2)', async () => {
    expect(await activeNudge()).toBe('plusHint');
  });

  it('gives the slot to the only claimant', async () => {
    mockRecal.value = true;
    expect(await activeNudge()).toBe('recalibration');
  });

  it('ranks update over everything — its value decays, the others wait', async () => {
    mockUpdate.value = true;
    mockRecal.value = true;
    expect(await activeNudge()).toBe('update');
  });

  it('what\'s-new is not a claimant any more — it is a screen, opened from the tab layout', async () => {
    // Nothing else wants the slot, so only the + tip may take it — never
    // release notes as a card (see `useTodayNudge`'s header).
    expect(await activeNudge()).toBe('plusHint');
  });

  it('the reminder ask takes an empty slot', async () => {
    const { result } = await renderHook(() => useTodayNudge(false, false, true));
    expect(result.current).toBe('reminderAsk');
  });

  it('ranks the reminder ask LAST — below update, health reconnect and recalibration', async () => {
    const recal = await renderHook(() => useTodayNudge(true, false, true));
    expect(recal.result.current).toBe('recalibration');
    const health = await renderHook(() => useTodayNudge(false, true, true));
    expect(health.result.current).toBe('healthReconnect');
    mockUpdate.value = true;
    const update = await renderHook(() => useTodayNudge(false, false, true));
    expect(update.result.current).toBe('update');
  });

  it('the tour offer shares the slot: above the reminder ask, below recalibration (S25 r13 TODAY-2)', async () => {
    const tour = await renderHook(() => useTodayNudge(false, false, true, true));
    expect(tour.result.current).toBe('tour');
    const recal = await renderHook(() => useTodayNudge(true, false, true, true));
    expect(recal.result.current).toBe('recalibration');
  });

  it('never returns more than one — the whole point', async () => {
    // Guards against a future refactor that returns a list "for flexibility".
    mockUpdate.value = true;
    mockRecal.value = true;
    expect(typeof (await activeNudge())).toBe('string');
  });
});
