import { Text, View } from 'react-native';
import { localizeSeedTemplateName } from '@macrolog/core';
import { Touchable } from './Touchable';
import type { NextUp } from '@macrolog/core';
import { useT } from '@/i18n';
import { lastDoneText } from './last-done';
import { useLocale } from '@/i18n';
import * as haptics from '@/lib/haptics';
import { useThemedStyles } from '@/lib/theme-context';
import { createStyles } from './train-styles';

/**
 * The home screen's answer to "what am I doing today".
 *
 * ## The problem it solves
 *
 * The most prominent control on the Train tab used to be a full-width
 * **Start workout** button that started an *empty* session — the rarest path
 * anyone takes. The thing people actually want, "start Push A", was a small
 * chip on a template row, three sections down, under a hero and a six-chip
 * audit. Meanwhile the template rows said only "3 exercises · 12 sets": no
 * last-performed date, no order, nothing that answers the question.
 *
 * Every tracker that reads as intuitive answers it on the home screen —
 * Boostcamp's most-quoted user line is "just click start on whatever day is
 * next in my routine". `nextTemplateUp` decides which one that is (least
 * recently performed, never-performed first) and the reasoning for that choice
 * lives with it in core.
 *
 * ## Why the date is on the card
 *
 * "Last done Tue" is what makes the suggestion checkable. A card that just
 * asserts "Push A" is a decision the app made and did not show its work for,
 * and the one thing this project will not do is state a number without saying
 * where it came from.
 */
export function NextUpCard({
  next,
  tag,
  othersBelow = true,
  demoted = false,
  demotedWhy = 'noGym',
  planDay = false,
  onStart,
  onEdit,
}: {
  /** Today is one of the home plan's suggested training days (core
   *  `planTrainingDay`): the card does not say "Rest today" because of
   *  yesterday's session — the plan above says today is a training day, and
   *  two answers to "do I train today?" was the bug (S25 r15 R1). */
  planDay?: boolean;
  /** Start as the secondary button: a trip's altitude-rest day, when the
   *  card above says to walk only (S25 r14 F1). */
  demoted?: boolean;
  /** Why the day is demoted: the line says when this template is for (S25
   *  r21 V20-2). "Done yesterday. Rest today." under the trip's "Log a walk"
   *  (or inside a no-gym week) mixed rest, walk and gym in one card. */
  demotedWhy?: 'altitude' | 'noGym';
  next: NextUp;
  /** The template's tag — "Supersets since Oct 11", "Program v2" — the SAME
   *  text its card wears (StartView `templateTag`, train-ux H-N7). */
  tag?: string;
  /** Whether the list below holds another template to pick (S25 r7 TRN-7):
   *  with this one alone, "pick another below" pointed at nothing, and the
   *  card drops its "Next up" (S25 r11 TRN-4). */
  othersBelow?: boolean;
  onStart: () => void;
  onEdit: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  // A cloned starter's name in the app's current language while untouched.
  const tplName = localizeSeedTemplateName(next.template.name, locale, next.template.seedKey);
  const styles = useThemedStyles(createStyles);

  // The one "last done" formatter (S25 round 2, Train-11).
  const when = lastDoneText(next.daysAgo, next.lastPerformed, t, locale);
  // Done under 48 h ago (S25 r6 TR-15): a novice with one template was told
  // to repeat yesterday's workout. Not a block — a nudge to rest or choose.
  const recent = !planDay && next.daysAgo != null && next.daysAgo <= 1;
  // ONE message, and it leads into the button (S25 r11 TRN-4): "last done
  // yesterday" then "Rest today, or tap Empty workout below" sat over a
  // primary "Start Upper A" — two lines, the second pointing AWAY from the
  // button under it. Now "Done yesterday. Rest, or train again:" ends on
  // the button it introduces.
  // A demoted Start (an altitude-rest day, a no-gym week) gets no "or train
  // again" (S25 r17 V16-1): under "Lifting can wait" it was a second answer
  // to "do I lift today?". Start stays below, outlined, for whoever insists.
  // A demoted day says when this gym session is for (S25 r21 V20-2), not
  // "Rest today" under a walk.
  const restHint = demoted
    ? t(demotedWhy === 'altitude' ? 'train.nextAfterAltitude' : 'train.nextAfterNoGym')
    : recent
      ? `${t(next.daysAgo === 0 ? 'train.nextDoneToday' : 'train.nextDoneYesterday')} ${t(
          othersBelow ? 'train.nextRestAgainOthers' : 'train.nextRestAgain',
        )}`
      : null;

  return (
    <View style={styles.nextCard} testID="next-up">
      {/* "Next up" only when there is a choice (S25 r11 TRN-4): with one
          template it is not "next" of anything. */}
      {/* A demoted day (an altitude-rest day, a no-gym week) names the
          template as the next GYM day and offers no Start (S25 r20 V19-1,
          V16-1b): with the plan's or trip's own filled action above, an
          outlined "Start Upper A" was a third way to start. The template list
          and its preview still start it, for whoever insists. */}
      {demoted ? (
        <Text style={styles.nextCaption} accessibilityRole="header" testID="next-up-gym-day">{t('train.nextGymDay')}</Text>
      ) : othersBelow ? (
        <Text style={styles.nextCaption} accessibilityRole="header">{t('train.nextUp')}</Text>
      ) : null}
      {/* The label replaces the children for a screen reader, so "last done
          65 days ago" — the card's whole case for this template — has to be
          in it (train-ux H8). It leads with the NAME, the text drawn (S25 r17
          TB-7): "Edit Upper A, …" put the verb before the card's name, and
          the hint already says a tap opens the editor. */}
      <Touchable
        onPress={onEdit}
        accessibilityRole="button"
        accessibilityLabel={[tplName, tag, restHint ?? when]
          .filter(Boolean)
          .join(', ')}
        accessibilityHint={t('train.tplEditHint')}
        testID="next-up-edit"
      >
        <Text style={styles.nextName}>{tplName}</Text>
        {tag ? <Text style={styles.supersetTag} testID="next-up-tag">{tag}</Text> : null}
        {/* The rest hint says when it was done, so it replaces the date. */}
        {restHint ? null : <Text style={styles.nextMeta}>{when}</Text>}
        {restHint ? <Text style={styles.nextMeta} testID="next-up-rest-hint">{restHint}</Text> : null}
      </Touchable>
      {/* The button names the template it starts, as the preview's does
          (S25 r8 TRN-2): a bare "Start workout" under "Rest today, or start an
          empty workout" read as the empty workout. It was shortened once
          (2026-09-17) because the name repeats the heading; saying WHICH
          workout outweighs the repeat. The visible text is the whole spoken
          label (S25 AND-18, WCAG 2.5.3). */}
      {demoted ? null : (
        <Touchable
          style={styles.startBtn}
          onPress={() => {
            haptics.tap();
            onStart();
          }}
          accessibilityRole="button"
          accessibilityLabel={t('train.startNamed', { name: tplName })}
          testID="next-up-start"
        >
          <Text style={styles.startBtnText}>{t('train.startNamed', { name: tplName })}</Text>
        </Touchable>
      )}
    </View>
  );
}
