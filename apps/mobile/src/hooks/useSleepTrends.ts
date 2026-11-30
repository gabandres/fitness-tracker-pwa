import { useMemo, useState } from 'react';
import {
  type DailyLog,
  type Profile,
  type SleepContrast,
  type SleepContrastGate,
  type SleepEntry,
  type SleepWindow,
  SLEEP_CARD_MIN_NIGHTS,
  SLEEP_WINDOW_DAYS,
  dayBoundaryOf,
  sleepContrastGate,
  sleepIntakeContrast,
  sleepWindow,
  summarizeDays,
  trailingDateKeys,
} from '@macrolog/core';
import { useAuth } from '@/lib/auth';
import { feedChannel, useLedgerFeed } from '@/hooks/useLedgerFeed';
import { useFocusDay } from '@/hooks/useFocusDay';
import { subscribeDailySleepSince } from '@/lib/ledger';
import { isHealthConnected } from '@/lib/health-sync';
import { isOuraConnectedOnce } from '@/lib/oura';

/**
 * Sleep for the Trends card (ADR-0033, issue #81).
 *
 * ## Why this is its own hook and its own listener
 *
 * `useCoreSnapshot` carries logs, weights and profile — the three things every
 * derivation in `@macrolog/core` reads. Sleep is not among them, and it is
 * deliberately not being added: three screens would then pay for a listener one
 * screen reads. Per [ADR-0016](../../../../docs/adr/0016-mobile-per-hook-subscriptions-intentional.md)
 * the second consumer opens **its own** channel; the duplication is the model,
 * and what bounds it is focus-gating, which this hook does.
 *
 * The listener is `subscribeDailySleepSince`, a range-bounded read — a
 * two-year account has ~700 documents in that collection, and the unbounded
 * `subscribeDailySleep` it replaced was deleted on 2026-10-21.
 *
 * ## The card has three states and the common one is the smallest
 *
 * Most people have no sleep data at all: it arrives with a wearable or with a
 * habit of typing it, and neither is common. So below
 * {@link SLEEP_CARD_MIN_NIGHTS} nights there is no card and no section header —
 * one row, which is what `kind: 'empty'` renders. From the third night the card
 * is present and never changes shape again; what arrives at the evidence bar is
 * one sentence (`contrast`).
 *
 * `connectedTo` is why the empty row is not always the same sentence. A source
 * that is connected and has produced nothing is a fact about the integration,
 * not about the user's sleep — the Oura app can have its export switched off,
 * and Android before vc 38 could not read workouts at all — so "you have no
 * sleep" would be a lie. That is ADR-0026's empty-state rule applied verbatim.
 */
export type SleepTrends =
  /** The listener has not answered yet. Render nothing rather than an empty
   *  row that turns into a card a frame later. */
  | { kind: 'pending' }
  /** Fewer than {@link SLEEP_CARD_MIN_NIGHTS} nights: one row, no card. */
  | { kind: 'empty'; connectedTo: 'oura' | 'health' | null }
  /** `gate` says why `contrast` is null (S25 TB-3) — the card never promises
   *  a threshold the user has already passed. Optional so older fixtures that
   *  build a card by hand still type. */
  | { kind: 'card'; window: SleepWindow; contrast: SleepContrast | null; gate?: SleepContrastGate };

/**
 * @param logs Oldest-first logs from `useCoreSnapshot` — the intake half of the
 *   pairing. Passed in rather than re-subscribed, because Trends already holds
 *   this exact stream and a second copy of it would be the duplication ADR-0016
 *   does NOT sanction.
 */
export function useSleepTrends(
  logs: readonly DailyLog[],
  weights: Readonly<Record<string, number>>,
  profile: Profile | null,
): SleepTrends {
  const { user } = useAuth();
  const uid = user?.uid;
  const [sleepByDay, setSleepByDay] = useState<Record<string, SleepEntry>>({});
  const [connectedTo, setConnectedTo] = useState<'oura' | 'health' | null>(null);

  const boundary = useMemo(() => dayBoundaryOf(profile), [profile]);
  const focusDay = useFocusDay(boundary);

  // The window's keys, and the `since` bound the query needs. Recomputed per
  // render is fine and per focus is what matters — a card left open across
  // midnight should move on, and this screen re-derives on refocus anyway.
  const dateKeys = useMemo(
    // Boundary-aware, like every other window on this screen. It was the ONLY
    // boundary-aware one for a while, which meant Trends keyed the sleep card
    // and the insight/budget cards to two different calendars; `useTrends`
    // now threads the same boundary through all of them.
    // Writing a NEW pairing midnight-only would be adding a latent bug on
    // purpose; the pairing between a night and the day's eating is the entire
    // claim this card makes.
    // `focusDay`, not `new Date()`: keyed on `boundary` alone this memo never
    // recomputed, and the window froze on the mount day — see `useFocusDay`.
    () => trailingDateKeys(SLEEP_WINDOW_DAYS, focusDay, boundary),
    [focusDay, boundary],
  );

  const feed = useLedgerFeed({
    uid,
    label: 'Trends/sleep',
    gate: 'focus',
    // One-shot reads, not listeners: this only decides which sentence the
    // EMPTY row shows, and a permanent listener for a string is exactly what
    // ADR-0016's focus-gating rule exists to prevent. `alive()` is the feed's,
    // so a resolve that lands after the tab blurred is dropped.
    onOpen: ({ uid: u, alive }) => {
      void (async () => {
        const [oura, health] = await Promise.all([
          isOuraConnectedOnce(u).catch(() => false),
          isHealthConnected().catch(() => false),
        ]);
        if (alive()) setConnectedTo(oura ? 'oura' : health ? 'health' : null);
      })();
    },
    channels: () =>
      uid
        ? [
            feedChannel({
              key: 'sleep',
              // No `fail` is wired: a listener error is not evidence of "no
              // sleep". Staying unanswered renders the card as nothing at all
              // rather than as an invitation to connect a source the user has
              // already connected.
              open: (deliver) => subscribeDailySleepSince(uid, dateKeys[0] ?? '', deliver),
              apply: setSleepByDay,
            }),
          ]
        : [],
    deps: [uid, dateKeys],
  });
  const answered = feed.ready;

  const window = useMemo(() => sleepWindow(sleepByDay, dateKeys), [sleepByDay, dateKeys]);

  const pairing = useMemo(() => {
    if (window.nightsWithReading < SLEEP_CARD_MIN_NIGHTS) return null;
    const days = summarizeDays(dateKeys, logs, weights, boundary);
    return { contrast: sleepIntakeContrast(sleepByDay, days), gate: sleepContrastGate(sleepByDay, days) };
  }, [sleepByDay, dateKeys, logs, weights, boundary, window.nightsWithReading]);

  if (!answered) return { kind: 'pending' };
  if (window.nightsWithReading < SLEEP_CARD_MIN_NIGHTS || !pairing) return { kind: 'empty', connectedTo };
  return { kind: 'card', window, contrast: pairing.contrast, gate: pairing.gate };
}
