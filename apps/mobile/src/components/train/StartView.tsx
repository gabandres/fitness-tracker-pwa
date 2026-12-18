import Ionicons from '@/components/Icon';
import { memo, type ReactNode, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { tabTailBand } from '@/lib/glass';
import { TRAIN_RIPPLE, Touchable } from './Touchable';
import Animated, { type useAnimatedScrollHandler } from 'react-native-reanimated';
import {
  archivedByTag,
  dayBoundaryOf,
  daysAgoIn,
  dayKeyAt,
  atPace,
  estimateTemplateDuration,
  personalPace,
  exerciseHistory,
  formatBodyWeight,
  formatLoad,
  isArchivedTemplate,
  isExpiredOneOff,
  volumeWaiver,
  muscleSignals,
  nextTemplateUp,
  previousHistory,
  previousSets,
  recentTemplateMinutes,
  suggestProgression,
  sessionCounts,
  sessionStartLoad,
  sessionVolume,
  sidesOf,
  templateLastPerformed,
  trailingAverageLb,
  travelPeriodsOf,
  withoutTravelWeights,
  activeTravel,
  altitudeNote,
  activeHomeNotes,
  homePlanOf,
  planTrainingDay,
  type TemplateDraftDoc,
  trainHeroStats,
  type VolumeCall,
  volumeCalls,
  volumeGateMet,
  weeklyClusterAudit,
  localizeSeedExerciseName,
  localizeSeedTemplateName,
} from '@macrolog/core';
import { effectiveTrainingPhase } from '@macrolog/core/workout';
import { CONTEXT_MENUS, ContextMenu } from '@/components/ContextMenu';
import { BottomSheet, NATIVE_SHEETS } from '@/components/BottomSheet';
import { SheetHeader } from '@/components/SheetHeader';
import { confirm } from '@/components/ConfirmSheet';
import { OfflineBanner } from '@/components/OfflineBanner';
import { ExerciseLibrarySheet } from '@/components/train/ExerciseLibrarySheet';
import { lastDoneText } from '@/components/train/last-done';
import { ExerciseMenuSheet, type ExerciseMenuAction } from '@/components/train/ExerciseMenuSheet';
import { MenuButton } from '@/components/MenuButton';
import { NextUpCard } from '@/components/train/NextUpCard';
import { HomePlanWeekCard, TripTrainNote, startDemoted } from '@/components/train/VacationTrainCards';
import { TemplateEditorModal } from '@/components/train/TemplateEditorModal';
import type { TrainState } from '@/hooks/useTrain';
import { type I18nKey, type Locale, type TFn, useLocale, useT } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { durationText } from './FinishSheet';
import { readCache } from '@/lib/offline-cache';
import { formatDate } from '@/lib/date-format';
import { ACCESSIBILITY_FONT_SCALE, useLegendGlyphScale, useStacked } from '@/lib/font-scale';
import { Heading } from '@/components/Heading';
import * as haptics from '@/lib/haptics';
import { CountUpText, enterUp, rippleClip, type usePulse } from '@/lib/motion';
import { showToast } from '@/components/Toast';
import { captureError } from '@/lib/sentry';
import { useTheme, useThemedStyles } from '@/lib/theme-context';
import { useUnitSystem } from '@/lib/use-unit-system';
import type { Exercise, TrainingPhase, WorkoutSession, WorkoutTemplate } from '@/lib/workout';
import { space } from '@/theme';
import { WeeklyVolumeSheet, rotationTemplates } from './WeeklyVolumeSheet';
import { DraftsSection, useDraftActions } from './DraftsSection';
import { ExerciseDetailSheet } from './ExerciseDetailSheet';
import { toMenuButtonActions } from './exercise-menu-native';
import { SessionDetailSheet } from './SessionDetailSheet';
import { TemplatePreviewSheet } from './TemplatePreviewSheet';
import { setCountText } from './template-draft';
import { StarterTemplatesSheet } from './StarterTemplatesSheet';
import {
  countsLine,
  durationMinutes,
  lastHint,
  lastHintA11y,
  sessionSummary,
  setLine,
  templateExerciseNames,
  templateSummary,
} from './train-summary';
import { createStyles } from './train-styles';
import { ProgramSignals } from './ProgramSignals';
import { PausedSessionCard } from './PausedSessionCard';

/** History rows shown inline before "Show all" (Train review item 32): the
 *  list rendered every one of the 50 loaded sessions, every visit. 2, not 10
 *  (UX r1 ignia-t-train-M-LEN-2-1; 3 → 2 in r5, the tab was still ~1.8
 *  screens): the last two sessions answer "what did I do last time", and
 *  "Show all" holds the rest. */
export const HISTORY_INLINE = 2;
/** Catalog rows shown inline before "Show all" — the rest live in the
 *  library sheet. 2, the most recently trained (UX r4/r5
 *  ignia-t-train-M-LEN-2-1): five, then three rows kept Train over 1.5
 *  screens. */
export const CATALOG_INLINE = 2;
/** The screen gutters around a Train section heading (`styles.body`'s
 *  padding, both sides), for `Heading`'s fit estimate. */
const SECTION_INSET = space.xl * 2;

/** The template's working sets — what a session of it is measured against
 *  for "usually N min" (UX r4 ignia-r-template-card-U-OTHER-1). Warm-ups,
 *  drops and mobility holds are not the work (core `isWorkingSet`). */
function plannedWorkingSets(tpl: Pick<WorkoutTemplate, 'exercises'>): number {
  return (tpl.exercises ?? []).reduce(
    (n, ex) => n + ex.plannedSets.filter((s) => s.kind !== 'warmup' && s.kind !== 'drop' && s.kind !== 'mobility').length,
    0,
  );
}

/** The catalog, most recently trained first (sessions come newest first);
 *  never-trained lifts keep catalog order after them. Pure. */
export function catalogByRecency<E extends { id?: string }>(
  catalog: readonly E[],
  sessions: readonly Pick<WorkoutSession, 'exercises'>[],
): E[] {
  const rank = new Map<string, number>();
  for (const s of sessions) {
    for (const ex of s.exercises) if (!rank.has(ex.exerciseId)) rank.set(ex.exerciseId, rank.size);
  }
  const r = (e: E) => (e.id != null ? rank.get(e.id) : undefined) ?? Number.MAX_SAFE_INTEGER;
  return catalog.map((e, i) => ({ e, i })).sort((a, b) => r(a.e) - r(b.e) || a.i - b.i).map(({ e }) => e);
}

/** A sheet closing hands off to the screen after it has gone — a native
 *  sheet must be dismissed by an owner that is still mounted, and reopening a
 *  workout unmounts this screen. */
const afterSheet = (run: () => void) => {
  if (NATIVE_SHEETS) setTimeout(run, 350);
  else run();
};

/** From this font scale a template card stacks: its exercise names wrap in
 *  full and Start takes its own row under them — the same step at which
 *  `SheetHeader` stacks (train-ux H-N10). */
const CARD_STACK_FONT_SCALE = 1.6;

/**
 * The one tag a template wears, on its card AND on Next up. They used two
 * rules — Next up any superset row, the card only an active superset draft —
 * so one template read SUPERSETS in the hero and nothing on its own card
 * (train-ux H-N7). A superset draft names when it went on; a Program v2 draft
 * says so; a template built with supersets says that.
 */
function templateTag(
  tpl: WorkoutTemplate,
  drafts: readonly TemplateDraftDoc[],
  t: TFn,
  locale: Locale,
): { kind: 'supersets' | 'program'; text: string } | null {
  const active = drafts.filter((d) => d.status === 'active' && d.draftOf === tpl.id);
  const superset = active.find((d) => !d.program);
  const day = (at: string) => formatDate(new Date(at), locale, { month: 'short', day: 'numeric' });
  if (superset) {
    return { kind: 'supersets', text: superset.activatedAt ? t('train.drafts.activeSince', { date: day(superset.activatedAt) }) : t('train.drafts.activeTag') };
  }
  const program = active.find((d) => d.program === 'v2');
  if (program) {
    return { kind: 'program', text: program.activatedAt ? t('train.program.since', { date: day(program.activatedAt) }) : t('train.program.tag') };
  }
  if (tpl.exercises.some((e) => e.supersetGroup != null)) return { kind: 'supersets', text: t('train.drafts.activeTag') };
  return null;
}

// ─── Idle: hero summary + start button + templates + history ────
export function StartView({
  train,
  heroPulse,
  onRetry,
  onShare,
  header,
  onScroll,
}: {
  train: TrainState;
  heroPulse: ReturnType<typeof usePulse>[0];
  /** The screen's UI-thread scroll handler: it fades the pinned title's
   *  hairline in (S25 r7 SHELL-4). */
  onScroll?: ReturnType<typeof useAnimatedScrollHandler>;
  onRetry: () => void;
  /** Share one logged workout as an image (the screen owns the capture). */
  onShare: (s: WorkoutSession) => void;
  /** The screen's title row, when it should scroll away with the content
   *  rather than stay pinned — accessibility text sizes (train-ux H-N11). */
  header?: ReactNode;
}) {
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createStyles);
  // From AX1 the hero's stat chips wrap to several lines, and a capsule's
  // round ends then clipped their first and last letters (UX r2
  // ignia-t-train-P-IOS-01-1: "eaviest set", "35 lb × 8").
  const blockChips = useStacked(ACCESSIBILITY_FONT_SCALE);
  // "Sets per muscle ›"'s icon and chevron grow with its label (UX r4
  // ignia-t-train-P-MOB-A14-1): at 16/14 dp beside AX5 text the row read as
  // plain text, not a link.
  const linkGlyph = useLegendGlyphScale();
  const wideLink = useStacked();
  // "Empty workout" / "Log a run" one per line once two no longer fit side by
  // side (UX r5 ignia-t-train-P-IOS-01-2: at AX5 both ran off the edges).
  const stackLinks = useStacked();
  // The tail under the last card: the tab bar's height, not the old ~200 pt
  // band (UX r3 ignia-t-train-M-LEN-2-1).
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const unitSystem = useUnitSystem();
  // null = closed; a template = edit it; {} = create new.
  const [editing, setEditing] = useState<WorkoutTemplate | Record<string, never> | null>(null);
  const [detailEx, setDetailEx] = useState<Exercise | null>(null);
  const [startersOpen, setStartersOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  // The read-only detail of one logged workout. The session is KEPT after the
  // sheet closes so its content does not blank mid-animation.
  const [detail, setDetail] = useState<WorkoutSession | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const openDetail = (s: WorkoutSession) => {
    setDetail(s);
    setDetailOpen(true);
  };
  // A template card's tap opens its preview (S25 r4 TR-2), kept the same way.
  const [preview, setPreview] = useState<{ tpl: WorkoutTemplate; sub: string } | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const openPreview = (tpl: WorkoutTemplate, sub: string) => {
    haptics.tap();
    setPreview({ tpl, sub });
    setPreviewOpen(true);
  };
  // The cluster audit is a six-chip block that used to sit ABOVE the primary
  // action. Collapsed to its one-line verdict, with the chips one tap away.
  const [auditOpen, setAuditOpen] = useState(false);
  const [volumeOpen, setVolumeOpen] = useState(false);
  /**
   * ONE render clock for the three windows below.
   *
   * `trainHeroStats`, `weeklyClusterAudit` and `nextTemplateUp` all take `now`
   * as a parameter so their windows are testable — core's rule, not a choice
   * here. Pinned to a LAZY `useState` initializer so it is read once per mount:
   * a day window does not need to move while the user scrolls, and re-reading
   * it would invalidate every memo on every render.
   */
  const [now] = useState(() => Date.now());
  const stats = useMemo(
    () => trainHeroStats(train.recentSessions, now),
    [train.recentSessions, now],
  );
  // Weekly volume in CLUSTERS (progression engine layer 5) — the rest-pause
  // range is 2-6 per muscle per week, and a cluster counts once, never as
  // the three sets it replaces.
  const audit = useMemo(
    () => weeklyClusterAudit(train.recentSessions, train.catalog, now),
    [train.recentSessions, train.catalog, now],
  );
  // Whether to add a cluster, per muscle — never in a cut (recovery first),
  // otherwise at most one, on a stalled main lift or an all-progressing
  // fortnight (`volumeCalls`). The app says so; it never adds one itself.
  const { user, profile } = useAuth();
  const phase = effectiveTrainingPhase(profile);
  // The lifter's day, on the same render clock as the windows above.
  const today = useMemo(() => dayKeyAt(new Date(now), dayBoundaryOf(profile)), [now, profile]);
  // A plan note that waives this week's volume ("travel + re-entry — OK", core
  // `volumeWaiver`, 2026-11-16): the audit says the week is OK instead of
  // marking muscles below range, and offers no "add a cluster".
  const waiver = useMemo(() => volumeWaiver(travelPeriodsOf(profile), today), [profile, today]);
  // A trip on today, and its altitude-rest day — the same `altitudeNote` that
  // writes Today's "walk only for the first 2–3 days" (S25 r14 F1).
  const trip = useMemo(() => activeTravel(today, travelPeriodsOf(profile)), [profile, today]);
  const altitude = altitudeNote(today, trip);
  const homePlan = useMemo(() => homePlanOf(profile as { homePlan?: unknown } | null), [profile]);
  const calls = useMemo(
    () => volumeCalls(audit, phase, muscleSignals(train.recentSessions, train.catalog, now)),
    [audit, phase, train.recentSessions, train.catalog, now],
  );
  const gateLb = profile?.volumeGateLb;
  // What the week PLANS: the program's templates when there is one (each
  // done once a week), else the templates in use (`rotationTemplates`).
  const plannedTemplates = useMemo(() => {
    const ids = new Set(train.drafts.filter((d) => d.program === 'v2').map((d) => d.draftOf));
    return rotationTemplates(train.templates, ids, train.recentSessions, now);
  }, [train.drafts, train.templates, train.recentSessions, now]);
  // Whether the week PLANS anything the by-muscle sheet counts — a myo-rep
  // cluster or a working set. The link shows only when there is something to
  // count, logged or planned: it was once a home-screen link to twelve rows
  // of zeros, forever (train-ux H1/X2/J3). Since S23-13 the sheet counts hard
  // sets too, so a straight-set lifter gets it as well.
  const plansVolume = useMemo(
    () => plannedTemplates.some((tp) => tp.exercises.some((e) => e.plannedSets?.some((x) => x.kind === 'activation' || x.kind === 'working'))),
    [plannedTemplates],
  );
  // The 7-day average for the volume gate, from the weigh-ins Today already
  // keeps on disk — ONE cache read when a gate is set, never a listener
  // (ADR-0016: Train does not subscribe to weights for one line of text).
  // Null when the cache holds fewer than two readings in the week; the line
  // then omits the average and reads "not yet".
  const [sevenDayAvgLb, setSevenDayAvgLb] = useState<number | null>(null);
  const uid = user?.uid;
  // Keyed on the profile's own `dayBoundary` and derived from it in the
  // effect. It used a per-render `dayBoundaryOf(profile)` under an
  // eslint-disable (the object is rebuilt every render; the hour is what
  // matters), and the disable alone made React Compiler skip the whole view.
  const dayBoundary = profile?.dayBoundary;
  const travelPeriods = profile?.travelPeriods;
  useEffect(() => {
    if (!uid || gateLb == null) return;
    let cancelled = false;
    void readCache<Record<string, number>>(uid, 'weights').then((weights) => {
      if (cancelled || !weights) return;
      // Travel-day weigh-ins (another scale) are not the average (travel mode).
      const home = withoutTravelWeights(weights, travelPeriodsOf({ travelPeriods }));
      setSevenDayAvgLb(trailingAverageLb(home, 7, new Date(now), dayBoundaryOf({ dayBoundary }))?.avgLb ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [uid, gateLb, now, dayBoundary, travelPeriods]);
  // Which template to offer, and when each was last completed. Both are pure
  // and live in core (`train-plan.ts`); this screen only renders them.
  const nextUp = useMemo(
    () => nextTemplateUp(train.templates, train.recentSessions, now, {
      today: dayKeyAt(new Date(now), dayBoundaryOf({ dayBoundary })),
      periods: travelPeriodsOf({ travelPeriods }),
      boundary: dayBoundaryOf({ dayBoundary }),
    }),
    [train.templates, train.recentSessions, now, dayBoundary, travelPeriods],
  );
  // The inline exercise rows say what you last did there (S25 Train-9):
  // "Weight × reps" on every row told nobody anything.
  const inlineCatalog = useMemo(
    () => catalogByRecency(train.catalog.filter((e) => !e.pickerHidden), train.recentSessions).slice(0, CATALOG_INLINE).map((e) => {
      const style = e.logStyle ?? 'weight-reps';
      const sug = suggestProgression(previousHistory(train.recentSessions, { exerciseId: e.id ?? '' }), undefined, style);
      const last = lastHint(sug, style, t, unitSystem);
      // Spoken without the "×" (S25 r10): "last time 165 pounds for 8 reps".
      const spoken = lastHintA11y(sug, style, t, unitSystem, locale);
      return { e, sub: last ?? t('train.exNotLogged'), subA11y: spoken ?? t('train.exNotLogged') };
    }),
    [train.catalog, train.recentSessions, t, unitSystem, locale],
  );
  const lastByTemplate = useMemo(
    () => templateLastPerformed(train.recentSessions),
    [train.recentSessions],
  );
  // Archived templates (2026-10-24) leave the list for a collapsed section of
  // their own; they are never deleted, so their sessions keep their names.
  // A one-off past its day (core `isExpiredOneOff`) moves with them before
  // the archive write lands (`useTrain` writes it).
  const activeTemplates = useMemo(
    () => train.templates.filter((tp) => !isArchivedTemplate(tp) && !isExpiredOneOff(tp, today)),
    [train.templates, today],
  );
  // The lifter's own pace against the set-and-rest formula (core
  // `personalPace`, S25 r7 TRN-8): every formula estimate on the screen —
  // a starter's, a template never run — is scaled by it, so "≈ 32 min" for
  // 17 sets no longer sits beside "usually 61 min" for 9.
  const pace = useMemo(
    () => personalPace(
      train.templates,
      (id) => {
        const tp = train.templates.find((x) => x.id === id);
        return recentTemplateMinutes(id, train.recentSessions, tp ? plannedWorkingSets(tp) : undefined);
      },
      (id) => train.catalog.find((e) => e.id === id)?.muscles,
    ),
    [train.templates, train.recentSessions, train.catalog],
  );
  const archivedTemplates = useMemo(
    () => train.templates.filter((tp) => isArchivedTemplate(tp) || isExpiredOneOff(tp, today)),
    [train.templates, today],
  );
  // A new user's tab (UX r4 ignia-f-45-U-HIER-1-1): no template and no
  // workout. It offered six ways in — Starters twice, Build your own beside
  // "+ New" — with nothing above the rest. Now Starters is the one primary
  // (Next up), Empty workout · Log a run the one secondary row, the empty
  // Templates heading goes, and the hero and History copy name Starters.
  const fresh = train.templates.length === 0 && train.recentSessions.length === 0;

  function confirmDeleteSession(id: string, s: WorkoutSession) {
    // Long-press used to delete a logged workout outright — undiscoverable
    // AND unconfirmed, on the one surface where the data cannot be recovered.
    // The body names the workout and what goes with it — "Upper A · Fri, Aug
    // 7 (3 exercises · 12 sets)" — not just a date (train-ux H10, R43).
    confirm({
      title: t('train.deleteSessionTitle'),
      body: t('train.deleteSessionBody', { name: sessionLabel(s), sets: countsLine(sessionCounts(s), t) }),
      confirmText: t('train.delete'),
      destructive: true,
      onConfirm: () => {
        // `deleteSession` does not catch: an unhandled rejection here reached
        // Sentry as a crash and told the user nothing.
        train.deleteSession(id).catch((e) => {
          haptics.warning();
          captureError(e, { where: 'train.deleteSession' });
        });
      },
    });
  }

  const sessionLabel = (s: WorkoutSession) =>
    [(s.templateName && localizeSeedTemplateName(s.templateName, locale)) || t('train.workout'), formatDate(s.date, locale, { weekday: 'short', month: 'short', day: 'numeric' })].join(' · ');

  /** The load a session started now opens a template row at — read by the
   *  preview ("175 lb ↑ up from 170") and the editor ("Next session starts at
   *  175 lb"), so the two never show different numbers unexplained (S25 r14
   *  TRN-2). A deload session runs the template's own loads, and an L/R lift
   *  seeds each side from its own call: both keep the template's line. */
  const startLoadOf = (tplId: string | undefined, row: WorkoutTemplate['exercises'][number]) => {
    if (tplId && train.deload?.active && train.deload.remaining.includes(tplId)) return null;
    if (sidesOf(row).length >= 2) return null;
    const completed = train.recentSessions.filter((s) => s.status === 'completed');
    const catalog = train.engineCatalog ?? train.catalog;
    return sessionStartLoad(row, completed, catalog.find((e) => e.id === row.exerciseId) ?? null, tplId);
  };
  return (
    <Animated.ScrollView contentContainerStyle={[styles.body, { paddingBottom: tabTailBand(insets.bottom) }]} onScroll={onScroll} scrollEventThrottle={16} testID="train-start-scroll">
      {/* Outside the body's padding, so the row sits where the pinned one did. */}
      {header ? <View style={{ marginHorizontal: -space.xl, marginTop: -space.xl }}>{header}</View> : null}
      {/* Paused workouts (core `session-pause.ts`) come before anything new:
          resuming continues the same record. */}
      {(train.paused ?? []).map((p) => (
        <View key={p.id} style={{ marginBottom: space.md }}>
          <PausedSessionCard session={p} boundary={train.dayBoundary} onResume={() => void train.resumeSession(p.id!)} />
        </View>
      ))}
      {train.error ? (
        <View style={styles.errorRow} accessibilityRole="alert" accessibilityLiveRegion="polite">
          {/* A failed write is not a failed load: the tab still has its data
              and "Retry" means something different for each. */}
          <Text style={[styles.error, { flex: 1 }]}>
            {train.errorKind === 'save' ? t('train.workoutSaveErr') : t('train.loadErr')}
          </Text>
          {/* A save error here has nothing to retry — no workout is open, and
              the write that failed (a template, a delete) is not replayable
              from this screen — so it says Dismiss, which is what it does
              (Train re-score bug 7). A load error really is retried. */}
          <Touchable
            onPress={train.errorKind === 'save' ? train.clearError : onRetry}
            style={styles.errorBtn}
            accessibilityRole="button"
            testID="retry"
          >
            <Text style={styles.discardText}>
              {train.errorKind === 'save' ? t('common.dismiss') : t('common.retry')}
            </Text>
          </Touchable>
        </View>
      ) : null}

      {/* A state readout, same slot it has on Today (UX_AUDIT S18-12). */}
      <OfflineBanner />

      {/* Hero panel — the Today skeleton (ADR-0014 §7): workouts this week is
          the one big number; volume + top set live inside as chips. */}
      <Animated.View entering={enterUp(0)}>
        <Animated.View style={[styles.heroPanel, heroPulse]} testID="train-hero">
          {/* A rolling window, named as one: it said "This week" over
              `now - 7 days` (train-ux H-N5), as Trends did until it changed. */}
          <Text style={styles.heroCaption} accessibilityRole="header">{t('train.last7Days')}</Text>
          <View style={styles.hero}>
            <CountUpText
              value={stats.count}
              style={styles.heroValue}
              accessibilityLabel={`${stats.count} ${stats.count === 1 ? t('train.workoutUnit') : t('train.workoutsUnit')}`}
              testID="week-workouts"
            />
            {/* Capped like the number beside it (CountUpText, 1.4×): at AX5 the
                uncapped word reached ~62 pt in a row that does not wrap
                (train-ux H11). Trends caps the same element. */}
            <Text style={styles.heroUnit} maxFontSizeMultiplier={1.4} numberOfLines={1}>
              {stats.count === 1 ? t('train.workoutUnit') : t('train.workoutsUnit')}
            </Text>
          </View>
          {stats.count === 0 ? (
            <Text style={styles.heroHint}>{t(fresh ? 'train.weekEmptyNew' : 'train.weekEmpty')}</Text>
          ) : (
            <View style={styles.heroChips}>
              {stats.volume > 0 ? (
                <Text style={[styles.trendChip, blockChips && styles.trendChipBlock]} testID="hero-volume">
                  {t('train.weekVolume')}  <Text style={styles.trendChipValue}>{formatLoad(stats.volume, unitSystem, 0)}</Text>
                </Text>
              ) : null}
              {/* The week's heaviest working set AND whose it was: a bare
                  "Top set 235 lb" did not say which lift, and it was the
                  all-time number inside a 7-day panel (train-ux H-N4). Its
                  reps and a plain name since S25 r11 TRN-6: "Heaviest set ·
                  Back Squat 235 lb × 8" — "top set" was jargon, and a load
                  with no reps was half a set. */}
              {stats.topSet ? (
                <Text style={[styles.trendChip, blockChips && styles.trendChipBlock]} testID="hero-top-set">
                  {t('train.topSet')} · {localizeSeedExerciseName(stats.topSet.name, locale)}  <Text style={styles.trendChipValue}>
                    {formatLoad(stats.topSet.weight, unitSystem, 0)}
                    {stats.topSet.reps != null && stats.topSet.reps > 0 ? ` × ${stats.topSet.reps}` : ''}
                  </Text>
                </Text>
              ) : null}
            </View>
          )}
          {/* The week by muscle, inside the panel it drills into (S25 round 2,
              Train-10): a lone "Sets per muscle" link floated between the
              start links and Templates, and pushed the first template card
              under the tab bar. */}
          {audit.clusters > 0 || audit.straightSets > 0 || plansVolume ? (
            <Touchable
              style={[styles.heroLink, wideLink && styles.heroLinkWide]}
              onPress={() => setVolumeOpen(true)}
              accessibilityRole="button"
              accessibilityLabel={t('train.volume.open')}
              testID="weekly-volume-open"
            >
              <Ionicons name="stats-chart-outline" size={Math.round(16 * linkGlyph)} color={colors.heroText} testID="weekly-volume-icon" />
              <Text style={[styles.heroLinkText, styles.heroLinkTextShrink, wideLink && styles.heroLinkTextFill]}>{t('train.volume.open')}</Text>
              <Ionicons name="chevron-forward" size={Math.round(14 * linkGlyph)} color={colors.heroMuted} testID="weekly-volume-chevron" />
            </Touchable>
          ) : null}
        </Animated.View>
      </Animated.View>

      {/* The one question a training home screen exists to answer. The
          full-width primary here used to be "Start workout", which starts an
          EMPTY session — the rarest path anyone takes, given the most
          prominent control on the tab. */}
      {/* What the trip or the away week says about today, BEFORE the button
          that starts a barbell session (S25 r14 F1, F8). */}
      {trip ? <TripTrainNote trip={trip} altitude={altitude} onLogWalk={() => { haptics.tap(); void train.startCardioWorkout('walk'); }} /> : <HomePlanWeekCard now={now} onStartEmpty={() => { haptics.tap(); void train.startWorkout(); }} />}

      {nextUp ? (
        <NextUpCard
          // An altitude-rest day (Today: "walk only for the first 2–3 days"),
          // or a home-plan week note ("No-gym week", S25 r15 N4): Start
          // stays, but as the secondary choice.
          demoted={startDemoted({ trip, altitude, plan: homePlan, today })}
          demotedWhy={trip && altitude ? 'altitude' : 'noGym'}
          // A plan training day wins over "done yesterday, rest" (S25 r15 R1).
          planDay={!trip && planTrainingDay(homePlan, today)}
          next={nextUp}
          // A deload week names itself on the card that starts it.
          tag={nextUp.template.id && train.deload?.active && train.deload.remaining.includes(nextUp.template.id)
            ? t('train.deload.tag')
            : templateTag(nextUp.template, train.drafts, t, locale)?.text}
          othersBelow={activeTemplates.some((tp) => tp.id !== nextUp.template.id)}
          onStart={() => train.startFromTemplate(nextUp.template)}
          onEdit={() => setEditing(nextUp.template)}
        />
      ) : (
        // The ONE "no templates yet" on the screen: the Templates section
        // below printed the same sentence a second time (Train review item 10).
        <View style={styles.nextCard} testID="next-up-empty">
          <Text style={styles.nextCaption} accessibilityRole="header">{t('train.nextUp')}</Text>
          {/* A new user's hero already says "No workouts yet — pick a starter
              below" (UX r5 ignia-f-45-U-HIER-3-1): the screen says it once. */}
          {fresh ? null : <Text style={styles.nextMeta} testID="next-up-no-templates">{t('train.noTemplates')}</Text>}
          <Touchable
            style={styles.startBtn}
            onPress={() => setStartersOpen(true)}
            accessibilityRole="button"
            testID="next-up-starters"
          >
            <Text style={styles.startBtnText}>{t('train.starters')}</Text>
          </Touchable>
          {/* The other way in, beside the starters (J4): someone who already
              has a plan should not have to clone one to delete it. */}
          <Touchable
            style={[styles.textAction, { alignSelf: 'center' }]}
            onPress={() => setEditing({})}
            accessibilityRole="button"
            testID="next-up-build-own"
          >
            <Text style={styles.sectionAction}>{t('train.buildOwn')}</Text>
          </Touchable>
        </View>
      )}

      {/* Program v2.1: a deload on its trigger, and loads left behind. */}
      <ProgramSignals train={train} plannedTemplates={plannedTemplates} now={now} />

      {/* Demoted, not removed. An empty session and a bare run are both real
          things to want; neither is what you came to the tab to do. "Log a
          run" is the cardio-only start the hook had and nothing called
          (Train review item 8, ADR-0025). */}
      <View style={[styles.secondaryRow, stackLinks && styles.secondaryRowStacked]} testID="train-secondary-row">
        {/* Not while a home-plan week note is on (S25 r20 V19-1): its card's
            filled "Start a bodyweight workout" IS an empty workout. */}
        {!trip && activeHomeNotes(homePlan, today).length > 0 ? null : (
        <Touchable
          style={styles.secondaryBtn}
          onPress={() => {
            haptics.tap();
            void train.startWorkout();
          }}
          accessibilityRole="button"
          testID="start-workout"
        >
          <Text style={styles.secondaryLink}>{t('train.startEmpty')}</Text>
        </Touchable>
        )}
        <Touchable
          style={styles.secondaryBtn}
          onPress={() => {
            haptics.tap();
            void train.startCardioWorkout('run');
          }}
          accessibilityRole="button"
          testID="start-run"
        >
          <Text style={styles.secondaryLink}>{t('train.logRun')}</Text>
        </Touchable>
      </View>

      {audit.clusters > 0 ? (
        <View style={styles.auditWrap} testID="cluster-audit">
          <Touchable
            style={styles.auditLine}
            onPress={() => setAuditOpen((o) => !o)}
            accessibilityRole="button"
            accessibilityState={{ expanded: auditOpen }}
            testID="cluster-audit-toggle"
          >
            <Text style={styles.auditTitle}>{t('train.audit.title')}</Text>
            <Text style={styles.auditLineText}>
              {'  '}
              {waiver
                ? t('train.audit.waived', { n: audit.clusters })
                : t('train.audit.summary', {
                    n: audit.clusters,
                    inRange: audit.muscles.filter((m) => m.status === 'in-range').length,
                    total: audit.muscles.length,
                  })}
            </Text>
            <Ionicons name={auditOpen ? 'chevron-up' : 'chevron-down'} size={16} color={colors.faint} />
          </Touchable>
          {auditOpen ? (
            <>
              <View style={styles.auditRow}>
                {audit.muscles.map((m) => (
                  <View
                    key={m.head ?? m.muscle}
                    style={[styles.auditChip, m.status !== 'in-range' && !(waiver && m.status === 'below') && styles.auditChipOff]}
                    testID={`cluster-audit-${m.head ?? m.muscle}`}
                  >
                    <Text style={styles.auditMuscle}>{t((m.head ? `train.muscleCredit.${m.head}` : `train.muscle.${m.muscle}`) as I18nKey)}</Text>
                    <Text style={styles.auditCount}>
                      {m.clusters} · {t(m.status === 'below' ? (waiver ? 'train.audit.belowWaived' : 'train.audit.below') : m.status === 'above' ? 'train.audit.above' : 'train.audit.inRange')}
                    </Text>
                  </View>
                ))}
              </View>
              <Text style={styles.auditHint}>
                {audit.unattributed.length > 0
                  ? t('train.audit.unattributed', { names: audit.unattributed.join(', ') })
                  : waiver ? `${waiver.label}${waiver.note ? ` — ${waiver.note}` : ''}` : t('train.audit.hint')}
              </Text>
              {waiver ? null : (
                <VolumeCalls
                  phase={phase}
                  calls={calls}
                  gateLb={gateLb}
                  sevenDayAvgLb={sevenDayAvgLb}
                />
              )}
            </>
          ) : null}
        </View>
      ) : null}
      {/* This week by muscle — hard sets or myo-rep clusters (primary 1.0,
          secondary 0.5) beside the plan, and each session's totals; reachable
          on an empty week too when the plan has work, where it says so. */}
      <WeeklyVolumeSheet
        visible={volumeOpen}
        onClose={() => setVolumeOpen(false)}
        sessions={train.recentSessions}
        catalog={train.catalog}
        templates={plannedTemplates}
      />

      {fresh ? null : (
      <View style={styles.sectionHead}>
        {/* Never split inside the word (UX r5 ignia-t-train-P-IOS-01-2: AX5
            drew "Template / s"); Starters / + New wrap below it. */}
        <Heading level="h3" inset={SECTION_INSET} style={styles.sectionTitle} testID="templates-heading">{t('train.templates')}</Heading>
        <View style={styles.sectionActions}>
          <Touchable
            style={styles.textAction}
            onPress={() => setStartersOpen(true)}
            accessibilityRole="button"
            testID="browse-starters"
          >
            <Text style={styles.sectionAction}>{t('train.starters')}</Text>
          </Touchable>
          <Touchable
            style={styles.textAction}
            onPress={() => setEditing({})}
            accessibilityRole="button"
            accessibilityLabel={t('train.newTemplateTitle')}
            testID="new-template"
          >
            <Ionicons name="add" size={18} color={colors.teal} />
            <Text style={styles.sectionAction}>{t('train.newTemplate')}</Text>
          </Touchable>
        </View>
      </View>
      )}
      {activeTemplates.length > 0 ? (
        <View style={styles.list}>
          {activeTemplates.map((tpl) => (
            <TemplateCard
              key={tpl.id}
              tpl={tpl}
              last={tpl.id ? lastByTemplate[tpl.id] : undefined}
              daysAgo={tpl.id && lastByTemplate[tpl.id] ? daysAgoIn(lastByTemplate[tpl.id]!, now, dayBoundaryOf({ dayBoundary })) : null}
              isNextUp={nextUp != null && nextUp.template.id === tpl.id}
              pace={pace}
              train={train}
              onEdit={setEditing}
              onPreview={openPreview}
            />
          ))}
        </View>
      ) : null}
      {archivedTemplates.length > 0 ? (
        <ArchivedTemplates templates={archivedTemplates} last={lastByTemplate} train={train} />
      ) : null}

      <DraftsSection train={train} />

      {/* The catalog: a few rows inline, the rest in the library sheet (Train
          review item 32). Above History, not under it: each lift's records and
          e1RM trend are the progress view, and ten history rows buried them
          at the very bottom of the tab (train-ux J16). The inline rows are also the fallback if the
          revived sheet misbehaves on a device — see `ExerciseLibrarySheet`. */}
      {train.catalog.length ? (
        <>
          <View style={styles.sectionHead}>
            <Heading level="h3" inset={SECTION_INSET} style={styles.sectionTitle}>{t('train.exercises')}</Heading>
            {train.catalog.length > CATALOG_INLINE ? (
              <Touchable
                style={styles.textAction}
                onPress={() => setLibraryOpen(true)}
                accessibilityRole="button"
                testID="browse-exercises"
              >
                <Text style={styles.sectionAction}>{t('train.showAll', { n: train.catalog.length })}</Text>
              </Touchable>
            ) : null}
          </View>
          <View style={styles.list}>
            {inlineCatalog.map(({ e, sub, subA11y }) => (
              <Pressable
                key={e.id}
                style={[styles.exLibRow, rippleClip(styles.exLibRow)]}
                android_ripple={TRAIN_RIPPLE}
                onPress={() => setDetailEx(e)}
                accessibilityRole="button"
                accessibilityLabel={`${localizeSeedExerciseName(e.name, locale, e.seedKey)}, ${subA11y}`}
                testID={`exercise-${e.id}`}
              >
                <View style={styles.exLibRowLine}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.histDate}>{localizeSeedExerciseName(e.name, locale, e.seedKey)}</Text>
                    <Text style={styles.histSub}>{sub}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.muted} />
                </View>
              </Pressable>
            ))}
          </View>
        </>
      ) : null}

      {/* Not on a new user's tab (UX r5 ignia-t-train-U-HIER-3-1): the hero
          already says "No workouts yet", and History said it again under the
          same Starters button. It appears with the first workout. */}
      {fresh ? null : (
      <Heading level="h3" inset={SECTION_INSET} style={styles.sectionTitle} testID="history-heading">{t('train.history')}</Heading>
      )}
      {fresh ? null : train.recentSessions.length === 0 ? (
        <Text style={styles.empty}>{t('train.noWorkouts')}</Text>
      ) : (
        <View style={styles.list}>
          {train.recentSessions.slice(0, HISTORY_INLINE).map((s) => (
            <SessionRow
              key={s.id}
              session={s}
              onOpen={openDetail}
              onEdit={train.reopenSession}
              onShare={onShare}
              onDelete={(id) => confirmDeleteSession(id, s)}
            />
          ))}
          {train.recentSessions.length > HISTORY_INLINE ? (
            <Touchable
              style={styles.showAllBtn}
              onPress={() => setHistoryOpen(true)}
              accessibilityRole="button"
              testID="history-show-all"
            >
              <Text style={styles.sectionAction}>{t('train.showAll', { n: train.recentSessions.length })}</Text>
            </Touchable>
          ) : null}
        </View>
      )}

      <TemplateEditorModal
        visible={editing !== null}
        train={train}
        template={editing && 'id' in editing ? (editing as WorkoutTemplate) : null}
        onClose={() => setEditing(null)}
        startLoad={(row) => startLoadOf(editing && 'id' in editing ? (editing as WorkoutTemplate).id : undefined, row)}
      />
      <ExerciseDetailSheet
        visible={detailEx !== null}
        exercise={detailEx}
        train={train}
        onClose={() => setDetailEx(null)}
      />
      <StarterTemplatesSheet
        visible={startersOpen}
        train={train}
        onClose={() => setStartersOpen(false)}
        pace={pace}
        // The toast's "Edit" opens the clone straight in the editor (H9/T19).
        onEditTemplate={(tpl) => setEditing(tpl)}
      />
      <ExerciseLibrarySheet
        visible={libraryOpen}
        catalog={train.catalog}
        onClose={() => setLibraryOpen(false)}
        onOpenExercise={(e) => {
          setLibraryOpen(false);
          afterSheet(() => setDetailEx(e));
        }}
        onAddSeed={async (seed) => {
          await train.addLibraryExercise(seed);
        }}
      />
      <TemplatePreviewSheet
        visible={previewOpen}
        tpl={preview?.tpl ?? null}
        sub={preview?.sub ?? ''}
        lastSets={(id) => previousSets(exerciseHistory(train.recentSessions, id))}
        startLoad={(row) => startLoadOf(preview?.tpl.id, row)}
        onClose={() => setPreviewOpen(false)}
        onStart={(tpl) => {
          haptics.tap();
          setPreviewOpen(false);
          // Starting unmounts this screen: the sheet goes first.
          afterSheet(() => void train.startFromTemplate(tpl));
        }}
        onEdit={(tpl) => {
          setPreviewOpen(false);
          afterSheet(() => setEditing(tpl));
        }}
      />
      <SessionDetailSheet
        visible={detailOpen}
        session={detail}
        history={train.recentSessions}
        onClose={() => setDetailOpen(false)}
        onEdit={(s) => {
          setDetailOpen(false);
          afterSheet(() => train.reopenSession(s));
        }}
        onShare={(s) => {
          setDetailOpen(false);
          afterSheet(() => onShare(s));
        }}
        onDelete={(s) => {
          if (!s.id) return;
          const id = s.id;
          setDetailOpen(false);
          afterSheet(() => confirmDeleteSession(id, s));
        }}
      />
      <HistorySheet
        visible={historyOpen}
        sessions={train.recentSessions}
        onClose={() => setHistoryOpen(false)}
        onOpen={(s) => {
          setHistoryOpen(false);
          // One sheet at a time: the list goes first (see `afterSheet`).
          afterSheet(() => openDetail(s));
        }}
        onEdit={(s) => {
          setHistoryOpen(false);
          // Reopening swaps this screen for the live session; the sheet goes
          // first (see `afterSheet`).
          afterSheet(() => train.reopenSession(s));
        }}
        onShare={onShare}
        onDelete={(s) => {
          if (!s.id) return;
          const id = s.id;
          setHistoryOpen(false);
          afterSheet(() => confirmDeleteSession(id, s));
        }}
      />
    </Animated.ScrollView>
  );
}

/**
 * One template on the home screen: an edit button (its name, its first
 * exercises, when it was last done), a Start, and the engine's calls for its
 * next session.
 *
 * "Next session" is a SIBLING of the edit button. It was nested inside the
 * Pressable, and VoiceOver focused the outer control and never reached the
 * inner one (Train review bug 9); the edit button had no role or label
 * either.
 */
const TemplateCard = memo(function TemplateCard({
  tpl,
  last,
  daysAgo,
  isNextUp = false,
  pace = null,
  train,
  onEdit,
  onPreview,
}: {
  tpl: WorkoutTemplate;
  last: Date | undefined;
  /** Days since `last`, in the user's days — for the one "last done" form. */
  daysAgo: number | null;
  /** Next up already offers this template's Start (S25 Train-9): the card
   *  drops its own, so the screen has one Start per template. */
  isNextUp?: boolean;
  /** The lifter's pace against the formula (core `personalPace`). */
  pace?: number | null;
  train: TrainState;
  onEdit: (tpl: WorkoutTemplate) => void;
  /** The card's tap: the read-only preview with Start and Edit (S25 r4 TR-2). */
  onPreview: (tpl: WorkoutTemplate, sub: string) => void;
}) {
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  // The ⋯ fallback sheet, where neither the context menu nor the native
  // pull-down exists (an older Android binary).
  const [menuOpen, setMenuOpen] = useState(false);
  const names = templateExerciseNames(tpl, t, 3, locale);
  // A cloned starter's name in the app's current language while untouched.
  const tplName = localizeSeedTemplateName(tpl.name, locale, tpl.seedKey);
  // A superset draft running on this template (2026-10-11): said on the card,
  // with the way back in its menu — not only in a Drafts list further down.
  // A superset draft switched on here — not a Program v2 one: a program's
  // templates switch together, from Settings, never one card at a time.
  const activeDraft = train.drafts.find((d) => d.status === 'active' && d.draftOf === tpl.id && !d.program);
  const tag = templateTag(tpl, train.drafts, t, locale);
  const draftActions = useDraftActions(train);
  const stacked = useWindowDimensions().fontScale >= CARD_STACK_FONT_SCALE;
  // "3 exercises · 12 sets · last Tue". The counts alone could not tell you
  // which of four templates you are due for, which is the question the list
  // is actually being scanned for.
  // "≈ 60 min": what this template has been taking — the median of its last
  // three sessions (core `recentTemplateMinutes`, S25 r5 TR-11: the card said
  // "≈ 18 min" for an Upper A that last ran 59) — else its stated length
  // (`expectedMin`, 2026-11-18), else the app's set-and-rest estimate.
  // A measured figure says so — "usually 59 min" (S25 r6 TR-7): "≈ 61 min"
  // for 9 sets sat beside a starter's formula "≈ 32 min" for 17 and read as
  // the same kind of number.
  // Only sessions that did most of the template count (UX r4 U-OTHER-1): two
  // 1-set runs said "usually 5 min" for a 9-set, 59-minute Upper A.
  const plannedWorking = useMemo(() => plannedWorkingSets(tpl), [tpl]);
  const usual = useMemo(
    () => (tpl.id ? recentTemplateMinutes(tpl.id, train.recentSessions, plannedWorking) : null),
    [tpl.id, train.recentSessions, plannedWorking],
  );
  const minutes = useMemo(
    () => usual
      ?? tpl.expectedMin
      ?? atPace(estimateTemplateDuration(tpl, (id) => train.catalog.find((e) => e.id === id)?.muscles).minutes, pace),
    [usual, tpl, train.catalog, pace],
  );
  const minutesText = usual != null
    ? t('train.tplMinutesUsual', { d: durationMinutes(usual, t) })
    : t('train.tplMinutes', { d: durationMinutes(minutes, t) });
  // "last done yesterday", in the Next up card's words (S25 round 2, Train-11).
  const sub = `${templateSummary(tpl, t)} · ${minutes > 0 ? `${minutesText} · ` : ''}${
    lastDoneText(daysAgo, last, t, locale)
  }`;
  const start = () => {
    haptics.tap();
    void train.startFromTemplate(tpl);
  };
  // Duplicate and Delete were reachable only from inside the editor; the
  // system menu puts them, Start and Edit on the card itself (Train re-score,
  // platform). VoiceOver reaches Start and Edit as the card's own buttons.
  function duplicate() {
    const { id: _id, createdAt: _c, updatedAt: _u, archivedAt: _a, ...draft } = tpl;
    train
      .saveTemplate({ ...draft, name: t('train.copyName', { name: tplName }).slice(0, 100) })
      .then(() => showToast(t('train.templateDuplicated'), { testID: 'train-toast' }))
      .catch((e) => {
        haptics.warning();
        showToast(t('train.exerciseSaveErr'), { testID: 'train-toast' });
        captureError(e, { where: 'train.duplicateTemplate' });
      });
  }
  function askDelete() {
    if (!tpl.id) return;
    const id = tpl.id;
    confirm({
      // Named (train-ux H10): "Delete Upper A?", not "Delete this template?".
      title: t('train.deleteTemplateTitle', { name: tplName }),
      body: [t('train.deleteTemplateBody'), ...(activeDraft ? [t('train.drafts.deleteActiveWarn', { name: tplName })] : [])].join('\n\n'),
      confirmText: t('train.delete'),
      destructive: true,
      onConfirm: () => {
        // Its active draft goes too, in the SAME batch — otherwise it lives on,
        // invisible, or (if the template delete failed) the way back is gone.
        train.deleteTemplate(id, activeDraft?.id).catch((e) => {
          haptics.warning();
          showToast(t('train.templateDeleteErr'), { testID: 'train-toast' });
          captureError(e, { where: 'train.deleteTemplate' });
        });
      },
    });
  }
  // Archive (2026-10-24): out of the list and the rotation, never deleted —
  // the reversible answer to "I'm not running this any more".
  function archive() {
    if (!tpl.id) return;
    train
      .archiveTemplate(tpl.id)
      .then(() => showToast(t('train.templateArchived'), { testID: 'train-toast' }))
      .catch((e) => {
        haptics.warning();
        showToast(t('train.templateArchiveErr'), { testID: 'train-toast' });
        captureError(e, { where: 'train.archiveTemplate' });
      });
  }
  // Off iOS the context menu renders only its child, so Duplicate and Delete
  // were buried in the editor again on Android (Train re-score 3). There they
  // ride on a ⋯ beside Start — the system PopupMenu, or the menu sheet on a
  // binary without it. Start and Edit are already the card's own buttons.
  const menuActions: ExerciseMenuAction[] = [
    ...(activeDraft ? [{ key: 'revert-supersets', icon: 'arrow-undo-outline' as const, labelKey: 'train.drafts.revert' as const, onPress: () => draftActions.revert(activeDraft) }] : []),
    { key: 'duplicate', icon: 'copy-outline', labelKey: 'train.duplicate', onPress: duplicate },
    { key: 'archive', icon: 'archive-outline', labelKey: 'train.archive', onPress: archive },
    { key: 'delete', icon: 'trash-outline', labelKey: 'train.delete', destructive: true, onPress: askDelete },
  ];
  const menuBtn = CONTEXT_MENUS ? null : (
    <MenuButton
      style={styles.headerIconBtn}
      title={tplName}
      actions={toMenuButtonActions(menuActions, t)}
      accessibilityLabel={t('train.templateMenuA11y', { name: tplName })}
      testID={`template-menu-${tpl.id}`}
      iconColor={colors.muted}
      onFallbackPress={() => setMenuOpen(true)}
    />
  );
  const startBtn = isNextUp ? null : (
    <Touchable
      style={styles.tplStart}
      onPress={start}
      accessibilityRole="button"
      accessibilityLabel={t('train.startNamed', { name: tplName })}
      testID={`start-template-${tpl.id}`}
    >
      <Text style={styles.tplStartText}>{t('train.startTpl')}</Text>
    </Touchable>
  );
  // The whole card is the menu's target, as a row is in every other list
  // here: wrapping only the name button put a native view with no flex between
  // it and the row, and the Start button lost its place at the edge.
  return (
    <ContextMenu
      title={tplName}
      preview={<TemplatePreview tpl={tpl} sub={sub} />}
      previewSize={{ width: PREVIEW_WIDTH, height: templatePreviewHeight(tpl) }}
      onPreviewPress={() => onPreview(tpl, sub)}
      actions={[
        { key: 'start', title: t('train.startTpl'), icon: 'play', onPress: start },
        { key: 'edit', title: t('common.edit'), icon: 'pencil', onPress: () => onEdit(tpl) },
        ...(activeDraft ? [{ key: 'revert-supersets', title: t('train.drafts.revert'), icon: 'arrow.uturn.backward', onPress: () => draftActions.revert(activeDraft) }] : []),
        { key: 'duplicate', title: t('train.duplicate'), icon: 'plus.square.on.square', onPress: duplicate },
        { key: 'archive', title: t('train.archive'), icon: 'archivebox', onPress: archive },
        { key: 'delete', title: t('train.delete'), icon: 'trash', destructive: true, onPress: askDelete },
      ]}
    >
    <View style={styles.tplCard} testID={`template-${tpl.id}`}>
      <View style={styles.tplCardTop}>
        <Pressable
          style={styles.tplMain}
          android_ripple={TRAIN_RIPPLE}
          // The preview, not the editor (S25 r4 TR-2): Start is its primary
          // action and Edit its second. The testID keeps its old name — the
          // Maestro flows reach the editor through it, then the preview's Edit.
          onPress={() => onPreview(tpl, sub)}
          accessibilityRole="button"
          // State AND content belong in the label; a hint only says what the
          // action does. The counts, exercises and last date sat in the hint,
          // so anyone with hints off never heard them (train-ux H8).
          accessibilityLabel={[tplName, tag?.text, sub, names]
            .filter(Boolean)
            .join(', ')}
          accessibilityHint={t('train.tplPreviewHint')}
          // The editor stays one action away for a screen reader too.
          accessibilityActions={[
            { name: 'edit', label: t('train.editTemplate') },
            ...(activeDraft ? [{ name: 'revert', label: t('train.drafts.revertA11y', { name: tplName }) }] : []),
          ]}
          onAccessibilityAction={(e) => {
            if (e.nativeEvent.actionName === 'edit') onEdit(tpl);
            if (e.nativeEvent.actionName === 'revert' && activeDraft) draftActions.revert(activeDraft);
          }}
          testID={`edit-template-${tpl.id}`}
        >
          {/* A chevron where nothing else on the card's edge says "tap"
              (S25 r3 TR-15): the Next-up template has no Start of its own. */}
          <View style={styles.tplMainRow}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.histDate}>{tplName}</Text>
              {tag ? (
                <Text style={styles.supersetTag} testID={`template-${tag.kind}-${tpl.id}`}>{tag.text}</Text>
              ) : null}
              {/* One line beside Start; in full once Start has its own row. */}
              {names ? <Text style={styles.tplExNames} numberOfLines={stacked ? undefined : 1} testID={`template-names-${tpl.id}`}>{names}</Text> : null}
              <Text style={styles.histSub}>{sub}</Text>
            </View>
            {startBtn == null ? (
              <Ionicons name="chevron-forward" size={18} color={colors.muted} testID={`template-chevron-${tpl.id}`} />
            ) : null}
          </View>
        </Pressable>
        {stacked ? null : menuBtn}
        {stacked ? null : startBtn}
      </View>
      {/* Accessibility sizes: Start (and the ⋯) under the text, not beside
          it — beside a fixed button "Romanian De…" was all that fit
          (train-ux H-N10, R12). */}
      {stacked ? (
        <View style={[styles.tplCardTop, { marginTop: space.sm }]} testID={`template-actions-row-${tpl.id}`}>
          {startBtn}
          <View style={{ flex: 1 }} />
          {menuBtn}
        </View>
      ) : null}
      {/* The way back from supersets, visible on every platform — on iOS the
          card's menu is a long-press nobody finds. */}
      {activeDraft ? (
        <Touchable
          style={styles.tplNextToggleBtn}
          onPress={() => draftActions.revert(activeDraft)}
          accessibilityRole="button"
          accessibilityLabel={t('train.drafts.revertA11y', { name: tplName })}
          testID={`template-switch-back-${tpl.id}`}
        >
          <Text style={styles.tplNextToggle}>{t('train.drafts.revert')}</Text>
        </Touchable>
      ) : null}
      {/* No "See next weights" toggle (S25 r7 TRN-1): the preview a tap opens
          lists each lift at the load the session will open at, from the same
          call, and the session card says why. */}
      {CONTEXT_MENUS ? null : (
        <ExerciseMenuSheet
          visible={menuOpen}
          name={tplName}
          actions={menuActions}
          onClose={() => setMenuOpen(false)}
          testIDPrefix={`template-menu-${tpl.id}`}
        />
      )}
    </View>
    </ContextMenu>
  );
});

/**
 * The archived templates (2026-10-24), collapsed under "Archived (n)". Each
 * row names the template and when it last ran, with one action: Unarchive.
 * No Start here on purpose — an archived template is one you said you are not
 * running; bring it back first.
 */
function ArchivedTemplates({
  templates,
  last,
  train,
}: {
  templates: readonly WorkoutTemplate[];
  last: Record<string, Date>;
  train: TrainState;
}) {
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  function unarchive(id: string) {
    train
      .unarchiveTemplate(id)
      .then(() => showToast(t('train.templateUnarchived'), { testID: 'train-toast' }))
      .catch((e) => {
        haptics.warning();
        showToast(t('train.templateArchiveErr'), { testID: 'train-toast' });
        captureError(e, { where: 'train.unarchiveTemplate' });
      });
  }
  // Every archived template sharing a tag, back in one tap (2026-11-18: the
  // "travel kit" for the next trip).
  function unarchiveTag(ids: string[]) {
    Promise.all(ids.map((id) => train.unarchiveTemplate(id)))
      .then(() => showToast(t('train.templateUnarchived'), { testID: 'train-toast' }))
      .catch((e) => {
        haptics.warning();
        showToast(t('train.templateArchiveErr'), { testID: 'train-toast' });
        captureError(e, { where: 'train.unarchiveTag' });
      });
  }
  const tagGroups = archivedByTag(templates);
  return (
    <View testID="archived-templates">
      <Touchable
        style={styles.textAction}
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        testID="archived-templates-toggle"
      >
        <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={16} color={colors.muted} />
        <Text style={styles.histSub}>{t('train.archivedSection', { n: templates.length })}</Text>
      </Touchable>
      {open ? (
        <View style={styles.list}>
          <Text style={styles.histSub}>{t('train.archivedHint')}</Text>
          {tagGroups.map((g) => (
            <Touchable
              key={g.tag}
              style={styles.textAction}
              onPress={() => unarchiveTag(g.templates.map((x) => x.id as string))}
              accessibilityRole="button"
              testID={`unarchive-tag-${g.tag}`}
            >
              <Ionicons name="pricetag-outline" size={16} color={colors.muted} />
              <Text style={styles.sectionAction}>{t('train.unarchiveTag', { tag: g.tag, n: g.templates.length })}</Text>
            </Touchable>
          ))}
          {templates.map((tpl) => {
            const at = tpl.id ? last[tpl.id] : undefined;
            return (
              <View key={tpl.id} style={styles.tplCard} testID={`archived-template-${tpl.id}`}>
                <View style={styles.tplCardTop}>
                  <View style={styles.tplMain}>
                    <Text style={styles.histDate}>{localizeSeedTemplateName(tpl.name, locale, tpl.seedKey)}</Text>
                    {tpl.tags?.length ? <Text style={styles.histSub}>{tpl.tags.join(' · ')}</Text> : null}
                    <Text style={styles.histSub}>
                      {at ? t('train.tplLast', { day: formatDate(at, locale, { month: 'short', day: 'numeric' }) }) : t('train.nextNever')}
                    </Text>
                  </View>
                  {tpl.id ? (
                    <Touchable
                      style={styles.textAction}
                      onPress={() => unarchive(tpl.id as string)}
                      accessibilityRole="button"
                      accessibilityLabel={t('train.unarchiveA11y', { name: localizeSeedTemplateName(tpl.name, locale, tpl.seedKey) })}
                      testID={`unarchive-template-${tpl.id}`}
                    >
                      <Text style={styles.sectionAction}>{t('train.unarchive')}</Text>
                    </Touchable>
                  ) : null}
                </View>
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

/** The context-menu previews' width, as Today's entry preview. */
const PREVIEW_WIDTH = 320;
/** Exercise lines a preview lists before "+N more". */
const PREVIEW_LINES = 6;
const templatePreviewHeight = (tpl: WorkoutTemplate) =>
  96 + 26 * Math.min(tpl.exercises.length, PREVIEW_LINES) + (tpl.exercises.length > PREVIEW_LINES ? 26 : 0);
const sessionPreviewHeight = (s: WorkoutSession) =>
  108 + 40 * Math.min(s.exercises.length, PREVIEW_LINES) + (s.exercises.length > PREVIEW_LINES ? 26 : 0);

/** A template, opened up: every exercise with its planned set count. */
function TemplatePreview({ tpl, sub }: { tpl: WorkoutTemplate; sub: string }) {
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createStyles);
  const shown = tpl.exercises.slice(0, PREVIEW_LINES);
  const more = tpl.exercises.length - shown.length;
  return (
    <View style={styles.preview}>
      <Text style={styles.previewTitle} numberOfLines={1}>{localizeSeedTemplateName(tpl.name, locale, tpl.seedKey)}</Text>
      <Text style={styles.histSub}>{sub}</Text>
      {shown.map((e, i) => (
        <View key={`${e.exerciseId}-${i}`} style={styles.previewRow}>
          <Text style={styles.previewName} numberOfLines={1}>{localizeSeedExerciseName(e.name, locale)}</Text>
          <Text style={styles.previewMeta}>
            {/* Counted the way the editor's card counts them: a myo-reps
                block is one cluster, not three sets (train-ux E-N2). */}
            {setCountText(t, locale, e.plannedSets ?? [])}
          </Text>
        </View>
      ))}
      {more > 0 ? <Text style={styles.histSub}>{t('train.tplMore', { n: more })}</Text> : null}
    </View>
  );
}

/** A logged workout, opened up: each exercise with its working sets. */
function SessionPreview({ session: s, date, vol }: { session: WorkoutSession; date: string; vol: string | null }) {
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createStyles);
  const unitSystem = useUnitSystem();
  const shown = s.exercises.slice(0, PREVIEW_LINES);
  const more = s.exercises.length - shown.length;
  return (
    <View style={styles.preview}>
      <Text style={styles.previewTitle} numberOfLines={1}>{(s.templateName && localizeSeedTemplateName(s.templateName, locale)) || t('train.workout')}</Text>
      <Text style={styles.histSub}>{[date, vol].filter(Boolean).join(' · ')}</Text>
      {shown.map((e, i) => (
        <View key={`${e.exerciseId}-${i}`} style={styles.previewBlock}>
          {/* Not `previewName` alone: its `flex: 1` is for the template
              preview's ROW; in this column it sized every name to 0 and the
              menu preview listed numbers with no lifts (train-ux H-N1). */}
          <Text style={[styles.previewName, styles.previewBlockName]} numberOfLines={1} testID={`session-preview-name-${i}`}>{localizeSeedExerciseName(e.name, locale)}</Text>
          <Text style={styles.previewMeta} numberOfLines={1}>
            {setLine(e, e.logStyle ?? 'weight-reps', unitSystem) || t('train.detailNoSets')}
          </Text>
        </View>
      ))}
      {more > 0 ? <Text style={styles.histSub}>{t('train.tplMore', { n: more })}</Text> : null}
    </View>
  );
}

/**
 * The volume panel's verdict lines, under the cluster chips: the training
 * phase, then what the week's volume should do — held in a cut, otherwise a
 * +1 cluster per muscle that earned one, with why — and, when the lifter has
 * set a volume gate, the gate and whether it is met.
 */
function VolumeCalls({
  phase,
  calls,
  gateLb,
  sevenDayAvgLb,
}: {
  phase: TrainingPhase;
  calls: readonly VolumeCall[];
  gateLb: number | undefined;
  sevenDayAvgLb: number | null;
}) {
  const t = useT();
  const styles = useThemedStyles(createStyles);
  const unitSystem = useUnitSystem();
  const adds = calls.filter((c) => c.add === 1);
  return (
    <View testID="volume-calls">
      <Text style={styles.volumeLine} testID="volume-phase">
        {t('train.volume.phase', { phase: t(PHASE_KEY[phase]) })}
      </Text>
      {phase === 'cut' ? (
        <Text style={styles.volumeNote} testID="volume-cut-hold">{t('train.volume.cutHold')}</Text>
      ) : adds.length > 0 ? (
        adds.map((c) => (
          <Text key={c.head ?? c.muscle} style={styles.volumeLine} testID={`volume-add-${c.head ?? c.muscle}`}>
            {t('train.volume.add', {
              muscle: t((c.head ? `train.muscleCredit.${c.head}` : `train.muscle.${c.muscle}`) as I18nKey),
              reason: t(c.reason === 'main-lift-stalled' ? 'train.volume.reason.stalled' : 'train.volume.reason.progressing'),
            })}
          </Text>
        ))
      ) : (
        <Text style={styles.volumeNote} testID="volume-no-add">{t('train.volume.noAdd')}</Text>
      )}
      {gateLb != null ? (
        <Text style={styles.volumeNote} testID="volume-gate">
          {t('train.volume.gate', { lb: formatBodyWeight(gateLb, unitSystem) })}
          {'. '}
          {sevenDayAvgLb != null
            ? `${t('train.volume.gateAvg', { avg: formatBodyWeight(sevenDayAvgLb, unitSystem) })} · `
            : ''}
          {t(volumeGateMet(gateLb, sevenDayAvgLb, phase) ? 'train.volume.gateMet' : 'train.volume.gateNotMet')}
        </Text>
      ) : null}
    </View>
  );
}

const PHASE_KEY: Record<TrainingPhase, I18nKey> = {
  cut: 'train.phase.cut',
  maintenance: 'train.phase.maintenance',
  bulk: 'train.phase.bulk',
};

/**
 * One logged workout. A button that says what it opens, with Delete as an
 * accessibility action — the long-press that deletes is invisible to a
 * screen reader (Train review item 14).
 *
 * A tap opens the read-only detail (`SessionDetailSheet`), not the editor —
 * Edit is one step further in, as in Strong and Hevy (Train re-score). The
 * system menu on iOS previews the sets and offers Edit, Share and Delete
 * without opening anything.
 */
const SessionRow = memo(function SessionRow({
  session: s,
  onOpen,
  onEdit,
  onShare,
  onDelete,
}: {
  session: WorkoutSession;
  /** The read-only detail. */
  onOpen: (s: WorkoutSession) => void;
  /** Straight into the editor (the menu's Edit). */
  onEdit: (s: WorkoutSession) => void;
  onShare: (s: WorkoutSession) => void;
  onDelete: (id: string) => void;
}) {
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const unitSystem = useUnitSystem();
  // The Android ⋯ fallback sheet, where the system pull-down is missing.
  const [menuOpen, setMenuOpen] = useState(false);
  const volume = sessionVolume(s);
  const date = formatDate(s.date, locale, { weekday: 'short', month: 'short', day: 'numeric' });
  const summary = sessionSummary(s, t);
  const vol = volume > 0 ? formatLoad(volume, unitSystem, 0) : null;
  const duration = s.durationMin != null && s.durationMin > 0 ? durationText(s.durationMin, t) : null;
  // The workout's NAME leads, the date goes under it: "Fri, Aug 7 / 3
  // exercises" could not say which of four templates it was (train-ux H2).
  const title = (s.templateName && localizeSeedTemplateName(s.templateName, locale)) || date;
  // A count never parts from its noun at a line break ("9 / sets").
  const keep = (x: string) => x.replace(/(\d) (?=[^\s\d\u00b7])/g, '$1\u00a0');
  // What the workout WAS leads — "3 exercises · 9 sets · 58 min" — and the
  // volume follows on the same line (S25 r11 TRN-7): a bold "Volume
  // 10,680 lb" column at the row's end read as the row's headline, and the
  // row said nothing of how long it took. One wrapping line of facts, so
  // large text needs no stacked layout of its own (it had one, S25 AX5).
  const sub = s.templateName ? date : null;
  // The length and the volume are each one unbreakable fact (S25 r12
  // TRN-3): "· Volume" ended one line and "10,680 lb" began the next.
  const whole = (x: string | null) => (x ? x.replace(/ /g, ' ') : null);
  const detail = keep([summary, whole(duration), whole(vol ? t('train.histVolumeA11y', { load: vol }) : null)].filter(Boolean).join(' · '));
  // Off iOS there is no context menu, so the row carries a ⋯ with the same
  // three actions — the template cards already did — and a long-press opens
  // it, so "hold for more" is true on both platforms. It used to open Delete
  // (train-ux H6).
  const menuActions: ExerciseMenuAction[] = [
    { key: 'edit', icon: 'pencil-outline', labelKey: 'common.edit', onPress: () => onEdit(s) },
    { key: 'share', icon: 'share-outline', labelKey: 'train.share', onPress: () => onShare(s) },
    { key: 'delete', icon: 'trash-outline', labelKey: 'train.delete', destructive: true, onPress: () => s.id && onDelete(s.id) },
  ];
  const row = (
    <Pressable
      style={[styles.histRow, rippleClip(styles.histRow)]}
      android_ripple={TRAIN_RIPPLE}
      testID={`session-${s.id}`}
      onPress={() => onOpen(s)}
      // iOS: the system context menu takes the long-press (below).
      onLongPress={CONTEXT_MENUS ? undefined : () => setMenuOpen(true)}
      accessibilityRole="button"
      accessibilityLabel={[s.templateName && localizeSeedTemplateName(s.templateName, locale), date, summary, duration, vol ? t('train.histVolumeA11y', { load: vol }) : null].filter(Boolean).join(', ')}
      accessibilityHint={t('train.sessionRowHint')}
      accessibilityActions={[
        { name: 'activate' },
        { name: 'edit', label: t('common.edit') },
        // The context menu offers Share; the actions now do too (train-ux H8).
        { name: 'share', label: t('train.share') },
        { name: 'delete', label: t('train.delete') },
      ]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'activate') onOpen(s);
        if (e.nativeEvent.actionName === 'edit') onEdit(s);
        if (e.nativeEvent.actionName === 'share') onShare(s);
        if (e.nativeEvent.actionName === 'delete' && s.id) onDelete(s.id);
      }}
    >
      <View style={styles.histMain}>
        {/* The date rides the name's line, muted (UX r2 ignia-t-train-M-LEN-2-1):
            a line of its own per row took Train past 2 screens. */}
        <Text style={styles.histDate} testID={`session-${s.id}-title`}>
          {title}
          {sub ? <Text style={styles.histSubInline}>{`  ·  ${sub}`}</Text> : null}
        </Text>
        <Text style={styles.histSub} testID={`session-${s.id}-detail`}>{sub ? detail : keep(`${date} · ${detail}`)}</Text>
      </View>
      {/* It opens the workout (S25 r3 TR-15), like the Exercises rows above. */}
      <Ionicons name="chevron-forward" size={18} color={colors.muted} style={{ marginLeft: space.sm }} testID={`session-chevron-${s.id}`} />
    </Pressable>
  );
  // Wrapped in the context menu either way, as the template card is: off iOS
  // it renders only its child.
  const name = [(s.templateName && localizeSeedTemplateName(s.templateName, locale)) || t('train.workout'), date].join(' · ');
  const content = CONTEXT_MENUS ? row : (
    <View style={styles.histRowWrap}>
      <View style={{ flex: 1 }}>{row}</View>
      <MenuButton
        style={styles.headerIconBtn}
        title={name}
        actions={toMenuButtonActions(menuActions, t)}
        accessibilityLabel={t('train.templateMenuA11y', { name })}
        testID={`session-menu-${s.id}`}
        iconColor={colors.muted}
        onFallbackPress={() => setMenuOpen(true)}
      />
      <ExerciseMenuSheet
        visible={menuOpen}
        name={name}
        actions={menuActions}
        onClose={() => setMenuOpen(false)}
        testIDPrefix={`session-menu-${s.id}`}
      />
    </View>
  );
  return (
    <ContextMenu
      title={[date, s.templateName && localizeSeedTemplateName(s.templateName, locale)].filter(Boolean).join(' · ')}
      preview={<SessionPreview session={s} date={date} vol={vol} />}
      previewSize={{ width: PREVIEW_WIDTH, height: sessionPreviewHeight(s) }}
      onPreviewPress={() => onOpen(s)}
      actions={[
        { key: 'edit', title: t('common.edit'), icon: 'pencil', onPress: () => onEdit(s) },
        { key: 'share', title: t('train.share'), icon: 'square.and.arrow.up', onPress: () => onShare(s) },
        { key: 'delete', title: t('train.delete'), icon: 'trash', destructive: true, onPress: () => s.id && onDelete(s.id) },
      ]}
    >
      {content}
    </ContextMenu>
  );
});

/** Every loaded workout, in a virtualized list — "Show all" (item 32). */
function HistorySheet({
  visible,
  sessions,
  onClose,
  onOpen,
  onEdit,
  onShare,
  onDelete,
}: {
  visible: boolean;
  sessions: readonly WorkoutSession[];
  onClose: () => void;
  onOpen: (s: WorkoutSession) => void;
  onEdit: (s: WorkoutSession) => void;
  onShare: (s: WorkoutSession) => void;
  onDelete: (s: WorkoutSession) => void;
}) {
  const t = useT();
  const styles = useThemedStyles(createStyles);
  return (
    <BottomSheet native detents={[0.6, 1]} visible={visible} onClose={onClose} contentStyle={styles.sheetBody} maxHeight="80%">
      <View style={styles.sheetStack}>
        <SheetHeader
          title={t('train.historyTitle')}
          trailing={{ label: t('common.done'), onPress: onClose, testID: 'history-done' }}
        />
        <FlatList
          nestedScrollEnabled
          data={sessions as WorkoutSession[]}
          keyExtractor={(s, i) => s.id ?? String(i)}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <SessionRow
              session={item}
              onOpen={onOpen}
              onEdit={onEdit}
              onShare={onShare}
              onDelete={() => onDelete(item)}
            />
          )}
          ListFooterComponent={<View style={styles.setSheetTail} />}
          testID="history-list"
        />
      </View>
    </BottomSheet>
  );
}
