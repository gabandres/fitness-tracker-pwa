import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SheetTextInput } from '@/components/SheetTextInput';
import {
  type UnitSystem,
  WEIGH_IN_MIN_DATE_KEY,
  bodyWeightUnit,
  checkWeightEntry,
  parseYmd,
  parseWeightToLb,
  previousWeighIn,
  sameDisplayedWeight,
  toDisplayWeight,
  weightBoundsFor,
} from '@macrolog/core';
import { BottomSheet, type SheetCloseVia } from '@/components/BottomSheet';
import { confirm } from '@/components/ConfirmSheet';
import { SheetHeader } from '@/components/SheetHeader';
import { type Locale, useLocale, useT } from '@/i18n';
import { announce } from '@/lib/a11y';
import { useAuth } from '@/lib/auth';
import { homePlanOf, weightAlertsQuiet } from '@macrolog/core';
import { formatDate, formatNumber } from '@/lib/date-format';
import { useDeferredFocus } from '@/lib/use-deferred-focus';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { font, radius, space, TARGET } from '@/theme';
import { DayStepper } from './DayStepper';

/**
 * Weigh-in entry — today's, a past day's, or a missed day's.
 *
 * **Deliberately the same sheet, and the same input rules, as logging water**
 * (`DailyMetrics.tsx`): a prefilled field that selects on focus, a `done`
 * return key that saves, and a note line under the field that says what is
 * about to change (the current value at rest, `from → to` once something is
 * typed, the out-of-range band when it is out of range). What is NOT copied is
 * water's add/set toggle — weight replaces, and "add 5 lb" is not a thing
 * anyone means.
 *
 * What the Body review added (2026-10-04):
 *
 * - **A day stepper** (U2). The sheet could only write today, so a forgotten
 *   morning had no way in. The title names the day being written (C3 / bug 4):
 *   "Edit weigh-in · Sep 28", never "Today" for a past row.
 * - **Display precision** (bug 3). The field is prefilled with the ROUNDED
 *   display value, so a kilogram user opening 180 lb sees 81.6 — which parses
 *   back to 179.897 lb. Compared exactly, the untouched field read
 *   "81.6 → 81.6 kg" and Save rewrote the row with the drifted value. Now
 *   changes are judged at the precision the user can see, and saving an
 *   unchanged value writes nothing.
 * - **An outlier check** (U7). A weight more than `WEIGHT_DELTA_WARN_LB` from
 *   the PREVIOUS weigh-in (not today's — a past-row correction is judged
 *   against its own neighbour) is questioned: the note names the gap and the
 *   button reads "Save anyway" the moment the value is typed. A typo'd 1180
 *   reaching the TDEE regression is the thing `checkWeightEntry`'s `prev`
 *   argument was always for. ONE tap, not two (Body re-score, bug 2): it was
 *   a hidden first tap that only relabelled the button — silently, to
 *   VoiceOver — while the note already told everyone to "tap Save anyway" on
 *   a button that said "Save". The visible, spoken note IS the question.
 * - **Locale prefill** (re-score, bug 8): the field opens on "81,6" in
 *   Brazil, the way the hero and the keypad write it. Parsing takes either.
 * - **Closes on the local write** (bug 2). `onSave` resolves once the weigh-in
 *   is on disk (`pending-body.ts`), not when Firestore answers, so an offline
 *   save no longer leaves a dead button. A failure to even park stays here.
 * - **Native sheet, guarded** (P1 / U10): `fit` detent on iOS, and a swipe
 *   down with typed digits asks before discarding them.
 * - **Remove, here too** (re-score 3): a day that has a weigh-in offers a
 *   destructive "Remove weigh-in" under Save, the way Apple Health's detail
 *   view does — it was reachable only from the row's swipe or menu. No
 *   confirm: the caller's receipt carries Undo, like every Body delete.
 */
/** What the field shows for a stored weight: the display value in the user's
 *  own decimal mark, ungrouped so it parses straight back ("81,6", never
 *  "1.081,6"). */
export function fieldText(lb: number | undefined, unitSystem: UnitSystem, locale: Locale): string {
  return lb != null ? formatNumber(toDisplayWeight(lb, unitSystem), locale, { useGrouping: false, maximumFractionDigits: 1 }) : '';
}

export function WeightSheet({
  visible,
  initialDateKey,
  todayKey,
  weights,
  unitSystem,
  initialText = null,
  onSave,
  onDelete,
  onClose,
  trendLb = null,
}: {
  /** The weight trend now, in lb (Body's "Trend now"): a line under the
   *  note says it, so the sheet says what a weigh-in feeds (S25 r24 BW-2).
   *  Null: no line. */
  trendLb?: number | null;
  visible: boolean;
  /** The day the sheet opens on — a tapped row's, or today. */
  initialDateKey: string;
  todayKey: string;
  /** `dateKey → lb`: prefill for whichever day is selected, and the previous
   *  weigh-in the outlier check compares against. */
  weights: Readonly<Record<string, number>>;
  /** Display/entry unit only. `onSave` always receives POUNDS — see
   *  `body-weight-units.ts` for why the store never learns about kilograms. */
  unitSystem: UnitSystem;
  /** A value to type into the field on open, in the display unit — Siri's
   *  "Log weight" (`AppActionIntents.swift`). Typed, not saved: the field is
   *  dirty, so the note shows `from → to` and the outlier check runs before
   *  anything is written. `null` (the default) opens on the stored value. */
  initialText?: string | null;
  onSave: (weightLb: number, dateKey: string) => Promise<void> | void;
  /** Remove the selected day's weigh-in. The caller closes the sheet and
   *  shows the Undo receipt. Absent = no Remove button. */
  onDelete?: (dateKey: string) => void;
  onClose: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const inputRef = useDeferredFocus(visible);
  const [dateKey, setDateKey] = useState(initialDateKey);
  const [value, setValue] = useState('');
  /** The text the field was last PREFILLED with — "dirty" means it differs. */
  const [prefill, setPrefill] = useState('');
  const [busy, setBusy] = useState(false);
  const [saveErr, setSaveErr] = useState(false);
  /** The faint Save was tapped on the day's own weight, untouched. */
  const [askedNoChange, setAskedNoChange] = useState(false);
  const unit = bodyWeightUnit(unitSystem);
  const bounds = weightBoundsFor(unitSystem);

  const shownText = (lb: number | undefined): string => fieldText(lb, unitSystem, locale);

  // Seeded once per open, from the instant the sheet opened: a weights
  // snapshot landing while the sheet is up must not overwrite typing (the
  // FastSheet seed-effect lesson). So `weights` reaches the seed through a
  // ref — read at open, never a reason to re-run.
  const weightsAtOpen = useRef(weights);
  useEffect(() => {
    weightsAtOpen.current = weights;
  });
  useEffect(() => {
    if (!visible) return;
    const text = fieldText(weightsAtOpen.current[initialDateKey], unitSystem, locale);
    setDateKey(initialDateKey);
    setValue(initialText ?? text);
    setPrefill(text);
    setBusy(false);
    setSaveErr(false);
    setAskedNoChange(false);
  }, [visible, initialDateKey, unitSystem, locale, initialText]);

  function changeDay(next: string) {
    setDateKey(next);
    setSaveErr(false);
    // An untouched field follows the day; typed digits stay — they are the
    // person's, and the day is what they are correcting.
    if (value === prefill) {
      const text = shownText(weights[next]);
      setValue(text);
      setPrefill(text);
    }
  }

  const existing = weights[dateKey] ?? null;
  const prev = previousWeighIn(weights, dateKey);
  const isToday = dateKey === todayKey;
  const dayName = formatDate(parseYmd(dateKey), locale, { month: 'short', day: 'numeric' });

  // `n` is POUNDS from here down, whatever the field says — one conversion, at
  // the boundary, so every check and every call below stays in the stored unit.
  const n = parseWeightToLb(value, unitSystem) ?? Number.NaN;
  const typed = Number.isFinite(n);
  const range = typed ? checkWeightEntry(n) : null;
  const valid = range?.ok === true;
  const outOfRange = value.trim() !== '' && !valid;
  const unchanged = valid && existing != null && sameDisplayedWeight(n, existing, unitSystem);
  const delta = valid && prev ? checkWeightEntry(n, prev.weightLb) : null;
  // The home plan's quiet window (core `home-plan.ts`, 2026-11-18: no weight
  // alerts before 11/26, the first full week home) silences the outlier check.
  const { profile } = useAuth();
  const quiet = weightAlertsQuiet(homePlanOf(profile as { homePlan?: unknown } | null), todayKey);
  const outlier = !quiet && !unchanged && delta?.ok === false && delta.reason === 'large-delta' ? delta : null;
  const dirty = value !== prefill;

  const fmt = (lb: number) => formatNumber(toDisplayWeight(lb, unitSystem), locale);
  const note: { text: string; tone: 'bad' | 'warn' | 'plain' } = outOfRange
    ? { text: t('body.weightRange', { min: bounds.min, max: bounds.max, unit }), tone: 'bad' }
    : outlier && prev
      ? {
          text: t('body.outlier', {
            n: formatNumber(toDisplayWeight(outlier.deltaLb, unitSystem), locale),
            unit,
            date: formatDate(parseYmd(prev.dateKey), locale, { month: 'short', day: 'numeric' }),
          }),
          tone: 'warn',
        }
      : valid && existing != null && !unchanged
        ? { text: t('body.weightPreview', { from: fmt(existing), to: fmt(n), unit }), tone: 'plain' }
        : valid && existing == null && prev
          ? { text: t('body.weightPreview', { from: fmt(prev.weightLb), to: fmt(n), unit }), tone: 'plain' }
          : existing != null
            ? // The field already shows this day's weight; the note says what
              // it is compared with instead (S25 r2 TB-16: "Today: 178.5 lb"
              // under a field reading 178.5).
              { text: prev ? t('body.weightBefore', { n: fmt(prev.weightLb), unit, date: formatDate(parseYmd(prev.dateKey), locale, { month: 'short', day: 'numeric' }) }) : '', tone: 'plain' }
            : prev
              ? { text: t('body.weightLast', { n: fmt(prev.weightLb), unit }), tone: 'plain' }
              : { text: t('body.weightFirst'), tone: 'plain' };

  // Validation is SPOKEN, not only painted (A9). Once per distinct message, so
  // a reader is told when the band is crossed, not on every keystroke inside it.
  const spoken = useRef('');
  useEffect(() => {
    if (!visible) return;
    const msg = note.tone === 'plain' ? '' : note.text;
    if (msg && msg !== spoken.current) announce(msg);
    spoken.current = msg;
  }, [visible, note.tone, note.text]);

  // The one Save rule (S25 r22 SAVE-2): faint while nothing would be saved,
  // as Edit entry, Sleep, Daily targets and About you. The day's own weight,
  // untouched, writes nothing (bug 3 — it used to rewrite 180 as 179.897), so
  // Save waits for a change. A day with no weigh-in yet opens EMPTY (the last
  // weigh-in is only the placeholder, BD-8), so it waits for a number anyway:
  // no same-value-is-a-new-weigh-in exception arises.
  const canSave = valid && !busy && !unchanged;

  async function save() {
    if (!canSave) return;
    setBusy(true);
    setSaveErr(false);
    try {
      await onSave(n, dateKey);
    } catch {
      // Only reachable when the weigh-in could not even be parked on disk —
      // nothing was recorded, so the typed value stays here to retry.
      setSaveErr(true);
      announce(t('body.saveErr'));
    }
    // After the try/catch, not in a `finally`: React Compiler cannot lower a
    // `finally` and skips the whole component. Nothing above can throw past
    // the catch, so this still runs on both paths.
    setBusy(false);
  }

  function requestClose(_via: SheetCloseVia): boolean {
    if (!dirty || busy) {
      onClose();
      return true;
    }
    confirm({
      title: t('body.discardTitle'),
      body: t('body.discardBody'),
      confirmText: t('body.discard'),
      cancelText: t('body.keepEditing'),
      destructive: true,
      onConfirm: onClose,
    });
    return false;
  }

  const title =
    existing != null
      ? isToday
        ? // "Today's weight", not the button's "Update today's weight" — the
          // sheet's NAME, short enough not to wrap beside Cancel and Save
          // (S25 TB-16).
          t('body.weightSheetToday')
        : t('body.editWeighInTitle', { date: dayName })
      : isToday
        ? t('body.logWeight')
        : t('body.logWeighInTitle', { date: dayName });

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      onRequestClose={requestClose}
      native
      detents="fit"
      guarded={dirty}
      backdropTestID="weight-sheet-backdrop"
    >
      {/* A leading Cancel beside the title, the way every Train sheet has a
          visible way out; it takes the same guarded path as a drag or the
          backdrop, so a typed value still asks before it is thrown away. */}
      <View style={styles.sheetHeader}>
        <SheetHeader
          title={title}
          leading={{ label: t('common.cancel'), onPress: () => requestClose('back'), testID: 'weight-cancel' }}
          // Save in the header, as Add measurement has it (S25 r15 BD-1): two
          // Body sheets, two Save patterns. The header is the one the number
          // pad cannot cover. Bold teal when it can save, muted when not. An
          // outlier still says "Save anyway" — the note under the field says
          // why.
          trailing={{
            label: outlier ? t('body.saveAnyway') : t('common.save'),
            onPress: () => void save(),
            disabled: !canSave,
            // A tap on the faint Save over an untouched weight says why,
            // instead of nothing (S25 r22 SAVE-2).
            onDisabledPress:
              unchanged && !busy
                ? () => {
                    setAskedNoChange(true);
                    announce(t('entry.saveHintNoChange'));
                  }
                : undefined,
            accessibilityHint: unchanged ? t('entry.saveHintNoChange') : undefined,
            testID: 'weight-save',
          }}
          testID="weight-title"
        />
      </View>
      <DayStepper
        dateKey={dateKey}
        onChange={changeDay}
        maxKey={todayKey}
        minKey={WEIGH_IN_MIN_DATE_KEY}
        testIDPrefix="weight"
        titleSaysToday={isToday && existing != null}
      />
      <View style={styles.inputRow}>
        <SheetTextInput
          ref={inputRef}
          style={styles.input}
          // The last weigh-in, not a made-up 180 (S25 r8 BD-8): the note under
          // the field names it, and a different number there read as a value.
          placeholder={shownText(prev?.weightLb ?? 180)}
          placeholderTextColor={colors.faint}
          // `decimal-pad` (P4): a weigh-in carries a decimal, and this is the
          // keypad with one and nothing else. Water keeps `number-pad`: same
          // rule (the keypad the values need), different values.
          keyboardType="decimal-pad"
          value={value}
          selectTextOnFocus
          // No keypad "Done" pill (S25 r2 TB-16, r3 BD-4): beside Save it
          // read as a second way to commit. r2 kept
          // `returnKeyType="done"`, and on iOS 26 that is exactly what draws
          // the floating Done over a decimal pad — so iOS gets no return key
          // at all and Save is the one commit. Android's keypad always has an
          // action key; there it is "done" and saves (`onSubmitEditing`).
          returnKeyType={Platform.OS === 'android' ? 'done' : undefined}
          onChangeText={setValue}
          accessibilityLabel={t('body.weightInputA11y', { unit: t(unit === 'kg' ? 'body.unitKgLong' : 'body.unitLbLong') })}
          testID="weight-input"
          onSubmitEditing={save}
        />
        <Text style={styles.inputUnit}>{unit}</Text>
      </View>
      <Text
        style={[styles.sheetNote, note.tone === 'bad' && styles.sheetNoteBad, note.tone === 'warn' && styles.sheetNoteWarn]}
        testID="weight-note"
      >
        {note.text}
      </Text>
      {/* The number a weigh-in moves (S25 r24 BW-2): Save said nothing of
          the trend; the receipt after it ("Saved · trend −0.2 lb") is the
          other half. Hidden behind a warning, which comes first. */}
      {trendLb != null && note.tone === 'plain' ? (
        <Text style={styles.sheetNote} testID="weight-trend-line">
          {t('body.weightTrendLine', { n: fmt(trendLb), unit })}
        </Text>
      ) : null}
      {askedNoChange && unchanged ? (
        <Text style={styles.sheetNote} accessibilityLiveRegion="polite" testID="weight-no-change">
          {t('entry.saveHintNoChange')}
        </Text>
      ) : null}
      {saveErr ? (
        <Text style={[styles.sheetNote, styles.sheetNoteBad]} accessibilityRole="alert" testID="weight-save-error">
          {t('body.saveErr')}
        </Text>
      ) : null}
      {existing != null && onDelete ? (
        <TouchableOpacity
          style={styles.delete}
          onPress={() => onDelete(dateKey)}
          disabled={busy}
          accessibilityRole="button"
          testID="weight-delete"
        >
          <Text style={styles.deleteText}>{t('body.deleteWeighIn')}</Text>
        </TouchableOpacity>
      ) : null}
    </BottomSheet>
  );
}

const createStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    sheetHeader: { marginBottom: space.md },
    inputRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.md },
    input: {
      flex: 1,
      backgroundColor: colors.inputBg,
      borderWidth: 1,
      // `lineStrong`, not `line` (A8): the hairline is 1.26:1 against a white
      // field in light and the dark field is 1.09:1 against paper — a control
      // boundary has to reach 3:1 (WCAG 1.4.11).
      borderColor: colors.lineStrong,
      borderRadius: radius.md,
      paddingHorizontal: space.lg,
      paddingVertical: space.md,
      fontSize: font.h2,
      color: colors.ink,
    },
    inputUnit: { fontSize: font.h3, color: colors.muted },
    // Same two styles, same names, as the water/sleep sheets in DailyMetrics —
    // the note line under a one-field sheet reads identically wherever it is.
    sheetNote: { fontSize: font.small, color: colors.muted, marginTop: space.xs, textAlign: 'center' },
    sheetNoteBad: { color: colors.danger },
    sheetNoteWarn: { color: colors.accent },
    // The fast editor's destructive text button, same weight. Close under
    // the note (S25 r5, weight sheet): the 44-pt target already gives it
    // room, and a further 16 pt on top read as dead space over the keypad.
    delete: { alignItems: 'center', justifyContent: 'center', minHeight: TARGET, marginTop: space.xs },
    deleteText: { color: colors.danger, fontWeight: '700', fontSize: font.small },
  });
