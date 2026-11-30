import { fireEvent } from '@testing-library/react-native';

/**
 * Tick the 16+ attestation if the plan step shows it.
 *
 * Since S25 (FR-8) an age of 16+ on the body step IS the attestation, so the
 * checkbox only appears on the plan step of a first run whose body step was
 * skipped. Flows that skip the body call this before Save; on a redo, or after
 * a typed age, it finds nothing and does nothing.
 */
export async function attestIfAsked<T extends { props: { accessibilityState?: { checked?: unknown } } }>(screen: {
  queryByTestId: (id: string) => T | null;
}): Promise<void> {
  const box = screen.queryByTestId('onboarding-age-attest');
  if (box && !box.props.accessibilityState?.checked) await fireEvent.press(box as never);
}
