import { type AccessibilityActionEvent, StyleSheet, Text, View } from 'react-native';
import { addDays, calendarDateKey, parseYmd } from '@macrolog/core';
import { useLocale, useT } from '@/i18n';
import { formatDate } from '@/lib/date-format';
import { useStacked } from '@/lib/font-scale';
import * as haptics from '@/lib/haptics';
import { PressScale } from '@/lib/motion';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { font, radius, space, TARGET } from '@/theme';
import { NativeDateField, hasNativeDateField } from '@/components/NativeDatePicker';
import { BodyIcon } from './BodyIcon';

/**
 * Which day a weigh-in or measurement belongs to — FastSheet's day row,
 * reused for the same reason it exists there (Body review, U2/U9).
 *
 * The weigh-in sheet could only write TODAY, so the morning someone forgot to
 * log had no way back short of a past row that did not exist yet. "Which day"
 * has two or three plausible answers and a stepper answers it in one tap,
 * without a native date picker — which would move the Expo fingerprint and
 * strand every later fix to this screen behind two store binaries (see the
 * FastSheet header for the full reasoning).
 *
 * Bounded at `maxKey` (today: nobody weighed themselves tomorrow, and a future
 * weigh-in drags the regression's x range — `isStorableWeighInDate`) and at
 * `minKey`. The 44 pt targets are the floor FastSheet's own 28 pt steppers
 * missed (A7).
 *
 * The day itself is ADJUSTABLE to a screen reader (Body re-score): swipe up
 * for a later day, down for an earlier one, the way VoiceOver steps a picker
 * — rather than three separate stops (back, an inert label, forward) to move
 * one day. The two buttons stay for everyone else and for Switch Control.
 * On the native picker (1.2.5) the picker is the element instead: it is not
 * adjustable, but the ±1 buttons either side remain, and its label says "Today".
 */
export function DayStepper({
  dateKey,
  onChange,
  maxKey,
  minKey,
  testIDPrefix,
  titleSaysToday = false,
}: {
  dateKey: string;
  onChange: (next: string) => void;
  maxKey: string;
  minKey?: string;
  testIDPrefix: string;
  /** The sheet's title already names today ("Today's weight"): no "Today"
   *  caption under the pill as well (S25 r22 BW-1, the day said three times). */
  titleSaysToday?: boolean;
}) {
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  // At large text the day takes its own line and the two steppers share the
  // one under it (S25 AX-11): the native compact picker does not shrink, and
  // squeezed between the chevrons at AX sizes it drew over both.
  const stacked = useStacked();
  const canBack = minKey == null || dateKey > minKey;
  const canForward = dateKey < maxKey;
  const label = dateKey === maxKey ? t('body.today') : formatDate(parseYmd(dateKey), locale, { weekday: 'short', month: 'short', day: 'numeric' });

  function step(delta: number) {
    haptics.tap();
    onChange(calendarDateKey(addDays(parseYmd(dateKey), delta)));
  }

  function onAccessibilityAction(e: AccessibilityActionEvent) {
    if (e.nativeEvent.actionName === 'increment' && canForward) step(1);
    else if (e.nativeEvent.actionName === 'decrement' && canBack) step(-1);
  }

  const prev = (
    <PressScale
      scaleTo={0.9}
      style={[styles.btn, !canBack && styles.btnOff]}
      onPress={() => canBack && step(-1)}
      disabled={!canBack}
      accessibilityRole="button"
      accessibilityLabel={t('fast.dayEarlier')}
      accessibilityState={{ disabled: !canBack }}
      testID={`${testIDPrefix}-day-prev`}
    >
      <BodyIcon sf="chevron.left" ion="chevron-back" size={DAY_STEP_ICON} color={colors.ink} />
    </PressScale>
  );
  // The day itself: the platform's date picker where the binary has one
  // (S20) — a distant day is one pick, not thirty taps — with the ±1
  // steppers either side for the common yesterday.
  const day = hasNativeDateField ? (
    <View style={stacked ? styles.nativeStacked : styles.native}>
      <NativeDateField
        mode="date"
        value={parseYmd(dateKey)}
        onChange={(d) => onChange(calendarDateKey(d))}
        maximumDate={parseYmd(maxKey)}
        minimumDate={minKey ? parseYmd(minKey) : null}
        // The compact picker speaks its own value ("Oct 5, 2026"), which
        // lost the "Today" the stepped label says (re-score 3, A11y); the
        // label carries it. A past day needs nothing — the value IS it.
        accessibilityLabel={dateKey === maxKey ? `${t('entry.date')}, ${label}` : t('entry.date')}
        testID={`${testIDPrefix}-day`}
        // The field spans the slot between the steppers, as Edit entry's does.
        // It did not decide UIKit's format (r4's guess): the native view sizes
        // itself, and pt-BR read "13/12/2026" on both sheets in r5. pt-BR's
        // label is now drawn by `NativeDateField` (`drawsOwnPillLabel`).
        style={styles.field}
      />
      {/* "Today" in sight under the pill (S25 r7 BD-2, partly): the iOS pill
          writes "Dec 1, 2026" in UIKit's own format and never says Today.
          The pill's text is native; a label over it would be a custom
          picker. Spoken by the field's own label, so hidden here. */}
      {dateKey === maxKey && !titleSaysToday ? (
        <Text
          style={styles.todayCaption}
          // Capped (UX r2 ignia-s-measure-P-MOB-A39-1): at AX5 the caption
          // alone was a line as tall as the pill over it, in a sheet whose
          // fields had no room left above the keypad.
          maxFontSizeMultiplier={1.5}
          accessibilityElementsHidden
          importantForAccessibility="no"
          testID={`${testIDPrefix}-day-today`}
        >
          {label}
        </Text>
      ) : null}
    </View>
  ) : (
    <Text
      style={styles.text}
      accessible
      accessibilityRole="adjustable"
      // "Date, Today, adjustable" — the day is the VALUE, so the label is
      // only what it is a value of (it read "Day: Today" before it moved).
      accessibilityLabel={t('entry.date')}
      accessibilityValue={{ text: label }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={onAccessibilityAction}
      testID={`${testIDPrefix}-day`}
    >
      {label}
    </Text>
  );
  const next = (
    <PressScale
      scaleTo={0.9}
      style={[styles.btn, !canForward && styles.btnOff]}
      onPress={() => canForward && step(1)}
      disabled={!canForward}
      accessibilityRole="button"
      accessibilityLabel={t('fast.dayLater')}
      accessibilityState={{ disabled: !canForward }}
      testID={`${testIDPrefix}-day-next`}
    >
      <BodyIcon sf="chevron.right" ion="chevron-forward" size={DAY_STEP_ICON} color={colors.ink} />
    </PressScale>
  );

  if (stacked) {
    return (
      <View style={styles.stack}>
        <View style={styles.stackDay}>{day}</View>
        <View style={styles.row}>
          {prev}
          {next}
        </View>
      </View>
    );
  }
  return (
    <View style={styles.row}>
      {prev}
      {day}
      {next}
    </View>
  );
}

/**
 * The ‹ › day button's look, shared with Edit entry's date row (UX r2
 * ignia-s-entry-edit-U-OTHER-1: rounded squares there, circles here — one
 * control, two shapes). Exported for that one caller.
 */
export const dayStepButtonStyle = (colors: Theme['colors']) =>
  ({
    minWidth: TARGET,
    minHeight: TARGET,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.lineStrong,
  }) as const;
/** The chevron's size inside it. */
export const DAY_STEP_ICON = 18;

const createStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
    stack: { gap: space.sm },
    stackDay: { alignItems: 'center' },
    btn: dayStepButtonStyle(colors),
    btnOff: { opacity: 0.35 },
    native: { flex: 1, alignItems: 'center' },
    // No `flex: 1` in a column: it resolves to a zero basis there and the
    // picker collapses (the 2026-08-05 measurement-field bug).
    nativeStacked: { alignSelf: 'stretch', alignItems: 'center' },
    field: { alignSelf: 'stretch' },
    todayCaption: { fontSize: font.small, color: colors.muted, textAlign: 'center', marginTop: 2 },
    text: { flexShrink: 1, textAlign: 'center', fontSize: font.body, color: colors.ink, fontWeight: '700' },
  });
