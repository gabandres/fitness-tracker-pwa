/**
 * The native header's options, for screens that put a control in it
 * (`navigation.setOptions({ headerRight })`, e.g. `useHeaderSave`). A test
 * that mocks `expo-router/react-navigation` routes `setOptions` here and
 * renders `<HeaderSlot />` beside the screen, so the header's Save can be
 * found and pressed like any other element:
 *
 *   jest.mock('expo-router/react-navigation', () => ({
 *     useNavigation: () => ({ dispatch: mockDispatch, setOptions: require('@/test-support/native-header').setHeaderOptions }),
 *     usePreventRemove: …,
 *   }));
 *   render(<><DailyTargets /><HeaderSlot /></>);
 */
import { type ReactNode, useSyncExternalStore } from 'react';

type Options = { headerRight?: () => ReactNode };

let options: Options = {};
const listeners = new Set<() => void>();

export function setHeaderOptions(next: Options): void {
  options = { ...options, ...next };
  listeners.forEach((l) => l());
}

export function resetHeaderOptions(): void {
  options = {};
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** Renders whatever the screen last put in its header's right slot. */
export function HeaderSlot() {
  const o = useSyncExternalStore(subscribe, () => options);
  return o.headerRight ? <>{o.headerRight()}</> : null;
}
