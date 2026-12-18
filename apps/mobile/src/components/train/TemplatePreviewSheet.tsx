import { ScrollView, Text, View } from 'react-native';
import { formatLoad, isWorkingSet, loadUnit, localizeSeedExerciseName, localizeSeedTemplateName } from '@macrolog/core';
import { Touchable } from './Touchable';
import { BottomSheet } from '@/components/BottomSheet';
import { SheetHeader } from '@/components/SheetHeader';
import { useLocale, useT } from '@/i18n';
import { ACCESSIBILITY_FONT_SCALE, useStacked } from '@/lib/font-scale';
import { useThemedStyles } from '@/lib/theme-context';
import { useUnitSystem } from '@/lib/use-unit-system';
import type { WorkoutSet, WorkoutTemplate } from '@/lib/workout';
import { createStyles } from './train-styles';
import { templateExerciseSummary } from './template-draft';

/**
 * A template, looked at before it is run (S25 r4 TR-2): every lift with its
 * "3 × 8 · 170 lb", then **Start Upper A** as the one filled button and Edit
 * as the outlined one under it.
 *
 * A tap on a template card opened the EDITOR — a form of fields and handles
 * for someone who only wanted to see what Upper A holds, or to start it.
 * Strong and Hevy open a preview with Start in it; so does this. The card's
 * own Start (`start-template-*`) still starts in one tap, and the editor is one
 * tap further (`template-preview-edit`).
 *
 * Read-only, so Done alone closes it (S25 r4 TR-8): HIG pairs Done with
 * Cancel where there is something to cancel; here nothing was changed. The
 * same holds for `SessionDetailSheet`, `ExerciseDetailSheet` read-only and the
 * glossaries.
 *
 * Owned by `StartView`, which keeps `tpl` while the sheet closes so the
 * content does not blank mid-animation; its two actions close it first and
 * run once it has gone (`afterSheet`).
 */
export function TemplatePreviewSheet({
  visible,
  tpl,
  sub,
  onClose,
  onStart,
  onEdit,
  lastSets,
  startLoad,
}: {
  visible: boolean;
  tpl: WorkoutTemplate | null;
  /** A lift's sets from its last session — what the editor's card reads its
   *  "3 × 8" from (S25 r5 TR-2). */
  lastSets?: (exerciseId: string) => readonly WorkoutSet[];
  /** The load a session started now opens this lift at, and the template's
   *  when the two differ (core `sessionStartLoad`, S25 r7 TRN-1): the preview
   *  said 170 and the session opened at 175. */
  startLoad?: (row: WorkoutTemplate['exercises'][number]) => { load: number | undefined; from?: number } | null;
  /** The card's own summary line ("3 exercises · 9 sets · ≈ 18 min · …"). */
  sub: string;
  onClose: () => void;
  onStart: (tpl: WorkoutTemplate) => void;
  onEdit: (tpl: WorkoutTemplate) => void;
}) {
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createStyles);
  const unitSystem = useUnitSystem();
  // At accessibility sizes the buttons scroll with the list (UX r6
  // r-template-card-P-IOS-01-1): fixed under it, two-line Start and Edit
  // took the whole sheet at AX5, the list got no height and "Edit template"
  // was cut off.
  const footerInList = useStacked(ACCESSIBILITY_FONT_SCALE);
  const footer = tpl ? (
    <View style={styles.finishFooter} testID="template-preview-footer">
      <Touchable
        style={[styles.finishBtn, styles.finishFooterBtn]}
        onPress={() => onStart(tpl)}
        accessibilityRole="button"
        testID="template-preview-start"
      >
        <Text style={styles.finishText}>{t('train.startNamed', { name: localizeSeedTemplateName(tpl.name, locale, tpl.seedKey) })}</Text>
      </Touchable>
      <Touchable
        style={styles.cancelBtn}
        onPress={() => onEdit(tpl)}
        accessibilityRole="button"
        testID="template-preview-edit"
      >
        <Text style={styles.cancelText}>{t('train.editTemplate')}</Text>
      </Touchable>
    </View>
  ) : null;
  return (
    <BottomSheet native visible={visible && tpl != null} onClose={onClose} contentStyle={styles.sheetBody} maxHeight="85%">
      {tpl ? (
        <View style={styles.sheetStack}>
          <SheetHeader
            title={localizeSeedTemplateName(tpl.name, locale, tpl.seedKey)}
            trailing={{ label: t('common.done'), onPress: onClose, testID: 'template-preview-done' }}
          />
          <ScrollView
            nestedScrollEnabled
            style={styles.finishScrollFill}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.starterList}
            testID="template-preview"
          >
            {sub ? <Text style={styles.sheetHint}>{sub}</Text> : null}
            {tpl.exercises.map((ex, i) => {
              // The editor card's own line (S25 r5 TR-2), not a second summary,
              // at the load the session will open at (S25 r7 TRN-1): "175 lb ↑"
              // where the template says 170, so Start shows what was previewed.
              const start = startLoad?.(ex) ?? null;
              const moved = start?.from != null && start.load != null ? { load: start.load, from: start.from } : null;
              const shown = moved ? atLoad(ex, moved.load, moved.from) : ex;
              const base = templateExerciseSummary(shown, lastSets?.(ex.exerciseId) ?? [], t, locale, unitSystem, loadUnit(unitSystem));
              // Said in words (S25 r8 TRN-4): a bare ↑ beside 175 did not say
              // why the editor shows 170 — "175 lb · up from 170 lb".
              const why = moved
                ? t(moved.load > moved.from ? 'train.preview.upFrom' : 'train.preview.downFrom', { from: formatLoad(moved.from, unitSystem) })
                : null;
              const line = why ? `${base} · ${why}` : base;
              const spoken = why ? `${base}, ${why}` : base;
              return (
                <View
                  key={`${ex.exerciseId}-${i}`}
                  style={styles.starterPreviewRow}
                  accessible
                  accessibilityLabel={`${localizeSeedExerciseName(ex.name, locale)}, ${spoken}`}
                  testID={`template-preview-row-${i}`}
                >
                  {/* The prescription goes UNDER the name, at every text size
                      and locale (UX r5 ignia-r-template-card-M-TRUNC-1-1):
                      side by side, es-PR's "3 × 8 · 180 lb · por encima de la
                      plantilla (170 lb)" took the row and "Bench Press" broke
                      letter by letter. */}
                  <View style={{ flex: 1 }} testID={`template-preview-col-${i}`}>
                    <Text style={styles.histDate} testID={`template-preview-name-${i}`}>{localizeSeedExerciseName(ex.name, locale)}</Text>
                    <Text style={[styles.histSub, { fontVariant: ['tabular-nums'] }]} testID={`template-preview-line-${i}`}>{line}</Text>
                  </View>
                </View>
              );
            })}
            {footerInList ? footer : null}
          </ScrollView>
          {footerInList ? null : footer}
        </View>
      ) : null}
    </BottomSheet>
  );
}

/** A template row with its working sets at `load` where they held the
 *  template's `from` (or nothing) — what `seedCallLoad` does to a started
 *  session's sets, so the line reads as the session will. */
function atLoad<E extends WorkoutTemplate['exercises'][number]>(ex: E, load: number, from: number): E {
  const same = (w: number | undefined) => w == null || Math.abs(w - from) < 0.01;
  return {
    ...ex,
    targetLoad: load,
    plannedSets: ex.plannedSets.map((p) => (isWorkingSet(p as WorkoutSet) && same(p.weight) ? { ...p, weight: load } : p)),
  };
}
