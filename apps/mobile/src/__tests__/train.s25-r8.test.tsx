/**
 * S25 round 8, Train — the pieces with no screen suite of their own. The
 * Finish comparison (TRN-1) is in `train.finish-ux`; Next up (TRN-2) in
 * `train.s25-r6` / `train.ux-overhaul`; the buzz ask (TRN-3) in
 * `train.fix-l2`; the toast's `onGone` and slot gutter (SHELL-6/7) in `toast`;
 * the held discard in `train.dispatch`.
 */
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: null, profile: null }) }));

import * as ToastModule from '@/components/Toast';
import { discardWithUndo } from '@/components/train/discard-receipt';
import type { TFn } from '@/i18n';
import { en } from '@/i18n/en';

const t = ((k: keyof typeof en, p?: Record<string, unknown>) =>
  String(en[k]).replace(/\{(\w+)\}/g, (_, n: string) => String(p?.[n] ?? `{${n}}`))) as TFn;

describe('SHELL-6 — the discard receipt has an Undo, and the delete waits for it', () => {
  it('holds the discard, offers Undo, and deletes only when the toast is gone', async () => {
    const toast = jest.spyOn(ToastModule, 'showToast').mockImplementation(() => {});
    const train = {
      discardWorkout: jest.fn().mockResolvedValue(true),
      undoDiscard: jest.fn().mockReturnValue(true),
      commitDiscard: jest.fn().mockResolvedValue(true),
    };
    discardWithUndo(train, 'Upper A', t);
    await Promise.resolve();
    await Promise.resolve();
    expect(train.discardWorkout).toHaveBeenCalledWith({ hold: true });
    const [message, opts] = toast.mock.calls[0];
    expect(message).toBe('Upper A discarded');
    expect(opts?.action?.label).toBe('Undo');
    opts?.action?.onPress();
    expect(train.undoDiscard).toHaveBeenCalledTimes(1);
    expect(train.commitDiscard).not.toHaveBeenCalled();
    opts?.onGone?.();
    expect(train.commitDiscard).toHaveBeenCalledTimes(1);
    toast.mockRestore();
  });

  it('an Undo refused (a workout started meanwhile) lets the discard stand', async () => {
    const toast = jest.spyOn(ToastModule, 'showToast').mockImplementation(() => {});
    const train = {
      discardWorkout: jest.fn().mockResolvedValue(true),
      undoDiscard: jest.fn().mockReturnValue(false),
      commitDiscard: jest.fn().mockResolvedValue(true),
    };
    discardWithUndo(train, 'Upper A', t);
    await Promise.resolve();
    await Promise.resolve();
    toast.mock.calls[0][1]?.action?.onPress();
    expect(train.commitDiscard).toHaveBeenCalledTimes(1);
    toast.mockRestore();
  });

  it('a failed discard says nothing', async () => {
    const toast = jest.spyOn(ToastModule, 'showToast').mockImplementation(() => {});
    discardWithUndo({ discardWorkout: jest.fn().mockResolvedValue(false) }, 'Upper A', t);
    await Promise.resolve();
    await Promise.resolve();
    expect(toast).not.toHaveBeenCalled();
    toast.mockRestore();
  });
});
