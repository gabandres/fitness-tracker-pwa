import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { act, fireEvent, renderWithProviders as render, within } from '@/test-utils';
import { ToastProvider, ToastSheetHost, ToastTabSlot, hideToast, showToast, useToast } from '@/components/Toast';

jest.mock('@/lib/auth', () => ({
  useAuth: () => ({ user: null, profile: null }),
}));

/**
 * The toast (S18-6 undo, S18-12 offline receipt). Pinned: the action fires
 * exactly once and dismisses; a plain receipt auto-dismisses; a newer toast
 * replaces the old one; and the imperative form reaches the mounted host.
 */
function Trigger({ onAction }: { onAction?: () => void }) {
  const toast = useToast();
  return (
    <Text
      testID="fire"
      onPress={() =>
        toast.show('Entry deleted', { durationMs: 5000, action: { label: 'Undo', onPress: onAction ?? (() => {}) } })
      }
    >
      fire
    </Text>
  );
}

describe('Toast', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('shows the message, runs the action once, and dismisses', async () => {
    const onAction = jest.fn();
    const { getByTestId, queryByTestId } = await render(
      <ToastProvider>
        <Trigger onAction={onAction} />
      </ToastProvider>,
    );
    expect(queryByTestId('toast')).toBeNull();

    await act(async () => {
      fireEvent.press(getByTestId('fire'));
    });
    expect(getByTestId('toast')).toHaveTextContent(/Entry deleted/);

    await act(async () => {
      fireEvent.press(getByTestId('toast-action'));
    });
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(queryByTestId('toast')).toBeNull();
  });

  it('auto-dismisses after its duration', async () => {
    const { getByTestId, queryByTestId } = await render(
      <ToastProvider>
        <Trigger />
      </ToastProvider>,
    );
    await act(async () => {
      fireEvent.press(getByTestId('fire'));
    });
    expect(queryByTestId('toast')).not.toBeNull();
    await act(async () => {
      jest.advanceTimersByTime(5001);
    });
    expect(queryByTestId('toast')).toBeNull();
  });

  it('reaches the host through the imperative showToast()', async () => {
    const { getByTestId } = await render(
      <ToastProvider>
        <Text>app</Text>
      </ToastProvider>,
    );
    await act(async () => {
      showToast('Saved offline', { testID: 'receipt' });
    });
    expect(getByTestId('receipt')).toHaveTextContent(/Saved offline/);
    // A plain receipt offers Dismiss, never an unlabeled dead end.
    expect(getByTestId('toast-dismiss')).toBeTruthy();
  });

  it('lets a newer toast replace the old one without the old timer clearing it', async () => {
    const { getByTestId, queryByTestId } = await render(
      <ToastProvider>
        <Text>app</Text>
      </ToastProvider>,
    );
    await act(async () => {
      showToast('first', { durationMs: 1000 });
    });
    await act(async () => {
      jest.advanceTimersByTime(800);
      showToast('second', { durationMs: 4000 });
    });
    await act(async () => {
      jest.advanceTimersByTime(300);
    });
    // 1.1 s in: the first toast's timer would have fired; the second must stand.
    expect(getByTestId('toast')).toHaveTextContent(/second/);
    await act(async () => {
      jest.advanceTimersByTime(4000);
    });
    expect(queryByTestId('toast')).toBeNull();
  });

  it('hideToast(testID) dismisses only the toast shown with that testID', async () => {
    const { getByTestId, queryByTestId } = await render(
      <ToastProvider>
        <Text>app</Text>
      </ToastProvider>,
    );
    await act(async () => {
      showToast('Saved', { testID: 'receipt' });
    });
    await act(async () => {
      hideToast('editor-undo');
    });
    expect(getByTestId('receipt')).toBeTruthy();
    await act(async () => {
      showToast('Removed Bench', { testID: 'editor-undo', action: { label: 'Undo', onPress: () => {} } });
    });
    await act(async () => {
      hideToast('editor-undo');
    });
    expect(queryByTestId('editor-undo')).toBeNull();
  });

  it('is a no-op with no provider mounted', () => {
    expect(() => showToast('nobody home')).not.toThrow();
  });
});

describe('Toast — Edit beside Undo, and inside sheets (2026-10-04)', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  function Fire({ onEdit, onUndo }: { onEdit: () => void; onUndo: () => void }) {
    const toast = useToast();
    return (
      <Text
        testID="fire2"
        onPress={() =>
          toast.show('Logged Oatmeal · 300 kcal', {
            action: { label: 'Undo', onPress: onUndo },
            secondaryAction: { label: 'Edit', onPress: onEdit },
          })
        }
      >
        fire
      </Text>
    );
  }

  it('draws the secondary action and runs only that one', async () => {
    const onEdit = jest.fn();
    const onUndo = jest.fn();
    const { getByTestId, queryByTestId } = await render(
      <ToastProvider>
        <Fire onEdit={onEdit} onUndo={onUndo} />
      </ToastProvider>,
    );
    await fireEvent.press(getByTestId('fire2'));
    await fireEvent.press(getByTestId('toast-secondary-action'));
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onUndo).not.toHaveBeenCalled();
    expect(queryByTestId('toast')).toBeNull();
  });

  /** The positioned layer around the drawn toast, flattened. */
  const layerStyle = (toast: { parent: unknown }) => {
    type N = { parent: N | null; props: { style?: unknown } };
    const flat = (n: N) => Object.assign({}, ...[n.props.style].flat(Infinity).filter(Boolean));
    let n = toast as unknown as N;
    while (n.parent && !flat(n.parent).position) n = n.parent;
    return n.parent ? flat(n.parent) : {};
  };
  for (const [at, expected] of [[undefined, 'top'], ['bottom', 'bottom']] as const) {
    it(`a sheet host draws at the ${expected}${at ? ' where the sheet asks (`toastAt`, the template editor)' : ' by default'}`, async () => {
      const { getByTestId, rerender } = await render(
        <ToastProvider>
          <Fire onEdit={() => {}} onUndo={() => {}} />
          <ToastSheetHost at={at} />
        </ToastProvider>,
      );
      await fireEvent.press(getByTestId('fire2'));
      const style = layerStyle(getByTestId('toast'));
      expect(style[expected]).toBeDefined();
      expect(style[expected === 'top' ? 'bottom' : 'top']).toBeUndefined();
      await act(async () => {
        rerender(
          <ToastProvider>
            <Fire onEdit={() => {}} onUndo={() => {}} />
          </ToastProvider>,
        );
      });
    });
  }

  it('a sheet-bottom toast climbs above the keyboard while it is up, and back down after (v3 QA: Undo under the number pad)', async () => {
    const { Keyboard } = jest.requireActual<typeof import('react-native')>('react-native');
    const handlers = new Map<string, (e?: { endCoordinates: { height: number } }) => void>();
    jest.spyOn(Keyboard, 'addListener').mockImplementation(((evt: string, cb: never) => {
      handlers.set(evt, cb);
      return { remove: jest.fn() };
    }) as unknown as typeof Keyboard.addListener);
    const { getByTestId, rerender } = await render(
      <ToastProvider>
        <Fire onEdit={() => {}} onUndo={() => {}} />
        <ToastSheetHost at="bottom" />
      </ToastProvider>,
    );
    await act(async () => handlers.get('keyboardWillShow')?.({ endCoordinates: { height: 336 } }));
    await fireEvent.press(getByTestId('fire2'));
    expect(layerStyle(getByTestId('toast')).bottom).toBe(336 + 12);
    await act(async () => handlers.get('keyboardWillHide')?.());
    expect(layerStyle(getByTestId('toast')).bottom).toBeLessThan(336);
    await act(async () => {
      rerender(
        <ToastProvider>
          <Fire onEdit={() => {}} onUndo={() => {}} />
        </ToastProvider>,
      );
    });
    jest.restoreAllMocks();
  });

  it('while a sheet host is mounted, only the sheet draws the toast', async () => {
    const onEdit = jest.fn();
    const { getByTestId, getAllByTestId, rerender } = await render(
      <ToastProvider>
        <Fire onEdit={onEdit} onUndo={() => {}} />
        <ToastSheetHost />
      </ToastProvider>,
    );
    await fireEvent.press(getByTestId('fire2'));
    // One toast, not two: the root host stands down for the sheet's.
    expect(getAllByTestId('toast')).toHaveLength(1);
    await act(async () => {
      rerender(
        <ToastProvider>
          <Fire onEdit={onEdit} onUndo={() => {}} />
        </ToastProvider>,
      );
    });
  });

  describe('the tabs\' reserved slot (S25 r7 TRN-2)', () => {
    const tree = (active: boolean, sheet = false) => (
      <ToastProvider>
        <Text>tab content</Text>
        {sheet ? <ToastSheetHost /> : null}
        <View testID="tab-stack">
          <ToastTabSlot active={active} />
        </View>
      </ToastProvider>
    );

    it('draws the receipt in the tab bar\'s stack, in flow, with no button', async () => {
      const { getByTestId, getAllByTestId, queryByTestId } = await render(tree(true));
      await act(async () => {
        showToast('Upper A discarded', { testID: 'train-toast' });
      });
      expect(getAllByTestId('train-toast')).toHaveLength(1);
      const card = within(getByTestId('tab-stack')).getByTestId('train-toast');
      expect(card).toHaveTextContent('Upper A discarded');
      // Not floating over the screen: laid out in the stack.
      let node = card.parent;
      while (node && StyleSheet.flatten(node.props.style)?.position == null) node = node.parent;
      expect(StyleSheet.flatten(node?.props.style).position).toBe('relative');
      expect(queryByTestId('toast-dismiss')).toBeNull();
      // A screen reader can still take it away.
      await act(async () => {
        card.props.onAccessibilityAction({ nativeEvent: { actionName: 'dismiss' } });
      });
      expect(queryByTestId('train-toast')).toBeNull();
    });

    it('keeps an Undo in the slot', async () => {
      const { getByTestId } = await render(tree(true));
      await act(async () => {
        showToast('Set removed', { action: { label: 'Undo', onPress: () => {} } });
      });
      expect(within(getByTestId('tab-stack')).getByTestId('toast-action')).toBeTruthy();
    });

    // S25 r8 SHELL-7: as wide as the capsule, it read as part of the bar.
    it('insets the card by the screens\' content gutter, not the capsule\'s', async () => {
      const { getByTestId } = await render(tree(true));
      await act(async () => {
        showToast('Upper A discarded', { testID: 'train-toast' });
      });
      let node = getByTestId('train-toast').parent;
      while (node && StyleSheet.flatten(node.props.style)?.position !== 'relative') node = node.parent;
      expect(StyleSheet.flatten(node?.props.style).paddingHorizontal).toBe(24);
    });

    it('an inactive slot (a route pushed over the tabs) leaves the toast to the root host, with Dismiss', async () => {
      const { getByTestId } = await render(tree(false));
      await act(async () => {
        showToast('Saved', { testID: 'receipt' });
      });
      expect(within(getByTestId('tab-stack')).queryByTestId('receipt')).toBeNull();
      expect(getByTestId('receipt')).toBeTruthy();
      expect(getByTestId('toast-dismiss')).toBeTruthy();
    });

    it('an open sheet still draws it, not the slot', async () => {
      const { getAllByTestId, getByTestId } = await render(tree(true, true));
      await act(async () => {
        showToast('Saved', { testID: 'receipt' });
      });
      expect(getAllByTestId('receipt')).toHaveLength(1);
      expect(within(getByTestId('tab-stack')).queryByTestId('receipt')).toBeNull();
    });
  });

  // S25 r8 SHELL-6: the discard receipt's Undo — the delete waits on the toast.
  describe('onGone', () => {
    const tree = () => (
      <ToastProvider>
        <Text>app</Text>
      </ToastProvider>
    );

    it('runs once when the toast times out, never when its action ran', async () => {
      const onGone = jest.fn();
      const onUndo = jest.fn();
      const { getByTestId } = await render(tree());
      await act(async () => {
        showToast('Upper A discarded', { action: { label: 'Undo', onPress: onUndo }, onGone });
      });
      await act(async () => {
        fireEvent.press(getByTestId('toast-action'));
        jest.advanceTimersByTime(10);
      });
      expect(onUndo).toHaveBeenCalledTimes(1);
      expect(onGone).not.toHaveBeenCalled();

      const onGone2 = jest.fn();
      await act(async () => {
        showToast('Upper A discarded', { action: { label: 'Undo', onPress: onUndo }, onGone: onGone2 });
      });
      await act(async () => {
        jest.advanceTimersByTime(5001);
      });
      await act(async () => {
        jest.advanceTimersByTime(10);
      });
      expect(onGone2).toHaveBeenCalledTimes(1);
    });

    it('runs when a newer toast replaces it, or it is swiped or dismissed', async () => {
      const onGone = jest.fn();
      await render(tree());
      await act(async () => {
        showToast('Upper A discarded', { action: { label: 'Undo', onPress: () => {} }, onGone });
        showToast('Saved');
        jest.advanceTimersByTime(10);
      });
      expect(onGone).toHaveBeenCalledTimes(1);

      const onHidden = jest.fn();
      await act(async () => {
        showToast('Upper A discarded', { testID: 'gone', action: { label: 'Undo', onPress: () => {} }, onGone: onHidden });
      });
      await act(async () => {
        hideToast('gone');
        jest.advanceTimersByTime(10);
      });
      expect(onHidden).toHaveBeenCalledTimes(1);
    });
  });
});
