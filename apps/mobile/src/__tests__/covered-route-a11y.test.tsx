/**
 * S25 device pass (OnePlus, accessibility tree): with the native formSheet up,
 * the screen dimmed behind it stayed in TalkBack's tree, because Android keeps a
 * formSheet in the same window. A route that is not the focused one hides its
 * content from accessibility; the focused route never does.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { Text } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { HorizontalSafeArea } from '@/lib/content-width';
import { ThemeProvider } from '@/lib/theme-context';

describe('a covered route is hidden from the screen reader', () => {
  it('hides the content of a covered route', async () => {
    await render(
      <ThemeProvider>
      <HorizontalSafeArea covered>
        <Text testID="under">Under the sheet</Text>
      </HorizontalSafeArea>
      </ThemeProvider>,
    );
    // The provider renders its children only once it has measured, which a test
    // renderer never does, so read the wrapper's own prop.
    expect((screen.toJSON() as { props: Record<string, unknown> }).props.importantForAccessibility).toBe('no-hide-descendants');
  });

  it('keeps the focused route reachable', async () => {
    await render(
      <ThemeProvider>
      <HorizontalSafeArea>
        <Text testID="top">On top</Text>
      </HorizontalSafeArea>
      </ThemeProvider>,
    );
    expect((screen.toJSON() as { props: Record<string, unknown> }).props.importantForAccessibility).toBe('auto');
  });

  it('the root stack marks every non-sheet route covered when it is not focused, on Android only', () => {
    const src = readFileSync(join(__dirname, '..', 'app', '_layout.tsx'), 'utf8');
    expect(src).toMatch(/covered=\{Platform\.OS === 'android' && !navigation\.isFocused\(\)\}/);
  });
});
