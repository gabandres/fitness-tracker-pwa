import { restoredRestTotal, type RestSpan } from '@/components/train/rest-span';

/** S25 r4 TR-5: the whole length of a rest re-adopted after a relaunch. */
describe('restoredRestTotal', () => {
  const now = 1_000_000;
  const span: RestSpan = { sessionId: 's1', startedAt: now - 42_000, endsAt: now + 18_000 };

  it('is the whole rest when the stored start belongs to it', () => {
    expect(restoredRestTotal(span, 's1', now + 18_000, now)).toBe(60);
  });

  it('follows a ±30 s pressed on the Lock Screen', () => {
    expect(restoredRestTotal(span, 's1', now + 48_000, now)).toBe(90);
  });

  it('falls back to the time left for another session, a foreign deadline, or nothing stored', () => {
    expect(restoredRestTotal(span, 's2', now + 18_000, now)).toBe(18);
    expect(restoredRestTotal(span, 's1', now + 18_000 + 12_000, now)).toBe(30);
    expect(restoredRestTotal(null, 's1', now + 18_000, now)).toBe(18);
  });
});
