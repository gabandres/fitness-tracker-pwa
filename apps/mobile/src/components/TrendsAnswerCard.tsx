import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Touchable } from '@/components/Touchable';
import { Glyph } from '@/components/charts/Glyph';
import type { TrendsAnswer } from '@/components/charts/trend-copy';
import { useT } from '@/i18n';
import { HERO_TEXT_MAX_SCALE } from '@/lib/font-scale';
import * as haptics from '@/lib/haptics';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { font, radius, space, TARGET } from '@/theme';

/**
 * The first thing on Trends (UX_AUDIT S24-5, 2026-11-19): the answer, then the
 * method. `trendsAnswer` (`charts/trend-copy.ts`) decides what there is to
 * say; this only draws it.
 *
 * Two faces. With a week of food logged: one or two plain sentences — which
 * way the weight is going, and how the eating compares with the target. Below
 * that gate: the two things that produce those sentences, each a row that
 * opens the sheet which does it, with its own count. A row is a button only
 * while it is not done.
 */
export function TrendsAnswerCard({
  answer,
  onLogFood,
  onLogWeight,
  onAskCoach,
  windowLabel,
  children,
}: {
  answer: TrendsAnswer;
  onLogFood: () => void;
  onLogWeight: () => void;
  /** Open the Coach with a question about these sentences already typed
   *  (S25 TB-15). Absent = no Coach entry (the Coach is gated off). */
  onAskCoach?: (question: string) => void;
  /** Names the week the numbers under the answer read ("Last 7 days ·
   *  Nov 23–29"). Above the numbers, not above the sentence (S25 r3 TR-5):
   *  as the card's kicker it sat beside the pace's "(last 4 weeks)" and read
   *  as two windows for one claim. Defaults to "Last 7 days". */
  windowLabel?: string;
  /** The week's numbers under the answer (S25 r2 structural): the 7-day
   *  stats used to be a second card at the foot of the screen restating
   *  this one. Shown only on the sentence face. */
  children?: ReactNode;
}) {
  const t = useT();
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();

  if (answer.kind === 'sentence') {
    if (!answer.weight && !answer.eating && !children) return null;
    // ONE action (S25 r2): the weigh-in when the direction is still unknown
    // — it is what completes the sentence — otherwise the Coach.
    const coach = onAskCoach && !answer.needsWeighIns ? onAskCoach : undefined;
    return (
      <View style={styles.card} testID="trends-answer">
        {/* The hero's heading and its one sentence, capped like Today's hero
            (S25 AX-12): uncapped at AX5 the sentence filled the screen. */}
        <Text style={styles.kicker} accessibilityRole="header" maxFontSizeMultiplier={HERO_TEXT_MAX_SCALE}>{t('trends.answer.title')}</Text>
        {/* One paragraph: the answer is read as one statement, not two. */}
        {answer.weight || answer.eating ? (
          <Text style={styles.sentence} maxFontSizeMultiplier={HERO_TEXT_MAX_SCALE}>
            {answer.weight ? <Text testID="trends-answer-weight">{answer.weight}</Text> : null}
            {answer.weight && answer.eating ? ' ' : null}
            {answer.eating ? <Text testID="trends-answer-eating">{answer.eating}</Text> : null}
          </Text>
        ) : null}
        {answer.needsWeighIns ? (
          <Touchable
            style={styles.link}
            onPress={() => { haptics.tap(); onLogWeight(); }}
            accessibilityRole="button"
            accessibilityLabel={t('trends.answer.weighToSee')}
            testID="trends-answer-weigh"
          >
            <Text style={styles.linkText}>{t('trends.answer.weighToSee')}</Text>
          </Touchable>
        ) : null}
        {coach ? (
          <Touchable
            style={[styles.link, styles.coachLink]}
            onPress={() => {
              haptics.tap();
              // A question in the user's own words (S25 r5 CO-1), not the
              // card's sentences quoted inside a frame.
              coach(answer.coachQuestion ?? t('coach.q.ask'));
            }}
            accessibilityRole="button"
            accessibilityLabel={t('coach.askAbout')}
            testID="trends-answer-coach"
          >
            <Glyph ios="sparkles" android="sparkles-outline" size={16} color={colors.teal} />
            <Text style={styles.linkText}>{t('coach.askAbout')}</Text>
          </Touchable>
        ) : null}
        {children ? (
          <View style={styles.stats}>
            <Text style={styles.statsKicker} testID="trends-answer-window">{windowLabel ?? t('trends.answer.week')}</Text>
            {children}
          </View>
        ) : null}
      </View>
    );
  }

  const rows = [
    {
      key: 'food',
      label: t('trends.answer.stepFood', { needed: answer.foodNeeded }),
      count: t('trends.answer.stepCount', { n: answer.foodDays, needed: answer.foodNeeded }),
      done: answer.foodDays >= answer.foodNeeded,
      run: onLogFood,
    },
    {
      key: 'weigh',
      label: t('trends.answer.stepWeigh'),
      count: t('trends.answer.stepCount', { n: answer.weighIns, needed: answer.weighInsNeeded }),
      done: answer.weighIns >= answer.weighInsNeeded,
      run: onLogWeight,
    },
  ];
  return (
    <View style={styles.card} testID="trends-checklist">
      <Text style={styles.kicker} accessibilityRole="header">{t('trends.answer.checklistTitle')}</Text>
      <Text style={styles.body}>{t('trends.answer.checklistBody')}</Text>
      {rows.map((r) => {
        const inner = (
          <>
            <Ionicons
              name={r.done ? 'checkmark-circle' : 'ellipse-outline'}
              size={22}
              color={r.done ? colors.teal : colors.faint}
            />
            <Text style={[styles.stepLabel, r.done && styles.stepDone]}>{r.label}</Text>
            <Text style={styles.stepCount}>{r.count}</Text>
            {r.done ? null : <Ionicons name="chevron-forward" size={16} color={colors.faint} />}
          </>
        );
        const a11y = `${r.label}, ${r.count}`;
        return r.done ? (
          <View key={r.key} style={styles.step} accessible accessibilityLabel={a11y} testID={`trends-step-${r.key}`}>
            {inner}
          </View>
        ) : (
          <Touchable
            key={r.key}
            style={styles.step}
            onPress={() => { haptics.tap(); r.run(); }}
            accessibilityRole="button"
            accessibilityLabel={a11y}
            testID={`trends-step-${r.key}`}
          >
            {inner}
          </Touchable>
        );
      })}
    </View>
  );
}

const createStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.card,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.line,
      paddingHorizontal: space.lg,
      paddingVertical: space.md,
      gap: space.xs,
    },
    kicker: { fontSize: font.small, color: colors.muted, fontWeight: '700' },
    sentence: { fontSize: font.body, color: colors.ink, fontWeight: '700', lineHeight: 24 },
    body: { fontSize: font.small, color: colors.muted, lineHeight: 20 },
    link: { alignSelf: 'flex-start', minHeight: TARGET, justifyContent: 'center' },
    coachLink: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
    linkText: { fontSize: font.small, color: colors.teal, fontWeight: '700' },
    step: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: TARGET },
    stepLabel: { flex: 1, fontSize: font.body, color: colors.ink, fontWeight: '600' },
    stepDone: { color: colors.muted },
    stepCount: { fontSize: font.small, color: colors.muted, fontVariant: ['tabular-nums'] },
    // The week's numbers, under a hairline so the answer stays the lead.
    statsKicker: { fontSize: font.small, color: colors.muted, fontWeight: '600', marginBottom: space.xs },
    stats: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, marginTop: space.xs, paddingTop: space.sm },
  });
