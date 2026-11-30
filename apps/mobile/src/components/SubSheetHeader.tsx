import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReactNode, Ref } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useT } from '@/i18n';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { font, space, TARGET } from '@/theme';

/**
 * The header of a screen INSIDE the add sheet — Write it in, Describe a meal,
 * Build a recipe, Import from a link (S25 ADD-5). Each one returns to the
 * search it came from, and the four said it four ways: a back chevron over a
 * centred title on one, "Cancel" beside a left title on three. Cancel was the
 * wrong word too — nothing is cancelled, the search and its query are kept.
 * One shape now: ‹ then the title, which wraps rather than pushing the control
 * off the row at large text (S25 AX-5).
 */
export function SubSheetHeader({
  title,
  onBack,
  titleRef,
  backTestID,
  trailing,
}: {
  title: string;
  /** Back to the search. Absent: no control (editing an entry has nowhere to go back to). */
  onBack?: () => void;
  titleRef?: Ref<Text>;
  backTestID?: string;
  /** A second, in-screen action on the right ("Start over"). */
  trailing?: ReactNode;
}) {
  const t = useT();
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  return (
    <View style={styles.head}>
      {onBack ? (
        <TouchableOpacity
          onPress={onBack}
          style={styles.back}
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
          testID={backTestID}
        >
          <Ionicons name="chevron-back" size={22} color={colors.ink} />
        </TouchableOpacity>
      ) : null}
      <Text ref={titleRef} style={styles.title} accessibilityRole="header" maxFontSizeMultiplier={1.6}>
        {title}
      </Text>
      {trailing}
    </View>
  );
}

const createStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    head: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: TARGET },
    // A full platform target; the chevron sits at the sheet's text edge.
    back: { width: TARGET, height: TARGET, alignItems: 'flex-start', justifyContent: 'center', marginLeft: -space.xs },
    title: { flex: 1, fontSize: font.h3, fontWeight: '800', color: colors.ink },
  });
