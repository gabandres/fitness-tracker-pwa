import Ionicons from '@/components/Icon';
import { Stack, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { HeaderBack, useDetailHeaderOptions } from '@/components/DetailHeader';
import { type DaySummary, ON_TARGET_BAND_KCAL, balanceVerdict, bindUnits, bodyWeightUnit, calorieRangeState, dailyTargetsOn, formatBodyWeight, homePlanOf, nutritionWindowToday, toDisplayWeight, dayKeyAt, monthGrid, parseYmd, recentWeeksGrid, DIARY_WEEK_STARTS_ON } from '@macrolog/core';
import { OfflineBanner } from '@/components/OfflineBanner';
import { useAuth } from '@/lib/auth';
import { useLegendGlyphScale, useStacked } from '@/lib/font-scale';
import { useHistory } from '@/hooks/useHistory';
import { useUnitSystem } from '@/lib/use-unit-system';
import { type I18nKey, type Locale, useLocale, useT } from '@/i18n';
import { capitalizeFirst } from '@/i18n/grammar';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { contentColumn, font, radius, space, TARGET } from '@/theme';
import { formatDate, formatNumber } from '@/lib/date-format';
import { cellMonthLabel } from '@/lib/calendar-label';

// Narrow weekday letters, Monday first (Jan 2 2023 was a Monday). Built per
// locale, not once at module load — the app language can differ from the
// device's.
const weekdayLetters = (locale: Locale) =>
  Array.from({ length: 7 }, (_, i) => formatDate(new Date(2023, 0, 2 + i), locale, { weekday: 'narrow' }));

/** The calendar's rows start on Monday, the same week as Trends' weekly
 *  budget (UX r2 ignia-walk-weekly-reader-U-WALK-3-2): on a Sunday History
 *  began a new row while Trends still counted Monday to Sunday. */
const WEEK_STARTS_ON = DIARY_WEEK_STARTS_ON;

/** Calendar digits and weekday letters are chrome in a fixed 7-column grid:
 *  they grow, but only this far, or "10" overruns its cell (S25 AX-1). */
const CAL_MAX_SCALE = 1.3;

/** How a logged day sat against its own target — a SHAPE, so it does not rest
 *  on colour (S25, S24-11): ▲ over, ▼ under, ● on it (core's dead band), and a
 *  plain dot for today, which is not over yet. */
type DayMark = 'over' | 'under' | 'on' | 'logged';
// `logged` (today, or no profile yet: no verdict) has its OWN glyph and its
// own legend entry (S25 r2 HIST-1). It shared the filled dot with "on
// target", so today read as on target before the day was over.
const MARK_ICON: Record<DayMark, 'caret-up' | 'caret-down' | 'ellipse' | 'remove'> = {
  over: 'caret-up',
  under: 'caret-down',
  on: 'ellipse',
  logged: 'remove',
};
/** The calendar glyphs' box. An Ionicons caret fills only ~60% of its box, so
 *  a 12 box drew 7–9pt marks (S25 r3 HIST-1); 18 drew ~10pt ones, still a
 *  speck beside the date (S25 r5 HIST-1); 22 draws them at ~13pt. */
const MARK_SIZE = 22;
/** The filled "on target" dot fills its whole box where a caret fills ~60%:
 *  at MARK_SIZE it drew three times the triangles' ink (S25 r14 HIS-1). This
 *  box draws it at their size. */
const ON_DOT_SIZE = Math.round(MARK_SIZE * 0.6);
/** The glyph box for a mark: the dot's own, the carets' otherwise. */
const markSize = (mark: DayMark, base: number) => (mark === 'on' ? Math.round((base * ON_DOT_SIZE) / MARK_SIZE) : base);
/** Weeks in the opening view (S25 r5 HIST-1). */
const RECENT_WEEKS = 5;

/** The weigh-in ring (`styles.dotWeight`, 10 dp, 2 dp stroke) at a legend
 *  scale. */
function scaledRing(s: number) {
  const d = Math.round(10 * s);
  return { width: d, height: d, borderRadius: d / 2, borderWidth: Math.max(2, Math.round(2 * s)) };
}

function dayLabel(dateKey: string, locale: Locale): string {
  return formatDate(parseYmd(dateKey), locale, { weekday: 'short', month: 'short', day: 'numeric' });
}

// The window predicate and the oldest-row helper moved to `lib/history-paging`
// with the on-demand month fetch (UX_AUDIT S18-13); re-exported so the seam
// this screen used to own keeps its name.
export { oldestLogKey, olderThanLoaded } from '@/lib/history-paging';

/** Remount boundary for Retry — see Today for why a `key` bump is the
 *  mechanism (the feed hooks expose no reload; UX_AUDIT S18-7). */
export default function HistoryCalendar() {
  const [attempt, setAttempt] = useState(0);
  return <HistoryCalendarScreen key={attempt} onRetry={() => setAttempt((a) => a + 1)} />;
}

function HistoryCalendarScreen({ onRetry }: { onRetry: () => void }) {
  // The legend's marks grow with its labels (S25 AX-14): at AX5 an 18-pt
  // caret sat beside 43-pt words and read as a speck.
  const legendScale = useLegendGlyphScale();
  const legendMark = Math.round(MARK_SIZE * legendScale);
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const { loading, error, days, logs, weights, dayComplete, targetRecords, boundary, ensureMonthLoaded, olderMonths } = useHistory();
  const { profile } = useAuth();
  const plan = useMemo(() => homePlanOf(profile as { homePlan?: unknown } | null), [profile]);
  const detailHeader = useDetailHeaderOptions();
  const stacked = useStacked();
  const unitSystem = useUnitSystem();
  const router = useRouter();
  // A date within the viewed month — or null, the opening view: the last five
  // weeks up to today (S25 r5 HIST-1). On the 1st the month grid was one row
  // of past days over five rows of future ones; recent days are what History
  // is opened for. The arrows page whole months behind it.
  const [view, setView] = useState<Date | null>(null);

  const byDate = useMemo(() => {
    const m = new Map<string, DaySummary>();
    for (const d of days) m.set(d.dateKey, d);
    return m;
  }, [days]);

  const cells = useMemo(() => (view ? monthGrid(view, WEEK_STARTS_ON) : recentWeeksGrid(new Date(), RECENT_WEEKS, WEEK_STARTS_ON)), [view]);
  const weekdays = useMemo(() => weekdayLetters(locale), [locale]);
  const todayKey = dayKeyAt(new Date(), boundary);
  // Each logged day in the grid against the target in effect THAT day — the
  // same replay the day screen's "of 2,100" uses (`dailyTargetsOn`), and
  // core's dead band for "on target". Only logged cells of the month on
  // screen, once per month or data change. No profile yet: no verdict, a
  // plain mark (a seed target is not this user's).
  // The Recent-days rows carry the same mark (S25 r22 HIS-3): the calendar
  // said under / on target, the rows under it did not. One map for both.
  //
  // A day with its own stored target record is marked against THAT (owner,
  // 2026-12-09: a new phase's targets must not re-grade the old phase's days);
  // the replay is for days with none. A day inside a plan calorie RANGE
  // (`homePlan.nutrition`, kcalMin < kcalMax) is read against the range:
  // inside it is on, and under it is "below range", said plainly — no deficit
  // praise. `banded` holds those days so their words name the range.
  const recent = useMemo(() => days.slice(0, 10), [days]);
  const { marks, banded } = useMemo(() => {
    const m = new Map<string, DayMark>();
    const b = new Set<string>();
    const keys = new Set([...cells.map((c) => c.key), ...recent.map((d) => d.dateKey)]);
    for (const key of keys) {
      const kcal = byDate.get(key)?.totalCalories ?? 0;
      if (kcal <= 0) continue;
      // Today has no mark (S25 r5 HIST-1): it is not over, its cell is
      // outlined, and a tap goes to Today itself — a fifth legend symbol
      // explained a day that needs none.
      if (key >= todayKey) continue;
      if (!profile) {
        m.set(key, 'logged');
        continue;
      }
      const range = nutritionWindowToday(plan, key);
      if (range && range.kcalMin < range.kcalMax) {
        const state = calorieRangeState(kcal, range);
        m.set(key, state === 'below' ? 'under' : state === 'above' ? 'over' : 'on');
        b.add(key);
        continue;
      }
      const target = targetRecords?.get(key)?.kcalTarget ?? dailyTargetsOn(profile, logs, weights, key, undefined, dayComplete).calorieTarget;
      m.set(key, target > 0 ? balanceVerdict(target - kcal).kind : 'logged');
    }
    return { marks: m, banded: b };
  }, [cells, recent, byDate, profile, plan, targetRecords, logs, weights, dayComplete, todayKey]);
  // Which legend the marks on screen need (UX r1 ignia-s-history-W-TERM-1): one
  // glyph meant "under target" on some days and "under floor" on plan-range
  // days, and the range words never appeared in the legend. A plan-range day
  // gets the range's words; a target day keeps "on target (±25 kcal)".
  const targetMarked = [...marks].some(([k, v]) => v !== 'logged' && !banded.has(k));
  const rangeMarked = banded.size > 0;
  const legendWords = (over: I18nKey, under: I18nKey, on: string) => [t(over), t(under), on];
  const markWord = (mark: DayMark, key?: string) =>
    key != null && banded.has(key) && mark !== 'logged'
      ? t(mark === 'over' ? 'history.markAboveRange' : mark === 'under' ? 'history.markBelowRange' : 'history.markInRange')
      : t(mark === 'over' ? 'history.markOver' : mark === 'under' ? 'history.markUnder' : mark === 'on' ? 'history.markOn' : 'history.logged');
  // Sentence case, not `textTransform: 'capitalize'`, which title-cased
  // pt-BR's "outubro de 2026" into "Outubro De 2026" (review #3).
  const monthLabel = view
    ? capitalizeFirst(formatDate(view, locale, { month: 'long', year: 'numeric' }), locale)
    : t('history.recentWeeks', { n: RECENT_WEEKS });
  // Page back past the 400-row window and the month is fetched once, on
  // demand (S18-13). The hook decides whether anything is needed; this effect
  // only says which month is on screen — and re-asks when the window itself
  // answers, since the first call lands before any row is loaded.
  // The opening view is this month and the last: inside the loaded window.
  useEffect(() => {
    ensureMonthLoaded(view ?? new Date());
  }, [view, ensureMonthLoaded]);

  /** Back from the recent view is last month; forward onto the current month
   *  is the recent view again. There is nothing after it. */
  function shiftMonth(delta: number) {
    const now = new Date();
    setView((v) => {
      const base = v ?? new Date(now.getFullYear(), now.getMonth(), 1);
      const next = new Date(base.getFullYear(), base.getMonth() + delta, 1);
      const current = next.getFullYear() === now.getFullYear() && next.getMonth() === now.getMonth();
      return current || next > now ? null : next;
    });
  }
  /** Today's cell or row opens Today, where today is logged (S25 r5 HIST-1):
   *  the day screen drew a second layout of the same day. */
  function openDay(key: string) {
    if (key === todayKey) router.navigate('/(app)');
    else router.push(`/history/${key}`);
  }

  return (
    <View style={styles.screen}>
      {/* The one pushed-screen header (S25 r3 SHELL-1, `DetailHeader`): the
          system bar with its title, the iOS 26 glass — not the bare chevron
          beside a large title this screen drew for itself. The back is drawn:
          the calendar is the FIRST screen of History's own stack, so the system
          one has nothing beneath it to show for. A cold deep link has nothing
          beneath at all and goes to Today instead. */}
      <Stack.Screen
        options={{
          ...detailHeader,
          title: t('nav.history'),
          headerLeft: () => (
            <HeaderBack
              testID="history-back"
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/(app)'))}
            />
          ),
        }}
      />
      {loading ? (
        <View style={styles.fill}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.body}>
          {error ? (
            <View style={styles.errorRow} accessibilityRole="alert" accessibilityLiveRegion="polite">
              <Text style={styles.error}>{t('history.loadErr')}</Text>
              <Pressable
                onPress={onRetry}
                style={styles.retryBtn}
                accessibilityRole="button"
                accessibilityLabel={t('common.retry')}
                testID="retry"
              >
                <Text style={styles.retryText}>{t('common.retry')}</Text>
              </Pressable>
            </View>
          ) : null}

          {/* A state readout, same slot it has on Today (UX_AUDIT S18-12) — the
              calendar now paints from disk, so offline it shows data plus this. */}
          <OfflineBanner />

          <View style={styles.monthNav}>
            <Pressable
              onPress={() => shiftMonth(-1)}
              style={[styles.monthArrow, styles.monthArrowStart]}
              testID="month-prev"
              accessibilityRole="button"
              accessibilityLabel={t('history.prevMonthA11y')}
            >
              <Ionicons name="chevron-back" size={22} color={colors.ink} />
            </Pressable>
            {/* Wraps between words at large text (S25 AX-1) rather than
                pushing the arrows off; capped as a heading, not body. */}
            <Text style={styles.monthLabel} maxFontSizeMultiplier={MONTH_MAX_SCALE} accessibilityRole="header">
              {monthLabel}
            </Text>
            {/* Nothing after the recent view: the slot keeps its width. */}
            {view ? (
              <Pressable
                onPress={() => shiftMonth(1)}
                style={[styles.monthArrow, styles.monthArrowEnd]}
                testID="month-next"
                accessibilityRole="button"
                accessibilityLabel={t('history.nextMonthA11y')}
              >
                <Ionicons importantForAccessibility="no-hide-descendants" accessibilityElementsHidden name="chevron-forward" size={22} color={colors.ink} />
              </Pressable>
            ) : (
              <View style={styles.monthArrow} />
            )}
          </View>

          <View style={styles.weekHead}>
            {weekdays.map((w, i) => (
              <Text key={i} style={styles.weekHeadCell} maxFontSizeMultiplier={CAL_MAX_SCALE}>
                {w}
              </Text>
            ))}
          </View>

          <View style={styles.grid}>
            {cells.map((cell, ci) => {
              const summary = byDate.get(cell.key);
              // The rolling view crosses months with nothing to say which (S25
              // r7 TL-17: "1…30 then 1"): its first cell and every 1st carry
              // the month, "Nov 1", "Dec 1".
              const dayNum = parseInt(cell.key.slice(8), 10);
              const withMonth = !view && (ci === 0 || dayNum === 1);
              const label = withMonth ? cellMonthLabel(cell.key, locale) : String(dayNum);
              const mark = marks.get(cell.key) ?? null;
              const weighed = summary?.weightLb != null;
              const isToday = cell.key === todayKey;
              // The marks are the only cue on a sighted cell; a reader gets the
              // date plus what each mark means (UX_AUDIT S18-5) — "logged",
              // "weigh-in", both or neither, in words.
              const a11y = [
                dayLabel(cell.key, locale),
                mark ? markWord(mark, cell.key) : null,
                weighed ? t('history.weighIn') : null,
              ]
                .filter(Boolean)
                .join(', ');
              return (
                <Pressable
                  key={cell.key}
                  style={styles.cell}
                  onPress={() => openDay(cell.key)}
                  accessibilityRole="button"
                  accessibilityLabel={a11y}
                  accessibilityState={{ selected: isToday }}
                  testID={`day-${cell.key}`}
                >
                  <View style={[styles.cellInner, isToday && styles.cellToday]}>
                    <View style={styles.numBox}>
                    <Text
                      style={[
                        styles.cellNum,
                        withMonth && styles.cellNumMonth,
                        !cell.inMonth && styles.cellOut,
                        isToday && styles.cellNumToday,
                      ]}
                      maxFontSizeMultiplier={CAL_MAX_SCALE}
                      numberOfLines={1}
                      testID={withMonth ? `day-month-${cell.key}` : undefined}
                    >
                      {label}
                    </Text>
                    </View>
                    {/* ONE row of marks under the number (S25 r11 HIST-1): the
                        verdict, then the weigh-in ring beside it. Hung off the
                        number's top right (r8-r10) the ring sat as close to
                        the next day's number as its own, and touched today's
                        border. */}
                    <View style={styles.dotRow}>
                      {mark ? (
                        <Ionicons
                          name={MARK_ICON[mark]}
                          size={markSize(mark, MARK_SIZE)}
                          color={colors.ink}
                          testID={`mark-${mark}`}
                        />
                      ) : null}
                      {weighed ? <View style={styles.dotWeight} testID="mark-weighed" /> : null}
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </View>

          {/* A month behind the window is being fetched; when that fails, say
              so, so an empty old month is not mistaken for an empty record. */}
          {olderMonths.loading ? (
            <View style={styles.partialRow} accessibilityLiveRegion="polite" testID="history-older-loading">
              <ActivityIndicator size="small" color={colors.muted} />
              <Text style={styles.partialNote}>{t('history.olderLoading')}</Text>
            </View>
          ) : olderMonths.error ? (
            <Text style={styles.partialNote} accessibilityLiveRegion="polite" testID="history-older-not-loaded">
              {t('history.olderNotLoaded')}
            </Text>
          ) : null}

          {/* Names what the two marks mean — the encoding was unexplained
              anywhere on screen (UX_AUDIT S16-4). A filled dot and a hollow
              ring, so shape tells them apart as well as colour (WCAG 1.4.1). */}
          {/* One stop for the reader (S25 r10): its marks were four glyph
              focus stops that said nothing, between the words. */}
          <View
            style={styles.legendRow}
            accessible
            accessibilityLabel={t('history.legendA11y', {
              items: [
                ...(targetMarked || !rangeMarked
                  ? legendWords('history.markOver', 'history.markUnder', t('history.legendOnA11y', { n: formatNumber(ON_TARGET_BAND_KCAL, locale) }))
                  : []),
                ...(rangeMarked ? legendWords('history.markAboveRange', 'history.markBelowRange', t('history.markInRange')) : []),
                [...marks.values()].includes('logged') ? t('history.logged') : null,
                t('history.legendWeighed'),
                t('history.legendNone'),
              ]
                .filter(Boolean)
                .join(', '),
            })}
            testID="history-legend"
          >
            {targetMarked || !rangeMarked ? (
              <>
                <View style={styles.legendItem}>
                  <Ionicons name="caret-up" size={legendMark} color={colors.ink} />
                  <Text style={styles.legendText}>{t('history.markOver')}</Text>
                </View>
                <View style={styles.legendItem}>
                  <Ionicons name="caret-down" size={legendMark} color={colors.ink} />
                  <Text style={styles.legendText}>{t('history.markUnder')}</Text>
                </View>
                <View style={styles.legendItem}>
                  <Ionicons name="ellipse" size={markSize('on', legendMark)} color={colors.ink} />
                  {/* With its band (S25 r6 TL-17): "on target" never said how near. */}
                  <Text style={styles.legendText}>{bindUnits(t('history.legendOn', { n: formatNumber(ON_TARGET_BAND_KCAL, locale) }))}</Text>
                </View>
              </>
            ) : null}
            {/* Only when a plan calorie range marks a day on screen: its own
                three marks, in the words the day page and the rows use. With
                target days on screen too, a heading says which days they are. */}
            {rangeMarked ? (
              <>
                {targetMarked ? (
                  <View style={styles.legendItem} testID="legend-range">
                    <Text style={styles.legendText}>{t('history.legendRangeDays')}</Text>
                  </View>
                ) : null}
                <View style={styles.legendItem} testID="legend-range-over">
                  <Ionicons name="caret-up" size={legendMark} color={colors.ink} />
                  <Text style={styles.legendText}>{t('history.markAboveRange')}</Text>
                </View>
                <View style={styles.legendItem} testID="legend-range-under">
                  <Ionicons name="caret-down" size={legendMark} color={colors.ink} />
                  <Text style={styles.legendText}>{t('history.markBelowRange')}</Text>
                </View>
                <View style={styles.legendItem} testID="legend-range-in">
                  <Ionicons name="ellipse" size={markSize('on', legendMark)} color={colors.ink} />
                  <Text style={styles.legendText}>{t('history.markInRange')}</Text>
                </View>
              </>
            ) : null}
            {/* Only when the month shows one — usually today, in progress. */}
            {[...marks.values()].includes('logged') ? (
              <View style={styles.legendItem} testID="legend-logged">
                <Ionicons name={MARK_ICON.logged} size={legendMark} color={colors.ink} />
                <Text style={styles.legendText}>{t('history.logged')}</Text>
              </View>
            ) : null}
            <View style={styles.legendItem}>
              {/* In the row, before its words (S25 r8 HIST-1): the cell's
                  absolute badge style printed it over "weigh-in". */}
              <View style={[styles.dotWeight, legendScale > 1 && scaledRing(legendScale)]} testID="legend-weighed" />
              <Text style={styles.legendText}>{t('history.legendWeighed')}</Text>
            </View>
            {/* What an unmarked day means (S25 r14 HIS-1): Nov 8–13 carry only
                a weigh-in ring, and nothing said there were no meals. */}
            <View style={styles.legendItem} testID="legend-none">
              <Text style={styles.legendText}>{t('history.legendNone')}</Text>
            </View>
          </View>

          {days.length === 0 ? (
            <View style={styles.empty}>
              <Text style={styles.emptyText}>{t('history.emptyTitle')}</Text>
              <Text style={styles.emptyHint}>{t('history.emptyHint')}</Text>
              {/* The next action, through the route the tab bar's Log button
                  takes: Today with an `openAdd` nonce opens the food sheet. */}
              <Pressable
                onPress={() => router.navigate({ pathname: '/(app)', params: { openAdd: String(Date.now()) } })}
                style={styles.emptyAction}
                accessibilityRole="button"
                testID="history-empty-log"
              >
                <Text style={styles.emptyActionText}>{t('log.openA11y')}</Text>
              </Pressable>
            </View>
          ) : (
            <>
              <Text style={styles.recentHead}>{t('history.recent')}</Text>
              <View style={styles.recentList}>
                {recent.map((d) => {
                  const rowMark = marks.get(d.dateKey) ?? null;
                  return (
                  <Pressable
                    key={d.dateKey}
                    style={[styles.recentRow, stacked && styles.recentRowStacked]}
                    onPress={() => openDay(d.dateKey)}
                    accessibilityRole="button"
                    // The value is in the name ("Tue, Nov 17, 1,850 calories
                    // logged"), the unit spoken as a word, not "kcal". It
                    // carries what the row shows (S25 r10): the entries, the
                    // workout and the weight itself, not just "weigh-in".
                    accessibilityLabel={[
                      dayLabel(d.dateKey, locale),
                      d.totalCalories > 0
                        ? t('history.recentKcalA11y', { n: formatNumber(d.totalCalories, locale) })
                        : null,
                      rowMark && rowMark !== 'logged' ? markWord(rowMark, d.dateKey) : null,
                      d.mealCount > 0
                        ? `${d.mealCount} ${d.mealCount === 1 ? t('history.entryOne') : t('history.entryMany')}`
                        : null,
                      d.exercised ? t('history.exercised') : null,
                      d.weightLb != null
                        ? t('history.weighedA11y', {
                            weight: formatNumber(toDisplayWeight(d.weightLb, unitSystem), locale),
                            unit: t(bodyWeightUnit(unitSystem) === 'kg' ? 'body.unitKgLong' : 'body.unitLbLong'),
                          })
                        : null,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                    testID={`recent-${d.dateKey}`}
                  >
                    <View style={styles.recentLeft}>
                      <Text style={styles.recentDate}>{dayLabel(d.dateKey, locale)}</Text>
                      <Text style={styles.recentSub} testID={`recent-sub-${d.dateKey}`}>
                        {/* A trained-only or weigh-in-only day has no food
                            rows: say what it has, not "0 entries" (HIST-1).
                            The weight first, "trained" last, one space each
                            side of the dot (S25 r26 HIS-7): a trained day's
                            weight wrapped alone onto a second line, and only
                            those rows grew. */}
                        {[
                          d.weightLb != null ? formatBodyWeight(d.weightLb, unitSystem) : null,
                          d.mealCount > 0
                            ? `${d.mealCount} ${d.mealCount === 1 ? t('history.entryOne') : t('history.entryMany')}`
                            : null,
                          d.exercised ? t('history.exercised') : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')
                          .replace(/^[a-z]/, (c) => c.toLocaleUpperCase(locale))}
                      </Text>
                    </View>
                    {/* The calendar's own mark beside the total (HIS-3): ▼ under,
                        ● on, ▲ over. Spoken in the row's label above. */}
                    {rowMark && rowMark !== 'logged' ? (
                      <Ionicons
                        importantForAccessibility="no-hide-descendants"
                        accessibilityElementsHidden
                        name={MARK_ICON[rowMark]}
                        size={markSize(rowMark, MARK_SIZE)}
                        color={colors.ink}
                        testID={`recent-mark-${d.dateKey}-${rowMark}`}
                      />
                    ) : null}
                    <Text style={styles.recentKcal}>
                      {formatNumber(d.totalCalories, locale)} <Text style={styles.recentUnit}>{t('today.kcal')}</Text>
                    </Text>
                    {stacked ? null : (
                      <Ionicons importantForAccessibility="no-hide-descendants" accessibilityElementsHidden name="chevron-forward" size={16} color={colors.faint} />
                    )}
                  </Pressable>
                  );
                })}
              </View>
            </>
          )}
        </ScrollView>
      )}
    </View>
  );
}

// A hair UNDER a seventh (UX r6 s-history-N-FIGURE-1): seven exact
// `100 / 7` % cells summed past the row's width in floating point on
// iPhone SE (375 pt), so the grid wrapped after 6 and every date sat under
// the wrong weekday. 14.2857 % × 7 = 99.9999 %: always 7 to a row.
const CELL = `${Math.floor((100 / 7) * 1e4) / 1e4}%` as const;
/** The month heading's cap: a heading, so it may grow past body size, but a
 *  long month ("noviembre de 2026") must still wrap between words. */
const MONTH_MAX_SCALE = 2;

const createStyles = ({ colors }: Theme) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  fill: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.xs },
  body: { ...contentColumn, padding: space.xl, gap: space.md },
  error: { color: colors.danger, fontSize: font.small, flex: 1 },
  errorRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  retryBtn: { borderWidth: 1, borderColor: colors.ink, borderRadius: radius.pill, paddingHorizontal: space.md, minHeight: TARGET, justifyContent: 'center' },
  retryText: { fontSize: font.small, fontWeight: '700', color: colors.ink },
  partialNote: { fontSize: font.small, color: colors.muted, textAlign: 'center', marginTop: space.xs },
  partialRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm },
  monthNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.sm },
  // A real TARGET box, glyph kept at the edge it sat on: `hitSlop={12}` made
  // 46 on paper, and Android drops slop past the row's ~26dp bounds. The
  // negative margin keeps the row its old height (S21 sweep).
  monthArrow: { minWidth: TARGET, minHeight: TARGET, marginVertical: -(TARGET - 26) / 2, justifyContent: 'center' },
  monthArrowStart: { alignItems: 'flex-start' },
  monthArrowEnd: { alignItems: 'flex-end' },
  monthLabel: { flexShrink: 1, textAlign: 'center', fontSize: font.h3, fontWeight: '800', color: colors.ink },
  weekHead: { flexDirection: 'row' },
  weekHeadCell: { width: CELL, textAlign: 'center', fontSize: font.tiny, color: colors.faint, fontWeight: '700', textTransform: 'uppercase' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: CELL, aspectRatio: 1, padding: 2 },
  cellInner: { flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, gap: 3 },
  // Ink, not the accent (S25 r2 HIST-1): red is for errors and over-target,
  // and today is neither.
  cellToday: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.ink },
  cellNum: { fontSize: font.body, color: colors.ink, fontWeight: '600' },
  // "Nov 1" in a day cell (S25 r7 TL-17): a size down so it fits the cell.
  cellNumMonth: { fontSize: font.tiny },
  cellNumToday: { color: colors.ink, fontWeight: '800' },
  cellOut: { color: colors.faint }, // adjacent-month days: dimmer, still tappable
  dotRow: { flexDirection: 'row', gap: 3, height: MARK_SIZE, alignItems: 'center' },
  legendRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: space.lg, rowGap: space.xs, marginTop: space.sm },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  legendText: { fontSize: font.small, color: colors.muted },
  // A hollow ring one size up, so a weigh-in differs from a logged day by
  // SHAPE as well as colour (WCAG 1.4.1).
  // Smaller than the verdict marks (S25 r6 TL-17): on a daily weigher's month
  // two same-weight glyphs per day read as noise; the verdict leads.
  // Beside the verdict mark under the number since S25 r11 HIST-1.
  dotWeight: {
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: colors.teal,
    backgroundColor: 'transparent',
  },
  // One height for "4" and the smaller "Dec 1" (S25 r14 HIS-1): the month
  // label's shorter line lifted its marks off the row's line.
  numBox: { alignSelf: 'center', alignItems: 'center', justifyContent: 'center', minHeight: font.body * 1.3 },
  empty: { alignItems: 'center', gap: space.xs, paddingVertical: space.xl },
  emptyText: { fontSize: font.body, color: colors.muted, fontWeight: '600' },
  emptyHint: { fontSize: font.small, color: colors.faint },
  emptyAction: { minHeight: TARGET, minWidth: TARGET, justifyContent: 'center', alignItems: 'center', paddingHorizontal: space.md },
  emptyActionText: { fontSize: font.small, color: colors.teal, fontWeight: '700' },
  recentHead: {
    fontSize: font.small,
    color: colors.muted,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginTop: space.lg,
  },
  recentList: { gap: space.sm },
  recentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    gap: space.sm,
  },
  // Large text (S25 AX-1): date, details and kcal one under another, full
  // width, instead of one letter per line beside the kcal.
  recentRowStacked: { flexDirection: 'column', alignItems: 'flex-start' },
  recentLeft: { flex: 1, gap: 2, alignSelf: 'stretch' },
  recentDate: { fontSize: font.body, fontWeight: '700', color: colors.ink },
  recentSub: { fontSize: font.small, color: colors.muted },
  recentKcal: { fontSize: font.body, fontWeight: '700', color: colors.ink },
  recentUnit: { fontSize: font.small, fontWeight: '600', color: colors.muted },
});
