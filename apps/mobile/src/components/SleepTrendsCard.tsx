import { useCallback, useMemo, useState } from 'react';
import { type GestureResponderEvent, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import {
  SLEEP_MIN_NIGHTS,
  SLEEP_STRIP_CEILING_HOURS,
  SLEEP_WINDOW_DAYS,
  formatSleepDuration,
  parseYmd,
  sleepBarFraction,
  sleepHoursParts,
  sleepSteadiness,
} from '@macrolog/core';
import type { SleepTrends } from '@/hooks/useSleepTrends';
import { useT } from '@/i18n';
import { formatDate, formatNumber } from '@/lib/date-format';
import { useLocale } from '@/i18n';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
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
 * Sleep on Trends — one number, one strip, one sentence (ADR-0033, issue #81).
 *
 * ## What this renders, and what it refuses to
 *
 * A duration headline, fourteen columns, and — only once the evidence bar is
 * cleared — a single paired comparison of the user's own days. **No score, no
 * correlation coefficient, no causal sentence.** Those are not omissions to be
 * filled in later; ADR-0033 rules each out by name, and the reason is that
 * `dailySleep` holds one scalar per night. Every scored sleep app builds its
 * number from sensor signals Ignia does not have, and a 0–100 from a duration
 * alone implies sub-components that do not exist.
 *
 * ## Two details that carry the design
 *
 * **The highlighted bars ARE the sentence.** The short group's nights are drawn
 * outlined in `ink`; every night is `colors.habitSleep` (sleep's identity
 * violet; the others were `lineStrong` grey until S25 r4 TB-5, and the hue
 * change alone measured 1.22:1, so the outline was always the cue), over the same
 * fourteen days the sentence is computed from — so the chart is the claim drawn
 * rather than decoration beside it. That property is why the window is 14 for
 * both (see `sleep-intake.ts`).
 *
 * **A missing night is a dashed mark at the baseline** — never a zero, never
 * interpolated — and the footer says the coverage out loud. A zero-height bar
 * would read as "did not sleep", which is a claim about the user rather than
 * about the data.
 *
 * ## The layout deliberately does not jump
 *
 * From the third night the headline, the strip and the footer are present and
 * unchanged; crossing the bar adds one paragraph where the progress line was.
 * A sentence cannot ramp the way `measuredConfidence` does, so what ramps is
 * the card around it — the cliff is confined to the one element that is
 * inherently binary.
 */
export function SleepTrendsCard({
  sleep,
  hideHeader = false,
}: {
  sleep: SleepTrends;
  /** True when this card is one face of a consolidated panel, whose tab strip
   *  already names it (ADR-0034 decision 4). Two labels for one card reads as
   *  a mistake. */
  hideHeader?: boolean;
}) {
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const [stubDismissed, dismissStub] = useDismissedStub('trends.stub.sleep.dismissed');

  // The strip as one adjustable element (summary + a night at a time). Built
  // before the early returns so the hook order never changes with the state.
  const nights = useMemo(() => (sleep.kind === 'card' ? sleep.window.nights : []), [sleep]);
  const median = sleep.kind === 'card' ? sleepHoursParts(sleep.window.medianHours) : { hours: 0, minutes: 0 };
  const summary =
    sleep.kind === 'card'
      ? t('trends.chart.sleepSummary', {
          n: formatNumber(SLEEP_WINDOW_DAYS, locale),
          h: formatNumber(median.hours, locale),
          m: formatNumber(median.minutes, locale),
          count: formatNumber(sleep.window.nightsWithReading, locale),
        })
      : '';
  // One sentence per night — the stepper's value and the audio graph's point
  // labels, so the two cannot disagree.
  const pointLabels = useMemo(() => {
    const shortKeys = new Set(sleep.kind === 'card' ? (sleep.contrast?.shortKeys ?? []) : []);
    return nights.map((night) => {
      const date = formatDate(parseYmd(night.dateKey), locale, { weekday: 'short', month: 'short', day: 'numeric' });
      if (night.hours == null) return t('trends.chart.noReading', { date });
      const p = sleepHoursParts(night.hours);
      return t(shortKeys.has(night.dateKey) ? 'trends.chart.sleepPointShort' : 'trends.chart.sleepPoint', {
        date,
        h: formatNumber(p.hours, locale),
        m: formatNumber(p.minutes, locale),
      });
    });
  }, [sleep, nights, t, locale]);
  // A night opens its day in History — by tap, and by the stepper's rotor
  // action (the strips had neither; review S20).
  const openDay = useCallback(
    (dateKey: string) => {
      haptics.tap();
      router.push(`/history/${dateKey}`);
    },
    [router],
  );
  const stepper = useAdjustableDays(nights.length, summary, (i) => pointLabels[i] ?? '', {
    actions: [
      { name: 'openDay', label: t('trends.chart.openDayAction'), run: (i) => nights[i] && openDay(nights[i].dateKey) },
    ],
  });
  // The strip's width, so a tap's x picks its night (AND-9).
  const [stripWidth, setStripWidth] = useState(0);
  const onStripPress = (e: GestureResponderEvent, count: number) => {
    if (!(stripWidth > 0) || count === 0) return;
    const i = Math.min(count - 1, Math.max(0, Math.floor((e.nativeEvent.locationX / stripWidth) * count)));
    const night = nights[i];
    if (night) openDay(night.dateKey);
  };
  const dateKeys = useMemo(() => nights.map((n) => n.dateKey), [nights]);
  const values = useMemo(() => nights.map((n) => n.hours), [nights]);
  const descriptor = useStripAudioGraph({
    title: t('trends.sleepTitle'),
    summary,
    xTitle: t('entry.date'),
    unit: 'h',
    decimals: 1,
    dateKeys,
    values,
    pointLabels,
    locale,
  });

  if (sleep.kind === 'pending') return null;

  // 0–2 nights: a row, not a card, and no section header. Trends already
  // carries a hero, an activity correction, This Week, Budget and Coach; a
  // permanently empty sleep widget on top of that is the generic-dashboard
  // failure, and the sleep row on Today is already the right place to invite a
  // first entry.
  if (sleep.kind === 'empty') {
    // Dismissed rows render NOTHING — not a collapsed row, not a hairline.
    // A residue of the thing you asked to remove is worse than the thing.
    if (stubDismissed) return null;
    return (
      <View testID="sleep-empty-row">
        <View style={styles.hairline} />
        <View style={styles.stubRow}>
        <PressScale
          style={styles.linkRow}
          accessibilityRole="link"
          testID="sleep-empty-link"
          onPress={() => {
            haptics.tap();
            // The chevron is a promise. It was inert in the first device build
            // and that reads as a broken row rather than as a decoration —
            // Connected apps is where both halves of this sentence live.
            router.push('/connected-apps');
          }}
        >
          <StubLabel
            text={t(
              sleep.connectedTo === 'oura'
                ? 'trends.sleepEmptyOura'
                : sleep.connectedTo === 'health'
                  ? 'trends.sleepEmptyHealth'
                  : 'trends.sleepEmpty',
              // The phone's own health store: this said "Apple Health" on
              // Android too until it was read on a OnePlus (2026-11-20).
              { store: t(Platform.OS === 'ios' ? 'health.storeIos' : 'health.storeAndroid') },
            )}
          />
          {/* The destination in words, not a chevron beside "Hide" (S25 r2 TB-12). */}
          <Text style={styles.stubGo}>{t('trends.stubOpenConnect')}</Text>
        </PressScale>
        {/* Dismiss sits OUTSIDE the navigating pressable rather than inside
            it — nesting one touchable in another makes which one fired
            depend on a few pixels, and the two actions here are opposites.
            The hit box is padded well past the glyph for the same reason. */}
        <PressScale
          style={styles.stubDismiss}
          testID="sleep-stub-dismiss"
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

  const { window, contrast } = sleep;
  // The headline is the MEDIAN — the number the line on the strip draws (S25
  // TB-12). It printed the mean ("7h 5m") over a line labelled "your median,
  // 7h 9m": two typical nights four minutes apart, and nothing said which
  // was which.
  const short = new Set(contrast?.shortKeys ?? []);
  const full = window.nightsWithReading === SLEEP_WINDOW_DAYS;
  const hasGap = window.nights.some((n) => n.hours == null);
  // The strip's one-sentence takeaway (S25 TB-5).
  const steadiness = sleepSteadiness(window);
  // Why there is no comparison yet, said honestly (S25 TB-3): a user with
  // fourteen nights was told "At 12, Ignia will…". The twelve that count are
  // nights beside a fully logged day; past them, the groups may simply have
  // eaten the same, and that is the answer.
  const gate = sleep.gate;
  const noClaim =
    gate?.kind === 'no-link'
      ? t('trends.sleepNoLink', { n: formatNumber(gate.paired, locale) })
      : gate?.kind === 'uneven'
        ? t('trends.sleepUneven')
        : window.nightsWithReading >= SLEEP_MIN_NIGHTS && gate?.kind === 'too-few'
          ? t('trends.sleepNeedLogged', { n: formatNumber(gate.paired, locale), need: formatNumber(SLEEP_MIN_NIGHTS, locale) })
          : t('trends.sleepProgress', {
              n: formatNumber(window.nightsWithReading, locale),
              need: formatNumber(SLEEP_MIN_NIGHTS, locale),
            });

  return (
    <View testID="sleep-card">
      {hideHeader ? null : <Text style={styles.section} accessibilityRole="header">{t('trends.sleepTitle')}</Text>}
      <View style={styles.card}>
        <View style={styles.head}>
          <Text style={styles.value} testID="sleep-mean">
            {/* One formatter with Today's chip (S25 r3 TR-6, core). */}
            {formatSleepDuration(window.medianHours, t('trends.sleepHeadline'), (n) => formatNumber(n, locale))}
          </Text>
          <Text style={styles.caption}>
            {full
              ? t('trends.sleepCaption', { n: formatNumber(SLEEP_WINDOW_DAYS, locale) })
              : t('trends.sleepCaptionFew', {
                  n: formatNumber(window.nightsWithReading, locale),
                })}
          </Text>
        </View>
        {steadiness ? (
          <Text style={styles.takeaway} testID="sleep-takeaway">
            {t(steadiness.steady ? 'trends.sleepSteady' : 'trends.sleepVaried', {
              n: formatNumber(steadiness.within, locale),
              total: formatNumber(steadiness.total, locale),
            })}
          </Text>
        ) : null}

        <View style={styles.stripRow}>
        <AccessibleChart {...stepper.a11y} descriptor={descriptor} style={styles.strip} testID="sleep-strip">
          {/* ONE touch target for the strip (S25 AND-9): fourteen 19-dp
              Pressables were fourteen unnamed clickable nodes to TalkBack,
              each under half the 48-dp minimum. The strip is the accessible
              element (summary, a night per swipe, "open this day" action);
              a tap opens the night under the finger. */}
          <Pressable
            style={styles.stripPress}
            onLayout={(e) => setStripWidth(e.nativeEvent.layout.width)}
            onPress={(e) => onStripPress(e, window.nights.length)}
            accessible={false}
            importantForAccessibility="no"
            testID="sleep-strip-press"
          >
          {window.nights.map((night) => {
            const fraction = sleepBarFraction(night.hours);
            return (
              <View key={night.dateKey} style={styles.col} pointerEvents="none" testID={`sleep-col-${night.dateKey}`}>
                <View style={styles.track}>
                  {night.hours == null ? (
                    // The gap. A dashed mark at the baseline says "no reading"
                    // where a zero-height bar would say nothing at all and a
                    // full-height one would invent a night.
                    <GapMarker />
                  ) : (
                    <View
                      style={[
                        styles.bar,
                        // Every night in sleep's violet (S25 r4 TB-5), as the
                        // fasting and water strips wear their own hue: grey
                        // bars here beside the violet dot on the tab read as
                        // another metric. The highlighted nights are told
                        // apart by an ink OUTLINE — the violet-vs-grey hue
                        // change measured 1.22:1, so the outline always did
                        // that work. Violet clears 3:1 on the card both ways.
                        { backgroundColor: colors.habitSleep },
                        short.has(night.dateKey) ? styles.barShort : null,
                        { height: `${Math.max(4, fraction * 100)}%` },
                      ]}
                    />
                  )}
                </View>
              </View>
            );
          })}
          </Pressable>
          {/* The reference line is the user's OWN median, never a population
              7- or 8-hour standard — Ignia has no authority to assert one. */}
          {window.medianHours > 0 ? (
            // In dp against the strip's own fixed height — the same box the
            // bars are measured in.
            <MedianLine bottomPx={sleepBarFraction(window.medianHours) * STRIP_H} />
          ) : null}
        </AccessibleChart>
          {/* The axis its two siblings already carry (fasting, water). Without
              it no bar height means anything: the headline says 7h 10m and
              nothing on the strip lets you check it against the ceiling. */}
          {/* Hidden from screen readers: the strip's own label and per-night
              values already say what the scale says. */}
          <View style={styles.axis} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Text style={styles.axisLabel} testID="sleep-axis-max" maxFontSizeMultiplier={AXIS_MAX_SCALE}>
              {t('trends.sleepAxisHours', { h: formatNumber(SLEEP_STRIP_CEILING_HOURS, locale) })}
            </Text>
            <Text style={styles.axisLabel} maxFontSizeMultiplier={AXIS_MAX_SCALE}>
              {t('trends.sleepAxisHours', { h: formatNumber(0, locale) })}
            </Text>
          </View>
        </View>
        {window.nights.length > 0 ? (
          <StripDates first={window.nights[0].dateKey} last={window.nights[window.nights.length - 1].dateKey} locale={locale} />
        ) : null}
        {/* A legend with its marks: the line drawn as the line is, its value
            printed (it was "your median" with no swatch and no number, and
            the line was read as a target). */}
        <View style={styles.legendRow} accessible testID="sleep-legend">
          <View style={[styles.legendSwatch, { backgroundColor: colors.ink }]} />
          <Text style={styles.legend}>
            {t('trends.sleepLegendMedian', {
              dur: formatSleepDuration(window.medianHours, t('trends.sleepHeadline'), (n) => formatNumber(n, locale)),
            })}
          </Text>
        </View>
        {/* Only when a dash is drawn (S25 TB-12): it explained marks that
            fourteen logged nights do not have. */}
        {hasGap ? <Text style={styles.legend} testID="sleep-legend-gaps">{t('trends.sleepLegendGaps')}</Text> : null}

        <View style={styles.divider} />

        {contrast ? (
          <>
            <Text style={styles.claim} testID="sleep-claim">
              {t(
                contrast.differenceKcal > 0 ? 'trends.sleepClaimMore' : 'trends.sleepClaimLess',
                {
                  short: formatNumber(contrast.shortCount, locale),
                  long: formatNumber(contrast.longCount, locale),
                  kcal: formatNumber(contrast.shortMeanKcal, locale),
                  diff: formatNumber(Math.abs(contrast.differenceKcal), locale),
                },
              )}
            </Text>
            {/* Says out loud that this is a description of days that already
                happened. The card is forbidden from Garmin's coaching voice. */}
            <Text style={styles.qualify}>{t('trends.sleepQualifier')}</Text>
            <View style={styles.divider} />
            <Text style={styles.foot}>
              {t('trends.sleepCoverage', {
                n: formatNumber(window.nightsWithReading, locale),
                total: formatNumber(SLEEP_WINDOW_DAYS, locale),
              })}
              {window.provenance ? ` · ${t(PROVENANCE_KEY[window.provenance])}` : ''}
            </Text>
          </>
        ) : (
          // Names the exact threshold. A silent wait reads as "nothing
          // happened", and that is how a Health connection gets revoked.
          <Text style={styles.progress} testID="sleep-progress">
            {noClaim}
          </Text>
        )}
      </View>
    </View>
  );
}

/** Strip height, in dp, shared by the bars, their tracks and the axis column. */
const STRIP_H = 64;

/** Window-level provenance only — `dailySleep` has no `provider`, so the card
 *  can never honestly say "via Oura" the way a cardio block can. */
const PROVENANCE_KEY = {
  imported: 'trends.sleepSourceImported',
  typed: 'trends.sleepSourceTyped',
  both: 'trends.sleepSourceBoth',
} as const;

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
    // A duration in the display face, never a score.
    value: { fontFamily: type.display, fontSize: font.h1, color: colors.ink },
    caption: { fontSize: font.small, color: colors.muted },
    stripRow: { flexDirection: 'row', alignItems: 'stretch', marginTop: space.xs },
    // `overflow: visible` on purpose — the median line is positioned against
    // this box and must be allowed to sit on its own edge.
    strip: { flex: 1, height: STRIP_H },
    stripPress: { flex: 1, flexDirection: 'row', alignItems: 'flex-end', height: STRIP_H },
    takeaway: { fontSize: font.body, color: colors.ink, lineHeight: 22 },
    col: { flex: 1, alignItems: 'center' },
    track: { width: '62%', height: STRIP_H, justifyContent: 'flex-end' },
    // The strip, its tracks and the axis column MUST share one height, or the
    // axis stops naming the gridline it sits on (same rule as the siblings).
    // `minWidth`, not `width`: at a larger text size "10h" outgrows 30dp and a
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
    // `muted`, not `faint`: "10h" and "0h" read poorly in the lighter grey
    // beside the bars (sim review 2026-10-06).
    axisLabel: { fontSize: font.tiny, color: colors.muted, lineHeight: font.tiny, fontWeight: '600', fontVariant: ['tabular-nums'] },
    bar: { width: '100%', borderRadius: 2 },
    barShort: { borderWidth: 1.5, borderColor: colors.ink },
    // Sentence-length copy reads in `muted`; `faint` (AA since S18-2) is kept
    // for the two-character axis numerals and glyphs.
    legend: { fontSize: font.small, color: colors.muted, flexShrink: 1 },
    legendRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
    legendSwatch: { width: 16, height: 2, borderRadius: 1 },
    divider: { height: 1, backgroundColor: colors.line, marginVertical: space.xs },
    claim: { fontSize: font.body, color: colors.ink, lineHeight: 22 },
    qualify: { fontSize: font.small, color: colors.muted },
    progress: { fontSize: font.small, color: colors.muted, lineHeight: 20 },
    foot: { fontSize: font.small, color: colors.muted },
    // The 0–2 nights row: one line, hairline-bounded, no card.
    hairline: { height: 1, backgroundColor: colors.line },
    linkRow: {
      // `flex: 1` because this row now shares a line with the dismiss.
      // Without it the row takes its intrinsic width and shoves the X
      // past the scroll body's padding, hard against the screen edge —
      // caught on a device, invisible to RNTL, which runs no Yoga pass.
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
      paddingVertical: space.md,
    },
    // The stub row's label lives in `StubLabel` now — shared with the fasting
    // card, which renders the identical shape.
    stubRow: { flexDirection: 'row', alignItems: 'center' },
    // Generous padding, small glyph: the target is 40dp tall against a
    // 16dp icon, because this is a one-way action sitting a few pixels
    // from a navigating one.
    // A full TARGET box: padding around a 16 pt glyph came to 40 dp.
    stubDismiss: { minWidth: TARGET, minHeight: TARGET, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.sm, borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.line },
    stubHide: { fontSize: font.small, color: colors.muted, fontWeight: '600' },
    stubGo: { fontSize: font.small, color: colors.teal, fontWeight: '700' },
  });
