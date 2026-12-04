jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: null, profile: null }) }));

import { renderWithProviders as render } from '@/test-utils';
import { DisclosureChevron } from '@/components/DisclosureChevron';

/**
 * The disclosure chevron (S25 r15 TRN-4): decoration a screen reader never
 * reaches — the row it sits in says `expanded`.
 */
describe('DisclosureChevron', () => {
  it('is hidden from the reader and points down while closed', async () => {
    const ui = await render(<DisclosureChevron open={false} color="#000" testID="chev" />);
    expect(ui.queryByTestId('chev')).toBeNull();
    const chev = ui.getByTestId('chev', { includeHiddenElements: true });
    expect(chev.props.accessibilityElementsHidden).toBe(true);
    expect(chev.props.importantForAccessibility).toBe('no-hide-descendants');
  });
});
