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
 *
 * A screen with nowhere to go back to (editing an entry) passes `onClose`
 * instead and draws Cancel in the same place (S25 r5 SHEET-1): that sheet had
 * only its grabber as a way out.
 *
 * A screen with both (S25 r6 TL-8) draws ‹ left and Cancel right, the iOS
 * pushed-sheet shape: ‹ steps back to the search, Cancel closes the whole
 * sheet — a pushed step used to offer only ‹, so leaving took two taps.
 */
export function SubSheetHeader({
  title,
  onBack,
  onClose,
  titleRef,
  backTestID,
  closeTestID,
  trailing,
}: {
  title: string;
  /** Back to the search. Absent: no control (editing an entry has nowhere to go back to). */
  onBack?: () => void;
  /** Close the sheet — Cancel: top left where there is no `onBack`, top
   *  right beside one (unless a `trailing` action takes that place). */
  onClose?: () => void;
  titleRef?: Ref<Text>;
  backTestID?: string;
  closeTestID?: string;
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
      ) : onClose ? (
        <TouchableOpacity onPress={onClose} style={styles.close} accessibilityRole="button" testID={closeTestID}>
          <Text style={styles.closeText} maxFontSizeMultiplier={1.6} numberOfLines={1}>
            {t('common.cancel')}
          </Text>
        </TouchableOpacity>
      ) : null}
      <Text ref={titleRef} style={styles.title} accessibilityRole="header" maxFontSizeMultiplier={1.6}>
        {title}
      </Text>
      {trailing ??
        (onBack && onClose ? (
          <TouchableOpacity onPress={onClose} style={styles.closeTrailing} accessibilityRole="button" testID={closeTestID}>
            <Text style={styles.closeText} maxFontSizeMultiplier={1.6} numberOfLines={1}>
              {t('common.cancel')}
            </Text>
          </TouchableOpacity>
        ) : null)}
    </View>
  );
}

const createStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    head: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: TARGET },
    // A full platform target; the chevron sits at the sheet's text edge.
    back: { width: TARGET, height: TARGET, alignItems: 'flex-start', justifyContent: 'center', marginLeft: -space.xs },
    // Cancel as `SheetHeader` draws it, with its second gap before the title.
    close: { minWidth: TARGET, minHeight: TARGET, justifyContent: 'center', marginRight: space.sm },
    closeTrailing: { minWidth: TARGET, minHeight: TARGET, justifyContent: 'center', alignItems: 'flex-end' },
    closeText: { fontSize: font.body, color: colors.teal, fontWeight: '600' },
    title: { flex: 1, fontSize: font.h3, fontWeight: '800', color: colors.ink },
  });
