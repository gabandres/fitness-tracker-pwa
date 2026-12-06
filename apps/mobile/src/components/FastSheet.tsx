import Ionicons from '@/components/Icon';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { SheetTextInput } from '@/components/SheetTextInput';
import {
  MAX_FAST_MS,
  type Fast,
  fastHoursParts,
  isStorableFast,
  overlappingFasts,
} from '@macrolog/core';
import { BottomSheet, type SheetCloseVia } from '@/components/BottomSheet';
import { confirmNative } from '@/components/ConfirmSheet';
import { SheetHeader } from '@/components/SheetHeader';
import { showToast, UNDO_TOAST_MS } from '@/components/Toast';
import { type Locale, useLocale, useT } from '@/i18n';
import { announce } from '@/lib/a11y';
import { formatDate, formatNumber, formatTime, localeTag } from '@/lib/date-format';
import * as haptics from '@/lib/haptics';
import { PressScale } from '@/lib/motion';
import { useThemedStyles, useTheme, type Theme } from '@/lib/theme-context';
import { font, radius, space, TARGET } from '@/theme';
import { NativeDateField, hasNativeDateField } from '@/components/NativeDatePicker';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export type FastSheetMode =
  /** A fast that is over — correct its interval, or delete it. */
  | 'edit'
  /** A fast nobody timed. The retroactive "I fasted yesterday and forgot". */
  | 'add'
  /** The fast running RIGHT NOW: only its start exists to be corrected, and
   *  the end is the moving present rather than a value anyone can set. */
  | 'running';

interface Props {
  visible: boolean;
  mode: FastSheetMode;
  /** The stored fast being corrected. Required by `edit`, and by `running` —
   *  where it carries only a start — and ignored by `add`. */
  editing?: Fast | null;
  /**
   * Neighbouring fasts to check the proposed interval against. Deliberately
   * NOT the fasts of one day: the fast you are about to collide with is
   * usually the one that ended the day before (see `useDayFasts`).
   */
  fasts?: readonly Fast[];
  /** Where `add` mode anchors its prefill — the day the user is looking at. */
  anchorEnd?: Date;
  /**
   * `add` mode's interval read off the diary (core `pastFastPrefill`: the gap
   * between meals, never across them). Wins over `anchorEnd`. A window taken
   * from the user's own meals is probably right, so both rows open closed and
   * read alike — "check it and save" — where the 16 h guess opens Started for
   * editing (S25 LOG-1).
   */
  prefill?: { startedAt: Date; endedAt: Date } | null;
  /** `add` mode on Today: a "Start a fast now" button above the past-fast
   *  editor, so the sheet answers both things "Not fasting ›" can mean. */
  onStartNow?: () => void;
  /** In `running` mode the caller re-starts the fast at `startedAt` and the
   *  end is meaningless; in the other two it writes the whole interval. */
  onSave: (startedAt: Date, endedAt: Date) => Promise<void> | void;
  /** Present only in `edit` mode. The caller owns the confirmation prompt. */
  onDelete?: () => void;
  onClose: () => void;
}

/**
 * A fast's default length when there is nothing to copy from.
 *
 * Sixteen hours because it is the most common fast there is, and it is a
 * PREFILL rather than a target: ADR-0032 refuses to ship a goal, a protocol or
 * a streak, and nothing here is stored, scored or compared against it. It
 * exists so the usual case is "check it and save" instead of typing a whole
 * interval from scratch, and every part of it is editable first.
 */
const PREFILL_MS = 16 * HOUR_MS;

/** Round a PREFILL to a clean five minutes. Never applied to a stored fast —
 *  rounding a fast the timer measured would quietly rewrite a real
 *  measurement the moment somebody opened it to look at it. */
function floorTo5(d: Date): Date {
  const out = new Date(d);
  out.setMinutes(Math.floor(out.getMinutes() / 5) * 5, 0, 0);
  return out;
}

/** Same calendar day as `base`, at this hour and minute. Seconds are dropped:
 *  a time somebody typed is asserted to the minute, and carrying a stray 41
 *  seconds forward would make the duration disagree with what they entered. */
function withTime(base: Date, hours: number, minutes: number): Date {
  const d = new Date(base);
  d.setHours(hours, minutes, 0, 0);
  return d;
}

/** `setDate` rather than ±86,400,000 ms: across a DST boundary a day is not
 *  24 hours, and adding the constant would shift the CLOCK time by an hour —
 *  the user would step from 4:00 PM Saturday to 3:00 PM Sunday. */
function addDays(base: Date, delta: number): Date {
  const d = new Date(base);
  d.setDate(d.getDate() + delta);
  return d;
}

/**
 * Does this locale write clock times on a 12-hour dial?
 *
 * Probed by formatting 13:00 rather than read from
 * `resolvedOptions().hour12`, which Hermes has not always populated: a
 * 12-hour locale renders "1 PM" and a 24-hour one contains "13". en and es-PR
 * are 12-hour, pt-BR is 24-hour, and the AM/PM control must not appear in the
 * third — a Brazilian user typing 20 into an hour field beside a PM toggle has
 * been handed two ways to say the same thing and no way to know which wins.
 */
export function localeUses12Hour(tag: string): boolean {
  try {
    return !new Date(2020, 0, 1, 13).toLocaleTimeString(tag, { hour: 'numeric' }).includes('13');
  } catch {
    return true;
  }
}

/** The locale's own word for the half of the day — "AM"/"PM" in en, "a. m."
 *  in es-PR. Hardcoding the English pair would put it on a Spanish screen. */
function dayPeriodLabel(tag: string, hour: number): string {
  try {
    const parts = new Intl.DateTimeFormat(tag, { hour: 'numeric', hour12: true }).formatToParts(
      new Date(2020, 0, 1, hour),
    );
    const found = parts.find((p) => p.type === 'dayPeriod')?.value;
    if (found) return found;
  } catch {
    /* fall through to the literal below */
  }
  return hour < 12 ? 'AM' : 'PM';
}

/**
 * Correct, log or delete one fast.
 *
 * ## You type the time. You do not nudge it.
 *
 * The first build of this sheet adjusted a time with ±15m / ±1h / ±1d buttons,
 * and it was wrong in a way that only showed up on a real fast. Nudges are
 * RELATIVE, so they preserve whatever odd minute the timer happened to record:
 * a fast started at 4:01 PM can be moved to 4:16 or 3:01 or 5:01, and **never
 * to 4:00**. "I actually started at four" — the single most likely correction
 * anybody makes — was unreachable, and no amount of tapping got there.
 *
 * Reported from a device the day it shipped, with a screenshot: *"If a user
 * was fasting at 6:00pm but mistakenly meant 4:00pm, I can't do that."*
 * Followed by the design verdict, which is the part worth keeping: *"It's
 * weird and I don't want to subtract or add."*
 *
 * So the time is entered directly — hour, minute, and the day it fell on. That
 * is also what people already expect, because it is what every clock and alarm
 * on the phone does.
 *
 * ## The native picker, where the binary has one (S20)
 *
 * This said "still no native date picker" until 1.2.5: a native module moves
 * the Expo fingerprint, and a correction to a screen people already use should
 * not wait on two store binaries. The 1.2.5 binary was cut for other native
 * work anyway and carries `modules/native-date-picker`, so on it the day and
 * the time are the system's own controls (`NativeDateField`) — with the ±1 day
 * buttons kept either side of the date, because "the fast began yesterday" is
 * the correction this sheet exists for. Every older binary an OTA reaches
 * keeps the typed fields below, which are ordinary `TextInput`s like the
 * water, sleep and weigh-in sheets.
 *
 * ## The three modes are one component
 *
 * They are one interaction — set a time, watch the duration — and splitting
 * them would give the same editor three implementations to drift apart. What
 * differs is only which fields exist and what Save means.
 */
export function FastSheet({
  visible,
  mode,
  editing = null,
  fasts = [],
  anchorEnd,
  prefill = null,
  onStartNow,
  onSave,
  onDelete,
  onClose,
}: Props) {
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const [start, setStart] = useState(() => new Date());
  const [end, setEnd] = useState(() => new Date());
  const [field, setField] = useState<'start' | 'end' | null>('start');
  const [saving, setSaving] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  /** The instants the sheet opened with — "dirty" is any field off them, and
   *  a dirty sheet asks before a swipe throws the edit away (P1 / U10). */
  const [seedMs, setSeedMs] = useState<{ start: number; end: number }>({ start: 0, end: 0 });
  /** Today's past-fast editor opens with BOTH times blank (S25 r13 FAST-1):
   *  a guessed interval read as a fast the user had logged. A row counts as
   *  picked once it is opened — the picker then shows, and saves, its time. */
  const [unset, setUnset] = useState<{ start: boolean; end: boolean }>({ start: false, end: false });
  const blankPast = mode === 'add' && onStartNow != null;
  // A tap on the faint header Save with a time still unpicked (S25 r21 SAVE-1).
  // Cleared on each opening (r24 review): the sheet stays mounted, so a tap
  // from an earlier visit drew FAST-5's red outlines before any new tap.
  const [saveAsked, setSaveAsked] = useState(false);

  // A running fast's end is the present, so it moves while the sheet is open.
  // Same 30s cadence as the Today row this was opened from — matching it means
  // the two numbers never disagree on screen, and a second-level tick would
  // spend battery animating a digit nobody is watching.
  useEffect(() => {
    if (!visible || mode !== 'running') return;
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, [visible, mode]);

  /**
   * **The seed effect depends on INSTANTS, never on the props' identity, and
   * that is the whole reason this feature reached a user broken.**
   *
   * It used to list `editing` and `anchorEnd` — a `Date` and an object — in its
   * dependencies. Both call sites build those inline (`editing={fastStartedAt
   * ? { startedAt, endedAt } : null}`, `anchorEnd={noonOfDay()}`), so every
   * parent render produced a NEW reference, the effect re-ran, and it reset
   * `start` and `end` to the stored values — **silently discarding whatever the
   * user had just typed.**
   *
   * That is not a rare race. Today's own `useDayFasts` subscribes when this
   * sheet opens, so its first snapshot lands a beat later and re-renders the
   * parent while the sheet is on screen: the user types a time, the listener
   * answers, the field snaps back, Save writes the value that was already
   * there. Reported as *"it didn't save"*, which is exactly what it looks like
   * from outside — the write succeeded, of the wrong number.
   *
   * Comparing milliseconds makes identity irrelevant, so a parent that
   * re-renders a hundred times cannot touch the fields. The reset still fires
   * when the underlying instant genuinely changes, which is the only time it
   * should.
   */
  const startedMs = editing?.startedAt instanceof Date ? editing.startedAt.getTime() : null;
  const endedMs = editing?.endedAt instanceof Date ? editing.endedAt.getTime() : null;
  const anchorMs = anchorEnd instanceof Date ? anchorEnd.getTime() : null;
  const prefillStartMs = prefill?.startedAt instanceof Date ? prefill.startedAt.getTime() : null;
  const prefillEndMs = prefill?.endedAt instanceof Date ? prefill.endedAt.getTime() : null;

  useEffect(() => {
    if (!visible) return;
    setSaving(false);
    setSaveAsked(false);
    setNow(Date.now());
    // Start is the field a correction almost always lands on — a forgotten
    // fast is "I started at eight", and a running one has nothing else to
    // edit — so it opens expanded and the common case needs no aiming tap.
    setField('start');
    setUnset({ start: blankPast, end: blankPast });
    if (blankPast) setField(null);
    if (startedMs != null && (mode === 'edit' || mode === 'running')) {
      setStart(new Date(startedMs));
      if (mode === 'edit' && endedMs != null) setEnd(new Date(endedMs));
      setSeedMs({ start: startedMs, end: mode === 'edit' && endedMs != null ? endedMs : 0 });
      return;
    }
    if (prefillStartMs != null && prefillEndMs != null) {
      // Meal times are real instants, so they are not rounded: the fast
      // starts when the last meal did and ends when the next one did.
      setField(null);
      setStart(new Date(prefillStartMs));
      setEnd(new Date(prefillEndMs));
      setSeedMs({ start: prefillStartMs, end: prefillEndMs });
      return;
    }
    const anchor = floorTo5(anchorMs != null ? new Date(anchorMs) : new Date());
    setEnd(anchor);
    setStart(new Date(anchor.getTime() - PREFILL_MS));
    setSeedMs({ start: anchor.getTime() - PREFILL_MS, end: anchor.getTime() });
  }, [visible, mode, startedMs, endedMs, anchorMs, prefillStartMs, prefillEndMs, blankPast]);

  const dirty =
    start.getTime() !== seedMs.start || (mode !== 'running' && seedMs.end !== 0 && end.getTime() !== seedMs.end);

  function requestClose(_via: SheetCloseVia): boolean {
    if (!dirty || saving) {
      onClose();
      return true;
    }
    // The system dialog: this sheet is native, and a branded confirm drawn
    // over it was a sheet on a sheet (R30/R31, audit #18).
    confirmNative({
      title: t('fast.discardTitle'),
      body: t('fast.discardBody'),
      confirmText: t('fast.discard'),
      cancelText: t('fast.keepEditing'),
      destructive: true,
      onConfirm: onClose,
    });
    return false;
  }

  const effectiveEnd = mode === 'running' ? new Date(now) : end;
  // A fast cannot have ended — or begun — after now (audit #12). The native
  // picker caps both at the present; the typed fields older binaries draw did
  // not, so "ended at 11 PM" typed at 3 PM saved a fast that ends tonight.
  // Refused with the sheet's own line rather than clamped: a clamp would make
  // the typed hour and the stored value disagree, the failure the hour field's
  // own comment exists to prevent. (A running fast's end IS now.)
  const inFuture = mode !== 'running' && isFuture(effectiveEnd, start);
  const storable = isStorableFast(start, effectiveEnd) && !inFuture;
  const conflicts = storable ? overlappingFasts(fasts, start, effectiveEnd, editing?.id) : [];

  /**
   * **A collision only blocks a write that would CREATE one.**
   *
   * A running fast is one scalar on the profile, not a document — correcting
   * its start writes `fastStartedAt` and nothing else, so it cannot produce an
   * overlapping row no matter what time is chosen. Blocking it was a shipped
   * bug and a bad one: a user whose running fast already overlapped a stored
   * one found Save permanently disabled, with the offending fast not even
   * visible on that screen. The sheet was a dead end reached by an ordinary
   * mistake, which is the worst shape a guard can take.
   *
   * The conflict is still worth SAYING in that mode — ending the fast will
   * write the overlapping row — so it is reported as a note rather than
   * swallowed. It just does not hold the door shut.
   */
  const blocking = mode === 'running' ? [] : conflicts;
  const blank = unset.start || unset.end;
  const valid = storable && blocking.length === 0 && !saving && !blank;
  const parts = fastHoursParts(
    Math.max(0, effectiveEnd.getTime() - start.getTime()) / HOUR_MS,
  );

  function stamp(d: Date): string {
    const day = formatDate(d, locale, { weekday: 'short', month: 'short', day: 'numeric' });
    return `${day} · ${formatTime(d, locale)}`;
  }

  /**
   * The line under the fields, in priority order: an impossible interval first,
   * because a user who has put the start after the end needs to be told THAT
   * rather than which other fast it now happens to touch.
   *
   * `tone` separates "this cannot be saved" from "you should know this" — they
   * are different claims and colouring both red taught the reader nothing.
   */
  function notice(): { text: string; tone: 'error' | 'note' } | null {
    if (blank) return null;
    if (inFuture) return { text: t('fast.errFuture'), tone: 'error' };
    if (effectiveEnd.getTime() <= start.getTime()) {
      return {
        text: mode === 'running' ? t('fast.errFuture') : t('fast.errOrder'),
        tone: 'error',
      };
    }
    if (effectiveEnd.getTime() - start.getTime() > MAX_FAST_MS) {
      return {
        text: t('fast.errTooLong', { n: formatNumber(MAX_FAST_MS / DAY_MS, locale) }),
        tone: 'error',
      };
    }
    if (!conflicts.length) return null;
    const tone = mode === 'running' ? 'note' : 'error';
    if (conflicts.length === 1) {
      const c = conflicts[0];
      const day = formatDate(c.endedAt, locale, { month: 'short', day: 'numeric' });
      const when = `${day} · ${formatTime(c.startedAt, locale)}–${formatTime(c.endedAt, locale)}`;
      return {
        text: tone === 'note' ? t('fast.noteOverlap', { when }) : t('fast.errOverlap', { when }),
        tone,
      };
    }
    const n = formatNumber(conflicts.length, locale);
    return {
      text: tone === 'note' ? t('fast.noteOverlapMany', { n }) : t('fast.errOverlapMany', { n }),
      tone,
    };
  }

  /**
   * Commit, and close on the LOCAL write rather than the server's answer.
   *
   * This awaited the round trip until a device pass on the LG G6 showed what
   * that costs. Firestore is local-first: by the time `onSave` returns its
   * promise the value is already in the cache and every listener on the device
   * has it, so the corrected fast is visible on the row BEHIND the sheet. The
   * radio then dropped the Write stream (`RPC 'Write' stream transport
   * errored`, once a minute), the promise settled late, and the sheet sat open
   * over a change the user could already see — saying nothing, with Save live
   * again as though the tap had missed.
   *
   * Waiting on the server also cannot buy what it looks like it buys. The one
   * failure the user can act on — an impossible interval — is checked by
   * `valid` before this runs, so it can never reach the write. What is left is
   * a rules rejection or a dead network, and neither is fixed by staring at a
   * sheet.
   *
   * The rejection is still SURFACED rather than swallowed: a write that truly
   * fails rolls the local cache back, so the fast would quietly revert, and a
   * silent revert is exactly the data-loss shape this feature exists to end.
   * Handling it here also keeps it off the unhandled-rejection path, which has
   * reported as a crash in this app before (OTA 80).
   */
  async function save() {
    if (!valid) return;
    setSaving(true);
    let written: Promise<void>;
    try {
      written = Promise.resolve(onSave(start, effectiveEnd));
    } catch {
      // A synchronous throw — the ledger refusing an interval `valid` should
      // already have caught. Keep the sheet open; nothing was written.
      setSaving(false);
      return;
    }
    haptics.success();
    // The sheet closing is the visual receipt; this is the spoken one (A9).
    announce(t('fast.saved'));
    onClose();
    await settleSave(written, start, effectiveEnd);
  }

  /** A late failure is a toast with Retry, not a blocking alert: the sheet is
   *  already closed and the user has moved on. Retry writes the same interval
   *  again, and a second failure says so the same way. */
  async function settleSave(written: Promise<void>, from: Date, to: Date) {
    try {
      await written;
    } catch {
      showToast(t('fast.errSaveToast'), {
        testID: 'fast-save-failed',
        durationMs: UNDO_TOAST_MS,
        action: {
          label: t('common.retry'),
          onPress: () => {
            let again: Promise<void>;
            try {
              again = Promise.resolve(onSave(from, to));
            } catch (e) {
              again = Promise.reject(e);
            }
            void settleSave(again, from, to);
          },
        },
      });
    }
  }

  const note = notice();
  const editingStart = mode === 'running' || field === 'start';
  const startNow = mode === 'add' ? onStartNow : undefined;

  // The line under the fields is SPOKEN when it changes (A9) — a reader who
  // typed a start after the end otherwise hears nothing and finds Save dead.
  const noteText = note?.text ?? '';
  const spoken = useRef('');
  useEffect(() => {
    if (!visible) return;
    if (noteText && noteText !== spoken.current) announce(noteText);
    spoken.current = noteText;
  }, [visible, noteText]);

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      onRequestClose={requestClose}
      backdropTestID="fast-backdrop"
      // P1: a real iOS sheet, two detents — the editor opens at 0.6 and the
      // AM/PM row and a long conflict note fit at full height.
      native
      detents={[0.6, 1]}
      guarded={dirty}
    >
      {/* Cancel, top left (S25 r5 SHEET-1): the grabber was the only way out
          drawn. It closes as a swipe does, asking first over an edit. */}
      <SheetHeader
        title={t(
          mode === 'edit'
            ? 'fast.editTitle'
            : mode === 'running'
              ? 'fast.runningTitle'
              : startNow
                ? 'fast.sectionTitle'
                : 'fast.addTitle',
        )}
        leading={{ label: t('common.cancel'), onPress: () => requestClose('backdrop'), testID: 'fast-cancel' }}
        // Save top right, as every logging sheet's (S25 r21 SAVE-1): it was a
        // slab under the fields. Faint until both times are picked and the
        // fast fits; a faint tap says what is missing.
        // With Start now on the sheet it is there from the start too, faint
        // (S25 r24 FAST-5): hidden until a row was touched (r22 FAST-3), it
        // was the one form whose confirm did not exist, and a line had to say
        // where it would appear. A faint tap outlines the row still to pick.
        // Drawn as plain "Save" (S25 r25 FAST-6): "Save past fast", three
        // words wide, read as a second confirm beside Start now. The section
        // title "Or log a past fast" scopes it; its spoken name still says
        // what it saves, since a reader meets it before that title.
        trailing={{
          label: t('common.save'),
          onPress: () => void save(),
          disabled: !valid,
          onDisabledPress: saving
            ? undefined
            : () => {
                haptics.tap();
                setSaveAsked(true);
                announce(noteText || t('fast.saveHintPick'));
              },
          // Faint for want of a time: its reason is in its name.
          accessibilityLabel: blank
            ? `${t(startNow ? 'fast.savePast' : 'common.save')}. ${t('fast.saveHintPick')}`
            : startNow
              ? t('fast.savePast')
              : undefined,
          testID: 'fast-save',
        }}
      />

      {startNow ? (
        <>
          <PressScale
            scaleTo={0.98}
            style={styles.startNow}
            onPress={() => {
              haptics.tap();
              onClose();
              startNow();
            }}
            accessibilityRole="button"
            testID="fast-start-now"
          >
            <Ionicons
              importantForAccessibility="no-hide-descendants"
              accessibilityElementsHidden
              name="play"
              size={16}
              color={colors.onInk}
            />
            <Text style={styles.startNowText}>{t('fast.startNow')}</Text>
          </PressScale>
          <Text style={styles.orPast} accessibilityRole="header">
            {t('fast.orLogPast')}
          </Text>
        </>
      ) : null}

      {/* The duration is the number the user came here for — every field on
          this sheet exists to move it — so it is the biggest thing on the
          panel and it updates on every keystroke. */}
      {blank ? null : (
        <Text style={styles.duration} accessibilityLiveRegion="polite" testID="fast-duration">
          {t(mode === 'running' ? 'fast.runningFor' : 'fast.length', {
            h: formatNumber(parts.hours, locale),
            m: formatNumber(parts.minutes, locale),
          })}
        </Text>
      )}

      <View style={styles.rows}>
        <FieldRow
          label={t('fast.started')}
          value={unset.start ? t('fast.pickTime') : stamp(start)}
          selected={editingStart}
          needed={saveAsked && unset.start}
          // A single-field sheet has nothing to select BETWEEN, so the row is
          // inert rather than a header that looks tappable and does nothing.
          // A second tap folds it again, so the two rows read alike (LOG-1).
          onPress={mode === 'running' ? undefined : () => {
            haptics.tap();
            setUnset((u) => ({ ...u, start: false }));
            setField(field === 'start' ? null : 'start');
          }}
          testID="fast-start-row"
        />
        {editingStart ? (
          // Keyed by field so switching rows REMOUNTS the editor: its text
          // state is seeded from the value once, at mount, which is what keeps
          // a half-typed hour from being overwritten on every keystroke.
          <TimeField
            key="start"
            value={start}
            onChange={setStart}
            locale={locale}
            testIDPrefix="fast-start"
            // U12: the hour is the field a correction lands on — "I started at
            // eight" — so it opens with the keyboard up on it.
            focusOnMount={visible}
          />
        ) : null}

        {mode === 'running' ? (
          <Text style={styles.runningNote}>{t('fast.runningNote')}</Text>
        ) : (
          <>
            <FieldRow
              label={t('fast.ended')}
              value={unset.end ? t('fast.pickTime') : stamp(end)}
              selected={field === 'end'}
              needed={saveAsked && unset.end}
              onPress={() => {
                haptics.tap();
                setUnset((u) => ({ ...u, end: false }));
                setField(field === 'end' ? null : 'end');
              }}
              testID="fast-end-row"
            />
            {field === 'end' ? (
              <TimeField
                key="end"
                value={end}
                onChange={setEnd}
                locale={locale}
                testIDPrefix="fast-end"
              />
            ) : null}
          </>
        )}
      </View>

      {note ? (
        <Text
          style={[styles.notice, note.tone === 'error' ? styles.noticeError : styles.noticeNote]}
          testID="fast-warning"
        >
          {note.text}
        </Text>
      ) : null}

      {saveAsked && blank ? (
        <Text style={[styles.notice, styles.noticeNote]} accessibilityLiveRegion="polite" testID="fast-save-hint">
          {t('fast.saveHintPick')}
        </Text>
      ) : null}

      {mode === 'edit' && onDelete ? (
        <PressScale
          scaleTo={0.96}
          style={styles.delete}
          onPress={() => { haptics.tap(); onDelete(); }}
          accessibilityRole="button"
          testID="fast-delete"
        >
          <Text style={styles.deleteText}>{t('fast.delete')}</Text>
        </PressScale>
      ) : null}
    </BottomSheet>
  );
}

/**
 * Set one instant: the day it fell on, and the time on that day.
 *
 * The day is stepped and the time is typed, which is not an inconsistency —
 * it is the shape of the two questions. "Which day" has three plausible
 * answers (today, yesterday, the day before) and a stepper answers it in one
 * tap; "what time" has 1,440 and only typing answers it.
 */
interface TimeFieldProps {
  value: Date;
  onChange: (next: Date) => void;
  locale: Locale;
  testIDPrefix: string;
  /** Focus the hour once the sheet has settled (deferred like
   *  `useDeferredFocus`, so the keyboard does not race the sheet's spring). */
  focusOnMount?: boolean;
}

/**
 * A fast's start or end, where the binary carries the platform picker (S20,
 * `modules/native-date-picker`): the day row — ±1 day either side of the
 * system date control — over the system time control. The typed hour and
 * minute stay for older binaries. The choice is a module constant, so a
 * mounted field never switches kind.
 *
 * The day row is not optional here. The first 1.2.5 cut rendered the native
 * TIME control alone, so a fast could not move to another day at all: "the
 * timer started this morning, the fast began last night" and any 24 h+ fast
 * were unreachable on the new binary, though the old one did both (Body
 * re-score 3, bug 1).
 */
function TimeField(props: TimeFieldProps) {
  const t = useT();
  const styles = useThemedStyles(createStyles);
  if (!hasNativeDateField) return <TypedTimeField {...props} />;
  const { value, onChange, locale, testIDPrefix } = props;
  // The pickers' ceiling is the present: nobody started or ended a fast in
  // the future, and a running fast's end is not set here at all.
  const now = new Date();
  const name = t(testIDPrefix === 'fast-start' ? 'fast.started' : 'fast.ended');
  return (
    <View style={styles.editor}>
      <DayRow
        value={value}
        onChange={onChange}
        locale={locale}
        testIDPrefix={testIDPrefix}
        max={now}
        center={
          <NativeDateField
            mode="date"
            value={value}
            // The date control answers "which day"; the time of day stays
            // what the time control below says.
            onChange={(d) => onChange(clampToNow(withDay(value, d)))}
            maximumDate={now}
            accessibilityLabel={`${name}, ${t('entry.date')}`}
            testID={`${testIDPrefix}-date-native`}
            style={styles.dayNative}
          />
        }
      />
      <NativeDateField
        mode="time"
        value={value}
        onChange={onChange}
        maximumDate={now}
        accessibilityLabel={name}
        testID={`${testIDPrefix}-native`}
      />
    </View>
  );
}

/** `base` moved to `day`'s calendar date, keeping its clock time. */
function withDay(base: Date, day: Date): Date {
  const d = new Date(base);
  d.setFullYear(day.getFullYear(), day.getMonth(), day.getDate());
  return d;
}

/** Either instant after the present. Out of the component so the React
 *  Compiler does not read a clock call during render as impure. */
function isFuture(...ds: Date[]): boolean {
  const now = Date.now();
  return ds.some((d) => d.getTime() > now);
}

/** The present, for a render-time bound (see {@link isFuture}). */
function todayNow(): Date {
  return new Date();
}

function clampToNow(d: Date): Date {
  const now = Date.now();
  return d.getTime() > now ? new Date(now) : d;
}

/**
 * The day an instant fell on, with a step either side. `center` is what sits
 * between the steps — the typed path's plain label, or the native date
 * control. `max` (native path) disables a step that would land in the future.
 */
function DayRow({
  value,
  onChange,
  locale,
  testIDPrefix,
  center,
  max,
}: {
  value: Date;
  onChange: (next: Date) => void;
  locale: Locale;
  testIDPrefix: string;
  center?: ReactNode;
  max?: Date;
}) {
  const t = useT();
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const canForward = max == null || addDays(value, 1).getTime() <= max.getTime();

  function stepDay(delta: number) {
    haptics.tap();
    onChange(addDays(value, delta));
  }

  return (
    <View style={styles.dayRow}>
      <PressScale
        scaleTo={0.9}
        style={styles.dayBtn}
        onPress={() => stepDay(-1)}
        accessibilityRole="button"
        accessibilityLabel={t('fast.dayEarlier')}
        testID={`${testIDPrefix}-day-prev`}
      >
        <Ionicons name="chevron-back" size={18} color={colors.ink} />
      </PressScale>
      {center ?? (
        <Text style={styles.dayText} testID={`${testIDPrefix}-day`}>
          {formatDate(value, locale, { weekday: 'short', month: 'short', day: 'numeric' })}
        </Text>
      )}
      <PressScale
        scaleTo={0.9}
        style={[styles.dayBtn, !canForward && styles.dayBtnOff]}
        onPress={() => canForward && stepDay(1)}
        disabled={!canForward}
        accessibilityRole="button"
        accessibilityLabel={t('fast.dayLater')}
        accessibilityState={{ disabled: !canForward }}
        testID={`${testIDPrefix}-day-next`}
      >
        <Ionicons importantForAccessibility="no-hide-descendants" accessibilityElementsHidden name="chevron-forward" size={18} color={colors.ink} />
      </PressScale>
    </View>
  );
}

function TypedTimeField({ value, onChange, locale, testIDPrefix, focusOnMount = false }: TimeFieldProps) {
  const t = useT();
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const tag = localeTag(locale);
  const hour12 = localeUses12Hour(tag);
  const minuteRef = useRef<TextInput>(null);
  const hourRef = useRef<TextInput>(null);
  // At the largest text sizes the two AM/PM chips no longer fit beside two
  // digit fields on a 360 dp phone, and the row clipped the second chip (A11).
  // Past 1.3× they stack instead.
  const { fontScale } = useWindowDimensions();
  const stackPeriods = fontScale >= 1.3;

  useEffect(() => {
    if (!focusOnMount) return;
    const timer = setTimeout(() => {
      // Not over a field the user already tapped (see `useDeferredFocus`).
      if (!TextInput.State.currentlyFocusedInput()) hourRef.current?.focus();
    }, 300);
    return () => clearTimeout(timer);
  }, [focusOnMount]);

  const isPm = value.getHours() >= 12;
  const [hourText, setHourText] = useState(() =>
    hour12 ? String(((value.getHours() + 11) % 12) + 1) : String(value.getHours()),
  );
  const [minuteText, setMinuteText] = useState(() =>
    String(value.getMinutes()).padStart(2, '0'),
  );

  /**
   * An out-of-range hour is REFUSED, not displayed.
   *
   * The first cut accepted the text and simply declined to commit it, so a
   * stray keystroke could leave `50` sitting in the hour box while the row
   * above still read 5:10 PM — the field and the value disagreeing, with
   * nothing to say which one was real. Seen on a device within minutes.
   *
   * Dropping the keystroke instead is what every clamped numeric field does,
   * and it costs nothing: `12` still types fine, because it is in range at
   * both one digit and two.
   */
  function commitHour(raw: string) {
    const digits = raw.replace(/[^0-9]/g, '').slice(0, 2);
    if (digits === '') {
      // Clearing is allowed — it is mid-edit, not a wrong value. The stored
      // time is left alone until a real one is typed.
      setHourText('');
      return;
    }
    // A lone 0 is the start of "07" (audit #13): kept on screen, committed to
    // nothing until the next digit. It was refused at the 0, so "07" could not
    // be typed at all on a 12-hour dial.
    if (hour12 && digits === '0') {
      setHourText('0');
      return;
    }
    const n = Number(digits);
    if (hour12 ? n < 1 || n > 12 : n > 23) return;
    setHourText(digits);
    onChange(withTime(value, hour12 ? (n % 12) + (isPm ? 12 : 0) : n, value.getMinutes()));
    // Two digits means the hour is finished — move on, so setting a time is
    // one continuous type rather than type-tap-type.
    if (digits.length === 2) minuteRef.current?.focus();
  }

  function commitMinute(raw: string) {
    const digits = raw.replace(/[^0-9]/g, '').slice(0, 2);
    if (digits === '') {
      setMinuteText('');
      return;
    }
    const n = Number(digits);
    if (n > 59) return;
    setMinuteText(digits);
    onChange(withTime(value, value.getHours(), n));
  }

  function setPeriod(nextPm: boolean) {
    if (nextPm === isPm) return;
    haptics.tap();
    onChange(withTime(value, value.getHours() + (nextPm ? 12 : -12), value.getMinutes()));
  }

  return (
    <View style={styles.editor}>
      {/* `max`: the step forward stops at today, as the native path's does
          (audit #12) — a fast never ends tomorrow. */}
      <DayRow value={value} onChange={onChange} locale={locale} testIDPrefix={testIDPrefix} max={todayNow()} />

      <View style={styles.timeRow}>
        <SheetTextInput
          ref={hourRef}
          style={styles.timeInput}
          value={hourText}
          onChangeText={commitHour}
          keyboardType="number-pad"
          maxLength={2}
          selectTextOnFocus
          returnKeyType="next"
          placeholder={hour12 ? '12' : '00'}
          placeholderTextColor={colors.faint}
          accessibilityLabel={t('fast.hour')}
          testID={`${testIDPrefix}-hour`}
        />
        <Text style={styles.colon}>:</Text>
        <SheetTextInput
          ref={minuteRef}
          style={styles.timeInput}
          value={minuteText}
          onChangeText={commitMinute}
          keyboardType="number-pad"
          maxLength={2}
          selectTextOnFocus
          returnKeyType="done"
          placeholder="00"
          placeholderTextColor={colors.faint}
          accessibilityLabel={t('fast.minute')}
          testID={`${testIDPrefix}-minute`}
        />
        {hour12 ? (
          <View style={[styles.periods, stackPeriods && styles.periodsStacked]}>
            {[false, true].map((pm) => (
              <PressScale
                key={pm ? 'pm' : 'am'}
                scaleTo={0.92}
                style={[styles.period, isPm === pm && styles.periodOn]}
                onPress={() => setPeriod(pm)}
                accessibilityRole="button"
                accessibilityState={{ selected: isPm === pm }}
                testID={`${testIDPrefix}-${pm ? 'pm' : 'am'}`}
              >
                <Text style={[styles.periodText, isPm === pm && styles.periodTextOn]}>
                  {dayPeriodLabel(tag, pm ? 13 : 9)}
                </Text>
              </PressScale>
            ))}
          </View>
        ) : null}
      </View>
    </View>
  );
}

function FieldRow({
  label,
  value,
  selected,
  needed = false,
  onPress,
  testID,
}: {
  label: string;
  value: string;
  selected: boolean;
  /** Save was tapped while this row's time is unpicked: outlined, as a
   *  missing field is on every other form (S25 r24 FAST-5). */
  needed?: boolean;
  onPress?: () => void;
  testID: string;
}) {
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  return (
    <PressScale
      scaleTo={onPress ? 0.98 : 1}
      style={[styles.row, selected && styles.rowSelected, needed && styles.rowNeeded]}
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityState={onPress ? { selected } : undefined}
      accessibilityLabel={`${label}: ${value}`}
      testID={testID}
    >
      <Text style={[styles.rowLabel, selected && styles.rowLabelSelected]}>{label}</Text>
      {/* The open row's value is the editor right under it — date and time
          pills — so the row does not print it a second (and third) way
          (S25 r2 FAST-1). Still spoken, in the label above. */}
      <View style={styles.rowRight}>
        {selected ? null : <Text style={styles.rowValue} testID={`${testID}-value`}>{value}</Text>}
        {/* Both rows carry the same open/closed mark, so the open one reads
            as a header over its editor rather than an empty box (LOG-1). */}
        {onPress ? (
          <Ionicons
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
            name={selected ? 'chevron-up' : 'chevron-down'}
            size={16}
            color={selected ? colors.ink : colors.muted}
          />
        ) : null}
      </View>
    </PressScale>
  );
}

const createStyles = ({ colors }: Theme) => StyleSheet.create({
  title: { fontSize: font.h2, fontWeight: '800', color: colors.ink },
  duration: {
    fontSize: font.h1,
    fontWeight: '800',
    color: colors.ink,
    textAlign: 'center',
    marginTop: space.sm,
  },
  rows: { gap: space.sm, marginTop: space.lg },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.inputBg,
    borderRadius: radius.md,
    borderWidth: 1,
    // The unselected border is the control border (A8 — the old hairline fell
    // under 3:1); selection inks it rather than tinting the fill, so both rows
    // keep the same weight and only one of them reads as open.
    borderColor: colors.lineStrong,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  rowSelected: { borderColor: colors.ink },
  rowNeeded: { borderColor: colors.danger, borderWidth: 2 },
  rowLabel: {
    fontSize: font.tiny,
    color: colors.muted,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  rowLabelSelected: { color: colors.ink },
  rowValue: { fontSize: font.body, color: colors.ink, fontWeight: '700', flexShrink: 1, textAlign: 'right' },
  rowRight: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexShrink: 1, marginLeft: space.md },
  startNow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    minHeight: TARGET,
    marginTop: space.md,
    paddingVertical: space.md,
    borderRadius: radius.md,
    // Ink, the app's primary (S25 r5 FAST-1): the accent fill is the colour
    // of over-target and Delete, and starting a fast is neither.
    backgroundColor: colors.ink,
  },
  startNowText: { color: colors.onInk, fontWeight: '700', fontSize: font.body },
  orPast: {
    marginTop: space.lg,
    fontSize: font.tiny,
    fontWeight: '700',
    color: colors.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  runningNote: { fontSize: font.small, color: colors.muted, paddingHorizontal: space.xs },
  editor: { gap: space.sm, paddingHorizontal: space.xs },
  dayRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  // 44 pt (A7) — these were 28 pt tall, the smallest targets on the sheet.
  dayBtn: {
    minWidth: TARGET,
    minHeight: TARGET,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.lineStrong,
  },
  dayBtnOff: { opacity: 0.35 },
  dayText: { fontSize: font.body, color: colors.ink, fontWeight: '700' },
  dayNative: { flex: 1, alignItems: 'center' },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  timeInput: {
    flex: 1,
    textAlign: 'center',
    backgroundColor: colors.inputBg,
    borderWidth: 1,
    // `lineStrong` (A8): the hairline was 1.26:1 against the field in light
    // and the dark field 1.09:1 against paper — under the 3:1 a control
    // boundary needs (WCAG 1.4.11).
    borderColor: colors.lineStrong,
    borderRadius: radius.md,
    paddingVertical: space.md,
    fontSize: font.h2,
    fontWeight: '700',
    color: colors.ink,
  },
  colon: { fontSize: font.h2, fontWeight: '800', color: colors.ink },
  periods: { flexDirection: 'row', gap: space.xs, marginLeft: space.xs },
  periodsStacked: { flexDirection: 'column' },
  period: {
    minHeight: TARGET,
    justifyContent: 'center',
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.lineStrong,
  },
  periodOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  periodText: { fontSize: font.small, color: colors.muted, fontWeight: '700' },
  periodTextOn: { color: colors.onInk },
  notice: { fontSize: font.small, marginTop: space.md, textAlign: 'center' },
  noticeError: { color: colors.danger },
  // A note is something to know, not something blocking the button. Colouring
  // it like an error taught the reader that red means nothing in particular.
  noticeNote: { color: colors.muted },
  delete: { alignItems: 'center', paddingVertical: space.md, marginTop: space.xs },
  deleteText: { color: colors.danger, fontWeight: '700', fontSize: font.small },
});
