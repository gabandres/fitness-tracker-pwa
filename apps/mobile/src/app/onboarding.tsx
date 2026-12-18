import Ionicons from '@/components/Icon';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Keyboard, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeInLeft, FadeInRight, ReduceMotion } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  type ActivityLevel,
  type DailyLog,
  type GoalDirection,
  LOG_WINDOW_ROWS,
  MEASURED_MIN_DAYS,
  type OnboardingV2Submission,
  HEIGHT_IN_MAX,
  HEIGHT_IN_MIN,
  type Sex,
  type UnitSystem,
  WEIGHT_MAX_LB,
  WEIGHT_MIN_LB,
  bodyWeightUnit,
  computeProtein,
  dailyTargets,
  dayBoundaryOf,
  dayKeyAt,
  goalWeightIssue,
  isStorableWeight,
  profileAfterOnboarding,
  AGE_MAX,
  AGE_MIN,
  isAllowedAgeEntry,
  isPlausibleAge,
  isPlausibleHeightIn,
  measureUnit,
  onboardingPace,
  onboardingSeed,
  paceOffsetKcal,
  planWeeklyPaceLbs,
  parseMeasureToIn,
  parseWeightToLb,
  toDisplayMeasure,
  toDisplayWeight,
  validateCalorieTarget,
  validateProteinTarget,
  weightBoundsFor,
} from '@macrolog/core';
import { ConfirmHost, confirm } from '@/components/ConfirmSheet';
import { useDoneKeyProps, useNextKeyProps } from '@/components/KeyboardBar';
import { useAuth } from '@/lib/auth';
import { db } from '@/lib/firebase';
import { getAllDailyWeights, getLatestDailyWeight, getRecentLogs, saveOnboardingV2, setUnitSystem } from '@/lib/ledger';
import { writeDailyMetric } from '@/lib/ledger-ops';
import { useCalendarToday } from '@/hooks/useDayKey';
import { encodeEntryPrefill } from '@/lib/entry-prefill';
import { FEATURES } from '@/lib/features';
import { holdTour } from '@/lib/tour';
import { initTrackerPrefsForNewAccount } from '@/lib/tracker-prefs';
import { track } from '@/lib/analytics';
import { type I18nKey, useLocale, useT } from '@/i18n';
import { formatNumber } from '@/lib/date-format';
import * as haptics from '@/lib/haptics';
import { captureError } from '@/lib/sentry';
import { CountUpText, PressScale } from '@/lib/motion';
import { deviceUnitSystem, useUnitSystem } from '@/lib/use-unit-system';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { selectionStyles } from '@/components/settings/OptionChip';
import { font, motion, radius, space, STEP_TOP, TARGET, type } from '@/theme';

/** No 'welcome' step since 2026-10-06 (UX review S21 #11): `WelcomeIntro`
 *  already greets everyone in front of sign-in, so a second greeting here was
 *  a screen whose only job was the 16+ checkbox. That attestation now sits on
 *  the goal step — the first one a first run cannot skip. */
/** No 'reminders' step since 2026-11-19: it asked for notification permission
 *  before the app had done anything (0 of 43 users said yes). The ask moved to
 *  a card on Today after the first logged food. Plan → first log now. */
/** No 'goalWeight' step since 2026-11-21 (S24-4): it was optional, nothing in
 *  the plan reads it, and it stood between a new user and the first log. It is
 *  a field on Settings → Daily targets now. */
type StepId = 'goal' | 'weight' | 'body' | 'activity' | 'plan' | 'firstLog';
/** The beat between tapping a goal/activity row and the next step. */
const AUTO_ADVANCE_MS = 250;
const ORDER: StepId[] = ['goal', 'weight', 'body', 'activity', 'plan'];
/** Steps that get a progress dot. `firstLog` is the last one on a first run;
 *  a redo never reaches it, so it gets no dot there. */
const DOT_STEPS: StepId[] = ['goal', 'weight', 'body', 'activity', 'plan', 'firstLog'];

/** Same five buckets, same order, as Settings -> Refine targets. The labels are
 *  shared with that screen; the example lines are this screen's own. Each
 *  example follows the bucket's multiplier in `ACTIVITY_MULTIPLIERS`
 *  (packages/core/src/tdee.ts, the standard 1.2 / 1.375 / 1.55 / 1.725 / 1.9
 *  ladder): little exercise · 1–3 days a week · 3–5 days · hard 6–7 days ·
 *  hard training plus a physical job. */
const ACTIVITY: { value: ActivityLevel; labelKey: I18nKey; hintKey: I18nKey }[] = [
  { value: 'sedentary', labelKey: 'activity.sedentary', hintKey: 'onboarding.activitySedentaryHint' },
  { value: 'light', labelKey: 'activity.light', hintKey: 'onboarding.activityLightHint' },
  { value: 'moderate', labelKey: 'activity.moderate', hintKey: 'onboarding.activityModerateHint' },
  { value: 'active', labelKey: 'activity.active', hintKey: 'onboarding.activityActiveHint' },
  { value: 'very_active', labelKey: 'activity.very_active', hintKey: 'onboarding.activityVeryActiveHint' },
];

const GOALS: { key: GoalDirection; labelKey: I18nKey; hintKey: I18nKey; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'lose', labelKey: 'goal.lose', hintKey: 'goal.loseHint', icon: 'trending-down-outline' },
  { key: 'maintain', labelKey: 'goal.maintain', hintKey: 'goal.maintainHint', icon: 'swap-horizontal-outline' },
  { key: 'gain', labelKey: 'goal.gain', hintKey: 'goal.gainHint', icon: 'trending-up-outline' },
];

/** The first-log step's three doors (S25 FR-4). */
const FIRST_LOG_OPTIONS: { how: 'search' | 'scan' | 'write'; labelKey: I18nKey; icon: keyof typeof Ionicons.glyphMap }[] = [
  { how: 'search', labelKey: 'onboarding.firstLogSearch', icon: 'search-outline' },
  { how: 'scan', labelKey: 'onboarding.firstLogPhoto', icon: 'camera-outline' },
  { how: 'write', labelKey: 'onboarding.firstLogType', icon: 'create-outline' },
];

/** Refine-targets' parser, not `numOrUndef`: 0 is a legal number of INCHES,
 *  and `numOrUndef` rejects it. */
function intOrNull(s: string): number | null {
  const t = s.trim();
  if (t === '') return null;
  const n = Number(t);
  return Number.isInteger(n) && n >= 0 ? n : null;
}

function numOrUndef(s: string): number | undefined {
  // Comma accepted as the decimal point (pt-BR keyboards) — see EntrySheet.
  const t = s.trim().replace(',', '.');
  if (t === '') return undefined;
  const n = Number(t);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

// ── Pure glue, exported for `onboarding-input-bounds.test.ts` ───────────
// Expo Router only reads the default export of a route file; named exports
// are how the gating below gets pinned without rendering the whole wizard.

/** The age the app is for (Apple 5.1.4 / GDPR-K; the 16+ attestation). */
export const ATTEST_AGE = AGE_MIN;

/** The 16+ attestation (UX_AUDIT S18-9) gates the SAVE. Since S25 (FR-8) an
 *  age of 16 or more typed on the body step IS the attestation — asking
 *  "I'm 16 or older" and then "Age" was the same question twice — so the
 *  checkbox only appears, on the plan step, when no such age was given (the
 *  body step skipped). A redo from Settings is an existing user, so it is
 *  never re-asked and never shown. */
export function ageGateOpen(isRedo: boolean, ageConfirmed: boolean, age: number | null = null): boolean {
  return isRedo || ageConfirmed || ageAttestedByAge(age);
}

/** A typed, plausible age of {@link ATTEST_AGE} or more. */
export function ageAttestedByAge(age: number | null): boolean {
  return isPlausibleAge(age) && age >= ATTEST_AGE;
}

/** Height typed in the user's OWN unit → whole inches, or null when it is
 *  not a usable number. Metric is one `cm` field; US is feet + inches, where
 *  0 inches is a legal answer (`intOrNull`, not `numOrUndef`). Whole inches
 *  so a metric answer round-trips into the ft/in prefill cleanly — 175 cm is
 *  69 in, not 68.897637 in shown as "5 ft 8.897637 in". */
export function parseHeightInput(
  unitSystem: UnitSystem,
  input: { cm: string; feet: string; inches: string },
): number | null {
  if (unitSystem === 'metric') {
    const inches = parseMeasureToIn(input.cm, 'metric');
    return inches == null ? null : Math.round(inches);
  }
  const ft = intOrNull(input.feet);
  // A blank inches box beside a typed feet one is 0: someone exactly 5 ft tall
  // was stopped with a range they already met (UX r7, U-WALK-3-1).
  const inch = input.inches.trim() === '' ? 0 : intOrNull(input.inches);
  // 0–11 only: "5 ft 14 in" is not a height anyone means, and folding it into
  // 74 in silently saved a number the user never typed (audit 2026-10-15).
  // `inchesOutOfRange` lets the screens say why it was refused.
  return ft != null && inch != null && !inchesOutOfRange(input.inches) ? ft * 12 + inch : null;
}

/**
 * A US height still being typed: the box left blank could bring it into the
 * band ("3" ft needs 4 in or more; inches typed first need their feet). The
 * screens ask for it instead of calling it out of range.
 */
export function heightUnfinished(unitSystem: UnitSystem, input: { feet: string; inches: string }): boolean {
  if (unitSystem === 'metric' || inchesOutOfRange(input.inches)) return false;
  const ft = intOrNull(input.feet);
  if (input.feet.trim() === '') return intOrNull(input.inches) != null;
  return input.inches.trim() === '' && ft != null && !isPlausibleHeightIn(ft * 12) && isPlausibleHeightIn(ft * 12 + 11);
}

/** The inches box holds a whole number above 11 — refused by
 *  `parseHeightInput`, and worth its own message: the generic height band
 *  ("between 3 ft 4 in and 8 ft 0 in") reads as wrong to someone who typed
 *  5 ft 14 in, which is inside it. */
export function inchesOutOfRange(inches: string): boolean {
  const inch = intOrNull(inches);
  return inch != null && inch > 11;
}

/** `HEIGHT_IN_MIN..MAX` said in the user's unit: `102–243 cm`, or
 *  `3 ft 4 in – 8 ft 0 in`. A US user told "between 40 and 96" has been
 *  handed inches with no label. */
export function heightBandFor(
  unitSystem: UnitSystem,
  units: { ft: string; in: string },
): { min: string; max: string } {
  if (unitSystem === 'metric') {
    return {
      min: `${Math.ceil(toDisplayMeasure(HEIGHT_IN_MIN, 'metric'))} cm`,
      max: `${Math.floor(toDisplayMeasure(HEIGHT_IN_MAX, 'metric'))} cm`,
    };
  }
  const say = (total: number) => `${Math.floor(total / 12)} ${units.ft} ${total % 12} ${units.in}`;
  return { min: say(HEIGHT_IN_MIN), max: say(HEIGHT_IN_MAX) };
}

/** A parsed weight is only advanceable inside the plausible band that
 *  `firestore.rules` and `weightBoundsFor` share (UX_AUDIT S18-11) — "1800"
 *  used to build a plan for an 1,800 lb person and die at the rules two
 *  steps later, with the error blaming the connection. */
/** The footer's keyboard offset (S25 FR-2) — see the note at the
 *  KeyboardAvoidingView below: none on iOS, the measured `-inset` on Android. */
export function keyboardOffsetFor(os: string, insetBottom: number): number {
  return os === 'ios' ? 0 : -insetBottom;
}

export function weightInBand(weightLbs: number | null | undefined): weightLbs is number {
  return weightLbs != null && weightLbs >= WEIGHT_MIN_LB && weightLbs <= WEIGHT_MAX_LB;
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
export default function Onboarding() {
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createStyles);
  // A chosen option is the teal outline + check (S25 r6 SET-1): solid ink is
  // the Continue button's, and only its.
  const sel = useThemedStyles(selectionStyles);
  const { colors } = useTheme();
  const { user, profile, signOut } = useAuth();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  // A completed profile only reaches this screen via Settings → "Redo setup":
  // it returns to Settings when done.
  //
  // LATCHED at mount, not derived. The first run's own save flips
  // `profileCompleted`, and a derived flag turned the rest of that run into a
  // redo: a failed age stamp after a good save was never retried (the stamp is
  // first-run only), `onboarding_complete` never fired, the first log
  // was skipped, and the sign-out control became the redo's Cancel
  // X (audit 2026-10-15). Whether this run is a redo is decided by how it
  // STARTED; the gate only ever opens a first run on a confirmed profile, so
  // the value at mount is the right one.
  const [isRedo] = useState(() => !!profile?.profileCompleted);
  // The unit the profile reads in today (`undefined` → 'us', see the hook).
  const storedUnit = useUnitSystem();
  // The unit THIS run asks in. A redo, or a profile that already carries an
  // explicit choice, keeps exactly what it had. A NEW user with nothing stored
  // gets the phone's region (UX review S21 #3): `useUnitSystem`'s 'us'
  // fallback asked every pt-BR user their weight in pounds. The weight and
  // body steps carry a toggle, and the choice is written on save.
  const [unitSystem, setUnitChoice] = useState<UnitSystem>(() =>
    isRedo || profile?.unitSystem ? storedUnit : deviceUnitSystem(),
  );
  const weightUnit = bodyWeightUnit(unitSystem);

  const [step, setStep] = useState<StepId>('goal');
  /** The pending auto-advance of a single-choice step (`chooseAndAdvance`). */
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (advanceTimer.current) clearTimeout(advanceTimer.current);
  }, []);
  const [dir, setDir] = useState<1 | -1>(1);

  // ── Funnel instrumentation (`@macrolog/core/usage-events`) ───────────
  // Half of the first fortnight's signups never fired `onboarding_complete`
  // and nothing could say where they stopped. Three markers carve the run:
  // start (also counts federated arrivals, which `signup` deliberately does
  // not — see auth.tsx), reaching the body step (the sex/height/age asks),
  // and reaching the plan. First arrival per run only, so Back/forward
  // passes cannot double-count; a redo via Settings → Redo setup is not a
  // funnel entry and counts nothing.
  const trackedSteps = useRef<Set<StepId>>(new Set());
  useEffect(() => {
    if (isRedo || trackedSteps.current.has(step)) return;
    trackedSteps.current.add(step);
    if (step === 'goal') track('onboarding_start');
    else if (step === 'body') track('onboarding_step_body');
    else if (step === 'plan') track('onboarding_step_plan');
  }, [step, isRedo]);
  const [weight, setWeight] = useState('');
  // ── The weight a redo already knows (2026-10-15) ──
  // A redo asked for the current weight with an empty box, then threw the
  // answer away — it only fed the plan's numbers. Now the box starts at the
  // latest weigh-in, and a number the user CHANGES is saved as today's
  // weigh-in on Save. An untouched prefill is never written: it is an old
  // reading, and filing it under today would put a fake point in the trend.
  const [latestLb, setLatestLb] = useState<number | null>(null);
  const [weightTouched, setWeightTouched] = useState(false);
  // The same inputs Today's target is computed from, read ONCE for the plan
  // preview below. A redo only: a first run has no history to preview.
  const [history, setHistory] = useState<{ logs: DailyLog[]; weights: Record<string, number> } | null>(null);
  const uid = user?.uid;
  useEffect(() => {
    if (!uid || !isRedo) return;
    let alive = true;
    getLatestDailyWeight(uid)
      .then((lb) => {
        if (!alive || lb == null) return;
        setLatestLb(lb);
        setWeight((typed) => (typed.trim() === '' ? String(toDisplayWeight(lb, unitSystem)) : typed));
      })
      .catch((e: unknown) => captureError(e, { where: 'onboarding.latestWeight' }));
    Promise.all([getRecentLogs(uid, LOG_WINDOW_ROWS), getAllDailyWeights(uid)])
      .then(([logs, weights]) => {
        if (alive) setHistory({ logs, weights });
      })
      .catch((e: unknown) => captureError(e, { where: 'onboarding.history' }));
    return () => {
      alive = false;
    };
  }, [uid, isRedo, unitSystem]);
  function typeWeight(v: string) {
    setWeightTouched(true);
    setWeight(v);
  }
  const [goal, setGoal] = useState<GoalDirection | null>(profile?.goalDirection ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // ── The four Mifflin-St Jeor inputs (UX_AUDIT F1/F2) ─────────────────
  // Prefilled from the profile so a redo, or anyone who already visited
  // Settings → Refine targets, is not asked twice. Same fields, same bands and
  // the same five buckets as that screen — the bands come from
  // `@macrolog/core/profile-bounds` precisely so the two cannot drift apart or
  // from `firestore.rules`.
  const [sex, setSex] = useState<Sex | null>(profile?.sex ?? null);
  const [feet, setFeet] = useState(profile?.heightIn ? String(Math.floor(profile.heightIn / 12)) : '');
  const [inches, setInches] = useState(profile?.heightIn ? String(profile.heightIn % 12) : '');
  // The metric answer to the same question (UX_AUDIT S18-8): one `cm` field.
  // A metric user typing 175 into a `maxLength={1}` feet box got "1".
  const [heightCm, setHeightCm] = useState(
    profile?.heightIn ? String(Math.round(toDisplayMeasure(profile.heightIn, 'metric'))) : '',
  );
  const [age, setAge] = useState(profile?.age != null ? String(profile.age) : '');
  const [activity, setActivity] = useState<ActivityLevel | null>(profile?.activityLevel ?? null);
  // Set by the "Skip" link on either of the two new steps. It hides them from
  // navigation and from the dots; it does NOT discard the values, because a
  // redo arrives with them prefilled and skipping past an answer you already
  // gave should not un-answer it.
  const [skippedBody, setSkippedBody] = useState(false);
  // The 16+ attestation (S18-9). §S13 marked it done, but that was the retired
  // web wizard: mobile never wrote `ageConfirmedAt`. Required on the goal
  // step because it is the one a first run cannot skip; `ageGateOpen`.
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  // How we got this (FR-3): the basis, floor and protein lines, folded.
  const [howOpen, setHowOpen] = useState(false);
  // Return-key chain through the body step's fields (FR-2).
  const nextKey = useNextKeyProps();
  const doneKey = useDoneKeyProps();
  const inchesRef = useRef<TextInput>(null);
  const ageRef = useRef<TextInput>(null);

  const metric = unitSystem === 'metric';
  const heightIn = parseHeightInput(unitSystem, { cm: heightCm, feet, inches });
  const heightTyped = metric ? heightCm.trim() !== '' : feet.trim() !== '' || inches.trim() !== '';
  const heightPending = heightUnfinished(unitSystem, { feet, inches });
  const ageNum = intOrNull(age);
  const heightValid = isPlausibleHeightIn(heightIn);
  // First run: the age is also the 16+ attestation (FR-8), so an age under 16
  // cannot advance. A redo keeps the age the account already stores, whatever
  // it is, and takes only 16+ for a new one (`firestore.rules` does the same).
  const ageValid = isAllowedAgeEntry(ageNum, isRedo ? profile?.age : null);
  const ageTyped = age.trim() !== '';
  const ageIssue: 'under' | 'range' | null = !ageTyped
    ? null
    : !isRedo && ageNum != null && ageNum < ATTEST_AGE
      ? 'under'
      : !ageValid
        ? 'range'
        : null;
  const bodyComplete = sex != null && heightValid && ageValid;

  // Typed in the user's own unit, stored in pounds. Typing `68` on a metric
  // profile used to build a plan for a 68 lb person (UX_AUDIT F3).
  const weightLbs = parseWeightToLb(weight, unitSystem) ?? undefined;
  const weightOk = weightInBand(weightLbs);
  // The goal weight is not asked here (Settings → Daily targets). A redo
  // carries the stored one through, because the save clears it when the
  // submission has none — unless the new goal no longer fits it: "maintain"
  // has no goal weight, and a goal on the wrong side of the weight is stale.
  const storedGoalLb = profile?.targetWeightLbs ?? profile?.goalWeightLbs ?? null;
  const keptGoalLb =
    storedGoalLb != null && goal !== 'maintain' && goalWeightIssue(goal, weightLbs, storedGoalLb) == null
      ? storedGoalLb
      : undefined;
  const weightBand = weightBoundsFor(unitSystem);
  // Onboarding has no pace control, so the pace is derived: 1 lb/wk for a cut
  // unless the user already dialled one in Refine, 0 otherwise. See
  // `onboardingPace` for why "gain" persists 0 rather than a surplus.
  const pace = onboardingPace(goal ?? 'maintain', profile?.targetPaceLbsPerWeek);
  // **The fix.** Mifflin-St Jeor when the four answers are in hand, weight ×
  // constant when they are not. The old call was `computeKcal(weightLbs, goal)`
  // unconditionally, which is sex-blind and over-fed women by up to 27%.
  const seed =
    weightLbs && goal
      ? onboardingSeed({
          weightLbs,
          goal,
          sex,
          heightIn,
          age: ageNum,
          activityLevel: activity,
          paceLbsPerWeek: pace,
          calorieFloor: profile?.calorieFloor,
        })
      : null;
  const suggestedKcal = seed?.kcal ?? null;
  const suggestedProtein = weightLbs ? computeProtein(weightLbs) : null;

  // The plan step USED to be read-only, and that is the whole of a real user's
  // second complaint: the app computed a calorie goal for him and offered
  // nowhere to put the number he wanted (UX_AUDIT, Abdiel Medina, 2026-08-21).
  // Tapping either number opens it for editing; an edited number is what makes
  // the save `targetMode: 'custom'` rather than 'auto', so accepting the
  // suggestion still behaves exactly as it did.
  const [editing, setEditing] = useState<'kcal' | 'protein' | null>(null);
  const [kcalDraft, setKcalDraft] = useState<string | null>(null);
  const [proteinDraft, setProteinDraft] = useState<string | null>(null);
  // What each number read when its editor opened. A number tapped open and
  // left as it was is not an edit — it used to be, and it flipped the save to
  // custom on a tap.
  const [kcalBase, setKcalBase] = useState<number | null>(null);
  const [proteinBase, setProteinBase] = useState<number | null>(null);
  const kcalTyped = kcalDraft != null ? (numOrUndef(kcalDraft) ?? null) : null;
  const proteinTyped = proteinDraft != null ? (numOrUndef(proteinDraft) ?? null) : null;
  const kcalEdited = kcalDraft != null && kcalTyped !== kcalBase;
  const proteinEdited = proteinDraft != null && proteinTyped !== proteinBase;
  const edited = kcalEdited || proteinEdited;

  // Today's weigh-in, when Save will write one: a first run's answer, or a
  // redo whose prefilled weight the user changed.
  const writesWeighIn =
    weightLbs != null &&
    isStorableWeight(weightLbs) &&
    (latestLb == null || (weightTouched && Math.abs(weightLbs - latestLb) >= 0.05));

  // ONE submission, for the preview and for the save, so the two cannot
  // disagree. Values for a number the user did not change are the seed; a
  // redo never writes those (`toOnboardingV2Patch`), a first run does.
  const submission: OnboardingV2Submission | null =
    weightLbs != null && goal
      ? {
          weightLbs,
          goalDirection: goal,
          targetWeightLbs: keptGoalLb,
          manualCaloriesTarget: (kcalEdited ? kcalTyped : suggestedKcal) ?? 0,
          manualProteinTarget: (proteinEdited ? proteinTyped : suggestedProtein) ?? 0,
          // The Mifflin-St Jeor set. Passed unconditionally — `toOnboardingV2Patch`
          // is the one place that decides whether a complete set was collected.
          // Undefined means "skipped or half-answered", and none of the five is
          // then written.
          sex: sex ?? undefined,
          heightIn: heightIn ?? undefined,
          age: ageNum ?? undefined,
          activityLevel: activity ?? undefined,
          targetPaceLbsPerWeek: pace,
          targetMode: edited ? 'custom' : 'auto',
          isRedo,
          edited: { kcal: kcalEdited, protein: proteinEdited },
          previousTargetMode: profile?.targetMode,
        }
      : null;

  // ── What Save will actually do (2026-10-15) ──
  // A redo's plan step showed the onboarding seed — 2,110 kcal / 110 g on the
  // owner's account — while the save kept a measured target of 1,850 and a
  // custom 140 g. It now shows the target chain run over the profile AS IT
  // WILL BE (`profileAfterOnboarding`, the same patch the save writes) and
  // this user's own history, with the weigh-in Save is about to file.
  const calendarToday = useCalendarToday();
  const boundary = useMemo(() => dayBoundaryOf(profile), [profile]);
  const weighInKey = dayKeyAt(calendarToday, boundary);
  // Until the history read lands there is no preview, and the plan shows the
  // seed as it always did — never a preview built on no data, which would
  // read as a seed-mode 1,800.
  const previewProfile =
    isRedo && step === 'plan' && profile && submission && history ? profileAfterOnboarding(profile, submission) : null;
  const preview =
    previewProfile && history
      ? dailyTargets(
          previewProfile,
          history.logs,
          writesWeighIn && weightLbs != null ? { ...history.weights, [weighInKey]: weightLbs } : history.weights,
          calendarToday,
        )
      : null;

  const kcal = kcalDraft != null ? kcalTyped : (preview?.calorieTarget ?? suggestedKcal);
  const protein = proteinDraft != null ? proteinTyped : (preview?.proteinTarget ?? suggestedProtein);
  // BOTH numbers are validated. Protein used to be unchecked here on the
  // reasoning that "the estimator's own clamp catches anything wild on the way
  // out" — it does not, because the clamp is server-side: `firestore.rules`
  // rejects a protein target >= 1000, `onFinish` then mapped permission-denied
  // to "verify your email first" (until 2026-11-19), and a verified user on the last step of
  // onboarding was told to go and check their inbox with no way forward.
  // Clearing the field was the other half: protein went null, `canAdvance`
  // still read true because only kcal was checked, and the CTA rendered fully
  // enabled over an `onFinish` that returned silently. Found 2026-09-22.
  const kcalCheck = validateCalorieTarget(kcal, { profile });
  const proteinCheck = validateProteinTarget(protein);

  function openEditor(which: 'kcal' | 'protein') {
    haptics.tap();
    setEditing(which);
    // Start from the number on screen — on a redo that is the preview, not
    // the seed.
    if (which === 'kcal' && kcalDraft == null) {
      setKcalBase(kcal);
      setKcalDraft(String(kcal ?? ''));
    }
    if (which === 'protein' && proteinDraft == null) {
      setProteinBase(protein);
      setProteinDraft(String(protein ?? ''));
    }
  }

  // The basis line for a redo, read off the preview: whose number it is, and
  // what it was built from.
  const redoBasis: string | null = !preview
    ? null
    : preview.calorieSource === 'user' && !kcalEdited
      ? t('onboarding.planBasisOwn')
      : preview.calorieSource === 'auto' && preview.tdee.source === 'measured'
        ? t('onboarding.planBasisMeasured', { n: formatNumber(preview.tdee.trueTdee, locale) })
        : preview.calorieSource === 'auto' && preview.tdee.source === 'formula'
          ? t('onboarding.planBasis', { n: formatNumber(preview.tdee.trueTdee, locale) })
          : null;
  // An automatic target the floor is holding up: maintenance minus the pace
  // lands under it.
  const redoFloor =
    preview != null &&
    preview.calorieSource === 'auto' &&
    preview.tdee.source !== 'seed' &&
    Math.round(preview.tdee.trueTdee - paceOffsetKcal(pace, goal ?? undefined)) < preview.calorieTarget;

  // ── The plan in three lines (S25 FR-3) ──
  // Targets (the panel), the weekly pace those targets give, and what happens
  // next. Basis, floor and the protein reason fold under "How we got this".
  const ownNumbers = edited || (isRedo && preview?.calorieSource === 'user' && !kcalEdited);
  const measuredBasis = isRedo && preview?.calorieSource === 'auto' && preview.tdee.source === 'measured';
  const planNext = ownNumbers
    ? t('onboarding.planBasisOwn')
    : measuredBasis && redoBasis != null
      ? redoBasis
      : t('onboarding.planLearn', { n: MEASURED_MIN_DAYS });
  const planBasisLine =
    measuredBasis || (isRedo && preview?.calorieSource === 'user' && !kcalEdited)
      ? null
      : isRedo && redoBasis != null
        ? redoBasis
        : seed?.basis === 'formula' && seed.maintenance != null
          ? t('onboarding.planBasis', { n: formatNumber(seed.maintenance, locale) })
          : t('onboarding.planBasisRough');
  const planFloorShown = isRedo ? redoFloor && !kcalEdited : !!seed?.floorBinding && !edited;
  const paceLbs = goal
    ? planWeeklyPaceLbs({
        goal,
        kcal,
        maintenance: preview ? preview.tdee.trueTdee : (seed?.maintenance ?? null),
        nominalPaceLbsPerWeek: pace,
      })
    : 0;
  // Said in the user's unit, to one decimal; anything that rounds to 0.0 is
  // "steady" rather than "losing 0.0".
  const paceShown = Math.round(Math.abs(metric ? paceLbs * 0.45359237 : paceLbs) * 10) / 10;
  const paceLine =
    paceShown === 0
      ? t('onboarding.planPaceSteady')
      : t(paceLbs < 0 ? 'onboarding.planPaceLose' : 'onboarding.planPaceGain', {
          n: formatNumber(paceShown, locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
          unit: weightUnit,
        });

  /** Steps navigation and the dots both walk straight past. */
  function isSkipped(s: StepId): boolean {
    if (s === 'body' || s === 'activity') return skippedBody;
    return false;
  }
  // A loop rather than the single `if` this replaced: two skippable steps sit
  // next to each other now, and "maintain" plus a skipped body is three in a
  // row. One conditional bump would land on the middle of them.
  function neighbor(from: StepId, delta: 1 | -1): StepId {
    let idx = ORDER.indexOf(from) + delta;
    while (ORDER[idx] && isSkipped(ORDER[idx])) idx += delta;
    return ORDER[idx] ?? from;
  }

  const canAdvance =
    (step === 'goal' && goal != null) ||
    (step === 'weight' && weightOk) ||
    (step === 'body' && bodyComplete) ||
    (step === 'activity' && activity != null) ||
    // A typed calorie number has to clear the floor before it can be saved —
    // otherwise `dailyTargets` clamps it on the way out and hands the user a
    // number they did not choose, which is the exact defect being fixed.
    (step === 'plan' &&
      ageGateOpen(isRedo, ageConfirmed, ageNum) &&
      (!kcalEdited || kcalCheck.ok) &&
      (!proteinEdited || proteinCheck.ok)) ||
    step === 'firstLog';

  /** Why Continue is greyed (S25 FR-1), or null when it is not — or when an
   *  error on screen already says why (a band, a bad height, a refused
   *  target): one reason, said once. */
  function blockedReason(): string | null {
    if (canAdvance || busy) return null;
    if (step === 'goal') return t('onboarding.needGoal');
    if (step === 'weight') return weight.trim() === '' ? t('onboarding.needWeight') : null;
    if (step === 'body') {
      if (sex == null) return t('onboarding.needSex');
      if (!heightTyped || heightPending) return t('onboarding.needHeight');
      if (!ageTyped) return t('onboarding.needAge');
      return null;
    }
    if (step === 'activity') return t('onboarding.needActivity');
    if (step === 'plan' && !ageGateOpen(isRedo, ageConfirmed, ageNum)) return t('onboarding.needAttest');
    return null;
  }
  const ctaReason = blockedReason();

  function go(delta: 1 | -1) {
    haptics.tap();
    setDir(delta);
    // Back out of the plan after skipping = "actually, ask me". Un-skip and
    // land on the FIRST of the two steps that were passed over, not the last:
    // arriving on the activity question having never been asked the body one
    // is how a back button becomes a maze.
    // Step 6 follows the saved plan and is in no ORDER: Back returns to the
    // plan, where a change saves again (UX round 2, P-MOB-A28).
    if (delta === -1 && step === 'firstLog') {
      setStep('plan');
      return;
    }
    if (delta === -1 && step === 'plan' && skippedBody) {
      setSkippedBody(false);
      setStep('body');
      return;
    }
    setStep((s) => neighbor(s, delta));
  }

  /** A single-choice step (goal, activity) moves on by itself once a choice
   *  is tapped (UX round 2, U-EFF-1: sign-up to first meal took 20 taps). A
   *  short beat first, so the checkmark is seen landing on the chosen row.
   *  Only from the step the tap was on: a Back pressed in that beat wins. */
  function chooseAndAdvance(from: StepId, choose: () => void): void {
    haptics.tap();
    choose();
    if (advanceTimer.current) clearTimeout(advanceTimer.current);
    advanceTimer.current = setTimeout(() => {
      advanceTimer.current = null;
      setDir(1);
      setStep((s) => (s === from ? neighbor(s, 1) : s));
    }, AUTO_ADVANCE_MS);
  }

  /** Give up on the body/activity pair and take the weight-only estimate. */
  function skipBody() {
    haptics.tap();
    setSkippedBody(true);
    setDir(1);
    setStep('plan');
  }

  /** The lb/kg (ft-in/cm) toggle on the weight and body steps — first run
   *  only. What is already typed is CONVERTED, not cleared or reinterpreted:
   *  80 typed as kg stays 80 kg (176.4 lb), it does not become 80 lb. Storage
   *  is pounds and inches whatever the toggle says; the unit only decides how
   *  the typed text is parsed, and the choice is written on save. */
  function switchUnit(next: UnitSystem): void {
    if (next === unitSystem) return;
    haptics.tap();
    const convert = (typed: string): string => {
      const lb = parseWeightToLb(typed, unitSystem);
      return lb == null ? typed : String(toDisplayWeight(lb, next));
    };
    setWeight(convert(weight));
    const h = parseHeightInput(unitSystem, { cm: heightCm, feet, inches });
    if (h != null) {
      if (next === 'metric') {
        setHeightCm(String(Math.round(toDisplayMeasure(h, 'metric'))));
      } else {
        setFeet(String(Math.floor(h / 12)));
        setInches(String(h % 12));
      }
    }
    setUnitChoice(next);
  }

  /** First run only: sign out is a destructive tap from a screen with unsaved
   *  answers, so it asks first (S18-6). The sheet's host is mounted below for
   *  this screen alone — `ConfirmHost` lives in the `(app)` layout, which is
   *  not on the stack during a first run. */
  function onSignOut(): void {
    haptics.tap();
    confirm({
      title: t('settings.signOut'),
      body: t('settings.signOutConfirm'),
      confirmText: t('settings.signOut'),
      destructive: true,
      onConfirm: () => {
        signOut().catch((e) => captureError(e, { where: 'onboarding.signOut' }));
      },
    });
  }

  /** The attestation stamp. A SECOND write after `saveOnboardingV2`, not a
   *  field on it: `OnboardingV2Submission` (packages/core) has no slot for it
   *  and this change does not edit core or `ledger.ts`. It cannot go BEFORE
   *  the save either — `isValidProfileInitial` in `firestore.rules` does not
   *  list `ageConfirmedAt`, only the Completed branch does, and the save is
   *  what flips `profileCompleted`. `serverTimestamp()` satisfies the rules'
   *  `is timestamp`. */
  async function stampAgeConfirmed(uid: string): Promise<void> {
    await updateDoc(doc(db, 'users', uid), { ageConfirmedAt: serverTimestamp() });
  }

  async function onFinish() {
    if (busy || !user || !goal || weightLbs == null || !submission) return;
    // Defence in depth: `canAdvance` already gates the CTA on both checks, so
    // this is unreachable from the button. It sets an error rather than
    // returning silently, because a bare `return` here is what made a live-
    // looking CTA do nothing at all.
    if (kcal == null || protein == null || (kcalEdited && !kcalCheck.ok) || (proteinEdited && !proteinCheck.ok)) {
      setError(t('targets.errNumber'));
      return;
    }
    setError(null);
    setBusy(true);
    // The try statement as an async body with `.catch` chained on: the React
    // Compiler skips a component holding conditionals inside a `try`, and
    // this is the whole onboarding flow. The redo's early `return` still ends
    // the body, and any failure in it still lands in the same handler.
    await (async () => {
      await saveOnboardingV2(user.uid, submission);
      // First run only: a new account starts with three secondary trackers
      // hidden. Fired, never awaited — it never throws and never overwrites
      // prefs that exist, and a miss must not block the flow; the `.catch` is
      // only so no rejection can escape unhandled.
      if (!isRedo) void initTrackerPrefsForNewAccount(user.uid).catch(() => {});
      // The weight answer as a real weigh-in — see `writesWeighIn`. After the
      // profile write, and not fatal: the plan is saved either way, and Body
      // is where a missed weigh-in gets entered.
      if (writesWeighIn) {
        await writeDailyMetric(user.uid, 'weight', weighInKey, Math.round(weightLbs * 10) / 10).catch((e) =>
          captureError(e, { where: 'onboarding.weighIn' }),
        );
      }
      // First run only: the unit the plan was asked in becomes the profile's.
      // Only when it differs from what the profile already reads as — an
      // absent field already reads 'us'. Not fatal: the plan is saved in
      // pounds either way, and Settings → Units is the fallback.
      if (!isRedo && unitSystem !== storedUnit) {
        await setUnitSystem(user.uid, unitSystem).catch((e) =>
          captureError(e, { where: 'onboarding.setUnitSystem' }),
        );
      }
      // First run only — an existing user was never asked, and the field is
      // the attestation's timestamp, not a "profile saved" stamp.
      if (!isRedo && ageGateOpen(false, ageConfirmed, ageNum)) await stampAgeConfirmed(user.uid);
      // Only on a first run: a redo is a target change by an existing user,
      // and counting it would inflate the one funnel step this exists to answer.
      if (!isRedo) track('onboarding_complete');
      haptics.success();
      if (isRedo) {
        router.replace('/settings');
        return;
      }
      // First run only: the plan is saved; the one thing left is the first
      // log. The reminders ask that sat here until 2026-11-19 now waits for a
      // card on Today after the first logged food.
      setBusy(false);
      goFirstLog();
    })().catch(() => {
      // Every failure is the generic save error. An unverified email no longer
      // blocks this write (verification was relaxed 2026-11-19), so a
      // permission-denied is not a "verify your email" case any more.
      setError(t('onboarding.saveErr'));
      setBusy(false);
    });
  }

  function leaveOnboarding(): void {
    router.replace('/(app)');
  }

  /** The last step (retention lever 1, `STATUS.md` §3): offer the first log
   *  before Today is ever seen empty. Measured 2026-09-02: 19 of 30 signups
   *  never reached three logs, and the research is one-sided — a meaningful
   *  action in session one is worth 2–3× at D30. It follows the plan step
   *  directly; the reminders ask moved to Today, after the first log. */
  function goFirstLog(): void {
    setDir(1);
    setStep('firstLog');
  }

  /** Land on Today with the add sheet already open (the `openAdd` nonce the
   *  tab bar, the widget and the scan screen all use) — on its search, keyboard
   *  up, or (`write`) on the blank write-it-in form. `scan` lands on Today
   *  with the camera pushed over it, so closing the camera is Today. The hold
   *  keeps What's New off the first-log sheet until it closes. */
  function onFirstLog(how: 'search' | 'scan' | 'write' = 'search'): void {
    haptics.tap();
    if (how === 'scan') {
      router.replace('/(app)');
      router.push('/scan');
      return;
    }
    holdTour();
    router.replace({
      pathname: '/(app)',
      params:
        how === 'write'
          ? { openAdd: String(Date.now()), prefill: encodeEntryPrefill({ blank: true }) }
          : { openAdd: String(Date.now()) },
    });
  }

  const entering = (dir === 1 ? FadeInRight : FadeInLeft).duration(motion.dur.base).reduceMotion(ReduceMotion.System);
  // Goal is the first step for everyone now, so nothing sits behind it. Step
  // 6 has one too (UX round 2, P-MOB-A28): the plan just shown is one Back away.
  const showBack = step !== 'goal';

  // Android hardware back follows the on-screen controls (09-22 item): it
  // quit the app from the middle of the wizard, losing every answer. Where
  // the back chevron shows, it steps back; on a redo's first step it is the
  // Cancel X; after the save (the first log) there is nothing to go
  // back to, so it is consumed. Only a first run's first step lets the OS
  // have it — leaving the app there is what back means.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (busy) return true;
      if (showBack) {
        go(-1);
        return true;
      }
      if (isRedo) {
        router.replace('/settings');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  });
  // The weight step under the number pad (UX round 3, M-TRUNC-1): the empty
  // field plus the footer's "Enter your weight" reason left the lb/kg toggle
  // half under the ScrollView's bottom edge, next to Continue. Once the pad is
  // up, scroll to the end — only the overflow, a few points, so the step label
  // and the question keep their place (round 2's U-HIER-2).
  const stepScrollRef = useRef<ScrollView>(null);
  useEffect(() => {
    if (step !== 'weight') return;
    const sub = Keyboard.addListener('keyboardDidShow', () => {
      requestAnimationFrame(() => stepScrollRef.current?.scrollToEnd({ animated: true }));
    });
    return () => sub.remove();
  }, [step]);
  // The unit toggle: a first-run choice. A redo keeps the profile's unit and
  // sees the screen exactly as before (Settings owns the unit for them).
  const unitToggle = !isRedo;
  const dots = DOT_STEPS.filter((s) => !isSkipped(s) && !(isRedo && s === 'firstLog'));
  const dotIndex = dots.indexOf(step);
  const dotTotal = dots.length;

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      {/* iOS: no offset (S25 FR-2). keyboard-controller's view pads by
          `frame.y + frame.height − (screen − keyboard − offset)`, and its frame
          already ends `insets.bottom` above the screen edge (the SafeAreaView's
          'bottom' edge) — so the inset is subtracted once by the geometry. The
          old `-insets.bottom` subtracted it a second time and left the footer
          that far UNDER the keyboard: the weight step's Continue sat behind the
          number pad. Android keeps the offset it was measured with
          (2026-10-06): under <KeyboardProvider> the window does not resize for
          the IME, so padding is the behavior on both platforms. */}
      <KeyboardAvoidingView
        behavior="padding"
        keyboardVerticalOffset={keyboardOffsetFor(Platform.OS, insets.bottom)}
        style={styles.fill}
      >
        {/* Top bar: back + progress dots. */}
        <View style={styles.topBar}>
          {showBack ? (
            <PressScale
              style={styles.back}
              scaleTo={0.9}
              onPress={() => go(-1)}
              testID="onboarding-back"
              accessibilityRole="button"
              accessibilityLabel={t('common.back')}
            >
              <Ionicons name="chevron-back" size={26} color={colors.ink} />
            </PressScale>
          ) : (
            <View style={styles.back} />
          )}
          {dotIndex >= 0 ? (
            // One element for a screen reader ("Step 2 of 6, progress bar"),
            // as the tour labels its dots; the dots are not focusable.
            <View
              style={styles.dots}
              accessible
              accessibilityRole="progressbar"
              accessibilityLabel={t('tour.progress', { n: dotIndex + 1, total: dotTotal })}
              accessibilityValue={{ min: 1, max: dotTotal, now: dotIndex + 1 }}
              testID="onboarding-dots"
            >
              {Array.from({ length: dotTotal }).map((_, i) => (
                <View key={i} style={[styles.dot, i === dotIndex && styles.dotOn, i < dotIndex && styles.dotDone]} />
              ))}
            </View>
          ) : null}
          {/* Escape hatch. Redo from Settings → Redo setup: a plain Cancel back
              to Settings. First run: nothing up here since S25 (FR-11) — a
              sign-out glyph on every step read as "exit"; the way out is the
              "Wrong account?" link on the goal step, the first one. */}
          {isRedo ? (
            <PressScale
              style={[styles.back, styles.backEnd]}
              scaleTo={0.9}
              onPress={() => { haptics.tap(); router.replace('/settings'); }}
              testID="onboarding-cancel"
              accessibilityRole="button"
              accessibilityLabel={t('common.cancel')}
            >
              <Ionicons name="close" size={24} color={colors.faint} />
            </PressScale>
          ) : (
            <View style={styles.back} />
          )}
        </View>

        {/* Scrollable so a tall step (goal cards, the plan summary) can never be
            clipped on a short/large viewport — the iPad failure mode Apple
            rejected on sign-in. The footer CTA stays pinned below. */}
        <ScrollView
          ref={stepScrollRef}
          style={styles.fill}
          contentContainerStyle={styles.stepScroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
        <Animated.View key={step} entering={entering} style={styles.stepWrap}>
          {/* "STEP 1 OF 5" over the question, as the tour says it (S25 r7
              SET-15): dots alone here, the label there, for one kind of
              progress. The dots already say it to a screen reader. */}
          {dotIndex >= 0 ? (
            <Text
              style={styles.counter}
              accessibilityElementsHidden
              importantForAccessibility="no"
              testID="onboarding-step-label"
            >
              {t('tour.progress', { n: dotIndex + 1, total: dotTotal })}
            </Text>
          ) : null}
          {step === 'goal' ? (
            <View style={styles.step}>
              <Text style={styles.question} accessibilityRole="header">{t('onboarding.goalQ')}</Text>
              <View style={styles.goals} accessibilityRole="radiogroup" accessibilityLabel={t('onboarding.goalQ')}>
                {GOALS.map((g) => {
                  const on = goal === g.key;
                  return (
                    <PressScale
                      key={g.key}
                      style={[styles.goalCard, on && sel.on]}
                      scaleTo={0.97}
                      onPress={() => chooseAndAdvance('goal', () => setGoal(g.key))}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: on }}
                      // Named explicitly (S25 FR-9): left to its children the
                      // card announced its two icon glyphs as text.
                      accessibilityLabel={`${t(g.labelKey)}, ${t(g.hintKey)}`}
                      testID={`onboarding-goal-${g.key}`}
                    >
                      <View
                        style={styles.goalIcon}
                        accessibilityElementsHidden
                        importantForAccessibility="no-hide-descendants"
                      >
                        <Ionicons name={g.icon} size={24} color={colors.ink} />
                      </View>
                      <View style={styles.goalText}>
                        <Text style={styles.goalLabel}>{t(g.labelKey)}</Text>
                        <Text style={styles.goalHint}>{t(g.hintKey)}</Text>
                      </View>
                      {on ? (
                        <Ionicons
                          name="checkmark-circle"
                          size={22}
                          color={colors.tealSolid}
                          accessibilityElementsHidden
                          importantForAccessibility="no"
                        />
                      ) : null}
                    </PressScale>
                  );
                })}
              </View>
              {/* The way out of a first run (S25 FR-11): signed in with the
                  wrong account. On the first step only — every later step can
                  come back here — and it still asks first (`onSignOut`). */}
              {!isRedo ? (
                <SkipLink
                  label={t('onboarding.wrongAccount')}
                  onPress={onSignOut}
                  styles={styles}
                  testID="onboarding-signout"
                />
              ) : null}
            </View>
          ) : null}

          {step === 'weight' ? (
            <View style={styles.step}>
              <Text style={styles.question} accessibilityRole="header">{t('onboarding.weightQ')}</Text>
              {/* No placeholder number (S25 FR-1): a faint "180" at 72 pt read
                  as a value already entered. The hint is words, under the
                  question. */}
              {!(isRedo && latestLb != null) ? (
                <Text style={styles.stepSub} testID="onboarding-weight-hint">
                  {t('onboarding.weightHint', { unit: weightUnit })}
                </Text>
              ) : null}
              <BigInput
                value={weight}
                onChangeText={typeWeight}
                unit={weightUnit}
                label={t('onboarding.weightQ')}
                onSubmit={() => {
                  if (weightOk) go(1);
                }}
                styles={styles}
                colors={colors}
                testID="onboarding-weight"
              />
              {isRedo && latestLb != null ? (
                <Text style={styles.stepSub} testID="onboarding-weight-prefilled">
                  {t(writesWeighIn ? 'onboarding.weightNewWeighIn' : 'onboarding.weightPrefilled')}
                </Text>
              ) : null}
              {weight.trim() !== '' && !weightOk ? (
                <Text style={styles.error} accessibilityRole="alert" accessibilityLiveRegion="polite" testID="onboarding-weight-error">
                  {t('onboarding.weightRange', { min: weightBand.min, max: weightBand.max, unit: weightUnit })}
                </Text>
              ) : null}
              {/* The unit toggle sits UNDER the number (UX round 2, U-HIER-2):
                  above it, the step was too tall to fit over the number pad,
                  so iOS scrolled the focused field up and the "STEP 2 OF 6"
                  eyebrow and the title left the place every other step keeps
                  them in. */}
              {unitToggle ? (
                <UnitToggle
                  value={unitSystem}
                  onChange={switchUnit}
                  label={t('onboarding.units')}
                  options={[
                    { value: 'us', text: bodyWeightUnit('us'), a11y: t('onboarding.unitLb') },
                    { value: 'metric', text: bodyWeightUnit('metric'), a11y: t('onboarding.unitKg') },
                  ]}
                  styles={styles}
                  testID="onboarding-unit-weight"
                />
              ) : null}
            </View>
          ) : null}

          {/* ── The two steps F1/F2 added ──────────────────────────────
              Sex, height and age on one screen; activity on the next. Both
              are SKIPPABLE, and that is deliberate: someone who will not state
              a sex must still be able to finish onboarding, and the seed falls
              back to the old weight-only heuristic for them. What is not
              defensible is silently producing a worse number without saying
              so — hence the basis line on the plan step. */}
          {step === 'body' ? (
            <View style={styles.step}>
              <Text style={styles.question} accessibilityRole="header">{t('onboarding.bodyQ')}</Text>
              <Text style={styles.stepSub}>{t('onboarding.bodyWhy')}</Text>

              <View style={styles.field}>
                <Text style={styles.label}>{t('refine.sex')}</Text>
                <View style={styles.segment}>
                  {(['male', 'female'] as Sex[]).map((s) => {
                    const on = sex === s;
                    return (
                      <PressScale
                        key={s}
                        style={[styles.segBtn, on && sel.on]}
                        scaleTo={0.97}
                        onPress={() => { haptics.tap(); setSex(s); }}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: on }}
                        // Named outright: the check beside a chosen label is a glyph.
                        accessibilityLabel={s === 'male' ? t('refine.male') : t('refine.female')}
                        testID={`onboarding-sex-${s}`}
                      >
                        <View style={styles.segInline}>
                          {on ? (
                            <Ionicons
                              name="checkmark"
                              size={18}
                              color={colors.tealSolid}
                              accessibilityElementsHidden
                              importantForAccessibility="no"
                            />
                          ) : null}
                          <Text style={[styles.segText, on && sel.onText, on && styles.segTextOn]}>
                            {s === 'male' ? t('refine.male') : t('refine.female')}
                          </Text>
                        </View>
                      </PressScale>
                    );
                  })}
                </View>
              </View>

              <View style={styles.field}>
                <View style={styles.labelRow}>
                  <Text style={styles.label}>{t('refine.height')}</Text>
                  {unitToggle ? (
                    <UnitToggle
                      value={unitSystem}
                      onChange={switchUnit}
                      label={t('onboarding.units')}
                      options={[
                        { value: 'us', text: `${t('refine.feet')} / ${t('refine.inches')}`, a11y: t('onboarding.unitFtIn') },
                        { value: 'metric', text: measureUnit('metric'), a11y: t('onboarding.unitCm') },
                      ]}
                      styles={styles}
                      testID="onboarding-unit-height"
                    />
                  ) : null}
                </View>
                {metric ? (
                  <View style={styles.row}>
                    <View style={styles.unitInput}>
                      <TextInput
                        style={styles.input}
                        placeholder={t('onboarding.eg', { n: 175 })}
                        placeholderTextColor={colors.faint}
                        keyboardType="numeric"
                        value={heightCm}
                        onChangeText={setHeightCm}
                        {...nextKey}
                        onSubmitEditing={() => ageRef.current?.focus()}
                        maxLength={5}
                        accessibilityLabel={t('onboarding.heightCm')}
                        testID="onboarding-height-cm"
                      />
                      <Text style={styles.unit}>{measureUnit('metric')}</Text>
                    </View>
                  </View>
                ) : (
                  <View style={styles.row}>
                    <View style={styles.unitInput}>
                      <TextInput
                        style={styles.input}
                        placeholder={t('onboarding.eg', { n: 5 })}
                        placeholderTextColor={colors.faint}
                        keyboardType="numeric"
                        value={feet}
                        onChangeText={setFeet}
                        {...nextKey}
                        onSubmitEditing={() => inchesRef.current?.focus()}
                        maxLength={1}
                        accessibilityLabel={t('refine.feet')}
                        testID="onboarding-feet"
                      />
                      <Text style={styles.unit}>{t('refine.feet')}</Text>
                    </View>
                    <View style={styles.unitInput}>
                      <TextInput
                        ref={inchesRef}
                        style={styles.input}
                        placeholder={t('onboarding.eg', { n: 10 })}
                        placeholderTextColor={colors.faint}
                        keyboardType="numeric"
                        value={inches}
                        onChangeText={setInches}
                        {...nextKey}
                        onSubmitEditing={() => ageRef.current?.focus()}
                        maxLength={2}
                        accessibilityLabel={t('refine.inches')}
                        testID="onboarding-inches"
                      />
                      <Text style={styles.unit}>{t('refine.inches')}</Text>
                    </View>
                  </View>
                )}
                {heightTyped && !heightValid && !heightPending ? (
                  <Text style={styles.fieldError} accessibilityRole="alert" accessibilityLiveRegion="polite" testID="onboarding-height-error">
                    {!metric && inchesOutOfRange(inches)
                      ? t('onboarding.heightInchesRange')
                      : t('onboarding.heightRange', heightBandFor(unitSystem, { ft: t('refine.feet'), in: t('refine.inches') }))}
                  </Text>
                ) : null}
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>{t('refine.age')}</Text>
                <TextInput
                  ref={ageRef}
                  style={[styles.input, styles.ageInput]}
                  placeholder={t('onboarding.eg', { n: 30 })}
                  placeholderTextColor={colors.faint}
                  keyboardType="numeric"
                  value={age}
                  onChangeText={setAge}
                  {...doneKey}
                  onSubmitEditing={() => {
                    if (bodyComplete) go(1);
                  }}
                  maxLength={3}
                  accessibilityLabel={t('refine.age')}
                  testID="onboarding-age"
                />
                {/* The age is the 16+ attestation on a first run (FR-8), so an
                    age under it is refused here, and says so. */}
                {ageIssue ? (
                  <Text style={styles.fieldError} accessibilityRole="alert" accessibilityLiveRegion="polite" testID="onboarding-age-error">
                    {ageIssue === 'under'
                      ? t('onboarding.ageAttestRequired')
                      : t('onboarding.ageRange', { min: AGE_MIN, max: AGE_MAX })}
                  </Text>
                ) : null}
              </View>

              <SkipLink label={t('onboarding.skipBody')} onPress={skipBody} styles={styles} />
            </View>
          ) : null}

          {step === 'activity' ? (
            <View style={styles.step}>
              <Text style={styles.question} accessibilityRole="header">{t('onboarding.activityQ')}</Text>
              <View style={styles.activityCol}>
                {ACTIVITY.map((a) => {
                  const on = activity === a.value;
                  return (
                    <PressScale
                      key={a.value}
                      style={[styles.activityRow, on && sel.on]}
                      scaleTo={0.98}
                      onPress={() => chooseAndAdvance('activity', () => setActivity(a.value))}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: on }}
                      accessibilityLabel={`${t(a.labelKey)}, ${t(a.hintKey)}`}
                      testID={`onboarding-activity-${a.value}`}
                    >
                      <View style={styles.activityTextCol}>
                        <Text style={styles.activityText}>{t(a.labelKey)}</Text>
                        <Text style={styles.activityHint} testID={`onboarding-activity-hint-${a.value}`}>{t(a.hintKey)}</Text>
                      </View>
                      {on ? (
                        <Ionicons
                          name="checkmark-circle"
                          size={22}
                          color={colors.tealSolid}
                          accessibilityElementsHidden
                          importantForAccessibility="no"
                        />
                      ) : null}
                    </PressScale>
                  );
                })}
              </View>
              <SkipLink label={t('onboarding.skipBody')} onPress={skipBody} styles={styles} />
            </View>
          ) : null}

          {step === 'plan' ? (
            <View style={styles.step}>
              <Text style={styles.question} accessibilityRole="header">{t('onboarding.planQ')}</Text>
              <View style={styles.planPanel} testID="onboarding-preview">
                <View style={styles.planRow}>
                  <PlanStat
                    editing={editing === 'kcal'}
                    value={kcal}
                    draft={kcalDraft ?? ''}
                    onChangeDraft={setKcalDraft}
                    onOpen={() => openEditor('kcal')}
                    onBlur={() => setEditing(null)}
                    label={t('onboarding.calories')}
                    valueText={kcal != null ? formatNumber(kcal, locale) : null}
                    unit={t('targets.caloriesUnit')}
                    a11yLabel={
                      kcal != null ? t('onboarding.planKcalA11y', { n: formatNumber(kcal, locale) }) : undefined
                    }
                    styles={styles}
                    colors={colors}
                    testID="onboarding-kcal"
                  />
                  <View style={styles.planDivider} />
                  <PlanStat
                    editing={editing === 'protein'}
                    value={protein}
                    // "120 g", spaced, as Today writes it (UX round 2,
                    // W-STYLE): the unit slot kcal uses, not a glued suffix.
                    unit="g"
                    draft={proteinDraft ?? ''}
                    onChangeDraft={setProteinDraft}
                    onOpen={() => openEditor('protein')}
                    onBlur={() => setEditing(null)}
                    label={t('onboarding.protein')}
                    valueText={protein != null ? `${formatNumber(protein, locale)} g` : null}
                    styles={styles}
                    colors={colors}
                    testID="onboarding-protein"
                  />
                </View>
                {/* The affordance has to be SAID: a tappable number that looks
                    like a readout is a feature nobody finds. */}
                <Text style={styles.planEditHint}>{t('targets.editHint')}</Text>
              </View>
              {/* Three lines (S25 FR-3): the targets above, then what they do
                  each week, then what happens next. Everything else — the
                  basis, the floor, why protein — folds under "How we got
                  this" instead of five paragraphs nobody read. */}
              <Text style={styles.planLine} testID="onboarding-plan-pace">
                {paceLine}
              </Text>
              <Text style={styles.planSub} testID="onboarding-plan-next">
                {planNext}
              </Text>
              <PressScale
                style={styles.howBtn}
                scaleTo={0.97}
                onPress={() => {
                  haptics.tap();
                  setHowOpen((v) => !v);
                }}
                accessibilityRole="button"
                accessibilityState={{ expanded: howOpen }}
                accessibilityLabel={t('onboarding.planHow')}
                testID="onboarding-plan-how"
              >
                <Ionicons
                  name="information-circle-outline"
                  size={18}
                  color={colors.muted}
                  accessibilityElementsHidden
                  importantForAccessibility="no"
                />
                <Text style={styles.howText}>{t('onboarding.planHow')}</Text>
                <Ionicons
                  name={howOpen ? 'chevron-up' : 'chevron-down'}
                  size={16}
                  color={colors.muted}
                  accessibilityElementsHidden
                  importantForAccessibility="no"
                />
              </PressScale>
              {howOpen ? (
                <View style={styles.howPanel} testID="onboarding-plan-how-panel">
                  {planBasisLine != null ? (
                    <Text style={styles.howLine} testID="onboarding-plan-basis">
                      {planBasisLine}
                    </Text>
                  ) : null}
                  {planFloorShown ? (
                    <Text style={styles.howLine} testID="onboarding-plan-floor">
                      {t('onboarding.planFloor', { n: formatNumber(kcal ?? 0, locale) })}
                    </Text>
                  ) : null}
                  <Text style={styles.howLine} testID="onboarding-plan-protein-why">
                    {t('onboarding.planProteinWhy')}
                  </Text>
                </View>
              ) : null}
              {/* The 16+ attestation, only when no age said it (S25 FR-8): the
                  body step skipped. Apple 5.1.4 / GDPR-K want the attestation
                  itself; `ageConfirmedAt` is the record of it. First run only. */}
              {!isRedo && !ageAttestedByAge(ageNum) ? (
                <PressScale
                  style={styles.attestRow}
                  scaleTo={0.98}
                  onPress={() => {
                    haptics.tap();
                    setAgeConfirmed((v) => !v);
                  }}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: ageConfirmed }}
                  accessibilityLabel={t('onboarding.ageAttest')}
                  testID="onboarding-age-attest"
                >
                  <Ionicons
                    name={ageConfirmed ? 'checkbox' : 'square-outline'}
                    size={24}
                    color={ageConfirmed ? colors.accent : colors.muted}
                    accessibilityElementsHidden
                    importantForAccessibility="no"
                  />
                  <Text style={styles.attestText}>{t('onboarding.ageAttest')}</Text>
                </PressScale>
              ) : null}
              {/* Every rejection says WHY. Only `belowFloor` was rendered before,
                  so an above-ceiling or cleared number greyed the CTA with
                  nothing on screen to explain it. */}
              {kcalEdited && !kcalCheck.ok ? (
                <Text style={styles.error} accessibilityRole="alert" accessibilityLiveRegion="polite" testID="onboarding-kcal-error">
                  {kcalCheck.issue?.kind === 'belowFloor'
                    ? t('targets.errBelowFloor', { n: formatNumber(kcalCheck.issue.floor, locale) })
                    : kcalCheck.issue?.kind === 'aboveCeiling'
                      ? t('targets.errAboveCeiling', { n: formatNumber(kcalCheck.issue.ceiling, locale) })
                      : t('targets.errNumber')}
                </Text>
              ) : null}
              {proteinEdited && (!kcalEdited || kcalCheck.ok) && !proteinCheck.ok ? (
                <Text style={styles.error} accessibilityRole="alert" accessibilityLiveRegion="polite" testID="onboarding-protein-error">
                  {proteinCheck.issue?.kind === 'belowFloor'
                    ? t('targets.errProteinMin', { n: formatNumber(proteinCheck.issue.floor, locale) })
                    : proteinCheck.issue?.kind === 'aboveCeiling'
                      ? t('targets.errProteinMax', { n: formatNumber(proteinCheck.issue.ceiling, locale) })
                      : t('targets.errNumber')}
                </Text>
              ) : null}
            </View>
          ) : null}

          {step === 'firstLog' ? (
            <View style={styles.step} testID="onboarding-first-log">
              <Text style={styles.question} accessibilityRole="header">{t('onboarding.firstLogQ')}</Text>
              <Text style={styles.planSub}>{t('onboarding.firstLogBody')}</Text>
              {/* Three doors, each one a real button (S25 FR-4) — they were
                  three lines of text, and a stranger tapped them. */}
              <View style={styles.activityCol}>
                {FIRST_LOG_OPTIONS.filter((o) => o.how !== 'scan' || FEATURES.photoScan).map((o) => (
                  <PressScale
                    key={o.how}
                    style={styles.firstLogRow}
                    scaleTo={0.98}
                    disabled={busy}
                    onPress={() => onFirstLog(o.how)}
                    accessibilityRole="button"
                    accessibilityLabel={t(o.labelKey)}
                    testID={`onboarding-first-log-${o.how}`}
                  >
                    <Ionicons
                      name={o.icon}
                      size={22}
                      color={colors.ink}
                      accessibilityElementsHidden
                      importantForAccessibility="no"
                    />
                    <Text style={styles.firstLogText}>{t(o.labelKey)}</Text>
                    <Ionicons
                      name="chevron-forward"
                      size={18}
                      color={colors.muted}
                      accessibilityElementsHidden
                      importantForAccessibility="no"
                    />
                  </PressScale>
                ))}
              </View>
              <Text style={styles.planSub}>{t('onboarding.firstLogNote')}</Text>
            </View>
          ) : null}

          {error ? (
            <Text style={styles.error} accessibilityRole="alert" accessibilityLiveRegion="polite" testID="onboarding-error">
              {error}
            </Text>
          ) : null}
        </Animated.View>
        </ScrollView>

        <View style={styles.footer}>
          {/* Step 6: the three method rows ARE the choices; the filled "Log my
              last meal" button opened the same search as the first row, a
              fourth door that read as "continue" (UX round 2, U-IA-3). "I'll
              do it later" is the only footer action, under the rows. */}
          {step === 'firstLog' ? (
            <PressScale style={styles.ctaGhost} scaleTo={0.98} disabled={busy} onPress={leaveOnboarding} accessibilityRole="button" accessibilityState={{ disabled: busy }} testID="onboarding-first-log-later">
              <Text style={styles.ctaGhostText}>{t('onboarding.firstLogLater')}</Text>
            </PressScale>
          ) : (
          <PressScale
            style={[styles.cta, !canAdvance && styles.ctaDisabled]}
            scaleTo={0.98}
            disabled={!canAdvance || busy}
            accessibilityRole="button"
            accessibilityState={{ disabled: !canAdvance || busy, busy }}
            onPress={step === 'plan' ? onFinish : () => go(1)}
            testID={step === 'plan' ? 'onboarding-save' : 'onboarding-next'}
          >
            {busy ? (
              <ActivityIndicator color={colors.onInk} />
            ) : (
              <Text style={styles.ctaText}>
                {step === 'plan'
                    ? isRedo
                      ? t('onboarding.saveEdit')
                      : t('onboarding.saveNew')
                    : t('onboarding.continue')}
              </Text>
            )}
          </PressScale>
          )}
          {/* Why the CTA is grey, said (S25 FR-1). A disabled button with no
              stated reason is a locked door. */}
          {ctaReason ? (
            <Text style={styles.ctaReason} accessibilityLiveRegion="polite" testID="onboarding-cta-reason">
              {ctaReason}
            </Text>
          ) : null}
        </View>
      </KeyboardAvoidingView>
      {/* First run only. A redo is pushed ON TOP of the `(app)` layout, whose
          own host is registered — a second one here would take the slot and
          null it on unmount, leaving Settings' confirms dead. */}
      {!isRedo ? <ConfirmHost /> : null}
    </SafeAreaView>
  );
}

/**
 * One number on the plan panel: a big count-up that becomes a text field when
 * tapped.
 *
 * It stays inside the hero panel rather than opening a sheet, because the
 * thing being edited is the thing on screen — a modal here would hide the
 * other number and the goal it belongs to. `selectTextOnFocus` means the first
 * keystroke replaces the suggestion rather than appending to it, which is what
 * someone who already knows their number expects.
 */
function PlanStat({
  editing,
  value,
  suffix,
  draft,
  onChangeDraft,
  onOpen,
  onBlur,
  label,
  valueText,
  unit,
  a11yLabel,
  styles,
  colors,
  testID,
}: {
  editing: boolean;
  value: number | null;
  suffix?: string;
  draft: string;
  onChangeDraft: (v: string) => void;
  onOpen: () => void;
  onBlur: () => void;
  label: string;
  /** The number as read aloud ("1,850", "140 g"). The button used to announce
   *  only "Calories" — the one thing on it a sighted user reads is the number. */
  valueText: string | null;
  /** A unit shown after the number, smaller and quieter ("kcal"): a bare
   *  1,850 did not say what it counts. */
  unit?: string;
  /** The button's spoken name when "label, value" reads wrong — the calorie
   *  number is said as "1,850 calories a day", not "calories, 1,850". */
  a11yLabel?: string;
  styles: ReturnType<typeof createStyles>;
  colors: Theme['colors'];
  testID: string;
}) {
  const doneKey = useDoneKeyProps();
  return (
    <View style={styles.planStat}>
      {editing ? (
        <TextInput
          style={styles.planInput}
          value={draft}
          onChangeText={onChangeDraft}
          onBlur={onBlur}
          keyboardType="number-pad"
          maxFontSizeMultiplier={1.4}
          autoFocus
          selectTextOnFocus
          {...doneKey}
          onSubmitEditing={onBlur}
          accessibilityLabel={label}
          testID={`${testID}-input`}
        />
      ) : (
        <PressScale
          scaleTo={0.96}
          onPress={onOpen}
          accessibilityRole="button"
          accessibilityLabel={a11yLabel ?? (valueText ? `${label}, ${valueText}` : label)}
          accessibilityHint={undefined}
          testID={testID}
        >
          <View style={styles.planValueRow}>
            <CountUpText value={value ?? 0} suffix={suffix} style={styles.planValue} />
            {unit ? (
              <Text style={styles.planUnit} testID={`${testID}-unit`}>
                {unit}
              </Text>
            ) : null}
            <Ionicons name="pencil" size={14} color={colors.heroMuted} style={styles.planPencil} />
          </View>
        </PressScale>
      )}
      <Text style={styles.planLabel}>{label}</Text>
    </View>
  );
}

/**
 * The escape hatch on the body and activity steps.
 *
 * Understated on purpose: the four answers are what make the calorie target
 * correct, so the CTA is the path. But a required sex question is a locked
 * front door for anyone who will not answer it, and the app is unusable behind
 * it — so the way past has to exist and has to be findable.
 */
function SkipLink({
  label,
  onPress,
  styles,
  testID = 'onboarding-skip-body',
}: {
  label: string;
  onPress: () => void;
  styles: ReturnType<typeof createStyles>;
  testID?: string;
}) {
  return (
    <PressScale
      style={styles.skip}
      scaleTo={0.96}
      onPress={onPress}
      accessibilityRole="button"
      testID={testID}
    >
      <Text style={styles.skipText}>{label}</Text>
    </PressScale>
  );
}

/**
 * The first-run unit toggle — two segments, one choice. A radio group rather
 * than a switch: "lb" vs "kg" is a pick between two named things, and each
 * segment says what it is to a screen reader ("lb, Pounds", not "l b").
 */
function UnitToggle({
  value,
  onChange,
  label,
  options,
  styles,
  testID,
}: {
  value: UnitSystem;
  onChange: (next: UnitSystem) => void;
  label: string;
  options: { value: UnitSystem; text: string; a11y: string }[];
  styles: ReturnType<typeof createStyles>;
  testID: string;
}) {
  const sel = useThemedStyles(selectionStyles);
  return (
    <View style={styles.unitToggle} accessibilityRole="radiogroup" accessibilityLabel={label} testID={testID}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <PressScale
            key={o.value}
            style={[styles.unitSeg, on && sel.on]}
            scaleTo={0.96}
            onPress={() => onChange(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on, checked: on }}
            // Starts with the visible text (WCAG 2.5.3, label in name): a
            // voice-control user says "lb", so the name must contain it.
            accessibilityLabel={`${o.text}, ${o.a11y}`}
            testID={`${testID}-${o.value}`}
          >
            <Text style={[styles.unitSegText, on && sel.onText]}>{o.text}</Text>
          </PressScale>
        );
      })}
    </View>
  );
}

function BigInput({
  value,
  onChangeText,
  unit,
  label,
  onSubmit,
  styles,
  colors,
  testID,
}: {
  value: string;
  onChangeText: (v: string) => void;
  /** The return key: Continue, when the number is usable. */
  onSubmit: () => void;
  /** `lb` or `kg` — was a hardcoded literal, which is the whole of F3's first
   *  sentence. */
  unit: string;
  /** The question the field answers — its accessible name (S18-3). A 72-pt
   *  number with no label reads as "text field" and nothing else. */
  label: string;
  styles: ReturnType<typeof createStyles>;
  colors: Theme['colors'];
  testID: string;
}) {
  return (
    <View style={styles.bigInputRow}>
      <TextInput
        style={styles.bigInput}
        value={value}
        onChangeText={onChangeText}
        keyboardType="numeric"
        // Android's number pad carries an action key anyway; on iOS a return
        // key type adds a floating "Go" pill over the pad, a second submit
        // beside Continue (UX round 2, U-HIER-2): one submit, the button.
        returnKeyType={Platform.OS === 'android' ? 'go' : undefined}
        onSubmitEditing={onSubmit}
        // The caret is the only mark in an empty field; it carries the accent.
        cursorColor={colors.accent}
        selectionColor={colors.accent}
        autoFocus
        selectTextOnFocus
        maxLength={5}
        accessibilityLabel={label}
        // 72 pt × the largest accessibility size overflows the row; 1.4 keeps
        // the number and its unit on one line (S18-7).
        maxFontSizeMultiplier={1.4}
        testID={testID}
      />
      <Text style={styles.bigUnit}>{unit}</Text>
    </View>
  );
}

const createStyles = ({ colors, shadow }: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.paper },
    fill: { flex: 1 },
    topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.xl, paddingTop: space.md, minHeight: TARGET },
    back: { width: TARGET, height: TARGET, alignItems: 'flex-start', justifyContent: 'center' },
    // The right-hand button's glyph sits against the screen edge, as the
    // back chevron does on the left; the box grows inward.
    backEnd: { alignItems: 'flex-end' },
    dots: { flexDirection: 'row', gap: space.xs },
    // `lineStrong`, not `line` (~1.2:1): an inactive dot has to be visible to
    // say how many steps there are (WCAG 1.4.11).
    dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.lineStrong },
    dotOn: { width: 22, backgroundColor: colors.ink },
    dotDone: { backgroundColor: colors.accent },
    // flexGrow fills the screen and scrolls a tall step. Top-aligned at the
    // tour's offset (S25 r13 SHL-2); `stepWrap` adds its own `lg` above.
    stepScroll: { flexGrow: 1, paddingTop: STEP_TOP - space.lg },
    // maxWidth keeps the form readable rather than edge-to-edge on an iPad.
    stepWrap: { paddingHorizontal: space.xl, paddingVertical: space.lg, width: '100%', maxWidth: 480, alignSelf: 'center' },
    // The 16+ attestation row, on the plan step when no age was given.
    attestRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.md,
      minHeight: TARGET,
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: radius.md,
      paddingVertical: space.md,
      paddingHorizontal: space.lg,
      backgroundColor: colors.card,
    },
    attestText: { flex: 1, fontSize: font.body, color: colors.ink, fontWeight: '600' },
    // A form step.
    step: { gap: space.xl },
    // The tour's step counter, to the token (S25 r7 SET-15).
    counter: {
      fontSize: font.tiny, color: colors.faint, letterSpacing: 0.6, textTransform: 'uppercase', marginBottom: space.sm,
    },
    question: { fontFamily: type.display, fontSize: 30, color: colors.ink, lineHeight: 36 },
    // Goal cards.
    goals: { gap: space.md },
    goalCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.md,
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: radius.lg,
      padding: space.lg,
      backgroundColor: colors.card,
    },
    goalIcon: { width: 44, height: 44, borderRadius: radius.md, backgroundColor: colors.inputBg, alignItems: 'center', justifyContent: 'center' },
    goalText: { flex: 1, gap: 2 },
    goalLabel: { fontFamily: type.heading, fontSize: font.h3, color: colors.ink },
    goalHint: { fontSize: font.small, color: colors.muted },
    // Sub-line under a step question (why we are asking).
    stepSub: { fontSize: font.body, color: colors.muted, lineHeight: font.body * 1.4, marginTop: -space.md },
    // Labelled form fields, mirroring Settings → Refine targets so the two
    // screens that ask these four questions look like the same question.
    field: { gap: space.xs },
    label: { fontSize: font.small, color: colors.muted, fontWeight: '600' },
    labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
    // The lb/kg · ft-in/cm toggle (first run only). Each segment is a full
    // touch target on its own.
    unitToggle: {
      flexDirection: 'row',
      alignSelf: 'center',
      borderWidth: 1,
      borderColor: colors.lineStrong,
      borderRadius: radius.pill,
      padding: 2,
      backgroundColor: colors.inputBg,
    },
    unitSeg: { minHeight: TARGET, minWidth: TARGET + space.md, paddingHorizontal: space.md, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
    unitSegText: { fontSize: font.small, color: colors.muted, fontWeight: '700' },
    segment: { flexDirection: 'row', gap: space.sm },
    segBtn: { flex: 1, minHeight: TARGET, justifyContent: 'center', borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, paddingVertical: space.md, alignItems: 'center', backgroundColor: colors.inputBg },
    segInline: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
    segText: { fontSize: font.body, color: colors.muted, fontWeight: '600' },
    segTextOn: { fontWeight: '700' },
    row: { flexDirection: 'row', gap: space.sm },
    unitInput: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.xs },
    input: {
      backgroundColor: colors.inputBg,
      borderWidth: 1,
      // `lineStrong`, not `line`: a text field's edge is what identifies it as
      // one (WCAG 1.4.11, ≥3:1). `line` measured ~1.2:1; `lineStrong` is
      // 3.7:1 light / 3.3:1 dark on `inputBg` (theme.ts).
      borderColor: colors.lineStrong,
      borderRadius: radius.md,
      paddingHorizontal: space.md,
      paddingVertical: space.md,
      fontSize: font.h3,
      color: colors.ink,
      flex: 1,
      minWidth: 0,
    },
    unit: { fontSize: font.small, color: colors.muted },
    ageInput: { flex: 0, width: 120 },
    activityCol: { gap: space.sm },
    activityRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: TARGET,
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: radius.md,
      paddingHorizontal: space.lg,
      paddingVertical: space.md,
      backgroundColor: colors.inputBg,
    },
    activityText: { fontSize: font.body, color: colors.ink, fontWeight: '600' },
    // The example line under each level; the column flexes so a long line
    // wraps beside the checkmark instead of pushing it off the row.
    activityTextCol: { flex: 1, gap: 2, paddingRight: space.sm },
    activityHint: { fontSize: font.small, color: colors.muted },
    // minHeight TARGET on the small text buttons here (Skip, Not now, the
    // sex and activity choices): padding alone left them under 44/48.
    skip: { alignSelf: 'center', minHeight: TARGET, justifyContent: 'center', paddingVertical: space.sm, paddingHorizontal: space.md },
    skipText: { fontSize: font.small, color: colors.muted, textDecorationLine: 'underline' },
    // Big numeric input.
    bigInputRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: space.sm },
    bigInput: { fontFamily: type.display, fontSize: 72, color: colors.ink, textAlign: 'center', minWidth: 140, padding: 0 },
    bigUnit: { fontSize: font.h1, color: colors.muted, marginBottom: space.lg },
    // Plan reveal.
    planPanel: { backgroundColor: colors.heroPanel, borderRadius: radius.xl, paddingVertical: space.xxl, paddingHorizontal: space.lg, ...shadow.e2 },
    planRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
    planStat: { flex: 1, alignItems: 'center', gap: space.xs },
    planValue: { fontFamily: type.display, fontSize: 44, color: colors.heroText },
    planValueRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
    planPencil: { opacity: 0.7 },
    // The kcal unit after the plan number: smaller and quieter than it.
    planUnit: { fontSize: font.body, color: colors.heroMuted, alignSelf: 'flex-end', marginBottom: space.sm },
    planInput: {
      fontFamily: type.display,
      fontSize: 44,
      color: colors.heroText,
      textAlign: 'center',
      minWidth: 120,
      borderBottomWidth: 2,
      borderBottomColor: colors.heroTrack,
      paddingVertical: 0,
    },
    planLabel: { fontSize: font.body, color: colors.heroMuted },
    planDivider: { width: 1, alignSelf: 'stretch', backgroundColor: colors.heroTrack, marginVertical: space.sm },
    planSub: { fontSize: font.body, color: colors.muted, textAlign: 'center', paddingHorizontal: space.md },
    // The plan's pace line: the second of the three, as strong as body text gets.
    planLine: { fontSize: font.h3, color: colors.ink, fontWeight: '700', textAlign: 'center' },
    planEditHint: { fontSize: font.small, color: colors.heroMuted, textAlign: 'center', marginTop: space.md },
    howBtn: {
      alignSelf: 'center',
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.xs,
      minHeight: TARGET,
      paddingHorizontal: space.md,
    },
    howText: { fontSize: font.small, color: colors.muted, fontWeight: '600' },
    howPanel: {
      gap: space.sm,
      backgroundColor: colors.card,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.line,
      padding: space.lg,
      marginTop: -space.md,
    },
    howLine: { fontSize: font.small, color: colors.muted, lineHeight: font.small * 1.45 },
    // The first-log doors: full-width rows, the activity rows' shape.
    firstLogRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.md,
      minHeight: TARGET,
      borderWidth: 1,
      borderColor: colors.lineStrong,
      borderRadius: radius.md,
      paddingHorizontal: space.lg,
      paddingVertical: space.md,
      backgroundColor: colors.card,
    },
    firstLogText: { flex: 1, fontSize: font.body, color: colors.ink, fontWeight: '600' },
    error: { color: colors.danger, fontSize: font.small, textAlign: 'center', marginTop: space.md },
    // Under a labelled field, so left-aligned and without the centred slot's top margin.
    fieldError: { color: colors.danger, fontSize: font.small },
    // Same maxWidth as stepWrap so the CTA lines up with the step on an iPad.
    footer: { paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: space.md, width: '100%', maxWidth: 480, alignSelf: 'center' },
    cta: { backgroundColor: colors.ink, borderRadius: radius.md, paddingVertical: space.lg, paddingHorizontal: space.lg, alignItems: 'center' },
    ctaReason: { fontSize: font.small, color: colors.muted, textAlign: 'center', marginTop: space.sm },
    ctaDisabled: { opacity: 0.4 },
    ctaText: { color: colors.onInk, fontSize: font.h3, fontWeight: '700' },
    ctaGhost: { minHeight: TARGET, justifyContent: 'center', paddingVertical: space.md, alignItems: 'center', marginBottom: space.xs },
    ctaGhostText: { color: colors.muted, fontSize: font.body, fontWeight: '600' },
  });
