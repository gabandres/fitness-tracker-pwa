import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { loadTourSeen, markTourSeen, resetTourSeenForTest, shouldOfferTour } from '@/lib/tour';

/**
 * The tour is OFFERED, never pushed (UX review S25 FR-5).
 *
 * Until S25 the tab layout opened the six-card tour by itself the moment the
 * first-log sheet closed. Now Today carries a one-line "How Ignia works" card
 * and Settings replays the tour; it stays skippable and replayable (a recorded
 * keep), only the auto-open is gone.
 */
describe('shouldOfferTour', () => {
  const base = { seen: false as boolean | null, isToday: true, everLogged: true as boolean | null };

  it('offers it to someone who has logged food and not seen it', () => {
    expect(shouldOfferTour(base)).toBe(true);
  });

  it('waits for the first log — before it, Today has the first-meal card', () => {
    expect(shouldOfferTour({ ...base, everLogged: false })).toBe(false);
    // Unknown while the logs load: no flash for a returning user.
    expect(shouldOfferTour({ ...base, everLogged: null })).toBe(false);
  });

  it('does NOT offer while the seen flag is still loading', () => {
    // Guessing false would flash the card at everyone who dismissed it.
    expect(shouldOfferTour({ ...base, seen: null })).toBe(false);
  });

  it('does not offer once it has been seen, skipped or dismissed', () => {
    expect(shouldOfferTour({ ...base, seen: true })).toBe(false);
  });

  it('reaches an existing user who never saw it — the people who asked for it', () => {
    // The rule reads the device flag, not the account's age.
    expect(shouldOfferTour({ seen: false, isToday: true, everLogged: true })).toBe(true);
  });

  it('only on today', () => {
    expect(shouldOfferTour({ ...base, isToday: false })).toBe(false);
  });
});

describe('the tour never opens by itself', () => {
  it('the tab layout no longer navigates to /tour', () => {
    const src = readFileSync(join(__dirname, '..', 'app', '(app)', '_layout.tsx'), 'utf8');
    expect(src).not.toMatch(/['"]\/tour['"]/);
    expect(src).not.toMatch(/shouldAutoOpenTour|useTourOnce/);
  });

  it('it stays replayable from Settings', () => {
    const src = readFileSync(join(__dirname, '..', 'app', 'settings.tsx'), 'utf8');
    expect(src).toMatch(/router\.push\('\/tour'\)/);
  });
});

describe('the seen flag', () => {
  beforeEach(async () => {
    resetTourSeenForTest();
    await AsyncStorage.clear();
  });

  it('dismissing (markTourSeen) sticks, and a late read cannot undo it', async () => {
    const read = loadTourSeen();
    await markTourSeen();
    expect(await read).toBe(true);
    expect(await AsyncStorage.getItem('tour.seen')).toBe('1');
  });

  it('reads false on a fresh device', async () => {
    expect(await loadTourSeen()).toBe(false);
  });
});
