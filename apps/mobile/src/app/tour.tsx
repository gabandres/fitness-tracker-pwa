import Ionicons from '@/components/Icon';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInLeft, FadeInRight, ReduceMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { type I18nKey, useT } from '@/i18n';
import * as haptics from '@/lib/haptics';
import { Heading } from '@/components/Heading';
import { PressScale } from '@/lib/motion';
import { markTourSeen } from '@/lib/tour';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { font, motion, radius, space, STEP_TOP, TARGET, type } from '@/theme';

/**
 * The guided tour — F0 in `UX_AUDIT.md`, and the one thing a real user
 * actually asked for: *"she needs some kind of tutorial or something. Like a
 * walkthrough of the app."*
 *
 * ## Why it is CARDS and not coach marks on the live UI
 *
 * A spotlight overlay has to measure real elements and drive real navigation
 * across four tabs. Two things in this repo say do not: `jest` renders the
 * element tree and never runs a Yoga layout pass, so nothing here would catch a
 * misplaced spotlight; and `uiautomator` reports UNTRANSFORMED bounds, so the
 * device harness cannot verify one either. A coach mark that lands 90px off is
 * invisible to every check we own. Cards are laid out by the same flexbox as
 * every other screen and fail visibly or not at all.
 *
 * ## What each card is for
 *
 * The content is not a feature list. Each card answers a question that stops a
 * cautious person from trying anything, and the shape comes from GenderMag's
 * facets rather than from taste:
 *
 *  - `numbers` — FIRST since 2026-11-19: the tour is offered on Today after
 *    the first log (S25: offered, no longer pushed — `lib/tour.ts`), and what
 *    that person is looking at is Today's big "kcal left". Its examples are
 *    one consistent day — 760 of 2,000 eaten, 1,240 left (S25 FR-6). The
 *    most-viewed numbers in the app are `kcal left`, `kcal` and
 *    `maintenance`, and none is defined anywhere else (UX_AUDIT F6).
 *  - `map` — comprehensive information processing: the WHOLE app, so it can
 *    be understood as a shape rather than met one surprise at a time.
 *  - `log` — the other ways to log, kept as a reference near the end: the
 *    person has just logged once, so this answers "what else can I do", not
 *    "how do I start".
 *  - `body`, `targets` — what the app does on its own, and how to overrule it.
 *  - `done` — reversibility, stated plainly. Low computer self-efficacy and
 *    risk aversion are two more facets, and "can I undo this?" is the question
 *    they ask. Almost everything here IS reversible and nothing said so.
 *
 * Skippable from any step and replayable from Settings → How Ignia works.
 * A tour that cannot be re-opened punishes whoever dismissed it before they
 * understood it.
 */

/** One labelled row inside a card: icon, bold label, explanation. */
interface Row {
  icon: keyof typeof Ionicons.glyphMap;
  labelKey: I18nKey;
  subKey: I18nKey;
  /** Drawn in the hero ring's own colour instead of ink. */
  tint?: Swatch;
  /** Today's legend dot instead of a glyph: the same value, the same look. */
  dot?: Swatch;
}

/** The hero's two colour keys: `colors.ring` (kcal) and `colors.protein`. */
type Swatch = 'ring' | 'protein';

interface Step {
  id: string;
  titleKey: I18nKey;
  /** Optional lead paragraph above the rows. */
  bodyKey?: I18nKey;
  rows?: Row[];
  /** Optional reassurance panel below the rows — the "you can undo this" note. */
  noteKeys?: I18nKey[];
}

// Order (2026-11-19): the tour is offered on Today once food is logged, so
// the person has just logged. The first thing they need is what the numbers
// on Today now say — above all the big "kcal left" — not "ways to log" a meal
// they have just logged; that card moves near the end as a reference.
const STEPS: Step[] = [
  {
    id: 'numbers',
    titleKey: 'tour.numbers.title',
    // The figures below are a sample day (S25 r20 TOUR-2): beside the user's
    // own 2,331 kcal target they read as wrong numbers.
    bodyKey: 'tour.numbers.example',
    rows: [
      // Today's own keys (S25 r8 SET-19): "kcal left" sits inside the orange
      // ring, and the legend marks eaten kcal and protein with an orange and
      // a green dot. A flame here read as the streak's flame beside Today's
      // title, and a fish as a fourth symbol for protein.
      { icon: 'ellipse-outline', tint: 'ring', labelKey: 'tour.numbers.left', subKey: 'tour.numbers.leftSub' },
      { icon: 'ellipse', dot: 'ring', labelKey: 'tour.numbers.calories', subKey: 'tour.numbers.caloriesSub' },
      { icon: 'ellipse', dot: 'protein', labelKey: 'tour.numbers.protein', subKey: 'tour.numbers.proteinSub' },
      { icon: 'speedometer-outline', labelKey: 'tour.numbers.maintenance', subKey: 'tour.numbers.maintenanceSub' },
    ],
  },
  {
    id: 'map',
    titleKey: 'tour.map.title',
    bodyKey: 'tour.map.body',
    rows: [
      { icon: 'today-outline', labelKey: 'tour.map.today', subKey: 'tour.map.todaySub' },
      { icon: 'barbell-outline', labelKey: 'tour.map.train', subKey: 'tour.map.trainSub' },
      // The tab bar's own Trends glyph (r6 SHELL-2).
      { icon: 'stats-chart-outline', labelKey: 'tour.map.trends', subKey: 'tour.map.trendsSub' },
      { icon: 'body-outline', labelKey: 'tour.map.bodyTab', subKey: 'tour.map.bodySub' },
      { icon: 'add-circle', labelKey: 'tour.map.add', subKey: 'tour.map.addSub' },
      // The header gear is the only door to Settings, and later cards say
      // "Settings →" — so the map has to say where Settings is (S21 #10). The
      // same gear HeaderAvatar draws since S25 (UX round 2, A-3.2.4).
      { icon: 'settings-outline', labelKey: 'tour.map.settings', subKey: 'tour.map.settingsSub' },
    ],
  },
  {
    id: 'body',
    titleKey: 'tour.body.title',
    bodyKey: 'tour.body.body',
    noteKeys: ['tour.body.trend'],
  },
  {
    id: 'targets',
    titleKey: 'tour.targets.title',
    bodyKey: 'tour.targets.body',
    noteKeys: ['tour.targets.custom', 'tour.targets.refine'],
  },
  {
    id: 'log',
    titleKey: 'tour.log.title',
    rows: [
      { icon: 'search-outline', labelKey: 'tour.log.search', subKey: 'tour.log.searchSub' },
      { icon: 'camera-outline', labelKey: 'tour.log.photo', subKey: 'tour.log.photoSub' },
      { icon: 'create-outline', labelKey: 'tour.log.manual', subKey: 'tour.log.manualSub' },
    ],
    noteKeys: ['tour.log.undo'],
  },
  {
    id: 'done',
    titleKey: 'tour.done.title',
    bodyKey: 'tour.done.body',
    noteKeys: ['tour.done.replay'],
  },
];

export default function Tour() {
  const t = useT();
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const router = useRouter();

  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1);
  const step = STEPS[index];
  const last = index === STEPS.length - 1;

  /** Both exits mark it seen. Skipping is a decision; re-offering it next
   *  launch would override that decision, which is how a helpful tour becomes
   *  an obstacle. `replace` so hardware back cannot land back inside a tour
   *  the user just left.
   *
   *  Deliberately NOT tracked. `USAGE_EVENTS` in `packages/core` is a closed
   *  list that exists to answer four named questions and is validated by
   *  `firestore.rules`, so a `tour_complete` event would mean editing the list,
   *  deploying rules BEFORE any client writes it, and widening a surface the
   *  repo keeps narrow on purpose — all to measure a screen whose value does
   *  not depend on the measurement. */
  function leave() {
    haptics.tap();
    void markTourSeen();
    router.replace('/(app)');
  }

  function go(delta: 1 | -1) {
    haptics.tap();
    setDir(delta);
    setIndex((i) => Math.min(STEPS.length - 1, Math.max(0, i + delta)));
  }

  const entering = (dir === 1 ? FadeInRight : FadeInLeft)
    .duration(motion.dur.base)
    .reduceMotion(ReduceMotion.System);

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      {/* Top bar: the step-flow header Redo setup wears (S25 r12 SHL-1) —
          dots centred between two TARGET boxes, a × at the right that leaves
          from any step. "Skip" left-aligned dots there and a × centred them
          here: two headers for one kind of flow. */}
      <View style={styles.topBar}>
        <View style={styles.skip} />
        {/* One element for a screen reader ("Step 2 of 5, progress bar"); the
            dots themselves are not focusable. */}
        <View
          style={styles.dots}
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={t('tour.progress', { n: index + 1, total: STEPS.length })}
          accessibilityValue={{ min: 1, max: STEPS.length, now: index + 1 }}
          testID="tour-dots"
        >
          {STEPS.map((s, i) => (
            <View key={s.id} style={[styles.dot, i === index && styles.dotOn, i < index && styles.dotDone]} />
          ))}
        </View>
        <PressScale
          style={styles.skip}
          scaleTo={0.94}
          onPress={leave}
          accessibilityRole="button"
          accessibilityLabel={t('tour.skip')}
          testID="tour-skip"
        >
          <Ionicons name="close" size={24} color={colors.faint} />
        </PressScale>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Animated.View key={step.id} entering={entering} style={styles.card} testID={`tour-step-${step.id}`}>
          {/* The dots above already say "Step n of m" to a screen reader;
              read once, not twice (UX_AUDIT S24-27). */}
          <Text style={styles.counter} accessibilityElementsHidden importantForAccessibility="no">
            {t('tour.progress', { n: index + 1, total: STEPS.length })}
          </Text>
          {/* Its words never split at AX5 ("numbe / rs", S25 AX-3). */}
          <Heading level="display" size={TOUR_TITLE_SIZE} inset={48} style={styles.title}>{t(step.titleKey)}</Heading>
          {step.bodyKey ? <Text style={styles.body}>{t(step.bodyKey)}</Text> : null}

          {step.rows ? (
            <View style={styles.rows}>
              {step.rows.map((r) => (
                <View key={r.labelKey} style={styles.row}>
                  <View style={styles.rowIcon}>
                    {r.dot ? (
                      <View
                        style={[styles.rowDot, { backgroundColor: colors[r.dot] }]}
                        accessibilityElementsHidden
                        importantForAccessibility="no"
                        testID={`tour-dot-${r.dot}`}
                      />
                    ) : (
                      <Ionicons
                        name={r.icon}
                        size={20}
                        color={r.tint ? colors[r.tint] : colors.ink}
                        accessibilityElementsHidden
                        importantForAccessibility="no"
                      />
                    )}
                  </View>
                  <View style={styles.rowText}>
                    <Text style={styles.rowLabel}>{t(r.labelKey)}</Text>
                    <Text style={styles.rowSub}>{t(r.subKey)}</Text>
                  </View>
                </View>
              ))}
            </View>
          ) : null}

          {step.noteKeys?.length ? (
            <View style={styles.notes}>
              {step.noteKeys.map((k) => (
                <Text key={k} style={styles.note}>
                  {t(k)}
                </Text>
              ))}
            </View>
          ) : null}
        </Animated.View>
      </ScrollView>

      {/* Footer sits inside the tab layout, so it clears the tab bar rather
          than the safe-area inset — `edges` deliberately omits 'bottom'. */}
      <View style={styles.footer}>
        {index > 0 ? (
          <PressScale
            style={styles.back}
            scaleTo={0.97}
            onPress={() => go(-1)}
            accessibilityRole="button"
            testID="tour-back"
          >
            <Text style={styles.backText}>{t('tour.back')}</Text>
          </PressScale>
        ) : null}
        <PressScale
          style={styles.cta}
          scaleTo={0.98}
          onPress={last ? leave : () => go(1)}
          accessibilityRole="button"
          testID={last ? 'tour-done' : 'tour-next'}
        >
          <Text style={styles.ctaText}>{last ? t('tour.done') : t('tour.next')}</Text>
        </PressScale>
      </View>
    </SafeAreaView>
  );
}

/** The step title's size, read by its style and by `Heading`'s fit. */
const TOUR_TITLE_SIZE = 28;

const createStyles = ({ colors, shadow }: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.paper },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: space.xl,
      paddingTop: space.md,
      // minHeight, not height: a fixed 44 cropped the descender on "Skip" —
      // it rendered as "Skin" on the LG G6. Font scaling makes that worse,
      // never better, so the row has to be free to grow.
      minHeight: TARGET,
    },
    dots: { flexDirection: 'row', gap: space.xs },
    // `lineStrong`, not `line` (~1.2:1): an inactive dot has to be visible to
    // say how many steps there are (WCAG 1.4.11).
    dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.lineStrong },
    dotOn: { width: 22, backgroundColor: colors.ink },
    dotDone: { backgroundColor: colors.accent },
    // Onboarding's `back` box: TARGET square, glyph against the edge.
    skip: { minWidth: TARGET, minHeight: TARGET, alignItems: 'flex-end', justifyContent: 'center' },
    // flexGrow centres a short card and scrolls a tall one — the map step is
    // five rows and overflows a 360x720dp screen.
    // flexGrow centres a short card and scrolls a tall one. The bottom pad is
    // load-bearing rather than cosmetic: the map step is five rows and overflows
    // a 360x720dp screen, and without it the fifth row sat under the pinned CTA
    // — on the device it simply was not there.
    scroll: {
      flexGrow: 1,
      paddingHorizontal: space.xl,
      // Top-aligned at the offset setup uses too (S25 r13 SHL-2).
      paddingTop: STEP_TOP,
      paddingBottom: space.xxl,
    },
    card: { width: '100%', maxWidth: 480, alignSelf: 'center', gap: space.md },
    counter: { fontSize: font.tiny, color: colors.faint, letterSpacing: 0.6, textTransform: 'uppercase' },
    title: { fontFamily: type.display, fontSize: TOUR_TITLE_SIZE, color: colors.ink, lineHeight: 34 },
    body: { fontSize: font.body, color: colors.muted, lineHeight: font.body * 1.45 },
    rows: { gap: space.md, marginTop: space.xs },
    row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
    rowIcon: {
      width: 38,
      height: 38,
      borderRadius: radius.md,
      backgroundColor: colors.inputBg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    /** Today's legend dot (`HeroRings` dot), a touch larger in the 38 box. */
    rowDot: { width: 10, height: 10, borderRadius: 5 },
    rowText: { flex: 1, gap: 2 },
    rowLabel: { fontFamily: type.heading, fontSize: font.body, color: colors.ink },
    rowSub: { fontSize: font.small, color: colors.muted, lineHeight: font.small * 1.4 },
    notes: {
      gap: space.sm,
      backgroundColor: colors.card,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.line,
      padding: space.lg,
      marginTop: space.xs,
    },
    note: { fontSize: font.small, color: colors.muted, lineHeight: font.small * 1.45 },
    footer: {
      flexDirection: 'row',
      gap: space.md,
      paddingHorizontal: space.xl,
      paddingTop: space.md,
      paddingBottom: space.md,
      width: '100%',
      maxWidth: 480,
      alignSelf: 'center',
    },
    back: {
      paddingVertical: space.lg,
      paddingHorizontal: space.xl,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.line,
      alignItems: 'center',
      justifyContent: 'center',
    },
    backText: { fontSize: font.body, color: colors.ink, fontWeight: '600' },
    cta: {
      flex: 1,
      backgroundColor: colors.ink,
      borderRadius: radius.md,
      paddingVertical: space.lg,
      alignItems: 'center',
      ...shadow.e2,
    },
    ctaText: { color: colors.onInk, fontSize: font.h3, fontWeight: '700' },
  });
