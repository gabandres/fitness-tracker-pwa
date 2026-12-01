import { render } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';
import { AdaptiveRow } from '@/components/AdaptiveRow';

/** S25X-AX-1: a caller style that sets `flexDirection: 'row'` must not stop the
 *  row from stacking at large text — the component owns the direction. The
 *  `threshold` prop stands in for the font scale: 0 always stacks, 99 never. */
function flat(node: unknown) {
  return StyleSheet.flatten((node as { props: { style: never } }).props.style) as {
    flexDirection?: string;
    alignItems?: string;
  };
}

describe('AdaptiveRow', () => {
  it('stacks when stacked even if the caller style says row', async () => {
    const ui = await render(
      <AdaptiveRow testID="r" threshold={0} style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text>a</Text>
        <Text>b</Text>
      </AdaptiveRow>,
    );
    expect(flat(ui.getByTestId('r'))).toMatchObject({ flexDirection: 'column', alignItems: 'flex-start' });
  });

  it('keeps the caller row when not stacked', async () => {
    const ui = await render(
      <AdaptiveRow testID="r" threshold={99} style={{ alignItems: 'baseline' }}>
        <Text>a</Text>
      </AdaptiveRow>,
    );
    expect(flat(ui.getByTestId('r'))).toMatchObject({ flexDirection: 'row', alignItems: 'baseline' });
  });
});
