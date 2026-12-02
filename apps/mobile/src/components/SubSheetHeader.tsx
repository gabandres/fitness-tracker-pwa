import type { ReactNode, Ref } from 'react';
import { Text } from 'react-native';
import { SheetHeader } from '@/components/SheetHeader';
import { useT } from '@/i18n';

/**
 * The header of a screen INSIDE the add sheet — Write it in, Describe a meal,
 * Build a recipe, Import from a link (S25 ADD-5). Each one returns to the
 * search it came from, and the four said it four ways: a back chevron over a
 * centred title on one, "Cancel" beside a left title on three. Cancel was the
 * wrong word too — nothing is cancelled, the search and its query are kept.
 *
 * A screen with nowhere to go back to (editing an entry) passes `onClose`
 * instead and draws Cancel in the same place (S25 r5 SHEET-1): that sheet had
 * only its grabber as a way out.
 *
 * A screen with both (S25 r6 TL-8) draws ‹ left and Cancel right, the iOS
 * pushed-sheet shape: ‹ steps back to the search, Cancel closes the whole
 * sheet — a pushed step used to offer only ‹, so leaving took two taps.
 *
 * Drawn BY `SheetHeader` since S25 r7 TL-8: same row, same title size, same
 * button metrics as every other sheet's header — it had its own smaller title
 * and its own spacing, one of five header shapes the graders counted.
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
  const cancel = onClose ? { label: t('common.cancel'), onPress: onClose, testID: closeTestID } : undefined;
  return (
    <SheetHeader
      title={title}
      titleRef={titleRef}
      leading={onBack ? { label: t('common.back'), icon: 'back', onPress: onBack, testID: backTestID } : cancel}
      trailing={!trailing && onBack && cancel ? { ...cancel, quiet: true } : undefined}
      trailingNode={trailing}
    />
  );
}
