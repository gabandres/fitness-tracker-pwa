import { ScrollView, Text, View } from 'react-native';
import { loadUnit } from '@macrolog/core';
import { Touchable } from './Touchable';
import { BottomSheet } from '@/components/BottomSheet';
import { SheetHeader } from '@/components/SheetHeader';
import { useLocale, useT } from '@/i18n';
import { useStacked } from '@/lib/font-scale';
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
}: {
  visible: boolean;
  tpl: WorkoutTemplate | null;
  /** A lift's sets from its last session — what the editor's card reads its
   *  "3 × 8" from (S25 r5 TR-2). */
  lastSets?: (exerciseId: string) => readonly WorkoutSet[];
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
  // Large text: a lift's prescription goes under its name.
  const stacked = useStacked();
  return (
    <BottomSheet native visible={visible && tpl != null} onClose={onClose} contentStyle={styles.sheetBody} maxHeight="85%">
      {tpl ? (
        <View style={styles.sheetStack}>
          <SheetHeader
            title={tpl.name}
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
              // The editor card's own line (S25 r5 TR-2), not a second summary.
              const line = templateExerciseSummary(ex, lastSets?.(ex.exerciseId) ?? [], t, locale, unitSystem, loadUnit(unitSystem));
              return (
                <View
                  key={`${ex.exerciseId}-${i}`}
                  style={styles.starterPreviewRow}
                  accessible
                  accessibilityLabel={`${ex.name}, ${line}`}
                  testID={`template-preview-row-${i}`}
                >
                  {stacked ? (
                    <View style={{ flex: 1 }}>
                      <Text style={styles.histDate}>{ex.name}</Text>
                      <Text style={styles.histSub}>{line}</Text>
                    </View>
                  ) : (
                    <>
                      <Text style={[styles.histDate, { flex: 1 }]}>{ex.name}</Text>
                      <Text style={[styles.histSub, { fontVariant: ['tabular-nums'] }]}>{line}</Text>
                    </>
                  )}
                </View>
              );
            })}
          </ScrollView>
          <View style={styles.finishFooter}>
            <Touchable
              style={[styles.finishBtn, styles.finishFooterBtn]}
              onPress={() => onStart(tpl)}
              accessibilityRole="button"
              testID="template-preview-start"
            >
              <Text style={styles.finishText}>{t('train.startNamed', { name: tpl.name })}</Text>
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
        </View>
      ) : null}
    </BottomSheet>
  );
}
