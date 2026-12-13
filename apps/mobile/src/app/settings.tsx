import Ionicons from '@/components/Icon';
import { type Href, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Linking, Platform, Switch, Text, TouchableOpacity, View } from 'react-native';
import { DetailScrollView } from '@/components/DetailHeader';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Application from 'expo-application';
import * as Updates from 'expo-updates';
import {
  DEFAULT_MEAL_REMINDERS,
  dayBoundaryOf,
  dayKeyAt,
  displayKcalRange,
  homePlanOf,
  nutritionWindowToday,
  parseYmd,
  proteinFirstForDay,
  type MealKey,
  type MealReminderSettings,
  type ProteinFirstProfile,
  type UnitSystem,
} from '@macrolog/core';
import { useAuth } from '@/lib/auth';
import { useConnectedSummary } from '@/lib/connected-summary';
import { useDailyTargets } from '@/hooks/useDailyTargets';
import { setPreferredLocale, setProteinFirst, setUnitSystem, setWeeklyDigestOptIn } from '@/lib/ledger';
import { isTipIapAvailable } from '@/lib/purchases';
import { FEATURES, isFeatureOn } from '@/lib/features';
import { TravelSettingsCard } from '@/components/TravelSettingsCard';
import { ACCESSIBILITY_FONT_SCALE, useStacked } from '@/lib/font-scale';
import { APP_STORE_REVIEW_URL } from '@/lib/reviewPrompt';
import { openExternal, openInApp } from '@/lib/open-external';
import { ConfirmHost } from '@/components/ConfirmSheet';
import { showToast } from '@/components/Toast';
import { OfflineBanner } from '@/components/OfflineBanner';
import { useIsOffline } from '@/lib/connectivity';
import { TipSheet } from '@/components/TipSheet';
import { WatchDiagnosticsCard, watchDiagnosticsAvailable } from '@/components/WatchDiagnosticsCard';
import { useSubscription, PRO_ENABLED } from '@/lib/subscription';
import {
  getReminderSettings,
  setMealReminders,
  setRemindersEnabled,
  syncReminders,
} from '@/lib/reminders';
import { getQuickAddSlots, subscribeQuickAddSlots } from '@/lib/quick-add';
import { SHORTCUTS_TITLE_KEY } from '@/lib/shortcuts-title';
import { TRACKER_KEYS, type TrackerKey, useTrackerPrefs } from '@/lib/tracker-prefs';
import { LOCALES, LOCALE_DEFS, type I18nKey, type Locale, useLocale, useT } from '@/i18n';
import { formatDate, formatNumber, formatTime } from '@/lib/date-format';
import * as haptics from '@/lib/haptics';
import { useTheme, useThemedStyles } from '@/lib/theme-context';
import { Touchable } from '@/components/Touchable';
import { AdaptiveRow } from '@/components/AdaptiveRow';
import { TARGET } from '@/theme';
import {
  ChoiceRow,
  NavRow,
  SettingsSection,
  SwitchRow,
  createSettingsStyles,
} from '@/components/settings/SettingsParts';

/** "8 PM" in English, "20" in pt-BR, "8 p. m." in es-PR — from a 0–23 hour.
 *  Through `formatTime` so the clock convention follows the app locale; the
 *  hand-rolled "AM"/"PM" this replaces showed English to every locale. */
function hourLabel(h: number, locale: Locale): string {
  return formatTime(new Date(2000, 0, 1, h), locale, { hour: 'numeric' });
}

/** A figure and its unit as one unbreakable run ("2,331 kcal", "145 g
 *  protein"): no-break spaces, so a narrow row wraps between figures, never
 *  inside one (S25 R3 SET-9). */
function keepTogether(s: string): string {
  return s.replace(/ /g, '\u00a0');
}

const GOAL_LABEL: Record<string, I18nKey> = {
  lose: 'goalShort.lose',
  maintain: 'goalShort.maintain',
  gain: 'goalShort.gain',
};

// Derived from the i18n registry, never listed here: a language added to
// `src/i18n/registry.ts` appears in this picker with no edit to this file.
const LANGUAGES: { value: Locale; label: string }[] = LOCALES.map((value) => ({
  value,
  label: LOCALE_DEFS[value].label,
}));

/** Today's secondary trackers, in Today's order, with their switch labels
 *  (`lib/tracker-prefs.ts`, 2026-11-19). */
const TRACKER_LABEL: Record<TrackerKey, I18nKey> = {
  fasting: 'settings.trackerFasting',
  water: 'settings.trackerWater',
  sleep: 'settings.trackerSleep',
  hunger: 'settings.trackerHunger',
  dayLogged: 'settings.trackerDayLogged',
};

/** A sub-line for the trackers whose name alone does not say what they do
 *  (S25 R2 SET-6): Fasting, Water and Sleep explain themselves. */
const TRACKER_SUB: Partial<Record<TrackerKey, I18nKey>> = {
  hunger: 'settings.trackerHungerSub',
  dayLogged: 'settings.trackerDayLoggedSub',
};

/** The meal windows `planReminders` can schedule, in the order they occur.
 *  Every entry here is user-controllable — that's the point of the row. */
const MEAL_ROWS: { key: MealKey; labelKey: I18nKey }[] = [
  { key: 'breakfast', labelKey: 'settings.reminderBreakfast' },
  { key: 'lunch', labelKey: 'settings.reminderLunch' },
  { key: 'dinner', labelKey: 'settings.reminderDinner' },
];

/**
 * Settings — the everyday page (S25 SET-2).
 *
 * It was ~9 screens of 11 groups, where a person who came to change their
 * units scrolled past an owner's training rules, safety floors and a program
 * switcher. It keeps what people come to change and to find:
 *
 *   Profile & targets · Preferences · On your Today screen · Reminders ·
 *   Quick add (one row) · (Travel) · Apps & records · Help & feedback · More
 *   → Your data & account / Advanced
 *
 * The two sub-pages are one row each, at the bottom:
 * - **Your data & account** (`settings-account.tsx`): export, import, sign-in
 *   methods, sign out, privacy and terms, delete account. Privacy and
 *   deletion stay two taps from here, three from any tab (A82/A83).
 * - **Advanced** (`settings-advanced.tsx`): the training engine's settings,
 *   the program version, the calorie and protein minimums, when the day
 *   starts, and Redo setup.
 *
 * Every testID that was here still exists — on this page or on the page its
 * row moved to — and the new rows have their own.
 *
 * Help & feedback was SECOND after a user named the barrier to sending one as
 * social, not technical (UX_AUDIT, Abdiel Medina), then THIRD (S25 R2 SET-8).
 * Since S25 R3 SET-1 it sits just above More: the page is short enough now
 * (Quick add is one row) that the end of it is two flicks away, and the
 * settings people came to change come first.
 */
export default function Settings() {
  const t = useT();
  const styles = useThemedStyles(createSettingsStyles);
  const { colors, preference, setPreference } = useTheme();
  const locale = useLocale();
  const { user, profile, isAdmin } = useAuth();
  const { isPro, proPreview, setProPreview } = useSubscription();
  const targetsView = useDailyTargets();
  const targets = targetsView.loaded ? targetsView.targets : null;
  const router = useRouter();
  // Firestore writes from this screen hang silently with no network (S18-12):
  // the SDK queues them, the segment never moves, and nothing says why. The
  // banner says why; the write controls below are disabled while it is true.
  // Theme and reminders are device-local and stay live.
  const offline = useIsOffline();
  const [savingUnit, setSavingUnit] = useState(false);
  const [reminderEnabled, setReminderEnabled] = useState(false);
  // Which trackers Today shows — device-local, live across screens.
  const trackers = useTrackerPrefs();
  const [meals, setMealsState] = useState<MealReminderSettings>(DEFAULT_MEAL_REMINDERS);
  // The current value, readable OUTSIDE the render closure. `bumpMealHour`
  // used to read `meals` from the closure it was created in, so two taps
  // inside one render (a fast double-tap on +) both computed from the same
  // starting hour and the second overwrote the first — one step lost. A ref
  // rather than a functional `setState` because the persist call must see the
  // same `next` the state does, and side effects inside an updater run twice
  // under StrictMode.
  const mealsRef = useRef<MealReminderSettings>(DEFAULT_MEAL_REMINDERS);
  function setMeals(next: MealReminderSettings) {
    mealsRef.current = next;
    setMealsState(next);
  }
  const [showTip, setShowTip] = useState(false);
  // How many Quick add meals are picked, for the one row that opens the
  // picker. The picker is its own page now and this one stays mounted under
  // it, so its edits arrive through the slot listener while it is open.
  const [quickAddCount, setQuickAddCount] = useState(0);
  useEffect(() => {
    let alive = true;
    void getQuickAddSlots().then((s) => {
      if (alive) setQuickAddCount(s.length);
    });
    const off = subscribeQuickAddSlots((s) => setQuickAddCount(s.length));
    return () => {
      alive = false;
      off();
    };
  }, []);
  // Accessibility text sizes: the two- and three-way choices (units, theme,
  // language) become a column of full-width options — side by side they broke
  // words in half at 200%, "Espa/ñol" (Android QA, UX_AUDIT S22).
  const stacked = useStacked(ACCESSIBILITY_FONT_SCALE);
  // A meal reminder row: its name over its controls at large text (S25 AX-4).
  const stackedRow = useStacked();

  useEffect(() => {
    getReminderSettings().then((r) => {
      setReminderEnabled(r.enabled);
      setMeals(r.meals);
    });
  }, []);

  // Settings has no log data; Today's `useReminderSync` re-plans with the
  // real state on its next focus. `daysSinceLastLog: null` anchors the lapsed
  // nudges on today meanwhile, which is the safe direction (never the past).
  const NEUTRAL_STATE = { loggedToday: false, streak: 0, daysSinceWeighIn: null, daysSinceLastLog: null };

  // The OS refused notifications when the switch was turned on (A50): the
  // switch falls back off, and this says why instead of nothing.
  const [notifDenied, setNotifDenied] = useState(false);
  // Promise chains, not `try/catch`, here and in `applyMeals`: the React
  // Compiler skipped this whole screen over a conditional inside a try block.
  async function toggleReminder(next: boolean) {
    haptics.tap();
    await setRemindersEnabled(next)
      .then(async (applied) => {
        setReminderEnabled(applied);
        setNotifDenied(next && !applied);
        if (applied) await syncReminders(NEUTRAL_STATE, t);
      })
      .catch((e: unknown) => {
        // Turning off could not cancel the nudges, so they are still on — and
        // `setRemindersEnabled` put the stored flag back to say so.
        setReminderEnabled(true);
        console.warn('settings: reminders off failed', e);
      });
  }

  /** Persist one meal's row and reschedule. Every edit rewrites the whole
   *  schedule because `syncReminders` cancels and re-adds the full set — there
   *  is no per-notification update path. Optimistic: the row moves at once
   *  and is put BACK if the write fails, so the screen never shows an hour
   *  the OS schedule does not hold. */
  async function applyMeals(next: MealReminderSettings) {
    const prev = mealsRef.current;
    setMeals(next);
    await setMealReminders(next)
      .then(() => (reminderEnabled ? syncReminders(NEUTRAL_STATE, t) : undefined))
      .catch((e: unknown) => {
        // Only roll back if nothing newer has landed meanwhile — a later tap's
        // value must not be clobbered by an earlier tap's failure.
        if (mealsRef.current === next) setMeals(prev);
        console.warn('settings: meal reminder write failed', e);
      });
  }

  async function toggleMeal(key: MealKey) {
    haptics.tap();
    const cur = mealsRef.current;
    await applyMeals({ ...cur, [key]: { ...cur[key], enabled: !cur[key].enabled } });
  }

  async function bumpMealHour(key: MealKey, delta: number) {
    const cur = mealsRef.current;
    const hour = (cur[key].hour + delta + 24) % 24;
    await applyMeals({ ...cur, [key]: { ...cur[key], hour } });
  }

  /** The one failure path for this screen's profile writes. They used to
   *  `await` with no catch: a rejected write (permission-denied, a dead
   *  session) was an unhandled rejection and the control just sat there, so a
   *  tap that did nothing looked like a tap that worked. The profile listener
   *  is the source of truth for every value below, so a failed write needs no
   *  local revert beyond the field-local state the caller resets — the row
   *  keeps showing what is actually stored. */
  function saveFailed(where: string) {
    return (e: unknown) => {
      console.warn(`settings: ${where} failed`, e);
      haptics.warning();
      showToast(t('settings.saveFailed'));
    };
  }

  const unit: UnitSystem = profile?.unitSystem ?? 'us';
  // Effective targets (TDEE chain), not the raw manual field — the latter is
  // deleted once the user refines into formula mode.
  // `null` while the three snapshots behind the TDEE chain are still silent or
  // have errored — the row renders its "—" rather than the 1800 kcal seed.
  const kcal = targets && targets.calorieTarget > 0 ? targets.calorieTarget : null;
  const protein = targets && targets.proteinTarget > 0 ? targets.proteinTarget : null;
  // What is in force TODAY (UX r1 ignia-t-settings-N-FIGURE-1, -U-OTHER-1): a
  // plan window or a trip turns protein first on and sets Today's range and
  // protein, so this card said 2,331 kcal / 145 g and "Protein first: off"
  // while Today ran on 2,050–2,300 / 165 g. The usual targets stay the row's
  // numbers (they come back when the plan ends); the plan is said beside them.
  const todayKey = dayKeyAt(new Date(), dayBoundaryOf(profile));
  const pfToday = targets
    ? proteinFirstForDay(profile as ProteinFirstProfile | null, todayKey, {
        calorieTarget: targets.calorieTarget,
        proteinTarget: targets.proteinTarget,
        proteinMin: targets.proteinMinTarget,
      })
    : null;
  const planWindow = pfToday?.source === 'plan' ? nutritionWindowToday(homePlanOf(profile as { homePlan?: unknown } | null), todayKey) : null;
  const planUntil = planWindow ? formatDate(parseYmd(planWindow.to), locale, { month: 'short', day: 'numeric' }) : null;
  // The figure in force leads (UX r2 ignia-t-settings-U-OTHER-2): while a
  // plan runs, the row's large line is the plan's, and the usual targets are
  // named as what comes back after it. The usual 2,331 / 145 g led in large
  // text with the plan a small grey third line.
  const planSub =
    pfToday && planWindow && planUntil
      ? t(pfToday.proteinFloor != null ? 'settings.planNowFloor' : 'settings.planNow', {
          min: formatNumber(displayKcalRange(pfToday).min, locale),
          max: formatNumber(displayKcalRange(pfToday).max, locale),
          protein: formatNumber(pfToday.proteinTarget, locale),
          floor: pfToday.proteinFloor != null ? formatNumber(pfToday.proteinFloor, locale) : '',
        })
      : null;
  const usualLine =
    planSub && planUntil && kcal != null && protein != null
      ? t('settings.usualAfter', { kcal: formatNumber(kcal, locale), protein: formatNumber(protein, locale), date: planUntil })
      : null;
  const pfForced = pfToday != null && pfToday.source !== 'setting';
  const goalKey = profile?.goalDirection ? GOAL_LABEL[profile.goalDirection] : null;

  async function pickUnit(next: UnitSystem) {
    if (next === unit || !user || savingUnit) return;
    haptics.tap();
    setSavingUnit(true);
    await setUnitSystem(user.uid, next)
      .catch(saveFailed('unit'))
      .finally(() => setSavingUnit(false));
  }

  async function pickLanguage(next: Locale) {
    if (next === locale || !user) return;
    haptics.tap();
    await setPreferredLocale(user.uid, next).catch(saveFailed('language'));
  }

  async function toggleDigest(next: boolean) {
    if (!user) return;
    haptics.tap();
    await setWeeklyDigestOptIn(user.uid, next).catch(saveFailed('digest'));
  }

  async function toggleProteinFirst(next: boolean) {
    if (!user) return;
    haptics.tap();
    await setProteinFirst(user.uid, next).catch(saveFailed('protein first'));
  }

  // Watch diagnostics are a support tool: five taps on the version line.
  const [buildTaps, setBuildTaps] = useState(0);
  const showDiagnostics = watchDiagnosticsAvailable && buildTaps >= 5;

  // The VoiceOver name for a hidden-text Switch: what it turns on, not
  // "switch, off" (S21-2).
  const healthStore = Platform.OS === 'ios' ? t('health.storeIos') : t('health.storeAndroid');
  // Which apps ARE connected (S25 r12 SET-5); the plain description until known.
  const linked = useConnectedSummary(user?.uid);
  const connectedSub =
    linked == null
      ? t('settings.connectedAppsSub', { store: healthStore })
      : linked.health && linked.oura
        ? t('settings.connectedAppsSome', { names: t('settings.connectedAppsSub', { store: healthStore }) })
        : linked.health || linked.oura
          ? t('settings.connectedAppsSome', { names: linked.health ? healthStore : 'Oura' })
          : t('settings.connectedAppsNone');

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <View style={styles.bannerSlot}>
        <OfflineBanner />
      </View>

      <DetailScrollView contentContainerStyle={styles.body}>
        {/* ── Profile & targets ── the NUMBERS and the goal they follow
            (Daily targets — goal and pace there since S25 SET-3), the body
            the automatic number starts from (About you), and how Today shows
            them (Protein first). Redo setup moved to Advanced: the goal no
            longer needs it. */}
        <SettingsSection>{t('settings.profileTargetsSection')}</SettingsSection>
        <View style={styles.card}>
          {/* The targets row is the ENTRY POINT to the editor, not a readout.
              A user asked for a custom calorie goal and could not find one
              because there was nowhere to tap (UX_AUDIT, Abdiel Medina). The
              mode is on the row itself, so "am I on automatic?" is answered
              without opening anything. */}
          {/* Two lines (S25 R3 SET-9): the numbers, each held together so
              "145 g protein" never breaks after the "g", then the mode and the
              goal. Three items on one line wrapped "protein" alone onto a
              second line, and the goal took a third. */}
          <NavRow
            label={t('settings.dailyTargets')}
            sub={
              planSub ??
              [
                kcal != null ? keepTogether(`${formatNumber(kcal, locale)} ${t('settings.kcalUnit')}`) : '—',
                // "145 g", spaced and grouped like every other gram figure (S21 QA).
                protein != null ? keepTogether(`${formatNumber(protein, locale)} ${t('settings.proteinUnit')}`) : null,
              ]
                .filter(Boolean)
                .join(' · ')
            }
            note={[
              usualLine,
              [t(profile?.targetMode === 'custom' ? 'targets.summaryCustom' : 'targets.summaryAuto'), goalKey ? t(goalKey) : null]
                .filter(Boolean)
                .join(' · '),
            ]
              .filter(Boolean)
              .join('\n')}
            noteTestID="settings-daily-targets-mode"
            onPress={() => router.push('/daily-targets')}
            testID="settings-daily-targets"
          />
          <NavRow
            divided
            label={t('settings.refine')}
            sub={t('settings.refineSub')}
            onPress={() => router.push('/refine-targets')}
            testID="settings-refine"
          />
          {/* Protein-first mode (2026-11-20; core `protein-first.ts`): Today
              leads with protein and shows calories as a range. It changes no
              target — the row says so, since a switch beside the targets reads
              as one that moves them. */}
          <SwitchRow
            divided
            label={t('settings.proteinFirst')}
            sub={
              pfForced
                ? pfToday!.source === 'plan' && planUntil
                  ? t('settings.proteinFirstPlan', { date: planUntil })
                  : t('settings.proteinFirstTrip')
                : t('settings.proteinFirstSub')
            }
            // On, and not switchable, while a plan or a trip turns it on: Off
            // here read as false, and flipping it changed nothing visible.
            value={pfForced || profile?.proteinFirst === true}
            onValueChange={toggleProteinFirst}
            disabled={offline || pfForced}
            testID="settings-protein-first"
          />
        </View>

        {/* ── Preferences ── how everything else is shown. SECOND since S25
            R2 SET-8: units, theme and language are what most people open
            Settings to change, so they sit right under the targets, in one
            card (three cards of one control each were three boxes of
            chrome). Help & feedback follows — see the note on the
            component. */}
        <SettingsSection>{t('settings.preferencesSection')}</SettingsSection>
        <View style={styles.card}>
          {/* Title and caption as one block (S25 r18 SET-14): as two children
              of the card, its `gap` sat between them, wider than every other
              title-to-caption gap. */}
          <View testID="settings-units-head">
            <Text style={styles.rowLabel}>{t('settings.portionDisplay')}</Text>
            <Text style={styles.rowValue}>{t('settings.portionDisplaySub')}</Text>
          </View>
          <ChoiceRow
            label={t('settings.portionDisplay')}
            options={(['us', 'metric'] as UnitSystem[]).map((u) => ({
              key: u,
              label: u === 'us' ? t('settings.unitUs') : t('settings.unitMetric'),
              testID: `settings-unit-${u}`,
            }))}
            value={unit}
            onPick={pickUnit}
            disabled={offline || savingUnit}
            dimmed={offline}
            stacked={stacked}
          />
          <Text style={[styles.rowLabel, styles.blockDivided]}>{t('settings.theme')}</Text>
          <ChoiceRow
            label={t('settings.theme')}
            options={(
              [
                { value: 'system', labelKey: 'settings.themeSystem' },
                { value: 'light', labelKey: 'settings.themeLight' },
                { value: 'dark', labelKey: 'settings.themeDark' },
              ] as const
            ).map((opt) => ({ key: opt.value, label: t(opt.labelKey), testID: `settings-theme-${opt.value}` }))}
            value={preference}
            onPick={(v) => {
              haptics.tap();
              setPreference(v);
            }}
            stacked={stacked}
          />
          <Text style={[styles.rowLabel, styles.blockDivided]}>{t('settings.language')}</Text>
          <ChoiceRow
            label={t('settings.language')}
            options={LANGUAGES.map((l) => ({ key: l.value, label: l.label, testID: `settings-lang-${l.value}` }))}
            value={locale}
            onPick={pickLanguage}
            disabled={offline}
            dimmed={offline}
            stacked={stacked}
          />
        </View>

        {/* What Today shows (2026-11-19): one switch per secondary tracker.
            Hiding a row deletes nothing. Whole rows (S25 AND-7): the 51×29 dp
            switches were the smallest targets in Settings. Its own heading
            and after Help since S25 R2 SET-8, so Preferences stays one card
            and Help & feedback stays on the second screen. */}
        <SettingsSection>{t('settings.trackersTitle')}</SettingsSection>
        <View style={styles.card} testID="settings-trackers">
          <Text style={styles.rowValue}>{t('settings.trackersCaption')}</Text>
          {TRACKER_KEYS.map((key) => (
            <SwitchRow
              key={key}
              label={t(TRACKER_LABEL[key])}
              sub={TRACKER_SUB[key] ? t(TRACKER_SUB[key]) : null}
              value={trackers.prefs[key]}
              disabled={!trackers.ready}
              onValueChange={(on) => {
                haptics.tap();
                trackers.setTracker(key, on);
              }}
              testID={`settings-tracker-${key}`}
            />
          ))}
        </View>

        {/* ── Reminders ── */}
        {/* Reminders and the Quick add shortcuts share one section (S25 r13
            SET-4): both are about logging without opening the app, and the
            shortcuts were a heading over a single row. */}
        <SettingsSection>{t('settings.remindersShortcutsSection')}</SettingsSection>
        <View style={styles.card}>
          <SwitchRow
            label={t('settings.dailyReminder')}
            sub={t('settings.reminderSub')}
            value={reminderEnabled}
            onValueChange={toggleReminder}
            testID="reminder-toggle"
          />
          {notifDenied ? (
            <View testID="reminder-denied">
              <Text style={styles.rowValue} accessibilityRole="alert" accessibilityLiveRegion="polite">
                {t('settings.reminderDenied')}
              </Text>
              <TouchableOpacity
                style={[styles.textBtn, styles.selfStart]}
                onPress={() => {
                  haptics.tap();
                  void Linking.openSettings();
                }}
                accessibilityRole="button"
                testID="reminder-open-settings"
              >
                <Text style={styles.importCancel}>{t('scan.openSettings')}</Text>
              </TouchableOpacity>
            </View>
          ) : null}
          {/* Per-meal rows. 1.0 exposed a single hour and quietly ran the
              default lunch nudge alongside it, so a 1:30pm notification had no
              off switch anywhere in the UI. Each window the planner can
              schedule now has its own toggle and time. */}
          {reminderEnabled
            ? MEAL_ROWS.map(({ key, labelKey }) => {
                const meal = t(labelKey);
                return (
                  <AdaptiveRow key={key} style={styles.rowBetween}>
                    <Text style={[styles.rowLabel, styles.rowText, stackedRow && styles.rowTextStacked]}>{meal}</Text>
                    <View style={styles.mealControls}>
                      {meals[key].enabled ? (
                        <View style={styles.stepper}>
                          <TouchableOpacity
                            style={styles.step}
                            onPress={() => bumpMealHour(key, -1)}
                            accessibilityRole="button"
                            accessibilityLabel={t('settings.stepEarlier', { what: meal })}
                            testID={`reminder-${key}-hour-minus`}
                          >
                            <Text style={styles.stepText}>−</Text>
                          </TouchableOpacity>
                          <Text style={styles.hourValue} testID={`reminder-${key}-hour`}>
                            {hourLabel(meals[key].hour, locale)}
                          </Text>
                          <TouchableOpacity
                            style={styles.step}
                            onPress={() => bumpMealHour(key, 1)}
                            accessibilityRole="button"
                            accessibilityLabel={t('settings.stepLater', { what: meal })}
                            testID={`reminder-${key}-hour-plus`}
                          >
                            <Text style={styles.stepText}>+</Text>
                          </TouchableOpacity>
                        </View>
                      ) : null}
                      <SwitchCell
                        label={t('settings.mealReminderA11y', { what: meal })}
                        value={meals[key].enabled}
                        onValueChange={() => toggleMeal(key)}
                        testID={`reminder-${key}-toggle`}
                      />
                    </View>
                  </AdaptiveRow>
                );
              })
            : null}
          {reminderEnabled ? <Text style={styles.rowValue}>{t('settings.reminderTimeHint')}</Text> : null}

          <SwitchRow
            divided
            label={t('settings.weeklyDigest')}
            sub={t('settings.weeklyDigestSub')}
            value={!!profile?.weeklyDigestOptIn}
            onValueChange={toggleDigest}
            disabled={offline}
            testID="digest-toggle"
          />
          {/* Quick add shortcuts, in the reminders card. The picker feeds a
              home-screen widget, a Quick Settings tile (Android) and Siri
              (iOS) (ADR-0020). One row (S25 R3 SET-1): the picker was the longest block on the
              page. It opens its own page, and the row says how many of the
              Quick add meals are picked. Named for WHERE they log from
              (S25 R4 SET-1): "Quick add" also names the Add sheet's meals,
              so a section and page called that read as the list itself.
              The row and the page header share one title. */}
          <NavRow
            divided
            label={t(SHORTCUTS_TITLE_KEY)}
            sub={quickAddCount > 0 ? t('settings.shortcutsCount', { n: String(quickAddCount) }) : t('settings.shortcutsNone')}
            onPress={() => router.push('/settings-quick-add' as Href)}
            testID="settings-quick-add"
          />
        </View>

        {/* ── Travel ── travel mode (2026-10-26): trips, during which the
            maintenance estimate holds and weigh-ins stay out of the trend. */}
        {user && isFeatureOn(FEATURES.travelMode, { isAdmin }) ? (
          <>
            <SettingsSection>{t('settings.travel.section')}</SettingsSection>
            <TravelSettingsCard uid={user.uid} profile={profile} offline={offline} />
          </>
        ) : null}

        {/* ── Apps, then Records ── what comes in (Connected apps), what it has
            added up to (Milestones), and the medication log kept on this
            phone. Connected apps is its own SCREEN: its row is static,
            deliberately — live status here would mean Settings holding an
            Oura listener for one line of text, which ADR-0016 rules out. */}
        {/* Connected apps in a group of its own (S25 r17 SET-13): under
            "Apps & records" it sat with Milestones and Medication, which are
            records, and was hard to find. */}
        <SettingsSection>{t('settings.appsSection')}</SettingsSection>
        <View style={styles.card}>
          <NavRow
            label={t('settings.connectedApps')}
            // Names the platform's own health store first (S21-5).
            sub={connectedSub}
            onPress={() => router.push('/connected-apps')}
            testID="settings-connected-apps"
          />
        </View>
        <SettingsSection>{t('settings.recordsSection')}</SettingsSection>
        <View style={styles.card}>
          <NavRow
            label={t('milestones.title')}
            sub={t('milestones.settingsSub')}
            // `as Href`: `typedRoutes` regenerates from a running dev server.
            onPress={() => router.push('/milestones' as Href)}
            testID="settings-milestones"
          />
          <NavRow
            divided
            label={t('medication.title')}
            sub={t('medication.settingsSub')}
            onPress={() => router.push('/medication' as Href)}
            testID="settings-medication"
          />
        </View>

        {PRO_ENABLED ? (
          <>
            <SettingsSection>{t('pro.title')}</SettingsSection>
            <View style={styles.card}>
              {isPro ? (
                <View style={styles.proActiveRow}>
                  <Ionicons name="checkmark-circle" size={20} color={colors.good} />
                  <Text style={styles.proActive}>{t('pro.active')}</Text>
                </View>
              ) : (
                <>
                  <Text style={styles.rowValue}>{t('pro.desc')}</Text>
                  <View style={styles.proFeatures}>
                    {[t('pro.featHistory'), t('pro.featLimits'), t('pro.featThemes'), t('pro.featTrends')].map((f) => (
                      <View key={f} style={styles.proFeatRow}>
                        <Ionicons name="checkmark" size={15} color={colors.accent} />
                        <Text style={styles.proFeat}>{f}</Text>
                      </View>
                    ))}
                  </View>
                  <Touchable
                    style={[styles.exportBtn, styles.proUnlockBtn]}
                    disabled
                    accessibilityRole="button"
                    accessibilityState={{ disabled: true }}
                    testID="pro-unlock"
                  >
                    <Ionicons name="lock-open-outline" size={16} color={colors.onInk} />
                    <Text style={styles.exportBtnText}>{t('pro.unlock')} · {t('pro.unlockSoon')}</Text>
                  </Touchable>
                </>
              )}
              <SwitchRow
                divided
                label={t('pro.preview')}
                sub={t('pro.previewSub')}
                value={proPreview}
                onValueChange={(v) => setProPreview(v)}
                testID="pro-preview-toggle"
              />
            </View>
          </>
        ) : null}

        {/* ── Help & feedback ── just above More since S25 R3 SET-1: third
            on the page, it sat between the targets and every switch people
            come to change. The tour leads: someone who came here confused
            should meet it before the report box. */}
        <SettingsSection>{t('settings.helpFeedbackSection')}</SettingsSection>
        <View style={styles.card}>
          <NavRow label={t('settings.tour')} sub={t('settings.tourSub')} onPress={() => router.push('/tour')} testID="settings-tour" />
          {/* What's new (S25 SET-2): the release notes opened once per update
              and then could not be found again. */}
          <NavRow
            divided
            label={t('whatsNew.title')}
            sub={t('settings.whatsNewSub')}
            // `from=settings`: a sub-screen with the back circle (r7 SET-12).
            onPress={() => router.push('/whats-new?from=settings' as Href)}
            testID="settings-whats-new"
          />
          <NavRow
            divided
            label={t('feedback.settingsRow')}
            sub={t('feedback.settingsSub')}
            onPress={() => router.push('/feedback')}
            testID="settings-feedback"
          />
          {/* In the in-app browser (S25 SET-10): Done comes back here. */}
          <NavRow
            divided
            external
            label={t('settings.supportHelp')}
            onPress={() => void openInApp('https://ignia.fit/support', t)}
            testID="settings-help"
          />
          {/* A permanent, un-throttled path to the listing for users who
              *want* to leave a rating. iOS-only until the Play listing is
              live — there is nothing to link to yet. The store, not a web
              page: it leaves the app on purpose. */}
          {Platform.OS === 'ios' ? (
            <NavRow
              divided
              external
              label={t('settings.rateApp')}
              onPress={() => void openExternal(APP_STORE_REVIEW_URL, t)}
              testID="settings-rate"
            />
          ) : null}
          {/* Tips (ADR-0015). App Review 3.1.1: a tip tied to a digital app
              must use In-App Purchase on iOS. Gated by FEATURES.tips. */}
          {FEATURES.tips ? (
            <View style={styles.navRowDivided}>
              <Text style={styles.rowValue}>{t('settings.supportBody')}</Text>
              <Touchable
                style={[styles.exportBtn, styles.tipBtn]}
                onPress={() =>
                  isTipIapAvailable()
                    ? setShowTip(true)
                    : void openExternal('https://ignia.fit/tip', t)
                }
                accessibilityRole="button"
                testID="settings-support"
              >
                <Ionicons name="heart-outline" size={16} color={colors.onInk} />
                <Text style={styles.exportBtnText}>{t('settings.supportBtn')}</Text>
              </Touchable>
            </View>
          ) : null}
        </View>
        {FEATURES.tips ? <TipSheet visible={showTip} onClose={() => setShowTip(false)} /> : null}

        {/* ── More ── the two sub-pages (S25 SET-2). Your data & account first:
            it holds what the stores require be findable (privacy, deletion). */}
        <SettingsSection>{t('settings.moreSection')}</SettingsSection>
        <View style={styles.card}>
          <NavRow
            label={t('settings.dataAccount')}
            sub={t('settings.dataAccountSub')}
            onPress={() => router.push('/settings-account' as Href)}
            testID="settings-data-account"
          />
          <NavRow
            divided
            label={t('settings.advanced')}
            sub={t('settings.advancedSub')}
            onPress={() => router.push('/settings-advanced' as Href)}
            testID="settings-advanced"
          />
        </View>

        {/* Which BUILD and which over-the-air BUNDLE this app is running (S25
            SET-14: in words, not "bundle built in"). Not vanity: an OTA lands
            on the launch after it downloads, so "is that bug fixed?" is
            unanswerable without it. Running the binary's own bundle, it is
            the version alone (S25 R4 SET-4: "· no update yet" read as
            something missing). Five taps open the watch diagnostics. */}
        <Text
          style={styles.legalNote}
          selectable
          testID="settings-build"
          onPress={watchDiagnosticsAvailable ? () => setBuildTaps((n) => n + 1) : undefined}
        >
          {Updates.isEmbeddedLaunch || !Updates.updateId
            ? t('settings.buildLineEmbedded', {
                version: Application.nativeApplicationVersion ?? '?',
                build: Application.nativeBuildVersion ?? '?',
              })
            : t('settings.buildLine', {
                version: Application.nativeApplicationVersion ?? '?',
                build: Application.nativeBuildVersion ?? '?',
                bundle: t('settings.bundleUpdate', { id: Updates.updateId.slice(0, 8) }),
              })}
        </Text>
        {/* Why the watch face is or is not current. Header and card gate on
            the SAME exported condition. */}
        {showDiagnostics ? (
          <>
            <SettingsSection>{t('settings.watchSection')}</SettingsSection>
            <WatchDiagnosticsCard />
          </>
        ) : null}
      </DetailScrollView>
      {/* A root-stack screen over the tabs since S21-1: the tab layout's
          confirm host is underneath it, so this screen's confirms are drawn by
          this one. */}
      <ConfirmHost />
    </SafeAreaView>
  );
}

/** A meal's switch, beside its hour stepper: the row holds two controls, so
 *  the switch is its own target — padded to the platform's (S25 AND-7). */
function SwitchCell({
  label,
  value,
  onValueChange,
  testID,
}: {
  label: string;
  value: boolean;
  onValueChange: (next: boolean) => void;
  testID: string;
}) {
  const { colors } = useTheme();
  return (
    <View style={switchCellStyle}>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ true: colors.tealSolid, false: colors.lineStrong }}
        accessibilityLabel={label}
        accessibilityRole="switch"
        accessibilityState={{ checked: value }}
        hitSlop={8}
        testID={testID}
      />
    </View>
  );
}

const switchCellStyle = { minHeight: TARGET, justifyContent: 'center' as const };
