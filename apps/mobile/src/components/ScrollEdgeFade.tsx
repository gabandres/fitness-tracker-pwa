import { StyleSheet, View } from 'react-native';

/** Band height and its steps: 7 bands of 4pt, from nearly clear to nearly solid. */
const STEPS = [0.1, 0.25, 0.4, 0.55, 0.7, 0.82, 0.92];
const BAND = 4;
export const SCROLL_EDGE_FADE_HEIGHT = STEPS.length * BAND;

/**
 * A soft bottom edge for a scroll view that ends at a pinned bar (S25 r13
 * LOG-3) — the iOS 26 scroll-edge effect, drawn without a gradient library.
 *
 * Without it a row straddling the edge reads as cut off by the bar ("the Time
 * row is clipped under Add", three rounds running): padding can let the row
 * scroll clear, but whatever rests at the edge is sliced. Faded, it reads as
 * "more below". Place it straight AFTER the ScrollView: the negative margin
 * lays it over the view's last `SCROLL_EDGE_FADE_HEIGHT` points without a
 * wrapper (which would change how the form shrinks for the keyboard). Shown
 * only while content continues below; touches and the screen reader pass
 * through.
 */
export function ScrollEdgeFade({ color, visible, testID }: { color: string; visible: boolean; testID?: string }) {
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.wrap, !visible && styles.hidden]}
      testID={testID}
    >
      {STEPS.map((o) => (
        <View key={o} style={[styles.band, { backgroundColor: color, opacity: o }]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { height: SCROLL_EDGE_FADE_HEIGHT, marginTop: -SCROLL_EDGE_FADE_HEIGHT },
  hidden: { opacity: 0 },
  band: { height: BAND },
});
