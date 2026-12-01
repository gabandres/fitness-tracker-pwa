import { StyleSheet, Text, View } from 'react-native';
import { useT } from '@/i18n';
import { useThemedStyles, type Theme } from '@/lib/theme-context';
import { StubLabel } from '@/components/StubLabel';
import { font, space, TARGET } from '@/theme';
import { PressScale } from '@/lib/motion';
import * as haptics from '@/lib/haptics';

/**
 * The body of a Trends **stub row** — Sleep, Fasting, Water below their bar
 * (ADR-0034: a stub row must act, and must not lie about why it is empty).
 *
 * The sentence takes the full width on its own line and the two actions sit
 * under it (S25 r5 TR-8). Side by side, "Fasting · start one on Today and it
 * shows up here" was squeezed into two cramped lines beside "Open Today | Hide".
 * The three cards drew the identical row, so it is one component now.
 *
 * The two actions stay separate touchables, never nested: they are opposites
 * (go / hide), and nesting one in another makes which fired depend on a few
 * pixels. Each is a full 44/48 target.
 */
export function TrendsStubRow({
  label,
  goLabel,
  onGo,
  onHide,
  testIDPrefix,
}: {
  label: string;
  goLabel: string;
  onGo: () => void;
  onHide: () => void;
  /** `fasting` → `fasting-empty-link`, `fasting-stub-dismiss`. */
  testIDPrefix: string;
}) {
  const t = useT();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.col}>
      <StubLabel text={label} />
      <View style={styles.actions}>
        <PressScale
          style={styles.go}
          accessibilityRole="link"
          testID={`${testIDPrefix}-empty-link`}
          onPress={() => {
            haptics.tap();
            onGo();
          }}
        >
          {/* The destination in words, not a chevron beside "Hide" (S25 r2
              TB-12): two trailing glyphs read as one control with two ends. */}
          <Text style={styles.goText}>{goLabel}</Text>
        </PressScale>
        <PressScale
          style={styles.hide}
          testID={`${testIDPrefix}-stub-dismiss`}
          accessibilityRole="button"
          accessibilityLabel={t('trends.stubDismiss')}
          onPress={() => {
            haptics.tap();
            onHide();
          }}
        >
          <Text style={styles.hideText}>{t('trends.stubHide')}</Text>
        </PressScale>
      </View>
    </View>
  );
}

const createStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    col: { paddingTop: space.md, gap: 2 },
    actions: { flexDirection: 'row', alignItems: 'center', gap: space.md },
    go: { minHeight: TARGET, justifyContent: 'center' },
    goText: { fontSize: font.small, color: colors.teal, fontWeight: '700' },
    hide: { minHeight: TARGET, minWidth: TARGET, justifyContent: 'center', alignItems: 'center', paddingHorizontal: space.sm },
    hideText: { fontSize: font.small, color: colors.muted, fontWeight: '600' },
  });
