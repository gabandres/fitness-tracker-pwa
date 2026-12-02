import { Text, View } from 'react-native';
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
  onStart,
  onEdit,
}: {
  next: NextUp;
  /** The template's tag — "Supersets since Oct 11", "Program v2" — the SAME
   *  text its card wears (StartView `templateTag`, train-ux H-N7). */
  tag?: string;
  /** Whether the list below holds another template to pick (S25 r7 TRN-7):
   *  with this one alone, "pick another workout below" pointed at nothing. */
  othersBelow?: boolean;
  onStart: () => void;
  onEdit: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createStyles);

  // The one "last done" formatter (S25 round 2, Train-11).
  const when = lastDoneText(next.daysAgo, next.lastPerformed, t, locale);
  // Done under 48 h ago (S25 r6 TR-15): a novice with one template was told
  // to repeat yesterday's workout. Not a block — a nudge to rest or choose.
  const recent = next.daysAgo != null && next.daysAgo <= 1;
  const restHint = t(othersBelow ? 'train.nextRestHint' : 'train.nextRestHintAlone');

  return (
    <View style={styles.nextCard} testID="next-up">
      <Text style={styles.nextCaption} accessibilityRole="header">{t('train.nextUp')}</Text>
      {/* The label replaces the children for a screen reader, so "last done
          65 days ago" — the card's whole case for this template — has to be
          in it (train-ux H8). */}
      <Touchable
        onPress={onEdit}
        accessibilityRole="button"
        accessibilityLabel={[t('train.nextEditA11y', { name: next.template.name }), tag, when, recent ? restHint : null]
          .filter(Boolean)
          .join(', ')}
        accessibilityHint={t('train.tplEditHint')}
        testID="next-up-edit"
      >
        <Text style={styles.nextName}>{next.template.name}</Text>
        {tag ? <Text style={styles.supersetTag} testID="next-up-tag">{tag}</Text> : null}
        <Text style={styles.nextMeta}>{when}</Text>
        {recent ? <Text style={styles.nextMeta} testID="next-up-rest-hint">{restHint}</Text> : null}
      </Touchable>
      {/* Short label, named only to a screen reader. The template name is the
          card's heading two lines above, so repeating it inside the button said
          the same thing twice and wrapped to two lines at 360dp — measured on
          the OnePlus 8T (360x800dp) 2026-09-17. `startNamed` still carries the
          name where it is NOT redundant: an assistive user lands on the button
          without having read the heading. */}
      <Touchable
        style={styles.startBtn}
        onPress={() => {
          haptics.tap();
          onStart();
        }}
        accessibilityRole="button"
        // The spoken name starts with the visible one (S25 AND-18, WCAG
        // 2.5.3): "Start Upper A" did not contain "Start workout", so voice
        // control could not find the button by what it says.
        accessibilityLabel={`${t('train.start')}, ${next.template.name}`}
        testID="next-up-start"
      >
        <Text style={styles.startBtnText}>{t('train.start')}</Text>
      </Touchable>
    </View>
  );
}
