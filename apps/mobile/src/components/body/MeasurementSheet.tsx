import { useEffect, useRef, useState } from 'react';
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SheetTextInput } from '@/components/SheetTextInput';
import {
  BODY_FAT_PCT_BOUNDS,
  type BodyFatMethod,
  type Measurement,
  type UnitSystem,
  dayKeyAt,
  implausibleMeasurementFields,
  measureBoundsFor,
  measureUnit,
  parseMeasureToIn,
  parseYmd,
  toDisplayMeasure,
  MIDNIGHT,
} from '@macrolog/core';
import { BottomSheet, type SheetCloseVia } from '@/components/BottomSheet';
import { confirm } from '@/components/ConfirmSheet';
import { SheetHeader } from '@/components/SheetHeader';
import { KeyboardBar, useKeyboardBarId, useKeyboardBarProps } from '@/components/KeyboardBar';
import { type I18nKey, type Locale, useLocale, useT } from '@/i18n';
import { capitalizeFirst } from '@/i18n/grammar';
import { measureUnitLabel } from '@/lib/unit-labels';
import { announce } from '@/lib/a11y';
import { useRevealFocusedInput } from '@/lib/use-reveal-focused-input';
import { formatDate, formatNumber } from '@/lib/date-format';
import { useThemedStyles, type Theme } from '@/lib/theme-context';
import { font, radius, space, TARGET } from '@/theme';
import { DayStepper } from './DayStepper';
import { ACCESSIBILITY_FONT_SCALE, useStacked } from '@/lib/font-scale';

export type MeasureKey = 'waist' | 'neck' | 'hip' | 'chest' | 'bicep';
type MeasureFieldDef = { key: MeasureKey; labelKey: I18nKey };
export const MEASURE_FIELDS: MeasureFieldDef[] = [
  { key: 'waist', labelKey: 'measure.waist' },
  { key: 'neck', labelKey: 'measure.neck' },
  { key: 'hip', labelKey: 'measure.hip' },
  { key: 'chest', labelKey: 'measure.chest' },
  { key: 'bicep', labelKey: 'measure.bicep' },
];

/** In sight vs behind "More" (S25 r7 BD-6). Hip is in sight only for a woman,
 *  whose Navy estimate reads it; bicep never feeds an estimate. Both lists
 *  keep `MEASURE_FIELDS` order. */
/**
 * The room kept below a focused tape field for the NEXT row (S25 r23 MS-3b):
 * one measured grid row (label, last-value line, box) plus the grid's gap.
 * The fixed `TARGET + space.lg` (60) was a box's height, not a row's (~110),
 * so Chest stayed half under the keyboard bar with Waist focused. The fixed
 * value stands until the first row has been laid out. Exported for test.
 */
export function measureBelowRoom(rowHeight: number, hintHeight = 0, lastRow = false): number {
  // …and the sites line under the grid (S25 r27 MS-6): with Waist focused its
  // second line sat half under the keypad's ‹ › bar. A field in the LAST row
  // keeps only that line clear: no row follows it, and asking for one would
  // scroll past the content's end.
  if (lastRow && hintHeight > 0) return hintHeight;
  return (rowHeight > 0 ? rowHeight + space.md : TARGET + space.lg) + hintHeight;
}

/** The room to keep above a focused field's box: its label and "Last …"
 *  lines and the column gap under them (UX r2 ignia-s-measure-P-MOB-A34-1).
 *  Unmeasured yet: two small lines. */
export function measureAboveRoom(labelHeight: number): number {
  return (labelHeight > 0 ? labelHeight : 2 * 17) + space.xs;
}

/** Is field `index` of `count` in the grid's last row? Two columns, or one
 *  at accessibility sizes (`columns` 1). */
export function inLastMeasureRow(index: number, count: number, columns: 1 | 2 = 2): boolean {
  if (columns === 1) return index === count - 1;
  return index >= Math.floor((count - 1) / 2) * 2;
}

export function splitMeasureFields(sex: 'male' | 'female' | null | undefined): {
  primary: MeasureFieldDef[];
  extra: MeasureFieldDef[];
} {
  const inSight = (k: MeasureKey) => k !== 'bicep' && (k !== 'hip' || sex === 'female');
  return {
    primary: MEASURE_FIELDS.filter((f) => inSight(f.key)),
    extra: MEASURE_FIELDS.filter((f) => !inSight(f.key)),
  };
}

/** A stored number as the field shows it — the locale's decimal mark, no
 *  grouping, at most one decimal. */
function fieldNumber(n: number, locale: Locale): string {
  return formatNumber(n, locale, { useGrouping: false, maximumFractionDigits: 1 });
}

/** Noon of a date key — a measurement is "on Sep 28", not at an instant, and
 *  noon cannot drift across midnight under a DST change. */
function noonOf(key: string): Date {
  const d = parseYmd(key);
  d.setHours(12, 0, 0, 0);
  return d;
}

/**
 * Add or edit one tape measurement (plus, behind the ADR-0043 flag, a measured
 * body-fat %). Add and edit stay ONE component reading its initial values from
 * the row, so they cannot drift into two field lists (the mistake called out
 * on `toMeasurementPatch`).
 *
 * The Body review's additions (U9, U10, A3, P1, P4):
 *
 * - **Last value under each label** ("Last 33.3 in") — the number you
 *   measured last time is the one you are checking against. It was a
 *   placeholder until S25 r4 BD-2, gone at the first keystroke.
 * - **Autofocus + a field chain**: waist opens focused, Return moves to the
 *   next field, and on iOS a ‹ › bar rides above the decimal pad
 *   (`KeyboardBar`), because the decimal pad has no Return key at all. Its
 *   Done only puts the pad away (S25 r11 TB-7; it was left off in S25 r4
 *   BD-3 and nothing dismissed the pad): the header's Save is the one
 *   commit, as on the weigh-in sheet; Android's last action key saves.
 * - **A date** (the day stepper): a measurement taken yesterday can say so.
 * - **Labelled fields**: "Waist, centimeters", not a bare "text field, 84";
 *   the method chips are radio buttons in a named group.
 * - **Guarded** while dirty: a swipe down asks before discarding typed values.
 * - **Closes on the local write** (`pending-body.ts`), like the weigh-in.
 * - **Remove** under Save when editing a row (re-score 3), like the weigh-in
 *   sheet; the caller's receipt carries Undo.
 */
export function MeasurementSheet({
  visible,
  initial,
  latest,
  todayKey,
  onSave,
  onDelete,
  onClose,
  unitSystem,
  showBodyFat = false,
  sex,
}: {
  /** The profile's sex: it decides which sites the Navy estimate reads, so
   *  which fields are in sight and which wait behind "More" (S25 r7 BD-6).
   *  Unset = the estimate cannot run yet; the generic sites line explains. */
  sex?: 'male' | 'female' | null;
  /** The measured body-fat % field (ADR-0043, flag-gated). When false the
   *  sheet is exactly what it was, and an edit never names the field — so a
   *  stored DXA value on the row survives (`toMeasurementPatch`). */
  showBodyFat?: boolean;
  visible: boolean;
  /** The row being edited, or null when adding. */
  initial: Measurement | null;
  /** Every saved row, newest first — where "Last: 33.3" comes from. */
  latest: readonly Measurement[];
  todayKey: string;
  /** `date` is passed when the stepper moved the row (or for every add). */
  onSave: (entry: Omit<Measurement, 'id' | 'date'>, date: Date | undefined) => Promise<void> | void;
  /** Remove the row being edited; the caller closes the sheet and shows the
   *  Undo receipt. Absent, or adding, = no Remove button. */
  onDelete?: (m: Measurement) => void;
  onClose: () => void;
  /** Measurements are STORED in inches; this decides what the user sees and
   *  what their typing means. */
  unitSystem: UnitSystem;
}) {
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createStyles);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [seed, setSeed] = useState<Record<string, string>>({});
  const [bodyFat, setBodyFat] = useState('');
  const [bfMethod, setBfMethod] = useState<BodyFatMethod | null>(null);
  const [dateKey, setDateKey] = useState(todayKey);
  const [busy, setBusy] = useState(false);
  const [saveErr, setSaveErr] = useState(false);
  const [howOpen, setHowOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  // The grey Save was tapped with nothing entered: the rule shows then, not
  // as a resting line above the fields (S25 r12 BD-3).
  const [needOneAsked, setNeedOneAsked] = useState(false);
  const refs = useRef<Record<string, TextInput | null>>({});
  // Everything under the header scrolls (S25 r5 BD-2): the decimal pad and
  // its bar covered the fifth field and the body-fat row, and nothing could
  // bring them up. The focused field is scrolled above the pad on arrival
  // and on every ‹ › / Next move.
  const scrollRef = useRef<ScrollView>(null);
  // …with the NEXT field clear of the keyboard's ‹ › bar too (S25 r22 MS-3):
  // Chest sat half under the bar while Neck had the cursor, a field cut in two.
  const [rowHeight, setRowHeight] = useState(0);
  // The sites line's laid-out height, its top margin included (MS-6), and
  // whether the cursor is in the grid's last row: read when a reveal runs.
  const [hintHeight, setHintHeight] = useState(0);
  const lastRowFocused = useRef(false);
  // The height of a field's label and "Last …" lines over its box (UX r2
  // ignia-s-measure-P-MOB-A34-1): a reveal kept only the box clear of the
  // pinned header, so "Waist" and "Neck" went under it and the two boxes
  // were told apart by nothing.
  const [labelHeight, setLabelHeight] = useState(0);
  const { onScroll, contentTopRef, revealFocused } = useRevealFocusedInput(scrollRef, {
    belowRoom: () => measureBelowRoom(rowHeight, hintHeight, lastRowFocused.current),
    aboveRoom: () => measureAboveRoom(labelHeight),
  });
  // At accessibility sizes only the title stays pinned (UX r2
  // ignia-s-measure-P-MOB-A39-1): at AX5 the pinned day and links filled the
  // whole sheet above the keypad and no field showed at all. They lead the
  // scroll instead, where a reveal may pass them by.
  const pinDay = !useStacked(ACCESSIBILITY_FONT_SCALE);
  // A hairline under the pinned header once the fields have scrolled (S25 r25
  // MS-5): what passes under it is cut at a drawn edge, not mid-air.
  const [scrolled, setScrolled] = useState(false);
  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    onScroll(e);
    setScrolled(e.nativeEvent.contentOffset.y > 1);
  };
  const unitName = t(measureUnit(unitSystem) === 'cm' ? 'body.unitCmLong' : 'body.unitInLong');
  const initialKey = initial ? dayKeyAt(initial.date, MIDNIGHT) : todayKey;

  useEffect(() => {
    if (!visible) return;
    // Prefill from the row being edited so the sheet shows what is already
    // stored — an edit form that opens blank reads as "start over", and
    // saving it would wipe every field the user didn't retype.
    // In the user's decimal mark (Body re-score, bug 8): "84,5" in Brazil,
    // like the rows and the keypad. Ungrouped so it parses straight back.
    const next = initial
      ? MEASURE_FIELDS.reduce<Record<string, string>>((acc, f) => {
          const v = initial[f.key];
          if (v != null) acc[f.key] = fieldNumber(toDisplayMeasure(v, unitSystem), locale);
          return acc;
        }, {})
      : {};
    setVals(next);
    setSeed(next);
    setBodyFat(initial?.bodyFatPct != null ? fieldNumber(initial.bodyFatPct, locale) : '');
    setBfMethod(initial?.bodyFatMethod ?? null);
    setDateKey(initial ? dayKeyAt(initial.date, MIDNIGHT) : todayKey);
    setBusy(false);
    setSaveErr(false);
    setMoreOpen(false);
    // Autofocus the first field on ADD (U9). Deferred past the sheet's spring,
    // like `useDeferredFocus`; an edit opens unfocused because it starts from
    // values the user is reviewing, not typing.
    if (!initial) {
      const timer = setTimeout(() => refs.current.waist?.focus(), 300);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [visible, initial, unitSystem, todayKey, locale]);

  /** The user's unit in, inches out — storage is always inches. */
  function parse(s: string): number | undefined {
    return parseMeasureToIn(s, unitSystem) ?? undefined;
  }

  const entry = MEASURE_FIELDS.reduce<Record<string, number>>((acc, f) => {
    const n = parse(vals[f.key] ?? '');
    if (n != null) acc[f.key] = n;
    return acc;
  }, {});
  // Per-field plausibility, shared with the PWA and mirrored in
  // firestore.rules. A 15in chest is a neck reading in the wrong field, and it
  // silently moves the body-fat estimate — one shared range cannot catch it.
  const implausible = implausibleMeasurementFields(entry);
  // The measured %BF: a number in band AND a method, or nothing at all.
  const bfText = bodyFat.trim().replace(',', '.');
  const bfNum = bfText === '' ? undefined : Number(bfText);
  const [bfMin, bfMax] = BODY_FAT_PCT_BOUNDS;
  const bfOutOfRange = bfNum != null && !(bfNum >= bfMin && bfNum <= bfMax);
  const bfNeedsMethod = bfNum != null && !bfOutOfRange && bfMethod == null;
  // A method with no number would save as "no measured value" without a word.
  // Editing a row that HAD one is the exception: emptying it is how it clears.
  const bfNeedsValue = showBodyFat && bfNum == null && bfMethod != null && initial?.bodyFatPct == null;
  const bodyFatEntry: Partial<Measurement> = !showBodyFat
    ? {}
    : bfNum != null && !bfOutOfRange && bfMethod
      ? { bodyFatPct: Math.round(bfNum * 10) / 10, bodyFatMethod: bfMethod }
      : // Named, undefined: an edit that emptied the field clears it.
        { bodyFatPct: undefined };
  const hasAny = Object.keys(entry).length > 0 || bodyFatEntry.bodyFatPct != null;
  const valid = hasAny && implausible.length === 0 && !bfOutOfRange && !bfNeedsMethod && !bfNeedsValue;
  const rangeHint = bfOutOfRange
    ? t('measure.bodyFatRange', { min: bfMin, max: bfMax })
    : bfNeedsMethod
      ? t('measure.bodyFatNeedsMethod')
      : bfNeedsValue
        ? t('measure.bodyFatNeedsValue')
        : implausible.length
          ? t('body.measureRange', {
              field: t(MEASURE_FIELDS.find((f) => f.key === implausible[0])!.labelKey),
              min: measureBoundsFor(implausible[0], unitSystem).min,
              max: measureBoundsFor(implausible[0], unitSystem).max,
              unit: measureUnitLabel(unitSystem, t),
            })
          : null;
  // The method chips count too (re-score, bug 9): a swipe-down dropped a
  // changed method without asking.
  const dirty =
    MEASURE_FIELDS.some((f) => (vals[f.key] ?? '') !== (seed[f.key] ?? '')) ||
    bodyFat !== (initial?.bodyFatPct != null ? fieldNumber(initial.bodyFatPct, locale) : '') ||
    bfMethod !== (initial?.bodyFatMethod ?? null) ||
    dateKey !== initialKey;

  // Spoken when it appears (A9) — the hint replaces the resting instructions,
  // which a screen-reader user would otherwise never hear change.
  const spoken = useRef<string | null>(null);
  useEffect(() => {
    if (!visible) return;
    if (rangeHint && rangeHint !== spoken.current) announce(rangeHint);
    spoken.current = rangeHint;
  }, [visible, rangeHint]);

  /** "Last: 33.3" — the newest saved value for this site, other than the row
   *  being edited (its own value is already IN the field). */
  function lastFor(key: MeasureKey): string | null {
    const row = latest.find((m) => m.id !== initial?.id && m[key] != null);
    const v = row?.[key];
    return v != null ? formatNumber(toDisplayMeasure(v, unitSystem), locale) : null;
  }

  // The sites the estimate reads stay in sight; the rest wait behind one
  // "More: hip, bicep" row (S25 r7 BD-6): a fifth field sat under the keypad
  // with nothing saying it was there, and "Hip · No reading yet" was asked of
  // a man whose estimate never reads it. A site this user already tapes (a
  // value on the row being edited, or a last reading) opens them, so nobody
  // taps "More" on every check.
  const { primary, extra } = splitMeasureFields(sex);
  const extraInUse = extra.some((f) => initial?.[f.key] != null || lastFor(f.key) != null);
  const showExtra = moreOpen || extraInUse;
  const shownFields = showExtra ? MEASURE_FIELDS : primary;
  // "More: hip, bicep" (S25 r8 BD-6). One-way: once open the fields stay, so a
  // typed value is never hidden behind a collapsed row. Always beside "How to
  // measure", above the fields (S25 r19 BD-10): in Chest's empty half-row
  // (r18 BD-5b) it was the last row, cut by the keypad's toolbar on open.
  const moreAvailable = !showExtra && extra.length > 0;
  const moreButton = moreAvailable ? (
    <TouchableOpacity
      onPress={() => {
        setMoreOpen(true);
        // Into the first new field, once it has mounted.
        const first = extra[0].key;
        setTimeout(() => refs.current[first]?.focus(), 50);
      }}
      style={styles.moreRow}
      accessibilityRole="button"
      accessibilityState={{ expanded: false }}
      testID="measure-more"
    >
      <Text style={styles.howText}>
        {t('body.measureMore', { fields: capitalizeFirst(extra.map((f) => t(f.labelKey).toLowerCase()).join(', '), locale) })}
      </Text>
    </TouchableOpacity>
  ) : null;
  const dayHasTape = !initial && latest.some((m) => dayKeyAt(m.date, MIDNIGHT) === dateKey);
  // One line before the fields (S25 r12 BD-3): "Adds to today's tape ·
  // waist + neck give body fat". It was three — the day's tape, the rule
  // behind the grey Save, and the sites — before the first field.
  const sitesLine = dayHasTape
    ? [
        dateKey === todayKey
          ? t('body.measureAddsToday')
          : t('body.measureAddsOn', { date: formatDate(parseYmd(dateKey), locale, { month: 'short', day: 'numeric' }) }),
        sex === 'female' ? t('body.measureBfSitesShortFemale') : sex === 'male' ? t('body.measureBfSitesShortMale') : t('body.measureBfSitesShort'),
      ].join(' ')
    : sex === 'female'
      ? t('body.measureBfSitesFemale')
      : sex === 'male'
        ? t('body.measureBfSitesMale')
        : t('body.measureBfSites');
  const needOne = !hasAny && !rangeHint;

  async function save() {
    if (!valid || busy) return;
    setBusy(true);
    setSaveErr(false);
    // A rejected write used to escape as an unhandled rejection; then (bug 2)
    // an offline one never settled at all. `onSave` now resolves once the row
    // is parked on disk, so the only failure that reaches here is one where
    // nothing at all was recorded — the typed values stay to retry.
    //
    // An edit passes a date only when the stepper moved it; an add only
    // when it is for ANOTHER day — today's add keeps "now", so two tapes
    // taken today still order by when they were taken. Worked out before the
    // `try`: React Compiler cannot lower a conditional inside a try block.
    const moved = initial ? dateKey !== initialKey : dateKey !== todayKey;
    const at = moved ? noonOf(dateKey) : undefined;
    try {
      await onSave({ ...entry, ...bodyFatEntry } as Omit<Measurement, 'id' | 'date'>, at);
    } catch {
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

  const dayAndLinks = (
    <>
      {/* The day stays pinned under the title (S25 r24 MS-4): inside the
          scroll, revealing the focused field AND the next row (MS-3b)
          scrolled the stepper under the title, and the one control that
          says which day the tape is for was cut in two. */}
      <DayStepper dateKey={dateKey} onChange={setDateKey} maxKey={todayKey} testIDPrefix="measure" />
      {/* "More" sits beside "How to measure", above the fields (S25 r8 BD-6):
          under the last field it was under the decimal pad too, and the sheet
          had nothing to scroll, so the swipe that should find it moved
          nothing. Pinned under the header, outside the scroll (UX r1
          ignia-s-measure-M-TRUNC-2-1): revealing the focused field scrolled
          this row half under the header, cut at its edge. */}
      <View style={styles.linksRow}>
        <TouchableOpacity
          onPress={() => setHowOpen((v) => !v)}
          style={styles.howToggle}
          accessibilityRole="button"
          accessibilityState={{ expanded: howOpen }}
          testID="measure-sheet-how"
        >
          <Text style={styles.howText}>{howOpen ? t('body.howToMeasureHide') : t('body.howToMeasure')}</Text>
        </TouchableOpacity>
        {moreButton}
      </View>
    </>
  );
  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      onRequestClose={requestClose}
      native
      detents={[0.6, 1]}
      guarded={dirty}
      backdropTestID="measure-sheet-backdrop"
    >
      {/* A leading Cancel, as on the weigh-in sheet — the same guarded path
          a drag or the backdrop takes. */}
      <View style={[styles.sheetHeader, scrolled && styles.sheetHeaderScrolled]} testID="measure-header">
        <SheetHeader
          title={initial ? t('body.editMeasurement') : t('body.addMeasurement')}
          leading={{ label: t('common.cancel'), onPress: () => requestClose('back'), testID: 'measure-cancel' }}
          // Save in the header (S25 TB-9 / AND-13): at the bottom of a
          // 60% sheet it sat under the decimal pad and its ‹ › Done bar, so
          // the only way to it was to dismiss the keyboard first.
          trailing={{
            label: t('common.save'),
            onPress: () => void save(),
            disabled: !valid || busy,
            // The grey Save says the rule when tapped, and to a screen reader
            // as its name.
            onDisabledPress: needOne
              ? () => {
                  setNeedOneAsked(true);
                  announce(t('body.measureNeedOne'));
                }
              : undefined,
            accessibilityLabel: needOne ? `${t('common.save')}. ${t('body.measureNeedOne')}` : undefined,
            testID: 'measure-save',
          }}
          testID="measure-title"
        />
        {pinDay ? dayAndLinks : null}
      </View>
      <ScrollView
        ref={scrollRef}
        nestedScrollEnabled
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        onScroll={handleScroll}
        scrollEventThrottle={16}
        testID="measure-scroll"
      >
      <View ref={contentTopRef} collapsable={false} style={styles.contentTop} />
      {pinDay ? null : <View style={styles.dayInScroll} testID="measure-day-in-scroll">{dayAndLinks}</View>}
      {/* What is wrong with a value, or — once the grey Save was tapped —
          why it is grey (S25 r12 BD-3: a resting line before). */}
      {rangeHint || (needOne && needOneAsked) ? (
        <Text style={[styles.sheetHint, rangeHint ? styles.sheetNoteBad : null]} testID="measure-hint">
          {rangeHint ?? t('body.measureNeedOne')}
        </Text>
      ) : null}
      {howOpen ? (
        <View style={styles.howBox} testID="measure-sheet-how-body">
          <Text style={styles.howLine}>{t('body.measureHint', { unit: unitName })}</Text>
          <Text style={styles.howLine}>{t('body.howWaist')}</Text>
          <Text style={styles.howLine}>{t('body.howNeck')}</Text>
          <Text style={styles.howLine}>{t('body.howHip')}</Text>
        </View>
      ) : null}
      <MeasureFields
        fields={shownFields}
        vals={vals}
        setVals={setVals}
        refs={refs}
        lastFor={lastFor}
        unitName={unitName}
        unitShort={measureUnitLabel(unitSystem, t)}
        styles={styles}
        hasBodyFat={showBodyFat}
        onSubmitLast={() => void save()}
        onFocusField={(lastRow) => {
          lastRowFocused.current = lastRow;
          revealFocused();
        }}
        onRowLayout={setRowHeight}
        onLabelLayout={setLabelHeight}
      />
      {/* The day already has a tape (S25 r11 TB-7) and which sites feed the
          estimate (S25 r4 BD-2), as one line (S25 r12 BD-3), under the fields
          it explains (S25 r25 MS-5): first in the scroll, a reveal slid it
          under the pinned day, and "your body fat." was left as a stray line. */}
      <Text
        style={styles.bfSitesLine}
        onLayout={(e) => setHintHeight(Math.round(e.nativeEvent.layout.height) + space.md)}
        testID="measure-bf-sites"
      >
        {sitesLine}
      </Text>
      {showBodyFat ? (
        <View style={styles.bfBlock} testID="measure-bodyfat-block">
          <Text style={styles.fieldLabel}>{t('measure.bodyFat')}</Text>
          <View style={styles.bfRow}>
            <SheetTextInput
              ref={(r) => {
                refs.current.bodyFat = r;
              }}
              style={[styles.measureInput, styles.bfInput]}
              keyboardType="decimal-pad"
              value={bodyFat}
              onFocus={() => {
                // Under the sites line: a row's room, as before MS-6.
                lastRowFocused.current = false;
                revealFocused();
              }}
              onChangeText={setBodyFat}
              accessibilityLabel={t('measure.bodyFatA11y')}
              testID="measure-bodyfat"
            />
            <View style={styles.bfChips} accessibilityRole="radiogroup" accessibilityLabel={t('measure.methodGroup')}>
              {(['dxa', 'other'] as BodyFatMethod[]).map((m) => {
                const on = bfMethod === m;
                return (
                  <TouchableOpacity
                    key={m}
                    style={[styles.bfChip, on && styles.bfChipOn]}
                    onPress={() => setBfMethod(on ? null : m)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on, selected: on }}
                    testID={`measure-bf-${m}`}
                  >
                    <Text style={[styles.bfChipText, on && styles.bfChipTextOn]}>
                      {m === 'dxa' ? t('measure.methodDxa') : t('measure.methodOther')}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
          <Text style={styles.bfFieldHint}>{t('measure.bodyFatHint')}</Text>
        </View>
      ) : null}
      {saveErr ? (
        <Text style={[styles.sheetHint, styles.sheetNoteBad]} accessibilityRole="alert" testID="measure-save-error">
          {t('body.saveErr')}
        </Text>
      ) : null}
      {initial?.id && onDelete ? (
        <TouchableOpacity
          style={styles.delete}
          onPress={() => onDelete(initial)}
          disabled={busy}
          accessibilityRole="button"
          testID="measure-delete"
        >
          <Text style={styles.deleteText}>{t('body.deleteMeasurement')}</Text>
        </TouchableOpacity>
      ) : null}
      </ScrollView>
    </BottomSheet>
  );
}

/**
 * The five tape fields. Split out so each field can call `useKeyboardBarProps`
 * for its OWN accessory id (one `InputAccessoryView` per input — see the note
 * at the top of `KeyboardBar.tsx` for why a shared id leaves every input but
 * the first with no bar).
 */
function MeasureFields({
  fields,
  vals,
  setVals,
  refs,
  lastFor,
  unitName,
  unitShort,
  styles,
  hasBodyFat,
  onSubmitLast,
  onFocusField,
  onRowLayout,
  onLabelLayout,
}: {
  /** The fields in sight, in order — the ‹ › / Next chain walks these only. */
  fields: readonly MeasureFieldDef[];
  /** The first field's laid-out height: one grid row (MS-3b). */
  onRowLayout: (height: number) => void;
  onLabelLayout: (height: number) => void;
  onSubmitLast: () => void;
  /** `lastRow`: the field sits in the grid's last row (MS-6). */
  onFocusField: (lastRow: boolean) => void;
  vals: Record<string, string>;
  setVals: (fn: (v: Record<string, string>) => Record<string, string>) => void;
  refs: React.MutableRefObject<Record<string, TextInput | null>>;
  lastFor: (key: MeasureKey) => string | null;
  unitName: string;
  unitShort: string;
  styles: ReturnType<typeof createStyles>;
  hasBodyFat: boolean;
}) {
  // One column from the first accessibility size (UX r4
  // ignia-s-measure-P-IOS-01-1): in half a row at AX5 "Last 34.2 in" was cut
  // to "Last 3…", the number the line is there to show.
  const oneColumn = useStacked(ACCESSIBILITY_FONT_SCALE);
  return (
    <View style={styles.measureGrid} testID="measure-grid">
      {fields.map((f, i) => (
        <MeasureField
          key={f.key}
          field={f}
          value={vals[f.key] ?? ''}
          onChange={(text) => setVals((v) => ({ ...v, [f.key]: text }))}
          inputRef={(r) => {
            refs.current[f.key] = r;
          }}
          onPrev={i > 0 ? () => refs.current[fields[i - 1].key]?.focus() : undefined}
          onNext={
            i < fields.length - 1
              ? () => refs.current[fields[i + 1].key]?.focus()
              : hasBodyFat
                ? () => refs.current.bodyFat?.focus()
                : undefined
          }
          onSubmitLast={onSubmitLast}
          onFocusField={() => onFocusField(inLastMeasureRow(i, fields.length, oneColumn ? 1 : 2))}
          onLayoutHeight={i === 0 ? onRowLayout : undefined}
          onLabelLayout={i === 0 ? onLabelLayout : undefined}
          last={lastFor(f.key)}
          unitName={unitName}
          unitShort={unitShort}
          oneColumn={oneColumn}
          styles={styles}
        />
      ))}
    </View>
  );
}

function MeasureField({
  field,
  value,
  onChange,
  inputRef,
  onPrev,
  onNext,
  onSubmitLast,
  onFocusField,
  onLayoutHeight,
  onLabelLayout,
  last,
  unitName,
  unitShort,
  oneColumn,
  styles,
}: {
  field: { key: MeasureKey; labelKey: I18nKey };
  /** Full width, one field a row (accessibility sizes). */
  oneColumn: boolean;
  onLayoutHeight?: (height: number) => void;
  /** The label + "Last …" lines' height (the first field reports it). */
  onLabelLayout?: (height: number) => void;
  value: string;
  onChange: (text: string) => void;
  inputRef: (r: TextInput | null) => void;
  onPrev?: () => void;
  onNext?: () => void;
  /** Android's action key on the chain's last field: save. */
  onSubmitLast?: () => void;
  onFocusField: () => void;
  last: string | null;
  unitName: string;
  unitShort: string;
  styles: ReturnType<typeof createStyles>;
}) {
  const t = useT();
  const barId = useKeyboardBarId(`measure-${field.key}-bar`);
  const barProps = useKeyboardBarProps(barId);
  const label = t(field.labelKey);
  // The field with the cursor says so (S25 r21 MS-1): with the keypad up
  // nothing marked which of the four boxes was being typed into.
  const [focused, setFocused] = useState(false);
  return (
    <View
      style={[styles.measureField, oneColumn && styles.measureFieldFull]}
      testID={`measure-${field.key}-field`}
      onLayout={onLayoutHeight ? (e) => onLayoutHeight(Math.round(e.nativeEvent.layout.height)) : undefined}
    >
      <View
        style={styles.measureLabelBlock}
        onLayout={onLabelLayout ? (e) => onLabelLayout(Math.round(e.nativeEvent.layout.height)) : undefined}
      >
      <Text style={styles.fieldLabel}>{label}</Text>
      {/* The last value as a permanent line under the label (S25 r4 BD-2):
          as a placeholder it vanished on the first keystroke — exactly when
          it was the number to check against. Every field has the line, so
          the two-column grid stays aligned. */}
      <Text
        style={styles.lastLine}
        // Whole at any size: one line in the two-column grid, as many as it
        // needs in the one column (UX r4 ignia-s-measure-P-IOS-01-1).
        numberOfLines={oneColumn ? undefined : 1}
        // The field's own name carries it for a screen reader.
        accessibilityElementsHidden
        importantForAccessibility="no"
        testID={`measure-${field.key}-last`}
      >
        {last ? t('body.measureLast', { n: last, unit: unitShort }) : t('body.measureNoLast')}
      </Text>
      </View>
      {/* The unit INSIDE the field (S25 r3 BD-5): "33.3" with no unit sat
          under a paragraph that was the only place inches were named. Drawn
          over the field's right padding, not a sibling, so the input keeps
          its full width and its own border. */}
      <View>
      <SheetTextInput
        ref={inputRef}
        // NOT a `flex: 1` input: the parent is a column with auto height, so
        // flex:1 resolves to flexBasis:0 on the vertical axis and collapses the
        // box to its padding — the digits were typed and saved, but clipped
        // out of view (2026-08-05).
        style={[styles.measureInput, styles.measureInputUnit, focused && styles.measureInputFocused]}
        // Empty, no placeholder (S25 r5 BD-2): "Optional" four times was
        // noise — "Enter at least one measurement" above says it once, and
        // the last value sits on its own line under the label. (A grey "0"
        // read as a value already entered, S25 TB-9.)
        keyboardType="decimal-pad"
        value={value}
        onChangeText={onChange}
        onFocus={() => {
          setFocused(true);
          onFocusField();
        }}
        onBlur={() => setFocused(false)}
        // Android's action key moves on, and on the last field it SAVES.
        // iOS's bar has ‹ › and Done (S25 r11 TB-7): without it nothing put
        // the decimal pad away. Done only dismisses; the header's Save is
        // still the one commit.
        returnKeyType={onNext ? 'next' : 'done'}
        onSubmitEditing={onNext ?? onSubmitLast}
        blurOnSubmit={!onNext}
        accessibilityLabel={
          last
            ? `${t('body.measureInputA11y', { field: label, unit: unitName })}, ${t('body.measureLast', { n: last, unit: unitShort })}`
            : t('body.measureInputA11y', { field: label, unit: unitName })
        }
        testID={`measure-${field.key}`}
        {...barProps}
      />
      <View style={styles.unitInField} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Text style={styles.unitInFieldText} testID={`measure-${field.key}-unit`}>{unitShort}</Text>
      </View>
      </View>
      <KeyboardBar nativeID={barId} onPrev={onPrev} onNext={onNext} />
    </View>
  );
}

const createStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    // Padding, not margin, so the hairline (transparent until the fields
    // scroll, MS-5) sits flush on the scroll's top edge.
    sheetHeader: { paddingBottom: space.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'transparent' },
    sheetHeaderScrolled: { borderBottomColor: colors.line },
    // Shrinks to the room left above the keyboard; never lex: 1, which in
    // the web sheet's auto-height column resolves to zero height.
    scroll: { flexShrink: 1 },
    scrollContent: { paddingBottom: space.lg },
    contentTop: { height: 0 },
    sheetHint: { fontSize: font.small, color: colors.muted, marginVertical: space.md },
    sheetNoteBad: { color: colors.danger },
    measureGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
    measureField: { width: '47%', gap: space.xs },
    measureFieldFull: { width: '100%' },
    measureLabelBlock: { gap: space.xs },
    // The day and links at the scroll's head, at accessibility sizes.
    dayInScroll: { gap: space.xs, marginBottom: space.sm },
    fieldLabel: { fontSize: font.small, color: colors.muted, fontWeight: '600' },
    lastLine: { fontSize: font.small, color: colors.muted },
    bfSitesLine: { fontSize: font.small, color: colors.muted, marginTop: space.md },
    // Same visual language as the weigh-in field minus its `flex: 1`.
    measureInput: {
      alignSelf: 'stretch',
      backgroundColor: colors.inputBg,
      borderWidth: 1,
      // `lineStrong` (A8) — see the weigh-in sheet.
      borderColor: colors.lineStrong,
      borderRadius: radius.md,
      paddingHorizontal: space.md,
      paddingVertical: space.md,
      fontSize: font.h3,
      color: colors.ink,
    },
    // Teal and 2 wide while it has the cursor (MS-1); the padding gives back
    // the extra width so the digits do not shift.
    measureInputFocused: { borderColor: colors.teal, borderWidth: 2, paddingHorizontal: space.md - 1, paddingVertical: space.md - 1 },
    // Room on the right for the unit drawn over it.
    measureInputUnit: { paddingRight: space.xl + space.md },
    unitInField: { position: 'absolute', right: space.md, top: 0, bottom: 0, justifyContent: 'center' },
    unitInFieldText: { fontSize: font.body, color: colors.muted },
    // The two links, one row; the second wraps under the first at large text.
    linksRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: space.md, marginBottom: space.xs },
    howToggle: { minHeight: TARGET, justifyContent: 'center' },
    howText: { fontSize: font.small, color: colors.teal, fontWeight: '700' },
    moreRow: { minHeight: TARGET, justifyContent: 'center' },
    howBox: { gap: space.xs, marginBottom: space.md },
    howLine: { fontSize: font.small, color: colors.muted },
    bfBlock: { gap: space.xs, marginTop: space.md },
    bfRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
    bfInput: { flex: 1, minWidth: 96 },
    bfChips: { flexDirection: 'row', gap: space.sm },
    bfChip: { paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: radius.md, borderWidth: 1, borderColor: colors.lineStrong, minHeight: TARGET, justifyContent: 'center' },
    bfChipOn: { backgroundColor: colors.ink, borderColor: colors.ink },
    bfChipText: { fontSize: font.small, color: colors.muted, fontWeight: '600' },
    bfChipTextOn: { color: colors.onInk },
    bfFieldHint: { fontSize: font.tiny, color: colors.muted },
    delete: { alignItems: 'center', justifyContent: 'center', minHeight: TARGET, marginTop: space.lg },
    deleteText: { color: colors.danger, fontWeight: '700', fontSize: font.small },
  });

/** "Waist 33.3 in · Neck 15 in" — localized field names, in the user's unit. */
export function measureLine(
  m: Measurement,
  t: (k: I18nKey, p?: Record<string, string | number>) => string,
  unitSystem: UnitSystem,
  showBodyFat: boolean,
  locale: Parameters<typeof formatNumber>[1],
): string {
  // `${label} ${v}` printed the STORED INCHES raw, with no unit and no
  // conversion, so this line was byte-identical in pounds mode and kilograms
  // mode (measured 2026-09-22). A metric user read "Waist 33.3" as
  // centimetres, which is a thigh. Numbers through `formatNumber` (C2): pt-BR
  // writes 84,5.
  const parts = MEASURE_FIELDS.flatMap((f) => {
    const v = m[f.key];
    if (v == null) return [];
    // One fixed decimal (S25 TB-13): "Chest 41 in" beside "Chest 41.2 in".
    return [`${t(f.labelKey)} ${formatNumber(toDisplayMeasure(v, unitSystem), locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} ${measureUnitLabel(unitSystem, t)}`];
  });
  if (showBodyFat && m.bodyFatPct != null) {
    const method = m.bodyFatMethod === 'dxa' ? t('measure.methodDxa') : t('measure.methodOther');
    parts.push(`${formatNumber(m.bodyFatPct, locale)}% (${method})`);
  }
  return parts.join(' · ') || '—';
}
