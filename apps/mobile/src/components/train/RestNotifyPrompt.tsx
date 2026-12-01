import { StyleSheet, Text, View } from 'react-native';
import { Touchable } from './Touchable';
import { TARGET } from './train-styles';
import { useT } from '@/i18n';
import * as haptics from '@/lib/haptics';
import { useThemedStyles, type Theme } from '@/lib/theme-context';
import { font, radius, space } from '@/theme';

/**
 * The one-time "get a buzz when rest is over" priming (UX_AUDIT S18-10),
 * drawn INSIDE the rest bar (S25 r4 TR-1).
 *
 * It was a bottom sheet that rose over the set rows at the first tick — the
 * rows the lifter had just ticked and was about to log again. Here it sits on
 * the bar that is counting the rest it is about, and the rows stay in view.
 * The OS dialog follows Continue; the caller owns that call and the stored
 * "shown" flag (`rest-notify-priming.ts`), so this component is pure UI.
 *
 * "Continue", not "Allow" (A46): a pre-prompt must not wear the system
 * dialog's own button, or the real one reads as a second ask. "Not now" stays
 * (ADR-0049) and is a real answer, recorded the same as Continue. Both are
 * 44 pt and carry a role. On the bar's `ink`: `onInk` text, and Continue is
 * the one filled control.
 */
export function RestNotifyPrompt({
  onAllow,
  onNotNow,
}: {
  onAllow: () => void;
  onNotNow: () => void;
}) {
  const t = useT();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.wrap} testID="rest-notify-prompt">
      <Text style={styles.title} accessibilityRole="header">{t('train.restNotify.title')}</Text>
      <Text style={styles.body}>{t('train.restNotify.body')}</Text>
      <View style={styles.row}>
        <Touchable
          style={styles.quiet}
          onPress={onNotNow}
          accessibilityRole="button"
          testID="rest-notify-not-now"
        >
          <Text style={styles.quietText}>{t('train.restNotify.notNow')}</Text>
        </Touchable>
        <Touchable
          style={styles.go}
          onPress={() => {
            haptics.tap();
            onAllow();
          }}
          accessibilityRole="button"
          testID="rest-notify-allow"
        >
          <Text style={styles.goText}>{t('train.restNotify.allow')}</Text>
        </Touchable>
      </View>
    </View>
  );
}

const createStyles = ({ colors }: Theme) => StyleSheet.create({
  wrap: {
    gap: space.xs,
    paddingBottom: space.sm,
    marginBottom: space.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.faint,
  },
  title: { fontSize: font.body, fontWeight: '800', color: colors.onInk },
  body: { fontSize: font.small, color: colors.onInk, opacity: 0.85, lineHeight: 20 },
  row: { flexDirection: 'row', gap: space.sm, marginTop: space.xs },
  quiet: {
    flex: 1,
    minHeight: TARGET,
    borderWidth: 1,
    // `faint` on `ink`: the rest bar's own button edge (3.3:1 or better).
    borderColor: colors.faint,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quietText: { fontSize: font.body, fontWeight: '700', color: colors.onInk, textAlign: 'center' },
  go: {
    flex: 1,
    minHeight: TARGET,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.onInk,
  },
  goText: { fontSize: font.body, fontWeight: '800', color: colors.ink, textAlign: 'center' },
});
