import { useEffect, useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Touchable } from './Touchable';
import Ionicons from '@/components/Icon';
import { STARTER_TEMPLATES, type SeedTemplate, atPace, estimateTemplateDuration, findSeedExercise, seedTemplateName } from '@macrolog/core';
import { BottomSheet } from '@/components/BottomSheet';
import { ScrollEdgeFade } from '@/components/ScrollEdgeFade';
import { SheetHeader } from '@/components/SheetHeader';
import { showToast } from '@/components/Toast';
import type { TrainState } from '@/hooks/useTrain';
import { type I18nKey, useLocale, useT } from '@/i18n';
import { announce } from '@/lib/a11y';
import * as haptics from '@/lib/haptics';
import { captureError } from '@/lib/sentry';
import { useStacked } from '@/lib/font-scale';
import { useSheetHiddenBelow } from '@/lib/sheet-detent';
import { useTheme, useThemedStyles } from '@/lib/theme-context';
import type { WorkoutTemplate } from '@/lib/workout';
import { createStyles } from './train-styles';
import { isClusterSeed, orderStarters, prescriptionText, starterExerciseName, starterPreview } from './template-draft';
import { countsLine, durationMinutes, equipmentNeeded, rowsBelow } from './train-summary';

/** The shipped starter splits — the cold-start helper. */
/** What a starter IS, in one plain line under its name (UX_AUDIT S24-13):
 *  the muscles and the sets × reps. The seed's own `notes` are English and say
 *  "@ RIR 1–2". The cluster split keeps its "advanced" tag instead. */
const STARTER_DESC: Partial<Record<string, I18nKey>> = {
  'push-day': 'train.starterDesc.push',
  'pull-day': 'train.starterDesc.pull',
  'leg-day': 'train.starterDesc.legs',
  'full-body': 'train.starterDesc.fullBody',
  'mobility-reset': 'train.starterDesc.mobility',
};

/** The three starters that make a whole plan together. */
const PPL_KEYS = ['push-day', 'pull-day', 'leg-day'] as const;
const PPL_BUSY = 'bundle-ppl';

/** Android at the lower detent: lifts the pinned Add onto the visible part,
 *  as Finish's footer does (`lib/sheet-detent.ts`). */
function StarterBelowFold() {
  const hidden = useSheetHiddenBelow();
  return hidden > 0 ? <View style={{ height: hidden }} /> : null;
}

export function StarterTemplatesSheet({
  visible,
  train,
  onClose,
  onEditTemplate,
  pace = null,
}: {
  visible: boolean;
  /** The lifter's own pace against the formula (core `personalPace`, S25 r7
   *  TRN-8): "≈ 32 min" for 17 sets sat beside "usually 61 min" for 9. */
  pace?: number | null;
  train: Pick<TrainState, 'templates' | 'cloneStarterTemplate'>;
  onClose: () => void;
  /** Open a just-added starter in the editor — the toast's "Edit". Without
   *  it the toast confirms the add and offers nothing. */
  onEditTemplate?: (tpl: WorkoutTemplate) => void;
}) {
  const t = useT();
  const styles = useThemedStyles(createStyles);
  const locale = useLocale();
  const { colors, scheme } = useTheme();
  // Large text: a lift's set count goes under its name (S25 AX5).
  const stacked = useStacked();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  /** The starter whose every lift is on show (S25 Train-12): a row listed
   *  three names and "+3", and nothing showed the rest before Add. */
  const [previewKey, setPreviewKey] = useState<string | null>(null);
  // The preview's lifts still below the fold (S25 r27 TRN-53): "+2 more"
  // over the list's foot until they are scrolled into sight.
  const previewScroll = useRef<ScrollView>(null);
  const previewGeo = useRef<{ bottoms: (number | undefined)[]; offset: number; viewport: number }>({ bottoms: [], offset: 0, viewport: 0 });
  const [previewBelow, setPreviewBelow] = useState(0);
  const recountBelow = () => {
    const g = previewGeo.current;
    setPreviewBelow(rowsBelow(g.bottoms, g.offset, g.viewport));
  };
  const openPreview = (key: string) => {
    previewGeo.current = { bottoms: [], offset: 0, viewport: 0 };
    setPreviewBelow(0);
    setPreviewKey(key);
  };
  /** The latest list, for the toast's Edit: the clone lands through the
   *  templates listener after the sheet has closed. */
  const templatesRef = useRef(train.templates);
  useEffect(() => {
    templatesRef.current = train.templates;
  }, [train.templates]);

  // Hide starters the user has already cloned (matched by stable seedKey, so
  // it holds across a locale switch). Falls back to the localized name for
  // clones made before seedKey existed.
  const cloned = new Set<string>();
  for (const tpl of train.templates) {
    if (tpl.seedKey) cloned.add(tpl.seedKey);
  }
  const available = orderStarters(STARTER_TEMPLATES.filter(
    (seed) =>
      !cloned.has(seed.key) &&
      !train.templates.some((tpl) => !tpl.seedKey && tpl.name.toLowerCase() === seedTemplateName(seed, locale).toLowerCase()),
  ));

  useEffect(() => {
    if (visible) {
      setBusyKey(null);
      setPreviewKey(null);
    }
  }, [visible]);

  async function use(seed: SeedTemplate) {
    if (busyKey) return;
    haptics.tap();
    setBusyKey(seed.key);
    const name = seedTemplateName(seed, locale);
    let added = false;
    try {
      await train.cloneStarterTemplate(seed);
      added = true;
    } catch (e) {
      // It had no `catch` (Train review bug 7): a refused write was an
      // unhandled rejection and a button stuck on "Saving…".
      haptics.warning();
      showToast(t('train.starterErr'));
      captureError(e, { where: 'train.cloneStarterTemplate' });
    }
    // After the try/catch, not in a `finally`: React Compiler cannot lower a
    // `finally` and skips the whole component. Nothing above can throw past
    // the catch, so this still runs on both paths.
    setBusyKey(null);
    if (!added) return;
    onClose();
    // Said, and shown: the sheet closing was the only sign it worked
    // (H9/T19). The Edit action is the next thing a starter is for. Outside
    // the `try` for the same compiler reason: it cannot lower a conditional
    // expression inside one.
    const msg = t('train.starterAdded', { name });
    const edit = onEditTemplate;
    showToast(msg, edit ? {
      action: {
        label: t('common.edit'),
        onPress: () => {
          const tpl = templatesRef.current.find((x) => x.seedKey === seed.key);
          if (tpl) edit(tpl);
        },
      },
    } : undefined);
    announce(msg);
  }

  // A plan, not three separate adds (S24-13): offered while all three are
  // still available. Added LAST FIRST: the template list is newest-first and
  // "Next up" takes the first never-done one (`nextTemplateUp`), so Push Day
  // has to be the newest for the plan to start with it, then Pull, then Legs.
  const ppl = PPL_KEYS.map((k) => available.find((s) => s.key === k));
  const pplSeeds = ppl.every((s) => s != null) ? (ppl as SeedTemplate[]) : null;

  async function addBundle(seeds: SeedTemplate[]) {
    if (busyKey) return;
    haptics.tap();
    setBusyKey(PPL_BUSY);
    let added = 0;
    try {
      for (const seed of [...seeds].reverse()) {
        await train.cloneStarterTemplate(seed);
        added++;
      }
    } catch (e) {
      haptics.warning();
      showToast(t('train.starterErr'));
      captureError(e, { where: 'train.cloneStarterBundle' });
    }
    setBusyKey(null);
    if (added === 0) return;
    onClose();
    // A partial add already said so (the error toast above).
    if (added < seeds.length) return;
    const msg = t('train.bundle.pplAdded');
    showToast(msg);
    announce(msg);
  }

  const previewSeed = previewKey ? available.find((s) => s.key === previewKey) ?? null : null;
  if (previewSeed) {
    const name = seedTemplateName(previewSeed, locale);
    const descKey = STARTER_DESC[previewSeed.key];
    // What the workout comes to (S25 r5 TR-8), under the list: the sheet
    // keeps its detent and the list ended half way down it.
    const setTotal = previewSeed.exercises.reduce((n, ex) => n + ex.plannedSets.length, 0);
    const minutes = atPace(estimateTemplateDuration({
      exercises: previewSeed.exercises.map((ex) => ({
        exerciseId: ex.key,
        name: findSeedExercise(ex.key)?.name ?? ex.key,
        plannedSets: ex.plannedSets,
      })),
    } as unknown as Parameters<typeof estimateTemplateDuration>[0], (id) => findSeedExercise(id)?.muscles).minutes, pace);
    const totals = [
      countsLine({ exercises: previewSeed.exercises.length, sets: setTotal }, t),
      minutes > 0 ? t('train.tplMinutes', { d: durationMinutes(minutes, t) }) : null,
    ].filter(Boolean).join(' · ');
    // The kit, from the library's English names (`inferEquipment` reads those).
    const needs = equipmentNeeded(previewSeed.exercises.map((ex) => findSeedExercise(ex.key)?.name ?? ex.key), t);
    return (
      <BottomSheet native visible={visible} onClose={onClose} contentStyle={styles.sheetBody} maxHeight="80%">
        <SheetHeader
          title={name}
          leading={{ label: t('train.starterBack'), onPress: () => setPreviewKey(null), testID: 'starter-preview-back' }}
        />
        <ScrollView
          ref={previewScroll}
          nestedScrollEnabled
          style={styles.finishScrollFill}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.starterList}
          onLayout={(e) => {
            previewGeo.current.viewport = e.nativeEvent.layout.height;
            recountBelow();
          }}
          onScroll={(e) => {
            previewGeo.current.offset = e.nativeEvent.contentOffset.y;
            recountBelow();
          }}
          scrollEventThrottle={32}
          testID="starter-preview"
        >
          {descKey ? <Text style={styles.sheetHint}>{keepRangesWhole(t(descKey))}</Text> : null}
          {/* The numbers' key (S25 r5 TR-8): "3 × 8" with nothing saying
              which number is which. */}
          <View
            style={[styles.starterKeyRow, stacked && { justifyContent: 'flex-start' }]}
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
          >
            <Text style={styles.starterKeyText} testID="starter-preview-key">{t('train.starterSetsReps')}</Text>
          </View>
          {previewSeed.exercises.map((ex, i) => {
            const lib = findSeedExercise(ex.key);
            const exName = lib ? starterExerciseName(lib, locale) : ex.key;
            // "3 × 12", not "3 sets" (S25 r4 TR-11): what the session will
            // offer, the template editor's own numbers once it is added.
            const sets = prescriptionText(t, locale, { ...ex, logStyle: lib?.logStyle });
            return (
              <View
                key={`${ex.key}-${i}`}
                style={styles.starterPreviewRow}
                accessible
                accessibilityLabel={`${exName}, ${sets}`}
                onLayout={(e) => {
                  previewGeo.current.bottoms[i] = e.nativeEvent.layout.y + e.nativeEvent.layout.height;
                  recountBelow();
                }}
                testID={`starter-preview-row-${i}`}
              >
                <Ionicons name="barbell-outline" size={16} color={colors.muted} />
                {stacked ? (
                  <View style={{ flex: 1 }}>
                    <Text style={styles.histDate}>{exName}</Text>
                    <Text style={styles.histSub}>{sets}</Text>
                  </View>
                ) : (
                  <>
                    <Text style={[styles.histDate, { flex: 1 }]}>{exName}</Text>
                    <Text style={styles.histSub}>{sets}</Text>
                  </>
                )}
              </View>
            );
          })}
          <View style={styles.starterTotals} accessible testID="starter-preview-totals">
            <Ionicons name="time-outline" size={16} color={colors.muted} />
            <Text style={[styles.histSub, { flex: 1 }]}>{totals}</Text>
          </View>
          {/* What it takes (S25 r6 TR-10): the lower part of the sheet stood
              empty, and a beginner choosing a starter wants to know whether
              their gym has the kit. */}
          {needs ? (
            <View style={styles.starterTotals} accessible testID="starter-preview-needs">
              <Ionicons name="barbell-outline" size={16} color={colors.muted} />
              <Text style={[styles.histSub, { flex: 1 }]}>{t('train.starterNeeds', { list: needs })}</Text>
            </View>
          ) : null}
        </ScrollView>
        {/* The lifts still below the fold, over the list's foot (TRN-53): with
            four rows exactly filling the view, only a hairline said there
            were six. The list fades into it; a tap scrolls to the rest. */}
        <ScrollEdgeFade color={scheme === 'dark' ? colors.card : colors.paper} visible={previewBelow > 0} testID="starter-preview-fade" />
        {previewBelow > 0 ? (
          <View style={styles.starterMoreWrap} pointerEvents="box-none">
            <Touchable
              style={styles.starterMore}
              onPress={() => previewScroll.current?.scrollToEnd({ animated: true })}
              hitSlop={8}
              accessibilityRole="button"
              testID="starter-preview-more"
            >
              <Text style={styles.starterMoreText}>{t('train.starterMoreBelow', { n: previewBelow })}</Text>
              <Ionicons name="chevron-down" size={14} color={colors.muted} />
            </Touchable>
          </View>
        ) : null}
        {/* Pinned under the list, full width and centred, and named (S25 r3
            TR-5): a left-aligned "Add" ended the list with half the sheet
            blank under it. The sheet keeps the list's detent, so the one
            action sits where the thumb is rather than wherever the list ends. */}
        <View style={styles.finishFooter}>
          <Touchable
            style={[styles.finishBtn, styles.finishFooterBtn]}
            onPress={() => use(previewSeed)}
            disabled={busyKey != null}
            accessibilityRole="button"
            accessibilityState={{ disabled: busyKey != null, busy: busyKey === previewSeed.key }}
            testID={`starter-preview-add-${previewSeed.key}`}
          >
            <Text style={styles.finishText}>
              {busyKey === previewSeed.key ? t('common.saving') : t('train.starterAddNamed', { name })}
            </Text>
          </Touchable>
          <StarterBelowFold />
        </View>
      </BottomSheet>
    );
  }

  // One starter's row; the list draws two groups of them (TRN-12).
  const starterRow = (seed: SeedTemplate) => {
    const name = seedTemplateName(seed, locale);
    const descKey = STARTER_DESC[seed.key];
    // "8–12" never parts at its dash (TRN-12: "8–" / "12 reps").
    // The label keeps the plain text: a joiner is nothing to a screen reader.
    const spokenDesc = descKey ? t(descKey) : null;
    const desc = spokenDesc ? keepRangesWhole(spokenDesc) : null;
    const count = `${seed.exercises.length} ${seed.exercises.length === 1 ? t('train.exerciseOne') : t('train.exerciseMany')}`;
    const preview = starterPreview(seed, locale);
    const advanced = isClusterSeed(seed);
    return (
      <View key={seed.key} style={[styles.tplRow, stacked && styles.tplRowStacked]} testID={`starter-row-${seed.key}`}>
        {/* The row's content is its LABEL, one stop: it sat in the Add
            button's hint, so with hints off a starter was only "Add
            Push Day" — what H8 fixed on the template cards (H-N8). */}
        <Touchable
          style={[styles.tplMain, stacked && styles.tplMainStacked]}
          onPress={() => openPreview(seed.key)}
          accessibilityRole="button"
          accessibilityLabel={[name, advanced ? t('train.starterAdvanced') : null, spokenDesc, count, preview].filter(Boolean).join(', ')}
          accessibilityHint={t('train.starterPreviewHint')}
          testID={`starter-info-${seed.key}`}
        >
          <Text style={styles.histDate}>{name}</Text>
          {advanced ? (
            // A sibling's line (S25 r3 TR-14): the teal capitals read
            // as a badge none of the other starters had — and in the
            // siblings' own weight (r5 TR-7), not a bolder one.
            <Text style={styles.histSub} testID={`starter-advanced-${seed.key}`}>{t('train.starterAdvanced')}</Text>
          ) : null}
          {desc ? <Text style={styles.histSub} testID={`starter-desc-${seed.key}`}>{desc}</Text> : null}
          {/* ONE line, "6 exercises · See all" (S25 r4 TR-10): three
              names cut mid-word and a "+3" made the card five lines, and
              the lifts are one tap away in full. The names stay in the
              spoken label. */}
          <Text style={styles.histSub} testID={`starter-preview-${seed.key}`}>
            {`${count} · `}
            <Text style={{ color: colors.teal, fontWeight: '600' }}>{t('train.starterSeeAll')}</Text>
          </Text>
        </Touchable>
        {/* Outlined (S25 r5 TR-7): seven equal black "Add"s gave the
            sheet no first choice. "Add all 3", the plan, is the one
            filled button. */}
        <Touchable
          style={[styles.tplStart, styles.starterAddOutline, stacked && styles.tplStartStacked]}
          onPress={() => use(seed)}
          disabled={busyKey != null}
          accessibilityRole="button"
          accessibilityLabel={`${t('train.starterAdd')} ${name}`}
          testID={`use-starter-${seed.key}`}
        >
          <Text style={[styles.tplStartText, styles.starterAddOutlineText]}>{busyKey === seed.key ? t('common.saving') : t('train.starterAdd')}</Text>
        </Touchable>
      </View>
    );
  };

  return (
    <BottomSheet native visible={visible} onClose={onClose} contentStyle={styles.sheetBody} maxHeight="80%">
      {/* A visible way out, outside the scroll (H7): the sheet opens full
          height with only a grabber. */}
      <SheetHeader
        title={t('train.starterTitle')}
        trailing={{ label: t('common.done'), onPress: onClose, testID: 'starters-done' }}
      />
      {/* `styles.list`'s gap, applied to the SCROLL CONTENT. The rows were
          mapped straight into the ScrollView, so nothing separated them and
          five bordered cards read as one striped block — while the
          identical `tplRow` on the Train screen itself sits inside
          `styles.list` and is spaced. The gap belongs to the container, not
          to `tplRow`: putting a margin on the row would double the spacing
          in the list that is already correct. */}
      <ScrollView
        nestedScrollEnabled
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.starterList}
      >
        <Text style={styles.sheetHint}>{t('train.starterHint')}</Text>
        {available.length === 0 ? (
          <Text style={styles.sheetEmpty}>{t('train.starterAllCloned')}</Text>
        ) : null}
        {pplSeeds ? (
          <View style={styles.tplRow} testID="starter-bundle-ppl">
            <View
              style={styles.tplMain}
              accessible
              accessibilityLabel={`${t('train.bundle.pplTitle')}, ${t('train.bundle.pplBody')}`}
            >
              <Text style={styles.histDate}>{t('train.bundle.pplTitle')}</Text>
              <Text style={styles.histSub}>{t('train.bundle.pplBody')}</Text>
            </View>
            <Touchable
              style={styles.tplStart}
              onPress={() => addBundle(pplSeeds)}
              disabled={busyKey != null}
              accessibilityRole="button"
              accessibilityLabel={`${t('train.bundle.addAll')}, ${t('train.bundle.pplTitle')}`}
              testID="use-bundle-ppl"
            >
              <Text style={styles.tplStartText}>{busyKey === PPL_BUSY ? t('common.saving') : t('train.bundle.addAll')}</Text>
            </Touchable>
          </View>
        ) : null}
        {/* The everyday splits first; the cluster split under its own
            "Advanced" heading (S25 r7 TRN-12), where "(Cluster) / Advanced:
            hard sets plus short mini-sets" sat among the beginner rows. */}
        {available.filter((seed) => !isClusterSeed(seed)).map(starterRow)}
        {available.some(isClusterSeed) ? (
          <Text style={styles.starterGroup} accessibilityRole="header" testID="starter-group-advanced">
            {t('train.starterAdvancedGroup')}
          </Text>
        ) : null}
        {available.filter(isClusterSeed).map(starterRow)}
        <View style={{ height: 24 }} />
      </ScrollView>
    </BottomSheet>
  );
}

/** A number range ("8–12") joined at its dash, so a line never breaks
 *  inside it: U+2060 WORD JOINER on both sides of the en dash. */
export function keepRangesWhole(text: string): string {
  return text.replace(/(\d)\s?–\s?(\d)/g, '$1\u2060–\u2060$2');
}
