import Ionicons from '@/components/Icon';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { Touchable } from './Touchable';
import Animated from 'react-native-reanimated';
import { SheetHeader } from '@/components/SheetHeader';
import { SheetTextInput } from '@/components/SheetTextInput';
import {
  DURATION_CAP_MIN,
  durationNoteFor,
  finishDurationCall,
  type ActivationFinding,
  type MissingRir,
  type Recommendation,
  type RequiredRir,
  type TemplateLoadChange,
  type TemplateStructureChange,
  applyStructureChanges,
  applyTemplateChanges,
  bodyWeightUnit,
  checkWeightEntry,
  finishProgression,
  finishSummary,
  logKeptLoads,
  formatLoad,
  rowUnitSystem,
  isStorableDurationMin,
  isStorableSleepHours,
  parseWeightToLb,
  proposeStructureChanges,
  proposeTemplateChanges,
  sessionActivationIssues,
  sessionCounts,
  setRowLabels,
  startProgramVersion,
  setsMissingRir,
  setsRequiringRir,
  structureOf,
  targetRirOf,
  isAboveZone2,
  DELOAD_RIR,
  RIR_MAX,
  RIR_MIN,
  weightBoundsFor,
  zone2MissingRpe,
  localizeSeedExerciseName,
  localizeSeedTemplateName,
} from '@macrolog/core';
import { BottomSheet } from '@/components/BottomSheet';
import { useDoneKeyProps } from '@/components/KeyboardBar';
import { confirmNative } from '@/components/ConfirmSheet';
import { showToast } from '@/components/Toast';
import { discardWithUndo } from './discard-receipt';
import type { TrainState } from '@/hooks/useTrain';
import { DEFAULT_LOG_STYLE, isLoggedSet, type TemplateExercise, type WorkoutSession, type WorkoutTemplate } from '@/lib/workout';
import { type TFn, useLocale, useT } from '@/i18n';
import { plural } from '@/i18n/grammar';
import { announce } from '@/lib/a11y';
import { isOffline } from '@/lib/connectivity';
import * as haptics from '@/lib/haptics';
import { enterUp, usePulse } from '@/lib/motion';
import { recordPositiveMoment } from '@/lib/reviewPrompt';
import { useSheetHiddenBelow } from '@/lib/sheet-detent';
import { formatTime } from '@/lib/date-format';
import { useTheme, useThemedStyles } from '@/lib/theme-context';
import { useUnitSystem } from '@/lib/use-unit-system';
import { space } from '@/theme';
import { numOrUndef } from './train-shared';
import { type FinishCall, activationIssueKey, finishCalls, rirLoggedLastTime, unloggedCardioNames } from './train-summary';
import { createStyles } from './train-styles';
import { reasonText, recommendationText } from './recommendation-text';

/** What Complete hands the owner besides the session itself. */
export interface FinishExtras {
  bodyweight?: number;
  sleepHours?: number;
  /** The real length, typed when the workout was left open (F15). Wins over
   *  the start-to-tap interval `useTrain` would otherwise stamp. */
  durationMin?: number;
  /** How the saved length came about (core `durationNoteFor`). */
  durationNote?: string;
  /** The lifter confirmed a length over the 150-min cap (core `capDuration`). */
  confirmedLong?: boolean;
}

/**
 * Detents per platform. iOS opens full height (F1: its sheet resizes the
 * content per detent, and at a half detent the calls filled it). Android opens
 * at 60 % — M3's partial first height, with the grabber well below the status
 * bar (F12, R33) — and goes full height on a drag; the content is laid out at
 * full height there, so {@link BelowFoldSpacer} lifts the pinned footer onto
 * the visible part.
 */
const FINISH_DETENTS = Platform.OS === 'android' ? [0.6, 1] : [1];

/** The "Next weights" heading plus its first lift, dp. */
const CALLS_PEEK = 88;

/** How many unstarted lifts the Finish note names before it counts them. */
const UNSTARTED_NAMED_MAX = 2;

/** Android at the lower detent: the band below the fold, taken from the
 *  bottom of the sheet so Complete sits on screen (`lib/sheet-detent.ts`).
 *  Renders under the sheet route, where that context lives. */
function BelowFoldSpacer() {
  const hidden = useSheetHiddenBelow();
  return hidden > 0 ? <View style={{ height: hidden }} testID="finish-below-fold" /> : null;
}


/** The 0–5 RIR scale for a required last set — core's bounds, as the set
 *  sheet's picker uses, so the two cannot drift. */
const RIR_PICKS: number[] = Array.from({ length: RIR_MAX - RIR_MIN + 1 }, (_, i) => RIR_MIN + i);
/** From this text size (iOS AX1 and up) the footer ends the scroll instead
 *  of being pinned under it (QA v2: ~40% of the sheet at AX-large). */
const FOOTER_INLINE_FONT_SCALE = 1.6;

/** "47 min", or "14 h 0 min" from an hour up — "840 min" read as a typo. */
export function durationText(min: number, t: TFn): string {
  return min >= 60
    ? t('train.summaryHoursMinutes', { h: Math.floor(min / 60), m: min % 60 })
    : t('train.summaryMinutes', { n: min });
}

/**
 * Finish a workout: what it was (time, volume, sets, records, and how it
 * compares with last time), then Complete. Body weight and sleep are behind
 * one optional row (Train review item 34) — they were the sheet's whole
 * content, and they are the least of what finishing a workout is about.
 *
 * Complete is PINNED under the scroll (train-ux F1/J1, 2026-10-11): it was the
 * scroll's last child and opened below the fold on every template workout,
 * where the calls fill the sheet. "Keep training" and Discard sit under
 * Complete (F14; S25 round 2, Train-5 moved Keep training down from the
 * header) — finish, discard or keep going, all on the sheet.
 *
 * Complete no longer waits on the network (Train review bug 2): `onFinish`
 * resolves as soon as the finish is recorded on the device. It resolves
 * `false` only when that failed too, and then the sheet stays up with the
 * typed values and an error line, and Complete is the retry.
 *
 * "Next session" (2026-10-07) lists the engine's call for every lift that has
 * one, read with this workout counted as the newest: the call, the new load,
 * the reps to expect and the reason. When the session came from a template,
 * each call that would move its load carries a box (on by default). There is
 * no separate Apply button any more (F2): Complete asks ONCE, when any box is
 * ticked — "Update {template}" / "Keep original" — and the template moves
 * only on that tap, after the workout itself is recorded (ADR-0044). With
 * "Auto-apply progression" on they are applied at Complete without asking,
 * and the sheet says so.
 *
 * The same question carries the template's SHAPE (S23-10, owner 2026-10-12):
 * a lift added mid-session ("Add Cable Fly") or removed from it ("Remove
 * Row") — core `template-structure.ts` says what counts. "Update {template}"
 * takes the ticked load moves and the shape; "Keep original" finishes and
 * leaves the template alone. Auto-apply never applies structure, so with it on
 * the question still comes up when the shape changed, listing only that.
 *
 * Every confirm on this sheet is the SYSTEM dialog (`confirmNative`; S23-2,
 * R30/R31): the sheet is native, and a branded sheet drawn over it was
 * sheet-on-sheet.
 */
export function FinishSheet({
  visible,
  session,
  recentSessions,
  onFinish,
  onClose,
  onDiscard,
  invalid,
  calls = [],
  proposed = [],
  structure = [],
  templateName = null,
  autoApply = false,
  missingRir = [],
  onFillRir,
  requiredRir = [],
  onSetRir,
  zone2NoRpe = [],
  aboveZone2 = false,
  onSetRpe,
  askLength = false,
  presetMin,
}: {
  visible: boolean;
  /** Ask for the length even when the timer looks right — "Enter duration"
   *  from the stale-session question (`useSessionIdle`). */
  askLength?: boolean;
  /** "End at last set" (`useSessionIdle`): the length to pre-fill — the last
   *  set + 5 min — saved as `ended-at-last-set` when left as it is. */
  presetMin?: number;
  session: WorkoutSession;
  recentSessions: readonly WorkoutSession[];
  /** Lifts whose activation could not be read. Reported, never blocking. A
   *  lift that also has a call below is reported there, once. */
  invalid: ActivationFinding[];
  /** The engine's call per lift, from the history including this session. */
  calls?: FinishCall[];
  /** The template moves those calls imply (empty without a template). */
  proposed?: TemplateLoadChange[];
  /** Lifts added to / removed from the template this session (S23-10). Offered
   *  only on an explicit "Update" — auto-apply never applies them. */
  structure?: TemplateStructureChange[];
  /** The template the session came from, when it still exists. */
  templateName?: string | null;
  /** The lifter's "Auto-apply progression": applied at Complete, no question. */
  autoApply?: boolean;
  /** Ticked effort sets with no RIR (core `setsMissingRir`). One line per
   *  lift — "1 set has no RIR (optional) · Add RIR · Leave blank" (S25 r6
   *  TR-2) — and asked about once more at Complete unless left blank here,
   *  so a blank is a choice rather than something that slipped through
   *  (2026-10-15). `clustered`: say where a cluster's RIR goes. */
  missingRir?: (MissingRir & { clustered?: boolean })[];
  /** Fill those sets: `value` on the working sets and each cluster's first
   *  set (mini-sets 0); without one, each lift's target RIR. */
  onFillRir?: (missing: MissingRir[], value?: number) => void;
  /** The LAST working set of a straight rir1/rir2 lift with no RIR (core
   *  `setsRequiringRir`, S-v2 2026-10-24). REQUIRED, like Zone 2's RPE:
   *  Complete refuses until each has one, picked here from 0–5 — there is no
   *  "Leave blank" for these. Never also listed in `missingRir`. */
  requiredRir?: (RequiredRir & { setLabel?: string })[];
  /** Store an RIR on one of those sets. */
  onSetRir?: (exerciseIndex: number, setIndex: number, rir: number) => void;
  /** Logged Zone 2 blocks with no RPE (core `zone2MissingRpe`). REQUIRED:
   *  Complete refuses until each has one, picked right here (2026-10-15). */
  zone2NoRpe?: { blockIndex: number; label: string }[];
  /** Store an RPE on one of those blocks. */
  onSetRpe?: (blockIndex: number, rpe: number) => void;
  /** A Zone 2 block's average HR is over the band (core `isAboveZone2`,
   *  Program v2.1) — said once at save, never blocking. */
  aboveZone2?: boolean;
  /** Resolves `false` when the save failed and the sheet should stay open.
   *  `changes` are the template moves the lifter chose to make and `shape` the
   *  structure changes — both empty unless they answered "Update {template}". */
  onFinish: (
    extras: FinishExtras,
    changes: TemplateLoadChange[],
    shape: TemplateStructureChange[],
    /** The proposed moves the lifter turned down (S25 r19 TRN-28): the next
     *  session is held at the template's load for these, as the sheet says. */
    kept?: TemplateLoadChange[],
  ) => Promise<boolean | void> | boolean | void;
  onClose: () => void;
  /** Discard the workout instead; the owner confirms first. */
  onDiscard?: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const doneKey = useDoneKeyProps();
  // Three tiles side by side clip at accessibility sizes; they stack (F17).
  const { fontScale } = useWindowDimensions();
  const largeText = fontScale >= 1.5;
  // At accessibility sizes the pinned footer took ~40% of the sheet and left
  // a slot to scroll the calls through; there it closes the scroll instead.
  const inlineFooter = fontScale >= FOOTER_INLINE_FONT_SCALE;
  // Whether "Next weights" is still under the pinned footer: measured, so it
  // holds at any detent and on any screen. Its heading alone in view counts as
  // hidden — the loads are what it is for.
  const scrollRef = useRef<ScrollView>(null);
  const fold = useRef({ view: 0, y: 0, calls: 0 });
  const [moreCalls, setMoreCalls] = useState(false);
  const checkFold = () => {
    const { view, y, calls: top } = fold.current;
    setMoreCalls(view > 0 && top + CALLS_PEEK > y + view);
  };
  // Body weight only — the LOADS on this screen (volume, PRs, plate math) are
  // converted where they are shown. F3 is about the weight of the person.
  const unitSystem = useUnitSystem();
  const [bodyweight, setBodyweight] = useState('');
  const [sleep, setSleep] = useState('');
  const [length, setLength] = useState('');
  /** The length pre-filled when the sheet opened asking for one — not "typed". */
  const [prefill, setPrefill] = useState('');
  /** "Keep {time}": the lifter confirmed a session over the cap. */
  const [keepLong, setKeepLong] = useState(false);
  const [extrasOpen, setExtrasOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [weightErr, setWeightErr] = useState('');
  const [sleepErr, setSleepErr] = useState('');
  const [lengthErr, setLengthErr] = useState('');
  const [saveErr, setSaveErr] = useState('');
  // Per-lift template-update boxes (default on).
  // Per-lift template-update boxes: on by default, OFF by default for a lift
  // logged only in part (S25 Train-2: 170 → 175 came pre-ticked from 1 of 3
  // sets). `flipped` holds the boxes the lifter changed from that default.
  const [flipped, setFlipped] = useState<ReadonlySet<string>>(() => new Set());
  // The clock the summary is read at, taken when the sheet opens: a duration
  // that ticks while you decide whether to add your body weight is noise.
  const [openedAt, setOpenedAt] = useState(() => Date.now());
  // Optional RIR (S25 r6 TR-2): the lifts whose blanks were kept on purpose
  // ("Leave blank" — not asked again at Complete), and those whose 0–5 picker
  // is open ("Add RIR"). By exercise index.
  const [rirLeftBlank, setRirLeftBlank] = useState<ReadonlySet<number>>(() => new Set());
  const [rirAdding, setRirAdding] = useState<ReadonlySet<number>>(() => new Set());
  const pendingRir = useMemo(() => missingRir.filter((m) => !rirLeftBlank.has(m.exerciseIndex)), [missingRir, rirLeftBlank]);

  useEffect(() => {
    if (visible) {
      setRirLeftBlank(new Set());
      setRirAdding(new Set());
      setBodyweight('');
      setSleep('');
      setLength('');
      setPrefill('');
      setKeepLong(false);
      setExtrasOpen(false);
      setBusy(false);
      setWeightErr('');
      setSleepErr('');
      setLengthErr('');
      setSaveErr('');
      setOpenedAt(Date.now());
      setFlipped(new Set());
    }
  }, [visible]);

  const changeFor = useMemo(() => new Map(proposed.map((c) => [c.exerciseId, c])), [proposed]);
  // A lift with a call is reported in the call list; the old block keeps
  // only the findings for lifts the engine had nothing to say about.
  const called = useMemo(() => new Set(calls.map((c) => c.exerciseId)), [calls]);
  const invalidRest = invalid.filter((f) => !called.has(f.exerciseId));
  const partial = useMemo(() => new Set(calls.filter((c) => c.logged < c.planned).map((c) => c.exerciseId)), [calls]);
  const isOn = (id: string) => partial.has(id) === flipped.has(id);
  const selected = proposed.filter((c) => isOn(c.exerciseId));
  // The boxes are offered whenever the template can move on a tap: there is
  // a template, and auto-apply is not already moving it.
  const canOffer = templateName != null && !autoApply;

  const summary = useMemo(
    () => finishSummary(session, recentSessions, openedAt),
    [session, recentSessions, openedAt],
  );
  /** A kg row's loads in kg (`loadUnit`), the rest in the account's unit. */
  const unitsOf = (exerciseId: string) => rowUnitSystem(session.exercises.find((e) => e.exerciseId === exerciseId)?.loadUnit, unitSystem) ?? unitSystem;
  // Matched sets only (S25 Train-1): this session's side of the comparison is
  // `compareVolume`, never the whole `volume` — 1 set of 3 against last
  // time's 3 read "−66%".
  const vsLast = summary.previousVolume && summary.previousVolume > 0 && summary.compareVolume > 0
    ? Math.round(((summary.compareVolume - summary.previousVolume) / summary.previousVolume) * 100)
    : null;
  // The matched sets' volume, against the last session of the same template.
  const vsLastName = (session.templateName ? localizeSeedTemplateName(session.templateName, locale) : null) || templateName || null;
  const volumeDiff = summary.previousVolume != null ? summary.compareVolume - summary.previousVolume : 0;
  const wholeWorkout = !summary.previousSameLiftsOnly && summary.skippedSets === 0 && summary.unstarted.length === 0;
  const volumeDelta = `${volumeDiff > 0 ? '+' : '−'}${formatLoad(Math.abs(volumeDiff), unitSystem, 0)} (${vsLast != null && vsLast > 0 ? '+' : '−'}${Math.abs(vsLast ?? 0)}%)`;
  // "Bench Press: +5 lb vs last time" — up to two lifts named, then a count.
  // A lift with a new best is said once, by the record (S25 r3 TR-16): "New
  // best: Bench Press 175 lb × 8" over "Bench Press: +5 lb vs last time" was
  // one fact twice.
  const recordIds = new Set(summary.prs.map((p) => p.exerciseId));
  const movedOnly = summary.loadChanges.filter((c) => !recordIds.has(c.exerciseId));
  const loadLines = movedOnly.length > UNSTARTED_NAMED_MAX
    ? [plural(t, locale, 'train.summaryLoadMoved', movedOnly.length)]
    : movedOnly.map((c) => {
        const units = unitsOf(c.exerciseId);
        const amount = formatLoad(Math.abs(c.delta), units);
        return t('train.summaryLoadVsLast', { name: localizeSeedExerciseName(c.name, locale), delta: `${c.delta > 0 ? '+' : '−'}${amount}` });
      });
  // The real length a forgotten workout was given (F15) is typed too: a swipe
  // must not throw it away unasked (fix R).
  const typed = bodyweight.trim() !== '' || sleep.trim() !== '' || (length.trim() !== '' && length !== prefill) || keepLong;
  // The timer auto-stop (core `session-idle.ts`): over 150 min, or set times
  // that cannot place the end, asks for the length — pre-filled with the last
  // set + 5 min (or 60 min with no set times). Was "open over 180 min" (F15);
  // the 11/10 session saved 178.
  const lengthCall = useMemo(() => finishDurationCall(session, summary.durationMin), [session, summary.durationMin]);
  const longOpen = lengthCall.ask || askLength;
  useEffect(() => {
    if (!visible || !longOpen || prefill !== '' || length !== '') return;
    const v = String(presetMin ?? (lengthCall.ask ? lengthCall.suggestedMin : summary.durationMin));
    setPrefill(v);
    setLength(v);
  }, [visible, longOpen, prefill, length, lengthCall, summary.durationMin, presetMin]);
  // A valid typed length is what will be saved, so it is what the tile says.
  const typedLength = numOrUndef(length);
  const shownMin = keepLong
    ? summary.durationMin
    : typedLength != null && typedLength >= 1 && isStorableDurationMin(typedLength)
      ? Math.round(typedLength)
      : summary.durationMin;

  // A record is the best thing a workout can end on, and it was one trophy
  // line among the stats (Train re-score, delight). It now leads the sheet: a
  // heading, a trophy that bounces once (skipped under reduce motion — the
  // haptic carries it), a success haptic, and the heading SPOKEN (F12: a
  // screen reader user heard none of it). Once per opening.
  const prCount = summary.prs.length;
  // One term, "New best" (S25 Train-8): a single record IS the heading — it
  // was "New personal record!" over "New best: Bench 175 × 8", the same news
  // twice in two vocabularies.
  const prLine = (pr: (typeof summary.prs)[number]) =>
    t('train.summaryNewBest', { name: localizeSeedExerciseName(pr.name, locale), weight: formatLoad(pr.weight, unitsOf(pr.exerciseId)), reps: pr.reps });
  const prHead = prCount === 1 ? prLine(summary.prs[0]) : t('train.prHeadMany', { n: prCount });
  const [trophyPulse, triggerTrophy] = usePulse(1.3);
  const celebrated = useRef(false);
  useEffect(() => {
    if (!visible) {
      celebrated.current = false;
      return;
    }
    if (prCount > 0 && !celebrated.current) {
      celebrated.current = true;
      triggerTrophy();
      haptics.success();
      announce(prHead);
    }
  }, [visible, prCount, prHead, triggerTrophy]);

  /** The close every way out shares — the swipe, Android back and "Keep
   *  training". Typed extras are asked about first (F7: it read as "discard
   *  the workout", which it never did). */
  function requestClose(): boolean {
    if (!typed) {
      onClose();
      return true;
    }
    confirmNative({
      title: t('train.finishDropExtrasTitle'),
      body: t('train.finishDropExtrasBody'),
      confirmText: t('train.finishDropExtrasConfirm'),
      destructive: true,
      onConfirm: onClose,
    });
    return false;
  }

  /** Validate, then — when any template box is ticked — ask once (F2). */
  function finish() {
    if (busy) return;
    // Same gate the Body tab applies (`checkWeightEntry`): this sheet mirrors
    // its value into `dailyWeights`, and it accepted 11 lb once. A typo is
    // rejected here, in the sheet, rather than silently dropped by the writer.
    const lb = parseWeightToLb(bodyweight, unitSystem);
    const b = weightBoundsFor(unitSystem);
    const wErr = lb != null && !checkWeightEntry(lb).ok
      ? t('body.weightRange', { min: b.min, max: b.max, unit: bodyWeightUnit(unitSystem) })
      : '';
    // Sleep the rules refuse (0–24 h) failed the WHOLE finish, after the
    // receipt had said "Workout saved" (F3): "75" typed for 7.5.
    const sh = numOrUndef(sleep);
    const sErr = sh != null && !isStorableSleepHours(sh) ? t('train.sleepRange') : '';
    const len = numOrUndef(length);
    const lErr = len != null && (len < 1 || !isStorableDurationMin(len)) ? t('train.finishLengthRange') : '';
    setWeightErr(wErr);
    setSleepErr(sErr);
    setLengthErr(lErr);
    const firstErr = wErr || sErr || lErr;
    if (firstErr) {
      // The extras row may have been folded away after typing.
      if (wErr || sErr) setExtrasOpen(true);
      announce(firstErr, { androidHasLiveRegion: true });
      return;
    }
    // Zone 2 RPE is required, and there is no default to offer: the lifter
    // picks it in the section above, then Complete again.
    if (zone2NoRpe.length > 0 && onSetRpe) {
      const msg = t('train.zone2RpeRequired');
      setSaveErr(msg);
      announce(msg, { androidHasLiveRegion: true });
      return;
    }
    // The last set's RIR on a straight rir1/rir2 lift is required the same
    // way: picked in its section above, then Complete again.
    if (requiredRir.length > 0 && onSetRir) {
      const msg = t('train.rirRequiredFinishBlock');
      setSaveErr(msg);
      announce(msg, { androidHasLiveRegion: true });
      return;
    }
    setSaveErr('');
    const lengthOut = finishLength(len);
    const extras: FinishExtras = {
      bodyweight: lb ?? undefined,
      sleepHours: sh,
      ...lengthOut,
    };
    // A typed length over the cap is said back before it saves: no session
    // stores more than 150 min without the lifter confirming it (rule 4).
    if (!keepLong && lengthOut.durationMin != null && lengthOut.durationMin > DURATION_CAP_MIN) {
      confirmNative({
        title: t('train.finishLongConfirmTitle', { time: durationText(lengthOut.durationMin, t) }),
        body: t('train.finishLongConfirmBody', { cap: DURATION_CAP_MIN }),
        confirmText: t('train.finishLongConfirmKeep', { time: durationText(lengthOut.durationMin, t) }),
        onConfirm: () => settleRir({
          ...extras,
          confirmedLong: true,
          durationNote: durationNoteFor('confirmed-long', { timerMin: summary.durationMin, savedMin: lengthOut.durationMin! }),
        }),
      });
      return;
    }
    settleRir(extras);
  }

  /** What the length field saves, and the note that says how (core
   *  `durationNoteFor`): kept over the cap, the pre-filled suggestion
   *  ("auto-capped" when it replaced a timer over the cap), or typed. */
  function finishLength(len: number | undefined): Pick<FinishExtras, 'durationMin' | 'durationNote' | 'confirmedLong'> {
    if (keepLong) {
      return {
        durationMin: summary.durationMin,
        confirmedLong: true,
        durationNote: durationNoteFor('confirmed-long', { timerMin: summary.durationMin, savedMin: summary.durationMin }),
      };
    }
    if (len == null) return {};
    const durationMin = Math.round(len);
    const accepted = prefill !== '' && length === prefill;
    const source = accepted && presetMin != null
      ? 'ended-at-last-set'
      : accepted && lengthCall.overCap ? 'auto-capped' : 'entered';
    const note = durationNoteFor(source, { timerMin: summary.durationMin, savedMin: durationMin, lastSetAt: lengthCall.lastSetAt });
    return { durationMin, ...(note ? { durationNote: note } : {}) };
  }

  /** Blank RIRs, then the template question, then the save. */
  function settleRir(extras: FinishExtras) {
    // Blank RIRs are asked about before anything else: every way a set gets
    // ticked can leave one (core `setsMissingRir`), and once saved it reads as
    // 0 without anyone having said so.
    // A lift left blank in the section above was answered there.
    if (pendingRir.length > 0 && onFillRir) {
      const n = pendingRir.reduce((a, m) => a + m.setIndexes.length, 0);
      // One target for every lift reads "Set to 1"; a mix names each lift's.
      const targets = new Set(pendingRir.map((m) => m.targetRir ?? 0));
      const one = targets.size === 1 ? [...targets][0] : undefined;
      confirmNative({
        title: plural(t, locale, 'train.rirMissingFinishTitle', n),
        body: `${pendingRir
          .map((m) => `${localizeSeedExerciseName(m.name, locale)} · ${m.setIndexes.length}${one == null ? ` → ${t('train.rirMissingTargetShort', { n: m.targetRir ?? 0 })}` : ''}`)
          .join('\n')}\n\n${t('train.rirMissingFinishBody')}`,
        confirmText: one != null ? t('train.rirMissingFinishSetTo', { n: one }) : t('train.rirMissingFinishTargets'),
        secondaryText: t('train.rirMissingFinishLeave'),
        onConfirm: () => {
          onFillRir(pendingRir);
          proceed(extras);
        },
        onSecondary: () => proceed(extras),
      });
      return;
    }
    proceed(extras);
  }

  /** The rest of `finish`, once the extras are valid and RIR is settled. */
  function proceed(extras: FinishExtras) {
    const chosen = canOffer ? selected : [];
    const declined = canOffer ? proposed.filter((c) => !chosen.includes(c)) : [];
    // Structure is asked whenever there is a template to write, auto-apply or
    // not: auto-apply moves loads, never the template's shape (S23-10).
    const shape = templateName != null ? structure : [];
    if (chosen.length === 0 && shape.length === 0) {
      void complete(extras, [], [], declined);
      return;
    }
    const fmt = (lbs: number) => formatLoad(lbs, unitSystem);
    const lines = [
      ...chosen.map((c) => t('train.rec.finish.askLine', { name: localizeSeedExerciseName(c.name, locale), from: c.from != null ? fmt(c.from) : '—', to: fmt(c.to) })),
      ...shape.map((c) => t(c.kind === 'add' ? 'train.rec.finish.askAdd' : 'train.rec.finish.askRemove', { name: localizeSeedExerciseName(c.name, locale) })),
    ];
    // The system dialog (S23-2): this sheet is native, and the branded
    // confirm drawn over it was a sheet on a sheet (R30/R31).
    confirmNative({
      title: t('train.rec.finish.askTitle', { template: templateName ?? '' }),
      body: lines.join('\n'),
      confirmText: t('train.rec.finish.askUpdate', { template: templateName ?? '' }),
      secondaryText: t('train.rec.finish.askKeep'),
      onConfirm: () => void complete(extras, chosen, shape, declined),
      onSecondary: () => void complete(extras, [], [], canOffer ? proposed : []),
    });
  }

  async function complete(extras: FinishExtras, changes: TemplateLoadChange[], shape: TemplateStructureChange[], kept: TemplateLoadChange[]) {
    setBusy(true);
    try {
      const ok = await onFinish(extras, changes, shape, kept);
      if (ok === false) setSaveErr(t('train.workoutSaveErr'));
    } catch (e) {
      // A catch that resets and rethrows, then the same reset after it: a
      // `finally` cannot be lowered by React Compiler, which skipped the
      // whole sheet. Same effect — reset on both paths, the error propagates.
      setBusy(false);
      throw e;
    }
    setBusy(false);
  }

  // What the save drops, in ONE "Not saved" line (S25 Train-18): lifts not
  // started and planned sets skipped each said "— left out" on a line of
  // their own. Up to two lifts are named; past that the list ran to five
  // lines on a sheet that opens at 60 % on Android, so it is a count (owner,
  // 2026-11-21).
  //
  // S25 round 2, Train-6: "Left out: Barbell Row, Overhead Press (not
  // started); 2 planned sets not done" is now "Not done: Barbell Row,
  // Overhead Press, 2 sets of Bench Press" — one list, one name for it.
  const dropped = [
    summary.unstarted.length > UNSTARTED_NAMED_MAX
      ? plural(t, locale, 'train.notDoneLifts', summary.unstarted.length)
      : summary.unstarted.length > 0
        ? summary.unstarted.map((name) => localizeSeedExerciseName(name, locale)).join(', ')
        : null,
    ...(summary.skipped.length > UNSTARTED_NAMED_MAX
      ? [plural(t, locale, 'train.notDoneSets', summary.skippedSets)]
      : summary.skipped.map((s) => plural(t, locale, 'train.notDoneSetsOf', s.n, { name: localizeSeedExerciseName(s.name, locale) }))),
  ].filter((s): s is string => s != null);
  const notes = [
    dropped.length > 0 ? { id: 'finish-not-saved', text: t('train.notDone', { items: dropped.join(', ') }) } : null,
    summary.untickedSets > 0
      ? { id: 'finish-unticked', text: plural(t, locale, 'train.untickedSets', summary.untickedSets) }
      : null,
    // A planned run left unlogged is dropped at Complete, like a lift never
    // started — said, not silent (L-N12).
    ...unloggedCardioNames(session, t).map((name, i) => ({ id: `finish-unlogged-cardio-${i}`, text: t('train.unloggedCardio', { name }) })),
  ].filter((n): n is { id: string; text: string } => n != null);

  const tile = (key: string, value: string, label: string, shrink = false, spoken?: string) => (
    <View
      key={key}
      style={[styles.summaryTile, largeText && styles.summaryTileRow]}
      accessible
      accessibilityLabel={spoken ?? `${label}: ${value}`}
    >
      {largeText ? <Text style={styles.summaryLabel}>{label}</Text> : null}
      {/* Stacked rows (large text): the value shrinks and wraps beside its
          label instead of clipping — "1,14" for 1,140 lb (QA R2 iOS, AX5). */}
      <Text
        style={[styles.summaryValue, largeText && { flexShrink: 1, textAlign: 'right' }]}
        numberOfLines={largeText ? undefined : 1}
        adjustsFontSizeToFit={shrink && !largeText}
      >
        {value}
      </Text>
      {largeText ? null : <Text style={styles.summaryLabel}>{label}</Text>}
    </View>
  );

  // Pinned below the scroll: the one action the sheet exists for is always on
  // screen — except at accessibility sizes, where it ends the scroll.
  const footer = (
    <View style={styles.finishFooter} testID="finish-footer">
      {moreCalls && !inlineFooter && calls.length > 0 ? (
        // The sheet ended on a clean line, with the next loads out of sight
        // under it (UX r7 walk-lifter-android-U-WALK-2-1). Sight only: a screen
        // reader walks straight on to them.
        <Touchable
          style={styles.finishMore}
          onPress={() => {
            haptics.tap();
            scrollRef.current?.scrollTo({ y: fold.current.calls, animated: true });
          }}
          accessible={false}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          testID="finish-more-calls"
        >
          <Text style={styles.finishMoreText}>{t('train.rec.finish.heading')}</Text>
          <Ionicons name="chevron-down" size={16} color={colors.teal} />
        </Touchable>
      ) : null}
      {saveErr ? (
        <Text
          style={[styles.sheetHint, { color: colors.danger }]}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          testID="finish-save-error"
        >
          {saveErr}
        </Text>
      ) : null}

      {/* The button IS the retry: a failed save leaves the sheet open with
          the typed values and the error line above, and tapping Complete
          again re-runs the same write (`s18-train-finish.test.tsx`). */}
      <Touchable
        style={[styles.finishBtn, styles.finishFooterBtn]}
        onPress={finish}
        disabled={busy}
        accessibilityRole="button"
        accessibilityState={{ disabled: busy, busy }}
        testID="finish-confirm"
      >
        <Text style={styles.finishText}>{busy ? t('common.saving') : t('train.complete')}</Text>
      </Touchable>
      {/* The way back, under the one the sheet exists for (S25 round 2,
          Train-5: "Keep training" sat in the header and pushed the title
          off-centre). Finish and Keep training are the pair; Discard is a
          quiet text button set apart below them (S25 r13 TRN-2: side by side
          at equal weight, the way out read as the other half of a choice). */}
      <Touchable
        style={styles.finishDiscardBtn}
        onPress={requestClose}
        disabled={busy}
        accessibilityRole="button"
        testID="finish-keep-training"
      >
        <Text style={styles.keepTrainingText}>{t('train.keepTraining')}</Text>
      </Touchable>
      {onDiscard ? (
        <Touchable
          style={[styles.finishDiscardBtn, styles.finishDiscardApart]}
          onPress={onDiscard}
          disabled={busy}
          accessibilityRole="button"
          testID="finish-discard"
        >
          <Text style={styles.discardQuietText}>{t('train.discardWorkout')}</Text>
        </Touchable>
      ) : null}
    </View>
  );

  return (
    <BottomSheet
      native
      // iOS full height (F1); Android 60 % then full on a drag (F12) — see
      // FINISH_DETENTS and BelowFoldSpacer.
      detents={FINISH_DETENTS}
      // Guarded once something is typed: a swipe then asks instead of
      // throwing the number away.
      guarded={typed}
      onRequestClose={requestClose}
      visible={visible}
      onClose={onClose}
      contentStyle={styles.sheetBody}
      maxHeight="80%"
    >
      {/* A plain title (S25 round 2, Train-5): "Keep training" is in the
          pinned footer. At accessibility sizes the footer ends the scroll, so
          there the way back stays up here too. */}
      <SheetHeader
        title={t('train.finishTitle')}
        leading={inlineFooter ? { label: t('train.keepTraining'), onPress: requestClose, testID: 'finish-keep-training-top' } : undefined}
      />
      {/* Scroll so the numeric keyboard can't hide the fields (the sheet
          route pads a height-detent sheet for the keyboard, so the footer
          rides above it). */}
      <ScrollView
        ref={scrollRef}
        nestedScrollEnabled
        onLayout={(ev) => {
          fold.current.view = ev.nativeEvent.layout.height;
          checkFold();
        }}
        onScroll={(ev) => {
          fold.current.y = ev.nativeEvent.contentOffset.y;
          checkFold();
        }}
        scrollEventThrottle={32}
        style={styles.finishScrollHug}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.finishScroll}
        testID="finish-scroll"
      >
        <View style={[styles.summaryGrid, largeText && styles.summaryGridStacked]} testID="finish-summary">
          {tile('time', durationText(shownMin, t), t('train.summaryTime'), true)}
          {tile('volume', formatLoad(summary.volume, unitSystem, 0), t('train.summaryVolume'), true)}
          {/* Spoken as a count ("1 set"), not "Set: 1" (S25 r10). */}
          {tile('sets', String(summary.sets), t(summary.sets === 1 ? 'train.summarySet' : 'train.summarySets'), false, plural(t, locale, 'train.summarySetsA11y', summary.sets))}
        </View>

        {/* What was done leads (S25 Train-1); a record follows the tiles. */}
        {prCount > 0 ? (
          <Animated.View entering={enterUp(0)} style={styles.prHero} testID="finish-pr-hero">
            <Animated.View style={trophyPulse}>
              <Ionicons name="trophy" size={28} color={colors.good} />
            </Animated.View>
            <Text style={styles.prHeroText} accessibilityRole="header">{prHead}</Text>
          </Animated.View>
        ) : null}

        {/* Open for hours: more likely forgotten than finished. The interval
            would be saved as the session's length, and the superset report
            compares it — so ask for the real one (F15). Optional. */}
        {longOpen ? (
          <View style={styles.finishField} testID="finish-long-open">
            <Text style={styles.summaryLine}>
              {lengthCall.overCap
                ? lengthCall.lastSetAt
                  ? t('train.finishCapLastSet', { time: durationText(summary.durationMin, t), n: lengthCall.suggestedMin, at: formatTime(lengthCall.lastSetAt, locale) })
                  : t('train.finishCapUntimed', { time: durationText(summary.durationMin, t), n: lengthCall.suggestedMin })
                : lengthCall.untimed
                  ? t('train.finishUntimed', { time: durationText(summary.durationMin, t) })
                  : t('train.finishLengthAsk', { time: durationText(summary.durationMin, t) })}
            </Text>
            {lengthCall.overCap ? (
              <Touchable
                style={styles.finishKeepLong}
                onPress={() => setKeepLong((k) => !k)}
                accessibilityRole="switch"
                accessibilityState={{ checked: keepLong }}
                testID="finish-keep-long"
              >
                <Text style={[styles.sheetHint, { color: colors.accent }]}>
                  {keepLong
                    ? t('train.finishKeepingLong', { time: durationText(summary.durationMin, t) })
                    : t('train.finishKeepLong', { time: durationText(summary.durationMin, t) })}
                </Text>
              </Touchable>
            ) : null}
            <Text style={styles.fieldLabel}>{t('train.finishLengthLabel')}</Text>
            <SheetTextInput
              style={styles.input}
              placeholder="—"
              placeholderTextColor={colors.faint}
              keyboardType="number-pad"
              value={length}
              onChangeText={setLength}
              selectTextOnFocus
              {...doneKey}
              accessibilityLabel={t('train.finishLengthLabel')}
              testID="finish-length"
            />
            {lengthErr ? (
              <Text
                style={[styles.sheetHint, { color: colors.danger }]}
                accessibilityRole="alert"
                accessibilityLiveRegion="polite"
                testID="finish-length-error"
              >
                {lengthErr}
              </Text>
            ) : null}
          </View>
        ) : null}

        {/* One record is the heading above; two or more are listed under it. */}
        {prCount > 1
          ? summary.prs.map((pr) => (
              <View key={pr.exerciseId} style={styles.syncRow} testID={`finish-pr-${pr.exerciseId}`}>
                <Ionicons name="trophy-outline" size={16} color={colors.good} />
                <Text style={[styles.summaryBest, { flexShrink: 1 }]}>{prLine(pr)}</Text>
              </View>
            ))
          : null}
        {/* No record to lead with: name the best set instead — the one line
            of a finished workout worth reading twice (Train re-score 3). */}
        {prCount === 0 && summary.topSet ? (
          <View style={styles.syncRow} testID="finish-top-set">
            <Ionicons name="barbell-outline" size={16} color={colors.muted} />
            <Text style={[styles.summaryBest, { flexShrink: 1 }]}>
              {t('train.summaryTopSet', {
                name: localizeSeedExerciseName(summary.topSet.name, locale),
                weight: formatLoad(summary.topSet.weight, unitsOf(summary.topSet.exerciseId)),
                reps: summary.topSet.reps,
              })}
            </Text>
          </View>
        ) : null}
        {/* Like for like (F4): the lifts this session logged, against the
            same lifts last time — and said so when last time had more. */}
        {/* S25 round 2, Train-6: what moved, in the lifter's own unit —
            "Bench Press: +5 lb vs last time" — rather than "+3% volume vs last
            time, on the 1 set done both times". The volume line is kept only
            for a workout where no lift's weight moved. */}
        {loadLines.length > 0 ? (
          <View testID="finish-vs-last">
            {loadLines.map((line) => (
              <Text key={line} style={styles.summaryLine}>{line}</Text>
            ))}
          </View>
        ) : vsLast != null && vsLast !== 0 && wholeWorkout && (summary.loadChanges.length === 0 || vsLastName) ? (
          // The session against the last one of its template, in the
          // lifter's unit (S25 r7 TRN-11): with the one lift that moved said
          // by its record, nothing compared the workout as a whole.
          //
          // S25 r8 TRN-1: the workout-level line only when every planned set
          // was done. "+40 lb (+3%) volume vs last Upper A" under a 1,400 lb
          // tile, against last time's 10,680, read as the whole workout; with
          // sets skipped it named the one lift compared — and r9 TRN-1 read
          // "Bench Press: +40 lb vs last time" from 1 set of 3 while the lift's
          // volume fell ~66%. With anything skipped there is no honest
          // comparison to print, so the line is not shown at all.
          <Text style={styles.summaryLine} testID="finish-vs-last">
            {vsLastName
                ? t('train.summaryVsLastNamed', { delta: volumeDelta, name: vsLastName })
                : t('train.summaryVsLast', { delta: `${vsLast > 0 ? '+' : '−'}${Math.abs(vsLast)}%` })}
          </Text>
        ) : null}

        {/* What the save will drop or keep without being asked, said here
            while it can still be done (Train re-score 3; F9): lifts not
            started, planned sets skipped inside a started lift, and sets
            with numbers but no tick. Never blocking. */}
        {notes.length > 0 ? (
          <View style={styles.invalidBox} testID="finish-unsaved">
            <Ionicons name="alert-circle-outline" size={18} color={colors.muted} />
            <View style={{ flex: 1, gap: space.xs }}>
              {notes.map((n) => (
                <Text key={n.id} style={[styles.invalidHint, { marginTop: 0 }]} testID={n.id}>
                  {n.text}
                </Text>
              ))}
            </View>
          </View>
        ) : null}

        {calls.length > 0 ? (
          <View
            onLayout={(ev) => {
              fold.current.calls = ev.nativeEvent.layout.y;
              checkFold();
            }}
            testID="finish-calls"
          >
            <Text style={styles.invalidHeading} accessibilityRole="header">{t('train.rec.finish.heading')}</Text>
            {calls.map((c) => (
              <FinishCallRow
                key={c.exerciseId}
                call={c}
                change={changeFor.get(c.exerciseId)}
                toggle={canOffer && changeFor.has(c.exerciseId)}
                templateName={templateName}
                on={isOn(c.exerciseId)}
                onToggle={() =>
                  setFlipped((cur) => {
                    const next = new Set(cur);
                    if (next.has(c.exerciseId)) next.delete(c.exerciseId);
                    else next.add(c.exerciseId);
                    return next;
                  })
                }
              />
            ))}
            {calls.some((c) => c.rec.action === 'repeat-invalid') ? (
              <Text style={styles.invalidHint}>{t('train.invalidHint')}</Text>
            ) : null}
            {templateName != null && autoApply && proposed.length > 0 ? (
              <Text style={styles.sheetHint} testID="finish-auto-apply">
                {t('train.rec.finish.auto', { template: templateName })}
              </Text>
            ) : null}
          </View>
        ) : null}

        {aboveZone2 ? (
          <View style={styles.blockedRow} testID="finish-above-zone2">
            <Ionicons name="information-circle-outline" size={16} color={colors.muted} />
            <Text style={styles.blockedText}>{t('cardio.aboveZone2')}</Text>
          </View>
        ) : null}

        {zone2NoRpe.length > 0 && onSetRpe ? (
          <View style={styles.invalidBox} testID="finish-zone2-rpe">
            <Ionicons name="alert-circle-outline" size={18} color={colors.warn} />
            <View style={{ flex: 1, gap: space.xs }}>
              <Text style={styles.invalidHeading}>{t('train.zone2RpeHeading')}</Text>
              {zone2NoRpe.map((b) => (
                <View key={b.blockIndex} style={{ gap: space.xs }}>
                  <Text style={styles.invalidRow}>
                    <Text style={styles.invalidName}>{b.label}</Text>
                    {` · ${t('cardio.rpeHintZone2')}`}
                  </Text>
                  <View style={styles.rpeChipRow} accessibilityRole="radiogroup" accessibilityLabel={`${t('cardio.rpe')}, ${b.label}`}>
                    {Array.from({ length: 10 }, (_, k) => k + 1).map((n) => (
                      <Touchable
                        key={n}
                        style={styles.rpeChip}
                        onPress={() => {
                          haptics.tap();
                          setSaveErr('');
                          onSetRpe(b.blockIndex, n);
                        }}
                        accessibilityRole="radio"
                        accessibilityLabel={`${t('cardio.rpe')} ${n}`}
                        testID={`finish-rpe-${b.blockIndex}-${n}`}
                      >
                        <Text style={styles.rirMissingBtnText}>{n}</Text>
                      </Touchable>
                    ))}
                  </View>
                </View>
              ))}
              <Text style={styles.invalidHint}>{t('train.zone2RpeHint')}</Text>
            </View>
          </View>
        ) : null}

        {requiredRir.length > 0 && onSetRir ? (
          <View style={styles.invalidBox} testID="finish-rir-required">
            <Ionicons name="alert-circle-outline" size={18} color={colors.warn} />
            <View style={{ flex: 1, gap: space.xs }}>
              <Text style={styles.invalidHeading}>{t('train.rirRequiredFinishHeading')}</Text>
              {requiredRir.map((r) => (
                <View key={r.exerciseIndex} style={{ gap: space.xs }}>
                  <Text style={styles.invalidRow}>
                    <Text style={styles.invalidName}>{localizeSeedExerciseName(r.name, locale)}</Text>
                    {` · ${t('train.rirRequiredFinishRow', { n: r.setLabel ?? String(r.setIndex + 1), target: r.targetRir })}`}
                  </Text>
                  <View style={styles.rpeChipRow} accessibilityRole="radiogroup" accessibilityLabel={`${t('train.rirPrompt')}, ${localizeSeedExerciseName(r.name, locale)}`}>
                    {RIR_PICKS.map((n) => (
                      <Touchable
                        key={n}
                        style={[styles.rpeChip, n === r.targetRir && styles.rirRequiredTarget]}
                        onPress={() => {
                          haptics.tap();
                          setSaveErr('');
                          onSetRir(r.exerciseIndex, r.setIndex, n);
                        }}
                        accessibilityRole="radio"
                        accessibilityLabel={`RIR ${n}, ${localizeSeedExerciseName(r.name, locale)}`}
                        testID={`finish-rir-required-${r.exerciseIndex}-${n}`}
                      >
                        <Text style={styles.rirMissingBtnText}>{n}</Text>
                      </Touchable>
                    ))}
                  </View>
                </View>
              ))}
              <Text style={styles.invalidHint}>{t('train.rirRequiredHint')}</Text>
            </View>
          </View>
        ) : null}

        {/* Optional RIR (S25 r6 TR-2): one plain line per lift and two
            choices. It said "RIR missing — a blank is read as 0" over a
            4-line paragraph of engine words, and its one tap wrote 0 ("taken
            to failure") on a straight-set lift. "Add RIR" opens the 0–5
            scale with the lift's target outlined; "Leave blank" keeps the
            blanks and is not asked again at Complete. */}
        {pendingRir.length > 0 && onFillRir ? (
          <View style={styles.invalidBox} testID="finish-rir-missing">
            <Ionicons name="information-circle-outline" size={18} color={colors.muted} />
            <View style={{ flex: 1, gap: space.sm }}>
              {pendingRir.map((m) => {
                const open = rirAdding.has(m.exerciseIndex);
                return (
                  <View key={m.exerciseIndex} style={{ gap: space.xs }}>
                    <Text style={styles.invalidRow}>
                      <Text style={styles.invalidName}>{localizeSeedExerciseName(m.name, locale)}</Text>
                      {` · ${plural(t, locale, 'train.rirMissingFinishSets', m.setIndexes.length)}`}
                    </Text>
                    {open ? (
                      <>
                        <View style={styles.rpeChipRow} accessibilityRole="radiogroup" accessibilityLabel={`${t('train.rirPrompt')}, ${localizeSeedExerciseName(m.name, locale)}`}>
                          {RIR_PICKS.map((n) => (
                            <Touchable
                              key={n}
                              style={[styles.rpeChip, n === (m.targetRir ?? 0) && styles.rirRequiredTarget]}
                              onPress={() => {
                                haptics.tap();
                                onFillRir([m], n);
                              }}
                              accessibilityRole="radio"
                              accessibilityLabel={`RIR ${n}, ${localizeSeedExerciseName(m.name, locale)}`}
                              testID={`finish-rir-pick-${m.exerciseIndex}-${n}`}
                            >
                              <Text style={styles.rirMissingBtnText}>{n}</Text>
                            </Touchable>
                          ))}
                        </View>
                        {m.clustered ? <Text style={[styles.invalidHint, { marginTop: 0 }]}>{t('train.rirMissingClusterHint')}</Text> : null}
                        <Text style={[styles.invalidHint, { marginTop: 0 }]}>{t('train.rirMissingFinishHint')}</Text>
                      </>
                    ) : (
                      <View style={styles.rirMissingRow}>
                        <Touchable
                          style={styles.rirMissingBtn}
                          onPress={() => {
                            haptics.tap();
                            setRirAdding((cur) => new Set(cur).add(m.exerciseIndex));
                          }}
                          accessibilityRole="button"
                          accessibilityLabel={`${t('train.rirMissingAdd')}, ${localizeSeedExerciseName(m.name, locale)}`}
                          testID={`finish-rir-add-${m.exerciseIndex}`}
                        >
                          <Text style={styles.rirMissingBtnText}>{t('train.rirMissingAdd')}</Text>
                        </Touchable>
                        <Touchable
                          style={styles.rirMissingBtnQuiet}
                          onPress={() => {
                            haptics.tap();
                            setRirLeftBlank((cur) => new Set(cur).add(m.exerciseIndex));
                          }}
                          accessibilityRole="button"
                          accessibilityLabel={`${t('train.rirMissingFinishLeave')}, ${localizeSeedExerciseName(m.name, locale)}`}
                          testID={`finish-rir-blank-${m.exerciseIndex}`}
                        >
                          <Text style={styles.rirMissingBtnQuietText}>{t('train.rirMissingFinishLeave')}</Text>
                        </Touchable>
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          </View>
        ) : null}

        {invalidRest.length > 0 ? (
          <View style={styles.invalidBox} testID="finish-invalid-activations">
            <Ionicons name="information-circle-outline" size={18} color={colors.muted} />
            <View style={{ flex: 1 }}>
              <Text style={styles.invalidHeading}>{t('train.invalidHeading')}</Text>
              {invalidRest.map((f) => (
                <Text key={f.exerciseId} style={styles.invalidRow}>
                  <Text style={styles.invalidName}>{localizeSeedExerciseName(f.name, locale)}</Text>
                  {' — '}
                  {t(activationIssueKey(f.issue))}
                </Text>
              ))}
              <Text style={styles.invalidHint}>{t('train.invalidHint')}</Text>
            </View>
          </View>
        ) : null}

        <Touchable
          style={styles.moreRow}
          onPress={() => setExtrasOpen((o) => !o)}
          accessibilityRole="button"
          accessibilityState={{ expanded: extrasOpen }}
          accessibilityLabel={t('train.finishExtras')}
          testID="finish-extras"
        >
          <Text style={styles.moreText}>{t('train.finishExtras')}</Text>
          <Ionicons name={extrasOpen ? 'chevron-up' : 'chevron-down'} size={16} color={colors.muted} />
        </Touchable>

        {extrasOpen ? (
          <>
            <Text style={styles.sheetHint}>{t('train.finishHint')}</Text>
            <View style={styles.finishRow}>
              <View style={styles.finishField}>
                <Text style={styles.fieldLabel}>
                  {t('train.bodyweight', { unit: bodyWeightUnit(unitSystem) })}
                </Text>
                <SheetTextInput
                  style={styles.input}
                  placeholder="—"
                  placeholderTextColor={colors.faint}
                  keyboardType="numeric"
                  value={bodyweight}
                  onChangeText={setBodyweight}
                  selectTextOnFocus
                  {...doneKey}
                  // The placeholder is a dash; without a label a screen
                  // reader announced the field as "dash" (UX_AUDIT S20).
                  accessibilityLabel={t('train.bodyweight', { unit: bodyWeightUnit(unitSystem) })}
                  testID="finish-bodyweight"
                />
                {weightErr ? (
                  <Text
                    style={[styles.sheetHint, { color: colors.danger }]}
                    accessibilityRole="alert"
                    accessibilityLiveRegion="polite"
                    testID="finish-bodyweight-error"
                  >
                    {weightErr}
                  </Text>
                ) : null}
              </View>
              <View style={styles.finishField}>
                <Text style={styles.fieldLabel}>{t('train.sleepH')}</Text>
                <SheetTextInput
                  style={styles.input}
                  placeholder="—"
                  placeholderTextColor={colors.faint}
                  keyboardType="numeric"
                  value={sleep}
                  onChangeText={setSleep}
                  selectTextOnFocus
                  {...doneKey}
                  accessibilityLabel={t('train.sleepHoursA11y')}
                  testID="finish-sleep"
                />
                {sleepErr ? (
                  <Text
                    style={[styles.sheetHint, { color: colors.danger }]}
                    accessibilityRole="alert"
                    accessibilityLiveRegion="polite"
                    testID="finish-sleep-error"
                  >
                    {sleepErr}
                  </Text>
                ) : null}
              </View>
            </View>
          </>
        ) : null}
        {inlineFooter ? footer : null}
      </ScrollView>

      {inlineFooter ? null : footer}
      <BelowFoldSpacer />
    </BottomSheet>
  );
}

/**
 * One lift's call on the finish sheet (S25 round 2, Train-1): the name, ONE
 * line for next time — "Next time: 175 lb (same as today)" — and, when the
 * call would move the template, a labelled switch that says what it does:
 * "Update Upper A to 175 lb". It said "175 lb · HOLD", "Based on 1 of 3
 * sets", "Lowest set was 8 of 8 reps… 1 so far", "Template 170 → 175 (the
 * weight you lifted)" and an unlabelled box: one answer told three ways.
 * The reason stays only where it explains a CHANGE (more weight, less, a
 * stall, a session it could not read); a hold needs none.
 */
function FinishCallRow({
  call,
  change,
  toggle,
  on,
  onToggle,
  templateName,
}: {
  call: FinishCall;
  change?: TemplateLoadChange;
  /** Offer the per-lift template-update switch. */
  toggle: boolean;
  on: boolean;
  onToggle: () => void;
  templateName: string | null;
}) {
  const t = useT();
  const locale = useLocale();
  const unitSystem = useUnitSystem();
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const text = recommendationText(call.rec, unitSystem, t);
  if (!text) return null;
  const fmt = (lb: number) => formatLoad(lb, unitSystem);
  const load = call.rec.load != null && (call.rec.load !== 0 || call.rec.assisted) ? call.rec.load : null;
  const today = call.today ?? null;
  const next = load == null
    ? null
    : today == null
      ? t('train.rec.finish.next', { load: fmt(load) })
      : Math.abs(load - today) < 0.01
        ? t('train.rec.finish.nextSame', { load: fmt(load) })
        : t(load > today ? 'train.rec.finish.nextUp' : 'train.rec.finish.nextDown', { load: fmt(load), today: fmt(today) });
  const why = text.call !== 'hold' || next == null;
  // A chip's word is measured from TODAY's weight when there is one (S25 r14
  // TRN-1): after 175 today, "170 lb · keep" read as staying put while it was a
  // step down, and "175 lb · move up" as a step up while it was the same weight.
  const relToday = (lb: number) =>
    today == null
      ? null
      : t(
        Math.abs(lb - today) < 0.01
          ? 'train.rec.finish.optSameToday'
          : lb > today
            ? 'train.rec.finish.optMoveUp'
            : 'train.rec.finish.optMoveDown',
        { load: fmt(lb) },
      );
  // A lift logged in part (S25 r20 TRN-28b): both chips name the load the
  // next session STARTS at, as the line under them does ("…so next time
  // starts at 170 lb. Pick 175 lb to start there instead."). "170 lb · your
  // template" named storage, and "template" meant 175 on the template card.
  const startAt = (lb: number) => t('train.rec.finish.optStartAt', { load: fmt(lb) });
  const partialKeep = change?.from != null && call.logged < call.planned;
  const choice = toggle && change && templateName != null
    ? partialKeep
      ? { update: startAt(change.to), keep: startAt(change.from!) }
      : {
      // Each chip says what it DOES (S25 r13 TRN-3): "· suggested" sat on the
      // chip that was not picked, beside "· template", and read as a clash.
      update: relToday(change.to) ?? t(
        change.from == null
          ? 'train.rec.finish.optSuggested'
          : change.to > change.from
            ? 'train.rec.finish.optMoveUp'
            : 'train.rec.finish.optMoveDown',
        { load: fmt(change.to) },
      ),
      // A lift logged in part keeps its template by default (S25 Train-2).
      // Measured from today, that default read "170 lb · move down" right
      // after a new best at 175, with no reason (S25 r17 TRN-1): it names the
      // template instead, and the line under the chips says why it stays.
      keep: change.from != null
        ? relToday(change.from) ?? t('train.rec.finish.optTemplate', { load: fmt(change.from) })
        : t('train.rec.finish.optTemplateAsIs'),
    }
    : null;
  const partial = choice != null && call.logged < call.planned;
  // ONE block when the template can move (S25 r5 TR-1): "Bench Press next
  // time: [175 lb · suggested ✓] [170 lb · template]". It said "Next time:
  // 175 lb (same as today)" AND "Upper A next time: [Start at 175 lb] [Keep
  // 170 lb]" — the same number twice under two headings. The name carries
  // "next time", the chips carry the numbers, and the picked one shows a
  // check as well as its fill (A17).
  return (
    <View style={styles.callRow} testID={`finish-call-${call.exerciseId}`}>
      <View style={styles.callMain}>
        {choice ? (
          <Text style={styles.callName} testID={`finish-change-${call.exerciseId}`}>
            {t('train.rec.finish.liftNext', { name: localizeSeedExerciseName(call.name, locale) })}
          </Text>
        ) : (
          <>
            <Text style={styles.callName}>{localizeSeedExerciseName(call.name, locale)}</Text>
            {next ? (
              <Text style={styles.recPlain} testID={`finish-call-${call.exerciseId}-headline`}>{next}</Text>
            ) : null}
          </>
        )}
        {choice ? (
          <View
            style={[styles.kindChips, styles.callChoice]}
            accessibilityRole="radiogroup"
            accessibilityLabel={t('train.rec.finish.liftNext', { name: localizeSeedExerciseName(call.name, locale) })}
          >
            {/* The default chip first (S25 r18 TRN-22): a lift logged in
                part keeps its template by default (`isOn`), and with that
                chip second the eye read the alternative first. */}
            {(partial
              ? ([
                [false, choice.keep, `finish-keep-${call.exerciseId}`],
                [true, choice.update, `finish-toggle-${call.exerciseId}`],
              ] as const)
              : ([
                [true, choice.update, `finish-toggle-${call.exerciseId}`],
                [false, choice.keep, `finish-keep-${call.exerciseId}`],
              ] as const)
            ).map(([value, label, testID]) => {
              const picked = on === value;
              return (
                <Touchable
                  key={testID}
                  style={[styles.kindChip, styles.callChoiceChip, picked && styles.kindChipOn]}
                  onPress={() => {
                    if (!picked) onToggle();
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: picked, selected: picked }}
                  accessibilityLabel={`${label}, ${templateName}`}
                  testID={testID}
                >
                  {picked ? (
                    <Ionicons
                      name="checkmark"
                      size={16}
                      color={colors.onInk}
                      importantForAccessibility="no-hide-descendants"
                      accessibilityElementsHidden
                      testID={`${testID}-check`}
                    />
                  ) : null}
                  <Text style={[styles.callChoiceText, picked && styles.kindChipTextOn]}>{label}</Text>
                </Touchable>
              );
            })}
          </View>
        ) : null}
        {/* Not on a lift logged in part (UX r3 ignia-r-finish-U-OTHER-1): the
            engine's reason ("Held 8 reps on every set for 2 sessions.") is
            why the template would step UP, and it sat over a default that
            starts lower; the partial line under the chips is the reason
            for that default, and the only one shown. */}
        {why && !partial ? <Text style={styles.recReason} testID={`finish-call-${call.exerciseId}-reason`}>{text.reason}</Text> : null}
        {why && text.stall.length > 0 ? <Text style={styles.recNote}>{text.stall[0]}</Text> : null}
        {/* Why the template is the default for a lift logged in part (S25
            Train-2 kept it off then; r5 TR-1 says so beside the choice). */}
        {partial && change ? (
          <Text style={styles.recNote} testID={`finish-call-${call.exerciseId}-partial`}>
            {/* Says what each chip does, with the numbers (S25 r12 TRN-2):
                "the template stays unless you pick 175 lb" made the reader
                work out which chip that was. */}
            {/* The lifter already saw the step (S25 r23 TRN-45): the card,
                editor and session said "175 lb · up from 170 lb", so the
                default chip takes next time BACK to 170, and "too few to
                change the template" said the opposite. */}
            {change.from == null
              ? t('train.rec.finish.partialWhyAsIs', { done: call.logged, planned: call.planned, load: fmt(change.to) })
              : call.shownStart != null && Math.abs(call.shownStart - change.to) < 0.01 && Math.abs(change.to - change.from) >= 0.01
              ? t(change.to > change.from ? 'train.rec.finish.partialBackUp' : 'train.rec.finish.partialBackDown', {
                  done: call.logged,
                  planned: call.planned,
                  from: fmt(change.from),
                  load: fmt(change.to),
                })
              : t(change.to >= change.from ? 'train.rec.finish.partialWhyUp' : 'train.rec.finish.partialWhyDown', {
                  done: call.logged,
                  planned: call.planned,
                  from: fmt(change.from),
                  load: fmt(change.to),
                })}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** The template draft `saveTemplate` writes: the whole doc minus its id and
 *  stamps, with `exercises` replaced whole — `loadLog` included, since the
 *  write is a full overwrite of the array. */
function templateDraftWith(tpl: WorkoutTemplate, exercises: TemplateExercise[]) {
  const { id: _id, createdAt: _c, updatedAt: _u, ...draft } = tpl;
  return { ...draft, exercises };
}

/**
 * The Finish sheet as the SCREEN mounts it, wired to the hook.
 *
 * Owned by the screen rather than by `ActiveSession` because finishing
 * unmounts the session, and a native sheet has to be closed by an owner that
 * is still mounted. It holds the last live session while it closes, so its
 * content does not blank mid-animation.
 *
 * It also owns the engine's calls at the finish boundary: computed here with
 * the session counted as the newest completed one, applied to the template
 * through the hook's `saveTemplate` (the same path the rest picker's "Keep
 * for this lift" writes) — AFTER the workout is recorded, either because the
 * lifter answered "Update and complete" or because auto-apply is on. Never
 * otherwise, and never for a workout that was then discarded (F2: the old
 * Apply button wrote the template before the session existed).
 */
export function TrainFinishSheet({
  train,
  visible,
  onClose,
  onShare,
  askLength = false,
  presetMin,
}: {
  train: Pick<TrainState, 'active' | 'editingExisting' | 'templates' | 'recentSessions' | 'finishWorkout'>
    & Partial<Pick<TrainState, 'catalog' | 'engineCatalog' | 'saveTemplate' | 'trainingPhase' | 'autoApplyProgression' | 'maybeAutoSwitchProgram' | 'discardWorkout' | 'undoDiscard' | 'commitDiscard' | 'programVersion' | 'dispatch' | 'commitActive'>>;
  visible: boolean;
  onClose: () => void;
  /** Share the workout just finished — offered on the "Workout saved" receipt. */
  onShare?: (session: WorkoutSession) => void;
  /** Ask for the length (`FinishSheet.askLength`). */
  askLength?: boolean;
  /** Pre-fill it (`FinishSheet.presetMin`). */
  presetMin?: number;
}) {
  const t = useT();
  const locale = useLocale();
  const unitSystem = useUnitSystem();
  const live = train.active && !train.editingExisting ? train.active : null;
  // What the sheet shows, followed ONLY while it is open. This component is
  // mounted for the whole live session, and `train.active` is a new object on
  // every keystroke — so following it while closed re-ran `finishSummary`
  // and `sessionActivationIssues` (every set of every lift, plus the PR scan
  // over recent sessions) on each digit typed into a set row, for a sheet
  // nobody could see (UX_AUDIT S20). Held after close, so the content does
  // not blank mid-animation, and null until the first open, so the sheet is
  // not even mounted before then.
  //
  // Derived during render (React's "previous value" pattern), not in an
  // effect: an effect would paint one frame of the stale session first.
  const [held, setHeld] = useState<{
    session: WorkoutSession;
    recent: readonly WorkoutSession[];
    templates: TrainState['templates'];
  } | null>(null);
  if (
    visible &&
    live &&
    (held?.session !== live || held.recent !== train.recentSessions || held.templates !== train.templates)
  ) {
    setHeld({ session: live, recent: train.recentSessions, templates: train.templates });
  }
  const session = held?.session ?? null;
  const recentSessions = held?.recent;
  const templates = held?.templates;
  const template = session && templates ? templates.find((tpl) => tpl.id === session.templateId) ?? null : null;
  // Lifts whose activation set cannot be read as a progression input. Judged
  // against the template the session was STARTED from, which is the only way
  // "logged as straight sets where a cluster was prescribed" is detectable —
  // the session alone carries no prescription. An ad-hoc session (no template)
  // still gets the RIR checks, just not that one.
  // The engine reads the session as the save will store it: a lift with
  // nothing logged is dropped there, so it is not read here either. Read as
  // it was, an unstarted myo-reps lift came back `repeat-invalid` with no
  // reason, and its row threw rendering the sheet (S23-10 tests, 2026-10-12).
  const performed = useMemo(
    () => (session
      ? { ...session, exercises: session.exercises.filter((e) => e.sets.some((x) => isLoggedSet(x, e.logStyle ?? DEFAULT_LOG_STYLE))) }
      : null),
    [session],
  );
  const invalid = useMemo(
    () => (performed ? sessionActivationIssues(performed.exercises, template) : []),
    [performed, template],
  );
  // The engine's view: each lift with the lifter's dumbbell step (v2.1).
  const catalog = train.engineCatalog ?? train.catalog;
  const phase = train.trainingPhase ?? 'cut';
  // A deload session moves nothing (Program v2.1, core `deload.ts`): half the
  // clusters at RIR 3 is not a read, so no call — and with no call, nothing
  // to propose or auto-apply.
  const calls = useMemo(
    () =>
      performed && recentSessions && !performed.deload && performed.reentry == null && !performed.notComparable
        ? finishCalls({ session: performed, recentSessions, catalog: catalog ?? [], template, phase, now: performed.date.getTime() })
        : [],
    [performed, recentSessions, catalog, template, phase],
  );
  const recs = useMemo(() => new Map<string, Recommendation>(calls.map((c) => [c.exerciseId, c.rec])), [calls]);
  // The sentence the lifter read is the one the template's `loadLog` keeps.
  const reasonFor = (rec: Recommendation) => reasonText(rec, unitSystem, t);
  // The same sentence as `reasonFor`, built in here from `t` and the unit it
  // closes over: naming the per-render `reasonFor` needed an eslint-disable,
  // and that alone made React Compiler skip the whole screen.
  const proposed = useMemo(
    () =>
      template
        ? proposeTemplateChanges(template.exercises, recs, (rec) => reasonText(rec, unitSystem, t))
        : [],
    [template, recs, t, unitSystem],
  );
  // Lifts added to / removed from the template mid-session (S23-10), read off
  // the LIVE session — before the save prunes unstarted lifts, which are not
  // "removed" (core `template-structure.ts`).
  // Not when the program version moved since the session started (a Settings
  // switch mid-workout swaps the template's body under the same id): the
  // "differences" would be the other version's lifts, and Update would undo
  // the switch (review R2 P2-7). The start's draft marker (`programVersion`,
  // or `templateVersion` on an older session) is the snapshot.
  const programVersion = train.programVersion;
  const startVersion = session ? startProgramVersion(session) : undefined;
  const versionMoved = startVersion != null && programVersion !== startVersion;
  const structure = useMemo(
    // Nor its shape: a deload's halved clusters are not "removed" ones.
    // Nor a re-entry or another gym's session: a lift skipped for want of the
    // machine is not one to drop from the template.
    () => (template && session && !versionMoved && !session.deload && session.reentry == null && !session.notComparable
      ? proposeStructureChanges(template.exercises, session) : []),
    [template, session, versionMoved],
  );
  const autoApply = train.autoApplyProgression === true;
  const canWrite = template?.id != null && train.saveTemplate != null;
  // The LAST working set of a straight rir1/rir2 lift, saved with no RIR (core
  // `setsRequiringRir`, S-v2 2026-10-24): required, never "Leave blank". Not
  // in a deload, where nothing is read. Indices into the LIVE session.
  const requiredRir = useMemo(() => {
    if (!session || session.deload || session.reentry != null) return [];
    return setsRequiringRir(session.exercises, (ex, i) => {
      const row = template?.exercises.find((r) => r.exerciseId === ex.exerciseId);
      const cat = catalog?.find((e) => e.id === ex.exerciseId);
      // The same resolution the live card uses: the row, then the catalog,
      // then (ad hoc) the sets themselves.
      return {
        structure: structureOf(row, cat, row ? undefined : session.exercises[i].sets),
        effortStandard: cat?.effortStandard,
      };
    }).map((r) => ({ ...r, setLabel: setRowLabels(session.exercises[r.exerciseIndex].sets)[r.setIndex] }));
  }, [session, template, catalog]);
  // Indices into the LIVE session, the one `dispatch` patches.
  const missingRir = useMemo(() => {
    if (!session) return [];
    // "Logged RIR last time", read the way the live card reads it for its RIR
    // column (`rirLoggedLastTime`): a lift whose card shows no RIR is never
    // listed here (S25 r6 TR-1).
    const earlier = (recentSessions ?? []).filter((r) => r.id !== session.id);
    const lastRir = new Map<string, boolean>();
    for (const e of session.exercises) {
      if (!lastRir.has(e.exerciseId)) lastRir.set(e.exerciseId, rirLoggedLastTime(earlier, e));
    }
    // Each lift's own target, from its effort standard (Program v2.1): a
    // RIR 1 lift is offered 1, not 0.
    // A required last set is asked for in its own, blocking section — never
    // here too, where "Leave blank" would offer the way round it.
    const required = new Map(requiredRir.map((r) => [r.exerciseIndex, r.setIndex]));
    return setsMissingRir(session.exercises, (id) => lastRir.get(id) === true)
      .map((m) => ({
        ...m,
        setIndexes: m.setIndexes.filter((i) => required.get(m.exerciseIndex) !== i),
        // A deload session stops 3 short on every lift (core `DELOAD_RIR`).
        targetRir: session.deload ? DELOAD_RIR : targetRirOf(catalog?.find((e) => e.id === m.exerciseId)?.effortStandard),
        // Only a clustered lift is told where its RIR goes (S25 r6 TR-2).
        clustered: session.exercises[m.exerciseIndex].sets.some((s) => s.kind === 'activation' || s.kind === 'mini' || s.kind === 'continuation'),
      }))
      .filter((m) => m.setIndexes.length > 0);
  }, [session, recentSessions, catalog, requiredRir]);
  const setRir = (exerciseIndex: number, setIndex: number, rir: number) => {
    void train.dispatch?.({ type: 'patchSet', exerciseIndex, setIndex, patch: { rir } }, { defer: true });
    void train.commitActive?.();
  };
  const zone2NoRpe = useMemo(
    () => (session ? zone2MissingRpe(session.cardio).map((i) => ({ blockIndex: i, label: session.cardio?.[i]?.label?.trim() || t('cardio.modality.walk') })) : []),
    [session, t],
  );
  const setRpe = (blockIndex: number, rpe: number) => {
    void train.dispatch?.({ type: 'patchCardio', blockIndex, patch: { rpe } }, { defer: true });
    void train.commitActive?.();
  };
  /** Each listed set at its lift's target RIR — on the first set of each
   *  cluster and on straight working sets; a mini-set is 0, the effort
   *  standard being about the activation (Lift settings says so). `dispatch`
   *  updates the live session synchronously, so a Complete straight after
   *  this saves them. */
  const fillRir = (list: MissingRir[], value?: number) => {
    for (const m of list) {
      const sets = session?.exercises[m.exerciseIndex]?.sets ?? [];
      for (const setIndex of m.setIndexes) {
        const kind = sets[setIndex]?.kind ?? 'working';
        const rir = kind === 'activation' || kind === 'working' ? (value ?? m.targetRir ?? 0) : 0;
        void train.dispatch?.({ type: 'patchSet', exerciseIndex: m.exerciseIndex, setIndex, patch: { rir } }, { defer: true });
      }
    }
    void train.commitActive?.();
  };

  /** Write a template's rows whole; false (and a toast) when it did not land. */
  async function writeRows(tpl: WorkoutTemplate, rows: TemplateExercise[]): Promise<boolean> {
    if (!tpl.id || !train.saveTemplate) return false;
    try {
      await train.saveTemplate(templateDraftWith(tpl, rows), tpl.id);
      return true;
    } catch {
      haptics.warning();
      showToast(t('train.rec.finish.applyErr'), { testID: 'train-toast' });
      return false;
    }
  }

  // Discard from the sheet (F14), confirmed from INSIDE it (a confirm host
  // nested in the sheet, which iOS can present): Cancel leaves the lifter on
  // the summary they were reading. Same words as the session's ⋯ Discard.
  const discard = train.discardWorkout;
  const onDiscard = discard && session
    ? () => {
        const n = sessionCounts(session).sets;
        confirmNative({
          title: t('train.discardWorkoutNamedTitle', { name: (session.templateName && localizeSeedTemplateName(session.templateName, locale)) || t('train.workout') }),
          body: n > 0 ? plural(t, locale, 'train.discardWorkoutLost', n) : t('train.discardConfirm'),
          confirmText: t('train.discardWorkout'),
          destructive: true,
          onConfirm: () => {
            onClose();
            discardWithUndo(
              { discardWorkout: discard, undoDiscard: train.undoDiscard, commitDiscard: train.commitDiscard },
              (session.templateName && localizeSeedTemplateName(session.templateName, locale)) || t('train.workout'),
              t,
            );
          },
        });
      }
    : undefined;

  if (!session || !recentSessions) return null;
  return (
    <FinishSheet
      visible={visible}
      askLength={askLength}
      presetMin={presetMin}
      session={session}
      recentSessions={recentSessions}
      onClose={onClose}
      onDiscard={onDiscard}
      // Reported at the finish boundary, where the whole session is in view
      // and a lift can still be repeated — not as a mid-set interruption.
      // Never gates the save: an unreadable set is still training that
      // happened, and refusing to store it would lose the evidence.
      invalid={invalid}
      calls={calls}
      proposed={canWrite ? proposed : []}
      structure={canWrite ? structure : []}
      templateName={canWrite && template ? localizeSeedTemplateName(template.name, locale, template.seedKey) : null}
      autoApply={autoApply}
      missingRir={missingRir}
      onFillRir={train.dispatch ? fillRir : undefined}
      requiredRir={requiredRir}
      onSetRir={train.dispatch ? setRir : undefined}
      zone2NoRpe={zone2NoRpe}
      aboveZone2={(session?.cardio ?? []).some((b) => isAboveZone2(b))}
      onSetRpe={train.dispatch ? setRpe : undefined}
      onFinish={async (extras, changes, shape, kept = []) => {
        // `finishWorkout` answers `false` when it could not record the
        // finish at all (the hook's boolean contract); a legacy void resolve
        // reads as success. On failure the sheet stays up with the typed
        // values, says so, and does NOT spend a rating prompt — and the
        // template is not touched.
        const ok: unknown = await train.finishWorkout(extras);
        if (ok === false) return false;
        // The template moves only here, after the workout is recorded: the
        // changes the lifter just said yes to, or — with auto-apply on, the
        // one path without a question — every proposed move.
        // `finishProgression` returns `applied: null` with auto-apply off.
        const tpl = canWrite ? train.templates.find((x) => x.id === session.templateId) : undefined;
        let updated: string | null = null;
        let wrote: Promise<boolean> = Promise.resolve(true);
        let after = tpl;
        if (tpl) {
          const at = new Date();
          const { applied } = finishProgression({
            rows: tpl.exercises, recs, autoApply, at, reasonFor,
          });
          // The template as it stands NOW, not as the sheet opened on it.
          const loads = applied ?? (changes.length > 0 ? applyTemplateChanges(tpl.exercises, changes, { at, by: 'engine' }) : null);
          // Then its shape, only when the lifter said "Update" (S23-10) —
          // the lifter's change, so stamped `user`. One write for both.
          const moved = shape.length > 0
            ? applyStructureChanges(loads ?? tpl.exercises, shape, { at, by: 'user' })
            : loads;
          // A move turned down holds the next session at the template's load
          // (S25 r19 TRN-28): without this record the session still opened
          // at the call's load, whatever the sheet said. Not an "update".
          const held = applied ? null : logKeptLoads(moved ?? tpl.exercises, kept, { at, reason: t('train.rec.finish.keptReason') });
          const rows = held ?? moved;
          if (rows) {
            if (moved) updated = localizeSeedTemplateName(tpl.name, locale, tpl.seedKey);
            after = { ...tpl, exercises: rows };
            // Behind the receipt, like the finish itself: a refusal toasts.
            wrote = writeRows(tpl, rows);
          }
        }
        // Program v2's one automatic switch waits for this session — AFTER
        // the progression write, and carrying its loads, so the switch never
        // lands under a write of the old body (`program.ts`).
        const auto = train.maybeAutoSwitchProgram;
        if (auto) {
          void wrote.then(() => auto(session, after)).then((switched) => {
            if (switched) showToast(t('train.program.autoSwitched'), { testID: 'train-toast-program' });
          }).catch(() => undefined);
        }
        onClose();
        haptics.success();
        // A finish recorded offline IS saved — on this phone, until the
        // signal returns — and the receipt says it in those words.
        // Share rides on the receipt — the moment a finished workout is worth
        // showing someone, and the one place it costs nothing to offer.
        const finished = session;
        const saved = isOffline() ? t('train.savedOnPhone') : t('train.workoutSaved');
        showToast(
          updated ? `${saved} · ${t('train.rec.finish.updated', { template: updated })}` : saved,
          onShare
            ? { action: { label: t('train.share'), onPress: () => onShare(finished) }, testID: 'train-toast' }
            : undefined,
        );
        // Finishing a workout is the app's clearest "that went well" beat —
        // the best place to spend one of iOS's few rating requests.
        // Fire-and-forget; it self-throttles and no-ops until the user has
        // enough qualifying days.
        void recordPositiveMoment();
        return true;
      }}
    />
  );
}
