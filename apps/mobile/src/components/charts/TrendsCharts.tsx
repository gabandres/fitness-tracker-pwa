import { memo, useCallback, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  type TdeeSeriesPoint,
  type TravelPeriod,
  type UnitSystem,
  type WeightSeriesPoint,
  bodyWeightUnit,
  isTravelDay,
  sortMilestones,
  toDisplayWeight,
  typicalBand,
  displayKcalRange,
} from '@macrolog/core';
import { type I18nKey, type Locale, type TFn } from '@/i18n';
import { useDismissedStub } from '@/hooks/useDismissedStub';
import { usePersistedTab } from '@/hooks/usePersistedTab';
import { MenuButton, type MenuButtonAction } from '@/components/MenuButton';
import { PressScale } from '@/lib/motion';
import { AdaptiveRow } from '@/components/AdaptiveRow';
import { Heading } from '@/components/Heading';
import { useLegendGlyphScale, useStacked } from '@/lib/font-scale';
import * as haptics from '@/lib/haptics';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { font, radius, space, TARGET, type } from '@/theme';
import { chartDate, chartNumber as formatNumber } from './chart-format';
import { Glyph } from './Glyph';
import { TrendChart, type TrendChartProps } from './TrendChart';
import { chartScale } from './chart-geometry';
import { SegmentedControl } from './SegmentedControl';
import { windowWords } from './trend-copy';
import Svg, { Line as SvgLine } from 'react-native-svg';

/** The legend's line swatch, in px — long enough for two dash periods. */
const LEGEND_SWATCH_W = 18;
/** The Protein chart's plot height (UX r5 ignia-t-trends-M-LEN-2-1). */
export const PROTEIN_CHART_H = 84;

/**
 * The two lines Trends was missing (review 2026-10-04: "Trends draws no line
 * over time"): the maintenance estimate's history with intake and the target
 * against it, and the weight trend through the scale readings.
 *
 * All three take per-day arrays aligned to one key list and a range in days,
 * and slice the tail — the data layer computes once, the chips only choose how
 * much of it to show. (The third is protein, review S20: Cronometer and
 * MacroFactor both draw it and Trends drew no macro over time at all.)
 *
 * Every prop handed to `TrendChart` is memoised here: it is `memo`'d, and an
 * inline `formatY` or `openDay={{…}}` made that memo re-render on every Trends
 * render (review S20, bug 10).
 */

/** The range chips. "All" is the account's own history inside the chart cap
 *  — 90 days free (`CHART_HISTORY_DAYS_FREE`), a year behind `isPro`
 *  (`TDEE_SERIES_PRO_MAX_DAYS`), which v1 forces true. 6M/1Y only appear when
 *  the cap reaches them. */
export const TREND_RANGES = ['1m', '3m', '6m', '1y', 'all'] as const;
export type TrendRange = (typeof TREND_RANGES)[number];

/** Nominal days per fixed chip — Body's 1M/3M/6M/1Y lengths, but 3M is the
 *  90-day free cap exactly, so a free account's 3M is its whole allowance. */
const RANGE_NOMINAL: Record<Exclude<TrendRange, 'all'>, number> = { '1m': 30, '3m': 90, '6m': 182, '1y': 365 };

export function rangeDays(range: TrendRange, historyDays: number, cap: number): number {
  // At least a week, so a brand-new account's "All" is still a chart.
  if (range === 'all') return Math.max(7, Math.min(cap, historyDays || 7));
  return Math.min(RANGE_NOMINAL[range], cap);
}

/**
 * Whether an account's history is shorter than the shortest fixed range — in
 * which case every fixed chip is mostly blank axis and the screen opens on
 * "All" instead (sim review 2026-10-06: a new account's 1M was 27 empty days).
 */
export function fitsAllRange(historyDays: number): boolean {
  return historyDays < RANGE_NOMINAL['1m'];
}

/** The chips a cap can honestly offer: a 6M chip under a 90-day cap would be a
 *  second 3M. "1M", "3M" and "All" always show — unless `historyDays` is
 *  given, when a fixed chip as long as the account's whole history or longer
 *  is left out too (S25 r2 TB-9): with 21 days logged, 1M, 3M, 6M and 1Y were
 *  four names for the same 21-day chart, and "All" sat selected over cards
 *  that each said "Last 21 days". */
export function rangesFor(cap: number, historyDays?: number): TrendRange[] {
  return TREND_RANGES.filter(
    (r) =>
      r === 'all' ||
      ((r === '1m' || r === '3m' || RANGE_NOMINAL[r] <= cap) && (historyDays == null || RANGE_NOMINAL[r] < historyDays)),
  );
}

const RANGE_LABEL: Record<TrendRange, { label: I18nKey; a11y: I18nKey }> = {
  '1m': { label: 'trends.range1m', a11y: 'trends.range1mA11y' },
  '3m': { label: 'trends.range3m', a11y: 'trends.range3mA11y' },
  '6m': { label: 'trends.range6m', a11y: 'trends.range6mA11y' },
  '1y': { label: 'trends.range1y', a11y: 'trends.range1yA11y' },
  all: { label: 'trends.rangeAll', a11y: 'trends.rangeAllA11y' },
};

// Cached (`chart-format.ts`, re-score 3 bug B2): a year of days is ~3,300
// date strings across the three cards, re-written per replay chunk.
function shortDate(key: string, locale: Locale): string {
  return chartDate(key, locale, 'short');
}

function longDate(key: string, locale: Locale): string {
  return chartDate(key, locale, 'long');
}

/** The x-axis date formatter a card hands its chart, stable per locale. */
function useXTickLabel(locale: Locale): (key: string) => string {
  return useCallback((key: string) => shortDate(key, locale), [locale]);
}

/**
 * The index of the day still in progress inside a window — the user's own day
 * (`todayKey`, under their day boundary), which is NOT always the last key:
 * the chart keys are calendar days (the estimator's), so between midnight and
 * a 03:00 day start the live day is the second-to-last key and the last one is
 * an empty calendar day (re-score 3, B4). Without a `todayKey`, the last key.
 * -1 when the live day is not in the window at all.
 */
export function liveIndex(keys: readonly string[], todayKey: string | undefined): number {
  if (todayKey == null) return keys.length - 1;
  return keys.indexOf(todayKey);
}

/** Per-day values with the live day and anything after it blanked — a
 *  lunchtime total is not a day. */
function completeDaysOnly<T>(values: readonly (T | null)[], live: number): (T | null)[] {
  const cut = live >= 0 ? live : values.length;
  return values.map((v, i) => (i >= cut ? null : v));
}

/** Milestone ticks inside a window: the archive's `earnedAt` dates, by day.
 *  A diamond rides the card's line (`TrendChart`), so a day the line does not
 *  reach — today on the protein chart, which leaves the live day out — gets no
 *  diamond, and the legend's "Milestone" goes with it (S25 r3 TR-8: the
 *  legend named a mark that was never drawn). The day's words still name it. */
function milestoneMarks(milestones: Record<string, Date>, keys: readonly string[], line?: readonly (number | null)[]) {
  const at = new Map<string, string[]>();
  for (const name of sortMilestones(Object.keys(milestones))) {
    const d = milestones[name];
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    at.set(k, [...(at.get(k) ?? []), name]);
  }
  const marks: { index: number }[] = [];
  const names: (string[] | undefined)[] = keys.map((k, i) => {
    const hit = at.get(k);
    if (hit && (line == null || line[i] != null)) marks.push({ index: i });
    return hit;
  });
  return { marks, names };
}

/** The legend's ◆ entry, named (S25 r20 TR-16): a bare "◆ Milestone" was
 *  read only by touch-and-hold. One milestone on the chart: its name. More:
 *  how to read them. Null with no diamond drawn. */
export function milestoneLegend(
  marks: readonly { index: number }[],
  names: readonly (readonly string[] | undefined)[],
  t: TFn,
  /** The first chart's hint is on screen and already says how to read a ◆
   *  (S25 r23 TR-21): three instruction lines on one tab became one. */
  hintShown = false,
): string | null {
  if (marks.length === 0) return null;
  const shown = [...new Set(marks.flatMap((m) => names[m.index] ?? []))];
  return shown.length === 1
    ? t('trends.legendMilestoneNamed', { name: t(`milestones.${shown[0]}` as I18nKey) })
    : t(hintShown ? 'trends.legendMilestonesBare' : 'trends.legendMilestones');
}

/** "milestone: A week of logging" for each milestone on a day. */
function milestoneWords(names: readonly string[] | undefined, t: TFn): string[] {
  return names?.map((n) => t('trends.chart.milestone', { name: t(`milestones.${n}` as I18nKey) })) ?? [];
}

/** The caption that names the window a chart without its own chips shows —
 *  the weight and protein cards follow the maintenance card's chips, and said
 *  nothing about it (review S20). */
function windowCaption(days: number, t: TFn): string {
  return windowWords(days, t, 'caption');
}

/** The three cards' shared "open this day" wiring, stable across renders. */
function useOpenDay(onOpenDay: (dateKey: string) => void, t: TFn, onUsed?: () => void): NonNullable<TrendChartProps['openDay']> {
  return useMemo(
    () => ({
      actionLabel: t('trends.chart.openDayAction'),
      onOpen: (key: string) => {
        onUsed?.();
        onOpenDay(key);
      },
    }),
    [onOpenDay, t, onUsed],
  );
}

/** The three cards' "Line chart, from {min} to {max} {unit}" — the chart
 *  type and axis span for a screen reader without the audio graph. */
function useDescribeSpan(t: TFn, unit: string): NonNullable<TrendChartProps['describeSpan']> {
  return useCallback((min: string, max: string) => t('a11y.chart.lineSpan', { min, max, unit }), [t, unit]);
}

/**
 * The window caption on the cards without chips, as a pull-down: the weight
 * and protein cards follow the maintenance card's 1M/3M/All, and "Last 30
 * days" said so but offered no way to change it short of scrolling back up
 * (re-score 3, U4). A system menu on the caption itself keeps the card as
 * quiet as it was. Where the binary has no native menu (Expo Go, web) a tap
 * steps to the next range.
 */
function RangeMenu({
  range,
  onRange,
  cap,
  days,
  t,
  testID,
}: {
  range: TrendRange;
  onRange: (r: TrendRange) => void;
  cap: number;
  /** The days actually drawn — what the caption names. */
  days: number;
  t: TFn;
  testID: string;
}) {
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const ranges = rangesFor(cap);
  const caption = windowCaption(days, t);
  const actions: MenuButtonAction[] = ranges.map((r) => ({
    key: r,
    title: t(RANGE_LABEL[r].a11y, { n: cap }),
    sfSymbol: r === range ? 'checkmark' : undefined,
    onPress: () => {
      if (r !== range) onRange(r);
    },
  }));
  return (
    <MenuButton
      actions={actions}
      title={t('trends.chart.rangeMenuTitle')}
      accessibilityLabel={t('trends.chart.rangeMenuA11y', { range: caption })}
      accessibilityHint={t('trends.chart.rangeMenuHint')}
      testID={`${testID}-menu`}
      onFallbackPress={() => {
        haptics.tap();
        onRange(ranges[(ranges.indexOf(range) + 1) % ranges.length]);
      }}
      style={styles.rangeMenu}
    >
      <View style={styles.rangeFace} pointerEvents="none">
        <Text style={styles.rangeFaceText} testID={testID} maxFontSizeMultiplier={1.6}>{caption}</Text>
        <Glyph ios="chevron.down" android="chevron-down" size={11} color={colors.teal} />
      </View>
    </MenuButton>
  );
}

export function RangeChips({
  range,
  onChange,
  cap,
  historyDays,
  t,
}: {
  range: TrendRange;
  onChange: (r: TrendRange) => void;
  /** The chart cap, in days — which chips exist, and what "All" reaches. */
  cap: number;
  /** The account's history in days: chips that would only repeat "All" are
   *  left out (`rangesFor`). */
  historyDays?: number;
  t: TFn;
}) {
  const segments = useMemo(
    () =>
      rangesFor(cap, historyDays).map((r) => ({
        key: r,
        label: t(RANGE_LABEL[r].label),
        a11yLabel: t(RANGE_LABEL[r].a11y, { n: cap }),
        testID: `trend-range-${r}`,
      })),
    [cap, historyDays, t],
  );
  return (
    <SegmentedControl
      segments={segments}
      value={range}
      onChange={onChange}
      accessibilityLabel={t('trends.chart.rangeMenuTitle')}
      maxFontSizeMultiplier={1.3}
      testID="trend-range"
    />
  );
}

function LegendItem({
  color,
  label,
  dashed,
  dotted,
  dot,
  hollow,
  testID,
}: {
  color: string;
  label: string;
  dashed?: boolean;
  dotted?: boolean;
  dot?: boolean;
  /** The chart's hollow dot: a value past the axis, pinned to its edge. */
  hollow?: boolean;
  testID?: string;
}) {
  const styles = useThemedStyles(createStyles);
  // The swatch grows with its label (S25 AX-14): a 6-dp dot beside a 60-pt
  // word read as a speck at AX5.
  const s = useLegendGlyphScale();
  const mark = Math.round(6 * s);
  const swatchW = Math.round(LEGEND_SWATCH_W * s);
  const swatchH = Math.round(4 * s);
  return (
    <View style={styles.legendItem} testID={testID}>
      {hollow ? (
        <View style={[styles.legendDot, { width: mark + 1, height: mark + 1, borderRadius: (mark + 1) / 2, borderWidth: 1.25 * s, borderColor: color }]} />
      ) : dot ? (
        <View style={[styles.legendDot, { width: mark, height: mark, borderRadius: mark / 2, backgroundColor: color }]} />
      ) : (
        // Drawn with the chart's own stroke (S25 r2 TB-6): a one-sided RN
        // border ignores `dotted`/`dashed` on iOS, so the Target swatch drew a
        // solid bar beside a dotted line.
        <Svg width={swatchW} height={swatchH} testID={dotted ? 'legend-swatch-dotted' : dashed ? 'legend-swatch-dashed' : undefined}>
          <SvgLine
            x1={dotted ? s : 0}
            x2={swatchW - (dotted ? s : 0)}
            y1={swatchH / 2}
            y2={swatchH / 2}
            stroke={color}
            strokeWidth={(dotted ? 1.75 : 2) * s}
            strokeDasharray={dotted ? `0.1 ${4 * s}` : dashed ? `${4 * s} ${4 * s}` : undefined}
            strokeLinecap={dotted ? 'round' : 'butt'}
          />
        </Svg>
      )}
      <Text style={styles.legendText}>{label}</Text>
    </View>
  );
}

// ─── Expenditure ─────────────────────────────────────────────────────────────

/** Under this change over the range, the maintenance line "held steady". */
const EXP_STEADY_KCAL = 50;
/** A leading stretch with no logged dots at least this long gets its note. */
const LEAD_NOTE_MIN_DAYS = 3;

export interface ExpenditureCardProps {
  /** Aligned per-day arrays; the card shows the last `days` of each. */
  keys: readonly string[];
  intake: readonly (number | null)[];
  /** `tdeeSeries` output for (at least) the last `days` days; null while it
   *  is still being computed. */
  series: TdeeSeriesPoint[] | null;
  days: number;
  target: number;
  /** A protein-first or trip day's calorie range (`proteinFirstForDay`, the
   *  hero's own view): drawn as a band labelled "Range a–b" instead of the
   *  target line, so the chart says what Today says (S25 r14 F4). */
  calorieRange?: { kcalMin: number; kcalMax: number } | null;
  /** The first day `calorieRange` applied (useTrends `rangeFrom`); the band
   *  starts there (S25 r25 V23-3). Null = every day in the window. */
  rangeFrom?: string | null;
  /** A trip holding maintenance (`tdee.travelHold`, frozen): from `from` on,
   *  the line is drawn flat at the held `kcal`, dashed, under a "Held for
   *  travel" mark (S25 r25 V24-2). The hero said "Held for travel… from
   *  Dec 4" over a solid line still moving to today. */
  held?: { from: string; kcal: number } | null;
  milestones: Record<string, Date>;
  /** The range chips moved to the page (S25 TB-6/TB-11): one control above
   *  the three charts. Kept optional so callers that still pass them type. */
  range?: TrendRange;
  onRange?: (r: TrendRange) => void;
  cap?: number;
  onOpenDay: (dateKey: string) => void;
  /** The user's day in progress (`useTrends().todayKey`); defaults to the
   *  last key. */
  todayKey?: string;
  t: TFn;
  locale: Locale;
}

function ExpenditureCardImpl({ keys, intake, series, days, target, calorieRange, rangeFrom, held, milestones, onOpenDay, todayKey, t, locale }: ExpenditureCardProps) {
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  // "Tap a day" — nothing said a day could be opened at all (review S20).
  // Shown under this, the first chart, until a day has been opened from any
  // chart once; device-local, like the stub dismissals.
  const [hintSeen, markHintSeen] = useDismissedStub('trends.hint.openDay.seen');
  const openDay = useOpenDay(onOpenDay, t, hintSeen ? undefined : markHintSeen);
  const formatY = useCallback((v: number) => formatNumber(Math.round(v / 10) * 10, locale), [locale]);
  const xTickLabel = useXTickLabel(locale);

  const view = useMemo(() => {
    const k = keys.slice(-days);
    const pts = series ? series.slice(-days) : null;
    // Align the series to the window by key — a range change can leave the
    // previous (shorter or longer) series in place for a frame.
    const byKey = new Map((pts ?? []).map((p) => [p.dateKey as string, p]));
    const aligned = k.map((key) => byKey.get(key) ?? null);
    // The held stretch (V24-2): from the trip's first day in the window, flat
    // at the held value — the number the hero shows, not one still moving.
    const heldIdx = held && held.kcal > 0 ? k.findIndex((key) => key >= held.from) : -1;
    const isHeld = (i: number) => heldIdx >= 0 && i >= heldIdx;
    const kcal = aligned.map((p, i) => (isHeld(i) ? (held as { kcal: number }).kcal : (p?.kcal ?? null)));
    // Dashed means FORMULA, the prior before any measured day (S25 r11
    // TB-1). A formula day AFTER the line turned measured — the live day
    // while the estimate falls back — drew the newest segment dashed red
    // beside a "Formula" legend that meant the early stretch; it rides the
    // measured line's style, and its words still say "formula".
    const firstMeasured = aligned.findIndex((p) => p?.source === 'measured');
    const isFormula = aligned.map((p, i) => !isHeld(i) && p?.source === 'formula' && (firstMeasured < 0 || i < firstMeasured));
    const eat = intake.slice(-days);
    const live = liveIndex(k, todayKey);
    // The day the dashed formula stretch turns solid — the estimate's first
    // day measured from the user's own data, marked where it happened.
    const flip = aligned.findIndex((p, i) => i > 0 && isFormula[i - 1] && p?.source === 'measured');
    const { marks, names } = milestoneMarks(milestones, k, kcal);
    const labels: string[] = [];
    const bubbles: string[] = [];
    k.forEach((key, i) => {
      const date = longDate(key, locale);
      const p = aligned[i];
      const kcalText = kcal[i] != null ? formatNumber(kcal[i] as number, locale) : '';
      const est = isHeld(i)
        ? t('trends.chart.expHeld', { date, kcal: kcalText })
        : p?.kcal == null
          ? t('trends.chart.expNone', { date })
          : t(p.source === 'formula' ? 'trends.chart.expFormula' : 'trends.chart.expMeasured', { date, kcal: kcalText });
      // The live day's intake is a running total, and is said as one — the
      // audio graph and the dots leave it out (re-score 3, B6).
      const ate =
        eat[i] != null
          ? t(i === live ? 'trends.chart.ateSoFar' : 'trends.chart.ate', { kcal: formatNumber(eat[i] as number, locale) })
          : t('trends.chart.notLogged');
      const ms = milestoneWords(names[i], t);
      const flipWords = i === flip ? [t('trends.chart.measuredFrom')] : [];
      labels.push([est, ate, ...flipWords, ...ms].join(' · '));
      // The bubble's short form: date and numbers, the milestone named — a
      // diamond on the baseline is otherwise anonymous.
      const shortEst = isHeld(i)
        ? t('trends.chart.bubbleHeld', { kcal: kcalText })
        : p?.kcal == null
          ? t('trends.chart.bubbleNone')
          : t(p.source === 'formula' ? 'trends.chart.bubbleFormula' : 'trends.chart.bubbleMaint', { kcal: kcalText });
      bubbles.push([shortDate(key, locale), shortEst, ate, ...ms].join(' · '));
    });
    const measured = aligned.filter((p): p is TdeeSeriesPoint => p?.source === 'measured' && p.kcal != null);
    const hasFormula = isFormula.some(Boolean);
    const dots = completeDaysOnly(eat, live);
    // Said by state (review S20, bug 7): it always promised a dashed target
    // line — even with no target drawn — never mentioned the dashed formula
    // stretch, and told a seed-only account it had a "formula estimate".
    const from = measured.length >= 2 ? (measured[0].kcal as number) : null;
    const to = measured.length >= 2 ? (measured[measured.length - 1].kcal as number) : null;
    const head =
      from != null && to != null
        ? t('trends.chart.expSummary', { days: k.length, from: formatNumber(from, locale), to: formatNumber(to, locale) })
        : hasFormula
          ? t('trends.chart.expSummaryFormula', { days: k.length })
          : t('trends.chart.expSummarySeed', { days: k.length });
    const summary = [
      head,
      eat.some((v) => v != null) ? t('trends.chart.expSummaryDots') : null,
      measured.length >= 2 && hasFormula ? t('trends.chart.expSummaryFormulaPart') : null,
      calorieRange && calorieRange.kcalMin < calorieRange.kcalMax
        ? t('trends.chart.expSummaryRange', { min: formatNumber(displayKcalRange(calorieRange).min, locale), max: formatNumber(displayKcalRange(calorieRange).max, locale) })
        : target > 0 ? t('trends.chart.expSummaryTarget', { kcal: formatNumber(target, locale) }) : null,
    ]
      .filter(Boolean)
      .join(' ');
    // What the range did, in sight — it used to exist only as screen-reader
    // text (re-score 3, U1). Without two measured days there is no change to
    // state, so the visible line is the same head sentence VoiceOver hears:
    // a seed-only account saw an empty box and no words at all (C2).
    // A sentence, not "2,751 → 2,731 kcal (−20)" (S25 TB-5, A64): what the
    // line did, said the way a person would. Inside 50 kcal it held steady —
    // under the day-to-day noise of the estimate itself.
    const change = from != null && to != null ? to - from : null;
    const readout =
      change == null
        ? head
        : Math.abs(change) < EXP_STEADY_KCAL
          ? t('trends.chart.expSteadyTake', { kcal: formatNumber(to as number, locale), days: k.length })
          : t(change < 0 ? 'trends.chart.expDownTake' : 'trends.chart.expUpTake', {
              n: formatNumber(Math.abs(change), locale),
              kcal: formatNumber(to as number, locale),
              days: k.length,
            });
    // Nothing to draw: no estimate on any day and nothing eaten.
    const empty = kcal.every((v) => v == null) && dots.every((v) => v == null);
    // Right of the divider, over the measured line it names (S25 r17 TR-7).
    const annotations: { index: number; label: string; labelBefore: string; side: 'after'; row?: number }[] = flip > 0
      ? [{ index: flip, label: t('trends.chart.measuredMark'), labelBefore: t('trends.chart.measuredMarkBefore'), side: 'after' as const }]
      : [];
    // The held mark, a line under "Measured from here" when both are drawn
    // (V24-2): both sit near the right edge on a trip.
    if (heldIdx > 0) {
      annotations.push({
        index: heldIdx,
        label: t('trends.statusHeldTravel'),
        labelBefore: t('trends.chart.heldMarkBefore'),
        side: 'after',
        ...(annotations.length ? { row: 1 } : {}),
      });
    }
    // The line runs from the first day, the dots from the first logged one
    // (S25 r7 TR-8): the empty stretch between said nothing about itself.
    const firstDot = dots.findIndex((v) => v != null);
    const leadEmpty = firstDot < 0 ? dots.length : firstDot;
    // A shaded band over those days, labelled inside (S25 r11 TB-4): a bare
    // note at the baseline read as an axis label.
    // With only today logged the dots are still empty (the live day is not
    // drawn); the band then says when today appears, not "No meals logged"
    // right after a log (UX r2 ignia-walk-signup-first-meal-U-WALK-4-1).
    const todayOnly = firstDot < 0 && live >= 0 && (eat[live] ?? 0) > 0;
    const leadNote =
      leadEmpty >= LEAD_NOTE_MIN_DAYS && kcal.slice(0, leadEmpty).some((v) => v != null)
        ? { label: t(todayOnly ? 'trends.chart.leadTodayTomorrow' : 'trends.chart.leadNothingLogged'), days: leadEmpty }
        : undefined;
    // The chart's own axis maths, so the legend names the hollow pinned dot
    // exactly when the chart draws one (S25 r8 TR-8).
    const offScale = (chartScale([kcal], [{ values: dots, clip: true }], target > 0 ? target : undefined)?.offScale ?? 0) > 0;
    return { k, kcal, isFormula, isHeldDay: k.map((_, i) => isHeld(i)), hasHeld: heldIdx >= 0, dots, labels, bubbles, summary, readout, readoutIsChange: from != null, empty, marks, hasFormula, annotations, leadNote, offScale };
  }, [keys, intake, series, days, milestones, target, calorieRange, held, todayKey, t, locale]);

  const lines = useMemo(
    () => [
      {
        key: 'tdee',
        values: view.kcal,
        // Ink, not the accent (S25 r12 TR-4): red is the alarm colour, and
        // maintenance is no alarm.
        color: colors.ink,
        width: 2.5,
        // Dashed: the formula stretch, and a trip's held stretch (V24-2),
        // which the "Held for travel" mark names.
        dashedAt: (i: number) => view.isFormula[i] || view.isHeldDay[i],
      },
    ],
    [view, colors.ink],
  );
  // Today's dot is left off the plot: a half-logged day (lunch at 380 kcal)
  // stretched the axis down to it and flattened the estimate into a ruler line.
  // Its value still reads in the per-day stepper, as "so far".
  const dots = useMemo(
    () => [{ key: 'intake', values: view.dots, color: colors.lineStrong, radius: 2.25, clipOutliers: true }],
    [view, colors.lineStrong],
  );
  // The audio graph's words (iOS VoiceOver, `AccessibleChart`): the legend's
  // own series names, so what is heard matches what is drawn.
  const audioGraph = useMemo(
    () => ({
      title: t('trends.expenditureTitle'),
      xTitle: t('entry.date'),
      yTitle: t('trends.kcalUnit'),
      unit: t('trends.kcalUnit'),
      decimals: 0,
      xLabel: (key: string) => longDate(key, locale),
      seriesNames: { tdee: t('trends.legendMaintenance'), intake: t('trends.legendIntake') },
    }),
    [t, locale],
  );
  const describeSpan = useDescribeSpan(t, t('trends.kcalUnit'));

  const rangeMin = calorieRange && calorieRange.kcalMin < calorieRange.kcalMax ? calorieRange.kcalMin : null;
  const rangeMax = rangeMin != null ? calorieRange?.kcalMax ?? null : null;
  // Where the band starts in the shown window (V23-3): 0 or not found = all.
  const rangeIdx = rangeFrom ? view.k.findIndex((key) => key >= rangeFrom) : -1;
  const reference = useMemo(
    () =>
      rangeMin != null && rangeMax != null
        ? {
            value: rangeMax,
            bandFrom: rangeMin,
            ...(rangeIdx > 0 ? { from: rangeIdx } : {}),
            // The label prints the rounded range; the band keeps the exact one (S25 r15 N6).
            label: t('trends.chart.rangeLabel', { min: formatNumber(displayKcalRange({ kcalMin: rangeMin, kcalMax: rangeMax }).min, locale), max: formatNumber(displayKcalRange({ kcalMin: rangeMin, kcalMax: rangeMax }).max, locale) }),
            color: colors.muted,
          }
        : target > 0
          ? { value: target, label: t('trends.chart.targetLabel', { kcal: formatNumber(target, locale) }), color: colors.muted }
          : undefined,
    [target, rangeMin, rangeMax, rangeIdx, t, locale, colors.muted],
  );

  return (
    <View style={styles.card} testID="expenditure-card">
      <View style={styles.head}>
        <View style={styles.titleBlock}>
          <Heading level="h3" size={font.body} style={styles.title}>{t('trends.expenditureTitle')}</Heading>
          {/* The window in words, as the other two cards say theirs — the
              chips that named it moved above the charts (S25 TB-11). */}
          <Text style={styles.caption} testID="expenditure-window">{windowCaption(view.k.length, t)}</Text>
          {/* Sighted-only: the chart's own label says the same thing. */}
          {series != null ? (
            <Text
              style={view.readoutIsChange ? styles.readout : styles.caption}
              accessibilityElementsHidden
              importantForAccessibility="no"
              testID="expenditure-readout"
            >
              {view.readout}
            </Text>
          ) : null}
        </View>
      </View>
      {series == null ? (
        <View style={styles.placeholder} testID="expenditure-pending" />
      ) : view.empty ? null : (
        <TrendChart
          dateKeys={view.k}
          lines={lines}
          dots={dots}
          reference={reference}
          markers={view.marks}
          annotations={view.annotations}
          leadNote={view.leadNote}
          summary={view.summary}
          pointLabels={view.labels}
          bubbleLabels={view.bubbles}
          formatY={formatY}
          // The unit under the top tick (UX r2 ignia-t-trends-X-ignia-04-2),
          // stacked so the gutter keeps the numbers' width (S25 TR-7).
          yUnit={t('trends.kcalUnit')}
          yUnitStacked
          xTickLabel={xTickLabel}
          openDay={openDay}
          audioGraph={audioGraph}
          describeSpan={describeSpan}
          testID="expenditure-chart"
        />
      )}
      {view.empty && series != null ? null : (
        <View style={styles.legend} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <LegendItem color={colors.ink} label={t('trends.legendMaintenance')} />
          {/* One dashed entry naming both dashed stretches (S25 r26 V25-2):
              a trip's held days under "Formula" read as back to the formula. */}
          {view.hasFormula || view.hasHeld ? (
            <LegendItem
              color={colors.ink}
              label={t(view.hasHeld ? (view.hasFormula ? 'trends.legendFormulaHeld' : 'trends.legendHeld') : 'trends.legendFormula')}
              dashed
            />
          ) : null}
          {/* Short names, one row (S25 r7 TR-8): "Formula estimate" and
              "Calories logged" beside "Maintenance" wrapped to two rows. The
              audio graph keeps the long names. */}
          <LegendItem color={colors.lineStrong} label={t('trends.legendIntakeShort')} dot />
          {/* No "Target" entry (S25 r6 TR-5): the dotted line carries its
              own "Target 2,331" label in the plot, as "Measured" does.
              One legend, every mark the chart draws in it (S25 r8 TR-8): the
              hollow dot pinned to the edge was in no legend, and the
              milestone had a sentence row of its own — how to read one is
              now in the hint below. Entries only for marks on screen.
              No "Milestone" entry either (S25 r12 TR-1): it wrapped onto a row
              alone on every card; the diamond is named in the bubble when
              scrubbed and in the glossary. */}
          {series != null && !view.empty && view.offScale ? (
            <LegendItem color={colors.lineStrong} label={t('trends.legendOffScale')} hollow testID="expenditure-legend-offscale" />
          ) : null}
        </View>
      )}
      {/* Sighted-only: VoiceOver and TalkBack users have "Open this day in
          History" as an action on the chart itself. */}
      {series != null && !view.empty && !hintSeen ? (
        <Text style={styles.hint} accessibilityElementsHidden importantForAccessibility="no" testID="trends-open-day-hint">
          {t('trends.chart.openDayHint')}
        </Text>
      ) : null}
    </View>
  );
}

export const ExpenditureCard = memo(ExpenditureCardImpl);

// ─── Weight ──────────────────────────────────────────────────────────────────

export interface WeightTrendCardProps {
  keys: readonly string[];
  series: readonly WeightSeriesPoint[];
  days: number;
  unitSystem: UnitSystem;
  milestones: Record<string, Date>;
  /** THE pace (core `weightPace`), lb/week. Unused since S25 r18 TR-13 (the
   *  card reads the trend now; the pace is the lead's and Body's); kept so
   *  callers need no change. */
  paceLbPerWeek?: number | null;
  onOpenBody: () => void;
  /** The empty state's next action (opens the weigh-in sheet). Omit and the
   *  empty state is text only. */
  onLogWeight?: () => void;
  onOpenDay: (dateKey: string) => void;
  /** The shared range. Without it the caption is static text. */
  range?: TrendRange;
  onRange?: (r: TrendRange) => void;
  cap?: number;
  /** The account's trips: a weigh-in logged on one is drawn hollow and named
   *  in the legend (S25 r20 V16-5), because it stays out of the trend. */
  tripPeriods?: readonly TravelPeriod[];
  t: TFn;
  locale: Locale;
}

function WeightTrendCardImpl({ keys, series, days, unitSystem, milestones, onOpenBody, onLogWeight, onOpenDay, range, onRange, cap, tripPeriods, t, locale }: WeightTrendCardProps) {
  // While the first chart's hint shows, it is the one line on how to read a ◆.
  const [hintSeen] = useDismissedStub('trends.hint.openDay.seen');
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const unit = bodyWeightUnit(unitSystem);
  const openDay = useOpenDay(onOpenDay, t);
  const formatY = useCallback((v: number) => formatNumber(v, locale, { maximumFractionDigits: 1 }), [locale]);
  const xTickLabel = useXTickLabel(locale);

  const view = useMemo(() => {
    const k = keys.slice(-days);
    const s = series.slice(-days);
    const oneDecimal = { minimumFractionDigits: 1, maximumFractionDigits: 1 };
    const show = (lb: number) => formatNumber(toDisplayWeight(lb, unitSystem), locale, oneDecimal);
    const scale = s.map((p) => (p.scale == null ? null : toDisplayWeight(p.scale, unitSystem)));
    // Trip weigh-ins as their own hollow series (S25 r20 V16-5): the trend
    // flattened while the trip's dots kept falling, and nothing on the chart
    // said those dots were different.
    const onTrip = k.map((key) => (tripPeriods?.length ? isTravelDay(key, tripPeriods) : false));
    const homeScale = scale.map((v, i) => (onTrip[i] ? null : v));
    const tripScale = scale.map((v, i) => (onTrip[i] ? v : null));
    const hasTrip = tripScale.some((v) => v != null);
    const trend = s.map((p) => (p.trend == null ? null : toDisplayWeight(p.trend, unitSystem)));
    const { marks, names } = milestoneMarks(milestones, k, trend);
    const labels: string[] = [];
    const bubbles: string[] = [];
    k.forEach((key, i) => {
      const date = longDate(key, locale);
      const p = s[i];
      const head =
        p.scale != null && p.trend != null
          ? t('trends.chart.weighed', { date, w: show(p.scale), trend: show(p.trend), u: unit })
          : p.trend != null
            ? t('trends.chart.noWeighIn', { date, trend: show(p.trend), u: unit })
            : t('trends.chart.noWeighInsYet', { date });
      const ms = milestoneWords(names[i], t);
      labels.push([head, ...ms].join(' · '));
      const short =
        p.scale != null && p.trend != null
          ? t('trends.chart.bubbleWeighed', { w: show(p.scale), trend: show(p.trend), u: unit })
          : p.trend != null
            ? t('trends.chart.bubbleTrend', { trend: show(p.trend), u: unit })
            : t('trends.chart.bubbleNoWeighIns');
      bubbles.push([shortDate(key, locale), short, ...ms].join(' · '));
    });
    const weighIns = s.filter((p) => p.scale != null).length;
    const trended = trend.filter((v): v is number => v != null);
    const first = trended[0];
    const last = trended[trended.length - 1];
    const delta = first != null && last != null ? last - first : 0;
    const flat = Math.abs(delta) < (unitSystem === 'metric' ? 0.2 : 0.5);
    const trendKey: I18nKey = flat ? 'a11y.trend.flat' : delta < 0 ? 'a11y.trend.down' : 'a11y.trend.up';
    const summary =
      first != null && last != null
        ? t('a11y.chart.weight', {
            days: k.length,
            from: formatNumber(first, locale, oneDecimal),
            to: formatNumber(last, locale, oneDecimal),
            unit,
            trend: t(trendKey),
          })
        : t('trends.chart.weightEmpty', { days: k.length });
    // Where the trend stands now (S25 r18 TR-13): the pace sentence was here
    // word for word as Trends' lead says it and Body's hero says it, three
    // times on two tabs. Never the change across the drawn range either (S25
    // r2 TB-1): that was a second answer to the pace question.
    const readout = last != null ? t('trends.weightTrendNow', { trend: formatNumber(last, locale, oneDecimal), u: unit }) : null;
    return { k, scale, homeScale, tripScale, hasTrip, trend, labels, bubbles, summary, readout, marks, markLegend: milestoneLegend(marks, names, t, !hintSeen), weighIns };
  }, [keys, series, days, unitSystem, milestones, tripPeriods, t, locale, unit, hintSeen]);

  const lines = useMemo(() => [{ key: 'trend', values: view.trend, color: colors.teal, width: 2.5 }], [view, colors.teal]);
  const dots = useMemo(
    () =>
      view.hasTrip
        ? [
            { key: 'scale', values: view.homeScale, color: colors.lineStrong, radius: 2.75 },
            { key: 'trip', values: view.tripScale, color: colors.lineStrong, radius: 2.75, hollow: true },
          ]
        : [{ key: 'scale', values: view.scale, color: colors.lineStrong, radius: 2.75 }],
    [view, colors.lineStrong],
  );
  // Same as the expenditure card's: legend names, display unit, one decimal —
  // the precision the per-day sentences already read weights at.
  const audioGraph = useMemo(
    () => ({
      title: t('trends.weightChartTitle'),
      xTitle: t('entry.date'),
      yTitle: unit,
      unit,
      decimals: 1,
      xLabel: (key: string) => longDate(key, locale),
      seriesNames: { trend: t('trends.legendTrend'), scale: t('trends.legendScale'), trip: t('trends.legendTripWeighIns') },
    }),
    [t, locale, unit],
  );
  const describeSpan = useDescribeSpan(t, unit);
  const readoutShown = view.readout != null && view.weighIns > 0;

  return (
    <View style={styles.card} testID="weight-trend-card">
      {/* The title and the link share one row, centred on each other — the
          link used to centre on the title AND the caption below it, and sat
          between the two lines (sim review 2026-10-06). */}
      {/* Stacks at large text (S25 AX-9): side by side, the title broke a
          syllable per line around the link. */}
      <AdaptiveRow style={styles.titleRow}>
        <Heading level="h3" size={font.body} style={[styles.title, styles.titleGrow]}>{t('trends.weightChartTitle')}</Heading>
        <PressScale
          style={styles.link}
          accessibilityRole="link"
          accessibilityLabel={t('trends.openBody')}
          onPress={() => {
            haptics.tap();
            onOpenBody();
          }}
          testID="weight-trend-open-body"
        >
          <Text style={styles.linkText} maxFontSizeMultiplier={1.3}>{t('trends.openBodyShort')}</Text>
        </PressScale>
      </AdaptiveRow>
      <View style={styles.captionRow}>
        {range && onRange && cap ? (
          <RangeMenu range={range} onRange={onRange} cap={cap} days={view.k.length} t={t} testID="weight-trend-window" />
        ) : (
          // The chart's window; the readout beside it names no other one
          // since it stopped being the 4-week pace (S25 r3 TR-5, r18 TR-13).
          <Text style={styles.caption} testID="weight-trend-window">{windowCaption(view.k.length, t)}</Text>
        )}
        {readoutShown ? (
          <Text style={styles.readout} testID="weight-trend-readout">
            {view.readout}
          </Text>
        ) : null}
      </View>
      {view.weighIns === 0 ? (
        // A soft placeholder the size of the chart it stands in for, with the
        // sentence inside it — a legend over no chart described lines that
        // were not drawn.
        <View style={styles.emptyBox} testID="weight-trend-empty">
          <Text style={styles.emptyText}>{t('trends.chart.weightEmpty', { days: view.k.length })}</Text>
          {onLogWeight ? (
            <PressScale
              style={styles.emptyAction}
              accessibilityRole="button"
              onPress={() => {
                haptics.tap();
                onLogWeight();
              }}
              testID="weight-trend-empty-log"
            >
              <Text style={styles.linkText} maxFontSizeMultiplier={1.3}>{t('body.logWeight')}</Text>
            </PressScale>
          ) : null}
        </View>
      ) : (
        <>
          {/* Said ABOVE the chart (S25 r21 V16-5): the trip's hollow dots are
              the chart's newest, so at rest they sat in the tab bar's fade
              with their legend below the fold, and the trend's flattening
              read as unexplained. */}
          {view.hasTrip ? (
            <Text style={styles.caption} testID="weight-trip-note">
              {t('trends.weightTripNote')}
            </Text>
          ) : null}
          <TrendChart
            dateKeys={view.k}
            lines={lines}
            dots={dots}
            markers={view.marks}
            summary={view.summary}
            pointLabels={view.labels}
            bubbleLabels={view.bubbles}
            formatY={formatY}
            yUnit={unit}
            xTickLabel={xTickLabel}
            openDay={openDay}
            audioGraph={audioGraph}
            describeSpan={describeSpan}
            testID="weight-trend-chart"
          />
          <View style={styles.legend} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <LegendItem color={colors.teal} label={t('trends.legendTrend')} />
            <LegendItem color={colors.lineStrong} label={t('trends.legendScale')} dot />
            {view.hasTrip ? (
              <LegendItem color={colors.lineStrong} label={t('trends.legendTripWeighIns')} hollow testID="weight-legend-trip" />
            ) : null}
            {/* Every chart that draws a ◆ names it (S25 r14 TR-2), by its
                name, on a line of its own (r20 TR-16). */}
            {view.markLegend ? (
              <Text style={[styles.legendText, styles.legendMilestone]} testID="weight-legend-milestone">{view.markLegend}</Text>
            ) : null}
          </View>
        </>
      )}
    </View>
  );
}

export const WeightTrendCard = memo(WeightTrendCardImpl);

export interface WeightTrendRowProps {
  /** `weightTrendSeries` over the page's keys; the newest trend is read. */
  series: readonly WeightSeriesPoint[];
  unitSystem: UnitSystem;
  onOpenBody: () => void;
  /** With no weigh-in yet the row's action logs one instead. */
  onLogWeight?: () => void;
  t: TFn;
  locale: Locale;
}

/**
 * Weight on Trends as ONE line that opens Body (UX r4
 * ignia-t-trends-M-LEN-2-1, owner decision): the chart is Body's, drawn in
 * full there; Trends at ~2.65 screens kept a second copy of it. The row keeps
 * the one figure Trends needs — where the trend stands now.
 */
function WeightTrendRowImpl({ series, unitSystem, onOpenBody, onLogWeight, t, locale }: WeightTrendRowProps) {
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const stacked = useStacked();
  let last: number | null = null;
  for (let i = series.length - 1; i >= 0; i--) {
    if (series[i].trend != null) {
      last = series[i].trend;
      break;
    }
  }
  const unit = bodyWeightUnit(unitSystem);
  const readout =
    last != null
      ? t('trends.weightTrendNow', {
          trend: formatNumber(toDisplayWeight(last, unitSystem), locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
          u: unit,
        })
      : null;
  const empty = readout == null && onLogWeight != null;
  const title = t('trends.weightChartTitle');
  return (
    <PressScale
      style={[styles.card, styles.row]}
      accessibilityRole="button"
      accessibilityLabel={[title, readout ?? (empty ? t('body.logWeight') : t('trends.openBodyShort'))].join(', ')}
      accessibilityHint={empty ? undefined : t('a11y.opensBody')}
      onPress={() => {
        haptics.tap();
        if (empty) onLogWeight?.();
        else onOpenBody();
      }}
      testID="weight-trend-row"
    >
      <Text style={[styles.title, styles.rowTitle, stacked && styles.rowTitleOwn]} numberOfLines={stacked ? undefined : 2}>{title}</Text>
      <Text style={empty ? styles.linkText : styles.readout} testID="weight-trend-readout">
        {readout ?? (empty ? t('body.logWeight') : t('trends.openBodyShort'))}
      </Text>
      <Glyph ios="chevron.right" android="chevron-forward" size={14} color={colors.muted} />
    </PressScale>
  );
}

export const WeightTrendRow = memo(WeightTrendRowImpl);

// ─── Macros (protein, carbs, fat) ────────────────────────────────────────────

/** The protein line's smoothing: a trailing average over this many days. A
 *  single day's protein swings with one meal; a week is the unit the target
 *  is actually kept over. */
export const PROTEIN_AVG_DAYS = 7;

/**
 * Trailing mean over the last `window` days with a value, per day — null
 * until the first value. Gaps are skipped, not counted as zero: a day with no
 * food logged says nothing about protein.
 */
export function trailingMean(values: readonly (number | null)[], window: number): (number | null)[] {
  return values.map((_, i) => {
    let sum = 0;
    let n = 0;
    for (let j = Math.max(0, i - window + 1); j <= i; j++) {
      const v = values[j];
      if (v != null) {
        sum += v;
        n++;
      }
    }
    return n > 0 ? sum / n : null;
  });
}

/**
 * The macros the card can plot. Protein leads (it has a target and is the one
 * the app coaches); carbs and fat were never drawn over time at all while
 * Cronometer charts every nutrient (re-score 3, U3). Fibre is not here because
 * Ignia does not record it — a `DailyLog` has no fibre field, and adding one
 * is a rules change, not a chart.
 */
export const MACRO_TABS = ['protein', 'carbs', 'fat'] as const;
export type MacroTab = (typeof MACRO_TABS)[number];

const MACRO_LABEL: Record<MacroTab, I18nKey> = { protein: 'macro.protein', carbs: 'macro.carbs', fat: 'macro.fat' };
/** The lower-case noun the per-day sentences use ("42 g carbs"). Protein
 *  keeps its own, older strings. */
const MACRO_NAME: Record<Exclude<MacroTab, 'protein'>, I18nKey> = { carbs: 'trends.chart.carbsName', fat: 'trends.chart.fatName' };

export interface ProteinTrendCardProps {
  keys: readonly string[];
  /** Protein (g) per day, null on a day with no food logged. */
  protein: readonly (number | null)[];
  /** Carbs / fat (g) per day, null on a day without them. Omit and the card
   *  is protein-only, with no selector. */
  carbs?: readonly (number | null)[];
  fat?: readonly (number | null)[];
  days: number;
  /** The target the dotted line shows: today's (the plan's or trip's own
   *  while one is on, the same number as Today's ring). */
  target: number;
  /** Each day's own target (g), aligned with `keys`; a day's hit counts
   *  against it (S25 r22 V21-1). Omit and every day uses `target`. */
  dayTargets?: readonly number[];
  /** Each day's plan protein minimum, aligned with `dayTargets`; null = none. */
  dayFloors?: readonly (number | null)[];
  milestones: Record<string, Date>;
  onOpenDay: (dateKey: string) => void;
  /** The empty state's next action (opens the food sheet). Omit and the
   *  empty state is text only. */
  onLogFood?: () => void;
  /** The user's day in progress (`useTrends().todayKey`). */
  todayKey?: string;
  range?: TrendRange;
  onRange?: (r: TrendRange) => void;
  cap?: number;
  t: TFn;
  locale: Locale;
}

function ProteinTrendCardImpl({ keys, protein, carbs, fat, days, target, dayTargets, dayFloors, milestones, onOpenDay, onLogFood, todayKey, range, onRange, cap, t, locale }: ProteinTrendCardProps) {
  const [hintSeen] = useDismissedStub('trends.hint.openDay.seen');
  const styles = useThemedStyles(createStyles);
  const { colors, scheme } = useTheme();
  const openDay = useOpenDay(onOpenDay, t);
  const formatY = useCallback((v: number) => formatNumber(Math.round(v), locale), [locale]);
  const xTickLabel = useXTickLabel(locale);
  const selectable = carbs != null && fat != null;
  // Remembered per device, like the panel tabs on this screen.
  const [macroRaw, setMacro] = usePersistedTab('trends.macro', MACRO_TABS, 'protein');
  const macro: MacroTab = selectable ? (macroRaw as MacroTab) : 'protein';
  const isProtein = macro === 'protein';
  const goal = isProtein ? target : 0;
  const macroSegments = useMemo(
    () => MACRO_TABS.map((m) => ({ key: m, label: t(MACRO_LABEL[m]), testID: `macro-tab-${m}` })),
    [t],
  );

  const view = useMemo(() => {
    const source = macro === 'carbs' ? (carbs ?? []) : macro === 'fat' ? (fat ?? []) : protein;
    const k = keys.slice(-days);
    const live = liveIndex(k, todayKey);
    // Today is left out of the dots and the average, for the reason the
    // maintenance chart leaves today's intake dot out: a lunchtime total is
    // not a day's protein.
    const g = completeDaysOnly(source.slice(-days), live);
    const avg = trailingMean(g, PROTEIN_AVG_DAYS).map((v, i) => (live >= 0 && i >= live ? null : v));
    const name = isProtein ? '' : t(MACRO_NAME[macro as Exclude<MacroTab, 'protein'>]);
    const title = t(isProtein ? 'trends.proteinChartTitle' : MACRO_LABEL[macro]);
    const { marks, names } = milestoneMarks(milestones, k, avg);
    const labels: string[] = [];
    const bubbles: string[] = [];
    k.forEach((key, i) => {
      const date = longDate(key, locale);
      const v = g[i];
      const a = avg[i];
      const avgText = a != null ? t('trends.chart.proteinAvg', { g: formatNumber(Math.round(a), locale) }) : null;
      const ms = milestoneWords(names[i], t);
      const grams = v != null ? formatNumber(v, locale) : '';
      const head =
        v != null
          ? isProtein
            ? t('trends.chart.proteinPoint', { date, g: grams })
            : t('trends.chart.macroPoint', { date, g: grams, name })
          : i === live
            ? t('trends.chart.proteinToday', { date })
            : t('trends.chart.proteinNone', { date });
      labels.push([head, avgText, ...ms].filter(Boolean).join(' · '));
      const short =
        v != null
          ? isProtein
            ? t('trends.chart.bubbleProtein', { g: grams })
            : t('trends.chart.bubbleMacro', { g: grams, name })
          : t('trends.chart.notLogged');
      bubbles.push([shortDate(key, locale), short, avgText, ...ms].filter(Boolean).join(' · '));
    });
    const logged = g.filter((v): v is number => v != null);
    // Only today logged: the day in progress is not drawn, so the empty state
    // says when it appears, as the calorie chart's band does (UX r6
    // f-44-trends-new-U-WALK-4-1: "No food logged" right after a first log).
    const todayOnly = logged.length === 0 && live >= 0 && (source.slice(-days)[live] ?? 0) > 0;
    const mean = logged.length ? Math.round(logged.reduce((s, v) => s + v, 0) / logged.length) : 0;
    const dayGoals = dayTargets?.slice(-days);
    const hit = goal > 0 ? g.filter((v, i) => v != null && v >= (dayGoals?.[i] || goal)).length : 0;
    // Days at or over a plan's protein minimum (UX r1 OQ-1, owner default:
    // count them as History does — "122 g minimum met" is a good day there).
    const dayMins = dayFloors?.slice(-days);
    const hasFloor = isProtein && goal > 0 && dayMins != null && dayMins.length === g.length && dayMins.some((m) => m != null);
    const floorHit = hasFloor
      ? g.filter((v, i) => v != null && v >= (dayMins![i] ?? (dayGoals?.[i] || goal))).length
      : 0;
    // The line steps when the target moved in the window (S25 r23 V22-1).
    // Same length test as the drawn steps, or the summary names a step line
    // the chart did not draw (r23 review).
    const moved = goal > 0 && dayGoals != null && dayGoals.length === k.length && dayGoals.some((v) => Math.abs((v || goal) - goal) >= 0.5);
    // The last step, said in the legend (S25 r25 V24-1): the dotted line
    // jumped 145 → 160 near Dec 3 with nothing saying why, under a headline
    // that counts each day against its own target.
    let targetStep: string | null = null;
    if (moved && dayGoals) {
      const own = dayGoals.map((v) => v || goal);
      for (let i = own.length - 1; i > 0; i--) {
        if (Math.abs(own[i] - own[i - 1]) >= 0.5) {
          targetStep = t('trends.legendTargetStep', {
            before: formatNumber(Math.round(own[i - 1]), locale),
            after: formatNumber(Math.round(own[i]), locale),
            date: shortDate(k[i], locale),
          });
          break;
        }
      }
    }
    const summary = [
      logged.length
        ? isProtein
          ? t('trends.chart.proteinSummary', { days: k.length, avg: formatNumber(mean, locale) })
          : t('trends.chart.macroSummary', { days: k.length, avg: formatNumber(mean, locale), title })
        : todayOnly
          ? t('trends.chart.leadTodayTomorrow')
          : isProtein
            ? t('trends.chart.proteinEmpty', { days: k.length })
            : t('trends.chart.macroEmpty', { days: k.length, name }),
      goal > 0 && logged.length
        ? t(moved ? 'trends.chart.proteinSummaryTargetSteps' : 'trends.chart.proteinSummaryTarget', {
            g: formatNumber(goal, locale),
            hit: formatNumber(hit, locale),
            days: formatNumber(logged.length, locale),
          })
        : null,
    ]
      .filter(Boolean)
      .join(' ');
    // The average and days at target, in sight (re-score 3, U1) — the summary
    // computed both and only VoiceOver heard them.
    // One sentence (S25 TB-5): the days at target lead when there is a
    // target, because that is the number the target is kept by.
    // Today is out of the count (above), and the sentence says so (S25 r4
    // TB-4): "Last 21 days" over "19 of 20 days" read as a day gone missing.
    // Carbs and fat have no target, so their average is set against the band
    // most days fell in (TB-7) — a bare "Averaging 210 g" said nothing.
    const band = goal > 0 ? null : typicalBand(g);
    const readout = logged.length
      ? goal > 0
        ? hasFloor
          ? t(live >= 0 ? 'trends.chart.proteinFloorTakeBeforeToday' : 'trends.chart.proteinFloorTake', {
              floorHit: formatNumber(floorHit, locale),
              hit: formatNumber(hit, locale),
              days: formatNumber(logged.length, locale),
              g: formatNumber(mean, locale),
            })
          : t(live >= 0 ? 'trends.chart.proteinHitTakeBeforeToday' : 'trends.chart.proteinHitTake', {
              hit: formatNumber(hit, locale),
              days: formatNumber(logged.length, locale),
              g: formatNumber(mean, locale),
            })
        : band && band.high > band.low
          ? t('trends.chart.macroTakeBand', {
              g: formatNumber(mean, locale),
              low: formatNumber(Math.round(band.low), locale),
              high: formatNumber(Math.round(band.high), locale),
            })
          : t('trends.chart.macroTake', { g: formatNumber(mean, locale) })
      : null;
    return { k, g, avg, labels, bubbles, summary, readout, marks, markLegend: milestoneLegend(marks, names, t, !hintSeen), logged: logged.length, todayOnly, title, targetStep };
  }, [keys, protein, carbs, fat, macro, isProtein, days, goal, dayTargets, dayFloors, milestones, todayKey, t, locale, hintSeen]);

  // `good`, not the macro `protein` green: that one is tuned for fills and
  // measures under 3:1 as a thin line on light paper (UX_AUDIT S18-2). Carbs
  // are an amber that clears 3:1 on the CARD the line is drawn on: the ember
  // `habitFasting` measured 2.85:1 on light `card` (sim review 2026-10-06), so
  // light mode takes `warn` (4.5:1, the same amber family, darker); dark keeps
  // the ember, bright on near-black.
  const lineColor =
    macro === 'carbs' ? (scheme === 'light' ? colors.warn : colors.habitFasting) : macro === 'fat' ? colors.fat : colors.good;
  const lines = useMemo(() => [{ key: 'avg', values: view.avg, color: lineColor, width: 2.5 }], [view, lineColor]);
  const dots = useMemo(() => [{ key: 'protein', values: view.g, color: colors.lineStrong, radius: 2.5 }], [view, colors.lineStrong]);
  // Each day is scored against its own target (`dayTargets`), so the line
  // is drawn the same way (S25 r23 V22-1): a flat 160 over days counted
  // against 145 put "at target" dots under the target line.
  const reference = useMemo(() => {
    if (!(goal > 0)) return undefined;
    const own = dayTargets?.slice(-days);
    const steps = own && own.length === view.k.length ? own.map((v) => v || goal) : undefined;
    return {
      value: goal,
      label: t('trends.chart.proteinTargetLabel', { g: formatNumber(goal, locale) }),
      color: colors.muted,
      ...(steps ? { steps } : {}),
    };
  }, [goal, dayTargets, days, view.k.length, t, locale, colors.muted]);
  const dailyLegend = isProtein ? t('trends.legendProtein') : t('trends.legendDaily');
  const audioGraph = useMemo(
    () => ({
      title: view.title,
      xTitle: t('entry.date'),
      yTitle: t('unit.g'),
      unit: t('unit.g'),
      decimals: 0,
      xLabel: (key: string) => longDate(key, locale),
      seriesNames: { avg: t('trends.legendProteinAvg'), protein: dailyLegend },
    }),
    [t, locale, view.title, dailyLegend],
  );
  const describeSpan = useDescribeSpan(t, t('unit.g'));

  return (
    <View style={styles.card} testID="protein-trend-card">
      <View style={styles.titleBlock}>
        {/* The window beside the title, not a line under it (UX r5
            ignia-t-trends-M-LEN-2-1: Trends ran ~2.1 screens; the Protein
            card is what sat past 2.0). It wraps under the title when the two
            do not fit. */}
        <View style={styles.head}>
          <Heading level="h3" size={font.body} style={styles.title}>{view.title}</Heading>
          {range && onRange && cap ? (
            <RangeMenu range={range} onRange={onRange} cap={cap} days={view.k.length} t={t} testID="protein-trend-window" />
          ) : (
            <Text style={styles.caption} testID="protein-trend-window">{windowCaption(view.k.length, t)}</Text>
          )}
        </View>
        {view.readout ? (
          <Text style={styles.readout} accessibilityElementsHidden importantForAccessibility="no" testID="protein-trend-readout">
            {view.readout}
          </Text>
        ) : null}
      </View>
      {selectable ? (
        <SegmentedControl
          segments={macroSegments}
          value={macro}
          onChange={setMacro}
          maxFontSizeMultiplier={1.3}
          testID="macro-tabs"
        />
      ) : null}
      {view.logged === 0 ? (
        <>
          <Text style={styles.empty}>
            {view.todayOnly
              ? t('trends.chart.leadTodayTomorrow')
              : isProtein
                ? t('trends.chart.proteinEmpty', { days: view.k.length })
                : t('trends.chart.macroEmpty', { days: view.k.length, name: t(MACRO_NAME[macro as Exclude<MacroTab, 'protein'>]) })}
          </Text>
          {onLogFood ? (
            <PressScale
              style={[styles.emptyAction, styles.emptyActionStart]}
              accessibilityRole="button"
              onPress={() => {
                haptics.tap();
                onLogFood();
              }}
              testID="protein-trend-empty-log"
            >
              <Text style={styles.linkText} maxFontSizeMultiplier={1.3}>{t('log.openA11y')}</Text>
            </PressScale>
          ) : null}
        </>
      ) : (
        <TrendChart
          dateKeys={view.k}
          lines={lines}
          dots={dots}
          reference={reference}
          markers={view.marks}
          summary={view.summary}
          pointLabels={view.labels}
          bubbleLabels={view.bubbles}
          formatY={formatY}
          // The top tick carries its unit, as the Weight chart's does (S25 r18
          // TR-11): "180" stood bare. Maintenance stacks its "kcal" under the
          // tick instead: on one line it widens the gutter enough to push
          // "Measured from here" off its stub (TR-7).
          yUnit={t('unit.g')}
          xTickLabel={xTickLabel}
          openDay={openDay}
          audioGraph={audioGraph}
          describeSpan={describeSpan}
          // Shorter than the 132 default (UX r5 ignia-t-trends-M-LEN-2-1,
          // owner: shorten the Protein chart): the protein band is narrow
          // (a few tens of grams), so the line keeps its shape at this height.
          height={PROTEIN_CHART_H}
          testID="protein-trend-chart"
        />
      )}
      <View style={[styles.legend, styles.legendTight]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <LegendItem color={lineColor} label={t('trends.legendProteinAvg')} />
        <LegendItem color={colors.lineStrong} label={dailyLegend} dot />
        {goal > 0 && !view.targetStep ? <LegendItem color={colors.muted} label={t('trends.legendTarget')} dotted /> : null}
        {/* A stepped target names both values and the day it moved (V24-1). */}
        {goal > 0 && view.targetStep ? (
          <LegendItem color={colors.muted} label={view.targetStep} dotted testID="protein-legend-target-step" />
        ) : null}
        {/* Every chart that draws a ◆ names it (S25 r14 TR-2), by its name,
            on a line of its own (r20 TR-16). */}
        {view.markLegend ? (
          <Text style={[styles.legendText, styles.legendMilestone]} testID="protein-legend-milestone">{view.markLegend}</Text>
        ) : null}
      </View>
    </View>
  );
}

export const ProteinTrendCard = memo(ProteinTrendCardImpl);

const createStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    card: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: space.lg, gap: space.sm, marginTop: space.md },
    head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: space.sm },
    title: { fontFamily: type.heading, fontSize: font.body, color: colors.ink },
    titleBlock: { flexShrink: 1, gap: 2 },
    // `small`, not `tiny`: the theme keeps 12 pt for uppercase eyebrows, and
    // these are sentences (sim review 2026-10-06).
    caption: { fontSize: font.small, color: colors.muted },
    titleRow: { gap: space.sm },
    titleGrow: { flex: 1 },
    captionRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: space.sm },
    // The change over the range — a figure, so it reads in ink, not muted.
    readout: { fontSize: font.small, color: colors.ink, fontWeight: '600', fontVariant: ['tabular-nums'] },
    hint: { fontSize: font.small, color: colors.muted },
    // Same reserved height as the drawn chart (plot + x labels), so the card
    // does not jump when the deferred series lands. The scrub bubble floats
    // over the header now and reserves nothing (re-score 3, V2).
    placeholder: { height: 132 + 18, borderRadius: radius.sm, backgroundColor: colors.inputBg, opacity: 0.6 },
    empty: { fontSize: font.small, color: colors.muted },
    emptyBox: { minHeight: 132, borderRadius: radius.sm, backgroundColor: colors.inputBg, borderWidth: 1, borderColor: colors.line, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', padding: space.lg },
    emptyText: { fontSize: font.small, color: colors.muted, textAlign: 'center' },
    // The empty state's next action, a link-styled TARGET box.
    emptyAction: { minHeight: TARGET, minWidth: TARGET, justifyContent: 'center', alignItems: 'center', paddingHorizontal: space.sm },
    emptyActionStart: { alignSelf: 'flex-start', paddingHorizontal: 0 },
    // The caption-as-menu: 44 dp tall like every control here, its face the
    // caption plus a chevron in the link colour.
    rangeMenu: { minHeight: TARGET, justifyContent: 'center' },
    rangeFace: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    rangeFaceText: { fontSize: font.small, color: colors.teal, fontWeight: '700' },
    legend: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
    // Protein's legend rows sit closer (UX r5 M-LEN-2-1); the items keep
    // their column gap.
    legendTight: { rowGap: space.xs },
    legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    legendDot: { width: 6, height: 6, borderRadius: 3 },
    legendText: { fontSize: font.small, color: colors.muted, flexShrink: 1 },
    legendMilestone: { flexBasis: '100%' },
    link: { minHeight: TARGET, justifyContent: 'center', paddingHorizontal: space.xs },
    linkText: { fontSize: font.small, color: colors.teal, fontWeight: '700' },
    // The one-line weight row (UX r4): a card's frame, one TARGET-tall line.
    row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', minHeight: TARGET, paddingVertical: space.md, columnGap: space.sm },
    rowTitle: { flexGrow: 1, flexShrink: 1 },
    // Large text: the title takes the first line whole, the readout the next
    // ("W…" beside the number at 200 %, UX r7 t-trends-M-TRUNC-1-1).
    rowTitleOwn: { flexBasis: '100%', flexShrink: 0 },
  });
