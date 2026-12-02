import { StyleSheet, Text, View } from 'react-native';
import { Touchable } from './Touchable';
import { TARGET } from './train-styles';
import { useT } from '@/i18n';
import { useStacked } from '@/lib/font-scale';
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
 * 44 pt and carry a role.
 *
 * ONE line (S25 r5 TR-13): "Buzz when rest ends?  Not now  [Continue]". The
 * title, a two-line body and two pill buttons grew the bar to ~210 pt, over
 * the next exercise's card, and its white filled Continue outranked Finish.
 * The body ("even with the screen locked. Nothing else.") is Continue's
 * spoken hint; Continue is outlined, Not now is text. At large text the two
 * buttons go under the question.
 *
 * Shorter still (S25 r7 TRN-3): "Buzz at 0:00?  Not now  [Yes]". "Buzz when
 * rest ends?" wrapped to two lines beside the buttons, and the taller bar
 * covered the next card's title. "Yes" is not the system dialog's "Allow".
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
  const stacked = useStacked();
  return (
    <View style={[styles.wrap, stacked && styles.wrapStacked]} testID="rest-notify-prompt">
      <Text style={[styles.title, !stacked && styles.titleInline]} accessibilityRole="header">{t('train.restNotify.title')}</Text>
      <View style={styles.row}>
        <Touchable
          style={styles.quiet}
          hitSlop={SLOP}
          onPress={onNotNow}
          accessibilityRole="button"
          testID="rest-notify-not-now"
        >
          <Text style={styles.quietText}>{t('train.restNotify.notNow')}</Text>
        </Touchable>
        <Touchable
          style={styles.go}
          hitSlop={SLOP}
          onPress={() => {
            haptics.tap();
            onAllow();
          }}
          accessibilityRole="button"
          accessibilityHint={t('train.restNotify.body')}
          testID="rest-notify-allow"
        >
          <Text style={styles.goText}>{t('train.restNotify.allow')}</Text>
        </Touchable>
      </View>
    </View>
  );
}

/** The buttons are drawn 34 pt tall and reach 44 pt by hitSlop (S25 r6
 *  TR-9): drawn at 44, the offer plus the bar stood ~127 pt and covered the
 *  next card's title. The slop stays inside the bar's own padding. */
const DRAWN = 34;
const SLOP = { top: (TARGET - DRAWN) / 2, bottom: (TARGET - DRAWN) / 2, left: 4, right: 4 };

const createStyles = ({ colors }: Theme) => StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingBottom: space.xs,
    marginBottom: space.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.faint,
  },
  wrapStacked: { flexDirection: 'column', alignItems: 'stretch', gap: space.xs },
  title: { fontSize: font.small, fontWeight: '700', color: colors.onInk },
  titleInline: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  quiet: {
    minHeight: DRAWN,
    minWidth: TARGET,
    paddingHorizontal: space.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quietText: { fontSize: font.small, fontWeight: '700', color: colors.onInk, opacity: 0.85, textAlign: 'center' },
  // Outlined: the bar's own ±30 s buttons' edge (`faint` on `ink`, 3.3:1 or
  // better), so it is a control and not the screen's loudest one.
  go: {
    minHeight: DRAWN,
    minWidth: TARGET,
    borderWidth: 1,
    borderColor: colors.onInk,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  goText: { fontSize: font.small, fontWeight: '800', color: colors.onInk, textAlign: 'center' },
});
