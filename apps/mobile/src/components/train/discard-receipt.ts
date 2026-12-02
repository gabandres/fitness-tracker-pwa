import { showToast } from '@/components/Toast';
import type { TrainState } from '@/hooks/useTrain';
import type { TFn } from '@/i18n';

/**
 * Discard the live workout and say so, with an Undo (S25 r8 SHELL-6).
 *
 * A confirm comes first, but after it a whole workout was gone in one tap.
 * Now the session leaves the screen at once and its doc is deleted only when
 * the receipt leaves without Undo (`ToastOptions.onGone`) — or sooner, when
 * the app backgrounds or another workout starts (`useTrain`). The receipt
 * keeps its 5 s default, longer for a screen reader (`recommendedTimeoutMs`).
 *
 * One helper for both discard paths — the session's ⋯ / Finish-with-nothing
 * and Finish → Discard — so they cannot drift apart again (S25 r5 TR-12).
 */
export function discardWithUndo(
  train: Pick<TrainState, 'discardWorkout'> & Partial<Pick<TrainState, 'undoDiscard' | 'commitDiscard'>>,
  name: string,
  t: TFn,
): void {
  const { undoDiscard, commitDiscard } = train;
  const undoable = undoDiscard != null && commitDiscard != null;
  void train.discardWorkout(undoable ? { hold: true } : undefined).then((ok) => {
    if (ok === false) return;
    showToast(t('train.discardedToast', { name }), {
      testID: 'train-toast',
      ...(undoable
        ? {
            action: {
              label: t('common.undo'),
              // Refused (a workout started meanwhile): the discard stands.
              onPress: () => {
                if (!undoDiscard()) void commitDiscard();
              },
            },
            onGone: () => void commitDiscard(),
          }
        : {}),
    });
  });
}
