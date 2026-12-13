import Ionicons from '@/components/Icon';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { DetailScrollView } from '@/components/DetailHeader';
import { Glyph } from '@/components/charts/Glyph';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  MAX_DAY_START_HOUR,
  boundaryHourOn,
  bodyWeightUnit,
  dayBoundaryOf,
  dayKeyAt,
  parseWeightToLb,
  toDisplayWeight,
  type UnitSystem,
} from '@macrolog/core';
import { TRAINING_PHASES, effectiveTrainingPhase, type TrainingPhase } from '@macrolog/core/workout';
import { useAuth } from '@/lib/auth';
import { useDailyTargets } from '@/hooks/useDailyTargets';
import { useHasTemplates } from '@/hooks/useHasTemplates';
import { useProgram } from '@/hooks/useProgram';
import { setCalorieFloor, setDayStartHour, setProteinFloor, setTrainingSettings } from '@/lib/ledger';
import { useDoneKeyProps } from '@/components/KeyboardBar';
import { ConfirmHost, confirm } from '@/components/ConfirmSheet';
import { OfflineBanner } from '@/components/OfflineBanner';
import { showToast } from '@/components/Toast';
import { Touchable } from '@/components/Touchable';
import { ChoiceRow, NavRow, SettingsSection, SwitchRow, createSettingsStyles } from '@/components/settings/SettingsParts';
import { useIsOffline } from '@/lib/connectivity';
import { formatNumber } from '@/lib/date-format';
import { planInForceToday, planRangeText } from '@/lib/plan-in-force';
import { ACCESSIBILITY_FONT_SCALE, useStacked } from '@/lib/font-scale';
import * as haptics from '@/lib/haptics';
import { type I18nKey, useLocale, useT } from '@/i18n';
import { useTheme, useThemedStyles } from '@/lib/theme-context';
import { font } from '@/theme';

/**
 * Settings → Advanced (S25 SET-2). Settings was ~9 screens of 11 groups, and
 * the controls only someone running their own program reaches for — the
 * training phase, auto-apply, dumbbell steps, the volume gate, the program
 * version, the calorie and protein minimums — sat between Language and Export
 * for everyone. They live here now, one row away, with the two rare,
 * heavyweight changes: when the day starts and redoing setup.
 *
 * Every write, testID and guard is the one Settings had; only the page moved.
 */

/** The hours the day-start choice offers (ADR-0030); see `MAX_DAY_START_HOUR`. */
const DAY_START_HOURS = [0, 3, MAX_DAY_START_HOUR] as const;

/** The volume gate's band in POUNDS — the bound `firestore.rules` enforces on
 *  `volumeGateLb`. Shown to a metric user in kilograms. */
const VOLUME_GATE_MIN_LB = 50;
const VOLUME_GATE_MAX_LB = 1000;

const PHASE_LABEL: Record<TrainingPhase, I18nKey> = {
  cut: 'train.phase.cut',
  maintenance: 'train.phase.maintenance',
  bulk: 'train.phase.bulk',
};

// Calorie-minimum stepper bounds (kcal), and the protein band. No protein
// default on purpose — unset means "off".
const CALORIE_FLOOR_MIN = 1200;
const CALORIE_FLOOR_MAX = 3000;
const DEFAULT_CALORIE_FLOOR = 1500;
const PROTEIN_FLOOR_MIN = 80;
const PROTEIN_FLOOR_MAX = 300;

/**
 * Program version (Program v2, `useProgram`): v1 / v2 for every template the
 * program changes, together; whether the one automatic switch is still
 * waiting; and the duration estimate per template, v1 vs v2, with the week's
 * total. Nothing renders for an account without a program.
 */
function ProgramVersionCard({ stacked, offline }: { stacked: boolean; offline: boolean }) {
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createSettingsStyles);
  const p = useProgram();
  if (!p.version) return null;
  const pick = (to: 'v1' | 'v2') => {
    if (to === p.version) return;
    confirm({
      title: t(to === 'v2' ? 'settings.programToV2Title' : 'settings.programToV1Title'),
      // Going to v1 replaces whatever the live templates are now — name it
      // ("This will replace your v2.4 templates"), owner 2026-11-06.
      body: to === 'v2'
        ? t('settings.programToV2Body')
        : p.liveVersion
          ? t('settings.programToV1BodyVersion', { version: p.liveVersion })
          : t('settings.programToV1Body'),
      confirmText: t(to === 'v2' ? 'settings.programToV2' : 'settings.programToV1'),
      onConfirm: () => {
        void p.switchTo(to)
          .then(() => showToast(t(to === 'v2' ? 'settings.programNowV2' : 'settings.programNowV1')))
          .catch(() => showToast(t('settings.programErr')));
      },
    });
  };
  const week = p.rows.reduce((acc, r) => ({ v1: acc.v1 + r.v1, v2: acc.v2 + r.v2 }), { v1: 0, v2: 0 });
  const status = p.armedTemplate
    ? t('settings.programAuto', { template: p.armedTemplate })
    : p.autoActivatedAt
      ? t('settings.programAutoDone', { date: new Date(p.autoActivatedAt).toLocaleDateString(locale, { month: 'short', day: 'numeric' }) })
      : null;
  return (
    <>
      <SettingsSection>{t('settings.programSection')}</SettingsSection>
      <View style={styles.card} testID="settings-program">
        <Text style={styles.rowLabel}>{t('settings.programVersion')}</Text>
        <Text style={styles.rowValue}>{t('settings.programSub')}</Text>
        <ChoiceRow
          label={t('settings.programVersion')}
          options={[
            { key: 'v1', label: t('settings.programV1'), testID: 'settings-program-v1' },
            { key: 'v2', label: t('settings.programV2'), testID: 'settings-program-v2' },
          ]}
          value={(p.version === 'mixed' ? '' : p.version) as 'v1' | 'v2'}
          onPick={pick}
          disabled={offline || p.busy}
          dimmed={offline}
          stacked={stacked}
        />
        {p.version === 'mixed' ? <Text style={styles.rowValue} testID="settings-program-mixed">{t('settings.programMixed')}</Text> : null}
        {status ? <Text style={styles.rowValue} testID="settings-program-status">{status}</Text> : null}
        {p.rows.length ? (
          // A column, not a row: beside the label the lines ran off the
          // card's edge (device, 2026-10-11).
          <View style={styles.programDurations} accessible testID="settings-program-durations">
            <Text style={styles.rowLabel}>{t('settings.programDuration')}</Text>
            {p.rows.map((r) => (
              <Text key={r.templateId} style={styles.rowValue}>
                {t('settings.programDurationRow', { name: r.name, v1: formatNumber(r.v1, locale), v2: formatNumber(r.v2, locale) })}
              </Text>
            ))}
            <Text style={styles.rowValue}>{t('settings.programDurationWeek', { v1: formatNumber(week.v1, locale), v2: formatNumber(week.v2, locale) })}</Text>
          </View>
        ) : null}
      </View>
    </>
  );
}

/** A − value + stepper under its label. Always under it (S25 SET-5 / AND-6):
 *  beside the stepper the label had ~110 dp on a 360 dp phone and broke one
 *  word per line — mid-word on Android. */
function Stepper({
  label,
  value,
  valueA11y,
  valueTestID,
  canLower,
  canRaise,
  onLower,
  onRaise,
  minusTestID,
  plusTestID,
}: {
  label: string;
  value: string;
  valueA11y?: string;
  valueTestID: string;
  canLower: boolean;
  canRaise: boolean;
  onLower: () => void;
  onRaise: () => void;
  minusTestID: string;
  plusTestID: string;
}) {
  const t = useT();
  const styles = useThemedStyles(createSettingsStyles);
  const { colors } = useTheme();
  // Full width, the value centred between the buttons (S25 r19 ADV-2): the
  // Weekly pace stepper on Daily targets, for the same kind of value. It
  // was compact and left-aligned here.
  return (
    <View style={[styles.stepper, { alignSelf: 'stretch', justifyContent: 'space-between' }]} testID={`${valueTestID}-stepper`}>
      <TouchableOpacity
        style={[styles.step, !canLower && { opacity: 0.4 }]}
        disabled={!canLower}
        onPress={onLower}
        accessibilityRole="button"
        accessibilityLabel={t('settings.stepLower', { what: label })}
        accessibilityState={{ disabled: !canLower }}
        testID={minusTestID}
      >
        {/* A fixed-size glyph, not a scaled "−": at AX5 the text outgrew the
            44-pt circle and vanished (UX r3 ignia-p-daily-targets-P-IOS-01-1). */}
        <Glyph ios="minus" android="remove" size={20} color={colors.ink} />
      </TouchableOpacity>
      <Text style={[styles.hourValue, { fontSize: font.h3, flexShrink: 1 }]} accessibilityLabel={valueA11y} testID={valueTestID}>
        {value}
      </Text>
      <TouchableOpacity
        style={[styles.step, !canRaise && { opacity: 0.4 }]}
        disabled={!canRaise}
        onPress={onRaise}
        accessibilityRole="button"
        accessibilityLabel={t('settings.stepRaise', { what: label })}
        accessibilityState={{ disabled: !canRaise }}
        testID={plusTestID}
      >
        <Glyph ios="plus" android="add" size={20} color={colors.ink} />
      </TouchableOpacity>
    </View>
  );
}

/** "✓ Saved", said once to a screen reader, under a row that saves on tap. */
function SavedCue({ testID }: { testID: string }) {
  const t = useT();
  const styles = useThemedStyles(createSettingsStyles);
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }} accessibilityLiveRegion="polite" testID={testID}>
      <Ionicons name="checkmark" size={14} color={colors.muted} />
      <Text style={styles.rowValue}>{t('settings.savedCue')}</Text>
    </View>
  );
}

export default function SettingsAdvanced() {
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createSettingsStyles);
  const { colors } = useTheme();
  const router = useRouter();
  const { user, profile } = useAuth();
  const offline = useIsOffline();
  const doneKey = useDoneKeyProps();
  const targetsView = useDailyTargets();
  const targets = targetsView.loaded ? targetsView.targets : null;
  // A plan covering today (UX r2 ignia-p-advanced-N-FIGURE-1 / W-TERM-1):
  // "Today's target" names the plan's range, and the minimums say they guard
  // the usual targets while the plan's own minimum is the one in force.
  const plan = planInForceToday(profile, targets, locale);
  const stacked = useStacked(ACCESSIBILITY_FONT_SCALE);
  const [savingDayStart, setSavingDayStart] = useState(false);

  /** The one failure path for this screen's profile writes (as Settings'):
   *  said, with a warning buzz — the profile listener stays the truth. */
  function saveFailed(where: string) {
    return (e: unknown) => {
      console.warn(`settings: ${where} failed`, e);
      haptics.warning();
      showToast(t('settings.saveFailed'));
    };
  }

  // ── Minimums ── the clamps under the targets.
  const calorieFloor = profile?.calorieFloor ?? DEFAULT_CALORIE_FLOOR;
  // A visible "Saved" under the stepper that just wrote (S25 r19 ADV-2):
  // these rows save on the tap, and a haptic was the only sign of it.
  const [savedRow, setSavedRow] = useState<'calorie' | 'protein' | null>(null);
  function markSaved(row: 'calorie' | 'protein') {
    setSavedRow(row);
    setTimeout(() => setSavedRow((r) => (r === row ? null : r)), 2500);
  }
  async function bumpCalorieFloor(delta: number) {
    if (!user) return;
    const next = Math.max(CALORIE_FLOOR_MIN, Math.min(CALORIE_FLOOR_MAX, calorieFloor + delta));
    if (next === calorieFloor) return;
    haptics.tap();
    await setCalorieFloor(user.uid, next).then(() => markSaved('calorie'), saveFailed('calorie floor'));
  }
  // OPT-IN with no default: null is a real state, and it is the switch's
  // (S25 r6 SET-2): the page said "turn it on" over a stepper reading "Off".
  // Turning it on seeds from the user's own 1.6 g/kg minimum; the stepper
  // then moves within the band and never turns it off.
  const proteinFloor = profile?.proteinFloor ?? null;
  // What switching the protein minimum on would set — also printed while it
  // is off, so the row names a value either way (S25 r13 SET-1).
  const proteinFloorSeed = Math.min(
    PROTEIN_FLOOR_MAX,
    Math.max(PROTEIN_FLOOR_MIN, Math.round(targets?.proteinMinTarget || PROTEIN_FLOOR_MIN)),
  );
  async function toggleProteinFloor(on: boolean) {
    if (!user || on === (proteinFloor != null)) return;
    const next = on ? proteinFloorSeed : null;
    haptics.tap();
    await setProteinFloor(user.uid, next).catch(saveFailed('protein floor'));
  }
  async function bumpProteinFloor(delta: number) {
    if (!user || proteinFloor == null) return;
    const next = Math.max(PROTEIN_FLOOR_MIN, Math.min(PROTEIN_FLOOR_MAX, proteinFloor + delta));
    if (next === proteinFloor) return;
    haptics.tap();
    await setProteinFloor(user.uid, next).then(() => markSaved('protein'), saveFailed('protein floor'));
  }

  // ── Day start (ADR-0030) ── the whole history is written, not the hour.
  const dayBoundary = dayBoundaryOf(profile);
  const dayStartHour = boundaryHourOn(dayKeyAt(new Date(), dayBoundary), dayBoundary);
  async function pickDayStart(next: number) {
    if (!user || savingDayStart) return;
    haptics.tap();
    setSavingDayStart(true);
    await setDayStartHour(user.uid, dayBoundary, next)
      .catch(saveFailed('day start'))
      .finally(() => setSavingDayStart(false));
  }

  // ── Training (progression engine, 2026-10-07) ── absent on old profiles,
  // and absent reads as cut / auto-apply OFF / no gate.
  const unit: UnitSystem = profile?.unitSystem ?? 'us';
  const trainingPhase: TrainingPhase = effectiveTrainingPhase(profile);
  // The whole Training group is for someone who trains here: absent until the
  // account has a template (UX_AUDIT S24-10).
  const hasTemplates = useHasTemplates();
  const gateLb = profile?.volumeGateLb ?? null;
  const gateShown = gateLb != null ? String(toDisplayWeight(gateLb, unit)) : '';
  const [gateText, setGateText] = useState(gateShown);
  const [gateErr, setGateErr] = useState(false);
  // Re-seed from the profile when the stored value changes under the field.
  const [gateSeed, setGateSeed] = useState(gateShown);
  if (gateSeed !== gateShown) {
    setGateSeed(gateShown);
    setGateText(gateShown);
    setGateErr(false);
  }

  // A stored `trainingPhase` is an override; absent, the phase is the goal's.
  const phaseOverridden = profile?.trainingPhase != null;
  const goalName = t(PHASE_LABEL[effectiveTrainingPhase({ goalDirection: profile?.goalDirection })]);
  const [phaseOpen, setPhaseOpen] = useState(false);
  const [phaseInfoOpen, setPhaseInfoOpen] = useState(false);
  const phaseChooserOpen = phaseOverridden || phaseOpen;
  // Lose fat adds no sets, so the gate waits (`volumeGateMet`): say whose
  // choice paused it, the goal's or the user's own phase.
  const gatePaused = trainingPhase === 'cut';
  // The program rules fold into ONE disclosure (S25 r15 SET-11): they filled
  // the first screen, and "redo setup" sat two screens down. Every control is
  // still here, one tap away.
  const [rulesOpen, setRulesOpen] = useState(false);
  // What is SET, at rest (S25 r22 ADV-4): the folded row listed only what the
  // rules cover ("Phase, weight increases, dumbbells, extra sets"), so a
  // first-time user had to open it to see any choice. Same order as inside.
  // The dumbbell step in the user's own unit (S25 r23 ADV-6): every locale
  // said "2.5-lb" to a metric user too. The engine's steps are 2.5 / 5 lb,
  // about 1 / 2 kg, the steps a metric gym's rack has.
  const kg = unit === 'metric';
  const rulesSummary = [
    t('settings.rulesSumPhase', { phase: t(PHASE_LABEL[trainingPhase]) }),
    t(profile?.autoApplyProgression === true ? 'settings.rulesSumAuto' : 'settings.rulesSumAsk'),
    t(
      profile?.dumbbellHalfSteps !== false
        ? kg ? 'settings.rulesSumDbHalfKg' : 'settings.rulesSumDbHalf'
        : kg ? 'settings.rulesSumDbFullKg' : 'settings.rulesSumDbFull',
    ),
    ...(gateLb != null && !gatePaused
      ? [t('settings.rulesSumGate', { w: formatNumber(toDisplayWeight(gateLb, unit), locale), unit: bodyWeightUnit(unit) })]
      : []),
  ].join(' · ');
  const gatePausedText = !gatePaused
    ? null
    : phaseOverridden
      ? t('settings.volumeGatePausedPhase', { phase: t(PHASE_LABEL.cut) })
      : t('settings.volumeGatePausedGoal', { goal: t(PHASE_LABEL.cut) });

  async function pickPhase(next: TrainingPhase) {
    // Picking the phase the goal already gives still writes when nothing is
    // stored: the tap is the choice to set one's own.
    if (!user || (next === trainingPhase && phaseOverridden)) return;
    haptics.tap();
    await setTrainingSettings(user.uid, { trainingPhase: next }).catch(saveFailed('training phase'));
  }
  async function followGoal() {
    if (!user) return;
    haptics.tap();
    setPhaseOpen(false);
    await setTrainingSettings(user.uid, { trainingPhase: null }).catch(saveFailed('training phase'));
  }
  async function toggleAutoApply(next: boolean) {
    if (!user) return;
    haptics.tap();
    await setTrainingSettings(user.uid, { autoApplyProgression: next }).catch(saveFailed('auto-apply'));
  }
  async function toggleDumbbellHalfSteps(next: boolean) {
    if (!user) return;
    haptics.tap();
    await setTrainingSettings(user.uid, { dumbbellHalfSteps: next }).catch(saveFailed('dumbbell steps'));
  }
  /** Commit the typed gate: empty clears it, out of band says so and keeps
   *  the text for fixing, unchanged text writes nothing. */
  async function commitGate() {
    if (!user || gateText === gateShown) return;
    const text = gateText.trim();
    if (!text) {
      setGateErr(false);
      if (gateLb != null) {
        await setTrainingSettings(user.uid, { volumeGateLb: null }).catch((e: unknown) => {
          setGateText(gateShown);
          saveFailed('volume gate')(e);
        });
      }
      return;
    }
    const lb = parseWeightToLb(text, unit);
    if (lb == null || lb < VOLUME_GATE_MIN_LB || lb > VOLUME_GATE_MAX_LB) {
      haptics.warning();
      setGateErr(true);
      return;
    }
    setGateErr(false);
    haptics.tap();
    await setTrainingSettings(user.uid, { volumeGateLb: Math.round(lb * 10) / 10 }).catch((e: unknown) => {
      setGateText(gateShown);
      saveFailed('volume gate')(e);
    });
  }

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <View style={styles.bannerSlot}>
        <OfflineBanner />
      </View>
      <DetailScrollView contentContainerStyle={styles.body}>
        {/* ── Training ── what the progression engine may do with the
            templates. */}
        {hasTemplates ? (
          <>
            <SettingsSection>{t('settings.trainingSection')}</SettingsSection>
            <View style={styles.card}>
              <Touchable
                style={styles.navRow}
                onPress={() => setRulesOpen((o) => !o)}
                accessibilityRole="button"
                accessibilityLabel={[t('settings.programRules'), rulesSummary].join(', ')}
                accessibilityState={{ expanded: rulesOpen }}
                testID="settings-program-rules"
              >
                <View style={styles.rowText}>
                  <Text style={styles.rowLabel}>{t('settings.programRules')}</Text>
                  <Text style={styles.rowValue} testID="settings-program-rules-summary">{rulesSummary}</Text>
                </View>
                <Ionicons
                  importantForAccessibility="no-hide-descendants"
                  accessibilityElementsHidden
                  name={rulesOpen ? 'chevron-up' : 'chevron-down'}
                  size={18}
                  color={colors.faint}
                />
              </Touchable>
            </View>
          </>
        ) : null}
        {hasTemplates && rulesOpen ? (
          <>
            <View style={styles.card} testID="settings-training">
              {/* Phase follows the goal (S25 R2 SET-3): a three-way choice
                  with the goal's own three names read as a SECOND goal. Until
                  someone overrides it, it is one line naming the goal it
                  follows; the chooser is behind a link, and an override has
                  its way back. */}
              <View style={styles.phaseHead} testID="settings-phase">
                {/* One plain line per control (S25 r7 SET-11): the label, the
                    phase that applies, the link. What a phase IS and what each
                    one does (R3 SET-5, R4 SET-2) opens in place from the ⓘ
                    beside the word, rather than three ideas in one paragraph. */}
                <View style={styles.phaseLabelRow}>
                  <Text style={styles.rowLabel}>{t('settings.trainingPhase')}</Text>
                  <Touchable
                    onPress={() => setPhaseInfoOpen((o) => !o)}
                    style={styles.infoBtn}
                    accessibilityRole="button"
                    accessibilityLabel={t('settings.trainingPhaseInfoA11y')}
                    accessibilityState={{ expanded: phaseInfoOpen }}
                    testID="settings-phase-info"
                  >
                    <Ionicons
                      name={phaseInfoOpen ? 'information-circle' : 'information-circle-outline'}
                      size={20}
                      color={colors.muted}
                    />
                  </Touchable>
                </View>
                {phaseInfoOpen ? (
                  <Text style={styles.rowValue} testID="settings-phase-what">
                    {t('settings.trainingPhaseWhat')} {t('settings.trainingPhaseSub')}
                  </Text>
                ) : null}
                <Text style={[styles.rowValue, styles.phaseStatus]} testID="settings-phase-status">
                  {phaseOverridden
                    ? t('settings.trainingPhaseOwn', { goal: goalName })
                    : t('settings.trainingPhaseFollows', { goal: t(PHASE_LABEL[trainingPhase]) })}
                </Text>
              </View>
              {phaseChooserOpen ? (
                <>
                  <ChoiceRow
                    label={t('settings.trainingPhase')}
                    options={TRAINING_PHASES.map((p) => ({ key: p, label: t(PHASE_LABEL[p]), testID: `settings-phase-${p}` }))}
                    value={trainingPhase}
                    onPick={pickPhase}
                    disabled={offline}
                    dimmed={offline}
                    stacked={stacked}
                  />
                </>
              ) : null}
              {phaseOverridden || !phaseChooserOpen ? (
                <TouchableOpacity
                  style={[styles.textBtn, styles.selfStart]}
                  onPress={phaseOverridden ? followGoal : () => setPhaseOpen(true)}
                  disabled={offline}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: offline }}
                  testID={phaseOverridden ? 'settings-phase-follow-goal' : 'settings-phase-override'}
                >
                  <Text style={[styles.linkText, offline && styles.segmentBtnOff]}>
                    {t(phaseOverridden ? 'settings.trainingPhaseFollowGoal' : 'settings.trainingPhaseOverride')}
                  </Text>
                </TouchableOpacity>
              ) : null}
              <SwitchRow
                divided
                label={t('settings.autoApply')}
                sub={t('settings.autoApplySub')}
                value={profile?.autoApplyProgression === true}
                onValueChange={toggleAutoApply}
                disabled={offline}
                testID="settings-auto-apply"
              />
              {/* Available dumbbell weights (Program v2.1). Absent is ON. */}
              <SwitchRow
                divided
                label={t(kg ? 'settings.dumbbellHalfStepsKg' : 'settings.dumbbellHalfSteps')}
                sub={t(kg ? 'settings.dumbbellHalfStepsSubKg' : 'settings.dumbbellHalfStepsSub')}
                value={profile?.dumbbellHalfSteps !== false}
                onValueChange={toggleDumbbellHalfSteps}
                disabled={offline}
                testID="settings-dumbbell-half-steps"
              />
              <View style={styles.floorStackedDivided} testID="settings-volume-gate-row">
                <View>
                  <Text style={styles.rowLabel}>{t('settings.volumeGate')}</Text>
                  <Text style={styles.rowValue}>{t('settings.volumeGateSub')}</Text>
                </View>
                {/* The unit inside the field's box (S25 r5 SET-1): beside it,
                    "lb" read as a second, separate value. The field grows to
                    fill the box, so a tap anywhere but the unit lands in it. */}
                {/* Paused while the phase is Lose fat (S25 r8 SET-18): the
                    engine adds nothing in a cut (`volumeGateMet`), so the line
                    under it says so. It stays editable on purpose — the goal
                    weight is typically set DURING the cut it ends — so it is
                    drawn at full contrast (S25 r13 SET-2): dimmed, it read as
                    switched off. */}
                <View
                  style={[
                    styles.gateField,
                    gateErr && styles.gateInputErr,
                    offline && styles.segmentBtnOff,
                  ]}
                  testID="settings-volume-gate-field"
                >
                  <TextInput
                    style={styles.gateInput}
                    value={gateText}
                    onChangeText={setGateText}
                    onEndEditing={commitGate}
                    onSubmitEditing={commitGate}
                    keyboardType="decimal-pad"
                    // An example, not "Not set" — with the unit beside it
                    // that read "Not set lb" (S25 r6 SET-2).
                    placeholder={t('settings.volumeGatePlaceholder', { n: unit === 'metric' ? 80 : 175 })}
                    placeholderTextColor={colors.faint}
                    editable={!offline}
                    maxLength={6}
                    {...doneKey}
                    accessibilityLabel={t('settings.volumeGateA11y', { unit: bodyWeightUnit(unit) })}
                    accessibilityHint={gatePausedText ?? undefined}
                    testID="settings-volume-gate"
                  />
                  {/* The unit always (S25 r7 SET-11): the empty field said
                      nothing about what to type until you typed. Dimmed beside
                      the example, ink once it qualifies a number. */}
                  <Text
                    style={[styles.gateUnit, !gateText.trim() && styles.gateUnitEmpty]}
                    accessibilityElementsHidden
                    importantForAccessibility="no"
                    testID="settings-volume-gate-unit"
                  >
                    {bodyWeightUnit(unit)}
                  </Text>
                </View>
                {gatePausedText ? (
                  <View style={styles.gatePausedLine} testID="settings-volume-gate-paused-row">
                    <Ionicons name="pause-circle-outline" size={16} color={colors.muted} />
                    <Text style={styles.gatePausedText} testID="settings-volume-gate-paused">
                      {gatePausedText}
                    </Text>
                  </View>
                ) : null}
              </View>
              {gateErr ? (
                <Text style={styles.gateErr} testID="settings-volume-gate-error">
                  {t('settings.volumeGateInvalid', {
                    min: Math.ceil(toDisplayWeight(VOLUME_GATE_MIN_LB, unit)),
                    max: Math.floor(toDisplayWeight(VOLUME_GATE_MAX_LB, unit)),
                    unit: bodyWeightUnit(unit),
                  })}
                </Text>
              ) : null}
            </View>
          </>
        ) : null}

        {/* ── Program version ── shown only when the account has one. */}
        {/* Under Program rules too, when the account trains here (SET-11). */}
        {!hasTemplates || rulesOpen ? <ProgramVersionCard stacked={stacked} offline={offline} /> : null}

        {/* ── Minimums ── the clamps under the targets ("Safety floors" until
            S25 SET-5: the rows already said "minimum"; now the heading does). */}
        <SettingsSection>{t('settings.floorsSection')}</SettingsSection>
        <View style={styles.card}>
          {/* Said once, before the first stepper (S25 r19 ADV-2): Daily
              targets and About you wait for Save, these rows do not. */}
          <Text style={styles.rowValue} testID="settings-floors-saves">{t('settings.floorsSaveOnTap')}</Text>
          {plan ? (
            <Text style={styles.rowValue} testID="settings-floors-plan">
              {t(plan.floor != null ? 'settings.floorsPlanNoteFloor' : 'settings.floorsPlanNote', {
                date: plan.until,
                floor: plan.floor != null ? formatNumber(plan.floor, locale) : '',
              })}
            </Text>
          ) : null}
          <View style={styles.floorStacked} testID="settings-calorie-floor-row">
            <View>
              <Text style={styles.rowLabel}>{t('settings.calorieFloor')}</Text>
              <Text style={styles.rowValue}>{t('settings.calorieFloorSub')}</Text>
              {/* What the minimum sits under (S25 r18 ADV-1): 1,500 alone gave
                  no sense of how far below today's target it is. */}
              {targets?.calorieTarget ? (
                <Text style={styles.rowValue} testID="calorie-floor-today">
                  {plan
                    ? t('settings.calorieFloorTodayPlan', { range: planRangeText(plan, locale), n: formatNumber(targets.calorieTarget, locale) })
                    : t('settings.calorieFloorToday', { n: formatNumber(targets.calorieTarget, locale) })}
                </Text>
              ) : null}
            </View>
            <Stepper
              label={t('settings.calorieFloor')}
              value={`${formatNumber(calorieFloor, locale)} ${t('settings.kcalUnit')}`}
              valueA11y={t('settings.calorieFloorA11y', { n: formatNumber(calorieFloor, locale) })}
              valueTestID="calorie-floor"
              canLower={!offline && calorieFloor > CALORIE_FLOOR_MIN}
              canRaise={!offline && calorieFloor < CALORIE_FLOOR_MAX}
              onLower={() => bumpCalorieFloor(-50)}
              onRaise={() => bumpCalorieFloor(50)}
              minusTestID="calorie-floor-minus"
              plusTestID="calorie-floor-plus"
            />
            {savedRow === 'calorie' ? <SavedCue testID="calorie-floor-saved" /> : null}
          </View>
          <View style={styles.floorSwitchBlock} testID="settings-protein-floor-row">
            <SwitchRow
              label={t('settings.proteinFloor')}
              sub={
                proteinFloor != null
                  ? t('settings.proteinFloorSub')
                  : t('settings.proteinFloorSubOff', { n: formatNumber(proteinFloorSeed, locale) })
              }
              value={proteinFloor != null}
              onValueChange={toggleProteinFloor}
              disabled={offline}
              testID="protein-floor-switch"
            />
            {proteinFloor != null ? (
              <Stepper
                label={t('settings.proteinFloor')}
                value={`${formatNumber(proteinFloor, locale)} ${t('unit.g')}`}
                valueA11y={t('settings.proteinFloorA11y', { n: formatNumber(proteinFloor, locale) })}
                valueTestID="protein-floor"
                canLower={!offline && proteinFloor > PROTEIN_FLOOR_MIN}
                canRaise={!offline && proteinFloor < PROTEIN_FLOOR_MAX}
                onLower={() => bumpProteinFloor(-5)}
                onRaise={() => bumpProteinFloor(5)}
                minusTestID="protein-floor-minus"
                plusTestID="protein-floor-plus"
              />
            ) : null}
            {savedRow === 'protein' ? <SavedCue testID="protein-floor-saved" /> : null}
          </View>
        </View>

        {/* ── Day start ── the rarest change, and the only one that rewrites
            how past days are bucketed. */}
        <SettingsSection>{t('settings.dayStart')}</SettingsSection>
        <View style={styles.card}>
          <Text style={styles.rowValue}>{t('settings.dayStartSub')}</Text>
          <ChoiceRow
            label={t('settings.dayStart')}
            options={DAY_START_HOURS.map((h) => ({
              key: String(h),
              label: h === 0 ? t('settings.dayStartMidnight') : t('settings.dayStartHour', { n: h }),
              testID: `settings-day-start-${h}`,
            }))}
            value={String(dayStartHour)}
            onPick={(k) => pickDayStart(Number(k))}
            disabled={offline || savingDayStart}
            dimmed={offline}
            stacked={stacked}
          />
          <Text style={styles.rowValue}>{t('settings.dayStartNote')}</Text>
        </View>

        {/* ── Start over ── this pushes the WHOLE onboarding wizard, not a goal
            editor (that is Daily targets). Last: it is the heaviest. */}
        <SettingsSection>{t('settings.startOverSection')}</SettingsSection>
        <View style={styles.card}>
          <NavRow
            label={t('settings.redoSetup')}
            sub={t('settings.redoSetupSub')}
            onPress={() => router.push('/onboarding')}
            testID="settings-redo-setup"
          />
        </View>
      </DetailScrollView>
      {/* A root-stack screen over the tabs: the program switch's confirm is
          drawn by this host (as on Settings). */}
      <ConfirmHost />
    </SafeAreaView>
  );
}
