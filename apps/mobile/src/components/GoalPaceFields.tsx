import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import {
  type GoalDirection,
  type TdeeResult,
  type UnitSystem,
  bodyWeightUnit,
  lbToKg,
  DEFAULT_LOSE_PACE_LBS_PER_WEEK,
  GAIN_SURPLUS_LBS_PER_WEEK,
  paceReality,
  withUnit,
  KCAL_PER_POUND,
} from '@macrolog/core';
import { paceText as weightPaceText } from '@/components/charts/trend-copy';
import { type I18nKey, useLocale, useT } from '@/i18n';
import { formatNumber } from '@/lib/date-format';
import { useStacked } from '@/lib/font-scale';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { Glyph } from '@/components/charts/Glyph';
import { ChoiceRow } from '@/components/settings/SettingsParts';
import { font, space, TARGET } from '@/theme';

const GOALS: GoalDirection[] = ['lose', 'maintain', 'gain'];
/** A gap between the actual and the chosen pace worth a sentence (S25 r17 DT-2). */
const PACE_GAP_LB = 0.25;

/** The stepper's pace for a goal. Not `onboardingPace`: that rounds to the
 *  stored 0.1 precision, and this stepper moves in quarter-pounds — a stored
 *  0.75 must open as 0.75. The save rounds, once. */
export function paceFor(goal: GoalDirection, stored: number | null | undefined): number {
  if (goal === 'maintain') return 0;
  if (stored != null && stored > 0) return stored;
  return goal === 'gain' ? GAIN_SURPLUS_LBS_PER_WEEK : DEFAULT_LOSE_PACE_LBS_PER_WEEK;
}

/**
 * The goal and its pace, together (S25 SET-3). They lived on Refine targets,
 * below the fold under height, age and activity, while the Settings row that
 * named the goal ("Goal: Lose fat") opened Daily targets — the one screen that
 * could not change it. They sit on Daily targets now, beside the numbers they
 * move. The testIDs are the ones the fields had on Refine (`refine-goal-*`,
 * `refine-pace*`), kept because the flows and tests already speak them.
 *
 * A Lose or Gain goal has a pace from 0.25 to 2 lb a week; Maintain has none.
 * Under a cut, when the calorie minimum stops the target short of the pace,
 * the note says what the pace actually delivers (`paceReality`) — live against
 * the stepper, so it answers "what would this do?".
 */
export function GoalPaceFields({
  goal,
  pace,
  onGoal,
  onPace,
  unitSystem,
  tdee,
  profile,
  actualLbPerWeek,
  paceLocked = false,
  planKcal = null,
  planUntil = null,
}: {
  goal: GoalDirection;
  pace: number;
  onGoal: (g: GoalDirection) => void;
  onPace: (next: number) => void;
  unitSystem: UnitSystem;
  /** The loaded estimate, or null while it loads (no pace note until then). */
  tdee: TdeeResult | null;
  /** For the calorie minimum the pace note reads. */
  profile: { calorieFloor?: number } | null | undefined;
  /** What the weight is actually doing (core `weightPace`), lb/week, or
   *  null/absent with too few weigh-ins. */
  actualLbPerWeek?: number | null;
  /** Custom targets: the typed calories set the pace, so no stepper. */
  paceLocked?: boolean;
  /** A plan covering today: the kcal it has the user eat (its 7-day guide,
   *  else its ceiling). The pace sentence then reads against it (UX r2
   *  ignia-p-daily-targets-N-FIGURE-1): "eating at your target" named a
   *  target that does not apply while the plan runs. */
  planKcal?: number | null;
  /** That plan's last day, short ("Feb 10"): the stepper's pace applies
   *  after it. */
  planUntil?: string | null;
}) {
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const metric = unitSystem === 'metric';
  const stacked = useStacked();

  // A cut only: a surplus moves away from the floor and Maintain has no pace.
  const reality = tdee && goal === 'lose' ? paceReality(tdee, pace, { ...profile, goalDirection: goal }) : null;
  const paceLimit = reality?.floorBinding ? reality : null;
  // The actual pace against the chosen one, in the goal's direction (DT-2).
  // Only on a measured maintenance (the claim rests on it), never under a
  // floor that already explains a slower pace, and not inside a quarter-pound.
  const actualInGoalDir =
    actualLbPerWeek == null ? null : goal === 'lose' ? -actualLbPerWeek : goal === 'gain' ? actualLbPerWeek : null;
  // Under a plan the expected pace is the plan's: measured maintenance less
  // the plan's kcal, in the goal's direction. None when the plan does not
  // move weight that way (then no gap is claimed).
  const planPace =
    planKcal != null && planKcal > 0 && tdee?.source === 'measured' && (goal === 'lose' || goal === 'gain')
      ? (((goal === 'lose' ? tdee.trueTdee - planKcal : planKcal - tdee.trueTdee) * 7) / KCAL_PER_POUND)
      : null;
  const expected = planKcal != null ? planPace : pace;
  const paceGap: 'faster' | 'slower' | null =
    paceLocked || paceLimit || tdee?.source !== 'measured' || actualInGoalDir == null || actualInGoalDir <= 0 || expected == null || expected <= 0
      ? null
      : actualInGoalDir - expected >= PACE_GAP_LB
        ? 'faster'
        : expected - actualInGoalDir >= PACE_GAP_LB
          ? 'slower'
          : null;

  // The pace as the user reads it: their weight unit, their decimal separator,
  // ONE decimal as Body and Trends print a pace ("0.8 lb/wk"; S25 r12 SET-3 —
  // "−0.80 lb/wk" sat over "Losing 1.4 lb a week"). The stepper moves in
  // quarter-pounds — that is what is stored — and every step still shows a
  // distinct number at one decimal, in lb and in kg.
  const paceAmount = (lb: number) =>
    withUnit(formatNumber(metric ? lbToKg(lb) : lb, locale, { maximumFractionDigits: 1 }), bodyWeightUnit(unitSystem));
  // The floor note's pace keeps two decimals: what the floor leaves can be
  // 0.04 lb/wk, which one decimal would print as 0.
  const paceText = (lb: number) =>
    withUnit(
      formatNumber(metric ? lbToKg(lb) : lb, locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
      `${bodyWeightUnit(unitSystem)}/${t('body.perWeek')}`,
    );
  // The stepper's value in words, the way the line under it reads.
  const paceWords = (lb: number) => t(goal === 'gain' ? 'refine.paceGainWords' : 'refine.paceLoseWords', { rate: paceAmount(lb) });
  // The pace in words, for the screen reader: "losing 0.8 pounds a week".
  const paceSpoken = (lb: number) =>
    t(goal === 'gain' ? 'refine.paceSpokenGain' : 'refine.paceSpokenLose', {
      amount: formatNumber(metric ? lbToKg(lb) : lb, locale, { maximumFractionDigits: 2 }),
      unit: t(metric ? 'body.unitKgLong' : 'body.unitLbLong'),
    });
  // 0.25 is the floor on a Lose or Gain goal: a zero pace there is Maintain
  // under another name, and that is the button above. 2 is the ceiling.
  const lower = () => onPace(Math.max(0.25, Math.round((pace - 0.25) * 100) / 100));
  const raise = () => onPace(Math.min(2, Math.round((pace + 0.25) * 100) / 100));

  return (
    <>
      <View style={styles.field}>
        <Text style={styles.label} accessibilityRole="header">{t('refine.goal')}</Text>
        {/* The Settings choice control (r6 SET-1), as Units and Theme. */}
        <ChoiceRow
          label={t('refine.goal')}
          options={GOALS.map((g) => ({ key: g, label: t(`goal.${g}` as I18nKey), testID: `refine-goal-${g}` }))}
          value={goal}
          onPick={onGoal}
          stacked={stacked}
        />
      </View>

      <View style={styles.field}>
        <Text style={styles.label} accessibilityRole="header">{t('refine.pace')}</Text>
        {goal === 'maintain' ? (
          <Text style={styles.hint} testID="refine-pace-maintain">{t('refine.paceMaintainHint')}</Text>
        ) : paceLocked ? (
          // Custom targets (S25 r12 SET-4): the calories typed below set the
          // pace, and this stepper moved nothing — so it is not drawn.
          <Text style={styles.hint} testID="refine-pace-custom">{t('refine.paceCustomHint')}</Text>
        ) : (
          <>
          {/* Large text (S25 AX-3): the value on its own line, the two
              steppers under it — between them it clipped to "−0.80" with
              neither the unit nor the buttons whole. */}
          {/* One adjustable element for the screen reader (S25 r10): it read
              "Lower Weekly pace", "Raise Weekly pace" and a bare "−0.80 lb/wk"
              (Apple's audit: "label not human-readable"). Swipe up/down moves
              the pace and the value is spoken in words; the two buttons stay
              for touch, out of the reader's way. */}
          <View
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel={t('refine.pace')}
            accessibilityValue={{ text: paceSpoken(pace) }}
            accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
            onAccessibilityAction={(e) => {
              if (e.nativeEvent.actionName === 'increment') raise();
              else if (e.nativeEvent.actionName === 'decrement') lower();
            }}
            testID="refine-pace-adjust"
          >
          {stacked ? (
            <Text style={[styles.paceValue, styles.paceValueStacked]} testID="refine-pace">
              {paceWords(pace)}
            </Text>
          ) : null}
          <View style={styles.paceRow}>
            <TouchableOpacity
              style={styles.step}
              onPress={lower}
              accessibilityRole="button"
              importantForAccessibility="no"
              accessibilityLabel={t('settings.stepLower', { what: t('refine.pace') })}
              testID="refine-pace-minus"
            >
              {/* Fixed-size glyphs: a scaled "−" outgrew the 44-pt circle
                  and vanished at AX5 (UX r3 ignia-p-daily-targets-P-IOS-01-1). */}
              <Glyph ios="minus" android="remove" size={22} color={colors.ink} />
            </TouchableOpacity>
            {stacked ? null : (
              <Text style={styles.paceValue} testID="refine-pace">
                {paceWords(pace)}
              </Text>
            )}
            <TouchableOpacity
              style={styles.step}
              onPress={raise}
              accessibilityRole="button"
              importantForAccessibility="no"
              accessibilityLabel={t('settings.stepRaise', { what: t('refine.pace') })}
              testID="refine-pace-plus"
            >
              <Glyph ios="plus" android="add" size={22} color={colors.ink} />
            </TouchableOpacity>
          </View>
          </View>
          {/* While a plan runs the stepper sets the pace that follows it: say
              so beside it, not only further down (UX r3
              ignia-p-daily-targets-U-OTHER-1: "Lose 0.8 lb a week" sat over
              the plan's 1.1 with nothing saying which was in force). */}
          {planUntil ? (
            <Text style={styles.hint} testID="refine-pace-usual">{t('refine.paceUsual', { date: planUntil })}</Text>
          ) : null}
          </>
        )}
        {/* The pace asked for beside the pace happening (S25 r7 SET-13): the
            stepper said −0.80 lb/wk while Body and Trends said "Losing 1.4 lb
            a week", and nothing tied the two. Same words, same helper, same
            number as those screens. */}
        {/* With a gap, ONE sentence carries both paces (S25 r19 DT-5): two
            lines above the fold said the chosen pace twice. */}
        {actualLbPerWeek != null && !paceGap ? (
          <Text style={styles.hint} testID="refine-pace-actual">
            {t('refine.paceActual', { pace: weightPaceText(actualLbPerWeek, unitSystem, t, locale) })}
          </Text>
        ) : null}
        {/* What the gap between the two means (S25 r17 DT-2): "Losing 1.4 lb a
            week" under a chosen 0.8 said nothing about which one the target
            follows. On a measured maintenance the target IS maintenance minus
            the chosen pace, so eating right at it lands near that pace. */}
        {paceGap ? (
          <Text style={styles.hint} testID="refine-pace-gap">
            {planKcal != null && expected != null
              ? t(paceGap === 'faster' ? 'refine.paceGapPlanFaster' : 'refine.paceGapPlanSlower', {
                  pace: actualLbPerWeek != null ? weightPaceText(actualLbPerWeek, unitSystem, t, locale) : '',
                  rate: paceAmount(Math.round(expected * 10) / 10),
                  kcal: formatNumber(planKcal, locale),
                })
              : t(paceGap === 'faster' ? 'refine.paceGapFaster' : 'refine.paceGapSlower', {
                  pace: actualLbPerWeek != null ? weightPaceText(actualLbPerWeek, unitSystem, t, locale) : '',
                  rate: paceAmount(pace),
                })}
          </Text>
        ) : null}
        {paceLimit ? (
          <Text style={styles.paceNote} testID="refine-pace-floor">
            {paceLimit.effectivePace > 0
              ? t('refine.paceFloorCapped', {
                  floor: formatNumber(paceLimit.floor, locale),
                  pace: paceText(paceLimit.effectivePace),
                })
              : t('refine.paceFloorNoDeficit', {
                  floor: formatNumber(paceLimit.floor, locale),
                  maintenance: formatNumber(paceLimit.maintenance, locale),
                })}
          </Text>
        ) : null}
      </View>
    </>
  );
}

const createStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    field: { gap: space.xs },
    label: { fontSize: font.small, color: colors.muted, fontWeight: '600' },
    hint: { fontSize: font.small, color: colors.muted, marginTop: space.xs },
    paceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    step: {
      width: TARGET,
      height: TARGET,
      borderRadius: TARGET / 2,
      borderWidth: 1,
      borderColor: colors.lineStrong,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.inputBg,
    },
    paceValue: { fontSize: font.h3, color: colors.ink, fontWeight: '700', flexShrink: 1, textAlign: 'center' },
    paceValueStacked: { textAlign: 'left' },
    paceNote: { fontSize: font.small, color: colors.ink, marginTop: space.sm },
  });
