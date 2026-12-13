import { type Href, useRouter } from 'expo-router';
import { useNavigation, usePreventRemove } from 'expo-router/react-navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import {
  bodyWeightUnit,
  computeProtein,
  DEFAULT_PROTEIN_G_PER_KG,
  goalWeightIssue,
  maintenanceView,
  parseWeightToLb,
  toDisplayWeight,
  weightBoundsFor,
  TARGET_PROTEIN_MAX,
  TARGET_PROTEIN_MIN,
  type GoalDirection,
  type TargetIssue,
  type TargetMode,
  validateCalorieTarget,
  validateProteinTarget,
} from '@macrolog/core';
import { DetailScrollView } from '@/components/DetailHeader';
import { useDailyTargets } from '@/hooks/useDailyTargets';
import { type I18nKey, type Locale, useLocale, useT } from '@/i18n';
import { maintenanceStatusSentence } from '@/lib/maintenance-status';
import { formatNumber } from '@/lib/date-format';
import { useAuth } from '@/lib/auth';
import { saveTargetMode } from '@/lib/ledger';
import * as haptics from '@/lib/haptics';
import { announce } from '@/lib/a11y';
import { useStacked } from '@/lib/font-scale';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { CONTENT_MAX_WIDTH, contentColumn, font, radius, space, TARGET } from '@/theme';
import { useHeaderSave } from '@/components/HeaderSaveButton';
import { ConfirmHost, confirm } from '@/components/ConfirmSheet';
import { GoalPaceFields, paceFor } from '@/components/GoalPaceFields';
import { planInForceToday, planRangeText } from '@/lib/plan-in-force';
import { ChoiceRow } from '@/components/settings/SettingsParts';

/**
 * Daily targets — Automatic, or the user's own numbers.
 *
 * ## Why this screen exists
 *
 * A real user asked for it in plain words (UX_AUDIT, Abdiel Medina,
 * 2026-08-21): the calorie goal was computed for him and there was no way to
 * put in the amount he wanted. He was right twice over — there was no input
 * control anywhere, and the `manualCaloriesTarget` the onboarding plan step
 * wrote was a SEED that a measured estimate silently replaced a fortnight
 * later.
 *
 * ## What it deliberately does NOT do
 *
 * Turning on Custom does not stop the estimator. It keeps running and its
 * answer stays on screen under the calorie field — which is the point of an
 * explicit mode rather than a hidden override: the user sees both their own
 * number and what we measure, and picks. Refine targets no longer wipes what
 * they typed, so the switch is reversible in both directions.
 *
 * Per-field, too: leaving protein blank hands protein back to the estimator,
 * where it keeps tracking body weight. Owning your calories should not freeze
 * your protein at whatever it happened to be the day you typed a number.
 */
const MODES: TargetMode[] = ['auto', 'custom'];

/** What the form opened with — the baseline {@link targetsDirty} compares to. */
export interface TargetsForm {
  mode: TargetMode;
  kcal: string;
  protein: string;
  /** As typed, in the account's unit. Absent on an account with no goal
   *  weight field (the goal is "maintain"). */
  goalWeight?: string;
  /** The goal and its pace (S25 SET-3: here, beside the numbers they move). */
  goal?: GoalDirection;
  pace?: number;
}

/**
 * Would leaving now lose something (rule A31)? A mode change always counts.
 * The two numbers count only in Custom: in Automatic the save writes the mode
 * alone, so a value left in a hidden field is not an edit that can be lost.
 * The goal weight is saved in either mode, so it always counts.
 */
export function targetsDirty(initial: TargetsForm, now: TargetsForm): boolean {
  if (now.mode !== initial.mode) return true;
  if ((now.goalWeight ?? '').trim() !== (initial.goalWeight ?? '').trim()) return true;
  if (now.goal !== initial.goal || now.pace !== initial.pace) return true;
  if (now.mode !== 'custom') return false;
  return now.kcal.trim() !== initial.kcal.trim() || now.protein.trim() !== initial.protein.trim();
}

function numOrNull(s: string): number | null {
  // Comma accepted as the decimal point (pt-BR keyboards) — see EntrySheet.
  const trimmed = s.trim().replace(',', '.');
  if (trimmed === '') return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

/** One place that turns a core `TargetIssue` into copy, so two fields cannot
 *  describe the same problem in two different ways. */
function issueText(
  issue: TargetIssue | null,
  t: (k: I18nKey, p?: Record<string, string | number>) => string,
  locale: Locale,
): string | null {
  if (!issue) return null;
  switch (issue.kind) {
    case 'belowFloor':
      return t('targets.errBelowFloor', { n: formatNumber(issue.floor, locale) });
    case 'aboveCeiling':
      return t('targets.errAboveCeiling', { n: formatNumber(issue.ceiling, locale) });
    case 'notANumber':
      return t('targets.errNotANumber');
    case 'aggressive':
      // `toLocaleString`, because the note directly beneath this one formats
      // the same number with a separator and the two sat on screen together
      // reading 2723 and 2,723.
      return t('targets.warnAggressive', {
        pct: issue.pctUnder,
        n: formatNumber(issue.measured, locale),
      });
  }
}

// `KeyboardAvoidingView` comes from react-native-keyboard-controller, NOT from
// react-native. RN's own version was built for iOS and reads the keyboard frame
// straight from the system notification, which iOS 26 reports inconsistently
// (Apple forums 800310 / 814154) — that is the "spacing is much larger" the
// input screens were showing. The library normalises the frame across both
// platforms and is already a dependency, with <KeyboardProvider> mounted at the
// app root, so this costs nothing new. `behavior="padding"` on BOTH
// platforms: under <KeyboardProvider> Android does not resize the window for
// the IME, so adjustResize alone left fields and footers behind the keyboard
// (emulator, 2026-10-06).
/** How long the "Targets saved" tick shows before the screen closes: long
 *  enough to read two words and see the tick land, short enough that nobody
 *  waits on it (S25 R3 delight). */
const SAVED_BEAT_MS = 650;

export default function DailyTargetsScreen() {
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createStyles);
  const stacked = useStacked();
  const { colors } = useTheme();
  const { user, profile } = useAuth();
  const router = useRouter();
  const view = useDailyTargets();

  const [mode, setMode] = useState<TargetMode>(profile?.targetMode === 'custom' ? 'custom' : 'auto');
  const computed = view.loaded ? view.targets : null;
  // A plan covering today leads (UX r2 ignia-p-daily-targets-N-FIGURE-1):
  // the page showed only the usual 2,331 kcal / 145 g while Today ran on the
  // plan's range. The fields below stay the usual targets (what is edited
  // here, and what comes back after the plan).
  const plan = useMemo(() => planInForceToday(profile, computed, locale), [profile, computed, locale]);
  const [kcal, setKcal] = useState(() => String(profile?.manualCaloriesTarget ?? ''));
  const [protein, setProtein] = useState(() => String(profile?.manualProteinTarget ?? ''));
  // The goal weight (moved here from onboarding, S24-4): optional, and only
  // for a goal that has one. Stored in pounds, typed in the account's unit.
  const unitSystem = profile?.unitSystem ?? 'us';
  const weightUnit = bodyWeightUnit(unitSystem);
  // The goal and its pace (S25 SET-3). They were on Refine, under the fold,
  // while the Settings row that said "Goal: Lose fat" opened THIS screen —
  // which could not change it. No stored direction is a cut, as everywhere
  // else (`isMaintaining`).
  const [goal, setGoal] = useState<GoalDirection>(profile?.goalDirection ?? 'lose');
  const [pace, setPace] = useState<number>(() => paceFor(goal, profile?.targetPaceLbsPerWeek));
  /** A new goal brings its own pace: Maintain holds at 0, and Lose/Gain keep
   *  the pace already on screen (or the stored one, or their default). */
  function chooseGoal(next: GoalDirection) {
    haptics.tap();
    setGoal(next);
    setPace((p) => paceFor(next, p > 0 ? p : profile?.targetPaceLbsPerWeek));
  }
  const hasGoalWeight = goal === 'lose' || goal === 'gain';
  const [goalWeight, setGoalWeight] = useState(() => {
    const g = profile?.targetWeightLbs ?? profile?.goalWeightLbs;
    return g != null ? String(toDisplayWeight(g, unitSystem)) : '';
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Discard guard (A31): back, swipe-back and the header's back all ask before
  // dropping an edit. A successful save sets `saved` first, so its own
  // `router.back()` goes straight through.
  const [initial] = useState<TargetsForm>(() => ({ mode, kcal, protein, goalWeight, goal, pace }));
  const saved = useRef(false);
  // The beat between a save landing and the screen closing (S25 R3 delight):
  // the Save button becomes a tick and "Targets saved." Cleared on unmount, so
  // a swipe back during the beat does not pop a second screen.
  const [justSaved, setJustSaved] = useState(false);
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (leaveTimer.current) clearTimeout(leaveTimer.current);
    },
    [],
  );
  const navigation = useNavigation();
  const dirty = targetsDirty(initial, { mode, kcal, protein, goalWeight, goal, pace });
  usePreventRemove(dirty, ({ data }) => {
    if (saved.current) {
      navigation.dispatch(data.action);
      return;
    }
    confirm({
      title: t('train.discardChangesTitle'),
      confirmText: t('entry.discard'),
      cancelText: t('entry.keepEditing'),
      destructive: true,
      onConfirm: () => navigation.dispatch(data.action),
    });
  });

  // The measured maintenance, when there IS one. `useDailyTargets` runs the
  // full chain, so this is the same estimate Trends shows — not a second
  // opinion computed here.
  const measured = useMemo(() => {
    const tdee = computed?.tdee;
    if (!tdee || tdee.source !== 'measured' || !tdee.reliable) return null;
    return Math.round(tdee.trueTdee);
  }, [computed]);
  // Measured but not yet reliable: the state Today's hero calls "Still
  // settling — 40 of 79 days logged" and Trends labels MEASURED. This line
  // said "Not enough data to measure your maintenance yet" there, contradicting
  // both (S21 simulator QA). Read through the same `maintenanceView` Today
  // reads, so the three screens cannot disagree about which state it is.
  const settling = useMemo(
    () => (computed && measured == null ? maintenanceView(computed.tdee, 0) : null),
    [computed, measured],
  );
  // No measured estimate because the complete-day rule left the account short
  // of 14 complete days (2026-10-24) — said in the words Today and Trends use.
  const incomplete =
    computed && computed.tdee.source !== 'measured' ? (computed.tdee.notEnoughCompleteDays ?? null) : null;
  // Where the automatic protein number comes from (S25 r17 DT-1): Calories
  // said, Protein did not. Core's rule — g per kg of the newest weight, the
  // account's own g/kg or the 1.6 default, rounded to 5 g — and said only when
  // that rule IS the number shown (no floor lifted it, no saved number).
  const proteinBasis =
    computed?.proteinBasis ??
    (computed?.currentWeight && !(profile?.manualProteinTarget && profile.manualProteinTarget > 0)
      ? { weightLb: computed.currentWeight, perKg: DEFAULT_PROTEIN_G_PER_KG }
      : null);
  const proteinBasisLine =
    computed && proteinBasis && computeProtein(proteinBasis.weightLb, proteinBasis.perKg) === computed.proteinTarget
      ? unitSystem === 'metric'
        ? // One short rule (S25 r20 DT-7): the weight and the rounding made
          // it the fourth sentence above the fold.
          t('targets.proteinBasisKg', { perKg: formatNumber(proteinBasis.perKg, locale) })
        : t('targets.proteinBasisLb', {
            perLb: formatNumber(Math.round((proteinBasis.perKg / 2.20462) * 100) / 100, locale),
          })
      : null;

  const kcalNum = numOrNull(kcal);
  const proteinNum = numOrNull(protein);
  const kcalCheck = validateCalorieTarget(kcalNum, { profile, measuredTdee: measured });
  // Protein is OPTIONAL in custom mode — blank hands it back to the estimator,
  // so an empty box is not an error here.
  const proteinCheck = protein.trim() === '' ? null : validateProteinTarget(proteinNum);
  // The user's own protein floor (Settings), when they set one. `dailyTargets`
  // clamps protein UP to it, so a custom number under it would be stored and
  // then silently displayed as the floor — the override the calorie floor
  // check above already refuses (09-22 item f).
  const proteinFloorG = typeof profile?.proteinFloor === 'number' && profile.proteinFloor > 0 ? profile.proteinFloor : null;
  const belowProteinFloor =
    proteinCheck?.ok === true && proteinNum != null && proteinFloorG != null && proteinNum < proteinFloorG;

  // Checked only once it is edited: a stored goal the trend has since passed
  // must not lock Save on a screen opened to change something else.
  const goalWeightEdited = hasGoalWeight && goalWeight.trim() !== (initial.goalWeight ?? '').trim();
  // Written only when it moved: a save from this screen for the numbers must
  // not rewrite (and re-round) a pace nobody touched.
  const goalEdited = goal !== initial.goal || pace !== initial.pace;
  const goalWeightBlank = goalWeight.trim() === '';
  const goalWeightLb = parseWeightToLb(goalWeight, unitSystem);
  const weightBand = weightBoundsFor(unitSystem);
  const goalWeightTyped = numOrNull(goalWeight);
  const goalWeightInBand =
    goalWeightLb != null && goalWeightTyped != null && goalWeightTyped >= weightBand.min && goalWeightTyped <= weightBand.max;
  // The newest weigh-in the targets were computed from; with none, the
  // direction cannot be checked and is not.
  const currentLb = computed?.currentWeight ?? null;
  const goalWeightDir = goalWeightIssue(goal, currentLb, goalWeightLb);
  const goalWeightBad = goalWeightEdited && !goalWeightBlank && (!goalWeightInBand || goalWeightDir != null);

  const custom = mode === 'custom';
  // Nothing to save until something moved (S25 r13 SET-6): an enabled Save on
  // an untouched screen read as "these are not saved yet".
  const canSave = dirty && (!custom || (kcalCheck.ok && (proteinCheck?.ok ?? true) && !belowProteinFloor)) && !goalWeightBad;
  // A tap on the faint Save says why (S25 r20 DT-6), as the food forms'
  // header Save does (`SheetHeader` onDisabledPress): nothing changed yet, or
  // a number marked in red to fix. Shown only after that tap (SHEET-2).
  // The reason the faint tap was answered with: the bar shows only while it
  // still holds, so the first edit clears "Change something to save." (S25
  // r22 FORM-2: it stayed under the header after the user had started).
  const [askedFor, setAskedFor] = useState<I18nKey | null>(null);
  const saveReason: I18nKey = !dirty ? 'entry.saveHintNoChange' : 'targets.saveHintFix';
  const saveFaint = !canSave && !busy && !justSaved;
  function onFaintSave() {
    haptics.tap();
    setAskedFor(saveReason);
    announce(t(saveReason));
  }

  function pickMode(next: TargetMode) {
    haptics.tap();
    setMode(next);
    // Switching to Custom with nothing stored starts from what they are on
    // today, so the first thing they see is their real number rather than an
    // empty field to guess into.
    if (next === 'custom' && kcal.trim() === '' && computed) {
      setKcal(String(computed.calorieTarget));
    }
  }

  async function onSave() {
    if (busy || !user || !canSave) return;
    setError(null);
    setBusy(true);
    // A promise chain, not `try/catch/finally`: the React Compiler skips any
    // component holding a `finally` (and any conditional inside a `try`), so
    // the statement form left this whole screen unmemoized. Same order —
    // success path, else the error, then `busy` cleared either way.
    await saveTargetMode(user.uid, mode, {
      // Automatic: the MODE alone changes. The stored numbers are left exactly
      // where they are, which is what makes this switch reversible without
      // retyping anything.
      ...(custom ? { calories: kcalNum, protein: protein.trim() === '' ? null : proteinNum } : {}),
      // Written only when edited; blank clears it.
      ...(goalWeightEdited ? { goalWeightLb: goalWeightBlank ? null : goalWeightLb } : {}),
      // Maintain clears the goal weight in the same write (`saveTargetMode`).
      ...(goalEdited ? { goalDirection: goal, paceLbsPerWeek: pace } : {}),
    })
      .then(() => {
        haptics.success();
        saved.current = true;
        setJustSaved(true);
        announce(t('targets.saved'));
        // Back to whoever opened this — Settings, since S21-1 made this a root
        // stack route (as a hidden tab, back went to Today). A cold open has
        // nothing beneath it. After the tick has been seen (`SAVED_BEAT_MS`).
        leaveTimer.current = setTimeout(() => {
          if (router.canGoBack()) router.back();
          else router.replace('/settings');
        }, SAVED_BEAT_MS);
      })
      .catch(() => setError(t('targets.saveErr')))
      .finally(() => {
        // ALWAYS, not just on the error path. Clearing `busy` only in `catch`
        // relies on `router.back()` unmounting this screen, and when it does not
        // the button is left spinning and `disabled` forever — every later tap
        // silently ignored, with the save never re-issued. Seen on the LG VS988
        // on 2026-08-21: the mode toggle moved to Automatic, the button showed a
        // spinner, and Firestore still read `custom` because no write was ever
        // sent. `setBusy` on an unmounted component is a no-op in React 19, so
        // the unmount case costs nothing.
        setBusy(false);
      });
  }

  const kcalMsg = custom ? issueText(kcalCheck.issue, t, locale) : null;
  const kcalBlocking = custom && !kcalCheck.ok;
  const proteinBad = custom && proteinCheck != null && (!proteinCheck.ok || belowProteinFloor);

  // Save sits in the header's right slot (S25 r21 FORM-1 / SAVE-1, owner
  // pick): the footer Save here, header Saves on every sheet. Faint until
  // something changed, a faint tap says why; the tick and "Saved" for the
  // beat before the screen closes.
  useHeaderSave({
    label: t('common.save'),
    accessibilityLabel: t('targets.save'),
    onPress: () => void onSave(),
    disabled: !canSave,
    onDisabledPress: onFaintSave,
    accessibilityHint: t(saveReason),
    busy,
    savedLabel: justSaved ? t('settings.savedCue') : undefined,
    testID: 'targets-save',
  });

  // The header — title, back button, swipe-back — is the shared native one
  // from the root layout (S21-9).
  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      {/* `automaticOffset`: under a native header the view no longer starts
          at the top of the screen, and the library measures where it is. */}
      <KeyboardAvoidingView behavior="padding" automaticOffset style={styles.fill}>
        {/* Why the header's faint Save did nothing (S25 r20 DT-6), under the
            header it was tapped in, so it is seen at any scroll position. */}
        {saveFaint && askedFor === saveReason ? (
          <Text style={styles.saveReason} accessibilityLiveRegion="polite" testID="targets-save-reason">
            {t(saveReason)}
          </Text>
        ) : null}
        {/* A scroll is moving on (S25 r23 FORM-2b): "Change something to
            save." stayed under the header while the user looked further
            down for something to change. The next faint tap says it again. */}
        <DetailScrollView
          contentContainerStyle={styles.body}
          keyboardShouldPersistTaps="handled"
          onScrollBeginDrag={() => setAskedFor(null)}
          testID="targets-scroll"
        >
          {/* The goal leads (S25 SET-3): it is what the numbers below follow. */}
          <GoalPaceFields
            goal={goal}
            pace={pace}
            onGoal={chooseGoal}
            onPace={setPace}
            unitSystem={unitSystem}
            tdee={computed?.tdee ?? null}
            profile={profile}
            actualLbPerWeek={view.loaded ? (view.pace?.lbPerWeek ?? null) : null}
            paceLocked={mode === 'custom'}
            planKcal={plan ? (plan.guide ?? plan.kcalMax) : null}
            planUntil={plan?.until ?? null}
          />

          {/* The Settings choice control (r6 SET-1): the same segmented control as
              Units and Theme, so one kind of choice has one look on every
              Settings page; its drawn fallback is the teal outline + check.
              Under a visible label (S25 r20 DT-7): the bare switch did not say
              what it set. The caption under it says it covers both numbers. */}
          <View style={styles.field}>
          <Text style={styles.label} accessibilityRole="header" testID="targets-mode-label">{t('targets.modeLabel')}</Text>
          <ChoiceRow
            label={t('targets.modeLabel')}
            options={MODES.map((m) => ({
              key: m,
              label: t(m === 'auto' ? 'targets.modeAuto' : 'targets.modeCustom'),
              testID: `targets-mode-${m}`,
            }))}
            value={mode}
            onPick={pickMode}
            stacked={stacked}
          />
          {/* A caption under the segment, not a paragraph (S25 r18 DT-4): four
              explanations stood between the screen's top and its first number. */}
          <Text style={styles.note} testID="targets-mode-body">{t(custom ? 'targets.customBody' : 'targets.autoBody')}</Text>
          </View>

          {plan ? (
            <View style={styles.field} testID="targets-plan">
              <Text style={styles.label} accessibilityRole="header">{t('targets.planLabel', { date: plan.until })}</Text>
              <Text style={styles.planValue} testID="targets-plan-figures">
                {t(plan.floor != null ? 'targets.planFiguresFloor' : 'targets.planFigures', {
                  range: planRangeText(plan, locale),
                  protein: formatNumber(plan.protein, locale),
                  floor: plan.floor != null ? formatNumber(plan.floor, locale) : '',
                })}
              </Text>
              <Text style={styles.note}>{t('targets.planUsualBelow', { date: plan.until })}</Text>
            </View>
          ) : null}

          <View style={styles.field}>
            <Text style={styles.label} accessibilityRole="header">{t('targets.calories')}</Text>
            {custom ? (
              <View style={styles.unitInput}>
                <TextInput
                  style={[styles.input, kcalBlocking && styles.inputBad]}
                  keyboardType="number-pad"
                  value={kcal}
                  onChangeText={setKcal}
                  placeholder="2000"
                  placeholderTextColor={colors.faint}
                  accessibilityLabel={t('targets.calories')}
                  testID="targets-kcal"
                />
                <Text style={styles.unit}>{t('targets.caloriesUnit')}</Text>
              </View>
            ) : (
              <Text style={styles.autoValue} testID="targets-kcal-auto">
                {computed ? `${formatNumber(computed.calorieTarget, locale)} ${t('targets.caloriesUnit')}` : '—'}
              </Text>
            )}
            {custom && computed ? (
              <Text style={styles.note} testID="targets-kcal-suggestion">
                {t('targets.suggestedCalories', { n: formatNumber(computed.calorieSuggestion, locale) })}
              </Text>
            ) : null}
            {kcalMsg ? (
              <Text
                style={[styles.note, kcalBlocking && styles.noteBad]}
                accessibilityRole={kcalBlocking ? 'alert' : undefined}
                accessibilityLiveRegion="polite"
                testID="targets-kcal-note"
              >
                {kcalMsg}
              </Text>
            ) : null}
            {/* The floor is set in Settings → Safety floors, so the error that
                names it offers the way there. Pushed, not popped back to, so
                the number typed here survives the trip. */}
            {custom && kcalCheck.issue?.kind === 'belowFloor' ? (
              <TouchableOpacity
                style={styles.textBtn}
                onPress={() => {
                  haptics.tap();
                  // The minimums live on Settings → Advanced since S25 SET-2.
                  router.push('/settings-advanced' as Href);
                }}
                accessibilityRole="button"
                testID="targets-open-floors"
              >
                <Text style={styles.textBtnText}>{t('targets.openSafetyFloors')}</Text>
              </TouchableOpacity>
            ) : null}
            {/* Shown in BOTH modes on purpose: in Custom it is the honest
                second opinion beside the user's own number, and in Automatic
                it explains where the number above came from. */}
            <Text style={styles.note} testID="targets-measured">
              {measured != null && computed
                ? // Today's status word too (S25 r14 SET-12): "Ignia estimates…"
                  // beside Today's "Measured · …" qualified one number two ways.
                  t('targets.measuredWithStatus', {
                    n: formatNumber(measured, locale),
                    status: maintenanceStatusSentence(computed.tdee, t),
                  })
                : settling
                  ? // The status phrase Today and Trends print (S25 r13 SET-3).
                    t('targets.measuredSettling', {
                      n: formatNumber(Math.round(settling.maintenance), locale),
                      status: maintenanceStatusSentence(settling, t),
                    })
                  : incomplete
                    ? t('today.maintenanceIncomplete', { n: incomplete.valid, needed: incomplete.needed })
                    : t('targets.measuredNotYet')}
            </Text>
          </View>

          <View style={styles.field}>
            <Text style={styles.label} accessibilityRole="header">{t('targets.protein')}</Text>
            {custom ? (
              <View style={styles.unitInput}>
                <TextInput
                  style={[styles.input, proteinBad && styles.inputBad]}
                  keyboardType="number-pad"
                  value={protein}
                  onChangeText={setProtein}
                  placeholder={computed ? String(computed.proteinSuggestion) : '150'}
                  placeholderTextColor={colors.faint}
                  accessibilityLabel={t('targets.protein')}
                  testID="targets-protein"
                />
                <Text style={styles.unit}>{t('targets.proteinUnit')}</Text>
              </View>
            ) : (
              <Text style={styles.autoValue} testID="targets-protein-auto">
                {computed ? `${computed.proteinTarget} ${t('targets.proteinUnit')}` : '—'}
              </Text>
            )}
            {!custom && proteinBasisLine ? (
              <Text style={styles.note} testID="targets-protein-basis">
                {proteinBasisLine}
              </Text>
            ) : null}
            {proteinBad ? (
              <Text style={[styles.note, styles.noteBad]} accessibilityRole="alert" accessibilityLiveRegion="polite" testID="targets-protein-note">
                {belowProteinFloor && proteinFloorG != null
                  ? t('targets.errBelowProteinFloor', { n: formatNumber(proteinFloorG, locale) })
                  : t('targets.errProteinRange', { min: TARGET_PROTEIN_MIN, max: TARGET_PROTEIN_MAX })}
              </Text>
            ) : null}
            {custom ? (
              // The per-field escape hatch, said in words rather than left to
              // be discovered: an empty box is a choice here, not a mistake.
              <Text style={styles.note}>{t('targets.autoProtein')}</Text>
            ) : null}
            {custom && computed ? (
              // What the automatic chain would set — a SUGGESTION beside the
              // user's own number, never applied to it (owner, 2026-10-08).
              <Text style={styles.note} testID="targets-protein-suggestion">
                {t('targets.suggestedProtein', { n: computed.proteinSuggestion })}
              </Text>
            ) : null}
          </View>

          {hasGoalWeight ? (
            <View style={styles.field}>
              <Text style={styles.label} accessibilityRole="header">{t('targets.goalWeight')}</Text>
              <View style={styles.unitInput}>
                <TextInput
                  style={[styles.input, goalWeightBad && styles.inputBad]}
                  keyboardType="decimal-pad"
                  value={goalWeight}
                  onChangeText={setGoalWeight}
                  placeholder="—"
                  placeholderTextColor={colors.faint}
                  accessibilityLabel={t('targets.goalWeight')}
                  testID="targets-goal-weight"
                />
                <Text style={styles.unit}>{weightUnit}</Text>
              </View>
              {goalWeightBad ? (
                <Text style={[styles.note, styles.noteBad]} accessibilityRole="alert" accessibilityLiveRegion="polite" testID="targets-goal-weight-note">
                  {!goalWeightInBand
                    ? t('onboarding.weightRange', { min: weightBand.min, max: weightBand.max, unit: weightUnit })
                    : t(goalWeightDir === 'notAbove' ? 'onboarding.goalWeightAbove' : 'onboarding.goalWeightBelow', {
                        w: `${toDisplayWeight(currentLb ?? 0, unitSystem)} ${weightUnit}`,
                      })}
                </Text>
              ) : (
                // What the field changes, said where it is set (S25 GAP-6).
                <Text style={styles.note}>
                  {t('onboarding.goalWeightOptional')} {t('targets.goalWeightNote')}
                </Text>
              )}
            </View>
          ) : null}

          {/* A73 (S25 SET-12): targets are where a health app says it is not
              a doctor — said here, where the number is set, not only in
              Settings' legal small print. */}
          <Text style={styles.note} testID="targets-doctor-note">{t('targets.doctorNote')}</Text>

          {error ? (
            <Text style={styles.error} accessibilityRole="alert" accessibilityLiveRegion="polite" testID="targets-error">
              {error}
            </Text>
          ) : null}
        </DetailScrollView>

      </KeyboardAvoidingView>
      {/* A root stack route over the tabs: the tab layout's host would draw
          the discard confirm beneath this screen (as in settings.tsx). */}
      <ConfirmHost />
    </SafeAreaView>
  );
}

const createStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.paper },
    fill: { flex: 1 },
    body: { ...contentColumn, paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: space.xl, gap: space.lg },
    subtitle: { fontSize: font.body, color: colors.muted },
    field: { gap: space.xs },
    label: { fontSize: font.small, color: colors.muted, fontWeight: '600' },
    unitInput: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
    input: {
      backgroundColor: colors.inputBg,
      borderWidth: 1,
      // A field's edge is a control boundary (WCAG 1.4.11, 3:1): `line` was
      // 1.26:1 (S21-6).
      borderColor: colors.lineStrong,
      borderRadius: radius.md,
      paddingHorizontal: space.lg,
      paddingVertical: space.md,
      fontSize: font.h3,
      color: colors.ink,
      flex: 1,
    },
    inputBad: { borderColor: colors.danger },
    unit: { fontSize: font.body, color: colors.muted },
    autoValue: { fontSize: font.h2, fontWeight: '800', color: colors.ink },
    planValue: { fontSize: font.h3, fontWeight: '700', color: colors.ink },
    note: { fontSize: font.small, color: colors.muted },
    noteBad: { color: colors.danger },
    textBtn: { minHeight: TARGET, justifyContent: 'center', alignSelf: 'flex-start' },
    textBtnText: { fontSize: font.small, color: colors.ink, fontWeight: '700', textDecorationLine: 'underline' },
    error: { color: colors.danger, fontSize: font.small },
    saveReason: {
      // A Text: contentColumn is a ViewStyle, so its keys are spelled out.
      width: '100%',
      maxWidth: CONTENT_MAX_WIDTH,
      alignSelf: 'center',
      fontSize: font.small,
      color: colors.muted,
      textAlign: 'center',
      paddingHorizontal: space.xl,
      paddingVertical: space.sm,
      borderBottomWidth: 1,
      borderBottomColor: colors.line,
    },
  });
