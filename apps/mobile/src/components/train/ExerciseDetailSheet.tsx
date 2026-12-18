import { memo, useEffect, useState } from 'react';
import Ionicons from '@/components/Icon';
import { Platform, ScrollView, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { SheetTextInput } from '@/components/SheetTextInput';
import {
  computeExercisePRs,
  exerciseSeriesPoints,
  formatLoad,
  loadChangesFor,
  loadUnit,
  toDisplayLoad,
  localizeSeedExerciseName,
  localizeSeedCues,
} from '@macrolog/core';
import { BottomSheet } from '@/components/BottomSheet';
import { AccessibleChart } from '@/components/charts/AccessibleChart';
import { audioGraphDescriptor } from '@/components/charts/audio-graph';
import { confirm } from '@/components/ConfirmSheet';
import { SheetHeader } from '@/components/SheetHeader';
import { Sparkline } from '@/components/Sparkline';
import { showToast } from '@/components/Toast';
import type { TrainState } from '@/hooks/useTrain';
import { useLocale, useT } from '@/i18n';
import { isOffline } from '@/lib/connectivity';
import { formatDate } from '@/lib/date-format';
import { useStacked } from '@/lib/font-scale';
import * as haptics from '@/lib/haptics';
import { captureError } from '@/lib/sentry';
import { useTheme, useThemedStyles } from '@/lib/theme-context';
import { useUnitSystem } from '@/lib/use-unit-system';
import {
  DEFAULT_LOG_STYLE,
  type Exercise,
  type LogStyle,
  type MuscleGroup,
  type SessionExercise,
} from '@/lib/workout';
import { space } from '@/theme';
import { LOG_STYLES, logStyleKey } from './train-shared';
import { setLine, setsKeyText } from './train-summary';
import { ExerciseSupersetReport } from './SupersetReport';
import { MuscleChips, MuscleCreditLine } from './MuscleChips';
import { liftPlansClusters } from './LiftSettingsSheet';
import { createStyles } from './train-styles';

/**
 * One catalog exercise: its records, its trend, its history — and editing,
 * merging and deleting it.
 *
 * The three catalog writes used to have no `catch` (Train review bug 7): a
 * refused write was an unhandled rejection in Sentry and a sheet that just
 * sat there. Each now says so in a toast, with a warning haptic. Merge — which
 * rewrites every workout and template that names the exercise, on one tap —
 * now asks first, and refuses offline: it has to read every session to know
 * what to rewrite, and an offline read sees only the few in memory, so it
 * would rewrite some and orphan the rest.
 */
// `memo`: mounted for a whole live session beside cards that re-render on
// every set edit; `ActiveSession` hands it only stable fields, so a closed
// sheet skips those renders.
export const ExerciseDetailSheet = memo(function ExerciseDetailSheet({
  visible,
  exercise,
  train,
  readOnly = false,
  onClose,
}: {
  visible: boolean;
  exercise: Exercise | null;
  /** Records, trend and history only — no Edit / Merge / Delete. How the
   *  live session opens it from a lift's ⋯: managing the catalog is not a
   *  mid-set job, and a delete there would orphan the card being logged. */
  readOnly?: boolean;
  train: Pick<
    TrainState,
    'recentSessions' | 'catalog' | 'editCatalogExercise' | 'deleteCatalogExercise' | 'mergeCatalogExercises'
  > & {
    /** Read for the load log. Optional so a caller that never loaded
     *  templates still renders the rest of the history. */
    templates?: TrainState['templates'];
  };
  onClose: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  // Seeded name/cues in the app's current language while untouched (core
  // `seed-display.ts`). The edit field still starts from the stored name.
  const shownName = exercise ? localizeSeedExerciseName(exercise.name, locale, exercise.seedKey) : '';
  const shownCues = localizeSeedCues(exercise?.defaultCues ?? [], locale, { seedKey: exercise?.seedKey });
  const styles = useThemedStyles(createStyles);
  const stacked = useStacked();
  const unitSystem = useUnitSystem();
  const { colors } = useTheme();
  const stackChips = useWindowDimensions().fontScale >= 1.3;
  const [mode, setMode] = useState<'view' | 'edit' | 'merge'>('view');
  const [editName, setEditName] = useState('');
  const [editStyle, setEditStyle] = useState<LogStyle>('weight-reps');
  // Muscle groups were WRITE-ONCE and only by `cloneStarterTemplate`: every
  // other creation path wrote `muscles: []`, and no screen could set them
  // afterwards. `weeklyClusterAudit` then reported the gap in an
  // "unattributed" line the user had no way to act on. Creation now inherits
  // them from the library; this is how the exercises created before that get
  // fixed.
  const [editMuscles, setEditMuscles] = useState<MuscleGroup[]>([]);
  const [busy, setBusy] = useState(false);
  /** The ⓘ on the estimated-1RM card: the glossary's definition, in place —
   *  not the glossary sheet on top of this one (R30). */
  const [e1rmInfo, setE1rmInfo] = useState(false);

  useEffect(() => {
    if (visible && exercise) {
      setMode('view');
      setE1rmInfo(false);
      setEditName(exercise.name);
      setEditStyle(exercise.logStyle ?? 'weight-reps');
      setEditMuscles(exercise.muscles ?? []);
      setBusy(false);
    }
  }, [visible, exercise]);

  const style = exercise?.logStyle ?? DEFAULT_LOG_STYLE;
  const rows = exercise
    ? train.recentSessions
        .map((s) => ({ date: s.date, ex: s.exercises.find((e) => e.exerciseId === exercise.id) }))
        .filter((r): r is { date: Date; ex: SessionExercise } => r.ex != null)
    : [];
  const history = rows.map((r) => r.ex);
  const historyKey = setsKeyText(history, unitSystem, t);
  // Dated, so the chart's audio graph can name each session; the values alone
  // are `exerciseSeries`.
  const points = exerciseSeriesPoints(rows, style);
  const series = points.map((p) => p.value);
  /** One point of `series` in the user's words, for the chart's text
   *  alternative — a load in their unit, a hold in seconds, or a rep count. */
  const fmtPoint = (v: number) =>
    style === 'weight-reps' ? formatLoad(v, unitSystem, 0) : style === 'time' ? `${Math.round(v)}s` : String(Math.round(v));
  const metric = style === 'time' ? t('train.trendHold') : style === 'bodyweight' ? t('train.trendReps') : t('train.trendE1rm');
  /**
   * The chart's spoken summary and its audio graph (Train re-score bug 5).
   *
   * It borrowed Body's weight sentence, so an e1RM trend read "Weight, last 6
   * days, 100 to 110 , trending up" — sessions called days, an empty unit
   * slot, and a lift called body weight. Its own sentence names the metric and
   * counts sessions; the unit rides in the formatted points. The descriptor
   * gives VoiceOver's rotor "Audio Graph" over the same points, in the user's
   * unit, one stop per session named by its date.
   */
  const chart = series.length >= 2
    ? (() => {
        const first = series[0] as number;
        const last = series[series.length - 1] as number;
        const summary = t('a11y.chart.lift', {
          metric,
          sessions: series.length,
          from: fmtPoint(first),
          to: fmtPoint(last),
          trend: t(last < first ? 'a11y.trend.down' : last > first ? 'a11y.trend.up' : 'a11y.trend.flat'),
        });
        const labels = points.map((p) => formatDate(p.date, locale, { month: 'short', day: 'numeric' }));
        const descriptor = audioGraphDescriptor({
          title: metric,
          summary,
          xTitle: t('train.chartSessionAxis'),
          xLabels: labels,
          yTitle: metric,
          unit: style === 'weight-reps' ? loadUnit(unitSystem) : style === 'time' ? 's' : undefined,
          decimals: 0,
          series: [
            {
              name: metric,
              values: series.map((v) => (style === 'weight-reps' ? Math.round(toDisplayLoad(v, unitSystem)) : v)),
            },
          ],
          pointLabels: points.map((p, i) => `${labels[i]}: ${fmtPoint(p.value)}`),
        });
        return { summary, descriptor };
      })()
    : null;
  const prs = computeExercisePRs(history);
  /** When and for how many reps the top set was lifted — "× 8 on Nov 28" —
   *  under its number (S25 r5 TR-10): the tile held a number and a label and
   *  half of it was empty beside the 1RM tile's definition. The newest
   *  session that reached it. */
  const topSetHint = (() => {
    if (!(prs.maxWeight > 0)) return undefined;
    for (const r of rows) {
      const hit = r.ex.sets.find((s) => s.done && s.weight != null && Math.abs(s.weight - prs.maxWeight) < 0.01 && s.reps != null);
      if (!hit) continue;
      const when = t('train.prTopSetHint', { reps: hit.reps as number, date: formatDate(r.date, locale, { month: 'short', day: 'numeric' }) });
      // Out of how many (S25 r8 TRN-7): the tile stood half empty beside
      // the 1RM tile's two-line definition.
      // "× 8 on Dec 2 (best of 2 sessions)" (S25 r18 TRN-23): "heaviest
      // of" after a dot read as a second fact.
      return rows.length >= 2 ? `${when} ${t('train.prTopSetBestOf', { n: rows.length })}` : when;
    }
    return undefined;
  })();
  /** Under three sessions a line is two dots and says nothing a sentence
   *  does not (S25 r8 TRN-7): the range in words, dated, and no chart. */
  const chartDrawn = series.length >= 3;
  const dateOf = (i: number) => formatDate(points[i]!.date, locale, { month: 'short', day: 'numeric' });
  /**
   * Every move of this lift's template load, newest first: when it moved,
   * from what to what, whether the engine or the lifter moved it, why, and in
   * which template. Read from the `loadLog` each template row carries
   * (`progression-apply.ts`) — the sessions above say what was LIFTED, this
   * says what was PLANNED and who changed the plan.
   */
  const loadChanges = exercise?.id ? loadChangesFor(train.templates ?? [], exercise.id).reverse() : [];
  const others = exercise ? train.catalog.filter((e) => e.id !== exercise.id) : [];

  /** Run one catalog write; a refusal is said, not swallowed. */
  async function run(write: () => Promise<void>, where: string) {
    if (busy) return;
    setBusy(true);
    try {
      await write();
      onClose();
    } catch (e) {
      haptics.warning();
      showToast(t('train.exerciseSaveErr'));
      captureError(e, { where });
    }
    // After the try/catch, not in a `finally`: React Compiler cannot lower a
    // `finally` and skips the whole component. Nothing above can throw past
    // the catch, so this still runs on both paths.
    setBusy(false);
  }

  function saveEdit() {
    if (!exercise?.id || !editName.trim()) return;
    const id = exercise.id;
    void run(
      () => train.editCatalogExercise(id, { name: editName.trim(), logStyle: editStyle, muscles: editMuscles }),
      'train.editCatalogExercise',
    );
  }

  function doDelete() {
    if (!exercise?.id) return;
    const id = exercise.id;
    void run(() => train.deleteCatalogExercise(id), 'train.deleteCatalogExercise');
  }

  /** The same confirm sheet Merge uses, naming the lift and what goes with it
   *  — it was an inline "Delete this exercise?" link pair (train-ux X11). */
  function askDelete() {
    if (!exercise?.id) return;
    confirm({
      title: t('train.deleteExerciseTitle', { name: shownName }),
      body: t('train.deleteExerciseBody'),
      confirmText: t('train.delete'),
      destructive: true,
      // Asked over this native sheet: the system dialog, not a sheet on a
      // sheet (R30/R31, train-ux F2).
      native: true,
      onConfirm: doDelete,
    });
  }

  // Edits typed in edit mode and not saved — what a swipe-down would lose.
  const dirty =
    visible &&
    mode === 'edit' &&
    exercise != null &&
    (editName !== exercise.name ||
      editStyle !== (exercise.logStyle ?? 'weight-reps') ||
      editMuscles.join(',') !== (exercise.muscles ?? []).join(','));

  /** Close, asking first over unsaved edits (train-ux X5). `false` = stay. */
  function requestClose(): boolean {
    if (!dirty) {
      onClose();
      return true;
    }
    confirm({
      title: t('train.lift.discardTitle', { name: shownName }),
      confirmText: t('train.discard'),
      destructive: true,
      // iOS only, like the template editor's discard: the Android re-present
      // after a drag-dismiss has only been verified with the branded confirm.
      native: Platform.OS === 'ios',
      onConfirm: onClose,
    });
    return false;
  }

  function askMerge(target: Exercise) {
    if (!exercise?.id || !target.id) return;
    if (isOffline()) {
      haptics.warning();
      showToast(t('train.mergeOffline'));
      return;
    }
    const fromId = exercise.id;
    const toId = target.id;
    confirm({
      title: t('train.mergeConfirmTitle', { name: localizeSeedExerciseName(target.name, locale, target.seedKey) }),
      body: t('train.mergeConfirmBody', { from: shownName, name: localizeSeedExerciseName(target.name, locale, target.seedKey) }),
      confirmText: t('train.merge'),
      destructive: true,
      native: true,
      onConfirm: () => void run(() => train.mergeCatalogExercises(fromId, toId), 'train.mergeCatalogExercises'),
    });
  }

  return (
    <BottomSheet
      native
      detents={[0.6, 1]}
      visible={visible}
      onClose={onClose}
      guarded={dirty}
      onRequestClose={() => requestClose()}
      contentStyle={styles.sheetBody}
      maxHeight="80%"
    >
      <View style={styles.sheetStack}>
      {/* Pinned, with a visible way out in every mode (train-ux H7/X5): Done
          while viewing; Cancel + Save while editing; Cancel while merging. */}
      <SheetHeader
        title={shownName}
        leading={mode === 'view' ? undefined : { label: t('common.cancel'), onPress: () => setMode('view'), testID: 'exercise-cancel-header' }}
        trailing={
          mode === 'view'
            ? { label: t('common.done'), onPress: onClose, testID: 'exercise-done' }
            : mode === 'edit'
              ? { label: busy ? t('common.saving') : t('common.save'), onPress: saveEdit, disabled: !editName.trim() || busy, testID: 'save-exercise' }
              : undefined
        }
      />
      <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>

        {mode === 'edit' ? (
          <>
            <Text style={[styles.fieldLabel, { marginTop: space.sm }]}>{t('train.exerciseName')}</Text>
            <SheetTextInput
              style={styles.input}
              value={editName}
              onChangeText={setEditName}
              placeholderTextColor={colors.faint}
              accessibilityLabel={t('train.exerciseName')}
              testID="edit-exercise-name"
            />
            {/* Stacked at large text: three chips in one row broke
                "Bodyweight" mid-word (train-ux v5 QA). */}
            <View style={[styles.styleRow, stackChips && { flexDirection: 'column' }]} accessibilityRole="radiogroup">
              {LOG_STYLES.map((ls) => {
                const on = editStyle === ls.value;
                return (
                  <TouchableOpacity
                    key={ls.value}
                    style={[styles.styleChip, on && styles.styleChipOn]}
                    onPress={() => setEditStyle(ls.value)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on, checked: on }}
                  >
                    <Text style={[styles.styleChipText, on && styles.styleChipTextOn]}>{t(ls.labelKey)}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <Text style={[styles.fieldLabel, { marginTop: space.md }]}>{t('train.musclesLabel')}</Text>
            <Text style={styles.sheetHint}>{t('train.musclesPrimaryHint')}</Text>
            <MuscleChips value={editMuscles} onChange={setEditMuscles} />
            {/* Only where the weekly cluster count can read it (train-ux
                re-score J-N1) — the same rule Lift settings uses. Cancel and
                Save live in the header alone (J-N9): two of each read as two
                different actions. */}
            {liftPlansClusters(exercise, null) ? (
              <MuscleCreditLine name={editName.trim() || (exercise?.name ?? '')} muscles={editMuscles} testID="exercise-muscle-credit" />
            ) : null}
          </>
        ) : mode === 'merge' ? (
          <>
            <Text style={[styles.panelLabel, { marginTop: space.sm }]}>{t('train.mergeInto')}</Text>
            {others.length === 0 ? (
              <Text style={styles.empty}>{t('train.noSaved')}</Text>
            ) : (
              others.map((e) => (
                <TouchableOpacity
                  key={e.id}
                  style={styles.catalogRow}
                  onPress={() => askMerge(e)}
                  disabled={busy}
                  accessibilityRole="button"
                  testID={`merge-into-${e.id}`}
                >
                  <Text style={styles.catalogName}>{localizeSeedExerciseName(e.name, locale, e.seedKey)}</Text>
                  <Text style={styles.catalogStyle}>{t(logStyleKey(e.logStyle))}</Text>
                </TouchableOpacity>
              ))
            )}
          </>
        ) : (
          <>
            {/* How to do it (UX_AUDIT S24-12): the lift's own cues, here as
                well as on the workout card — this sheet is where someone
                looks a lift up before they have ever done it. */}
            {shownCues.length > 0 ? (
              <View style={styles.cuesList} testID="exercise-cues">
                <Text style={styles.panelLabel}>{t('train.cuesShow')}</Text>
                {shownCues.map((c, i) => (
                  <Text key={i} style={styles.blockedText}>{`• ${c}`}</Text>
                ))}
              </View>
            ) : null}
            {history.length === 0 ? (
              <Text style={styles.empty}>{t('train.noExHistory')}</Text>
            ) : (
              <>
                <View style={[styles.prRow, stacked && styles.prRowStacked]} testID="exercise-records">
                  {style === 'weight-reps' ? (
                    <>
                      <PrCard label={t('train.prWeight')} value={formatLoad(prs.maxWeight, unitSystem, 0)} hint={topSetHint} testID="exercise-top-set" />
                      {/* "Best estimated 1RM" over the chart's "Estimated 1RM
                          trend" — one term for one number (S25 r4 TR-7), with
                          its definition one tap away. */}
                      <PrCard
                        label={t('train.prE1rm')}
                        value={formatLoad(Math.round(prs.bestE1RM), unitSystem, 0)}
                        hint={t('train.e1rmHint')}
                        info={{ open: e1rmInfo, onPress: () => setE1rmInfo((o) => !o) }}
                      />
                    </>
                  ) : null}
                  {style === 'bodyweight' ? <PrCard label={t('train.prReps')} value={`${prs.maxReps}`} /> : null}
                  {style === 'time' ? <PrCard label={t('train.prHold')} value={`${prs.maxDurationSec}s`} /> : null}
                </View>
                {style === 'weight-reps' && e1rmInfo ? (
                  <Text style={styles.progRule} testID="e1rm-info">{t('train.glossary.e1rmBody')}</Text>
                ) : null}

                {chart && !chartDrawn ? (
                  <View style={styles.chartWrap}>
                    <Text style={styles.panelLabel}>{metric}</Text>
                    <Text style={styles.liftHint} testID="exercise-trend-range">
                      {t('train.trendRangeDated', {
                        from: fmtPoint(series[0] as number),
                        fromDate: dateOf(0),
                        to: fmtPoint(series[series.length - 1] as number),
                        toDate: dateOf(series.length - 1),
                      })}
                    </Text>
                  </View>
                ) : null}
                {chart && chartDrawn ? (
                  <View style={styles.chartWrap}>
                    <Text style={styles.panelLabel}>{metric}</Text>
                    <AccessibleChart
                      descriptor={chart.descriptor}
                      accessible
                      accessibilityRole="image"
                      accessibilityLabel={chart.summary}
                      testID="exercise-chart"
                    >
                      {/* `ring` is a fill colour: as a 2pt stroke on the light
                          sheet it measured 2.54:1, under WCAG 1.4.11's 3:1 for a
                          graphic that carries meaning. Light uses teal (4.9:1 on
                          card) — it was `accent`, the brand red the PR trophy
                          and the warnings also wore (train-ux J8). Dark is teal
                          too (S25 r7 TRN-14): it kept `ring`, an orange, so the
                          one trend changed colour with the theme; dark `teal`
                          is well over 3:1 on the dark card. */}
                      <Sparkline values={series} color={colors.teal} />
                    </AccessibleChart>
                    {/* The numbers the line is drawn from, for sighted readers
                        too (train-ux X14); the chart's label already says them
                        to a screen reader. */}
                    <Text
                      style={styles.liftHint}
                      importantForAccessibility="no"
                      accessibilityElementsHidden
                      testID="exercise-trend-range"
                    >
                      {t('train.trendRange', {
                        from: fmtPoint(series[0] as number),
                        to: fmtPoint(series[series.length - 1] as number),
                        n: series.length,
                      })}
                    </Text>
                  </View>
                ) : null}

                {/* Above History, not below it: the history list runs to every
                    session in the window, and a report under it went unseen. */}
                {exercise?.id ? <ExerciseSupersetReport sessions={train.recentSessions} exerciseId={exercise.id} name={shownName} /> : null}

                <Text style={[styles.panelLabel, { marginTop: space.md }]} accessibilityRole="header">{t('train.history')}</Text>
                {/* One key over the rows (S25 r7 TRN-9): what "235×8 @2"
                    means, and the unit each row no longer repeats. */}
                {historyKey ? <Text style={styles.setsKey} testID="exercise-history-key">{historyKey}</Text> : null}
                {rows.map((r, i) => {
                  const date = formatDate(r.date, locale, { month: 'short', day: 'numeric' });
                  const sets = setLine(r.ex, style, unitSystem, { keyed: historyKey != null });
                  // One screen-reader stop per session, date then sets
                  // (train-ux X15).
                  return (
                    <View key={i} style={styles.detailRow} accessible accessibilityLabel={`${date}: ${sets}`}>
                      <Text style={styles.detailDate}>{date}</Text>
                      <Text style={styles.detailSets}>{sets}</Text>
                    </View>
                  );
                })}
              </>
            )}

            {loadChanges.length > 0 ? (
              <View testID="exercise-load-log">
                <Text style={[styles.panelLabel, { marginTop: space.md }]} accessibilityRole="header">
                  {t('train.loadLog.title')}
                </Text>
                {loadChanges.map((c, i) => (
                  <View key={`${c.at}-${i}`} style={styles.loadLogRow} testID={`exercise-load-change-${i}`}>
                    <View style={styles.loadLogHead}>
                      <Text style={styles.detailDate}>
                        {formatDate(new Date(c.at), locale, { month: 'short', day: 'numeric' })}
                      </Text>
                      <Text style={styles.loadLogMove}>
                        {c.from != null
                          ? t('train.loadLog.move', { from: formatLoad(c.from, unitSystem), to: formatLoad(c.to, unitSystem) })
                          : t('train.loadLog.set', { to: formatLoad(c.to, unitSystem) })}
                      </Text>
                    </View>
                    <Text style={styles.loadLogMeta}>
                      {t('train.loadLog.meta', {
                        by: t(c.by === 'engine' ? 'train.loadLog.byEngine' : 'train.loadLog.byUser'),
                        template: c.template,
                      })}
                    </Text>
                    {/* Stored as shown at the time, in the language of the
                        time — a record, not a key to re-render. */}
                    {c.reason ? <Text style={styles.loadLogMeta}>{c.reason}</Text> : null}
                  </View>
                ))}
              </View>
            ) : null}

            {readOnly ? null : (
              // A list of rows (S25 r6 TR-8): Edit ›, Merge ›, then Delete
              // last in red. Edit and Delete sat at the two ends of one row
              // and Merge was grey text with no sign it could be tapped. Full-
              // width rows also wrap at large text, where one row ran
              // "Delete" off the sheet (QA R2 iOS, AX5).
              <View style={styles.manageList}>
                <TouchableOpacity style={styles.manageListRow} onPress={() => setMode('edit')} accessibilityRole="button" testID="exercise-edit">
                  {/* Says what it edits (S25 r17 TRN-8): a bare "Edit" beside
                      Merge and Delete left "edit what?" open. */}
                  <Text style={[styles.manageListText, { flex: 1 }]}>{t('train.exerciseEditRow')}</Text>
                  <Ionicons name="chevron-forward" size={18} color={colors.muted} />
                </TouchableOpacity>
                <TouchableOpacity style={styles.manageListRow} onPress={() => setMode('merge')} accessibilityRole="button" testID="exercise-merge">
                  {/* Says what it merges with (S25 r3 TR-13). */}
                  <Text style={[styles.manageListText, { flex: 1 }]}>{t('train.mergeWith')}</Text>
                  <Ionicons name="chevron-forward" size={18} color={colors.muted} />
                </TouchableOpacity>
                <TouchableOpacity style={[styles.manageListRow, styles.manageListLast]} onPress={askDelete} disabled={busy} accessibilityRole="button" accessibilityState={{ disabled: busy }} testID="exercise-delete">
                  {/* Its consequence under it (TRN-8), the sentence the
                      confirmation says too. */}
                  <View style={{ flex: 1, gap: 2 }}>
                    {/* The app's one destructive row (S25 r21 TRN-34b): trash
                        icon and "Delete exercise", as Past workout's "Delete
                        workout" and the editor's "Delete template". */}
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
                      <Ionicons name="trash-outline" size={16} color={colors.danger} />
                      <Text style={[styles.manageListText, styles.manageDanger]} testID="exercise-delete-label">{t('train.deleteExerciseRow')}</Text>
                    </View>
                    <Text style={styles.sheetHint} testID="exercise-delete-sub">{t('train.deleteExerciseBody')}</Text>
                  </View>
                </TouchableOpacity>
              </View>
            )}
          </>
        )}
        <View style={{ height: 24 }} />
      </ScrollView>
      </View>
    </BottomSheet>
  );
});

function PrCard({ label, value, hint, info, testID }: {
  label: string;
  value: string;
  testID?: string;
  hint?: string;
  /** An ⓘ beside the label that opens the term's definition below the row. */
  info?: { open: boolean; onPress: () => void };
}) {
  const t = useT();
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const stacked = useStacked();
  return (
    <View style={[styles.prCard, stacked && styles.prCardStacked]} testID={testID}>
      <Text style={styles.prValue}>{value}</Text>
      {info ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Text style={[styles.prLabel, { flexShrink: 1 }]}>{label}</Text>
          {/* 44 pt by hitSlop inside the card's own padding. */}
          <TouchableOpacity
            onPress={() => {
              haptics.tap();
              info.onPress();
            }}
            hitSlop={14}
            accessibilityRole="button"
            accessibilityLabel={t('train.e1rmInfoA11y')}
            accessibilityState={{ expanded: info.open }}
            testID="e1rm-info-toggle"
          >
            <Ionicons name="information-circle-outline" size={16} color={colors.muted} />
          </TouchableOpacity>
        </View>
      ) : (
        <Text style={styles.prLabel}>{label}</Text>
      )}
      {/* "e1RM" is an abbreviation of an abbreviation; the number means
          nothing without a line saying what it is. */}
      {hint ? <Text style={styles.prHint}>{hint}</Text> : null}
    </View>
  );
}
