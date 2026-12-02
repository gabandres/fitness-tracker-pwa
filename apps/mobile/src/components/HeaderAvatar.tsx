import { router } from 'expo-router';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Glyph } from '@/components/charts/Glyph';
import { HEADER_ICON_SIZE } from '@/components/HeaderIconButton';
import { useT } from '@/i18n';
import { ACCESSIBILITY_FONT_SCALE, useStacked } from '@/lib/font-scale';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { font, TARGET } from '@/theme';

/**
 * The Settings button, top-right on every primary screen, so Settings is always
 * one tap away.
 *
 * It was the account avatar — a provider photo or the initials ("DT") — with a
 * 12 pt gear badge on its corner (S25 SET-6). Graders and testers still read
 * the monogram as "who I am", not "where Settings is", and it was the only way
 * in (S25 R3 SHELL-2). It is a gear now. Since r6 SHELL-3 it is drawn as
 * its neighbours are (`HeaderIconButton`: the "?", Today's calendar): the
 * same glyph size and colour, no ringed circle — beside the plain "?", the
 * filled disc read as a different kind of control. The
 * component keeps its name and `settings-open` testID because every tab and
 * test imports it; its spoken name is "Settings".
 *
 * The button is a full platform target. At accessibility text sizes the word
 * itself shows under the circle (S25 R2 settings discovery). Capped at 1.3× —
 * it is chrome, and the header row has to keep its title. The hint says what
 * is behind it.
 */
export function HeaderAvatar() {
  const t = useT();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const showWord = useStacked(ACCESSIBILITY_FONT_SCALE);

  return (
    <TouchableOpacity
      onPress={() => router.push('/settings')}
      testID="settings-open"
      style={styles.target}
      accessibilityRole="button"
      accessibilityLabel={t('nav.settings')}
      accessibilityHint={t('nav.settingsHint')}
      // The glyph does not grow with Dynamic Type, so iOS's large-content
      // viewer (long-press at accessibility sizes) is how it gets bigger.
      accessibilityShowsLargeContentViewer
      accessibilityLargeContentTitle={t('nav.settings')}
    >
      <View style={styles.face} testID="settings-open-gear">
        <Glyph ios="gearshape" android="settings-outline" size={HEADER_ICON_SIZE} color={colors.muted} />
      </View>
      {showWord ? (
        <Text style={styles.word} maxFontSizeMultiplier={1.3} numberOfLines={1} testID="settings-open-word">
          {t('nav.settings')}
        </Text>
      ) : null}
    </TouchableOpacity>
  );
}

// `flexShrink: 0` is load-bearing, not defensive tidiness. This sits last in a
// `space-between` header row, so when that row overflows it is this button that
// gets squeezed — and it is the ONLY entry point to Settings on every primary
// screen. Measured on a OnePlus 8T (360dp) 2026-09-04: the Today header needed
// 1,200px of a 1,080px screen and the avatar rendered 54px wide against its
// declared 102px. A control must never be what gives.
const createStyles = ({ colors }: Theme) => StyleSheet.create({
  target: { minWidth: TARGET, minHeight: TARGET, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  face: { flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  word: { fontSize: font.tiny, color: colors.ink, fontWeight: '700', marginTop: 6 },
});
