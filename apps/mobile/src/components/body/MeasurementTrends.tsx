import { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import {
  type DatedWeight,
  type Measurement,
  type UnitSystem,
  MIDNIGHT,
  dayKeyAt,
  measureUnit,
  parseYmd,
  toDisplayMeasure,
} from '@macrolog/core';
import { useLocale, useT } from '@/i18n';
import { useStacked } from '@/lib/font-scale';
import { formatDate, formatNumber } from '@/lib/date-format';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { font, radius, space, type } from '@/theme';
import { MEASURE_FIELDS, type MeasureKey } from './MeasurementSheet';
import { weightChartGeometry } from './weight-chart-geometry';

const SPARK_HEIGHT = 32;
const SPARK_PAD = { padL: 2, padR: 2, padT: 4, padB: 4 };

/**
 * One tape site's readings, oldest first, one per day (the newest of a day
 * wins — `measurements` arrives newest first). Shaped as `DatedWeight` so the
 * weight chart's geometry can lay it out; the "weight" here is inches.
 */
export function measurementSeries(measurements: readonly Measurement[], key: MeasureKey): DatedWeight[] {
  const byDay = new Map<string, number>();
  for (const m of measurements) {
    const v = m[key];
    if (v == null || !Number.isFinite(v)) continue;
    const day = dayKeyAt(m.date, MIDNIGHT);
    if (!byDay.has(day)) byDay.set(day, v);
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([dateKey, weightLb]) => ({ dateKey, weightLb }));
}

/**
 * Per-site tape trends under the Measurements header (Body re-score: "the
 * measurements have no trend"). MacroFactor and Happy Scale both chart these;
 * here a site with two or more dated readings gets a card — its latest value,
 * the change since the first reading, and a sparkline on a TIME axis (the
 * weight chart's geometry, so a two-month gap is drawn as one).
 *
 * The change is neutral grey, like the weigh-in deltas: a smaller waist is
 * good news on a cut and a bigger arm is good news on a bulk, and a colour
 * that praises one direction is wrong for half the people reading it.
 *
 * Each card is ONE accessible element with the whole sentence; the line itself
 * is decoration to a screen reader, because the sentence already says what it
 * shows.
 *
 * With `onOpen` each card is a button that opens that site's full chart and
 * readings (`MeasurementSiteSheet`, re-score 3) — the drill-down MacroFactor
 * and Apple Health have, and the thing people tap a sparkline expecting.
 */
export function MeasurementTrends({
  measurements,
  unitSystem,
  onOpen,
}: {
  measurements: readonly Measurement[];
  unitSystem: UnitSystem;
  /** Open one site's chart. Absent = the cards are not buttons. */
  onOpen?: (site: MeasureKey) => void;
}) {
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createStyles);
  // One card to a row at large text (S25 AX-7): two half-width cards broke
  // "Range 33.3–34.5 in" a word per line.
  const stacked = useStacked();
  const sites = MEASURE_FIELDS.map((f) => ({ field: f, series: measurementSeries(measurements, f.key) })).filter(
    (s) => s.series.length >= 2,
  );
  if (sites.length === 0) return null;
  const unit = measureUnit(unitSystem);
  return (
    <View style={styles.grid} testID="measure-trends">
      {sites.map(({ field, series }) => {
        const first = series[0];
        const last = series[series.length - 1];
        const shownLast = toDisplayMeasure(last.weightLb, unitSystem);
        const d = shownLast - toDisplayMeasure(first.weightLb, unitSystem);
        const n = formatNumber(Math.abs(d), locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
        const short = Math.abs(d) < 0.05 ? '±0' : `${d < 0 ? '−' : '+'}${n}`;
        const spoken =
          Math.abs(d) < 0.05 ? t('body.deltaSame') : t(d < 0 ? 'body.deltaDown' : 'body.deltaUp', { n, unit });
        const date = formatDate(parseYmd(first.dateKey), locale, { month: 'short', day: 'numeric' });
        const one = { minimumFractionDigits: 1, maximumFractionDigits: 1 };
        // One fixed decimal (S25 TB-13): "41" beside "41.2" read as two precisions.
        const value = formatNumber(shownLast, locale, one);
        const label = t(field.labelKey);
        // The low and high the sparkline spans — a flat line said nothing
        // about whether it was flat at a 0.1 or a 2-inch scale (review
        // 2026-10-06).
        let lo = Infinity;
        let hi = -Infinity;
        for (const p of series) {
          if (p.weightLb < lo) lo = p.weightLb;
          if (p.weightLb > hi) hi = p.weightLb;
        }
        const low = formatNumber(toDisplayMeasure(lo, unitSystem), locale, one);
        const high = formatNumber(toDisplayMeasure(hi, unitSystem), locale, one);
        return (
          <TouchableOpacity
            key={field.key}
            style={[styles.card, stacked && styles.cardStacked]}
            disabled={!onOpen}
            onPress={onOpen ? () => onOpen(field.key) : undefined}
            accessible
            accessibilityRole={onOpen ? 'button' : 'text'}
            accessibilityLabel={
              low === high
                ? `${label}, ${value} ${unit}, ${t('body.measureNoChange', { date })}`
                : `${t('body.measureTrendA11y', { field: label, value, unit, change: spoken, date })}, ${t('body.measureTrendRange', { low, high, unit })}`
            }
            accessibilityHint={onOpen ? t('body.measureTrendHint') : undefined}
            testID={`measure-trend-${field.key}`}
          >
            <Text style={styles.label} numberOfLines={stacked ? undefined : 1}>
              {label}
            </Text>
            <Text style={styles.value} maxFontSizeMultiplier={1.4}>
              {value} <Text style={styles.unit}>{unit}</Text>
            </Text>
            <Spark series={series} />
            {/* A site that never moved says so in words (S25 TB-13) — not
                "Range 15.5–15.5 in" over "±0 in since Nov 3". */}
            {low === high ? (
              <Text style={styles.since} testID={`measure-trend-range-${field.key}`}>
                {t('body.measureNoChange', { date })}
              </Text>
            ) : (
              <>
                <Text style={styles.since} numberOfLines={stacked ? undefined : 1} testID={`measure-trend-range-${field.key}`}>
                  {t('body.measureTrendRange', { low, high, unit })}
                </Text>
                <Text style={styles.since} numberOfLines={stacked ? undefined : 2}>
                  {t('body.measureTrendSince', { delta: `${short} ${unit}`, date })}
                </Text>
              </>
            )}
          </TouchableOpacity>
        );
      })}
      {/* An odd count keeps every card half width: the lone last card used to
          stretch across the row under a two-column pair (review 2026-10-06). */}
      {!stacked && sites.length % 2 === 1 && sites.length > 1 ? <View style={[styles.card, styles.spacer]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden /> : null}
    </View>
  );
}

function Spark({ series }: { series: DatedWeight[] }) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const geometry = weightChartGeometry(series, series, { width, height: SPARK_HEIGHT, ...SPARK_PAD });
  return (
    <View
      style={{ height: SPARK_HEIGHT }}
      onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      {geometry?.trendPath ? (
        <Svg width={width} height={SPARK_HEIGHT}>
          <Path
            d={geometry.trendPath}
            stroke={colors.tealSolid}
            strokeWidth={2}
            fill="none"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </Svg>
      ) : null}
    </View>
  );
}

const createStyles = ({ colors, scheme }: Theme) =>
  StyleSheet.create({
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
    // Two to a row, like the sheet's fields. An odd count is padded with an
    // invisible spacer (above) so the last card keeps its column.
    card: {
      flexGrow: 1,
      flexBasis: '45%',
      backgroundColor: colors.card,
      borderRadius: radius.md,
      borderWidth: 1,
      // Framed in dark like the history rows (re-score 3): card on paper is
      // 1.09:1 there, and the hairline alone did not show the edge.
      borderColor: scheme === 'dark' ? `${colors.lineStrong}80` : colors.line,
      paddingHorizontal: space.md,
      paddingVertical: space.sm,
      gap: 2,
    },
    cardStacked: { flexBasis: '100%' },
    label: { fontSize: font.small, color: colors.muted, fontWeight: '600' },
    value: { fontFamily: type.heading, fontSize: font.h3, color: colors.ink },
    unit: { fontSize: font.small, color: colors.muted },
    // `small`: these are sentences, and the theme keeps 12 pt for eyebrows.
    since: { fontSize: font.small, color: colors.muted },
    spacer: { backgroundColor: 'transparent', borderColor: 'transparent' },
  });
