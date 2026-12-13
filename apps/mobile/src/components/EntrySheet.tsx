import Ionicons from '@/components/Icon';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import {
  type AccessibilityActionEvent,
  Keyboard,
  type LayoutChangeEvent,
  Linking,
  Platform,
  Pressable,
  type PressableProps,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated from 'react-native-reanimated';
import { SheetTextInput } from '@/components/SheetTextInput';
import { ozText } from '@/components/FoodHitText';
import {
  LOG_LABEL_MAX,
  LOG_NOTE_MAX,
  cleanLogLabel,
  type CustomFood,
  type DailyLog,
  type FoodSource,
  type LogEntry,
  type MealPreset,
  type MealType,
  buildCustomFood,
  buildMealPreset,
  macroEnergyMismatch,
  mealTypeAfterRetime,
  parseTimeOfDay,
  scaleCustomFood,
  setTimeOfDay,
  shiftTimeOfDay,
  slotForTime,
  bindUnits,
  withUnit,
} from '@macrolog/core';
import { BarcodeScanner, type BarcodeEstimate } from '@/components/BarcodeScanner';
import { BottomSheet, type SheetCloseVia } from '@/components/BottomSheet';
import { confirm } from '@/components/ConfirmSheet';
import { AdaptiveRow } from '@/components/AdaptiveRow';
import { CONTEXT_MENUS, ContextMenu, type ContextMenuAction } from '@/components/ContextMenu';
import { MealSlotChips, MealSlotMenu, TimeOfDayRow } from '@/components/EntryWhen';
import { Glyph } from '@/components/Glyph';
import { MenuButton, hasNativeMenuButton, type MenuButtonAction } from '@/components/MenuButton';
import { NativeDateField, hasNativeDateField } from '@/components/NativeDatePicker';
import { MicButton } from './MicButton';
import {
  FoodSearch,
  type LibraryItem,
  type SearchSnapshot,
} from '@/components/FoodSearch';
import { KeyboardBar, useDoneKeyProps, useKeyboardBarId, useKeyboardBarProps } from '@/components/KeyboardBar';
import { SheetHeader } from '@/components/SheetHeader';
import { SubSheetHeader } from '@/components/SubSheetHeader';
import { showToast } from '@/components/Toast';
import { MealText } from '@/components/MealText';
import { RecipeBuilder } from '@/components/RecipeBuilder';
import { stepPortion } from '@/lib/portion-step';
import { RecipeImport } from '@/components/RecipeImport';
import { type I18nKey, type Locale, useLocale, useT } from '@/i18n';
import { spokenGrams } from '@/i18n/grammar';
import { starterFoods } from '@/lib/starterFoods';
import { announce } from '@/lib/a11y';
import { productFromLibrary, setScanLibrary } from '@/lib/barcode';
import { normalizeName } from '@/lib/libraryMatch';
import { type GramBasis, parseGrams, rescaleFromBasis } from '@/lib/grams-rescale';
import { useA11yFocus } from '@/lib/use-a11y-focus';
import { useDeferredFocus } from '@/lib/use-deferred-focus';
import { FEATURES } from '@/lib/features';
import { labelEstimate, scanLabel } from '@/lib/labelScan';
import * as haptics from '@/lib/haptics';
import { captureError } from '@/lib/sentry';
import { clearLogTimer, startLogTimer } from '@/lib/log-timer';
import type { EntryPrefill } from '@/lib/entry-prefill';
import {
  formatDecimal,
  kcalOutOfRange,
  lastTimeGrams,
  LOG_KCAL_LIMIT,
  LOG_MACRO_LIMIT,
  macroOutOfRange,
  moveToDay,
  parseDecimal,
} from '@/lib/entry-input';
import { isAnySheetActive, onSheetsIdle } from '@/lib/sheet-portal';
import type { AddReceipt } from '@/hooks/useLogWrites';
import { CountUpText, rippleClip, usePulse } from '@/lib/motion';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { useStacked } from '@/lib/font-scale';
import { useFormFit } from '@/lib/form-fit';
import { font, radius, space, TARGET } from '@/theme';
import { formatDate, formatNumber } from '@/lib/date-format';
import { DAY_STEP_ICON, dayStepButtonStyle } from './body/DayStepper';

/** What a screen's `onSave` may answer with: the durable write's receipt.
 *  Optional — a screen that resolves `void` is read as "landed". */
type SaveOutcome = Pick<AddReceipt, 'outcome'>;

interface Props {
  visible: boolean;
  /** The row being edited, or null when adding. */
  editing: DailyLog | null;
  /** Resolve with the add's receipt to let a server refusal keep the form
   *  open (re-score bug 2); resolving `void` means the write landed. */
  onSave: (entry: LogEntry) => Promise<void | SaveOutcome> | void;
  /** Several rows in one gesture ("Add all" from a described meal). When
   *  given, the screen writes them and shows ONE receipt with one Undo for the
   *  set; without it each row goes through `onSave` (and its own receipt). */
  onSaveMany?: (entries: LogEntry[]) => Promise<void> | void;
  onDelete?: () => Promise<void> | void;
  /**
   * The caller offers Undo after a delete (a toast that re-adds the row with
   * `addLogWithId`), so the Delete button fires at once. When false — the
   * default — Delete goes through the confirm sheet instead. One of the two,
   * never both: a confirm in front of an undoable action charges every
   * intentional delete a step to guard against a mis-tap it can already
   * reverse (UX_AUDIT S18-6 names either as sufficient).
   */
  deleteUndoable?: boolean;
  onClose: () => void;
  presets?: MealPreset[];
  recentEntries?: DailyLog[];
  /** `id` puts a removed preset back at its own id (Quick add's Undo). */
  onSavePreset?: (preset: Omit<MealPreset, 'id'>, id?: string) => Promise<void> | void;
  onDeletePreset?: (id: string) => Promise<void> | void;
  onHideRecent?: (label: string) => Promise<void> | void;
  /** Saved food library (My Foods, ADR-0013). */
  customFoods?: CustomFood[];
  onSaveCustomFood?: (food: Omit<CustomFood, 'id'>) => Promise<void> | void;
  onDeleteCustomFood?: (id: string) => Promise<void> | void;
  /** Portion-display preference for the food-search serving sort. */
  unitSystem?: 'us' | 'metric';
  /** When set (and NOT editing), a new/relogged entry is stamped to local
   *  noon on this YYYY-MM-DD instead of "now" — for adding food to a past
   *  day from the day-detail screen. */
  dateKey?: string;
  /** The day a past-day add files into, as the add view's title says it
   *  ("Add to Dec 2", S25 r13 PAST-2). Unset = today: "Add food". */
  dayLabel?: string;
  /** A draft to open ON, in the manual form, instead of the browse view —
   *  the scan screen's repeat suggestion lands here (ADR-0029, settled
   *  2026-09-08: a repeat is reviewed, never logged silently). Applied each
   *  time the sheet opens for an ADD while set; the owner clears it on close. */
  initialPrefill?: EntryPrefill | null;
}


/** Local noon on a YYYY-MM-DD. Noon (not midnight) so a backdated entry can't
 *  bleed into the previous day under a negative UTC offset — matches the CSV
 *  import default. */
function noonOf(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0);
}

function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** Past this Dynamic Type scale the three macro fields stop fitting side by
 *  side on a 375pt phone, and they stack (A1). */
const STACK_FONT_SCALE = 1.35;
/** The name field's caret parked at the start while it is not focused. */
const NAME_AT_START = { start: 0, end: 0 } as const;

/** The entry form's bottom padding at rest: the last field scrolls fully clear
 *  of the pinned Add row (S25 r4 ADD-5 — the Time chip sat half under it with
 *  the keyboard up). `useFormFit` trims or extends it so a drag ends on a row. */
const FORM_PAD = space.xl + space.lg;

/** Grams-first save context carried from a search/scan pick (ADR-0013).
 *  Mirrors the web MacroEstimate.serving. */
type ServingCtx = {
  grams?: number;
  source: FoodSource;
  barcode?: string;
  brand?: string;
  name?: string;
  /** The food at its picked weight, unscaled — what the grams field rescales
   *  FROM (`lib/grams-rescale.ts`). Never rewritten after the pick. */
  basis?: GramBasis;
  /** The list's own 100 g row, when it had one (S25 r7 TL-21). */
  per100?: GramBasis;
};

/** The serving context as the form holds it (see `pendingServing`). */
type PendingServing = { ctx: ServingCtx; appliedCalories: number | null };

/** The numbers a typed Scale factor multiplies, as they were when it opened. */
type ScaleBase = { cal: string; p: string; c: string; f: string; ps: PendingServing | null };

/** The typed fields of the form as one comparable string. The sheet asks
 *  before discarding only when this differs from what the form opened with —
 *  a pick that was reviewed and not touched is not "typed content". */
function formSig(...fields: string[]): string {
  return fields.join('\u0001');
}

/** Scale one macro string by `f`, leaving blank or unreadable text alone.
 *  Kcal rounds to whole numbers; a macro keeps one decimal under 10 g (½ × 3 g
 *  of fat is 1.5, not 2) and whole grams above, matching how labels print. */
function scaleField(s: string, f: number, locale: Locale): string {
  const n = parseDecimal(s, locale);
  if (n == null) return s;
  const v = n * f;
  return formatDecimal(v >= 10 ? Math.round(v) : Math.round(v * 10) / 10, locale);
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** A typed Scale factor (1.25, 0,75), or null when it is not one yet or is
 *  outside 0.1–20 — past that it is a typo, not a portion. */
function parseFactor(text: string, locale: Locale): number | null {
  const f = parseDecimal(text, locale);
  return f != null && f >= 0.1 && f <= 20 ? f : null;
}

/** The form's numeric fields, for the iOS keyboard bar and scroll-into-view. */
type NumField = 'calories' | 'protein' | 'carbs' | 'fat' | 'grams' | 'scale';
/** A form field `revealField` keeps on screen while it has the keyboard. */
type RevealField = NumField | 'note' | 'name';
/** The ‹ › order of the iOS keyboard bar (`KeyboardBar`). Grams and the Scale
 *  factor sit outside it: they are a different question ("how much") from the
 *  four numbers, and a Next from fat into a weight field would be a surprise.
 *  They get a localized Done only (`useDoneKeyProps`). The Name field above
 *  Calories is the chain's first stop for ‹ (A7) but has no bar of its own —
 *  a text keyboard has a Return key. */
const MACRO_CHAIN = ['calories', 'protein', 'carbs', 'fat'] as const;
type MacroField = (typeof MACRO_CHAIN)[number];
/** One bar PER field — an accessory links to a single input (KeyboardBar.tsx). */
const kbId = (f: MacroField) => `entry-kb-${f}`;

/** How many rows the merged browse list shows. Recents used to cap at 5 and
 *  sat beside three other sections; one ranked list can afford more. */
const BROWSE_ROW_CAP = 12;
/** Rows of the browse list held for My Foods however many recents there are.
 *  Recents fill first and used to take all twelve, so a user who logs a lot
 *  never saw a saved food again without typing its name. */
const MY_FOODS_RESERVED = 4;

/** The "keep open after adding" choice, per device. A habit, not a setting
 *  anyone goes looking for, so it lives where it is used (the browse list)
 *  and is remembered rather than asked each time. */
const KEEP_OPEN_KEY = 'ignia.entry.keepOpen.v1';

/** How long the barcode scanner's own Modal takes to slide away. A library
 *  hit logs at once, but the sheet under the scanner waits this long to close:
 *  dismissing the native sheet while the Modal it presents is still leaving
 *  asks UIKit to tear down both in one tick, and it can refuse one of them. */
const SCANNER_EXIT_MS = 400;
/** How long a sheet opened straight into the barcode scanner waits for its own
 *  present to finish before raising the scanner over it (S25 r2 DIAL-1). */
const SHEET_PRESENT_MS = 450;

/** The longest the photo-scan door waits for this sheet to finish leaving
 *  before it presents the scan screen anyway (see `openPhotoScan`) — a stuck
 *  dismissal must not swallow the tap. Body's sheet handoff uses the same. */
const PHOTO_SCAN_HANDOFF_MAX_MS = 1200;

/**
 * The browse rows, the chips and the More-ways list (S21): iOS keeps
 * `TouchableOpacity`'s dim exactly as it was; Android gets the Material ink
 * ripple, which is what a Material user reads as "this is a button" — the
 * Impeccable audit found none on these custom rows. The same neutral ink
 * `PressScale` uses, drawn in the foreground so it shows over a filled chip.
 * Not `PressScale` itself: a full-width row that springs smaller reads as
 * the list jumping.
 */
const ROW_RIPPLE = { color: 'rgba(128, 128, 128, 0.22)', foreground: true } as const;
function Tappable(props: React.ComponentProps<typeof TouchableOpacity>) {
  // A button unless the caller says otherwise — every use here passes its
  // own role, and the default keeps an omission from going silent.
  if (Platform.OS !== 'android') return <TouchableOpacity accessibilityRole="button" {...props} />;
  const { activeOpacity: _activeOpacity, style, ...rest } = props;
  return <Pressable accessibilityRole="button" android_ripple={ROW_RIPPLE} style={[style, rippleClip(style)]} {...(rest as PressableProps)} />;
}

/** The food rows' context-menu preview (iOS): width, and the text scale it
 *  grows to — its size is fixed before it renders, so the text is capped at
 *  the same scale the box was sized for (MealEntries' preview, same rule). */
const PREVIEW_WIDTH = 320;
const PREVIEW_MAX_SCALE = 1.3;

/**
 * A ref holding this render's `value`, written in an effect and never during
 * render (a render-time ref write makes the React Compiler skip the
 * component). Read it only from a press or an effect, which run after the
 * commit. A hook rather than inline `useRef` + `useEffect`: a hook's argument
 * is frozen where it is passed, so the compiler stops tracing the value into
 * every memo that reads the ref — inline, that tracing failed the sheet's
 * `useMemo`s and it was skipped whole.
 */
function useLatestRef<T>(value: T) {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  });
  return ref;
}

/** How close together two submits must be to count as one tap — a double tap
 *  lands within ~300 ms; a deliberate second add with keep-open on does not. */
const RESUBMIT_MS = 600;

/**
 * Search-first add-food sheet, presented natively on iOS (a formSheet through
 * the root `sheet` route, `BottomSheet native`) and as the JS sheet elsewhere.
 * Adding opens on a BROWSE view (search + recents + the in-field doors); the
 * manual macro form is a secondary CUSTOM mode (also used when editing).
 * Search portion / recipe / barcode prefill CUSTOM for review. Recents and
 * presets are one-tap relog, with "Edit before logging" in their menus.
 */
export function EntrySheet({
  visible,
  editing,
  onSave,
  onSaveMany,
  onDelete,
  deleteUndoable = false,
  onClose,
  presets = [],
  recentEntries = [],
  onSavePreset,
  onDeletePreset,
  onHideRecent,
  customFoods = [],
  onSaveCustomFood,
  onDeleteCustomFood,
  unitSystem = 'us',
  dateKey,
  dayLabel,
  initialPrefill,
}: Props) {
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createStyles);
  const { colors, scheme } = useTheme();
  const { fontScale } = useWindowDimensions();
  const stackedRows = fontScale > STACK_FONT_SCALE;
  // Typed numbers are read, and prefilled ones written, the way the user's
  // locale writes them (B5): an English `1,250` was 1.25, and a pt-BR form
  // showed `12.5` beside a `1,5×` chip.
  const num = (s: string) => parseDecimal(s, locale);
  const fmt = (n: number) => formatDecimal(n, locale);
  // A slot the sheet was opened FOR — a per-slot "Add to Lunch" row on Today.
  // Read defensively: the field joins `EntryPrefill` with that row.
  const presetSlot = (initialPrefill as (EntryPrefill & { mealType?: MealType }) | null | undefined)?.mealType;
  // Which date a saved/relogged entry lands on: the edited row's own date,
  // else local noon on `dateKey` (past-day add), else undefined ("now").
  const forDate = editing?.date ?? (dateKey ? noonOf(dateKey) : undefined);
  const [label, setLabel] = useState('');
  const [calories, setCalories] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fat, setFat] = useState('');
  const [mealType, setMealType] = useState<MealType | undefined>(undefined);
  const [note, setNote] = useState('');
  // Editable entry date — lets the user MOVE an entry to another day (shown
  // only when editing or adding to a specific past day). Plain today-adds hide
  // the date row.
  const [entryDate, setEntryDate] = useState<Date>(new Date());
  const showDateRow = editing != null || dateKey != null;

  // The TIME row shows on every form, today-adds included (2026-10-03: a day
  // logged at night stamped breakfast at 22:00, and fixing it was an add, an
  // edit and 22 stepper taps). A today-add whose time was never touched still
  // saves at the moment of Save, not the moment the sheet opened.
  const [timeTouched, setTimeTouched] = useState(false);
  // The faint header Add was tapped while the form could not log (owner,
  // 2026-12-05: "Add didn't work" — nothing said Calories was missing).
  const [addAsked, setAddAsked] = useState(false);
  // The typed-time field's text while it is open; null when the label shows.
  const [timeDraft, setTimeDraft] = useState<string | null>(null);
  // Whether the meal chips were tapped in THIS sheet. A time edit re-derives
  // a clock-defaulted slot (`mealTypeAfterRetime`); once the user has picked
  // one by hand, the clock no longer gets a say.
  const [mealTouched, setMealTouched] = useState(false);
  // Whether the header's meal chip was used (S25 r8 ADD-1): a one-tap add
  // (Quick add, a recent, ⊕) then files into THAT meal, the one the chip
  // shows, over the slot the food was last logged in.
  const slotPicked = useRef(false);
  function pickSlot(next: MealType) {
    slotPicked.current = true;
    setMealTouched(true);
    setMealType(next);
  }
  // The slot and time the entry OPENED with. Each time step is judged against
  // these, not against the previous step: stepping 12:00 → 6 PM an hour at a
  // time passes through the snack band, and a per-step rule would turn a
  // deliberate noon Snack into Dinner on the way.
  const [retimeOrigin, setRetimeOrigin] = useState<{ mealType?: MealType; at: Date }>({ at: new Date() });
  // One per section (B6): a single flag put Quick add AND Recent into remove
  // mode together, from a button that named neither.
  const [manageQuick, setManageQuick] = useState(false);
  const [nameFocused, setNameFocused] = useState(false);
  const [manageRecent, setManageRecent] = useState(false);
  const [mode, setMode] = useState<'browse' | 'custom' | 'recipe' | 'recipeImport' | 'meal'>('browse');
  // The search as the user left it, handed back to FoodSearch when browse
  // remounts — "back" from reviewing a pick used to land on an empty box.
  const searchSnap = useRef<SearchSnapshot | undefined>(undefined);
  // FoodSearch's own step-back (portion picker → results), for Android back.
  const searchBack = useRef<(() => boolean) | null>(null);
  // …and whether it has one to take, which the native sheet must know up front.
  const [searchCanStep, setSearchCanStep] = useState(false);
  // What the form opened with (see `formSig`), and whether the recipe / meal
  // text sub-modes hold typed input — together, whether a close should ask.
  const [baseline, setBaseline] = useState('');
  const [subDirty, setSubDirty] = useState(false);
  // Inline, not a toast: a failed save leaves the user on the form with a
  // decision to make (Toast.tsx — errors the user must act on are inline).
  const [formError, setFormError] = useState<string | null>(null);
  // Save-to-library state: in flight, and the form values last saved, so a
  // second tap on the same values cannot write a duplicate.
  const [libBusy, setLibBusy] = useState<'preset' | 'food' | null>(null);
  const [libSaved, setLibSaved] = useState<{ preset?: string; food?: string }>({});
  // A food with no weight: how many portions the numbers are, and the one
  // portion they multiply — valid while the calories are still the ones the
  // count produced (`portionNow`). The count's text while it is being typed.
  const [portion, setPortion] = useState<{ base: ScaleBase; count: number; cal: number } | null>(null);
  const [countDraft, setCountDraft] = useState<string | null>(null);
  // The Note field, opened by its link (a note already there shows anyway).
  const [noteOpen, setNoteOpen] = useState(false);
  // Name and Calories side by side until the text is large.
  const headStacked = useStacked();
  // The typed grams while that field is being edited; null shows the context's
  // own weight (which tracks Scale taps too).
  const [gramsDraft, setGramsDraft] = useState<string | null>(null);
  // The write-it-yourself form opened BLANK (not a reviewed pick, not an edit):
  // the one case where the next thing the user does is type a number. See the
  // Calories field.
  const [blankOpen, setBlankOpen] = useState(false);
  // Return-key focus chain through the form's numbers. Calories doubles as the
  // blank form's first stop: focused after the sheet settles, via the shared
  // deferred-focus helper rather than `autoFocus` — the keyboard must not open
  // on the same frames as the sheet spring (the jank `use-deferred-focus`
  // documents; the launch-time keyboard hang of 3c06c8de is the same subsystem,
  // which is why nothing here focuses before the sheet is up).
  const calRef = useDeferredFocus(visible && mode === 'custom' && blankOpen && !editing);
  const nameRef = useRef<TextInput>(null);
  const proteinRef = useRef<TextInput>(null);
  const carbsRef = useRef<TextInput>(null);
  const fatRef = useRef<TextInput>(null);
  const macroRefs = { calories: calRef, protein: proteinRef, carbs: carbsRef, fat: fatRef };
  // Which form field holds the keyboard, so it stays in view while the
  // keyboard shrinks the form (`revealField`). Nothing renders from it.
  const kbFieldRef = useRef<RevealField | null>(null);
  const kbBarIds = {
    calories: useKeyboardBarId(kbId('calories')),
    protein: useKeyboardBarId(kbId('protein')),
    carbs: useKeyboardBarId(kbId('carbs')),
    fat: useKeyboardBarId(kbId('fat')),
  };
  const kbBarProps = {
    calories: useKeyboardBarProps(kbBarIds.calories),
    protein: useKeyboardBarProps(kbBarIds.protein),
    carbs: useKeyboardBarProps(kbBarIds.carbs),
    fat: useKeyboardBarProps(kbBarIds.fat),
  };
  const doneKeyProps = useDoneKeyProps();
  const formScrollRef = useRef<ScrollView>(null);
  const formScroll = useRef({ y: 0, h: 0 });
  const fieldBoxes = useRef<Partial<Record<'head' | 'macros' | 'scale' | 'note', { y: number; height: number }>>>({});
  // The macro row's top and the next row's top in the form's scroll (S25 r5
  // EDIT-1, r7 TL-1): with 0 they are the only places a drag may come to rest
  // before free scrolling, so no row sits cut in half at the top edge.
  const [macroBox, setMacroBox] = useState<{ y: number; end: number } | null>(null);
  // Every entry form confirms from its header (S25 r17 SHEET-1 for Write it
  // in, r18 SHEET-2 for Check and add and Edit, the Log weight shape): no
  // pinned Add row under the form, so the end pads by FORM_PAD only. (The
  // pinned row's height used to be added here, S25 r11 LOG-2.)
  const formFit = useFormFit({
    basePad: FORM_PAD,
    minPad: space.sm,
    snaps: macroBox && !stackedRows ? [0, macroBox.y, macroBox.end + space.md] : null,
    frozen: () => kbFieldRef.current != null,
  });
  // The last field revealed, for iOS's keyboardDidHide re-check (below).
  const lastRevealed = useRef<RevealField | null>(null);
  // The blank form holds its top (Name + Calories) until the user drags or
  // moves past Calories (S25 r11 LOG-1): opened from Add food, the search
  // keyboard leaving and Calories' keyboard arriving left it scrolled to the
  // note row, Name and Calories off screen. From the + menu it already opened
  // at the top; this makes both doors the same.
  const pinTop = useRef(false);
  function holdBlankTop() {
    pinTop.current = true;
    lastRevealed.current = 'calories';
  }
  function keepTop() {
    if (pinTop.current) formScrollRef.current?.scrollTo({ y: 0, animated: false });
  }
  /** `keepTop` now and two frames on (S25 r12 LOG-1): iOS moves the content
   *  once more after the keyboard settles — after the last layout pass — so a
   *  pin applied only from `onLayout` lost to it. */
  function keepTopSettled() {
    if (!pinTop.current) return;
    keepTop();
    requestAnimationFrame(() => requestAnimationFrame(keepTop));
  }
  // Whether the form sits scrolled under the header (S25 r6 TL-1): a rule
  // under the header then marks the edge, not fields cut in half.
  const [formScrolled, setFormScrolled] = useState(false);
  // Raised by MicButton; rendered full-width under the search row rather than
  // beside the field, which used to collapse it. See MicButton.onFailedChange.
  const [micFailed, setMicFailed] = useState(false);
  /** The collapsed "more ways to log" list. Closed by default — that is the point. */
  const [moreOpen, setMoreOpen] = useState(false);
  /** Dictated text, routed by `routeTranscript` to whichever surface fits. */
  const [searchSeed, setSearchSeed] = useState<string | undefined>(undefined);
  const [voiceSeed, setVoiceSeed] = useState<string | undefined>(undefined);
  const [scannerOpen, setScannerOpen] = useState(false);
  // The + menu's "Scan a barcode" (S25 r2 DIAL-1): raise the scanner once the
  // sheet has finished presenting — a modal presented INTO a sheet's present
  // transition can be dropped on iOS, the same race as SCANNER_EXIT_MS.
  const [scanOnOpen, setScanOnOpen] = useState(false);
  // Bumped by the scanner's "Search by name" (U8) to put the keyboard back up.
  const [searchFocus, setSearchFocus] = useState(0);
  // Camera permanently denied: the scanner can't prompt again, so we say so
  // here — in the app's own UI, not as a gate in front of an OS prompt
  // (App Review 5.1.1(iv), submission 5ba1c7f5).
  const [cameraDenied, setCameraDenied] = useState(false);
  // The nutrition-label scan (`lib/labelScan.ts`, 2026-11-20): while a photo
  // is being read, what came of a read that produced no form, and whether the
  // read that DID produce one disagrees with its own macros.
  const [labelBusy, setLabelBusy] = useState(false);
  const [labelNotice, setLabelNotice] = useState<{ key: I18nKey; params?: Record<string, string | number> } | null>(null);
  const [labelCheck, setLabelCheck] = useState(false);
  // Serving context from the last search/scan prefill + the calories it
  // produced. If the user later edits calories the context is stale (a
  // different portion) → fall back to a manual serving:1 save.
  // `appliedCalories: null` = valid whatever the calories (a label-typed
  // product carrying only its barcode, no gram weight to go stale).
  const [pendingServing, setPendingServing] = useState<PendingServing | null>(null);
  // Multi-add (re-score: a 4-item meal cost 8 taps against 6, because every
  // one-tap log closed the sheet). With `keepOpen` on, an add from browse or
  // the review form comes back to the search and `added` keeps the running
  // tally the pinned bar shows; Done (or a swipe) closes. Off by default: one
  // food per visit is still the common case, and it stays two taps.
  const [keepOpen, setKeepOpen] = useState(false);
  const [added, setAdded] = useState({ n: 0, kcal: 0 });
  // The tally's bounce on each add (re-score gap 15): the count-up said the
  // total moved; this says "got it" where the eye already is. No haptic of its
  // own — the screen's `onSave` already plays the add's success.
  const [addedPulse, triggerAddedPulse] = usePulse(1.04);
  // Bumped after a keep-open add, so the search clears for the next food.
  const [searchReset, setSearchReset] = useState(0);
  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(KEEP_OPEN_KEY)
      .then((v) => {
        if (alive && v === '1') setKeepOpen(true);
      })
      .catch(() => {
        /* Unreadable: the default (close after adding) stands. */
      });
    return () => {
      alive = false;
    };
  }, []);
  function toggleKeepOpen() {
    haptics.selection();
    const next = !keepOpen;
    setKeepOpen(next);
    AsyncStorage.setItem(KEEP_OPEN_KEY, next ? '1' : '0').catch(() => {
      /* Not remembered across launches; this visit still honours it. */
    });
  }

  // The mount-through-exit animation, the fade-in-place backdrop, the
  // drag-to-dismiss handle and the keyboard padding all live in
  // `<BottomSheet>` now. This file is where all four were invented — the
  // shared component was modelled on it — and keeping a second copy here is
  // how the two drift. It already had: the copy that stayed behind kept its
  // own `Keyboard` listeners and applied `paddingBottom: kbHeight || 32`,
  // which omits `insets.bottom` at rest. That is the exact expression that
  // put Save under the LG VS988's 48dp navigation bar and cost it taps near
  // its lower edge; `useKeyboardSheetPadding` has carried the fix since
  // 2026-08-22 and this sheet was not on it.

  // A dismissal — a swipe, the scrim, back, an add — leaves nothing behind
  // for the next open (S21). The open-reset below clears the search snapshot
  // too, but in an effect: the first render of a reopen still carried the
  // last visit's query into the search's `initial`. And the More-ways list
  // was never reset at all (it is now, below) — the simulator reopened on
  // the old menu, and a new search typed onto the old text ("greek greek
  // yogurtgreek yogurt"). Cleared at close, there is nothing stale to read
  // at open.
  useEffect(() => {
    if (!visible) searchSnap.current = undefined;
  }, [visible]);

  // Reset form + mode whenever the sheet (re)opens.
  useEffect(() => {
    if (!visible) return;
    // Local, not the render's `fmt`: that one is a fresh closure every render,
    // and as a dependency it would re-fire this reset on every keystroke.
    const fmt = (n: number) => formatDecimal(n, locale);
    const opened = {
      label: editing?.mealLabel ?? '',
      calories: editing?.calories != null ? fmt(editing.calories) : '',
      protein: editing?.protein != null ? fmt(editing.protein) : '',
      carbs: editing?.carbs != null ? fmt(editing.carbs) : '',
      fat: editing?.fat != null ? fmt(editing.fat) : '',
    };
    setLabel(opened.label);
    setCalories(opened.calories);
    setProtein(opened.protein);
    setCarbs(opened.carbs);
    setFat(opened.fat);
    // An edit keeps its own slot; an add opened from a slot's row starts on
    // that slot, and counts as picked — the clock does not re-file it. Any
    // other add starts on the clock's slot, SHOWN selected (S25 r3 SLOT-1: the
    // title said "Add food: dinner" over Meal chips with nothing picked). It
    // is still a default, so a time change re-files it (`mealTypeAfterRetime`).
    const openedAt = editing?.date ?? (dateKey ? noonOf(dateKey) : new Date());
    const slot = editing ? editing.mealType : (presetSlot ?? slotForTime(openedAt));
    setMealType(slot);
    setNote(editing?.note ?? '');
    setMealTouched(!editing && presetSlot != null);
    slotPicked.current = false;
    setTimeTouched(false);
    setAddAsked(false);
    setTimeDraft(null);
    setEntryDate(openedAt);
    setRetimeOrigin({ mealType: slot, at: openedAt });
    setManageQuick(false);
    setManageRecent(false);
    // A row logged at a known weight opens with its grams field (2026-10-07):
    // "it was 180 g, not 150" is the edit people make most, and the row's own
    // numbers at its own weight are a valid basis to rescale from.
    setPendingServing(
      editing?.grams != null
        ? {
            ctx: {
              grams: editing.grams,
              source: 'manual',
              basis: {
                grams: editing.grams,
                kcal: editing.calories,
                protein: editing.protein,
                carbs: editing.carbs,
                fat: editing.fat,
              },
            },
            appliedCalories: editing.calories,
          }
        : null,
    );
    setMode(editing ? 'custom' : 'browse');
    setMoreOpen(false);
    searchSnap.current = undefined;
    // A seed dictated in the last session must not re-run in this one.
    setSearchSeed(undefined);
    setSubDirty(false);
    setFormError(null);
    setLibBusy(null);
    setLibSaved({});
    setPortion(null);
    setCountDraft(null);
    setNoteOpen(!!editing?.note);
    setGramsDraft(null);
    setBlankOpen(false);
    pinTop.current = false;
    setAdded({ n: 0, kcal: 0 });
    setBaseline(formSig(opened.label, opened.calories, opened.protein, opened.carbs, opened.fat, editing?.note ?? ''));
    // A carried-in draft wins over the empty add form, never over an edit. A
    // prefill that carries only a slot (no numbers) opens the search instead.
    if (!editing && initialPrefill && typeof initialPrefill.calories === 'number') {
      const draft = [
        cleanLogLabel(initialPrefill.mealLabel) ?? '',
        fmt(initialPrefill.calories),
        initialPrefill.protein != null ? fmt(initialPrefill.protein) : '',
        initialPrefill.carbs != null ? fmt(initialPrefill.carbs) : '',
        initialPrefill.fat != null ? fmt(initialPrefill.fat) : '',
      ] as const;
      setLabel(draft[0]);
      setCalories(draft[1]);
      setProtein(draft[2]);
      setCarbs(draft[3]);
      setFat(draft[4]);
      // A draft coming BACK (a refused add) brings its note and its time —
      // the reopen used to drop both and re-stamp the entry "now".
      const draftNote = initialPrefill.note ?? '';
      setNote(draftNote);
      setNoteOpen(draftNote !== '');
      if (initialPrefill.at != null) {
        const at = new Date(initialPrefill.at);
        setEntryDate(at);
        setRetimeOrigin({ mealType: slot, at });
        setTimeTouched(true);
      }
      setBaseline(formSig(...draft, draftNote));
      setMode('custom');
    } else if (!editing && initialPrefill?.blank) {
      // Onboarding's "Write it in" (S25 FR-4): the blank form, Calories focused
      // once the sheet settles — what the form's own "Write it in" button opens.
      setBlankOpen(true);
      holdBlankTop();
      setMode('custom');
    } else if (!editing && initialPrefill?.barcode && Platform.OS !== 'web') {
      setScanOnOpen(true);
    }
    // `presetSlot` is read off `initialPrefill`, so listing it adds no firing.
  }, [visible, editing, dateKey, initialPrefill, presetSlot, locale]);

  useEffect(() => {
    if (!visible || !scanOnOpen) return;
    const id = setTimeout(() => {
      setScanOnOpen(false);
      setScannerOpen(true);
    }, Platform.OS === 'ios' ? SHEET_PRESENT_MS : 0);
    return () => clearTimeout(id);
  }, [visible, scanOnOpen]);

  // The recipe / meal-text dirty flag belongs to the sub-mode that raised it.
  useEffect(() => {
    if (mode !== 'recipe' && mode !== 'recipeImport' && mode !== 'meal') setSubDirty(false);
  }, [mode]);

  // Seconds-per-log stopwatch (`lib/log-timer.ts`): runs while the sheet is
  // open for an ADD, read by `useLogWrites.addEntry`. An edit is not a log
  // and must not leave a running clock for the next add to inherit.
  useEffect(() => {
    if (visible && !editing) startLogTimer();
    else clearLogTimer();
  }, [visible, editing]);

  /**
   * One save per open (audit 2026-10-15, final report). A fast double tap on
   * Add or on a one-tap row wrote the entry twice: the native sheet stays up
   * through its dismiss animation, and nothing downstream dedupes an add.
   * `submitClosed` latches once an add closes the sheet and re-arms when it
   * opens again. With keep-open on, adding again — even quickly, row after
   * row — is the point, so only the SAME entry submitted again inside
   * {@link RESUBMIT_MS} counts as the same tap twice.
   * Refs, set only from handlers and the open effect — never during render.
   */
  const submitClosed = useRef(false);
  const lastSubmit = useRef<{ sig: string; at: number }>({ sig: '', at: 0 });
  useEffect(() => {
    if (!visible) return;
    submitClosed.current = false;
    lastSubmit.current = { sig: '', at: 0 };
  }, [visible]);
  function takeSubmit(entry: LogEntry): boolean {
    if (submitClosed.current) return false;
    const sig = [entry.mealLabel ?? '', entry.calories, entry.protein ?? '', entry.carbs ?? '', entry.fat ?? ''].join('|');
    const now = Date.now();
    if (sig === lastSubmit.current.sig && now - lastSubmit.current.at < RESUBMIT_MS) return false;
    lastSubmit.current = { sig, at: now };
    return true;
  }

  /** Shift the editable entry date by whole days (move-to-date), keeping the
   *  time-of-day. Clamped so you can't push an entry into the future. */
  function shiftEntryDate(deltaDays: number) {
    haptics.selection();
    setEntryDate((prev) => {
      const next = new Date(prev);
      next.setDate(next.getDate() + deltaDays);
      return next.getTime() > Date.now() ? prev : next;
    });
  }

  /** The date picker's day (re-score gap 10), the time of day kept and never
   *  in the future (`moveToDay`). */
  function applyEntryDay(day: Date) {
    if (Platform.OS !== 'ios') haptics.selection();
    setEntryDate((prev) => moveToDay(prev, day, new Date()));
  }

  /** `ticked`: the change came from the iOS picker, which plays its own
   *  selection tick (`NativeDateField`) — a second one here made every turn of
   *  the wheel buzz twice (re-score bug 3). */
  function applyEntryTime(next: Date, ticked = false) {
    setTimeTouched(true);
    if (next.getTime() === entryDate.getTime()) return;
    // Stepping through values, not pressing a button (D1).
    if (!ticked) haptics.selection();
    if (!mealTouched) setMealType(mealTypeAfterRetime(retimeOrigin.mealType, retimeOrigin.at, next));
    setEntryDate(next);
  }

  /**
   * Move the entry's time of day (2026-10-02: a bar eaten ~4:15 PM sat at
   * the 12:00 a past-day add stamps, with no way to fix it). Stays on the
   * date row's day and out of the future (`shiftTimeOfDay`), and carries a
   * clock-defaulted meal slot along — 12:00 Lunch → 4:15 PM Snack — so the
   * entry re-files where the diary would have put it. A slot picked by hand,
   * here or when it was logged, stays put. Below `applyEntryTime` on purpose:
   * a call to a function declared later makes the React Compiler skip the sheet.
   */
  function shiftEntryTime(deltaMinutes: number) {
    applyEntryTime(shiftTimeOfDay(entryDate, deltaMinutes, new Date()));
  }

  /** Commit the typed time (`parseTimeOfDay`: 8:15, 815, 6:30pm). Unreadable
   *  text is dropped with a warning haptic and the label comes back unchanged —
   *  the label then shows what WAS understood, which is the confirmation. */
  function commitTypedTime() {
    if (timeDraft == null) return;
    const text = timeDraft;
    setTimeDraft(null);
    if (text.trim() === '') return;
    const parsed = parseTimeOfDay(text);
    if (!parsed) {
      haptics.warning();
      return;
    }
    applyEntryTime(setTimeOfDay(entryDate, parsed.hours, parsed.minutes, new Date()));
  }

  /**
   * A new pick starts at the time the sheet would have opened with, and on
   * the clock's slot rule again (re-score bug 4): a time set on an abandoned
   * "Write it in" form stamped the next search pick. Not with keep-open on —
   * a multi-add is one meal, and its time carries from food to food on
   * purpose. Adds only: an edit never reaches `prefill`/`openCustomBlank`.
   */
  const resetWhenFor = useCallback(
    (keep: boolean) => {
      if (keep) return;
      const at = dateKey ? noonOf(dateKey) : new Date();
      const slot = presetSlot ?? slotForTime(at);
      setEntryDate(at);
      setTimeTouched(false);
      setAddAsked(false);
      setTimeDraft(null);
      setMealType(slot);
      setMealTouched(presetSlot != null);
      slotPicked.current = false;
      setRetimeOrigin({ mealType: slot, at });
    },
    [dateKey, presetSlot],
  );

  /** Prefill the manual form from an estimate (search portion, recipe,
   *  barcode) and move to CUSTOM for review before saving. */
  const prefill = useCallback(
    (src: {
      calories: number;
      protein?: number;
      carbs?: number;
      fat?: number;
      mealLabel?: string;
      serving?: ServingCtx;
    }) => {
      haptics.tap();
      // The name is capped where it is shown, not only where it is written:
      // 619 bundled food names run past the rules' 100 (B1), and a field
      // holding more than its `maxLength` cannot be edited down sensibly.
      const draft = [
        cleanLogLabel(src.mealLabel) ?? '',
        formatDecimal(src.calories, locale),
        src.protein != null ? formatDecimal(src.protein, locale) : '',
        src.carbs != null ? formatDecimal(src.carbs, locale) : '',
        src.fat != null ? formatDecimal(src.fat, locale) : '',
      ] as const;
      setLabel(draft[0]);
      setCalories(draft[1]);
      setProtein(draft[2]);
      setCarbs(draft[3]);
      setFat(draft[4]);
      setBaseline(formSig(...draft, ''));
      setFormError(null);
      setPortion(null);
      setCountDraft(null);
      setNoteOpen(false);
      setGramsDraft(null);
      // A reviewed pick: the numbers are there, Add is the next tap, and a
      // keyboard sliding up over them would be in the way.
      setBlankOpen(false);
      pinTop.current = false;
      setNote('');
      // The meal rides with the time: a new pick starts on the clock's slot
      // (SLOT-1), and a keep-open multi-add keeps the one meal it is building.
      resetWhenFor(keepOpen);
      // Remember the grams-first context so "Save to My Foods" can store a
      // gram-weighted, barcode-deduped food. Tied to these calories so a later
      // edit invalidates it (see saveAsCustomFood). The grams field's basis is
      // the picker's unscaled portion when it sent one, else the pick itself.
      const sv = src.serving;
      const basis: GramBasis | undefined =
        sv?.basis ??
        (sv?.grams != null && sv.grams > 0
          ? { grams: sv.grams, kcal: src.calories, protein: src.protein, carbs: src.carbs, fat: src.fat }
          : undefined);
      setPendingServing(sv ? { ctx: { ...sv, basis }, appliedCalories: src.calories } : null);
      setMode('custom');
    },
    // The slot rides in `resetWhenFor` (SLOT-1), which changes exactly when
    // `dateKey` or `presetSlot` does.
    // `setMode` never changes; it is listed because the compiler infers it,
    // and skips the sheet when this list disagrees with what it infers.
    [locale, keepOpen, resetWhenFor, setMode],
  );

  /**
   * Write one known entry without the form. Fire-and-forget by design (the
   * sheet has already closed), but never unhandled — and never silent: the
   * write path queues offline, so a rejection here is a real fault, and the
   * user is told with a way to try again (B7). A warning haptic alone reached
   * nobody without haptics on, after the sheet that could have said so was gone.
   */
  function logNow(entry: LogEntry) {
    Promise.resolve(onSave(entry)).catch((e) => reportLateFailure(entry, e, 'entry.quickLog'));
  }

  /** A write that failed after the sheet stopped waiting for it — closed, or
   *  back on the search. Said in a toast with Retry, since the form that could
   *  have said it inline is gone. */
  function reportLateFailure(entry: LogEntry, e: unknown, where: string) {
    haptics.warning();
    captureError(e, { where });
    const label = entry.mealLabel?.trim();
    showToast(label ? t('entry.quickLogFailedNamed', { label }) : t('entry.quickLogFailed'), {
      action: { label: t('common.retry'), onPress: () => logNow(entry) },
      testID: 'toast-quicklog-failed',
    });
  }

  /**
   * An ADD went out (one-tap, the review form, "Add all"). Normally the sheet
   * closes. With keep-open on it comes back to a fresh search instead, and
   * the pinned bar counts what this visit has added; an edit always closes.
   */
  function afterAdd(entries: readonly LogEntry[]) {
    if (!keepOpen || editing) {
      submitClosed.current = true;
      onClose();
      return;
    }
    setAdded((a) => ({ n: a.n + entries.length, kcal: a.kcal + entries.reduce((sum, e) => sum + e.calories, 0) }));
    triggerAddedPulse();
    searchSnap.current = undefined;
    setSearchReset((n) => n + 1);
    setMoreOpen(false);
    setVoiceSeed(undefined);
    setMode('browse');
  }

  /** The pinned bar's Done. */
  function finishAdding() {
    haptics.tap();
    onClose();
  }

  /** One-tap relog: log a known entry (recent / preset / search ⊕ / typed
   *  kcal) and close — or stay, with keep-open on (`afterAdd`). On a past day,
   *  restamp it to that day rather than keeping the source's date; opened from
   *  a slot's row, file it in that slot. `deferClose` holds a close back by
   *  that many ms (see SCANNER_EXIT_MS). */
  function quickLog(entry: LogEntry, deferClose = 0) {
    if (!takeSubmit(entry)) return;
    // Not a success of its own: the screen's `onSave` buzzes success when the
    // row lands, and two successes for one tap read as two logs. The press
    // plays only if that outcome is slow to come (`tapThenOutcome`).
    haptics.tapThenOutcome();
    const out: LogEntry = {
      ...entry,
      mealLabel: cleanLogLabel(entry.mealLabel),
      ...(forDate ? { timestamp: forDate } : {}),
      ...(slotPicked.current && mealType
        ? { mealType }
        : entry.mealType == null && presetSlot
          ? { mealType: presetSlot }
          : {}),
    };
    logNow(out);
    if (deferClose > 0 && (!keepOpen || editing)) {
      submitClosed.current = true;
      setTimeout(onClose, deferClose);
      return;
    }
    afterAdd([out]);
  }

  const calNum = num(calories);
  const proteinNum = num(protein);
  const carbsNum = num(carbs);
  const fatNum = num(fat);
  // The rules' ceilings, said on the field (B1) — a refused write used to be
  // parked as "Saved offline" and dropped at the queue's TTL.
  const kcalTooHigh = kcalOutOfRange(calNum);
  const macrosTooHigh = (
    [
      ['protein', proteinNum],
      ['carbs', carbsNum],
      ['fat', fatNum],
    ] as const
  ).filter(([, v]) => macroOutOfRange(v));
  const outOfRange = kcalTooHigh || macrosTooHigh.length > 0;
  // Zero calories is a real entry once it is named (U7) — black coffee, a
  // diet soda, water with a note. Unnamed, it would be an empty row.
  const named = label.trim().length > 0;
  // An edit saves only once something changed (S25 r14 EDIT-1), as Daily
  // targets and About you do: Save was black on an untouched entry.
  const editUnchanged =
    editing != null &&
    formSig(label, calories, protein, carbs, fat, note) === baseline &&
    mealType === editing.mealType &&
    entryDate.getTime() === editing.date.getTime();
  const valid = calNum != null && (calNum > 0 || named) && !outOfRange;
  const canSave = valid && !editUnchanged;
  // Why Save is off, for the button's hint (A6) — a disabled button that gave
  // no reason was a dead end to a screen reader and a puzzle to everyone else.
  const saveBlocker = canSave
    ? null
    : valid
      ? t('entry.saveHintNoChange')
      : outOfRange
        ? t('entry.saveHintRange')
        : calNum === 0
          ? t('entry.saveHintZero')
          : t('entry.saveHintCalories');
  // Calories is what is missing (empty, or 0 on an unnamed row).
  const needKcal = !valid && !outOfRange;
  /** "Enter calories to add." sits in the Calories column (S25 r19 WRITE-3);
   *  the other reasons ("Give it a name to log 0 kcal.", "Change something
   *  to save.") are about the form, and keep the full row under it. */
  // Shown once the faint Add was tapped (S25 r24 FORM-3), as on Sleep and
  // Water: at rest it was a reason for a tap nobody had made, wrapped under
  // the kcal box. A 0 typed into Calories still answers at once (below).
  const kcalHintInField = needKcal && calNum !== 0 && addAsked;
  const saveHint = (inField: boolean) => (
    <Text
      style={[addAsked ? styles.fieldError : styles.kcalHint, !inField && styles.headError]}
      accessibilityLiveRegion="polite"
      testID="entry-save-hint"
      maxFontSizeMultiplier={2.2}
    >
      {saveBlocker}
    </Text>
  );
  // Calories vs macros, reconciled live. A note, never a gate: partial macro
  // logging is legitimate, and a number typed on purpose must save.
  const macroMiss = macroEnergyMismatch({
    kcal: calNum,
    protein: proteinNum,
    carbs: carbsNum,
    fat: fatNum,
  });
  const canSavePreset = onSavePreset != null && label.trim().length > 0 && calNum != null;
  const canSaveCustomFood = onSaveCustomFood != null && label.trim().length > 0 && calNum != null;

  function save() {
    if (!canSave) return;
    // A typed time still open counts. Add is in the header, outside the
    // form's scroll area, so tapping it does not blur the time field and `commitTypedTime` never
    // ran: the entry saved at the old time while the field showed the new one.
    let at = entryDate;
    let slot = mealType;
    let retimed = timeTouched;
    const typed = timeDraft != null && timeDraft.trim() !== '' ? parseTimeOfDay(timeDraft) : null;
    if (typed) {
      at = setTimeOfDay(entryDate, typed.hours, typed.minutes, new Date());
      retimed = true;
      if (!mealTouched && at.getTime() !== entryDate.getTime()) {
        slot = mealTypeAfterRetime(retimeOrigin.mealType, retimeOrigin.at, at);
      }
    }
    const entry: LogEntry = {
      calories: calNum!,
      protein: proteinNum,
      carbs: carbsNum,
      fat: fatNum,
      mealLabel: cleanLogLabel(label),
      mealType: slot,
      // Always passed, empty or not: on an edit, absent CLEARS the stored note
      // (`toLogPatch`), which is what emptying the field means.
      note: note.trim() || undefined,
      // The weight the numbers describe, while they still do (`gramCtx` drops
      // the moment kcal is hand-edited). Like the note, absent on an edit
      // clears a stored one — a weight that no longer fits must not survive.
      grams: gramCtx?.grams ?? undefined,
      timestamp: showDateRow || retimed ? at : forDate,
    };
    if (!takeSubmit(entry)) return;
    setFormError(null);
    // Closes at dispatch, as a one-tap relog always has. This waited up to
    // SAVE_WAIT_MS for the server's ack first, so on any real network Add spun
    // for a full round trip with nothing to show for it: the row is on Today
    // from the local write at once. What the wait bought is still covered
    // after the close — a refused add reopens this form holding what was typed
    // (`useDiaryActions.onSave`), and a failed one is a toast with Retry.
    Promise.resolve(onSave(entry)).catch((e) => reportLateFailure(entry, e, 'entry.saveLate'));
    afterAdd([entry]);
  }

  // The values a library save would store; equal to `libSaved.*` once saved.
  const currentSig = formSig(label.trim(), calories, protein, carbs, fat);

  /**
   * Run one save-to-library write with the guard every such tap needs: it
   * was silent on success, wrote a duplicate on a double tap, and an awaited
   * rejection went nowhere. Now one write at a time, a receipt on success, the
   * same values cannot be saved twice, and a failure says so inline.
   */
  async function saveToLibrary(kind: 'preset' | 'food', write: () => Promise<void> | void) {
    if (libBusy || libSaved[kind] === currentSig) return;
    haptics.tap();
    setLibBusy(kind);
    setFormError(null);
    // Chosen before the `try` and released after it, not in a `finally`: the
    // React Compiler skips a function holding a `finally` or a conditional
    // inside a `try` (this whole sheet, once). The catch cannot throw.
    const savedKey = kind === 'preset' ? 'entry.presetSaved' : 'entry.myFoodSaved';
    const where = kind === 'preset' ? 'entry.savePreset' : 'entry.saveCustomFood';
    try {
      await write();
      setLibSaved((s) => ({ ...s, [kind]: currentSig }));
      showToast(t(savedKey));
    } catch (e) {
      haptics.warning();
      setFormError(t('entry.librarySaveFailed'));
      captureError(e, { where });
    }
    setLibBusy(null);
  }

  function saveAsPreset() {
    if (!onSavePreset || !label.trim() || calNum == null) return;
    // buildMealPreset clamps into the isValidPreset rule bounds. Writing the
    // raw values here is what produced permission-denied in prod (Sentry
    // IGNIA-MOBILE-9): the rule rejects and the preset is silently lost.
    const preset = buildMealPreset({
      name: label.trim(),
      calories: calNum,
      protein: proteinNum,
      carbs: carbsNum,
      fat: fatNum,
    });
    void saveToLibrary('preset', () => onSavePreset(preset));
  }

  /** Save the current custom form as a reusable CustomFood. Grams-first +
   *  barcode-dedup when a search/scan supplied a gram weight (and the user
   *  hasn't edited the calories it produced); otherwise a manual serving:1
   *  save. Mirrors the PWA entry-form-manager.confirmSaveCustomFood.
   *  (customFoodDocId — the barcode-as-doc-id de-dup — is applied by the
   *  onSaveCustomFood handler in the hook.) */
  function saveAsCustomFood() {
    if (!onSaveCustomFood || !label.trim() || calNum == null) return;
    const name = label.trim();
    const p = proteinNum;
    const c = carbsNum;
    const f = fatNum;
    // The context is only valid if the calories still match the picked
    // portion — editing them means a different amount, so drop to manual.
    const ctx =
      pendingServing &&
      (pendingServing.appliedCalories == null || pendingServing.appliedCalories === calNum)
        ? pendingServing.ctx
        : null;

    let food: Omit<CustomFood, 'id'>;
    if (ctx?.grams != null) {
      // Grams-first: store the picked portion's gram weight + its macros.
      food = buildCustomFood(
        {
          name,
          brand: ctx.brand,
          barcode: ctx.barcode,
          source: ctx.source,
          serving: { grams: ctx.grams, calories: calNum, protein: p, carbs: c, fat: f },
        },
        new Date(),
      );
    } else {
      // No gram weight (manual entry, or a scan/search food whose DB lacked a
      // serving weight). Omitting `grams` is what selects the honest
      // serving:1 save; source/barcode/brand are kept so even a weightless
      // scan still de-dups by barcode. It goes through buildCustomFood so the
      // isValidCustomFood bounds are applied — hand-building this object
      // skipped them, Firestore rejected the write, and the food was silently
      // lost (Sentry IGNIA-MOBILE-A).
      food = buildCustomFood(
        {
          name,
          brand: ctx?.brand,
          barcode: ctx?.barcode,
          source: ctx?.source ?? 'manual',
          serving: { calories: calNum, protein: p, carbs: c, fat: f },
        },
        new Date(),
      );
    }
    void saveToLibrary('food', () => onSaveCustomFood(food));
  }

  /** Open the manual form. `name` prefills the label — used when the user
   *  arrives from a search miss, where they have already typed what the food
   *  is called and retyping it is pure loss. */
  function openCustomBlank(query = '', ctx?: ServingCtx) {
    haptics.tap();
    const name = cleanLogLabel(query) ?? '';
    setLabel(name);
    setCalories('');
    setProtein('');
    setCarbs('');
    setFat('');
    setNote('');
    resetWhenFor(keepOpen);
    // A label typed in after a barcode miss carries that barcode, so "Save to
    // My Foods" stores it under the barcode (`customFoodDocId`) and the next
    // scan of the same product matches it (`productFromLibrary`).
    setPendingServing(ctx ? { ctx, appliedCalories: null } : null);
    setBaseline(formSig(name, '', '', '', '', ''));
    setFormError(null);
    setPortion(null);
    setCountDraft(null);
    setNoteOpen(false);
    setGramsDraft(null);
    setBlankOpen(true);
    holdBlankTop();
    setMode('custom');
  }

  /**
   * The form's numbers times `f`, computed FROM `base` — never from whatever
   * the fields hold now, so the typed factor below can re-run on every
   * keystroke without compounding. The grams-first save context scales with
   * them, so a scaled pick still saves to My Foods at its real weight rather
   * than dropping to a weightless `serving:1`.
   */
  function applyScaleFrom(base: ScaleBase, f: number) {
    const baseCal = num(base.cal);
    if (baseCal == null) return;
    if (f === 1) {
      // Exactly what was there: `scaleField(…, 1)` would round "1.25" to "1.3".
      setCalories(base.cal);
      setProtein(base.p);
      setCarbs(base.c);
      setFat(base.f);
      setPendingServing(base.ps);
      return;
    }
    const nextCal = Math.round(baseCal * f);
    setCalories(fmt(nextCal));
    setProtein(scaleField(base.p, f, locale));
    setCarbs(scaleField(base.c, f, locale));
    setFat(scaleField(base.f, f, locale));
    const ps = base.ps;
    setPendingServing(
      ps && ps.appliedCalories === baseCal
        ? {
            ctx: { ...ps.ctx, grams: ps.ctx.grams != null ? round1(ps.ctx.grams * f) : undefined },
            appliedCalories: nextCal,
          }
        : ps,
    );
  }

  /**
   * Keep the focused field on screen inside the form's scroll area. With the
   * keyboard up on a 667pt iPhone that area is small, so kcal → Next → protein
   * put protein half under the pinned Add button. Runs on focus, and again on
   * every layout of the scroll area while a field is focused: the area shrinks
   * as the keyboard rises AFTER the focus.
   *
   * Name and Calories are the form's first row again (S25 r7 TL-1; pinned
   * above it from r3 ADD-1, which read as clipped fields under a fixed row).
   * The Release-build loss that pin answered — the system scrolling them away
   * as the keyboard came and went — is covered by the re-reveals below:
   * keyboardDidShow, and on iOS keyboardDidHide (the hide moved the content
   * too, measured on iOS 26 in the template editor: `use-reveal-focused-input`).
   * The box is the whole row, captions included, so a reveal never leaves a
   * caption cut at the top edge.
   */
  function revealField(f: RevealField, animated: boolean) {
    lastRevealed.current = f;
    const box =
      fieldBoxes.current[
        f === 'name' || f === 'calories' ? 'head' : f === 'note' ? f : f === 'grams' || f === 'scale' ? 'scale' : 'macros'
      ];
    const { y, h } = formScroll.current;
    if (!box || h <= 0) return;
    const top = Math.max(0, box.y - space.sm);
    const bottom = box.y + box.height + space.sm;
    // The form's first row goes to the top unconditionally (S25 r12 LOG-1):
    // `y` is the last onScroll the throttle let through, and iOS's own
    // keyboard scroll can be the event it dropped — a cached 0 then read as
    // "already in view" while the form sat at the macro row.
    if (top === 0) formScrollRef.current?.scrollTo({ y: 0, animated });
    else if (top < y) formScrollRef.current?.scrollTo({ y: top, animated });
    else if (bottom > y + h) formScrollRef.current?.scrollTo({ y: bottom - h, animated });
  }

  // Once the keyboard has SETTLED, put the focused field back in view (S25 r2
  // ADD-1). The layout pass above runs while the keyboard rises; iOS can still
  // scroll the form after it, compensating for a keyboard the native sheet has
  // already made room for, and nothing re-revealed the field.
  const revealFocused = useEffectEvent(() => {
    if (pinTop.current) return keepTopSettled();
    const f = kbFieldRef.current;
    if (f) revealField(f, true);
  });
  // iOS: the keyboard leaving can carry the content too; put the last field
  // back (S25 r7 TL-1). Two frames, for the sheet's padding to settle.
  const revealLast = useEffectEvent(() => {
    if (pinTop.current) return keepTopSettled();
    const f = lastRevealed.current;
    if (f) requestAnimationFrame(() => requestAnimationFrame(() => revealField(f, true)));
  });
  useEffect(() => {
    if (!visible || mode !== 'custom') return;
    const sub = Keyboard.addListener('keyboardDidShow', () => revealFocused());
    const hide = Platform.OS === 'ios' ? Keyboard.addListener('keyboardDidHide', () => revealLast()) : null;
    return () => {
      sub.remove();
      hide?.remove();
    };
  }, [visible, mode]);

  function onNumFocus(f: RevealField) {
    if (f !== 'calories' && f !== 'name') pinTop.current = false;
    kbFieldRef.current = f;
    revealField(f, true);
  }
  function onNumBlur(f: RevealField) {
    if (kbFieldRef.current === f) kbFieldRef.current = null;
  }

  /** A macro field's bar, ‹ › to its neighbours in MACRO_CHAIN. Rendered
   *  straight after its input (KeyboardBar.tsx says why the order matters). */
  function macroBar(f: MacroField) {
    const i = MACRO_CHAIN.indexOf(f);
    const prev = MACRO_CHAIN[i - 1];
    const next = MACRO_CHAIN[i + 1];
    return (
      <KeyboardBar
        nativeID={kbBarIds[f]}
        // ‹ from Calories goes up to Name (A7): it was greyed out with the
        // Name field sitting right above it.
        onPrev={prev ? () => macroRefs[prev].current?.focus() : () => nameRef.current?.focus()}
        onNext={next ? () => macroRefs[next].current?.focus() : undefined}
        // Once the form can log, the bar's right button IS the header's Add
        // (S25 r21 WRITE-5): "Done" beside a faint header Add was tapped as
        // the confirm, and nothing was logged. Before that, Done dismisses.
        done={!canSave}
        action={canSave ? { label: editing ? t('common.save') : t('entry.add'), onPress: save, testID: `entry-kb-add-${f}` } : undefined}
      />
    );
  }

  // The gram context is live only while the calories are still the ones it
  // produced — the same test "Save to My Foods" applies. A hand-edited kcal
  // means a different amount, so the grams field steps aside rather than
  // offering a weight that no longer describes the numbers.
  const gramCtx =
    pendingServing && pendingServing.ctx.basis && pendingServing.ctx.grams != null && pendingServing.appliedCalories === calNum
      ? pendingServing.ctx
      : null;
  /** The picked food per 100 g (S25 r6 TL-3/TL-4): the list's own 100 g row
   *  where it had one, so the number agrees with the row the user just saw
   *  (r7 TL-21: rescaling the rounded 4 oz pick said 18 g protein beside the
   *  list's 17 g); else from the basis. */
  const per100 = gramCtx?.per100
    ? rescaleFromBasis(gramCtx.per100, 100)
    : gramCtx?.basis
      ? rescaleFromBasis(gramCtx.basis, 100)
      : null;

  /**
   * Typed grams → all four numbers, rescaled on every keystroke FROM THE
   * BASIS (`rescaleFromBasis`), never from the current fields: "1" → "15" →
   * "150" must land where typing "150" in one go lands, not drift through
   * three rounded intermediates. Text that is not yet a weight ("", "0", "0.")
   * leaves the form alone until it is.
   */
  function onGramsChange(text: string) {
    setGramsDraft(text);
    const basis = gramCtx?.basis;
    // Read in the user's locale first; `parseGrams` keeps the range rule.
    const typed = num(text);
    const g = typed != null ? parseGrams(String(typed)) : null;
    if (!basis || g == null) return;
    const next = rescaleFromBasis(basis, g);
    if (!next) return;
    const str = (n: number | undefined, prev: string) => (n != null ? fmt(n) : prev);
    setCalories(fmt(next.calories));
    setProtein((v) => str(next.protein, v));
    setCarbs((v) => str(next.carbs, v));
    setFat((v) => str(next.fat, v));
    setPendingServing((ps) =>
      ps ? { ctx: { ...ps.ctx, grams: Math.round(g * 10) / 10 }, appliedCalories: next.calories } : ps,
    );
  }

  /**
   * The portion row (S25 r3 FD-1) — one control for "how much", where the
   * form used to offer two (½× 1.5× 2× Other× chips AND a grams field, no 1×,
   * no selected state). A weighed food's control IS its grams field, and − / +
   * step it by half the picked portion; a food with no weight counts portions
   * of what it opened with, and − / + walk `PORTION_COUNTS`.
   *
   * The count is valid while the calories are still the ones it produced — a
   * hand-edited kcal is a new portion of 1, exactly as `gramCtx` steps aside.
   */
  const portionNow = portion && portion.cal === calNum ? portion : null;
  const portionCount = portionNow?.count ?? 1;

  /** Set the count for a food with no weight, from the one portion it
   *  multiplies (never from the fields now, so typing 1 → 1.5 cannot compound). */
  function setPortionCount(n: number) {
    const base = portionNow?.base ?? { cal: calories, p: protein, c: carbs, f: fat, ps: pendingServing };
    const baseCal = num(base.cal);
    if (baseCal == null) return;
    applyScaleFrom(base, n);
    setPortion({ base, count: n, cal: n === 1 ? baseCal : Math.round(baseCal * n) });
  }

  // A weighed food steps by half its picked portion; see `stepPortion`.
  const portionHalf = gramCtx?.basis != null && gramCtx.basis.grams > 0 ? gramCtx.basis.grams / 2 : undefined;
  const portionValue = portionHalf != null ? (gramCtx?.grams ?? 0) : portionCount;
  const canLess = stepPortion(portionValue, -1, portionHalf) != null;

  /** − / + on the portion row. */
  function stepPortionBy(dir: 1 | -1) {
    const next = stepPortion(portionValue, dir, portionHalf);
    if (next == null) return;
    haptics.selection();
    setCountDraft(null);
    if (portionHalf != null) {
      onGramsChange(fmt(next));
      setGramsDraft(null);
    } else {
      setPortionCount(next);
    }
  }

  /**
   * The typed count (1.25, 0,75) applies LIVE — on an iPhone the decimal pad
   * has no Return key, so the natural next tap is Add, which does not blur the
   * field. Text that is not yet a count ("", "0.") shows one portion until it is.
   */
  function onCountChange(text: string) {
    setCountDraft(text);
    setPortionCount(parseFactor(text, locale) ?? 1);
  }

  /** Close the typed count. A readable one is already applied; unreadable or
   *  out-of-range text has left one portion on the form — said with a warning
   *  haptic, like the typed time. */
  function commitCount() {
    const raw = (countDraft ?? '').trim();
    setCountDraft(null);
    if (raw !== '' && parseFactor(raw, locale) == null) haptics.warning();
  }

  // "Last time · 180 g" (re-score gap 15): the same food logged before at
  // another portion, offered as one tap on the weight it implies. Read from the
  // recents by name — a log row keeps its kcal, not its grams — through the
  // pick's basis (`lastTimeGrams`). Reviewing a weighed pick only, never an edit.
  // A memo for the compiler's sake more than the lookup's: a row found here is
  // part of `recentEntries`, and read later in this render it marked the
  // recents as mutated after the browse memos, which skipped the sheet.
  const wantsLastSame = !editing && !!gramCtx && label.trim() !== '';
  const lastSame = useMemo(
    () =>
      wantsLastSame
        ? recentEntries.find((r) => r.mealLabel && normalizeName(r.mealLabel) === normalizeName(label))
        : undefined,
    [wantsLastSame, recentEntries, label],
  );
  // A row that stored its weight says it outright; an older one is inferred
  // from its kcal through the pick's basis.
  const usualGrams =
    lastSame && gramCtx?.basis
      ? lastSame.grams != null && lastSame.grams !== gramCtx.grams
        ? lastSame.grams
        : lastTimeGrams(gramCtx.basis, lastSame.calories, gramCtx.grams)
      : null;
  const usual = usualGrams != null && lastSame ? { grams: usualGrams, kcal: lastSame.calories } : null;

  function applyUsual() {
    if (!usual) return;
    haptics.selection();
    onGramsChange(fmt(usual.grams));
    // The field shows the context's own weight again, now the chosen one.
    setGramsDraft(null);
  }

  /**
   * A scanned product lands on the review form at ONE serving — or at 100 g
   * when the label gave no serving size — and nowhere else. + → barcode → Add
   * is three taps for every product.
   *
   * A product reporting both a serving and per-100 g used to open the portion
   * picker first (four taps), to choose between two bases the form can already
   * express: the grams field below the macros is pre-filled with the serving's
   * weight and rescales all four numbers as you type (`onGramsChange`), and the
   * Scale row covers "half of it" / "two of them". So the other basis is one
   * edit away, and the common case — one of the thing in your hand — costs no
   * decision at all. A product with no weight at all lands without the grams
   * field; Scale still works.
   *
   * Searched foods keep the picker when they offer more than one portion
   * (FoodSearch): "1 cup" vs "1 tbsp" vs "1 medium" is a choice of UNIT that a
   * weight field cannot make for you, where serving-vs-100 g is only a choice
   * of number.
   */
  function openBarcodeReview(est: BarcodeEstimate) {
    const g = est.serving?.grams;
    const weighed = g != null && g > 0;
    prefill({
      calories: Math.round(est.calories),
      protein: est.protein != null ? round1(est.protein) : undefined,
      carbs: est.carbs != null ? round1(est.carbs) : undefined,
      fat: est.fat != null ? round1(est.fat) : undefined,
      mealLabel: est.mealLabel,
      serving: {
        grams: weighed ? g : undefined,
        source: est.serving?.source ?? 'barcode',
        barcode: est.serving?.barcode,
        brand: est.serving?.brand,
        name: est.mealLabel,
        // Unrounded, so typed grams rescale from the label, not from the form.
        basis: weighed
          ? { grams: g, kcal: est.calories, protein: est.protein, carbs: est.carbs, fat: est.fat }
          : undefined,
      },
    });
  }

  // While the scanner is open the user's own library answers first
  // (lib/barcode.ts explains the registration). Re-registered when My Foods
  // changes.
  useEffect(() => {
    if (!scannerOpen) return;
    return setScanLibrary({ resolveLocal: (code) => productFromLibrary(customFoods, code) });
  }, [scannerOpen, customFoods]);

  // Photo scan's doors — "Scan meal" in More ways and the camera in the search
  // field — open only on Today: the scan screen logs to today, so from a past
  // day it would put the meal on the wrong date.
  const photoScanDoor = FEATURES.photoScan && Platform.OS !== 'web' && !dateKey;
  /**
   * Closes this sheet, THEN presents the scan screen (re-score gap 3). Both in
   * one tick asked iOS to present a full-screen modal from a formSheet that
   * was being dismissed — the race SCANNER_EXIT_MS and MENU_DISMISS_MS already
   * paid for. So the navigation waits for the portal to report the last sheet
   * gone, with a ceiling.
   *
   * On BOTH platforms since S21: Android has presented this sheet natively
   * too since `2cee36b7` (`NATIVE_SHEETS`), so it registers with the portal
   * like iOS's and pushing /scan over a sheet still popping off the same
   * stack is the same race. Only a JS sheet (tests, web) is absent from the
   * portal, and then `isAnySheetActive()` is false and it navigates at once.
   */
  function openPhotoScan() {
    haptics.tap();
    setMoreOpen(false);
    const sheetUp = isAnySheetActive();
    onClose();
    if (!sheetUp) {
      router.navigate('/scan');
      return;
    }
    let done = false;
    const go = () => {
      if (done) return;
      done = true;
      off();
      clearTimeout(timer);
      router.navigate('/scan');
    };
    const off = onSheetsIdle(go);
    const timer = setTimeout(go, PHOTO_SCAN_HANDOFF_MAX_MS);
  }

  function openScanner() {
    haptics.tap();
    setMoreOpen(false);
    if (!cameraDenied) setScannerOpen(true);
  }

  /**
   * Photograph a nutrition label and open the review form on what it says.
   * `barcode` is the code a barcode scan just missed, when the scan started
   * there: the food saved from the form is then found by the next scan of it.
   * Spends one of the day's photo scans (the server's guards, not this).
   */
  async function readLabel(barcode?: string) {
    setMoreOpen(false);
    setLabelNotice(null);
    setLabelCheck(false);
    const outcome = await scanLabel(locale, () => setLabelBusy(true));
    setLabelBusy(false);
    if (outcome.kind === 'cancelled') return;
    if (outcome.kind === 'denied') return setCameraDenied(true);
    if (outcome.kind === 'none') return setLabelNotice({ key: 'label.notRead' });
    if (outcome.kind === 'error') return setLabelNotice(outcome.message);
    setLabelCheck(outcome.facts.check === true);
    openBarcodeReview(labelEstimate(outcome.facts, t('label.fallbackName'), barcode));
  }

  function backToBrowse() {
    setVoiceSeed(undefined);
    setMode('browse');
  }

  // Mode switches happen in place, inside one Modal — move the screen reader
  // to the new mode's heading (`useA11yFocus`). Not for the blank form: its
  // Calories field takes focus itself, and two moves would fight.
  const modeTitleRef = useA11yFocus(mode, visible && !(mode === 'custom' && blankOpen && !editing));

  const formDirty =
    mode === 'custom' && formSig(label, calories, protein, carbs, fat, note) !== baseline;
  const dirty =
    formDirty || ((mode === 'recipe' || mode === 'recipeImport' || mode === 'meal') && subDirty);

  /**
   * Every dismissal the user did not aim at a button — backdrop tap, drag,
   * Android back — comes through here instead of closing outright.
   *
   * Android back steps back first: out of the search's portion picker, out of
   * a sub-mode to browse. And a close that would throw away typed content asks
   * before it does — one stray tap on the dimmed area cost a whole hand-typed
   * entry. Returns false when the sheet stays open (BottomSheet then settles
   * a drag back into place).
   */
  function askDiscard(then: () => void) {
    const name = label.trim();
    // The body names what goes (C2), and the way out says it keeps the work —
    // "Cancel" beside "Discard" left it unclear which of the two cancels what.
    confirm({
      title: t('entry.discardConfirm'),
      body: mode === 'custom' && name ? t('entry.discardBodyNamed', { label: name }) : t('entry.discardBody'),
      confirmText: t('entry.discard'),
      cancelText: t('entry.keepEditing'),
      destructive: true,
      onConfirm: then,
    });
  }

  /**
   * Every on-screen way back to browse — the form's chevron, the recipe and
   * meal-text Cancel — goes through the same dirty check Android back does.
   * The chevron used to drop a hand-typed entry silently while the hardware
   * key, one gesture over, asked first.
   */
  function stepBackToBrowse() {
    if (dirty) askDiscard(backToBrowse);
    else backToBrowse();
  }

  /** The header's Cancel (S25 r5 SHEET-1): the backdrop's close, asking first
   *  when there is typed work to lose. */
  function cancelSheet() {
    if (dirty) askDiscard(onClose);
    else onClose();
  }

  function requestClose(via: SheetCloseVia): boolean {
    if (via === 'back') {
      if (mode === 'browse' && searchBack.current?.()) return false;
      if (mode !== 'browse' && !editing) {
        stepBackToBrowse();
        return false;
      }
    }
    if (dirty) {
      askDiscard(onClose);
      return false;
    }
    onClose();
    return true;
  }

  /**
   * One ranked list, not four labelled sections.
   *
   * Browse used to stack Recent / My foods / Quick add / Suggested as four
   * peers, each with its own header, so nothing was ranked and the screen read
   * as a wall. The pattern every leading tracker converged on is a single
   * recency-ordered list with search pinned above it — and recency is the most
   * predictive signal for what someone is about to log.
   *
   * Recent and My foods are the same *intent* ("a food I have had before") and
   * differ only in provenance, so they merge, tagged. **Quick add stays a
   * separate pinned strip**: it is a genuinely different action — one tap, no
   * confirmation — and it is the same slot list the home-screen widget and the
   * Quick Settings tile fire, so demoting it would contradict surfaces already
   * shipped.
   *
   * `Suggested` starters still appear, but only when there is nothing else —
   * they are onboarding, not a competing section.
   */
  // Through a ref: `quickLog` is a fresh function every render, and as a memo
  // dependency it rebuilt the whole browse list on each one. The ref is the
  // same object every render, so listing it below re-runs nothing.
  const quickLogRef = useLatestRef(quickLog);
  const browseRows = useMemo(() => {
    type Row = {
      key: string;
      name: string;
      kcal: number;
      protein?: number;
      carbs?: number;
      fat?: number;
      tag?: string;
      /** A saved food's portion ("150 g"), for the context-menu preview. */
      serving?: string;
      onLog: () => void;
      /** "Edit before logging" — the same food on the review form, for the
       *  day it was a bigger bowl. */
      onEditFirst: () => void;
      onRemove?: () => void;
      /** What `onRemove` does, as its menu item says it. */
      removeLabel?: string;
    };
    // A recent that shares its name with a Quick add is not listed twice
    // (S25 r2 ADD-2): "Whey shake + banana 280 kcal" in Quick add over the
    // same name at 312 in Recent read as one food with two numbers. The
    // Quick add — the one the user saved on purpose — is the one shown.
    const quickNames = new Set(presets.map((p) => normalizeName(p.name)));
    // Built with `map`, not `push`: the compiler reads an object holding a
    // ref-reading closure, handed to `push`, as a ref read during render.
    const recentRows = recentEntries.filter((r) => !r.mealLabel || !quickNames.has(normalizeName(r.mealLabel))).map(
      (r): Row => ({
        key: `recent-${r.id}`,
        name: r.mealLabel ?? '',
        kcal: r.calories,
        protein: r.protein ?? undefined,
        carbs: r.carbs ?? undefined,
        fat: r.fat ?? undefined,
        // All four macros, not just kcal+protein. A recent row IS a DailyLog
        // and carries carbs and fat; dropping them here logged a row the user
        // believed was a copy of the original, under-reported the carb and fat
        // rings, and mirrored the same gap to Apple Health. The My Foods branch
        // below always passed all four — this one did not. Fixed 2026-09-22.
        // The weight travels with the copy, and "Edit first" opens with the
        // grams field when the original was weighed.
        onLog: () =>
          quickLogRef.current({
            calories: r.calories,
            protein: r.protein ?? undefined,
            carbs: r.carbs ?? undefined,
            fat: r.fat ?? undefined,
            mealLabel: r.mealLabel ?? undefined,
            grams: r.grams,
          }),
        onEditFirst: () =>
          prefill({
            calories: r.calories,
            protein: r.protein ?? undefined,
            carbs: r.carbs ?? undefined,
            fat: r.fat ?? undefined,
            mealLabel: r.mealLabel ?? undefined,
            serving: r.grams != null ? { grams: r.grams, source: 'manual' } : undefined,
          }),
        onRemove: r.mealLabel && onHideRecent ? () => onHideRecent(r.mealLabel as string) : undefined,
        removeLabel: t('entry.hideRecent'),
      }),
    );
    const foodRows = customFoods.map((f): Row => {
      const m = scaleCustomFood(f, 1);
      return {
        key: `customfood-${f.id}`,
        name: f.name,
        kcal: m.calories,
        protein: m.protein,
        carbs: m.carbs,
        fat: m.fat,
        tag: t('entry.myFoods'),
        serving: f.servingUnit === 'g' && f.servingSize ? t('unit.grams', { n: formatNumber(f.servingSize, locale) }) : undefined,
        onLog: () =>
          quickLogRef.current({
            calories: m.calories,
            protein: m.protein,
            carbs: m.carbs,
            fat: m.fat,
            mealLabel: f.name,
            // One serving of a food saved by weight IS that weight.
            grams: f.servingUnit === 'g' && f.servingSize ? f.servingSize : undefined,
          }),
        // On the form with its weight, when it was saved by weight, so the
        // grams field can say "I had 180 g, not 150".
        onEditFirst: () =>
          prefill({
            calories: m.calories,
            protein: m.protein,
            carbs: m.carbs,
            fat: m.fat,
            mealLabel: f.name,
            serving:
              f.servingUnit === 'g'
                ? { grams: f.servingSize, source: f.source, barcode: f.barcode, brand: f.brand, name: f.name }
                : undefined,
          }),
        removeLabel: t('entry.removeMyFood'),
        // Removing a saved food is destructive and one tap away in Manage mode,
        // so it goes through the confirm sheet (S18-6). Hiding a recent is not
        // — it is a list preference, and the food itself is still in the diary.
        onRemove:
          f.id && onDeleteCustomFood
            ? () =>
                confirm({
                  title: t('entry.foodDeleteConfirm'),
                  body: f.name,
                  confirmText: t('common.remove'),
                  destructive: true,
                  onConfirm: () => void onDeleteCustomFood(f.id as string),
                })
            : undefined,
      };
    });
    // Recency still leads, but My Foods keep their reserved rows (see
    // MY_FOODS_RESERVED); any of the cap recents leave unused goes to them too.
    const recentsShown = recentRows.slice(0, BROWSE_ROW_CAP - Math.min(foodRows.length, MY_FOODS_RESERVED));
    return [...recentsShown, ...foodRows.slice(0, BROWSE_ROW_CAP - recentsShown.length)];
  }, [recentEntries, presets, customFoods, onHideRecent, onDeleteCustomFood, prefill, t, locale, quickLogRef]);

  /**
   * The same foods, offered to SEARCH. Typing a saved food's name found
   * nothing before — search asked only the bundled database. My Foods come
   * first so a name that is both a saved food and a recent shows once, as the
   * saved food; a tap is the same one-tap log the browse row does.
   */
  // Through a ref so the memo below can key on the data alone and still log
  // with this render's onSave / onClose / date.
  const libraryItems = useMemo<LibraryItem[]>(() => {
    // `map`/`flatMap`, not `push` — see `browseRows`. Every food is in `seen`
    // before the first recent is checked, as in the loops this replaced.
    const seen = new Set<string>();
    const foods = customFoods.map((f): LibraryItem => {
      const m = scaleCustomFood(f, 1);
      seen.add(normalizeName(f.name));
      return {
        key: `customfood-${f.id ?? f.name}`,
        name: f.name,
        kcal: m.calories,
        protein: m.protein,
        tag: t('entry.myFoods'),
        onPick: () =>
          quickLogRef.current({ calories: m.calories, protein: m.protein, carbs: m.carbs, fat: m.fat, mealLabel: f.name }),
      };
    });
    const recents = recentEntries.flatMap((r): LibraryItem[] => {
      if (!r.mealLabel) return [];
      const k = normalizeName(r.mealLabel);
      if (seen.has(k)) return [];
      seen.add(k);
      return [{
        key: `recent-${r.id ?? r.mealLabel}`,
        name: r.mealLabel,
        kcal: r.calories,
        protein: r.protein ?? undefined,
        tag: t('entry.recent'),
        onPick: () =>
          quickLogRef.current({
            calories: r.calories,
            protein: r.protein ?? undefined,
            carbs: r.carbs ?? undefined,
            fat: r.fat ?? undefined,
            mealLabel: r.mealLabel ?? undefined,
          }),
      }];
    });
    return [...foods, ...recents];
  }, [customFoods, recentEntries, t, quickLogRef]);

  // The Quick add strip's rows, built here like `browseRows` and logging
  // through the same ref. Built inline in the JSX map, their closures over
  // `quickLog`/`prefill` read to the compiler as a ref read during render.
  const presetRows = useMemo(
    () =>
      presets.map((p) => {
        // The newest logged row under this name (S25 r4 ADD-2) is what the
        // chip shows AND logs (S25 r7 TL-7): "280 kcal (last 312) · 28 g prot…"
        // was two numbers, a cut-off protein, and neither matched the diary's
        // 312 kcal · 31 g. The amount you last ate is the one you mean.
        const latest = recentEntries.find((r) => r.mealLabel && normalizeName(r.mealLabel) === normalizeName(p.name));
        const entry = latest
          ? {
              calories: latest.calories,
              protein: latest.protein ?? undefined,
              carbs: latest.carbs ?? undefined,
              fat: latest.fat ?? undefined,
              mealLabel: p.name,
            }
          : { calories: p.calories, protein: p.protein, carbs: p.carbs, fat: p.fat, mealLabel: p.name };
        return {
          preset: p,
          entry,
          name: p.name,
          kcal: entry.calories,
          protein: entry.protein,
          carbs: entry.carbs,
          fat: entry.fat,
          tag: t('entry.quickAdd'),
          onLog: () => quickLogRef.current(entry),
          onEditFirst: () => prefill(entry),
          // At once, with Undo in the receipt (S25 r3 QA-1) — a confirm in
          // front of every × made clearing three presets six taps, and the
          // receipt is the better guard: it can be taken back. Undo writes the
          // preset back at its own id, so a widget slot still finds it.
          onRemove:
            p.id && onDeletePreset
              ? () => {
                  const id = p.id as string;
                  haptics.removed();
                  void Promise.resolve(onDeletePreset(id)).catch((e) => captureError(e, { where: 'entry.deletePreset' }));
                  showToast(t('entry.presetRemoved', { name: p.name }), {
                    action: onSavePreset
                      ? {
                          label: t('common.undo'),
                          onPress: () =>
                            void Promise.resolve(
                              onSavePreset(
                                buildMealPreset({ name: p.name, calories: p.calories, protein: p.protein, carbs: p.carbs, fat: p.fat }),
                                id,
                              ),
                            ).catch((e) => captureError(e, { where: 'entry.undoDeletePreset' })),
                        }
                      : undefined,
                    testID: 'toast-preset-removed',
                  });
                }
              : undefined,
          removeLabel: t('entry.removePreset'),
        };
      }),
    [presets, recentEntries, onDeletePreset, onSavePreset, prefill, t, quickLogRef],
  );

  /**
   * A food's other commands, beyond the one-tap log: "Edit before logging"
   * and its removal. iOS gets them in the system context menu (long-press,
   * the gesture Today's diary rows use), over a preview of the food; every
   * platform gets them as screen-reader actions. On Android a browse row
   * carries a ⋯ that opens the same list as the platform's anchored menu
   * (`MenuButton`, re-score gap 8) — long-press alone went straight to the
   * edit, a command nothing on screen showed; it still does, as a shortcut.
   * Manage mode stays as the visible way to remove.
   */
  function foodCommands(f: {
    name: string;
    kcal?: number;
    protein?: number;
    carbs?: number;
    fat?: number;
    tag?: string;
    serving?: string;
    onLog: () => void;
    onEditFirst: () => void;
    onRemove?: () => void;
    removeLabel?: string;
  }) {
    const menu: ContextMenuAction[] = [
      { key: 'log', title: t('entry.add'), icon: 'plus.circle', onPress: f.onLog },
      { key: 'edit', title: t('entry.editFirst'), icon: 'pencil', onPress: f.onEditFirst },
      ...(f.onRemove && f.removeLabel
        ? [{ key: 'remove', title: f.removeLabel, icon: 'trash', destructive: true, onPress: f.onRemove }]
        : []),
    ];
    const a11y = {
      accessibilityActions: [
        { name: 'editFirst', label: t('entry.editFirst') },
        ...(f.onRemove && f.removeLabel ? [{ name: 'remove', label: f.removeLabel }] : []),
      ],
      onAccessibilityAction: (e: AccessibilityActionEvent) => {
        if (e.nativeEvent.actionName === 'editFirst') f.onEditFirst();
        else if (e.nativeEvent.actionName === 'remove') f.onRemove?.();
      },
    };
    const onLongPress = CONTEXT_MENUS
      ? undefined
      : () => {
          haptics.tap();
          f.onEditFirst();
        };
    const nativeMenu: MenuButtonAction[] = menu.map((a) => ({
      key: a.key,
      title: a.title,
      sfSymbol: a.icon,
      destructive: a.destructive,
      onPress: a.onPress ?? (() => {}),
    }));
    // The preview: the row opened up — every macro, which the row has no room
    // for. Tapping it is "Edit before logging", the menu's own next step.
    const preview =
      f.kcal != null ? (
        <FoodPreview
          name={f.name}
          kcal={f.kcal}
          protein={f.protein}
          carbs={f.carbs}
          fat={f.fat}
          caption={[f.tag, f.serving].filter(Boolean).join(' · ') || undefined}
        />
      ) : undefined;
    const previewSize = {
      width: PREVIEW_WIDTH,
      // A two-line name grows the card by its line (S25 r5 MENU-1).
      height: Math.round((176 + (f.name.length > 22 ? 28 : 0)) * Math.min(Math.max(fontScale, 1), PREVIEW_MAX_SCALE)),
    };
    return { menu, nativeMenu, a11y, onLongPress, preview, previewSize };
  }

  const browseEmpty = (
    <View style={styles.browse}>
      {/* Quick add — pinned, one tap, no confirmation. */}
      {presets.length > 0 ? (
        <View style={styles.group}>
          <View style={styles.groupHead}>
            <Text style={styles.groupLabel} accessibilityRole="header" maxFontSizeMultiplier={2.2}>{t('entry.quickAdd')}</Text>
            {onDeletePreset ? (
              <TouchableOpacity
                onPress={() => {
                  haptics.selection();
                  setManageQuick((m) => !m);
                }}
                style={styles.manageBtn}
                hitSlop={{ left: 12, right: 12 }}
                accessibilityRole="button"
                // Named for its section (B6): two buttons both called "Manage".
                accessibilityLabel={manageQuick ? t('entry.manageQuickAddDone') : t('entry.manageQuickAdd')}
                accessibilityState={{ selected: manageQuick }}
                testID="manage-quick-add"
              >
                <Text style={[styles.manageText, manageQuick && styles.manageOn]} maxFontSizeMultiplier={2.2}>
                  {manageQuick ? t('common.done') : t('common.edit')}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
          <View style={styles.presetStrip}>
            {presetRows.map((row) => {
              const p = row.preset;
              const cmd = foodCommands(row);
              return (
                <ContextMenu
                  key={p.id}
                  title={p.name}
                  actions={cmd.menu}
                  preview={cmd.preview}
                  previewSize={cmd.previewSize}
                  onPreviewPress={row.onEditFirst}
                >
                  <Tappable
                    // One layout for every chip (UX r3 ignia-s-add-empty-U-HIER-2-1):
                    // the name over its numbers. Wrapping left some chips
                    // inline and others stacked, by length, not by meaning.
                    style={[styles.presetChip, manageQuick ? stackedRows && styles.presetChipWrap : styles.presetChipStacked]}
                    testID={`preset-${p.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={
                      manageQuick
                        ? `${t('common.remove')}: ${p.name}`
                        : [
                            p.name,
                            t('entry.caloriesA11y', { n: formatNumber(Math.round(row.entry.calories), locale) }),
                            row.entry.protein != null
                              ? spokenGrams(t, 'protein', formatNumber(Math.round(row.entry.protein), locale))
                              : null,
                          ]
                            .filter(Boolean)
                            .join(', ')
                    }
                    {...(manageQuick ? null : cmd.a11y)}
                    onLongPress={manageQuick ? undefined : cmd.onLongPress}
                    onPress={() => (manageQuick ? row.onRemove?.() : row.onLog())}
                  >
                    {/* Whole at large text (S25 AX-4). While managing it is ONE
                        line again with the × fixed at the end (S25 r4 QA-2): a
                        wrapped chip dropped its × onto a second line. Two
                        presets that begin alike are told apart by their
                        numbers, which stay. */}
                    <Text
                      style={[styles.presetName, manageQuick && styles.presetNameManage, (stackedRows || !manageQuick) && styles.presetNameFree]}
                      // Two lines while managing (S25 r5 QA-1): the name is all
                      // the chip says then, and it must be whole to remove the
                      // right one.
                      numberOfLines={stackedRows ? undefined : 2}
                      maxFontSizeMultiplier={2.2}
                    >
                      {p.name}
                    </Text>
                    {/* Protein beside kcal: this app tracks the two together, and a
                        chip that showed one left the user guessing the other.
                        HIDDEN while managing (S25 r5 QA-1): beside the × they cut
                        both the name ("Chicken + rice (meal pr…") and themselves
                        ("28 g prot…"); removing is chosen by name. */}
                    {manageQuick ? null : (
                      // Never cut (UX r2 ignia-s-add-M-TRUNC-1-1): "55 g prote…"
                      // on Android. They sit whole on their own line under
                      // the name (r3: on every chip, not only the long ones).
                      <Text style={styles.presetKcal} maxFontSizeMultiplier={2.2} testID={`preset-${p.id}-macros`}>
                        {`${formatNumber(Math.round(row.entry.calories), locale)} ${t('today.kcal')}`}
                        {row.entry.protein != null
                          ? ` · ${t('entry.proteinAmount', { n: formatNumber(Math.round(row.entry.protein), locale) })}`
                          : ''}
                      </Text>
                    )}
                    {/* The × drawn as a button (S25 r3 QA-1: a ~12 pt glyph).
                        The whole chip is the target — at least 44 pt tall —
                        and this is what says so. */}
                    {manageQuick ? (
                      <View style={styles.presetX}>
                        <Ionicons name="close" size={font.body} color={colors.ink} />
                      </View>
                    ) : null}
                  </Tappable>
                </ContextMenu>
              );
            })}
          </View>
          {/* What × takes away, and that it can be taken back (S25 r6 TL-18):
              the shortcut only — the diary and My Foods keep the food. */}
          {manageQuick ? (
            <Text style={styles.manageNote} maxFontSizeMultiplier={2.2} testID="quick-manage-note">
              {t('entry.manageQuickNote')}
            </Text>
          ) : null}
        </View>
      ) : null}

      {/* Everything you have logged or saved, most recent first. */}
      {browseRows.length > 0 ? (
        <View style={styles.group}>
          <View style={styles.groupHead}>
            <Text style={styles.groupLabel} accessibilityRole="header" maxFontSizeMultiplier={2.2}>{t('entry.recent')}</Text>
            {onHideRecent || onDeleteCustomFood ? (
              <TouchableOpacity
                onPress={() => {
                  haptics.selection();
                  setManageRecent((m) => !m);
                }}
                style={styles.manageBtn}
                hitSlop={{ left: 12, right: 12 }}
                accessibilityRole="button"
                accessibilityLabel={manageRecent ? t('entry.manageRecentsDone') : t('entry.manageRecents')}
                accessibilityState={{ selected: manageRecent }}
                testID="manage-recents"
              >
                {/* "Edit", not a second "Manage" (S25 r3 ADD-3): two
                    identical labels on one screen for two different lists. */}
                <Text style={[styles.manageText, manageRecent && styles.manageOn]} maxFontSizeMultiplier={2.2}>
                  {manageRecent ? t('common.done') : t('common.edit')}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
          {browseRows.map((row) => {
            const cmd = foodCommands(row);
            // A row with nothing to remove (an unnamed recent: hiding is by
            // name) is inert while managing, and looks it — it used to keep its
            // normal look and swallow the tap.
            const inert = manageRecent && !row.onRemove;
            // Android's ⋯ (see `foodCommands`); not while managing, where the
            // row itself is the remove button.
            const withMore = !CONTEXT_MENUS && hasNativeMenuButton && !manageRecent;
            const body = (
            <Tappable
              style={withMore ? [styles.rowInner, stackedRows && styles.rowStacked] : [styles.row, stackedRows && styles.rowStacked, inert && styles.rowInert]}
              testID={row.key}
              accessibilityRole="button"
              disabled={inert}
              accessibilityState={{ disabled: inert }}
              accessibilityLabel={
                manageRecent && row.onRemove
                  ? `${t('common.remove')}: ${row.name}`
                  : // A bare "101" was all the number said; name the unit —
                    // as a word, since "kcal" is read letter by letter (A5).
                    [
                      row.name,
                      row.tag,
                      t('entry.caloriesA11y', { n: formatNumber(row.kcal, locale) }),
                      row.protein != null ? spokenGrams(t, 'protein', formatNumber(row.protein, locale)) : null,
                    ]
                      .filter(Boolean)
                      .join(', ')
              }
              {...(manageRecent ? null : cmd.a11y)}
              onLongPress={manageRecent ? undefined : cmd.onLongPress}
              onPress={() => (manageRecent ? row.onRemove?.() : row.onLog())}
            >
              {/* Whole, over its numbers, once the text is large (S25 AX-4):
                  two lines beside the numbers column still cut names off at
                  AX sizes. Up to two lines at standard sizes (UX r3
                  ignia-s-add-empty-M-TRUNC-1-1): beside es-PR/pt-BR's wider
                  "g de proteína" column one line cut "Greek yogurt, berries, gr…". */}
              <Text style={[styles.rowName, stackedRows && styles.rowNameStacked]} numberOfLines={stackedRows ? undefined : 2} maxFontSizeMultiplier={2.2}>
                {row.name}
              </Text>
              {row.tag ? <Text style={styles.rowTag} maxFontSizeMultiplier={2.2}>{row.tag}</Text> : null}
              {manageRecent && row.onRemove ? (
                <Ionicons name="close" size={font.body} color={colors.danger} />
              ) : (
                <View style={[styles.rowNums, stackedRows && styles.rowNumsStacked]}>
                  {/* The unit beside the number (V3): "101" alone was a count
                      of nothing in particular. */}
                  <Text style={styles.rowKcal} maxFontSizeMultiplier={2.2}>
                    {formatNumber(row.kcal, locale)} <Text style={styles.rowUnit}>{t('today.kcal')}</Text>
                  </Text>
                  {row.protein != null ? (
                    <Text style={styles.rowProtein} maxFontSizeMultiplier={2.2}>
                      {t('entry.proteinAmount', { n: formatNumber(row.protein, locale) })}
                    </Text>
                  ) : null}
                </View>
              )}
            </Tappable>
            );
            if (withMore) {
              return (
                <View key={row.key} style={styles.rowCard}>
                  {body}
                  <MenuButton
                    style={styles.rowMore}
                    title={row.name}
                    actions={cmd.nativeMenu}
                    accessibilityLabel={t('entry.foodMenuA11y', { name: row.name })}
                    testID={`${row.key}-more`}
                    iconSize={20}
                    iconColor={colors.muted}
                    onFallbackPress={row.onEditFirst}
                  />
                </View>
              );
            }
            return (
            <ContextMenu
              key={row.key}
              title={row.name}
              actions={cmd.menu}
              preview={cmd.preview}
              previewSize={cmd.previewSize}
              onPreviewPress={row.onEditFirst}
            >
              {body}
            </ContextMenu>
            );
          })}
        </View>
      ) : null}

      {browseRows.length === 0 && presets.length === 0 ? (
        <View style={styles.group}>
          <Text style={styles.groupLabel} accessibilityRole="header" maxFontSizeMultiplier={2.2}>{t('entry.suggested')}</Text>
          <View style={styles.starterWrap}>
            {starterFoods(locale).map((f) => (
              <Tappable
                key={f.label}
                style={styles.starterChip}
                testID={`starter-${f.label}`}
                accessibilityRole="button"
                accessibilityLabel={`${f.label}, ${t('entry.caloriesA11y', { n: formatNumber(f.calories, locale) })}`}
                onPress={() => prefill({ calories: f.calories, protein: f.protein, mealLabel: f.label })}
              >
                <Text style={styles.starterLabel} numberOfLines={1} maxFontSizeMultiplier={2.2}>{f.label}</Text>
                <Text style={styles.starterKcal} maxFontSizeMultiplier={2.2}>
                  {formatNumber(f.calories, locale)} {t('today.kcal')}
                </Text>
              </Tappable>
            ))}
          </View>
        </View>
      ) : null}

    </View>
  );

  const moreIcon = (sf: Parameters<typeof Glyph>[0]['sf'], ion: Parameters<typeof Glyph>[0]['ion']) => (
    <Glyph sf={sf} ion={ion} size={20} color={colors.ink} />
  );

  const headerIcons = (
    <>
    <View style={styles.iconRow}>
      {/* The pencil, as on the log dial (owner's pick, S25 r20 DIAL-1): one
          glyph for Write it in at both entry points. It was a plus here
          because testers read a pencil as "edit something that exists"; the
          label "Write it in" beside it carries that this one starts blank.
          `testID` is unchanged on purpose — four Maestro flows and a unit test
          drive this button by it. */}
      <TouchableOpacity
        style={styles.primaryBtn}
        onPress={() => openCustomBlank()}
        accessibilityRole="button"
        accessibilityLabel={t('entry.writeItYourself')}
        testID="open-manual"
      >
        <Glyph sf="square.and.pencil" ion="create-outline" size={20} color={colors.ink} />
        <Text style={styles.primaryBtnText} maxFontSizeMultiplier={2.2}>{t('entry.writeItYourself')}</Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={styles.primaryBtn}
        onPress={() => { haptics.tap(); setMoreOpen((v) => !v); }}
        accessibilityRole="button"
        accessibilityLabel={t('entry.moreWays')}
        accessibilityState={{ expanded: moreOpen }}
        testID="open-more"
      >
        <Glyph sf={moreOpen ? 'chevron.up' : 'ellipsis'} ion={moreOpen ? 'chevron-up' : 'ellipsis-horizontal'} size={18} color={colors.ink} />
        <Text style={styles.primaryBtnText} maxFontSizeMultiplier={2.2}>{t('entry.moreWays')}</Text>
      </TouchableOpacity>
    </View>
    {moreOpen ? (
      <>
      <View style={styles.moreList} testID="entry-more-list">
        {/* Scan meal and Scan a barcode are NOT here (S25 r2 ADD-3): both are
            the camera and barcode icons in the search field right above, and
            listing them twice made five doors look like seven. The field's
            icons are the visible door S18-18 asked for. */}
        <Tappable style={styles.moreRow} onPress={() => { haptics.tap(); setMoreOpen(false); setMode('meal'); }} accessibilityRole="button" testID="open-mealtext">
          {moreIcon('text.bubble', 'chatbubble-ellipses-outline')}
          <Text style={styles.moreRowText} maxFontSizeMultiplier={2.2}>{t('entry.describeMeal')}</Text>
        </Tappable>
        {/* A packaged food the barcode database does not have: photograph its
            label and have it read. Behind the photo scan's switch and its
            daily scans (`lib/labelScan.ts`). */}
        {FEATURES.photoScan && Platform.OS !== 'web' ? (
          <Tappable
            style={styles.moreRow}
            onPress={() => {
              haptics.tap();
              void readLabel();
            }}
            accessibilityRole="button"
            testID="open-label"
          >
            {moreIcon('doc.text.viewfinder', 'document-text-outline')}
            <Text style={styles.moreRowText} maxFontSizeMultiplier={2.2}>{t('label.scan')}</Text>
          </Tappable>
        ) : null}
        <Tappable style={styles.moreRow} onPress={() => { haptics.tap(); setMoreOpen(false); setMode('recipe'); }} accessibilityRole="button" testID="open-recipe">
          {moreIcon('list.bullet.clipboard', 'calculator-outline')}
          <Text style={styles.moreRowText} maxFontSizeMultiplier={2.2}>{t('entry.recipeBuilder')}</Text>
        </Tappable>
        {Platform.OS !== 'web' ? (
          <Tappable style={styles.moreRow} onPress={() => { haptics.tap(); setMoreOpen(false); setMode('recipeImport'); }} accessibilityRole="button" testID="open-recipe-import">
            {moreIcon('link', 'link-outline')}
            <Text style={styles.moreRowText} maxFontSizeMultiplier={2.2}>{t('entry.importRecipe')}</Text>
          </Tappable>
        ) : null}
      </View>
        {/* Keep open lives here, not in the header (S25 r12 ADD-3): the header
            row put eleven controls above the first food. A labelled switch
            with what it does under it (S25 r11 ADD-1); one target, the switch
            is drawn, not a second control. BELOW the list, out of its card
            (S25 r22 MORE-2): a setting sat in a list of actions. */}
        <TouchableOpacity
          style={[styles.moreRow, styles.keepOpenRow]}
          onPress={toggleKeepOpen}
          accessibilityRole="switch"
          accessibilityLabel={t('entry.keepOpen')}
          accessibilityHint={t('entry.keepOpenHint')}
          accessibilityState={{ checked: keepOpen }}
          testID="entry-keep-open"
        >
          {moreIcon('square.stack', 'albums-outline')}
          <View style={styles.keepOpenBody}>
            <Text style={styles.moreRowText} maxFontSizeMultiplier={2.2}>{t('entry.keepOpenShort')}</Text>
            <Text style={styles.keepOpenHint} maxFontSizeMultiplier={1.6}>{t('entry.keepOpenHint')}</Text>
          </View>
          <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            <Switch value={keepOpen} trackColor={{ true: colors.teal }} testID="entry-keep-open-switch" />
          </View>
        </TouchableOpacity>
      </>
    ) : null}
    {labelBusy ? (
      <Text style={styles.camDeniedText} accessibilityLiveRegion="polite" testID="label-reading">{t('label.reading')}</Text>
    ) : null}
    {labelNotice && !labelBusy ? (
      <Text style={styles.camDeniedText} accessibilityRole="alert" accessibilityLiveRegion="polite" testID="label-notice">
        {t(labelNotice.key, labelNotice.params)}
      </Text>
    ) : null}
    {cameraDenied ? (
      <View style={styles.camDenied}>
        <Text style={styles.camDeniedText}>{t('barcode.permNeeded')}</Text>
        <TouchableOpacity onPress={() => Linking.openSettings()} style={styles.camDeniedBtn} accessibilityRole="button" testID="barcode-perm-settings">
          <Text style={styles.camDeniedLink}>{t('barcode.openSettings')}</Text>
        </TouchableOpacity>
      </View>
    ) : null}
    </>
  );

  /**
   * A scanned product. One the user saved to My Foods under this barcode is
   * logged straight away (+ → barcode → done, two taps): it is their own
   * number, already reviewed once, and the receipt carries Edit and Undo for
   * the time it is not right. Anything else lands on the review form.
   */
  function onBarcodePick(est: BarcodeEstimate) {
    setScannerOpen(false);
    const code = est.serving?.barcode;
    if (code && customFoods.some((f) => f.barcode === code)) {
      // Logged now; the sheet's own close waits for the scanner to leave
      // (SCANNER_EXIT_MS) — on iOS both dismissing in one tick can strand one.
      quickLog(
        {
          calories: Math.round(est.calories),
          protein: est.protein != null ? round1(est.protein) : undefined,
          carbs: est.carbs != null ? round1(est.carbs) : undefined,
          fat: est.fat != null ? round1(est.fat) : undefined,
          mealLabel: est.mealLabel,
        },
        Platform.OS === 'ios' ? SCANNER_EXIT_MS : 0,
      );
      return;
    }
    openBarcodeReview(est);
  }

  // The form's title says which of its two jobs it is doing (C2): typing an
  // entry from nothing, or checking a pick. Both used to say "Add food", the
  // same as the search view behind it.
  const formTitle = editing
    ? t('entry.editTitle')
    : blankOpen
      ? t('entry.writeItYourself')
      : t('entry.reviewTitle');
  // "calories" and "grams" as words (A5); "Add" first, as drawn.
  const saveA11yLabel =
    !editing && canSave && calNum != null && calNum > 0
      ? [
          t('entry.add'),
          t('entry.caloriesA11y', { n: formatNumber(calNum, locale) }),
          proteinNum != null && proteinNum > 0 ? spokenGrams(t, 'protein', formatNumber(proteinNum, locale)) : null,
        ].filter(Boolean).join(', ')
      : undefined;
  const stackMacros = fontScale > STACK_FONT_SCALE;
  const macroRangeLines = macrosTooHigh.map(([k]) =>
    t('entry.macroTooHigh', {
      macro: t(k === 'protein' ? 'history.protein' : k === 'carbs' ? 'today.carbs' : 'today.fat'),
      max: formatNumber(LOG_MACRO_LIMIT - 1, locale),
    }),
  );

  // The Date row's three parts, laid out in a row or, at large text, the day
  // over its arrows (below, UX r4 ignia-s-entry-edit-02-P-MOB-A11-2).
  // The portion row's boxes (S25 r6 TL-10), with the day arrows ‹ › that Log
  // weight's day uses (S25 r12 ROW-2): − / + read as an amount, not a day.
  const dateIsToday = isSameDay(entryDate, new Date());
  // "× 452 kcal": what the servings count multiplies (S25 r6 TL-10).
  const portionKcal = num(portionNow?.base.cal ?? calories);
  const portionOfKcal = portionKcal != null ? `× ${withUnit(formatNumber(portionKcal, locale), t('today.kcal'))}` : '×';
  const datePrev = (
    <TouchableOpacity style={styles.dateStep} onPress={() => shiftEntryDate(-1)} accessibilityRole="button" accessibilityLabel={t('entry.datePrevA11y')} testID="entry-date-prev">
      <Ionicons name="chevron-back" size={DAY_STEP_ICON} color={colors.ink} />
    </TouchableOpacity>
  );
  // The system date picker where the binary has one (re-score gap 10) — a day
  // last week is one pick, not seven taps — with ±1 either side for the common
  // yesterday, as the weigh-in day does.
  const dateDay = hasNativeDateField ? (
    <NativeDateField
      mode="date"
      value={entryDate}
      onChange={applyEntryDay}
      // Never below the value shown (S25 r5 EDIT-2): a cap under it makes the
      // picker DRAW the cap.
      maximumDate={new Date(Math.max(Date.now(), entryDate.getTime()))}
      accessibilityLabel={t('entry.date')}
      testID="entry-date-native"
      style={stackMacros ? undefined : styles.dateNative}
    />
  ) : (
    <Text style={styles.dateLabel} testID="entry-date" maxFontSizeMultiplier={2.2}>
      {formatDate(entryDate, locale, { weekday: 'short', month: 'short', day: 'numeric' })}
    </Text>
  );
  // Faint as a whole on today, as Log weight's › is (S25 r20 EDIT-1): a faint
  // glyph in a full-strength box looked as live as ‹.
  const dateNext = (
    <TouchableOpacity
      style={[styles.dateStep, dateIsToday && styles.portionStepOff]}
      onPress={() => shiftEntryDate(1)}
      disabled={dateIsToday}
      accessibilityRole="button"
      accessibilityLabel={t('entry.dateNextA11y')}
      accessibilityState={{ disabled: dateIsToday }}
      testID="entry-date-next"
    >
      <Ionicons name="chevron-forward" size={DAY_STEP_ICON} color={dateIsToday ? colors.faint : colors.ink} />
    </TouchableOpacity>
  );

  return (
    <BottomSheet
      native
      // Full height from the first frame (re-score bug 1). The search field
      // takes focus as the sheet opens, and at the default 0.6 detent the
      // keyboard left about 100pt of sheet above it — the title and the field,
      // with the browse list and the live results underneath the keyboard. A
      // full-height iOS 26 sheet is also opaque, so the small muted labels are
      // read against `paper`, not against whatever the glass shows through.
      detents={[1]}
      guarded={dirty}
      // Android back steps out of a sub-screen (the form, a recipe, the
      // search's portion picker) before it closes the sheet — the behaviour
      // the JS sheet always had.
      backSteps={mode !== 'browse' || searchCanStep}
      visible={visible}
      onClose={onClose}
      onRequestClose={requestClose}
      backdropTestID="entry-backdrop"
      // The JS sheet (Android, and anywhere the native one is not used): in
      // dark mode `paper` over the 0.6 black scrim measured 1.05:1, so the
      // panel's edge was a guess. `card` plus a hairline gives it one (V1).
      contentStyle={scheme === 'dark' ? styles.sheetDark : undefined}
    >
            {/* UX_AUDIT F4: this sheet had no title at all. Every other mode
                below announces itself ("Write it in", "Edit entry"); the one
                most people land on opened with a bare search field and left
                them to infer what they were looking at. */}
            {mode === 'browse' ? (
              <>
              {/* Which meal a one-tap add files into, in the title (S25 r2
                  ADD-5): the slot the sheet was opened for, else the one the
                  clock gives — exactly what the write will use. No extra row. */}
              {/* A visible way out, top left (S25 r5 SHEET-1), as every sheet
                  now has: the grabber alone was the only one, and it says
                  nothing to someone who does not know to drag it. Keep open
                  shares its row, so the title keeps the full width. The one
                  sheet header (S25 r7 TL-8), its title on its own line. */}
              <View style={styles.browseHead}>
                <SheetHeader
                  title={dayLabel ? t('entry.browseTitleOn', { day: dayLabel }) : t('entry.browseTitle')}
                  titleAccessory={<MealSlotMenu value={mealType ?? slotForTime(entryDate)} onChange={pickSlot} />}
                  titleRef={modeTitleRef}
                  titleTestID="entry-browse-title"
                  leading={{ label: t('common.cancel'), onPress: cancelSheet, testID: 'entry-cancel' }}
                />
              </View>
              <FoodSearch
                unitSystem={unitSystem}
                seedQuery={searchSeed}
                // A getter, read once at FoodSearch's mount: a ref read here
                // would be during render, and the compiler skips the sheet.
                initial={() => searchSnap.current}
                onSnapshot={(snap) => {
                  searchSnap.current = snap;
                  // Typing is the answer to "which way?": More ways folds
                  // away so the results own the space above the keyboard.
                  // Open, its five rows sat over the list and left ONE result
                  // visible (S21, simulator). A no-op when it is closed.
                  if (snap.query.trim() !== '') setMoreOpen(false);
                }}
                resetSignal={searchReset}
                backHandlerRef={searchBack}
                onBackStepChange={setSearchCanStep}
                libraryItems={libraryItems}
                // The keyboard comes up with the sheet (U2): typing a food is
                // what most opens are for, and a tap into the field first was
                // a tap spent on nothing. Never over an edit or a carried-in
                // draft — those open on the form, not here. Not while Quick
                // add has meals, on either platform (UX r2/r3
                // ignia-walk-quickadd-U-WALK-2-1): the keyboard covered the
                // list after the 3rd chip (only the 1st at AX5), so a meal
                // saved 4th was out of reach; the field is one tap away.
                autoFocus={visible && !editing && presets.length === 0}
                focusSignal={searchFocus}
                onQuickLog={(est) =>
                  quickLog({ calories: est.calories, protein: est.protein, carbs: est.carbs, fat: est.fat, mealLabel: est.mealLabel })
                }
                onQuickAdd={(q) => quickLog({ calories: q.calories, protein: q.protein, carbs: q.carbs, fat: q.fat })}
                // Gone once the camera is denied for good: the notice under the
                // buttons explains why, and a door that opens onto nothing is worse.
                onScanBarcode={Platform.OS !== 'web' && !cameraDenied ? openScanner : undefined}
                // Not gated on `cameraDenied`: that is the barcode scanner's
                // permission verdict, and the scan screen asks for itself.
                onScanMeal={photoScanDoor ? openPhotoScan : undefined}
                micMessage={
                  micFailed ? (
                    <Text style={styles.micFailed} testID="mic-failed">
                      {t('voice.failed')}
                    </Text>
                  ) : null
                }
                micSlot={
                  <MicButton
                    onFailedChange={setMicFailed}
                    onSearch={(text) => setSearchSeed(text)}
                    onMeal={(text) => { setVoiceSeed(text); setMode('meal'); }}
                  />
                }
                headerRight={headerIcons}
                emptyContent={browseEmpty}
                onPick={(est) => prefill(est)}
                onCreateFromQuery={(q) => openCustomBlank(q)}
              />
              {keepOpen && added.n > 0 ? (
                // The running tally of this visit (multi-add), pinned under
                // the list, with the way out. Each add still gets its own
                // receipt and Undo; this is the total the receipts do not sum.
                <Animated.View style={[styles.addedBar, addedPulse]} testID="entry-added-bar">
                  <View
                    style={styles.addedMain}
                    accessible
                    accessibilityLabel={t('entry.addedBarA11y', {
                      n: formatNumber(added.n, locale),
                      kcal: formatNumber(Math.round(added.kcal), locale),
                    })}
                  >
                    <Text style={styles.addedCount} maxFontSizeMultiplier={1.6} testID="entry-added-count">
                      {t('entry.addedCount', { n: formatNumber(added.n, locale) })}
                    </Text>
                    <View style={styles.addedKcalRow}>
                      <CountUpText value={Math.round(added.kcal)} style={styles.addedKcal} testID="entry-added-kcal" />
                      <Text style={styles.addedUnit} maxFontSizeMultiplier={1.6}> {t('today.kcal')}</Text>
                    </View>
                  </View>
                  <TouchableOpacity
                    style={styles.addedDone}
                    onPress={finishAdding}
                    accessibilityRole="button"
                    testID="entry-added-done"
                  >
                    <Text style={styles.addedDoneText} maxFontSizeMultiplier={1.6}>{t('common.done')}</Text>
                  </TouchableOpacity>
                </Animated.View>
              ) : null}
              </>
            ) : mode === 'recipe' ? (
              <RecipeBuilder onCancel={stepBackToBrowse} onClose={cancelSheet} onApply={(est) => prefill(est)} onDirtyChange={setSubDirty} />
            ) : mode === 'recipeImport' ? (
              <RecipeImport onCancel={stepBackToBrowse} onClose={cancelSheet} onApply={(est) => prefill(est)} onDirtyChange={setSubDirty} />
            ) : mode === 'meal' ? (
              <MealText
                forDate={forDate}
                seedText={voiceSeed}
                onDirtyChange={setSubDirty}
                onCancel={stepBackToBrowse}
                onClose={cancelSheet}
                onAddMany={async (entries) => {
                  // Closes at dispatch, like the form's Add (see `save`); a
                  // failure is a toast.
                  const write = (async () => {
                    if (onSaveMany) await onSaveMany(entries);
                    else for (const entry of entries) await onSave(entry);
                  })();
                  void write.catch((e) =>
                    reportLateFailure({ calories: entries.reduce((sum, x) => sum + x.calories, 0) }, e, 'entry.addManyLate'),
                  );
                  afterAdd(entries);
                }}
              />
            ) : (
              <View style={styles.customWrap}>
                {/* The add sheet's one sub-screen header (S25 ADD-5): ‹ back to
                    the search the user came from, which is kept, then the
                    title. No back while editing an entry — there is nowhere to
                    go back to. */}
                <View style={styles.customHead}>
                  <SubSheetHeader
                    title={formTitle}
                    titleRef={modeTitleRef}
                    onBack={editing ? undefined : stepBackToBrowse}
                    onClose={cancelSheet}
                    backTestID="custom-back"
                    closeTestID="entry-cancel"
                    // Add (Save on an edit) in the header, faint until the
                    // form can log, as Log weight / Add measurement save. One
                    // place for every entry form (S25 r17 SHEET-1, r18
                    // SHEET-2): Check and add and Edit used a pinned bar.
                    confirm={{
                      label: editing ? t('common.save') : t('entry.add'),
                      onPress: save,
                      disabled: !canSave,
                      // A tap on the faint button shows what is missing (and
                      // puts the cursor in Calories when that is it), instead
                      // of nothing. Out of range is already red at its field.
                      onDisabledPress: outOfRange
                        ? undefined
                        : () => {
                            setAddAsked(true);
                            haptics.warning();
                            if (needKcal) calRef.current?.focus();
                            if (saveBlocker) announce(saveBlocker);
                          },
                      accessibilityLabel: saveA11yLabel,
                      accessibilityHint: saveBlocker ?? undefined,
                      testID: 'entry-save',
                    }}
                    testID="entry-form-head"
                  />
                </View>
                {/* Scrolls so the fields can never push the header's Add /
                    Save out of the sheet when the keyboard is up (S25 r7
                    TL-1, r18 SHEET-2). `revealField` keeps the
                    focused field in view; KeyboardAwareScrollView was weighed
                    for it (F3) and left out, because it pads for the keyboard
                    itself and the native sheet's container already does — two
                    paddings for one keyboard. */}
                <View style={[styles.formEdge, formScrolled && styles.formEdgeOn]} testID="entry-form-edge" />
                <ScrollView
                  nestedScrollEnabled
                  ref={formScrollRef}
                  style={styles.formScroll}
                  contentContainerStyle={[styles.form, { paddingBottom: formFit.paddingBottom }]}
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator={false}
                  // A form that fits does not move at all (S25 r6 TL-1): iOS
                  // bounced it under the header on any drag.
                  alwaysBounceVertical={false}
                  overScrollMode="never"
                  testID="entry-form-scroll"
                  // Every resting place is a row's top (S25 r5 EDIT-1, r7 TL-1):
                  // 0, the macro row, the row after it, then free. `useFormFit`
                  // pads the content so the END of the scroll is one of those
                  // too — a fling used to clamp at 15pt and leave the Protein /
                  // Carbs / Fat captions cut. A focus's own `scrollTo` is not
                  // a drag and not snapped.
                  {...(formFit.snaps ? { snapToOffsets: formFit.snaps, snapToEnd: false } : null)}
                  scrollEventThrottle={32}
                  onScroll={(e) => {
                    formScroll.current.y = e.nativeEvent.contentOffset.y;
                    const scrolled = e.nativeEvent.contentOffset.y > 1;
                    // A scroll nobody dragged while the blank form holds its
                    // top goes straight back (S25 r19 WRITE-2): opened from
                    // Add food the keyboard is already up, so no
                    // keyboardDidShow re-pins it, and the system's scroll to
                    // the newly focused Calories left Name and Calories under
                    // the header. A drag clears the pin first.
                    if (scrolled && pinTop.current) {
                      keepTop();
                      return;
                    }
                    setFormScrolled((v) => (v === scrolled ? v : scrolled));
                  }}
                  onScrollBeginDrag={() => {
                    pinTop.current = false;
                  }}
                  // The throttle can drop a scroll's last event; these two are
                  // never dropped, so `formScroll.y` ends each move true.
                  onScrollEndDrag={(e) => {
                    formScroll.current.y = e.nativeEvent.contentOffset.y;
                  }}
                  onMomentumScrollEnd={(e) => {
                    formScroll.current.y = e.nativeEvent.contentOffset.y;
                  }}
                  onContentSizeChange={keepTop}
                  onLayout={(e) => {
                    formScroll.current.h = e.nativeEvent.layout.height;
                    formFit.onViewHeight(e.nativeEvent.layout.height);
                    // Unanimated: this fires frame by frame as the keyboard
                    // rises, and the field should ride its top edge, not chase it.
                    if (pinTop.current) keepTop();
                    else if (kbFieldRef.current) revealField(kbFieldRef.current, false);
                  }}
                >
                  {/* Read off a photo by a model: the numbers are a transcription
                      to check against the package, and the sentence is stronger
                      when the read disagrees with its own macros. */}
                  {!editing && pendingServing?.ctx.source === 'label' ? (
                    <Text style={styles.labelNote} testID="label-note">
                      {t(labelCheck ? 'label.reviewCheck' : 'label.review')}
                    </Text>
                  ) : null}

                  {/* Name and Calories, the first row OF the scroll content
                      (S25 r7 TL-1). Pinned above it since r3 ADD-1, the fields
                      scrolling under them read as clipped labels three rounds
                      running. The keyboard case the pin solved is now
                      `revealField`'s: on focus, on every layout while the
                      keyboard rises, on keyboardDidShow, and (iOS) once more on
                      keyboardDidHide — and `useFormFit` keeps a drag from ever
                      resting with a row cut at the top edge. Side by side so
                      the row stays one line tall; stacked once the text is
                      large (`useStacked`).
                      Each input carries its own label: the visible caption is a
                      sibling Text, so without it a screen reader announced the
                      placeholder — "0, text field". Return walks name → kcal →
                      protein → carbs → fat. */}
                  <View
                    style={[styles.fixedHead, headStacked && styles.fixedHeadStacked]}
                    onLayout={(e) => (fieldBoxes.current.head = e.nativeEvent.layout)}
                    testID="entry-fixed-head"
                  >
                    <Field
                      // "(optional)" only where the name is genuinely blank to
                      // start with (S25 r3 FD-1): a matched food arrives named.
                      label={blankOpen && !pendingServing ? t('entry.name') : t('entry.nameShort')}
                      labelled
                      style={headStacked ? undefined : styles.headName}
                    >
                      <TextInputBase
                        ref={nameRef}
                        placeholder={t('entry.namePlaceholder')}
                        value={label}
                        // Wraps rather than truncating (S25 r4 FD-2): a matched
                        // food's name ("Chicken, breast, boneless, skinless,
                        // raw") was cut to "Chicken, breast, boneles…". Return
                        // still moves on, so no line break is ever typed; a
                        // pasted one becomes a space.
                        multiline
                        scrollEnabled={false}
                        onChangeText={(v) => setLabel(v.replace(/[\r\n]+/g, ' '))}
                        accessibilityLabel={t('entry.nameShort')}
                        // The rules' own cap (B1). Typing stops at it; a longer
                        // pick or query is cut to it on the way in.
                        maxLength={LOG_LABEL_MAX}
                        returnKeyType="next"
                        submitBehavior="submit"
                        onSubmitEditing={() => calRef.current?.focus()}
                        onFocus={() => {
                          setNameFocused(true);
                          onNumFocus('name');
                        }}
                        onBlur={() => {
                          setNameFocused(false);
                          onNumBlur('name');
                        }}
                        // Android leaves a prefilled single-line field scrolled
                        // to its END ("hicken, breast", S25 AND-12). Pinned to
                        // the start until the user is in it, then theirs.
                        selection={Platform.OS === 'android' && !nameFocused ? NAME_AT_START : undefined}
                        testID="entry-label"
                      />
                    </Field>

                    <Field
                      // The unit in the caption; the field's spoken name stays
                      // the word, since "kcal" is read letter by letter.
                      // The box is the TOTAL: the servings stepper scales it
                      // (2 × 452 → 904). With 1 serving it read as either
                      // (S25 r21 EDIT-2); past one it says so.
                      label={t(!gramCtx && portionCount !== 1 ? 'entry.caloriesKcalTotal' : 'entry.caloriesKcal')}
                      labelled
                      fit={!headStacked}
                      style={headStacked ? undefined : styles.headKcal}
                    >
                      <TextInputBase
                        ref={calRef}
                        placeholder="0"
                        // `decimal`, not `numeric`: Android's numeric keypad can
                        // drop the comma a pt-BR user types (B10).
                        inputMode="decimal"
                        value={calories}
                        onChangeText={setCalories}
                        accessibilityLabel={t('entry.calories')}
                        returnKeyType="next"
                        submitBehavior="submit"
                        onSubmitEditing={() => proteinRef.current?.focus()}
                        {...kbBarProps.calories}
                        onFocus={() => onNumFocus('calories')}
                        onBlur={() => onNumBlur('calories')}
                        style={[styles.input, (kcalTooHigh || (addAsked && needKcal)) && styles.inputInvalid]}
                        testID="entry-calories"
                      />
                      {macroBar('calories')}
                      {/* Under the Calories box itself, in its own column (S25
                          r19 WRITE-3): as a full row it sat under Name. */}
                      {kcalHintInField ? saveHint(true) : null}
                    </Field>
                  </View>
                  {kcalTooHigh ? (
                    <Text style={[styles.fieldError, styles.headError]} accessibilityRole="alert" accessibilityLiveRegion="polite" testID="entry-kcal-error">
                      {t('entry.kcalTooHigh', { max: formatNumber(LOG_KCAL_LIMIT - 1, locale) })}
                    </Text>
                  ) : null}
                  {/* With Add in the header, why it is faint sits under
                      the field it waits for, not at the bottom of the
                      sheet where nobody looked. Red once Add was tapped.
                      An untouched edit says so only after a tap on the
                      faint Save: before that it is just the form. */}
                  {!kcalHintInField && ((needKcal && (calNum === 0 || addAsked)) || (addAsked && saveBlocker && !outOfRange)) ? saveHint(false) : null}
                  {/* Where a pick came from, in one line (FD-1) — a brand when the
                      product has one. */}
                  {!editing && pendingServing?.ctx.brand ? (
                    <Text style={styles.sourceLine} numberOfLines={1} testID="entry-source">
                      {pendingServing.ctx.brand}
                    </Text>
                  ) : null}

                  <View
                    style={[styles.row3, stackMacros && styles.row3Stacked]}
                    onLayout={(e) => {
                      fieldBoxes.current.macros = e.nativeEvent.layout;
                      const y = Math.round(e.nativeEvent.layout.y);
                      const end = Math.round(e.nativeEvent.layout.y + e.nativeEvent.layout.height);
                      setMacroBox((v) => (v && v.y === y && v.end === end ? v : { y, end }));
                    }}
                  >
                    {(
                      [
                        ['protein', t('entry.proteinG'), protein, setProtein, proteinRef],
                        ['carbs', t('entry.carbsG'), carbs, setCarbs, carbsRef],
                        ['fat', t('entry.fatG'), fat, setFat, fatRef],
                      ] as const
                    ).map(([f, caption, value, setValue, ref]) => {
                      const next = MACRO_CHAIN[MACRO_CHAIN.indexOf(f) + 1];
                      const invalid = macrosTooHigh.some(([k]) => k === f);
                      return (
                        <Field key={f} label={caption} style={stackMacros ? undefined : styles.third} labelled fit={!stackMacros}>
                          <TextInputBase
                            ref={ref}
                            placeholder="0"
                            inputMode="decimal"
                            value={value}
                            onChangeText={setValue}
                            accessibilityLabel={caption}
                            returnKeyType={next ? 'next' : 'done'}
                            {...(next
                              ? { submitBehavior: 'submit' as const, onSubmitEditing: () => macroRefs[next].current?.focus() }
                              : {})}
                            {...kbBarProps[f]}
                            onFocus={() => onNumFocus(f)}
                            onBlur={() => onNumBlur(f)}
                            style={[styles.input, invalid && styles.inputInvalid]}
                            testID={`entry-${f}`}
                          />
                          {macroBar(f)}
                        </Field>
                      );
                    })}
                  </View>
                  {/* What the numbers above are FOR (S25 r4 FD-2; one sentence,
                      S25 r6 TL-4): editable fields beside a portion stepper
                      left it open whether they were per 100 g or per portion.
                      A weighed food says the weight; at any other weight it
                      also gives the food per 100 g, the line Search no longer
                      prints on every row (TL-3). */}
                  {!editing && gramCtx?.grams != null ? (
                    <Text style={styles.basisLine} maxFontSizeMultiplier={2.2} testID="entry-numbers-basis">
                      {bindUnits(
                        [
                          // An imperial user read "Adds 3.5 oz (100 g)" one tap
                          // earlier: the same weight says its ounces here too
                          // (S25 r17 UNIT-1), ounces first as Search said it
                          // (r18 UNIT-2).
                          unitSystem === 'us'
                            ? t('entry.numbersForOz', {
                                g: formatNumber(Math.round(gramCtx.grams * 10) / 10, locale),
                                oz: ozText(gramCtx.grams, locale),
                              })
                            : t('entry.numbersFor', { g: formatNumber(Math.round(gramCtx.grams * 10) / 10, locale) }),
                          per100 && Math.abs(gramCtx.grams - 100) > 0.05
                            ? t('entry.per100Ref', {
                                kcal: formatNumber(per100.calories, locale),
                                protein: formatNumber(Math.round(per100.protein ?? 0), locale),
                              })
                            : null,
                        ]
                          .filter(Boolean)
                          .join(' '),
                      )}
                    </Text>
                  ) : null}
                  {macroRangeLines.length ? (
                    <Text style={styles.fieldError} accessibilityRole="alert" accessibilityLiveRegion="polite" testID="entry-macro-error">
                      {macroRangeLines.join('\n')}
                    </Text>
                  ) : null}
                  {/* One portion row (S25 r3 FD-1): − value + and its unit. A
                      weighed food's value is its grams, stepped by half the
                      picked portion; anything else counts portions. `|| gramCtx`:
                      typing a tiny weight can round kcal to 0, and the row (with
                      the field being typed in) must not vanish. */}
                  {(calNum != null && calNum > 0) || gramCtx ? (
                    <View onLayout={(e) => (fieldBoxes.current.scale = e.nativeEvent.layout)} style={styles.portionWrap}>
                      <View style={styles.portionRow}>
                        <Text style={styles.fieldLabel} maxFontSizeMultiplier={2.2} testID="entry-portion-label">
                          {/* The label names what the stepper steps (S25 r13 LOG-4):
                              grams for a weighed food, servings otherwise. */}
                          {t(gramCtx ? 'entry.portionWeight' : 'entry.portion')}
                        </Text>
                        <View style={styles.portionCtl} testID="entry-portion-ctl">
                          <Tappable
                            style={styles.portionStep}
                            onPress={() => stepPortionBy(-1)}
                            disabled={!canLess}
                            accessibilityState={{ disabled: !canLess }}
                            accessibilityRole="button"
                            accessibilityLabel={t('entry.portionLessA11y')}
                            testID="entry-portion-less"
                          >
                            <Ionicons name="remove" size={20} color={canLess ? colors.ink : colors.faint} />
                          </Tappable>
                          {gramCtx ? (
                            <View style={styles.gramsBox}>
                              <SheetTextInput
                                style={[styles.portionInput, styles.gramsInput]}
                                value={gramsDraft ?? fmt(gramCtx.grams ?? 0)}
                                onChangeText={onGramsChange}
                                {...doneKeyProps}
                                onFocus={() => {
                                  setGramsDraft(fmt(gramCtx.grams ?? 0));
                                  onNumFocus('grams');
                                }}
                                onBlur={() => {
                                  setGramsDraft(null);
                                  onNumBlur('grams');
                                }}
                                selectTextOnFocus
                                keyboardType="decimal-pad"
                                returnKeyType="done"
                                maxLength={6}
                                maxFontSizeMultiplier={1.4}
                                accessibilityLabel={t('entry.gramsA11y')}
                                keyboardAppearance={scheme}
                                testID="entry-grams"
                              />
                              <Text style={styles.gramsUnit} importantForAccessibility="no" accessibilityElementsHidden testID="entry-grams-unit">
                                {/* The box's own unit only (S25 r19 UNIT-2b): "100 g
                                    (3.5 oz)" two lines under "3.5 oz (100 g)" was
                                    one weight in two orders. The basis line
                                    above carries the ounces (r17 UNIT-1). */}
                                g
                              </Text>
                            </View>
                          ) : (
                            <View style={styles.gramsBox}>
                              <SheetTextInput
                                style={styles.portionInput}
                                value={countDraft ?? formatNumber(portionCount, locale)}
                                onChangeText={onCountChange}
                                {...doneKeyProps}
                                onFocus={() => {
                                  setCountDraft(formatNumber(portionCount, locale));
                                  onNumFocus('scale');
                                }}
                                onBlur={() => {
                                  onNumBlur('scale');
                                  commitCount();
                                }}
                                selectTextOnFocus
                                keyboardType="decimal-pad"
                                returnKeyType="done"
                                maxLength={5}
                                maxFontSizeMultiplier={1.4}
                                accessibilityLabel={t('entry.portionCountA11y')}
                                keyboardAppearance={scheme}
                                testID="entry-portion-count"
                              />
                              {/* What the count multiplies (S25 r6 TL-10): "1 ×"
                                  alone said nothing; "× 452 kcal" is the one
                                  portion it opened with. At large text it takes
                                  its own line under the stepper (UX r4
                                  ignia-s-entry-edit-02-P-MOB-A11-1): beside it,
                                  it pushed + off the sheet. */}
                              {stackMacros ? null : (
                                <Text style={styles.gramsUnit} importantForAccessibility="no" accessibilityElementsHidden testID="entry-portion-of-kcal">
                                  {portionOfKcal}
                                </Text>
                              )}
                            </View>
                          )}
                          <Tappable
                            style={styles.portionStep}
                            onPress={() => stepPortionBy(1)}
                            accessibilityRole="button"
                            accessibilityLabel={t('entry.portionMoreA11y')}
                            testID="entry-portion-more"
                          >
                            <Ionicons name="add" size={20} color={colors.ink} />
                          </Tappable>
                        </View>
                      </View>
                      {stackMacros && !gramCtx ? (
                        <Text style={[styles.gramsUnit, styles.portionOf]} importantForAccessibility="no" accessibilityElementsHidden testID="entry-portion-of-kcal">
                          {portionOfKcal}
                        </Text>
                      ) : null}
                      {/* How many of the picked portion that weight is — "1.5 ×
                          118 g" — so the stepper's unit is never a guess. */}
                      {gramCtx?.basis && gramCtx.grams != null && Math.abs(gramCtx.grams - gramCtx.basis.grams) > 0.05 ? (
                        <Text style={styles.portionOf} maxFontSizeMultiplier={2.2} testID="entry-portion-of">
                          {t('entry.portionOf', {
                            n: formatNumber(Math.round((gramCtx.grams / gramCtx.basis.grams) * 100) / 100, locale),
                            g: formatNumber(gramCtx.basis.grams, locale),
                          })}
                        </Text>
                      ) : null}
                      {usual ? (
                        <Tappable
                          style={styles.usualChip}
                          onPress={applyUsual}
                          accessibilityRole="button"
                          accessibilityLabel={t('entry.usualPortionA11y', {
                            g: formatNumber(usual.grams, locale),
                            kcal: formatNumber(usual.kcal, locale),
                          })}
                          testID="entry-usual-portion"
                        >
                          <Text style={styles.scaleChipText} maxFontSizeMultiplier={2.2}>
                            {t('entry.usualPortion', { g: formatNumber(usual.grams, locale) })}
                          </Text>
                        </Tappable>
                      ) : null}
                    </View>
                  ) : null}
                  {/* What Add logs, said once in words (S25 r18 SHEET-2): the
                      pinned "Add · 450 kcal · 30 g protein" bar is gone with
                      Add in the header, and a pick's totals follow the
                      portion row above, so the line sits under it. Write it
                      in has no line: its fields ARE what the user typed. */}
                  {!editing && !blankOpen && canSave && calNum != null && calNum > 0 ? (
                    <Text style={styles.addsLine} maxFontSizeMultiplier={2.2} testID="entry-adds-line">
                      {proteinNum != null && proteinNum > 0
                        ? t('entry.addsTotals', { kcal: formatNumber(calNum, locale), protein: formatNumber(proteinNum, locale) })
                        : t('entry.addsKcal', { kcal: formatNumber(calNum, locale) })}
                    </Text>
                  ) : null}
                  {macroMiss ? (
                    // Information, not an error (V2): the line says "you can
                    // still save", and red said the opposite.
                    <View style={styles.macroNoteRow}>
                      <Ionicons name="information-circle-outline" size={16} color={colors.muted} />
                      <Text style={styles.macroNote} testID="entry-macro-note" maxFontSizeMultiplier={2.2}>
                        {t('entry.macroMismatch', {
                          kcal: formatNumber(macroMiss.estimateKcal, locale),
                          entered: formatNumber(calNum ?? 0, locale),
                        })}
                      </Text>
                    </View>
                  ) : null}

                  {/* Meal's chips directly under "Meal", then Time on its own
                      row, label left and pill right (UX r2
                      ignia-s-food-detail-U-HIER-2-1): with the time pill on
                      the Meal label's line it read as Meal's value and the
                      chips as unlabelled. The row is followed by the note
                      link, so it no longer ends the form under the pinned
                      Add bar (why S25 r14 LOG-1 had moved it up). Every form
                      puts it in the same place, after the date when there is
                      one (S25 r22 EDIT-3). */}
                  <Field label={t('entry.meal')}>
                    <MealSlotChips
                      value={mealType}
                      onChange={(next) => {
                        setMealTouched(true);
                        setMealType(next);
                      }}
                    />
                  </Field>

                  {showDateRow ? (
                    <Field label={t('entry.date')}>
                      {/* At large text the day takes its own line over the
                          arrows (UX r4 ignia-s-entry-edit-02-P-MOB-A11-2), as
                          Log weight's day does (`DayStepper`, S25 AX-11): the
                          native compact pill ignores the text cap and, between
                          the arrows, drew over both. */}
                      {stackMacros ? (
                        <View style={styles.dateStack} testID="entry-date-stacked">
                          <View style={styles.dateStackDay}>{dateDay}</View>
                          <View style={styles.dateRow}>
                            {datePrev}
                            {dateNext}
                          </View>
                        </View>
                      ) : (
                        <View style={styles.dateRow}>
                          {datePrev}
                          {dateDay}
                          {dateNext}
                        </View>
                      )}
                    </Field>
                  ) : null}

                  {/* Beside its label where the system picker draws it (S25 r5
                      WRITE-1): on its own line under "Time" the chip sat half
                      under the keyboard at rest. The typed field and its four
                      steps keep the full row they need. */}
                  {hasNativeDateField ? (
                    <AdaptiveRow gap={space.md} testID="entry-time-row">
                      {/* The picker carries the same name; read once. */}
                      <Text style={styles.fieldLabel} maxFontSizeMultiplier={2.2} importantForAccessibility="no" accessibilityElementsHidden>
                        {t('entry.time')}
                      </Text>
                      <TimeOfDayRow
                        at={entryDate}
                        draft={timeDraft}
                        onDraftChange={setTimeDraft}
                        onStep={shiftEntryTime}
                        onCommit={commitTypedTime}
                        onSet={(next) => applyEntryTime(next, Platform.OS === 'ios')}
                      />
                    </AdaptiveRow>
                  ) : (
                    <Field label={t('entry.time')}>
                      <TimeOfDayRow
                        at={entryDate}
                        draft={timeDraft}
                        onDraftChange={setTimeDraft}
                        onStep={shiftEntryTime}
                        onCommit={commitTypedTime}
                        onSet={(next) => applyEntryTime(next, Platform.OS === 'ios')}
                      />
                    </Field>
                  )}

                  {/* The last field in the form, so the one the keyboard
                      covers first: it rides `revealField` like the numbers
                      (Android QA, UX_AUDIT S22 — "Check and add" left it
                      under the keyboard). */}
                  {/* Behind one link until it is wanted (S25 r3 FD-1: nine
                      fields on a matched food). Open from the start when the
                      entry already has a note. */}
                  {noteOpen || note !== '' ? (
                    <Field label={t('entry.note')} labelled onLayout={(e) => (fieldBoxes.current.note = e.nativeEvent.layout)}>
                      <TextInputBase
                        style={[styles.input, styles.noteInput]}
                        accessibilityLabel={t('entry.note')}
                        placeholder={t('entry.notePlaceholder')}
                        value={note}
                        onChangeText={setNote}
                        onFocus={() => onNumFocus('note')}
                        onBlur={() => onNumBlur('note')}
                        autoFocus={noteOpen && note === ''}
                        multiline
                        maxLength={LOG_NOTE_MAX}
                        testID="entry-note"
                      />
                    </Field>
                  ) : null}

                  {/* The three "also" actions as ONE group (S25 r4 FD-2): three
                      loose teal links a screen apart read as three unrelated
                      afterthoughts. One card, a row each, a hairline between. */}
                  {!(noteOpen || note !== '') || canSavePreset || canSaveCustomFood ? (
                    <View style={styles.linkGroup} testID="entry-links">
                      {[
                        !(noteOpen || note !== '') ? (
                          <TouchableOpacity
                            style={styles.addNote}
                            onPress={() => setNoteOpen(true)}
                            accessibilityRole="button"
                            accessibilityLabel={t('entry.addNote')}
                            testID="entry-add-note"
                          >
                            <Ionicons name="add" size={font.small + 2} color={colors.teal} />
                            <Text style={styles.addNoteText} maxFontSizeMultiplier={2.2}>{t('entry.addNote')}</Text>
                          </TouchableOpacity>
                        ) : null,
                        canSavePreset ? (
                          <TouchableOpacity
                            style={[styles.savePreset, libBusy != null && libSaved.preset !== currentSig && styles.savePresetBusy]}
                            onPress={saveAsPreset}
                            disabled={libBusy != null || libSaved.preset === currentSig}
                            accessibilityRole="button"
                            accessibilityState={{ disabled: libBusy != null || libSaved.preset === currentSig, busy: libBusy === 'preset' }}
                            // Named in words (S25 AND-8): the derived name carried
                            // the icon font's glyph.
                            accessibilityLabel={libSaved.preset === currentSig ? t('entry.presetSaved') : t('entry.savePreset')}
                            testID="save-preset"
                          >
                            {/* The saved state is a check at full strength (B8) — at
                                0.7 opacity the light theme's teal fell to 2.99:1.
                                The flash is Quick add's glyph wherever it appears
                                (the diary row's menu draws the same one). */}
                            <Ionicons
                              name={libSaved.preset === currentSig ? 'checkmark-circle' : 'flash-outline'}
                              size={font.small + 2}
                              color={colors.teal}
                            />
                            <Text style={styles.savePresetText} maxFontSizeMultiplier={2.2}>
                              {libSaved.preset === currentSig ? t('entry.presetSaved') : t('entry.savePreset')}
                            </Text>
                          </TouchableOpacity>
                        ) : null,
                        canSaveCustomFood ? (
                          <TouchableOpacity
                            style={[styles.savePreset, libBusy != null && libSaved.food !== currentSig && styles.savePresetBusy]}
                            onPress={saveAsCustomFood}
                            disabled={libBusy != null || libSaved.food === currentSig}
                            accessibilityRole="button"
                            accessibilityState={{ disabled: libBusy != null || libSaved.food === currentSig, busy: libBusy === 'food' }}
                            accessibilityLabel={libSaved.food === currentSig ? t('entry.myFoodSaved') : t('entry.saveMyFood')}
                            testID="save-customfood"
                          >
                            <Ionicons
                              name={libSaved.food === currentSig ? 'checkmark-circle' : 'add'}
                              size={font.small + 2}
                              color={colors.teal}
                            />
                            <Text style={styles.savePresetText} maxFontSizeMultiplier={2.2}>
                              {libSaved.food === currentSig ? t('entry.myFoodSaved') : t('entry.saveMyFood')}
                            </Text>
                          </TouchableOpacity>
                        ) : null,
                      ]
                        .filter((el) => el != null)
                        .map((el, i) => (
                          <View key={i} style={i > 0 ? styles.linkDivided : undefined}>
                            {el}
                          </View>
                        ))}
                    </View>
                  ) : null}
                  {editing && onDelete ? (
                    // The form's last row, alone (S25 r18 SHEET-2): Save
                    // moved to the header, so Delete no longer sits beside it
                    // where a thumb lands by habit. Still guarded one way or
                    // the other (S18-6): screens that offer Undo pass
                    // `deleteUndoable` and the tap fires at once; the rest get
                    // the confirm sheet. `ConfirmHost` is mounted in the tab
                    // layout; with no host the confirm performs nothing, which
                    // is the safe failure.
                    <TouchableOpacity
                      style={styles.delete}
                      onPress={() =>
                        deleteUndoable
                          ? void onDelete()
                          : confirm({
                              title: t('entry.deleteConfirm'),
                              body: label.trim() || undefined,
                              confirmText: t('entry.delete'),
                              destructive: true,
                              onConfirm: () => void onDelete(),
                            })
                      }
                      accessibilityRole="button"
                      testID="entry-delete"
                    >
                      <Text style={styles.deleteText} maxFontSizeMultiplier={2}>{t('entry.delete')}</Text>
                    </TouchableOpacity>
                  ) : null}
                  {/* The content's natural end, for `useFormFit`. */}
                  <View onLayout={(e) => formFit.onEnd(e.nativeEvent.layout.y)} testID="entry-form-end" />
                </ScrollView>
                {/* No edge fade (S25 r14), and no pinned bar since S25 r18
                    SHEET-2: Add / Save is the header's. */}

                {formError ? (
                  <Text style={styles.formError} accessibilityRole="alert" accessibilityLiveRegion="polite" testID="entry-form-error">
                    {formError}
                  </Text>
                ) : null}
              </View>
            )}

      {/* Stays INSIDE the sheet, as it always was: a `<Modal>` renders in its
          own native view and takes no part in the parent's layout, and on iOS
          presenting one from within another is the supported way to stack
          them. Hoisting it to a sibling would change that for no gain. */}
      {scannerOpen ? (
        <BarcodeScanner
          visible={scannerOpen}
          onClose={() => setScannerOpen(false)}
          onDenied={() => {
            setScannerOpen(false);
            setCameraDenied(true);
          }}
          onPick={onBarcodePick}
          // The scan worked; the database simply lacks the product. The label
          // in the user's hand has every number the form needs, and the
          // barcode rides into the form so "Save to My Foods" stores it under
          // that code (`customFoodDocId`) and the next scan of it is a hit.
          onEnterFromLabel={(code) => {
            setScannerOpen(false);
            openCustomBlank('', { source: 'barcode', barcode: code });
          }}
          // …or have the label read. The system camera opens after the
          // scanner has left: on iOS two presentations in one tick can strand
          // one (SCANNER_EXIT_MS).
          onScanLabel={
            FEATURES.photoScan
              ? (code) => {
                  setScannerOpen(false);
                  setTimeout(() => void readLabel(code), Platform.OS === 'ios' ? SCANNER_EXIT_MS : 0);
                }
              : undefined
          }
          // …or the product is in the database under its name (U8): back to
          // the search, keyboard up.
          onSearchByName={() => {
            setScannerOpen(false);
            setMode('browse');
            setSearchFocus((n) => n + 1);
          }}
        />
      ) : null}
    </BottomSheet>
  );
}

/** Plain text input styled to the sheet — shared look for the custom form. */
// `ref` is a plain prop under React 19 and rides through the spread — the
// form's return-key focus chain needs it.
function TextInputBase(props: React.ComponentProps<typeof TextInput> & { ref?: React.Ref<TextInput> }) {
  const styles = useThemedStyles(createStyles);
  const { colors, scheme } = useTheme();
  // Dynamic Type is honoured here, up to a cap.
  //
  // This used to be `allowFontScaling={false}`, which fixed a real bug the
  // wrong way: a large iOS text setting scaled the placeholder past the field's
  // fixed 52pt height and clipped it. Turning scaling off cured the clipping by
  // ignoring the accessibility setting entirely — in the app's most-used input,
  // for exactly the users who need it most.
  //
  // The field now grows instead (`minHeight`, see `input` below). The cap was
  // 1.4 while the macro grid stayed three across at every size; past
  // `STACK_FONT_SCALE` the fields now stack full width (`stackMacros`,
  // `headStacked`), so they take 2× (S25 r10: Apple's audit called 1.4
  // "partially unsupported" on Calories, Protein, Carbs and Fat).
  return (
    <SheetTextInput
      style={styles.input}
      placeholderTextColor={colors.faint}
      maxFontSizeMultiplier={2}
      // The app's scheme, not the OS one: the macro fields' keyboard bar is
      // painted from the palette (KeyboardBar), and every field in the form
      // should bring up the same keyboard.
      keyboardAppearance={scheme}
      {...props}
    />
  );
}

/** A captioned form row. `labelled` says the child input already carries
 *  `label` as its accessibilityLabel, so the caption is hidden from screen
 *  readers rather than read twice; rows of chips or steppers keep it. */
function Field({
  label,
  children,
  style,
  labelled = false,
  fit = false,
  onLayout,
}: {
  label: string;
  children: React.ReactNode;
  style?: object;
  labelled?: boolean;
  /** One line, shrunk to the column if it must be (S25 AND-20): in a third
   *  of a 360dp phone, es-PR's "Carbohidratos (g)" broke "Carbohidrat / os". */
  fit?: boolean;
  onLayout?: (e: LayoutChangeEvent) => void;
}) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={[{ gap: space.xs }, style]} onLayout={onLayout}>
      <Text
        style={styles.fieldLabel}
        importantForAccessibility={labelled ? 'no' : 'auto'}
        accessibilityElementsHidden={labelled}
        {...(fit ? { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.7 } : null)}
      >
        {label}
      </Text>
      {children}
    </View>
  );
}

/**
 * A browse food's context-menu preview (iOS, re-score gap 11): the row opened
 * up — the full name, the calories large and all three macros, which the row
 * has room only for protein of. Where it came from (Recent, My Foods, Quick
 * add) and a saved food's portion ride above the name.
 */
function FoodPreview({
  name,
  kcal,
  protein,
  carbs,
  fat,
  caption,
}: {
  name: string;
  kcal: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  caption?: string;
}) {
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createStyles);
  // ONE line, the diary row's words (S25 r5 MENU-1): a value over a caption
  // per macro was two lines in a card of fixed height, and the captions
  // clipped at its foot. Absent macros are left out, not dashed.
  const n = (v: number) => formatNumber(v, locale);
  const macroLine = [
    protein != null ? t('entry.proteinAmount', { n: n(protein) }) : null,
    carbs != null ? t('entry.carbsAmount', { n: n(carbs) }) : null,
    fat != null ? t('entry.fatAmount', { n: n(fat) }) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <View style={styles.preview} testID="entry-food-preview">
      {caption ? (
        <Text style={styles.previewCaption} numberOfLines={1} maxFontSizeMultiplier={PREVIEW_MAX_SCALE}>
          {caption}
        </Text>
      ) : null}
      <Text style={styles.previewLabel} numberOfLines={2} maxFontSizeMultiplier={PREVIEW_MAX_SCALE}>
        {name}
      </Text>
      <Text style={styles.previewKcal} maxFontSizeMultiplier={PREVIEW_MAX_SCALE}>
        {formatNumber(kcal, locale)}
        <Text style={styles.previewUnit}> {t('today.kcal')}</Text>
      </Text>
      {macroLine ? (
        <Text style={styles.previewMacroLine} numberOfLines={2} maxFontSizeMultiplier={PREVIEW_MAX_SCALE} testID="entry-food-preview-macros">
          {macroLine}
        </Text>
      ) : null}
    </View>
  );
}

const createStyles = ({ scheme, colors, shadow }: Theme) => StyleSheet.create({
  fill: { flex: 1 },
  // The JS sheet's panel in dark mode (V1) — see the `contentStyle` above.
  sheetDark: { backgroundColor: colors.card, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.lineStrong },
  // backdrop / sheetWrap / sheet / grabZone / handle all moved to
  // `<BottomSheet>`, which this file's originals were copied into. Its
  // defaults are these values byte for byte, so the swap changes nothing here
  // except which file owns them.
  // browse
  browseHead: { marginTop: -space.sm, marginBottom: space.sm },
  browse: { gap: space.lg, paddingTop: space.sm },
  group: { gap: space.xs },
  groupHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  groupLabel: { fontSize: font.tiny, color: colors.muted, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  // A text button in the platform's case and the sheet header's action colour
  // (UX r1 ignia-s-add-empty-W-STYLE-1): "EDIT"/"DONE" in the section-label caps
  // read as labels, not buttons. "Edit" / "Done", as the header's "Cancel" is.
  manageText: { fontSize: font.small, color: colors.teal, fontWeight: '600' },
  // Ink, not red (S25 TODAY-5): "Done" ends a mode, it destroys nothing.
  // And not a twin of MANAGE (S25 r2 QA-1): sentence case at body size in the
  // action colour, so the mode's way out reads as a button, not a label.
  // One action style for both lists' Manage/Edit ⇄ Done (S25 r4 QA-2): the
  // open state inks the same caps rather than switching to teal sentence case.
  // Same accent as "Edit" in the same slot, bold as the commit (UX r2
  // ignia-s-quickadd-manage-W-STYLE-1: it was ink, a second style).
  manageOn: { color: colors.teal, fontWeight: '700' },
  // The section gap above it (UX r1 ignia-s-quickadd-manage-U-HIER-2-1): at
  // ~10 px under the last chip it read as part of that chip.
  manageNote: { fontSize: font.small, color: colors.muted, marginTop: space.md },
  // A 44-tall target around tiny caps text; the negative margin keeps the
  // section header the height it was (hitSlop alone left a ~38pt target).
  // A full-width target too (S25 r10: "Edit" measured 30 wide, a target only
  // by slop); the word stays at the row's right edge.
  manageBtn: { minHeight: 48, minWidth: TARGET, justifyContent: 'center', alignItems: 'flex-end', marginVertical: -space.md },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.card,
    borderRadius: radius.md,
    // `card` on `paper` is 1.06–1.09:1 — the rows ran together (V3). A
    // `lineStrong` hairline gives each one an edge.
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.lineStrong,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    minHeight: 48,
  },
  // Full width, unclamped, no numberOfLines — the whole point of moving it
  // out of the search row is that the sentence gets to finish.
  micFailed: { fontSize: font.small, color: colors.muted, paddingHorizontal: space.xs, paddingBottom: space.xs },
  // minHeight 48: these two were ~36 tall, under both platforms' target.
  primaryBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xs, paddingVertical: space.sm, minHeight: 48, borderRadius: radius.md, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.card },
  primaryBtnText: { fontSize: font.small, fontWeight: '600', color: colors.ink },
  moreList: { marginTop: space.xs, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card, overflow: 'hidden' },
  moreRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.md, paddingHorizontal: space.md, minHeight: 48 },
  moreRowText: { fontSize: font.body, color: colors.ink },
  presetStrip: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  // TARGET tall (was ~33): a one-tap log is the last control to make small.
  // Tinted, not the black slab (S25 r4 ADD-6): four black pills outweighed
  // the search field, the sheet's primary way in. The teal wash keeps them a
  // distinct one-tap group; `lineStrong` draws the control edge (A8).
  presetChip: { flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingVertical: space.sm, paddingHorizontal: space.md, minHeight: TARGET, maxWidth: '100%', borderRadius: radius.pill, backgroundColor: colors.tealSoft, borderWidth: 1, borderColor: colors.lineStrong },
  // No fixed `maxWidth` (A1): 150pt cut a name to "Chi…" at a large text
  // size. The chip caps at the row, and the name gives way to the numbers.
  // The NAME keeps its room and the numbers give way: in Spanish ("g de
  // proteína") the macro line was long enough to cut the meal's own name to
  // "Chicken + rice (meal pr…" (Maestro 09). Capped so a very long name still
  // leaves the kcal visible.
  presetName: { fontSize: font.small, fontWeight: '600', color: colors.ink, flexShrink: 0, maxWidth: '72%' },
  presetKcal: { fontSize: font.tiny, color: colors.ink, flexShrink: 1 },
  presetNameManage: { flexShrink: 1, maxWidth: '100%' },
  // xl (24) is a pill at one line (~44 tall) and a rounded card at two, so a
  // chip whose numbers wrapped keeps its text clear of the corners.
  presetChipWrap: { flexWrap: 'wrap', borderRadius: radius.xl },
  // Name over numbers, left-aligned: the chip is as wide as its longer line.
  presetChipStacked: { flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'center', gap: 2, borderRadius: radius.xl },
  presetX: {
    width: 28, height: 28, borderRadius: 14,
    alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.lineStrong,
    flexShrink: 0, marginLeft: 'auto', // fixed at the chip's end (QA-2)
  },
  presetNameFree: { flexShrink: 1, maxWidth: '100%' },
  rowStacked: { flexDirection: 'column', alignItems: 'flex-start', gap: 2 },
  rowNameStacked: { flex: 0, marginRight: 0, alignSelf: 'stretch' },
  rowNumsStacked: { alignItems: 'flex-start' },
  rowTag: { fontSize: font.tiny, color: colors.muted, marginRight: space.sm },
  rowName: { fontSize: font.body, color: colors.ink, fontWeight: '600', flex: 1, marginRight: space.md },
  rowKcal: { fontSize: font.body, color: colors.muted, fontWeight: '700' },
  rowUnit: { fontSize: font.tiny, fontWeight: '600' },
  rowNums: { alignItems: 'flex-end' },
  rowProtein: { fontSize: font.tiny, color: colors.muted },
  rowRemove: { fontSize: font.body, color: colors.danger, fontWeight: '700' },
  // Manage mode, a row with nothing to remove (see `inert`).
  rowInert: { opacity: 0.4 },
  // Android's row with a ⋯ (gap 8): the card is the wrapper, so the tap
  // target and the menu button share one edge; `row`'s look, split in two.
  rowCard: {
    flexDirection: 'row',
    alignItems: 'stretch',
    backgroundColor: colors.card,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.lineStrong,
    minHeight: 48,
    overflow: 'hidden',
  },
  rowInner: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: space.lg,
    paddingVertical: space.md,
    minHeight: 48,
  },
  rowMore: { width: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  // The context-menu preview (iOS) — MealEntries' EntryPreview, for a food.
  preview: { flex: 1, backgroundColor: colors.paper, padding: space.xl, gap: space.xs },
  previewCaption: { fontSize: font.small, color: colors.muted, fontWeight: '600' },
  previewLabel: { fontSize: font.h3, fontWeight: '800', color: colors.ink },
  previewKcal: { fontSize: font.h1, fontWeight: '800', color: colors.ink, marginTop: space.xs },
  previewUnit: { fontSize: font.body, fontWeight: '600', color: colors.muted },
  previewMacroLine: { fontSize: font.body, fontWeight: '600', color: colors.ink, marginTop: space.sm },
  // Keep open, the More ways list's last row (S25 r12 ADD-3).
  keepOpenRow: { marginTop: space.sm },
  keepOpenBody: { flex: 1 },
  keepOpenHint: { fontSize: font.small, color: colors.muted },
  // The multi-add tally: the form's Save colours, so Done reads as the way out.
  addedBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    marginTop: space.sm,
    paddingVertical: space.sm,
    paddingLeft: space.lg,
    paddingRight: space.sm,
    borderRadius: radius.md,
    backgroundColor: colors.ink,
  },
  addedMain: { flex: 1 },
  addedCount: { fontSize: font.small, color: colors.onInk, fontWeight: '700' },
  addedKcalRow: { flexDirection: 'row', alignItems: 'baseline' },
  addedKcal: { fontSize: font.h3, color: colors.onInk, fontWeight: '800', padding: 0 },
  addedUnit: { fontSize: font.small, color: colors.onInk, opacity: 0.8 },
  addedDone: { minHeight: 48, minWidth: 72, justifyContent: 'center', alignItems: 'center', paddingHorizontal: space.lg, borderRadius: radius.md, backgroundColor: colors.paper },
  addedDoneText: { fontSize: font.body, color: colors.ink, fontWeight: '700' },
  customLink: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.md },
  customLinkText: { fontSize: font.body, color: colors.teal, fontWeight: '700' },
  starterWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  starterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
    minHeight: TARGET,
    backgroundColor: colors.inputBg,
    maxWidth: '100%',
  },
  starterLabel: { fontSize: font.small, color: colors.ink, fontWeight: '600', flexShrink: 1 },
  starterKcal: { fontSize: font.tiny, color: colors.muted },
  iconRow: { flexDirection: 'row', gap: space.xs },
  iconBtn: {
    width: 42,
    height: 42,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.inputBg,
  },
  // Camera-denied notice (shown in place, after the scan icon bows out).
  camDenied: { marginTop: space.sm, gap: 2 },
  camDeniedText: { fontSize: font.tiny, color: colors.muted },
  labelNote: { fontSize: font.small, color: colors.muted },
  camDeniedBtn: { alignSelf: 'flex-start', minHeight: TARGET, justifyContent: 'center' },
  camDeniedLink: { fontSize: font.tiny, color: colors.ink, fontWeight: '700', textDecorationLine: 'underline' },
  // custom
  customWrap: { flexShrink: 1 },
  customHead: { marginBottom: space.sm },
  formScroll: { flexShrink: 1 },
  // The last field scrolls fully clear of the pinned Add row (S25 r4 ADD-5:
  // the Time chip sat half under it with the keyboard up). The padding is the
  // pill's own height, so the scroll can always end with the chip whole.
  // Bottom padding: FORM_PAD, set inline by `useFormFit`.
  form: { gap: space.md },
  row3: { flexDirection: 'row', gap: space.sm },
  // Past STACK_FONT_SCALE: one field per line, full width (A1).
  row3Stacked: { flexDirection: 'column', gap: space.md },
  third: { flex: 1 },
  // Muted with an info glyph, not danger red (V2): it says "you can still save".
  macroNoteRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.xs, marginTop: -space.xs, marginBottom: space.sm },
  macroNote: { flex: 1, color: colors.muted, fontSize: font.small },
  // A number past the rules' ceiling (B1): the field's edge and a line under it.
  inputInvalid: { borderColor: colors.danger, borderWidth: 2 },
  fieldError: { color: colors.danger, fontSize: font.small },
  kcalHint: { color: colors.muted, fontSize: font.small },
  fieldLabel: { fontSize: font.small, color: colors.muted, fontWeight: '600' },
  input: {
    backgroundColor: colors.inputBg,
    borderWidth: 1,
    // `lineStrong`: a field's edge has to clear 3:1 (WCAG 1.4.11); `line` is ~1.2:1.
    borderColor: colors.lineStrong,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    // `minHeight`, not `height`: the field has to be able to grow when Dynamic
    // Type scales its text (see TextInputBase). The floor keeps iOS centring the
    // placeholder deterministically at the default size, which is the RN quirk
    // the fixed height was originally working around.
    minHeight: 52,
    fontSize: font.body,
    color: colors.ink,
    textAlignVertical: 'center',
  },
  savePreset: { alignSelf: 'stretch', minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.md },
  // While a library write is in flight only — the SAVED state stays at full
  // strength (B8).
  savePresetBusy: { opacity: 0.7 },
  basisLine: { fontSize: font.small, color: colors.muted, marginTop: -space.xs },
  // The Name + Calories row, first in the form (S25 r7 TL-1): name wider.
  fixedHead: { flexDirection: 'row', gap: space.sm },
  fixedHeadStacked: { flexDirection: 'column', gap: space.md },
  // The header's lower edge: invisible until the form scrolls under it.
  formEdge: { height: StyleSheet.hairlineWidth, backgroundColor: 'transparent' },
  formEdgeOn: { backgroundColor: colors.line },
  headName: { flex: 2 },
  headKcal: { flex: 1 },
  headError: { marginTop: -space.sm },
  sourceLine: { fontSize: font.small, color: colors.muted, marginTop: -space.sm },
  // The one portion row (S25 r3 FD-1).
  portionWrap: { gap: space.xs },
  portionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: space.sm },
  portionCtl: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  portionStep: {
    width: 48, height: 48, borderRadius: radius.md, borderWidth: 1,
    borderColor: colors.lineStrong, backgroundColor: colors.inputBg, alignItems: 'center', justifyContent: 'center',
  },
  // The ‹ › day buttons are the weigh-in sheet's (`DayStepper`), circles
  // there and here (UX r2 ignia-s-entry-edit-U-OTHER-1).
  dateStep: dayStepButtonStyle(colors),
  // The day stepper's disabled look (`DayStepper` btnOff).
  portionStepOff: { opacity: 0.35 },
  portionInput: {
    minHeight: 48, minWidth: 64, paddingHorizontal: space.sm, borderRadius: radius.md, borderWidth: 1,
    borderColor: colors.lineStrong, backgroundColor: colors.inputBg,
    fontSize: font.body, fontWeight: '700', color: colors.ink, textAlign: 'center', paddingVertical: 0,
  },
  portionOf: { fontSize: font.small, color: colors.muted, alignSelf: 'flex-end' },
  usualChip: {
    alignSelf: 'flex-end', minHeight: 44, paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: 1,
    borderColor: colors.lineStrong, backgroundColor: colors.inputBg, alignItems: 'center', justifyContent: 'center',
  },
  scaleChipText: { fontSize: font.small, fontWeight: '700', color: colors.ink },
  addNote: { alignSelf: 'stretch', minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.md },
  linkGroup: { borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card, overflow: 'hidden' },
  linkDivided: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  addNoteText: { fontSize: font.small, color: colors.teal, fontWeight: '700' },
  gramsBox: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  gramsInput: { minWidth: 80 },
  gramsUnit: { fontSize: font.small, fontWeight: '700', color: colors.muted },
  formError: { color: colors.danger, fontSize: font.small, paddingTop: space.sm },
  savePresetText: { fontSize: font.small, color: colors.teal, fontWeight: '700' },
  dateRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  // Large text: the day on its own line, the arrows under it at either end
  // (UX r4 ignia-s-entry-edit-02-P-MOB-A11-2; `DayStepper`'s stack).
  dateStack: { gap: space.sm },
  // No `flex: 1` in a column: it resolves to a zero basis there and the
  // picker collapses (`DayStepper` nativeStacked).
  dateStackDay: { alignSelf: 'stretch', alignItems: 'center' },
  dateLabel: { flex: 1, textAlign: 'center', fontSize: font.body, color: colors.ink, fontWeight: '700' },
  // The native date pill between the steppers, centred where the label was.
  dateNative: { flex: 1 },
  noteInput: { minHeight: 72, paddingTop: space.sm, paddingBottom: space.sm, textAlignVertical: 'top' },
  // The form's last row on an edit (S25 r18 SHEET-2): full width, red outline,
  // clear of the fields above it.
  delete: { minHeight: 48, justifyContent: 'center', alignItems: 'center', marginTop: space.lg, paddingHorizontal: space.lg, paddingVertical: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.danger },
  deleteText: { color: colors.danger, fontWeight: '700', fontSize: font.body },
  addsLine: { color: colors.ink, fontSize: font.body, fontWeight: '600' },
});
