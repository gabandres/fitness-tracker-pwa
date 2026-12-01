import { render } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';
import * as RN from 'react-native';
import { AdaptiveRow } from '@/components/AdaptiveRow';

/** S25X-AX-1: a caller style that sets `flexDirection: 'row'` must not stop the
 *  row from stacking at large text — the component owns the direction. */
function flat(node: { props: { style: unknown } }) {
  return StyleSheet.flatten(node.props.style as never) as { flexDirection?: string; alignItems?: string };
}

describe('AdaptiveRow', () => {
  afterEach(() => jest.restoreAllMocks());

  function at(fontScale: number) {
    jest.spyOn(RN, 'useWindowDimensions').mockReturnValue({ width: 390, height: 844, scale: 3, fontScale });
  }

  it('stacks at large text even when the caller style says row', async () => {
    at(2);
    const ui = await render(
      <AdaptiveRow testID="r" style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text>a</Text>
        <Text>b</Text>
      </AdaptiveRow>,
    );
    expect(flat(ui.getByTestId('r') as never)).toMatchObject({ flexDirection: 'column', alignItems: 'flex-start' });
  });

  it('is a row at default text', async () => {
    at(1);
    const ui = await render(
      <AdaptiveRow testID="r">
        <Text>a</Text>
      </AdaptiveRow>,
    );
    expect(flat(ui.getByTestId('r') as never).flexDirection).toBe('row');
  });
});
