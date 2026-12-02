import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import Animated, { Extrapolation, interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
// Train derivations — shared with the Angular Train tab so the two cannot
// disagree about the same numbers (`@macrolog/core/train-view`).
import { bestE1RMByExercise, improvedExercises } from '@macrolog/core';
import { useTrain } from '@/hooks/useTrain';
import { HeaderAvatar } from '@/components/HeaderAvatar';
import { HeaderIconButton } from '@/components/HeaderIconButton';
import { TrainGlossary } from '@/components/TrainGlossary';
// The route keeps the screen and nothing else. Since the 2026-10-04 Train
// review (item 32) the idle screen, the live session, each sheet and the
// shared wording live in `components/train/` — this file was 2,400 lines,
// three times any other screen, and every in-session component took the whole
// hook result, so none of them could be memoized.
import { ActiveSession } from '@/components/train/ActiveSession';
import { TrainFinishSheet } from '@/components/train/FinishSheet';
import { StartView } from '@/components/train/StartView';
import { createStyles } from '@/components/train/train-styles';
import { useWorkoutShare, workoutShareStats } from '@/components/train/WorkoutShareCard';
import { useLocale, useT } from '@/i18n';
import * as haptics from '@/lib/haptics';
import { usePulse } from '@/lib/motion';
import { useTheme, useThemedStyles } from '@/lib/theme-context';
import { useUnitSystem } from '@/lib/use-unit-system';
import type { WorkoutSession } from '@/lib/workout';
import { useStartNextWorkoutIntent } from '@/hooks/useStartNextWorkoutIntent';
import { type IdleFinishRequest, useSessionIdle } from '@/hooks/useSessionIdle';
import { useLargeTitle } from '@/lib/font-scale';

/** Scroll distance over which the header's bottom hairline fades in — the
 *  same as Today, Trends and Body. */
const HEADER_EDGE_FADE = 12;

/** Remount boundary for Retry — see Today for why a `key` bump is the
 *  mechanism (the feed hooks expose no reload; UX_AUDIT S18-7). */
export default function Train() {
  const [attempt, setAttempt] = useState(0);
  return <TrainScreen key={attempt} onRetry={() => setAttempt((a) => a + 1)} />;
}

function TrainScreen({ onRetry }: { onRetry: () => void }) {
  const t = useT();
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  // The same title cap as Today/Trends/Body (it had none: "Entrenar" at AX5
  // pushed the icons off-screen), wrapping at accessibility sizes (S21).
  const largeTitle = useLargeTitle();
  const train = useTrain();
  // Not until the device has said whether a workout is already open
  // (`activePending`): `loading` alone can clear first on a cold start, and a
  // Start pressed in that window began a second session over the open one
  // (Train re-score 3, bug 2). The Start buttons wait behind the same flag.
  const resolving = train.loading || train.activePending;
  // Siri / Shortcuts "Start my next workout" and ignia://train?start=next.
  useStartNextWorkoutIntent({ ...train, loading: resolving });
  // Today's "Resume …" card: `/train?resume=<id>` (core `session-pause.ts`).
  // Waits until the screen knows whether a workout is open and the paused
  // list has arrived; cleared once handled so a re-render does not repeat it.
  const { resume } = useLocalSearchParams<{ resume?: string }>();
  const router = useRouter();
  useEffect(() => {
    if (!resume || resolving) return;
    if (!train.active && !(train.paused ?? []).some((p) => p.id === resume) && train.recentSessions.length === 0) return;
    if (!train.active) train.resumeSession(resume);
    router.setParams({ resume: undefined });
  }, [resume, resolving, train, router]);
  const [glossaryOpen, setGlossaryOpen] = useState(false);
  // On the SCREEN, not on the live session: finishing unmounts the session,
  // and a native sheet has to be closed by an owner that is still mounted.
  const [finishOpen, setFinishOpen] = useState(false);
  // The timer's auto-stop (core `session-idle.ts`): "Still training?", the
  // 30-min auto-end, and "End session at last set?" on a session open > 2 h.
  // Its End / Enter duration open Finish asking for the length.
  const [lengthAsk, setLengthAsk] = useState<IdleFinishRequest | null>(null);
  useSessionIdle(train, (r) => {
    setLengthAsk(r);
    setFinishOpen(true);
  }, finishOpen);
  // One share-card capture for the screen, used by the history detail, the
  // history menu and the "Workout saved" receipt. Here because the screen is
  // the one owner that outlives all three (finishing unmounts the session).
  const locale = useLocale();
  const unitSystem = useUnitSystem();
  const workoutShare = useWorkoutShare();
  const shareSession = (s: WorkoutSession) => {
    haptics.tap();
    workoutShare.share(workoutShareStats(s, train.recentSessions, t, locale, unitSystem));
  };

  // Celebration (ADR-0014 §7): finishing a workout that beats a prior best
  // estimated-1RM bounces the idle hero once.
  // Crossing-only (null-first ref), computed here in the always-mounted parent
  // so it survives the active→idle remount when a session is saved.
  const [prPulse, triggerPrPulse] = usePulse(1.05);
  const bestByEx = useMemo(() => bestE1RMByExercise(train.recentSessions), [train.recentSessions]);
  const prevBest = useRef<Record<string, number> | null>(null);
  useEffect(() => {
    if (train.loading) return;
    const prev = prevBest.current;
    // No haptic here (train-ux F13): the Finish sheet already fired one on
    // opening with a record and one on Complete — a third read as noise.
    if (prev && improvedExercises(prev, bestByEx).length > 0) triggerPrPulse();
    prevBest.current = bestByEx;
  }, [bestByEx, train.loading, triggerPrPulse]);

  const idle = !(train.loading || (train.activePending && !train.active)) && !train.active;
  // At accessibility sizes the stacked title row (title, then "?" and the
  // avatar) held about a quarter of the screen, pinned, while the list
  // scrolled under it. There it scrolls away with the content, as an iOS
  // large title collapses (train-ux H-N11). Smaller sizes keep it pinned.
  const headerInScroll = idle && largeTitle.stacked;
  // The scroll-edge hairline Today, Trends and Body draw under their pinned
  // title (S25 r7 SHELL-4): Train had none, and its list ran into the title
  // ("Templates" clipped under "Train" in dark). On the UI thread.
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });
  const headerEdge = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [0, HEADER_EDGE_FADE], [0, 1], Extrapolation.CLAMP),
  }));
  const header = (
    <View style={[styles.headerRow, largeTitle.rowStyle]} testID="train-header">
      <Text style={[styles.title, largeTitle.titleStyle]} accessibilityRole="header" {...largeTitle.titleProps}>
        {t('nav.train')}
      </Text>
      {/* The tab is full of lifting vocabulary (RIR, cluster, e1RM); this is
          the always-available way to look any of it up. */}
      <HeaderIconButton
        ios="questionmark.circle"
        android="help-circle-outline"
        label={t('train.glossaryOpen')}
        onPress={() => setGlossaryOpen(true)}
        style={styles.headerHelp}
        testID="train-glossary-open"
      />
      <HeaderAvatar />
      {/* Only where the row is pinned: scrolled with the content it has no
          edge for anything to pass under. */}
      {headerInScroll ? null : <Animated.View style={[styles.headerEdge, headerEdge]} testID="train-header-edge" />}
    </View>
  );
  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      {/* Not during a workout: the title, "?" and avatar took ~100pt above the
          session's own header, and with the tab bar and the rest bar the sets
          got about half the screen (Train UX pass L4). The tab bar already
          says "Train"; the glossary moves into the session ⋯. */}
      {train.active || headerInScroll ? null : header}
      <TrainGlossary visible={glossaryOpen} onClose={() => setGlossaryOpen(false)} />
      {train.loading || (train.activePending && !train.active) ? (
        <View style={styles.fill}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : train.active ? (
        <ActiveSession
          train={train}
          bestByEx={bestByEx}
          onFinish={() => {
            setLengthAsk(null);
            setFinishOpen(true);
          }}
          onOpenGlossary={() => setGlossaryOpen(true)}
        />
      ) : (
        <StartView
          train={train}
          heroPulse={prPulse}
          onRetry={onRetry}
          onShare={shareSession}
          header={headerInScroll ? header : undefined}
          onScroll={onScroll}
        />
      )}
      <TrainFinishSheet
        train={train}
        visible={finishOpen}
        onClose={() => setFinishOpen(false)}
        askLength={lengthAsk != null}
        presetMin={lengthAsk?.presetMin}
        onShare={shareSession}
      />
      {workoutShare.host}
    </SafeAreaView>
  );
}
