import Ionicons from '@/components/Icon';
import { useMemo } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Touchable } from './Touchable';
import { finishSummary, formatLoad, otherSetCells, rowUnitSystem, sessionCardioSec, sessionCounts, localizeSeedExerciseName, localizeSeedTemplateName } from '@macrolog/core';
import { BottomSheet } from '@/components/BottomSheet';
import { SheetHeader } from '@/components/SheetHeader';
import { type I18nKey, useLocale, useT } from '@/i18n';
import { plural } from '@/i18n/grammar';
import { formatDate } from '@/lib/date-format';
import { useStacked } from '@/lib/font-scale';
import { useTheme, useThemedStyles } from '@/lib/theme-context';
import { useUnitSystem } from '@/lib/use-unit-system';
import { DEFAULT_LOG_STYLE, type WorkoutSession } from '@/lib/workout';
import { space } from '@/theme';
import { sessionSummary, setLine, setsKeyText } from './train-summary';
import { durationText } from './FinishSheet';
import { SessionSupersetReport } from './SupersetReport';
import { createStyles } from './train-styles';

/**
 * One logged workout, READ-ONLY: what was lifted, the records set in it, and
 * Edit / Share / Delete (Train re-score, usability).
 *
 * Tapping a history row used to drop straight into edit mode — the live
 * session's chrome, every field a target, on a workout from last Tuesday that
 * the user only wanted to look at. Strong and Hevy open a detail page with
 * Edit inside it; so does this. Records are judged against the sessions BEFORE
 * this one, so an old workout is not credited with a PR it set at the time
 * and has since been beaten — nor denied one by a later session.
 *
 * Owned by the idle screen, rendered whether or not it is open (a native sheet
 * must be closed by a mounted owner). Its actions close it first; the owner
 * runs them once the sheet has gone (`afterSheet`).
 */
export function SessionDetailSheet({
  visible,
  session,
  history,
  onClose,
  onEdit,
  onShare,
  onDelete,
}: {
  visible: boolean;
  /** The workout to show — kept by the owner while the sheet closes, so the
   *  content does not blank mid-animation. */
  session: WorkoutSession | null;
  /** The completed history the tab holds, newest first. */
  history: readonly WorkoutSession[];
  onClose: () => void;
  onEdit: (s: WorkoutSession) => void;
  onShare: (s: WorkoutSession) => void;
  onDelete: (s: WorkoutSession) => void;
}) {
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const unitSystem = useUnitSystem();
  const summary = useMemo(() => {
    if (!session) return null;
    const at = session.date.getTime();
    const before = history.filter((s) => s.id !== session.id && s.date.getTime() < at);
    return finishSummary(session, before, at);
  }, [session, history]);
  const counts = session ? sessionCounts(session) : { exercises: 0, sets: 0 };
  const setsKey = session ? setsKeyText(session.exercises, unitSystem, t) : null;
  // Large text: one tile a line, label beside value, as the Finish sheet draws
  // them ("VOL/UME" over a shrunken number, UX r7 r-exercise-detail-P-MOB-A12-1).
  const stacked = useStacked();
  const tile = (label: string, value: string, spoken: string, testID: string) => (
    <View key={testID} style={[styles.summaryTile, stacked && styles.summaryTileRow]} accessible accessibilityLabel={spoken} testID={testID}>
      {stacked ? <Text style={styles.summaryLabel}>{label}</Text> : null}
      <Text
        style={[styles.summaryValue, stacked && { flexShrink: 1, textAlign: 'right' }]}
        numberOfLines={stacked ? undefined : 1}
        adjustsFontSizeToFit={!stacked}
      >
        {value}
      </Text>
      {stacked ? null : <Text style={styles.summaryLabel}>{label}</Text>}
    </View>
  );

  return (
    <BottomSheet
      native
      detents={[0.6, 1]}
      visible={visible && session != null}
      onClose={onClose}
      contentStyle={styles.sheetBody}
      maxHeight="85%"
    >
      {session && summary ? (
        <View style={styles.sheetStack}>
        {/* A visible Done, pinned above the scroll (train-ux H7): the sheet
            opens to a full-height detent where the grabber was the only way
            out. Done ALONE, on purpose (S25 r4 TR-8): HIG pairs Done with
            Cancel where an edit can be abandoned, and this sheet is read-only
            — there is nothing to cancel, and a Cancel beside Done would
            suggest there were. The same holds for every read-only sheet here:
            the template preview, the exercise detail, the glossaries. */}
        <SheetHeader
          title={(session.templateName && localizeSeedTemplateName(session.templateName, locale)) || t('train.workout')}
          trailing={{ label: t('common.done'), onPress: onClose, testID: 'session-detail-done' }}
        />
        <ScrollView nestedScrollEnabled showsVerticalScrollIndicator={false} contentContainerStyle={styles.finishScroll} testID="session-detail">
          <View>
            {/* The date, in teal: in the light theme's red it read as an
                alert beside the danger-red Delete (train-ux J8). */}
            <Text style={[styles.sessionEyebrow, { color: colors.teal }]}>
              {formatDate(session.date, locale, { weekday: 'long', month: 'short', day: 'numeric' })}
            </Text>
            {/* The counts only when cardio adds to them (S25 round 2,
                Train-9): "3 exercises · 9 sets" over a "9 SETS" tile said the
                sets twice, and the lifts are listed right below. */}
            {sessionCardioSec(session) > 0 ? <Text style={styles.sheetHint}>{sessionSummary(session, t)}</Text> : null}
          </View>

          <View style={[styles.summaryGrid, stacked && styles.summaryGridStacked]} testID="session-detail-summary">
            {/* How long it took, as the Finish sheet showed it (S25 r4 TR-13):
                a review of a past workout had volume and sets but no time. */}
            {session.durationMin != null && session.durationMin > 0
              ? tile(t('train.summaryTime'), durationText(session.durationMin, t), `${t('train.summaryTime')}: ${durationText(session.durationMin, t)}`, 'session-detail-time')
              : null}
            {tile(t('train.summaryVolume'), formatLoad(summary.volume, unitSystem, 0), `${t('train.summaryVolume')}: ${formatLoad(summary.volume, unitSystem, 0)}`, 'session-detail-volume')}
            {/* "1 / SET", spoken "1 set", as the Finish sheet says it (UX r3
                ignia-r-past-session-W-STYLE-1): it read "1 / SETS", "Sets: 1". */}
            {tile(t(counts.sets === 1 ? 'train.summarySet' : 'train.summarySets'), String(counts.sets), plural(t, locale, 'train.summarySetsA11y', counts.sets), 'detail-sets')}
          </View>

          {summary.prs.map((pr) => (
            <View key={pr.exerciseId} style={styles.syncRow} testID={`detail-pr-${pr.exerciseId}`}>
              {/* The Finish sheet's trophy and colour (S25 round 2, Train-9):
                  red here, green there, for the same record. */}
              <Ionicons name="trophy-outline" size={16} color={colors.good} />
              <Text style={styles.summaryBest}>
                {t('train.summaryNewBest', { name: localizeSeedExerciseName(pr.name, locale), weight: formatLoad(pr.weight, rowUnitSystem(session.exercises.find((e) => e.exerciseId === pr.exerciseId)?.loadUnit, unitSystem) ?? unitSystem), reps: pr.reps })}
              </Text>
            </View>
          ))}

          <View>
            {/* One key over the rows (S25 r7 TRN-9): what "170×8 @2" means,
                and the unit each row no longer repeats. */}
            {setsKey ? <Text style={styles.setsKey} testID="session-detail-key">{setsKey}</Text> : null}
            {session.exercises.map((ex, i) => {
              const style = ex.logStyle ?? DEFAULT_LOG_STYLE;
              const line = setLine(ex, style, unitSystem, { keyed: setsKey != null });
              // Warm-up, drop and mobility sets, on a muted line of their own:
              // the "12 sets" tile counts every logged set, and a list of the
              // working ones alone showed nine under it (train-ux H3).
              const others = otherSetCells(ex, style, rowUnitSystem(ex.loadUnit, unitSystem) ?? unitSystem)
                .map((c) => `${t(OTHER_KIND_KEY[c.kind])} ${c.cell}`)
                .join(' · ');
              return (
                // Name over its sets, full width. The name used to borrow the
                // history table's 56pt DATE column, so "Romanian deadlift"
                // broke into four lines beside its numbers (UX_AUDIT S20).
                <View key={`${ex.exerciseId}-${i}`} style={styles.detailExRow} accessible>
                  <Text style={styles.detailExName} numberOfLines={2}>{localizeSeedExerciseName(ex.name, locale)}</Text>
                  {line || !others ? <Text style={styles.detailSets}>{line || t('train.detailNoSets')}</Text> : null}
                  {others ? (
                    <Text style={[styles.detailSets, { color: colors.muted }]} testID={`detail-other-sets-${i}`}>{others}</Text>
                  ) : null}
                </View>
              );
            })}
          </View>

          <SessionSupersetReport sessions={history} session={session} />

          {/* Outlined, not filled (S25 r4 TR-13): this is a page to READ, and
              a black "Edit workout" was the loudest thing on it. */}
          <Touchable
            style={[styles.cancelBtn, { paddingVertical: space.md }]}
            onPress={() => onEdit(session)}
            accessibilityRole="button"
            testID="session-detail-edit"
          >
            <Text style={styles.cancelText}>{t('train.detailEdit')}</Text>
          </Touchable>
          {/* Share is a full row under Edit, icon and label (S25 r19 TRN-29):
              a lone link with 70 pt of nothing under it read as broken
              spacing once Delete moved down. */}
          <Touchable
            style={[styles.cancelBtn, { paddingVertical: space.md, flexDirection: 'row', justifyContent: 'center', gap: space.sm }]}
            onPress={() => onShare(session)}
            accessibilityRole="button"
            testID="session-detail-share"
          >
            <Ionicons name="share-outline" size={18} color={colors.ink} />
            <Text style={styles.cancelText}>{t('train.share')}</Text>
          </Touchable>
          {/* Delete on its own row at the foot, under ONE hairline: the row's
              own top border (S25 r18 TRN-26, r19 TRN-29, r20 TRN-32: a second
              rule View drew two lines with an empty band between). Away from
              the taps people make most. Its confirm names the session and the
              sets it removes. */}
          <View style={styles.manageRow} testID="session-detail-delete-row">
            {/* The editor's destructive row (S25 r20 TRN-34): trash icon and
                "Delete workout", as "🗑 Delete template" is. */}
            <Touchable
              style={styles.moreRemove}
              onPress={() => onDelete(session)}
              accessibilityRole="button"
              testID="session-detail-delete"
            >
              <Ionicons name="trash-outline" size={16} color={colors.danger} />
              <Text style={styles.moreRemoveText}>{t('train.deleteWorkout')}</Text>
            </Touchable>
          </View>
        </ScrollView>
        </View>
      ) : null}
    </BottomSheet>
  );
}

const OTHER_KIND_KEY: Record<'warmup' | 'drop' | 'mobility', I18nKey> = {
  warmup: 'train.kind.warmup',
  drop: 'train.kind.drop',
  mobility: 'train.kind.mobility',
};
