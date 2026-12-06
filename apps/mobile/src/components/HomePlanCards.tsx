import Ionicons from '@/components/Icon';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import {
  checkInReading,
  checkInSites,
  type CheckInSite,
  type DayBoundary,
  type HomePlanCheckIn,
  type HomePlanEstimatedMeal,
  type Measurement,
  parseYmd,
} from '@macrolog/core';
import { useLocale, useT } from '@/i18n';
import { formatDate, formatNumber } from '@/lib/date-format';
import * as haptics from '@/lib/haptics';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { font, radius, space, TARGET } from '@/theme';

/**
 * Today's home-plan card (core `home-plan.ts`, 2026-11-18): a check-in that is
 * due ("tape + photo — the numbers are on Body") and a day when a meal may be
 * logged as an estimate, with the button that logs one. Renders nothing when
 * neither applies.
 *
 * Headed by the plan's own name (S25 r13 VAC-3), so the card says which mode
 * it belongs to; the check-in and the estimated meal are two rows with a
 * divider, and the meal's note sits on the meal's own line.
 */
export function HomePlanTodayCard({
  label,
  checkIn,
  estimatedMeal,
  estimatedDone = false,
  onEstimatedMeal,
  weighedIn = null,
  onOpenBody,
}: {
  /** Today's weigh-in, already formatted ("178.5 lb"), or null: the check-in
   *  ticks it off (S25 r15 N7). */
  weighedIn?: string | null;
  /** The check-in's readings live on Body: the row opens it (S25 r15 N7). */
  onOpenBody?: () => void;
  /** The plan's `label` ("No-gym week"); absent → "Home plan". */
  label?: string;
  checkIn: HomePlanCheckIn | null;
  estimatedMeal: HomePlanEstimatedMeal | null;
  /** The meal's slot already has an entry today (core `estimatedMealDone`):
   *  the card says so instead of offering it again (S25 r14 F2). */
  estimatedDone?: boolean;
  onEstimatedMeal: () => void;
}) {
  const t = useT();
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  if (!checkIn && !estimatedMeal) return null;
  return (
    <View style={styles.card} testID="home-plan-today">
      <Text style={styles.eyebrow} accessibilityRole="header" testID="home-plan-label">
        {label ?? t('homePlan.defaultLabel')}
      </Text>
      {checkIn ? (
        // The row opens Body, where the readings are (S25 r15 N7): "on Body"
        // cost a tab hunt. Today's weigh-in shows as done.
        <TouchableOpacity
          style={[styles.row, styles.rowTap]}
          onPress={onOpenBody ? () => { haptics.tap(); onOpenBody(); } : undefined}
          disabled={!onOpenBody}
          accessibilityRole={onOpenBody ? 'button' : undefined}
          accessibilityHint={onOpenBody ? t('homePlan.checkInOpenHint') : undefined}
          testID="home-plan-checkin"
        >
          {/* A scale, in a neutral colour (S25 r14 F9): red diagonal arrows
              read as "expand", not "measure". */}
          <Ionicons name="scale-outline" size={18} color={colors.muted} />
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{checkIn.title}</Text>
            {weighedIn ? (
              <View style={styles.doneLine} testID="home-plan-checkin-weighed">
                <Ionicons name="checkmark-circle" size={16} color={colors.protein} />
                <Text style={[styles.line, { flex: 1 }]}>{t('homePlan.checkInWeighed', { weight: weighedIn })}</Text>
              </View>
            ) : null}
            <Text style={styles.line}>{checkIn.note ?? t(weighedIn ? 'homePlan.checkInRest' : 'homePlan.checkInToday')}</Text>
          </View>
          {onOpenBody ? <Ionicons name="chevron-forward" size={16} color={colors.faint} /> : null}
        </TouchableOpacity>
      ) : null}
      {checkIn && estimatedMeal ? <View style={styles.divider} /> : null}
      {estimatedMeal && estimatedDone ? (
        <View style={styles.row} testID="home-plan-estimated-done">
          <Ionicons name="checkmark-circle" size={18} color={colors.protein} />
          <Text style={[styles.title, { flex: 1 }]}>{t('homePlan.estimatedDone', { slot: estimatedMeal.slot })}</Text>
        </View>
      ) : estimatedMeal ? (
        <>
          {/* The definition always, the plan's note on a line of its own
              (S25 r19 V17-5): "· Eating out" took the definition's place. */}
          <Text style={styles.line} testID="home-plan-estimated">
            {t('homePlan.estimatedMeal', { slot: estimatedMeal.slot })}
          </Text>
          {estimatedMeal.note ? (
            // Named as the plan's note (S25 r20 V19-2): "Eating out" alone
            // on its own line read as a stray tag.
            <Text style={styles.line} testID="home-plan-estimated-note">{t('homePlan.planNote', { note: estimatedMeal.note })}</Text>
          ) : null}
          <TouchableOpacity
            style={styles.button}
            onPress={() => {
              haptics.tap();
              onEstimatedMeal();
            }}
            accessibilityRole="button"
            testID="home-plan-estimated-log"
          >
            <Ionicons name="eye-outline" size={18} color={colors.onInk} />
            <Text style={styles.buttonText}>{t('homePlan.estimatedLog', { slot: estimatedMeal.slot })}</Text>
          </TouchableOpacity>
        </>
      ) : null}
    </View>
  );
}

const SITE_LABEL: Record<CheckInSite, 'homePlan.waist' | 'homePlan.neck' | 'homePlan.chest'> = {
  waist: 'homePlan.waist',
  neck: 'homePlan.neck',
  chest: 'homePlan.chest',
};

/**
 * Body's check-in card: the 7-day weight average and the newest tape against
 * the plan's baseline (core `checkInReading`). Imperial throughout — the plan's
 * baseline is in lb and inches, as the app stores them.
 */
export function HomeCheckInCard({
  checkIn,
  todayKey,
  weights,
  measurements,
  boundary,
}: {
  checkIn: HomePlanCheckIn;
  todayKey: string;
  weights: Readonly<Record<string, number>>;
  measurements: readonly Measurement[];
  boundary: DayBoundary;
}) {
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createStyles);
  const r = checkInReading(checkIn, todayKey, weights, measurements, boundary);
  const b = checkIn.baseline;
  const n = (v: number, d = 1) => formatNumber(v, locale, { maximumFractionDigits: d });
  const signed = (v: number, d = 1) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${n(Math.abs(v), d)}`;
  return (
    <View style={styles.card} testID="home-checkin-card">
      <Text style={styles.title} accessibilityRole="header">{checkIn.title}</Text>
      {/* The change leads (S25 r19 V16-4): Body's hero shows today's weight
          and the trend, so a third, near-equal average here read as one
          more number to reconcile. The average is the evidence, second. */}
      {r.avgWeightLb != null && b.weightLb != null && r.weightDelta != null ? (
        <>
          <Text style={styles.change} testID="home-checkin-change">
            {/* Names what it compares with (S25 r21 V20-1): "−0.9 lb since Nov
                22" sat beside a chart that fell ~3 lb since then, because the
                base is the weight stored with the plan, not that day's trend. */}
            {t('homePlan.weightChange', {
              delta: `${signed(r.weightDelta)} lb`,
              base: n(b.weightLb),
              date: formatDate(parseYmd(b.date), locale, { month: 'short', day: 'numeric' }),
            })}
          </Text>
          <Text style={styles.line} testID="home-checkin-weight">
            {t('homePlan.weightAvgFrom', { avg: n(r.avgWeightLb), n: r.weighIns, base: n(b.weightLb) })}
          </Text>
        </>
      ) : (
        <Text style={styles.line} testID="home-checkin-weight">
          {r.avgWeightLb != null
            ? t('homePlan.weightLine', { avg: n(r.avgWeightLb), n: r.weighIns, vs: '' })
            : t('homePlan.noWeights')}
        </Text>
      )}
      {checkInSites(checkIn).map((key) => {
        const site = t(SITE_LABEL[key]);
        const now = r[`${key}In`];
        const delta = r[`${key}Delta`];
        const base = b[`${key}In`];
        return (
          <Text key={key} style={styles.line} testID={`home-checkin-${key}`}>
            {base != null
              ? now != null && delta != null
                ? t('homePlan.tapeLine', { site, now: n(now, 2), delta: signed(delta, 2), base: n(base, 2) })
                : t('homePlan.tapeMissing', { site, base: n(base, 2) })
              : now != null
                ? t('homePlan.tapeFirst', { site, now: n(now, 2) })
                : t('homePlan.tapeNotYet', { site })}
          </Text>
        );
      })}
    </View>
  );
}

const createStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: space.lg, gap: space.xs },
    // As the trip card's eyebrow: the mode's name, quiet.
    eyebrow: { fontSize: font.tiny, letterSpacing: 0.8, textTransform: 'uppercase', color: colors.muted, fontWeight: '700' },
    divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginVertical: space.xs },
    row: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' },
    // The check-in row is a door to Body: a full target (S25 r15 N7).
    rowTap: { minHeight: TARGET, alignItems: 'center' },
    doneLine: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
    title: { fontSize: font.body, color: colors.ink, fontWeight: '700' },
    line: { fontSize: font.small, color: colors.muted },
    change: { fontSize: font.body, color: colors.ink, fontWeight: '600' },
    button: {
      flexDirection: 'row',
      gap: space.xs,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.ink,
      borderRadius: radius.md,
      minHeight: TARGET,
      marginTop: space.sm,
    },
    buttonText: { color: colors.onInk, fontWeight: '700', fontSize: font.body },
  });
