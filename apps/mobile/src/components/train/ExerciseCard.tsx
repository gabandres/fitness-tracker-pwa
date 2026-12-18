import Ionicons from '@/components/Icon';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { Touchable } from './Touchable';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import {
  barFor,
  computePlateLoad,
  previousHistory,
  rowUnitSystem,
  rangeNudge,
  gymLoadHint,
  dualLoadText,

  flatRepsWarning,
  formatLoad,
  generateWarmup,
  lastSetRirRequired,
  loadUnit,
  platesFor,
  previousCell,
  previousSets,
  expectedReps,
  previousToAccept,
  setBeatsBest,
  setRowLabels,
  structureOf,
  suggestProgression,
  toDisplayLoad,
  targetRirOf,
  type ReentryRule,
  localizeSeedCues,
  localizeSeedExerciseName,
} from '@macrolog/core';
import {
  DEFAULT_LOG_STYLE,
  isTickedSet,
  type Exercise,
  type SessionExercise,
  type TemplateExercise,
  type WorkoutSession,
  type WorkoutSet,
} from '@/lib/workout';
import type { TrainState } from '@/hooks/useTrain';
import type { LoadUnit } from '@macrolog/core/workout';
import { RecommendationNote } from '@/components/train/RecommendationNote';
import { unitSwitchInline } from '@/components/train/train-shared';
import { useLocale, useT } from '@/i18n';
import { plural } from '@/i18n/grammar';
import { formatDecimal } from '@/lib/entry-input';
import { reentryNote, reentryTargetRir } from '@/lib/reentry-note';
import * as haptics from '@/lib/haptics';
import { cardLayout } from '@/lib/motion';
import { useTheme, useThemedStyles } from '@/lib/theme-context';
import { useUnitSystem } from '@/lib/use-unit-system';
import { space } from '@/theme';
import type { InputChain } from './input-chain';
import { SetRow } from './SetRow';
import { activationIssueKey, calibrationRaiseFor, lastHint, lastHintA11y, liftUsesRir, loadTargetIndices, recommendationFor, sideRecommendationsFor, spokenDuration, untouchedLoad } from './train-summary';
import { createStyles } from './train-styles';
import { MenuButton, type MenuButtonAction } from '@/components/MenuButton';

/** The open card's body fading in and out. Module constants: an inline
 *  `FadeIn.duration(160)` builds a new animation object on every render of
 *  every card, and the session re-renders on each set edit. */
const BODY_ENTER = FadeIn.duration(160);
const BODY_EXIT = FadeOut.duration(120);

export interface ExerciseCardProps {
  exercise: SessionExercise;
  exerciseIndex: number;
  /** "A1", from the session's REAL groups (core `supersetTags`) — absent when
   *  straight, or when a partner was removed and this lift now runs alone. */
  supersetTag?: string;
  /** The other members' names, for the screen-reader label. */
  supersetPartners?: string;
  /** The running rest leads into this card. */
  upNext?: boolean;
  collapsed: boolean;
  /** The two data fields the history and the engine read — passed as data,
   *  not as the whole hook result, so this card can be memoized. */
  recentSessions: readonly WorkoutSession[];
  catalog: readonly Exercise[];
  /** The template row this exercise was started from, if any. */
  templateRow: TemplateExercise | undefined;
  /** The session's template: the call reads its own lineage first. */
  templateId?: string;
  /** Best estimated-1RM on record, for the rows' "PR" badges. */
  best?: number;
  /** The weekly volume rules allow one more cluster for this lift's muscle —
   *  offered at the rep cap. Primitives, not an extras object, so the memo
   *  holds across the session's renders. */
  volumeAllowsCluster?: boolean;
  /** The stall checklist's facts: recent average sleep, and the mini-set rest
   *  this lift is prescribed. Absent → "no data". */
  sleepHours?: number;
  restMiniSec?: number;
  /** A deload session (Program v2.1): no engine call, no bump — the
   *  template's loads at RIR 3 — and a line that says so. */
  deload?: boolean;
  /** A re-entry session (travel mode, core `reentry.ts`): like a deload, no
   *  engine call and no bump — loads −10 % at RIR 2 — and a line that says so. */
  reentry?: 'travel' | 'post-travel';
  /** The session's frozen re-entry rule (core `reentry-rule.ts`). */
  reentryRule?: ReentryRule;
  platesOpen: boolean;
  largeText: boolean;
  dispatch: TrainState['dispatch'];
  commitActive: TrainState['commitActive'];
  chain: InputChain;
  onToggle: (exerciseIndex: number) => void;
  onOpenMenu: (exerciseIndex: number) => void;
  /** The ⋯ rows as a native pull-down (S20). Only the open card gets them, so
   *  the memoised closed cards are not re-rendered by a new array each pass. */
  menuActions?: MenuButtonAction[];
  /** `rirOnly`: open the quick RIR picker (a required last set's tick). */
  onOpenSetSheet: (exerciseIndex: number, setIndex: number, opts?: { rirOnly?: boolean }) => void;
  onOpenLift: (exerciseIndex: number) => void;
  /** `logged`: "Set 2 logged, 190 lb, 8 reps." — spoken with the rest. */
  onSetDone: (exerciseIndex: number, setIndex: number, info: { pr: boolean; complete: boolean; logged?: string }) => void;
  /** Remove one set, with the session's Undo. */
  onRemoveSet: (exerciseIndex: number, setIndex: number) => void;
  /** The kg / lb switch: the row reads in `unit`, remembered for the lift at
   *  this gym (core `gym-units.ts`). */
  onSwitchUnit?: (exerciseIndex: number, unit: LoadUnit) => void;
}

/**
 * One exercise of the live session: its head (name, progress, ⋯), the
 * engine's call, and the set table.
 *
 * Memoized with data-and-callback props (Train review item 29). Its sheets —
 * the set sheet, the ⋯ menu, lift settings — are the SESSION's, one each,
 * opened through the callbacks here (item 31); each card used to mount its
 * own three, and every set row its own set sheet.
 */
export const ExerciseCard = memo(function ExerciseCard({
  exercise: ex,
  exerciseIndex,
  supersetTag: pairTag,
  supersetPartners,
  upNext,
  collapsed,
  recentSessions,
  catalog,
  templateRow,
  templateId,
  best,
  volumeAllowsCluster,
  sleepHours,
  restMiniSec,
  deload = false,
  reentry,
  reentryRule,
  platesOpen,
  largeText,
  dispatch,
  commitActive,
  chain,
  onToggle,
  onOpenMenu,
  menuActions,
  onOpenSetSheet,
  onSetDone,
  onRemoveSet,
  onSwitchUnit,
}: ExerciseCardProps) {
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createStyles);
  // A row in another unit (a gym's kg rack) shows and takes that unit.
  const accountUnits = useUnitSystem();
  const unitSystem = rowUnitSystem(ex.loadUnit, accountUnits) ?? 'us';
  const { colors } = useTheme();
  const style = ex.logStyle ?? DEFAULT_LOG_STYLE;
  const setLabels = useMemo(() => setRowLabels(ex.sets), [ex.sets]);

  // Set progress drives the collapsed-row badge (a check when every set is
  // ticked, else "done/total") so a long session stays scannable at a glance.
  // Ticked, not typed: reps entered ahead of the tick are not a finished set.
  const totalSets = ex.sets.length;
  const loggedCount = ex.sets.filter((s) => isTickedSet(s, style)).length;
  const allDone = totalSets > 0 && loggedCount === totalSets;

  // "Last time" ghost + deterministic +load bump. The progression rule is
  // snapshotted from the source template onto the session exercise (ad-hoc
  // exercises carry none → ghost only, no bump). Memoized: it walks history,
  // and it ran on every keystroke in the session (Train review item 29).
  const history = useMemo(
    () => previousHistory(recentSessions, { exerciseId: ex.exerciseId, awayGym: ex.awayGym, linkedHome: ex.linkedHome }),
    [recentSessions, ex.exerciseId, ex.awayGym, ex.linkedHome],
  );
  // A calibration session shows the linked home history for reference; it is
  // no basis for a load bump.
  const sug = useMemo(
    () => suggestProgression(history, ex.calibration ? undefined : ex.progression, style),
    [history, ex.calibration, ex.progression, style],
  );
  const ghost = lastHint(sug, style, t, unitSystem);
  const ghostA11y = lastHintA11y(sug, style, t, unitSystem, locale);
  const bumpTo = sug.bumped ? sug.suggestedWeight : undefined;
  // The progression engine's call. On a clustered lift it REPLACES the
  // double-progression bump and the blocked note below (it subsumes both: the
  // validity gate is its layer 1, the rep-range rules its layer 2). A straight-set lift gets
  // `action: 'none'` and keeps exactly what it had. `ex` is in the deps whole:
  // an ad-hoc lift's own sets decide whether it is clustered, and the memo
  // used to omit them and serve a stale call (Train review bug 11).
  const rec = useMemo(
    () =>
      recommendationFor({ recentSessions, catalog, templateId }, ex.exerciseId, templateRow, ex, {
        volumeAllowsCluster,
        stallContext: {
          ...(sleepHours != null ? { sleepHours } : {}),
          ...(restMiniSec != null ? { restMiniSec } : {}),
        },
      }),
    [recentSessions, catalog, templateId, ex, templateRow, volumeAllowsCluster, sleepHours, restMiniSec],
  );
  // Program v2: an L/R lift is two tracks — each side's own call.
  const sideRecs = useMemo(
    () => sideRecommendationsFor({ recentSessions, catalog, templateId }, ex.exerciseId, templateRow, ex),
    [recentSessions, catalog, templateId, ex, templateRow],
  );
  const engineHasCall = rec.action !== 'none';
  // A deload or a re-entry session: nothing here is read, so nothing prompts.
  const quiet = deload || reentry != null;
  const catalogEx = catalog.find((e) => e.id === ex.exerciseId) ?? null;
  // Seeded names/cues were stored in the language active when they were
  // cloned; show them in the current one while untouched (core
  // `seed-display.ts`). Display only: `ex.name` still feeds every lookup.
  const displayName = localizeSeedExerciseName(ex.name, locale, catalogEx?.seedKey);
  // The mid-session calibration prompt (S-v2, 2026-10-24; core
  // `calibrationRaise`): the first session of a new straight row, set 1 three
  // or more past the top of the range → offer the engine's next step for the
  // rest of today's sets. Never in a deload week. "Not now" holds for this
  // card; a later set 1 value does not bring it back.
  const calib = useMemo(
    () => (quiet ? null : calibrationRaiseFor({ recentSessions, catalog }, ex.exerciseId, templateRow, ex)),
    [quiet, recentSessions, catalog, ex, templateRow],
  );
  const [calibDismissed, setCalibDismissed] = useState(false);
  // Last session's sets, positionally — row 3 compares against row 3. This is
  // the PREVIOUS column every competitor puts on every row and this app had
  // only as one aggregate line at the card head.
  const prevSets = useMemo(() => previousSets(history), [history]);
  // The RIR column only where this lift uses RIR (S23-5 / F8) — never hiding
  // a value already logged (`liftUsesRir`).
  // RIR required on the last working set (S-v2, 2026-10-24; core
  // `lastSetRirRequired`): a straight rir1/rir2 lift's last working set. Its
  // tick opens the quick RIR picker when it has none, and Finish will not
  // complete with it blank. Not in a deload week — nothing reads it there.
  // The structure as the engine resolves it: the row, the catalog, then (ad
  // hoc) the sets themselves.
  const structure = structureOf(templateRow ?? undefined, catalogEx ?? undefined, templateRow ? undefined : ex.sets);
  const rirRequiredAt = quiet ? null : lastSetRirRequired(ex, { structure, effortStandard: catalogEx?.effortStandard });
  // Whether this lifter tracks RIR on this lift — today, last time, or
  // because the lift asks for one — for the questions asked about it.
  const setStructure = templateRow?.setStructure ?? catalogEx?.setStructure;
  const tracksRir = rirRequiredAt != null || liftUsesRir(ex.sets, prevSets, setStructure);
  // The COLUMN follows the same rule as the questions (`tracksRir`): shown for a
  // lifter who logs RIR on this lift — today, last time, or because the lift
  // asks for one. S25 r5 TR-9 hid it until TODAY's sets held one, so a lifter
  // whose last session carried RIR met Finish's "RIR missing — tap the RIR on
  // a set row" with no RIR on any row (r6 TR-1). A novice who never logs RIR
  // still sees no column, which was TR-9's point.
  const rirColumn = tracksRir;
  // The RIR-compliance hint's target (Program v2.2): none in a deload week,
  // where every lift is taken to RIR 3 on purpose.
  const targetRir = deload ? 0 : reentry ? reentryTargetRir(reentryRule, targetRirOf(catalogEx?.effortStandard)) : targetRirOf(catalogEx?.effortStandard);
  // Same reps on every set, no RIR, two sessions running (S-v2, 2026-10-24;
  // core `flatRepsWarning`): asked at the top of the card, with the lift's own
  // target. Gone once today's sets carry an RIR — the question was answered —
  // and never in a deload week.
  const flat = useMemo(
    () => (quiet ? null : flatRepsWarning(recentSessions, ex.exerciseId, structure)),
    [quiet, recentSessions, ex.exerciseId, structure],
  );
  // Only on a lift that tracks RIR (UX_AUDIT S24-14): the question is "are
  // these close to RIR {n}?", and a lifter who has never logged one on this
  // lift was being asked it in a word the card had not shown them.
  const flatWarning = flat && tracksRir && !ex.sets.some((s) => s.kind === 'working' && s.rir != null) ? flat : null;
  // Form cues, on the card (S24-12): they shipped for ~70 lifts in three
  // locales and were readable only in the template editor's More options.
  const cues = localizeSeedCues(ex.cues ?? [], locale, { seedKey: catalogEx?.seedKey });
  const [cuesOpen, setCuesOpen] = useState(false);
  // The kg | lb switch sits on the card only for a lift that uses it — a row
  // already in another unit, an away gym, or a unit remembered for a gym.
  // Everywhere else it is one row in the ⋯ menu: on every card it switched
  // the lift's unit on a stray tap (S24-14).
  const unitInline = unitSwitchInline(ex, catalogEx?.unitByGym, accountUnits === 'metric' ? 'kg' : 'lb');
  // "Use the range" (owner, 2026-11-05; core `rangeNudge`): three sets running
  // at exactly 10 reps and RIR ≥ 2, across the last session and this one.
  const nudge = useMemo(() => {
    if (quiet || structure !== 'straight') return false;
    return rangeNudge(ex, history[0] ?? null);
  }, [quiet, structure, history, ex]);
  // The load hint at another gym (owner, 2026-11-05; core `gymLoadHint`):
  // the last load there, else the last home load −10 %, in both units.
  const gymHint = useMemo(
    () => (ex.awayGym && style === 'weight-reps' ? gymLoadHint(recentSessions, { exerciseId: ex.exerciseId, name: ex.name, awayGym: ex.awayGym }) : null),
    [ex.awayGym, ex.exerciseId, ex.name, style, recentSessions],
  );
  const rowUnit: LoadUnit = unitSystem === 'metric' ? 'kg' : 'lb';
  // Stack positions (core `WorkoutSet.plate`, 2026-11-16): on a row that
  // allows them, the load field takes a plate number instead of a mass. Starts
  // in plate mode when a set already holds one, so a remount keeps the mode.
  const [plateMode, setPlateMode] = useState(() => ex.sets.some((s) => s.plate != null));
  const plateOn = ex.stackPositions === true && style === 'weight-reps' && plateMode;
  // When core withheld a recommendation because the last activation was
  // unreadable, SAY so. Silence and "no bump today" look identical otherwise,
  // and the second one is a claim about the training rather than about the data.
  const blockedNote = sug.blockedBy ? t(activationIssueKey(sug.blockedBy)) : null;

  // Plate + warm-up math keys off the first loaded set's weight, else the
  // snapshotted target load. Barbell-only (weight-reps).
  const keyWeight = ex.sets.find((s) => (s.weight ?? 0) > 0)?.weight ?? ex.targetLoad;
  const showPanel = style === 'weight-reps';
  // Solved in the DISPLAY unit with that unit's own bar and plates — a metric
  // gym's bar is 20 kg and its smallest plate is 1.25 kg, and converting a
  // pound solve afterwards yields 20.4 kg plates nobody owns. See
  // `load-units.ts` for why this module exists separately from body weight.
  const load =
    platesOpen && keyWeight && keyWeight > 0
      ? computePlateLoad(toDisplayLoad(keyWeight, unitSystem), barFor(unitSystem), platesFor(unitSystem))
      : null;
  // Same rule as the plate solve directly above: the ladder is BUILT from
  // plate loads, so running it in pounds and rendering the result next to a
  // kg working set produced `45 x 10` under `WORKING SET · 100 KG`.
  const warm =
    platesOpen && keyWeight && keyWeight > 0
      ? generateWarmup(toDisplayLoad(keyWeight, unitSystem), barFor(unitSystem), platesFor(unitSystem))
      : [];

  // The haptic a tick deserves, decided where the whole exercise is in view:
  // a record, the last set of the lift, or just a tick (Train review items
  // 25, 35). The row reports the set as it now stands.
  //
  // The sets are read through a ref, not closed over: with `ex.sets` in the
  // deps every keystroke made a new `onDone`, and every row of the open card
  // re-rendered with it (Train re-score, performance).
  const setsRef = useRef(ex.sets);
  useEffect(() => {
    setsRef.current = ex.sets;
  });
  const onDone = useCallback(
    (setIndex: number, done: WorkoutSet) => {
      const after = setsRef.current.map((s, i) => (i === setIndex ? done : s));
      // What was logged, said once with the rest that follows it: a tick that
      // ACCEPTED "190 × 8" announced only "Rest, 1 minute", and a blind
      // lifter never heard the values the empty fields had stood for (L6).
      const value = [
        style === 'weight-reps' && done.weight != null ? formatLoad(done.weight, unitSystem) : null,
        style === 'time'
          ? done.durationSec != null ? spokenDuration(done.durationSec, t, locale) : null
          : done.reps != null ? plural(t, locale, 'train.repsCount', done.reps) : null,
      ].filter(Boolean).join(', ');
      const pr = setBeatsBest(done, style, best);
      // A record is said in the same breath (L-N4, R26): the badge appeared
      // on screen, and a blind lifter heard a tick like any other. One
      // announcement with the rest that follows, never a second one — iOS
      // cancels the first.
      const logged = [
        value ? t('train.setLoggedA11y', { n: setRowLabels(after)[setIndex] ?? String(setIndex + 1), value }) : null,
        pr ? `${t('train.prBadgeA11y')}.` : null,
      ].filter(Boolean).join(' ');
      onSetDone(exerciseIndex, setIndex, {
        pr,
        // Every set TICKED — the same "done" the rest flow skips by. Typed
        // reps count for nothing here: a cluster typed 12, 4, 3 and then
        // ticked closed the card on its first tick (owner, 2026-10-23).
        complete: after.length > 0 && after.every((s) => isTickedSet(s, style)),
        ...(logged ? { logged } : {}),
      });
      // The required last set, ticked with no RIR: ask for it now, while the
      // lifter knows the answer — the quick 0–5 picker, nothing else in it.
      if (setIndex === rirRequiredAt && done.rir == null) onOpenSetSheet(exerciseIndex, setIndex, { rirOnly: true });
    },
    [exerciseIndex, onSetDone, onOpenSetSheet, rirRequiredAt, style, best, unitSystem, t, locale],
  );

  const countA11y = t('train.setCountA11y', { done: loggedCount, total: totalSets });

  // What a start may have seeded the sets with: the template's load, the
  // engine's call frozen at start (`seedCallLoad`), and the call as the card
  // shows it now — a set still holding any of them is untouched.
  const seeds = [ex.targetLoad, ex.recommendation?.load, engineHasCall ? rec.load : undefined];
  // "How to do it" (S24-12) rides on the call's footer row when the card
  // shows a call, so the lines above set 1 are one sentence plus that row
  // (S25 Train-5). Its name is spelled out (S25 AND-8): the icon glyphs sat
  // inside the button's accessible name.
  const cuesInNote = cues.length > 0 && !deload && !reentry && !sideRecs && engineHasCall;
  // A lone cue is shown, not hidden behind a tap (S25 r17 TRN-17): "How to do
  // it" on Bench opened to one bullet.
  const cuesToggle = cues.length === 1 ? (
    <View style={styles.cuesToggle} accessible testID={`cues-inline-${exerciseIndex}`}>
      {/* A tip glyph, not the "?" help icon (S25 r18 TRN-21): this row is
          static text, and "?" promised a tap that did nothing. */}
      <Ionicons name="bulb-outline" size={16} color={colors.muted} testID={`cues-inline-icon-${exerciseIndex}`} />
      <Text style={[styles.blockedText, { flexShrink: 1 }]}>{t('train.cueInline', { cue: cues[0] })}</Text>
    </View>
  ) : cues.length > 0 ? (
    <Touchable
      style={styles.cuesToggle}
      onPress={() => setCuesOpen((v) => !v)}
      accessibilityRole="button"
      // One label, open or shut (S25 r3 TR-17): the chevron and the
      // expanded state say which, so the button never renames itself.
      accessibilityLabel={t('train.cuesShow')}
      accessibilityState={{ expanded: cuesOpen }}
      testID={`cues-toggle-${exerciseIndex}`}
    >
      <Ionicons name="help-circle-outline" size={16} color={colors.muted} />
      <Text style={styles.cuesToggleText}>{t('train.cuesShow')}</Text>
      <Ionicons name={cuesOpen ? 'chevron-up' : 'chevron-down'} size={14} color={colors.muted} />
    </Touchable>
  ) : null;

  /**
   * One load for the whole lift — an accepted recommendation, the template's
   * load, or the bump chip — onto every set `loadTargetIndices` names:
   * untouched ones, including those still holding a seeded load. Each patch is
   * deferred and the lot committed ONCE: an immediate dispatch per set was N
   * writes of the whole session for one tap (Train re-score bug 9).
   */
  const applyLoad = (load: number) => {
    haptics.tap();
    const targets = loadTargetIndices(ex.sets, seeds);
    for (const setIndex of targets) {
      void dispatch({ type: 'patchSet', exerciseIndex, setIndex, patch: { weight: load } }, { defer: true });
    }
    if (targets.length > 0) void commitActive();
  };

  /** "Raise to 65": the remaining un-ticked working sets take the step, through
   *  the same deferred `patchSet` + one commit an accepted call uses. */
  const applyCalibration = (to: number, indices: readonly number[]) => {
    haptics.tap();
    for (const setIndex of indices) {
      void dispatch({ type: 'patchSet', exerciseIndex, setIndex, patch: { weight: to } }, { defer: true });
    }
    if (indices.length > 0) void commitActive();
  };


  return (
    <Animated.View style={[styles.exCard, pairTag ? styles.supersetRail : null]} layout={cardLayout}>
      <View style={styles.exHeadRow}>
        <Touchable
          style={[styles.exHead, largeText && styles.exHeadWrap]}
          onPress={() => onToggle(exerciseIndex)}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityState={{ expanded: !collapsed }}
          accessibilityLabel={[upNext ? t('train.superset.upNext') : null, pairTag ? t('train.superset.tagA11y', { label: pairTag, partners: supersetPartners ?? '' }) : null, displayName, totalSets > 0 ? countA11y : null, collapsed ? ghostA11y : null]
            .filter(Boolean)
            .join(', ')}
          testID={`exercise-head-${exerciseIndex}`}
        >
          <View style={largeText ? styles.exNameWrap : { flex: 1 }}>
            {/* "A1 · SUPERSET": which station this is, so the alternation
                reads at a glance down a collapsed list. */}
            {upNext ? (
              <View style={styles.upNextBadge} testID={`up-next-${exerciseIndex}`}>
                <Text style={styles.upNextText}>{t('train.superset.upNext')}</Text>
              </View>
            ) : null}
            {pairTag ? <Text style={styles.supersetTag} testID={`superset-tag-${exerciseIndex}`}>{t('train.superset.tag', { label: pairTag })}</Text> : null}
            {/* Capped at 2×: uncapped at AX5 one word outgrew the card and
                broke mid-word ("Overhea/d Press"), and with the rest bar up
                the title filled the screen (round-2 re-score). */}
            <Text style={styles.exName} maxFontSizeMultiplier={2}>{displayName}</Text>
            {/* Only while collapsed: an open card shows last session per ROW,
                and repeating an aggregate above it is two answers to one
                question. */}
            {collapsed && ghost ? <Text style={styles.ghost}>{ghost}</Text> : null}
          </View>
          <View style={[styles.exHeadTail, largeText && styles.exHeadTailWrap]}>
            {allDone ? (
              <View style={styles.exDone}>
                <Ionicons name="checkmark" size={15} color={colors.onInk} />
              </View>
            ) : totalSets > 0 ? (
              <View style={styles.exCount}>
                <Text style={styles.exCountText} maxFontSizeMultiplier={1.6}>{loggedCount}/{totalSets}</Text>
              </View>
            ) : null}
            <Ionicons name={collapsed ? 'chevron-down' : 'chevron-up'} size={20} color={colors.faint} style={styles.exChevron} />
          </View>
        </Touchable>
        {/* One overflow control in place of four permanent inline ones. Only on
            an open card: a collapsed row is a list item, not a form. */}
        {collapsed ? null : (
          <MenuButton
            style={[styles.exMoreBtn, styles.headerIconBtn, largeText && styles.exMoreBtnWrap]}
            title={displayName}
            actions={menuActions ?? []}
            accessibilityLabel={t('train.exMenuA11y', { name: displayName })}
            testID={`exercise-menu-${exerciseIndex}`}
            iconSize={20}
            iconColor={colors.muted}
            onFallbackPress={() => onOpenMenu(exerciseIndex)}
          />
        )}
      </View>

      {collapsed ? null : (
        <Animated.View entering={BODY_ENTER} exiting={BODY_EXIT}>
          {ex.optional || ex.carryover ? (
            <View style={styles.optionChips} testID={`row-options-${exerciseIndex}`}>
              {ex.optional ? <Text style={styles.optionChip}>{t('train.row.optional')}</Text> : null}
              {ex.carryover ? (
                <Text style={styles.optionChip}>
                  {t('train.row.carryover', { n: ex.carryover.clusters, date: ex.carryover.from })}
                </Text>
              ) : null}
            </View>
          ) : null}
          {nudge ? (
            <View style={styles.recWarnRow} testID={`range-nudge-${exerciseIndex}`}>
              <Ionicons name="trending-up-outline" size={16} color={colors.warn} />
              <Text style={styles.recWarnText}>{t('train.rangeNudge')}</Text>
            </View>
          ) : null}
          {gymHint ? (
            <Text style={styles.recReason} testID={`gym-hint-${exerciseIndex}`}>
              {t(gymHint.source === 'gym' ? 'train.gymHint.gym' : 'train.gymHint.home', {
                load: dualLoadText(gymHint.lb, 'kg', locale),
                gym: ex.awayGym ?? '',
                from: dualLoadText(gymHint.fromLb, 'lb', locale),
              })}
            </Text>
          ) : null}
          {flatWarning ? (
            <View style={styles.recWarnRow} testID={`flat-reps-${exerciseIndex}`}>
              <Ionicons name="alert-circle-outline" size={16} color={colors.warn} />
              <Text style={styles.recWarnText}>
                {t('train.flatRepsWarning', { n: flatWarning.sessions, rir: targetRirOf(catalogEx?.effortStandard) })}
              </Text>
            </View>
          ) : null}
          {deload ? (
            <View style={styles.blockedRow} testID={`deload-note-${exerciseIndex}`}>
              <Ionicons name="information-circle-outline" size={16} color={colors.muted} />
              <Text style={styles.blockedText}>{t('train.deload.sessionNote')}</Text>
            </View>
          ) : reentry ? (
            <View style={styles.blockedRow} testID={`reentry-note-${exerciseIndex}`}>
              <Ionicons name="information-circle-outline" size={16} color={colors.muted} />
              <Text style={styles.blockedText}>
                {reentryNote(t, reentry, reentryRule)}
              </Text>
            </View>
          ) : sideRecs ? (
            <View style={{ gap: space.xs }} testID={`side-recommendations-${exerciseIndex}`}>
              {(['L', 'R'] as const).map((side) => (sideRecs[side] && sideRecs[side]!.action !== 'none' ? (
                <View key={side}>
                  <Text style={styles.sideLabel}>{t(side === 'L' ? 'train.sideLeft' : 'train.sideRight')}</Text>
                  <RecommendationNote rec={sideRecs[side]!} name={displayName} compact testID={`recommendation-${exerciseIndex}-${side}`} />
                </View>
              ) : null))}
            </View>
          ) : engineHasCall ? (
            <RecommendationNote
              rec={rec}
              name={displayName}
              // Once the lift is under way, the call shrinks to one line (the
              // detail stays a tap away on its settings button): reopened twice
              // a round in a superset, the full note pushed the sets to log
              // under the rest bar.
              compact={loggedCount > 0}
              testID={`recommendation-${exerciseIndex}`}
              // Lift settings live in the card's ⋯ (S25 round 2, Train-2):
              // a sliders icon beside the sentence was a second menu.
              // The accepted load lands on every untouched working set —
              // empty, or still at a seeded load — so a cluster's minis
              // inherit it too.
              currentLoad={untouchedLoad(ex.sets, seeds)}
              templateLoad={ex.targetLoad}
              onAccept={applyLoad}
              inline
              footer={cuesToggle}
            />
          ) : bumpTo != null ? (
            <Touchable
              style={styles.bumpChip}
              hitSlop={{ top: 6, bottom: 6 }}
              // Every unweighted working set, as an accepted call does — it
              // filled only the first, and sets 2 and 3 were then ticked at
              // last week's load (Train re-score 3, bug 4).
              onPress={() => applyLoad(bumpTo)}
              accessibilityRole="button"
              testID={`bump-${exerciseIndex}`}
            >
              <Text style={styles.bumpText}>
                {t('train.bumpTo', { weight: formatLoad(bumpTo, unitSystem) })}
              </Text>
            </Touchable>
          ) : blockedNote ? (
            <View style={styles.blockedRow} testID={`progression-blocked-${exerciseIndex}`}>
              <Ionicons name="information-circle-outline" size={16} color={colors.muted} />
              <Text style={styles.blockedText}>{blockedNote}</Text>
            </View>
          ) : null}

          {cues.length > 0 ? (
            <View testID={`cues-${exerciseIndex}`}>
              {/* On the call's footer row when there is a call (S25 Train-5). */}
              {cuesInNote ? null : cuesToggle}
              {cuesOpen && cues.length > 1 ? (
                <View style={styles.cuesList} testID={`cues-list-${exerciseIndex}`}>
                  {cues.map((c, i) => (
                    <Text key={i} style={styles.blockedText}>{`• ${c}`}</Text>
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}

          {ex.calibration ? (
            <View style={styles.blockedRow} testID={`gym-calibration-${exerciseIndex}`}>
              <Ionicons name="information-circle-outline" size={16} color={colors.muted} />
              <Text style={styles.blockedText}>
                {t(ex.linkedHome ? 'train.gym.reentry' : 'train.gym.calibration', { gym: ex.awayGym ?? '' })}
              </Text>
            </View>
          ) : null}

          {calib && !calibDismissed ? (
            <View style={styles.calibCard} testID={`calibration-raise-${exerciseIndex}`}>
              <Text style={styles.calibText}>
                {t('train.calib.prompt', { reps: calib.reps, load: formatLoad(calib.suggestedLoad, unitSystem) })}
              </Text>
              <Text style={styles.recReason}>
                {t('train.calib.why', { over: calib.reps - calib.topReps, top: calib.topReps })}
              </Text>
              <View style={styles.calibActions}>
                <Touchable
                  style={styles.calibBtn}
                  onPress={() => applyCalibration(calib.suggestedLoad, calib.setIndices)}
                  accessibilityRole="button"
                  testID={`calibration-raise-apply-${exerciseIndex}`}
                >
                  <Text style={styles.calibBtnText}>{t('train.calib.raise', { load: formatLoad(calib.suggestedLoad, unitSystem) })}</Text>
                </Touchable>
                <Touchable
                  style={styles.calibDismiss}
                  onPress={() => setCalibDismissed(true)}
                  accessibilityRole="button"
                  testID={`calibration-raise-dismiss-${exerciseIndex}`}
                >
                  <Text style={styles.calibDismissText}>{t('train.calib.dismiss')}</Text>
                </Touchable>
              </View>
            </View>
          ) : null}

          {/* "175 lb (79.4 kg)" only where the other unit matters — a row in
              the other unit, its switch, or plate numbers (S25 Train-5: it
              was the fifth copy of the weight above set 1). */}
          {style === 'weight-reps'
            && ((onSwitchUnit && unitInline) || ex.stackPositions || rowUnit !== (accountUnits === 'metric' ? 'kg' : 'lb')) ? (
            <View style={styles.unitRow}>
              <Text style={styles.recReason} testID={`lb-equivalent-${exerciseIndex}`}>
                {keyWeight != null && keyWeight > 0 ? dualLoadText(keyWeight, rowUnit, locale) : ''}
              </Text>
              {onSwitchUnit && unitInline ? (
                <Touchable
                  style={styles.unitSwitchHit}
                  onPress={() => onSwitchUnit(exerciseIndex, rowUnit === 'kg' ? 'lb' : 'kg')}
                  accessibilityRole="button"
                  accessibilityLabel={t('train.unitSwitchA11y', { unit: rowUnit === 'kg' ? 'lb' : 'kg' })}
                  testID={`unit-switch-${exerciseIndex}`}
                >
                  <View style={styles.unitSwitch}>
                    <Text style={[styles.unitSwitchText, rowUnit === 'kg' && styles.unitSwitchOn]}>kg</Text>
                    <Text style={styles.unitSwitchSep}>|</Text>
                    <Text style={[styles.unitSwitchText, rowUnit === 'lb' && styles.unitSwitchOn]}>lb</Text>
                  </View>
                </Touchable>
              ) : null}
              {ex.stackPositions ? (
                <Touchable
                  style={styles.unitSwitchHit}
                  onPress={() => setPlateMode((m) => !m)}
                  accessibilityRole="switch"
                  accessibilityState={{ checked: plateOn }}
                  accessibilityLabel={t('train.plateSwitchA11y')}
                  testID={`plate-switch-${exerciseIndex}`}
                >
                  <View style={styles.unitSwitch}>
                    <Text style={[styles.unitSwitchText, plateOn && styles.unitSwitchOn]}>{t('train.plateSwitch')}</Text>
                  </View>
                </Touchable>
              ) : null}
            </View>
          ) : null}

          {/* Row labels are derived from the whole sequence, not the index: a
              cluster takes one set number with lettered sub-sets (2a/2b/2c).
              Hidden from screen readers — every cell below names itself. */}
          <View style={styles.setHeadRow} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            <Text style={[styles.setHeadCell, styles.setNumHead]} maxFontSizeMultiplier={1.6}>#</Text>
            {/* PREVIOUS. The single highest-leverage cell on the screen and the
                one this app did not have: it turns logging from a decision into
                a comparison — match it or beat it. At large text it is a line
                above each row instead of a column. */}
            {largeText ? null : (
              // The header's own size, not the cell's (S25 r4 TR-6):
              // `setPrevText` drew LAST a step larger than LB / REPS / RIR.
              <Text style={[styles.setHeadCell, styles.setPrevCell, { textAlign: 'center' }]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.6}>
                {t('train.prevShort')}
              </Text>
            )}
            {/* The column header IS the unit, so it stops being a fixed string. */}
            {style === 'weight-reps' ? (
              <Text style={[styles.setHeadCell, styles.setInputCell]} maxFontSizeMultiplier={1.6}>{plateOn ? t('train.plateColHead') : loadUnit(unitSystem)}</Text>
            ) : null}
            <Text style={[styles.setHeadCell, styles.setInputCell]} maxFontSizeMultiplier={1.6}>
              {style === 'time' ? t('train.sec') : t('train.reps')}
            </Text>
            {rirColumn ? (
              <Text style={[styles.setHeadCell, styles.setRirCell]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.6} testID={`set-head-rir-${exerciseIndex}`}>
                {t('train.rirShort')}
              </Text>
            ) : null}
            {/* A ✓ over the done boxes (S25 r6 TR-11): a first-timer met an
                unlabelled empty square at the end of every row. */}
            <View style={styles.setDoneCell} testID={`set-head-done-${exerciseIndex}`}>
              <Ionicons name="checkmark" size={14} color={colors.muted} />
            </View>
          </View>

          {ex.sets.map((set, setIdx) => (
            <SetRow
              key={setIdx}
              loadUnit={ex.loadUnit}
              plateMode={plateOn}
              exerciseIndex={exerciseIndex}
              setIndex={setIdx}
              set={set}
              logStyle={style}
              label={setLabels[setIdx]}
              // Positional: row 3 against row 3. Comparing against the nth
              // WORKING set instead would silently re-point the moment a
              // warm-up is added or dropped, and a comparison that moves is
              // worse than none.
              previous={previousCell(prevSets[setIdx], style, unitSystem)}
              // What a tick accepts (and the placeholder offers) is that row
              // only when it was the same kind: a warm-up's 105 × 8 never
              // lands in a working or activation row (core `previousToAccept`).
              previousSet={previousToAccept(prevSets[setIdx], set)}
              // …and with no same-kind row there, a working set offers the
              // lift's own target rather than 0 (core `countToAccept`).
              exerciseTargetReps={ex.progression?.targetReps}
              // A raised load offers the reps the call expects there.
              expected={expectedReps(ex, set, previousToAccept(prevSets[setIdx], set))}
              isLastSet={setIdx === ex.sets.length - 1}
              rirColumn={rirColumn}
              targetRir={targetRir}
              best={best}
              largeText={largeText}
              dispatch={dispatch}
              commitActive={commitActive}
              onDone={onDone}
              onOpenSheet={onOpenSetSheet}
              onRemove={onRemoveSet}
              chain={chain}
            />
          ))}

          {/* The ONE action taken mid-set stays on the card. Everything else
              moved into the overflow menu — burying the most frequent action to
              tidy the rarest ones is the same mistake in the other direction. */}
          <Touchable
            style={[styles.addSetBtn, styles.textAction]}
            onPress={() => {
              haptics.tap();
              void dispatch({ type: 'addSet', exerciseIndex });
            }}
            accessibilityRole="button"
            accessibilityLabel={t('train.addSet')}
            testID={`add-set-${exerciseIndex}`}
          >
            <Ionicons name="add" size={18} color={colors.teal} />
            <Text style={styles.addSetText}>{t('train.addSet')}</Text>
          </Touchable>

          {showPanel && platesOpen ? (
            <View style={styles.panel} testID={`plates-panel-${exerciseIndex}`}>
              {keyWeight && keyWeight > 0 ? (
                <>
                  <Text style={styles.panelLabel}>{`${t('train.workingSet')} · ${formatLoad(keyWeight, unitSystem)}`}</Text>
                  <Text style={styles.plateText}>
                    {load && load.perSide.length
                      ? `${load.perSide.map((p) => (p.count > 1 ? `${formatDecimal(p.plate, locale)} ×${p.count}` : formatDecimal(p.plate, locale))).join(' + ')} ${t('train.perSidePlates')}`
                      : t('train.barOnly')}
                  </Text>
                  {load && load.remainder > 0 ? (
                    <Text style={styles.panelHint}>{`+${formatDecimal(load.remainder, locale)} ${t('train.short')}`}</Text>
                  ) : null}
                  {warm.length ? (
                    <>
                      <Text style={[styles.panelLabel, { marginTop: space.sm }]}>{t('train.warmupLabel')}</Text>
                      {warm.map((w, i) => (
                        <Text key={i} style={styles.warmRow}>
                          {`${formatDecimal(w.weight, locale)} × ${w.reps}${w.pct != null ? `   ${Math.round(w.pct * 100)}%` : ''}`}
                        </Text>
                      ))}
                    </>
                  ) : null}
                </>
              ) : (
                <Text style={styles.panelHint}>{t('train.enterWeight')}</Text>
              )}
            </View>
          ) : null}
        </Animated.View>
      )}
    </Animated.View>
  );
});
