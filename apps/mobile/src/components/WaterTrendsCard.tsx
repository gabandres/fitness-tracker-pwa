import { useCallback, useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import {
  WATER_CARD_MIN_DAYS,
  WATER_STRIP_CEILING_FLOZ,
  WATER_WINDOW_DAYS,
  parseYmd,
  waterBarFraction,
} from '@macrolog/core';
import type { WaterTrends } from '@/hooks/useWaterTrends';
import { useT, useLocale } from '@/i18n';
import { formatDate, formatNumber } from '@/lib/date-format';
import { useThemedStyles, type Theme } from '@/lib/theme-context';
import { useDismissedStub } from '@/hooks/useDismissedStub';
import { StubLabel } from '@/components/StubLabel';
import { font, radius, space, TARGET, type } from '@/theme';
import { PressScale } from '@/lib/motion';
import * as haptics from '@/lib/haptics';
import { GapMarker, MedianLine, StripDates, useStripAudioGraph } from '@/components/charts/StripParts';
import { AccessibleChart } from '@/components/charts/AccessibleChart';
import { useAdjustableDays } from '@/components/charts/useAdjustableDays';

/** Axis numerals are glyphs in a fixed-height strip: they scale with the OS
 *  text size, but only this far, or they overrun the gridline they name. */
const AXIS_MAX_SCALE = 1.3;

/**
 * Water on Trends — a typical day, fourteen columns, a coverage line (#115 §3).
 *
 * ## Built to clear the bar the fasting card failed first
 *
 * The fasting card v1 rendered perfectly and was a bad chart: a real 16:8 habit
 * drew twelve bars between 65% and 73% of the strip — a barcode with no axis,
 * and the median line drawn in `faint` vanished into the bars. What fixed it was
 * three things, and all three are copied here deliberately rather than
 * rediscovered: **a sentence the chart cannot say** (a range — pure description),
 * **the median drawn in `ink` ON TOP** of the bars, and **a labelled axis** so a
 * bar height means something.
 *
 * Water is *more* prone to that failure than fasting, not less. Someone who
 * drinks consistently produces fourteen near-identical bars by definition, so
 * the range sentence is carrying most of the meaning and the strip is what makes
 * it checkable.
 *
 * ## What it refuses to draw
 *
 * **No goal, no ring, no streak, and no "you are behind".** Ignia holds no daily
 * water target, does not ask for one, and this card must not imply one — the
 * same call ADR-0032 made for fasting protocols and ADR-0028 made for soreness.
 * The reference line is the user's own median. The axis tops out at 100 fl oz
 * rather than at a gallon precisely so the scale is not read as a verdict; the
 * argument is in `water-history.ts` and a test defends it.
 *
 * **A day with no water logged is a dashed mark at the baseline**, never a
 * zero-height bar. Ignia cannot tell a day nobody logged from a day nobody
 * drank, and a zero would pick the second reading — a claim about the user
 * rather than about the data.
 *
 * ## The stub row is the feature for nine users in ten
 *
 * Measured, not assumed: 34 of 43 accounts (79%) have no water in a fourteen-day
 * window and 5 more are short of the bar (`scripts/trends-water-states.mjs`).
 * So this row, not the chart, is what almost everyone meets. It goes to Today,
 * where the water row and its quick pills are — the only place the emptiness can
 * actually be resolved — and `replace` rather than `push`, because Today is a
 * SIBLING TAB and pushing a tab route stacks a second copy of it over Trends.
 */
export function WaterTrendsCard({
  water,
  hideHeader = false,
}: {
  water: WaterTrends;
  /** True when this card is one face of a consolidated panel, whose tab strip
   *  already names it (ADR-0034 decision 4). Two labels for one card reads as a
   *  mistake. */
  hideHeader?: boolean;
}) {
  const styles = useThemedStyles(createStyles);
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const [stubDismissed, dismissStub] = useDismissedStub('trends.stub.water.dismissed');

  // The unit lives in one place across three locales — es-PR says `oz` where
  // the other two say `fl oz`.
  const unit = t('water.unit');

  // The strip as one adjustable element (summary + a day at a time). Built
  // before the early returns so the hook order never changes with the state.
  const days = useMemo(() => (water.kind === 'card' ? water.window.days : []), [water]);
  const summary =
    water.kind === 'card'
      ? t('trends.chart.waterSummary', {
          n: formatNumber(WATER_WINDOW_DAYS, locale),
          m: formatNumber(Math.round(water.window.medianFlOz), locale),
          u: unit,
          count: formatNumber(water.window.daysLogged, locale),
        })
      : '';
  // One sentence per day — the stepper's value and the audio graph's labels.
  const pointLabels = useMemo(
    () =>
      days.map((day) => {
        const date = formatDate(parseYmd(day.dateKey), locale, { weekday: 'short', month: 'short', day: 'numeric' });
        if (day.flOz == null) return t('trends.chart.noWater', { date });
        return t('trends.chart.waterPoint', { date, n: formatNumber(Math.round(day.flOz), locale), u: unit });
      }),
    [days, t, locale, unit],
  );
  // A day opens in History — by tap, and by the stepper's rotor action.
  const openDay = useCallback(
    (dateKey: string) => {
      haptics.tap();
      router.push(`/history/${dateKey}`);
    },
    [router],
  );
  const stepper = useAdjustableDays(days.length, summary, (i) => pointLabels[i] ?? '', {
    actions: [{ name: 'openDay', label: t('trends.chart.openDayAction'), run: (i) => days[i] && openDay(days[i].dateKey) }],
  });
  const dateKeys = useMemo(() => days.map((d) => d.dateKey), [days]);
  const values = useMemo(() => days.map((d) => (d.flOz == null ? null : Math.round(d.flOz))), [days]);
  const descriptor = useStripAudioGraph({
    title: t('trends.waterTitle'),
    summary,
    xTitle: t('entry.date'),
    unit,
    dateKeys,
    values,
    pointLabels,
    locale,
  });

  if (water.kind === 'pending') return null;

  if (water.kind === 'empty') {
    // Dismissed rows render NOTHING — not a collapsed row, not a hairline.
    // A residue of the thing you asked to remove is worse than the thing.
    if (stubDismissed) return null;
    return (
      <View testID="water-empty-row">
        <View style={styles.hairline} />
        <View style={styles.stubRow}>
          <PressScale
            style={styles.linkRow}
            accessibilityRole="link"
            testID="water-empty-link"
            onPress={() => {
              haptics.tap();
              router.replace('/(app)');
            }}
          >
            <StubLabel
              text={
                water.recorded > 0
                  ? t('trends.waterEmptyProgress', {
                      n: formatNumber(water.recorded, locale),
                      need: formatNumber(WATER_CARD_MIN_DAYS, locale),
                    })
                  : t('trends.waterEmpty')
              }
            />
            {/* The destination in words, not a chevron beside "Hide" (S25 r2 TB-12). */}
            <Text style={styles.stubGo}>{t('trends.stubOpenToday')}</Text>
          </PressScale>
          {/* Dismiss sits OUTSIDE the navigating pressable rather than inside
              it — nesting one touchable in another makes which one fired depend
              on a few pixels, and the two actions here are opposites. */}
          <PressScale
            style={styles.stubDismiss}
            testID="water-stub-dismiss"
            accessibilityRole="button"
            accessibilityLabel={t('trends.stubDismiss')}
            onPress={() => {
              haptics.tap();
              dismissStub();
            }}
          >
            {/* A word, not an ×, beside the row's › (S25 TB-14): the two
                glyphs side by side read as one control with two ends. */}
            <Text style={styles.stubHide}>{t('trends.stubHide')}</Text>
          </PressScale>
        </View>
        <View style={styles.hairline} />
      </View>
    );
  }

  const { window } = water;
  const median = Math.round(window.medianFlOz);

  return (
    <View testID="water-card">
      {hideHeader ? null : <Text style={styles.section} accessibilityRole="header">{t('trends.waterTitle')}</Text>}
      <View style={styles.card}>
        <View style={styles.head}>
          <Text style={styles.value} testID="water-median">
            {t('trends.waterHeadline', { n: formatNumber(median, locale), u: unit })}
          </Text>
          <Text style={styles.caption}>
            {t('trends.waterCaption', {
              n: formatNumber(window.daysLogged, locale),
              total: formatNumber(WATER_WINDOW_DAYS, locale),
            })}
          </Text>
        </View>

        <View style={styles.stripRow}>
          <AccessibleChart {...stepper.a11y} descriptor={descriptor} style={styles.strip} testID="water-strip">
            {window.days.map((day) => (
              <Pressable
                key={day.dateKey}
                style={styles.col}
                onPress={() => openDay(day.dateKey)}
                // Inside the adjustable element, so never a separate stop.
                accessible={false}
                testID={`water-col-${day.dateKey}`}
              >
                <View style={styles.track}>
                  {day.flOz == null ? (
                    <GapMarker />
                  ) : (
                    <View
                      style={[
                        styles.bar,
                        { height: `${Math.max(4, waterBarFraction(day.flOz) * 100)}%` },
                      ]}
                    />
                  )}
                </View>
              </Pressable>
            ))}
            {/* Drawn AFTER the bars so it sits on top of them, and in `ink`
                rather than `faint`. This is what makes the chart readable at
                all: what a person can read is whether the bar TOPS hug a line,
                not whether fourteen similar heights differ. */}
            {window.medianFlOz > 0 ? (
              <MedianLine bottomPct={waterBarFraction(window.medianFlOz) * 100} />
            ) : null}
          </AccessibleChart>
          {/* The axis. Without it no bar height means anything. Bare numbers —
              the unit is named once, in the legend, because 30dp does not hold
              "100 fl oz" at `font.tiny` and a clipped axis is worse than none. */}
          <View style={styles.axis} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Text style={styles.axisLabel} testID="water-axis-max" maxFontSizeMultiplier={AXIS_MAX_SCALE}>
              {formatNumber(WATER_STRIP_CEILING_FLOZ, locale)}
            </Text>
            <Text style={styles.axisLabel} maxFontSizeMultiplier={AXIS_MAX_SCALE}>{formatNumber(0, locale)}</Text>
          </View>
        </View>
        {window.days.length > 0 ? (
          <StripDates first={window.days[0].dateKey} last={window.days[window.days.length - 1].dateKey} locale={locale} />
        ) : null}
        <Text style={styles.legend}>
          {t('trends.waterLegend', { n: formatNumber(median, locale), u: unit })}
        </Text>

        <View style={styles.divider} />

        <Text style={styles.claim} testID="water-range">
          {t('trends.waterRange', {
            n: formatNumber(window.daysLogged, locale),
            low: formatNumber(Math.round(window.lowestFlOz), locale),
            high: formatNumber(Math.round(window.highestFlOz), locale),
            u: unit,
          })}
        </Text>

        <View style={styles.divider} />

        <Text style={styles.foot} testID="water-coverage">
          {t('trends.waterCoverage', {
            n: formatNumber(window.daysLogged, locale),
            total: formatNumber(WATER_WINDOW_DAYS, locale),
          })}
        </Text>
      </View>
    </View>
  );
}

/** Strip height, in dp, shared by the bars, their tracks and the axis column —
 *  three boxes that MUST agree, or the axis stops naming the gridline it sits
 *  on and the median line lands at the wrong fraction. Matches the fasting
 *  card: the two sit behind one tab strip and a face that changes height when
 *  you switch tabs reads as a bug. */
const STRIP_H = 96;

const createStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    section: {
      fontSize: font.small,
      color: colors.muted,
      fontWeight: '700',
      textTransform: 'uppercase',
      letterSpacing: 0.5,
      marginTop: space.lg,
      marginBottom: space.xs,
    },
    card: {
      backgroundColor: colors.card,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.line,
      padding: space.lg,
      gap: space.sm,
    },
    head: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm, flexWrap: 'wrap' },
    // A quantity in the display face, never a score.
    value: { fontFamily: type.display, fontSize: font.h1, color: colors.ink },
    caption: { fontSize: font.small, color: colors.muted },
    stripRow: { flexDirection: 'row', alignItems: 'stretch', marginTop: space.sm },
    strip: { flex: 1, flexDirection: 'row', alignItems: 'flex-end', height: STRIP_H },
    col: { flex: 1, alignItems: 'center' },
    track: { width: '58%', height: STRIP_H, justifyContent: 'flex-end' },
    // Rounded at the TOP only: the bar grows off a baseline, and rounding its
    // foot makes it look like it is floating above the axis.
    bar: {
      width: '100%',
      borderTopLeftRadius: 3,
      borderTopRightRadius: 3,
      // Water's identity teal (`lib/habit-identity`, same value as `teal`) —
      // the water row on Today has always used this hue (`DailyMetrics`
      // `waterValue`), so the metric keeps one colour across two screens.
      backgroundColor: colors.habitWater,
    },
    // `minWidth`, not `width`: at a larger text size "100" outgrows 30dp and a
    // fixed width clipped it. The height stays fixed — it IS the scale.
    axis: {
      minWidth: 30,
      height: STRIP_H,
      justifyContent: 'space-between',
      alignItems: 'flex-end',
      paddingLeft: space.xs,
    },
    // `lineHeight` equal to the font size, and NOT larger: the two labels are
    // pinned to the top and bottom of the strip, so any leading pushes them off
    // the gridline they are naming and the axis reads as approximate.
    axisLabel: { fontSize: font.tiny, color: colors.faint, lineHeight: font.tiny },
    // Sentence-length copy reads in `muted`; `faint` (AA since S18-2) is kept
    // for the two-character axis numerals and glyphs.
    legend: { fontSize: font.tiny, color: colors.muted },
    divider: { height: 1, backgroundColor: colors.line, marginVertical: space.xs },
    claim: { fontSize: font.body, color: colors.ink, lineHeight: 22 },
    foot: { fontSize: font.tiny, color: colors.muted },
    // The under-threshold row: one line, hairline-bounded, no card.
    hairline: { height: 1, backgroundColor: colors.line },
    linkRow: {
      // `flex: 1` because this row shares a line with the dismiss. Without it
      // the row takes its intrinsic width and shoves the X past the scroll
      // body's padding, hard against the screen edge — caught on a device,
      // invisible to RNTL, which runs no Yoga pass.
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
      paddingVertical: space.md,
    },
    stubRow: { flexDirection: 'row', alignItems: 'center' },
    // Generous padding, small glyph: the target is 40dp tall against a 16dp
    // icon, because this is a one-way action sitting a few pixels from a
    // navigating one.
    // A full TARGET box: padding around a 16 pt glyph came to 40 dp.
    stubDismiss: { minWidth: TARGET, minHeight: TARGET, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.sm, borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.line },
    stubHide: { fontSize: font.small, color: colors.muted, fontWeight: '600' },
    stubGo: { fontSize: font.small, color: colors.teal, fontWeight: '700' },
  });
