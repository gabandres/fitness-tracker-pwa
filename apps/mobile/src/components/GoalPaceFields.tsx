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
} from '@macrolog/core';
import { type I18nKey, useLocale, useT } from '@/i18n';
import { formatNumber } from '@/lib/date-format';
import { useStacked } from '@/lib/font-scale';
import { useThemedStyles, type Theme } from '@/lib/theme-context';
import { font, radius, space, TARGET } from '@/theme';

const GOALS: GoalDirection[] = ['lose', 'maintain', 'gain'];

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
}) {
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createStyles);
  const metric = unitSystem === 'metric';
  const stacked = useStacked();

  // A cut only: a surplus moves away from the floor and Maintain has no pace.
  const reality = tdee && goal === 'lose' ? paceReality(tdee, pace, { ...profile, goalDirection: goal }) : null;
  const paceLimit = reality?.floorBinding ? reality : null;

  // The pace as the user reads it: their weight unit, their decimal separator
  // ("0,23 kg/sem", "0.50 lb/wk"). The stepper moves in quarter-pounds — that
  // is what is stored — only the display converts.
  const paceText = (lb: number) =>
    withUnit(
      formatNumber(metric ? lbToKg(lb) : lb, locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
      `${bodyWeightUnit(unitSystem)}/${t('body.perWeek')}`,
    );

  return (
    <>
      <View style={styles.field}>
        <Text style={styles.label} accessibilityRole="header">{t('refine.goal')}</Text>
        <View style={[styles.segment, stacked && styles.segmentStacked]} accessibilityRole="radiogroup" accessibilityLabel={t('refine.goal')}>
          {GOALS.map((g) => {
            const on = goal === g;
            return (
              <TouchableOpacity
                key={g}
                style={[styles.segBtn, stacked && styles.segBtnStacked, on && styles.segBtnOn]}
                onPress={() => onGoal(g)}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                testID={`refine-goal-${g}`}
              >
                <Text style={[styles.segText, on && styles.segTextOn]}>{t(`goal.${g}` as I18nKey)}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <View style={styles.field}>
        <Text style={styles.label} accessibilityRole="header">{t('refine.pace')}</Text>
        {goal === 'maintain' ? (
          <Text style={styles.hint} testID="refine-pace-maintain">{t('refine.paceMaintainHint')}</Text>
        ) : (
          <>
          {/* Large text (S25 AX-3): the value on its own line, the two
              steppers under it — between them it clipped to "−0.80" with
              neither the unit nor the buttons whole. */}
          {stacked ? (
            <Text style={[styles.paceValue, styles.paceValueStacked]} testID="refine-pace">
              {`${goal === 'gain' ? '+' : '−'}${paceText(pace)}`}
            </Text>
          ) : null}
          <View style={styles.paceRow}>
            {/* 0.25 is the floor on a Lose or Gain goal: a zero pace there is
                Maintain under another name, and that is the button above. */}
            <TouchableOpacity
              style={styles.step}
              onPress={() => onPace(Math.max(0.25, Math.round((pace - 0.25) * 100) / 100))}
              accessibilityRole="button"
              accessibilityLabel={t('settings.stepLower', { what: t('refine.pace') })}
              testID="refine-pace-minus"
            >
              <Text style={styles.stepText}>−</Text>
            </TouchableOpacity>
            {stacked ? null : (
              <Text style={styles.paceValue} testID="refine-pace">
                {`${goal === 'gain' ? '+' : '−'}${paceText(pace)}`}
              </Text>
            )}
            <TouchableOpacity
              style={styles.step}
              onPress={() => onPace(Math.min(2, Math.round((pace + 0.25) * 100) / 100))}
              accessibilityRole="button"
              accessibilityLabel={t('settings.stepRaise', { what: t('refine.pace') })}
              testID="refine-pace-plus"
            >
              <Text style={styles.stepText}>+</Text>
            </TouchableOpacity>
          </View>
          </>
        )}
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
    segment: { flexDirection: 'row', gap: space.sm },
    segBtn: {
      flex: 1,
      minHeight: TARGET,
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: colors.lineStrong,
      borderRadius: radius.md,
      paddingVertical: space.md,
      paddingHorizontal: space.xs,
      alignItems: 'center',
      backgroundColor: colors.inputBg,
    },
    // Large text (S25 AX-3/AX-10): side by side, a third of the width split
    // "Lose fat" as "Los / e / fat" and clipped "Femal"; stacked, each option
    // has the full width.
    segmentStacked: { flexDirection: 'column' },
    segBtnStacked: { flex: 0 },
    segBtnOn: { backgroundColor: colors.ink, borderColor: colors.ink },
    segText: { fontSize: font.body, color: colors.muted, fontWeight: '600', textAlign: 'center' },
    segTextOn: { color: colors.onInk },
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
    stepText: { fontSize: font.h2, color: colors.ink, fontWeight: '700' },
    paceValue: { fontSize: font.h3, color: colors.ink, fontWeight: '700', flexShrink: 1, textAlign: 'center' },
    paceValueStacked: { textAlign: 'left' },
    paceNote: { fontSize: font.small, color: colors.ink, marginTop: space.sm },
  });
