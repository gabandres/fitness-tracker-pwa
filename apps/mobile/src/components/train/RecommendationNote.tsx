import type { ReactNode } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { AdaptiveRow } from '@/components/AdaptiveRow';
import Ionicons from '@/components/Icon';
import { type Recommendation, formatLoad } from '@macrolog/core';
import { useLocale, useT } from '@/i18n';
import { formatDate } from '@/lib/date-format';
import { useUnitSystem } from '@/lib/use-unit-system';
import { useTheme, useThemedStyles } from '@/lib/theme-context';
import { TARGET } from '@/theme';
import { createStyles } from '@/components/train/train-styles';
import { basisText, recommendationText } from '@/components/train/recommendation-text';
import type { I18nKey } from '@/i18n';

/**
 * The call as one plain sentence (UX_AUDIT S24-15, 2026-11-19). The note led
 * with "145 lb · INCREASE" and a reason full of numbers; someone who does not
 * know the vocabulary needs the instruction first. Nothing is taken away —
 * the headline, target and reason stay — and a collapsed card (`compact`)
 * does not carry it.
 */
const PLAIN: Partial<Record<string, I18nKey>> = {
  increase: 'train.rec.plain.increase',
  hold: 'train.rec.plain.hold',
  drop: 'train.rec.plain.drop',
  'repeat-invalid': 'train.rec.plain.repeat',
  stalled: 'train.rec.plain.stalled',
  start: 'train.rec.plain.start',
};

/**
 * The engine's call for one exercise: load · ACTION, "Target: ≥ N reps", the
 * reason with its numbers, what to expect at a new load, and the stall
 * diagnosis when there is one. Rendered on the active-session card and under
 * a template before the session starts (progression engine layer 6).
 *
 * The sets start at the call's load (`seedCallLoad`), so the headline is a
 * chip only when the untouched sets hold something else (`currentLoad`) —
 * the lifter switched to the template's load, or a mid-session add — and
 * tapping it puts the call's load back. When the template prescribes a
 * different load, a "Template: X" line under the headline is the other half
 * of that switch (owner, 2026-10-09: the card said HOLD 20 over sets at the
 * template's 25, with nothing saying where the 25 came from). Either tap
 * lands on every untouched set of the LIVE session (`loadTargetIndices`).
 *
 * `onSettings` opens the lift's settings (effort standard, rep range). It sits
 * on the note because the note is where the call is read, which is where the
 * question arises.
 */
/**
 * The headline (or its chip) gives way to the gear, not the other way round.
 * A row child's default `flexShrink: 0` let a long headline at accessibility
 * text sizes ("REPEAT — couldn't judge last time" at xxl) claim the whole row
 * and push the 44 pt gear past the card's edge, where it could not be seen or
 * tapped (FINAL-SCORE F3, shot 30-session-top-superset-xxl). Shrinking makes
 * the headline wrap inside what the gear leaves.
 */
const SHRINK = { flexShrink: 1 } as const;

export function RecommendationNote({
  rec,
  compact = false,
  currentLoad,
  templateLoad,
  onAccept,
  onSettings,
  name,
  inline = false,
  footer,
  testID,
}: {
  rec: Recommendation;
  /** Headline, target and reason only — for the template list. */
  compact?: boolean;
  /** What the live session's untouched sets hold now (`untouchedLoad`);
   *  absent when no set is left to move. */
  currentLoad?: number;
  /** The template's load for this lift (`SessionExercise.targetLoad`). */
  templateLoad?: number;
  onAccept?: (load: number) => void;
  onSettings?: () => void;
  /** The lift's name, for the gear's label: "Lift settings" alone was the
   *  same on every row of a template list (train-ux X16). */
  name?: string;
  /** The live card's one-sentence form (S25 Train-5). */
  inline?: boolean;
  /** Inline only: what shares the footer row with the template link (the
   *  card's "How to do it"). */
  footer?: ReactNode;
  testID?: string;
}) {
  const t = useT();
  const unitSystem = useUnitSystem();
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const locale = useLocale();
  const text = recommendationText(rec, unitSystem, t);
  if (!text) return null;
  // One number and the session it comes from (train audit round 2, A1): it
  // takes the place of the generic sentence and the number-heavy reason.
  const basis = basisText(rec, unitSystem, t, (d) => formatDate(d, locale, { month: 'numeric', day: 'numeric' }));

  const invalid = rec.action === 'repeat-invalid';
  const plainKey = compact && !inline ? undefined : PLAIN[text.call];
  const differs = (a: number | undefined, b: number | undefined) => a != null && b != null && Math.abs(a - b) >= 0.01;
  const canAccept = onAccept != null && differs(rec.load, currentLoad);
  // Only beside a call that names a different load: a template that agrees
  // with the card has nothing to add.
  const showTemplate = !compact && templateLoad != null && differs(templateLoad, rec.load);
  const canUseTemplate = showTemplate && onAccept != null && differs(templateLoad, currentLoad);
  const templateLine = showTemplate ? t('train.rec.templateLoad', { load: formatLoad(templateLoad, unitSystem) }) : null;

  const gear = onSettings ? (
    <TouchableOpacity
      style={styles.recGear}
      onPress={onSettings}
      accessibilityRole="button"
      accessibilityLabel={name ? t('train.lift.openA11y', { name }) : t('train.rec.settings')}
      testID={testID ? `${testID}-settings` : undefined}
    >
      <Ionicons name="options-outline" size={16} color={colors.faint} />
    </TouchableOpacity>
  ) : null;
  const acceptChip = canAccept ? (
    <TouchableOpacity
      style={[styles.bumpChip, SHRINK]}
      onPress={() => onAccept(rec.load as number)}
      // 32 pt chip + 8 + 8 = 48: Android's floor, not only iOS's 44.
      hitSlop={{ top: 8, bottom: 8 }}
      accessibilityRole="button"
      accessibilityHint={text.load ? t('train.rec.acceptHint', { load: text.load }) : undefined}
      testID={testID ? `${testID}-accept` : undefined}
    >
      <Text style={styles.bumpText}>{text.headline}</Text>
    </TouchableOpacity>
  ) : null;
  const templateLink = templateLine ? (
    canUseTemplate ? (
      <TouchableOpacity
        onPress={() => onAccept?.(templateLoad as number)}
        // A full target: the ~30 pt line under the headline was the
        // smallest button in the session (train-ux L3).
        style={{ minHeight: TARGET, justifyContent: 'center' }}
        accessibilityRole="button"
        accessibilityHint={t('train.rec.templateLoadHint')}
        testID={testID ? `${testID}-template` : undefined}
      >
        <Text style={[styles.recNote, styles.recTemplateLink]}>{templateLine}</Text>
      </TouchableOpacity>
    ) : (
      <Text style={styles.recNote} testID={testID ? `${testID}-template` : undefined}>{templateLine}</Text>
    )
  ) : null;
  const tail = (
    <>
      {text.target ? (
        <Text style={styles.recTarget} testID={testID ? `${testID}-target` : undefined}>{text.target}</Text>
      ) : null}
      {!inline && (compact && basis ? basis : text.reason) ? (
        <Text style={styles.recReason} testID={testID ? `${testID}-reason` : undefined}>{compact && basis ? basis : text.reason}</Text>
      ) : null}
      {!compact && text.expect ? (
        <Text style={styles.recNote} testID={testID ? `${testID}-expect` : undefined}>{text.expect}</Text>
      ) : null}
      {!compact
        ? text.notes.map((line, i) => (
            <Text key={i} style={styles.recNote} testID={testID ? `${testID}-note` : undefined}>{line}</Text>
          ))
        : null}
      {text.warnings.map((line, i) => (
        <View key={i} style={styles.recWarnRow} testID={testID ? `${testID}-warning` : undefined}>
          <Ionicons name="information-circle-outline" size={15} color={colors.ink} />
          <Text style={styles.recWarnText}>{line}</Text>
        </View>
      ))}
      {!compact && text.last ? <Text style={styles.recLast}>{text.last}</Text> : null}
      {!compact && text.stall.length > 0 ? (
        <View style={styles.recStall} testID={testID ? `${testID}-stall` : undefined}>
          {text.stall.map((line, i) => (
            <Text key={i} style={i === 0 ? styles.recStallHead : styles.recStallLine}>{line}</Text>
          ))}
        </View>
      ) : null}
    </>
  );

  // The live card (S25 Train-5): the instruction and its reason are ONE
  // sentence, and the weight is not repeated — the set rows under it already
  // hold the call's load. "175 lb · INCREASE", "Template: 170 lb", "Add
  // weight today.", the reason and "175 lb (79.4 kg)" were five lines and
  // four copies of the weight above set 1. The headline comes back only as
  // the chip that puts the call's load back on the sets.
  //
  // S25 round 2, Train-2: the template's load is folded INTO the sentence —
  // "175 lb today, up from 170 lb." — where it was a teal "Template: 170 lb"
  // chip, a fourth way the card showed a weight. The lift's settings moved to
  // the card's ⋯ (no gear here when `onSettings` is absent).
  if (inline) {
    const from = templateLoad != null && rec.load != null && differs(templateLoad, rec.load) ? formatLoad(templateLoad, unitSystem) : null;
    const lead = from && text.load
      ? text.call === 'increase'
        ? t('train.rec.plain.increaseFrom', { load: text.load, from })
        : text.call === 'drop'
          ? t('train.rec.plain.dropFrom', { load: text.load, from })
          : text.call === 'hold'
            ? t('train.rec.plain.holdFrom', { load: text.load, from })
            : null
      : null;
    const sentence = basis
      ? [basis, from ? t('train.rec.basis.templateSays', { from }) : null].filter(Boolean).join(' ')
      : [lead ?? (plainKey ? t(plainKey) : text.headline), text.reason].filter(Boolean).join(' ');
    return (
      <View style={styles.recBlock} testID={testID}>
        {acceptChip ? <View style={styles.recHeadRow}>{acceptChip}</View> : null}
        <View style={styles.recHeadRow}>
          {invalid ? <Ionicons name="alert-circle-outline" size={15} color={colors.muted} /> : null}
          <Text style={[styles.recPlain, SHRINK, { flexGrow: 1 }]} testID={testID ? `${testID}-plain` : undefined}>
            {sentence}
          </Text>
          {gear}
        </View>
        {tail}
        {footer ? (
          <AdaptiveRow gap={16} testID={testID ? `${testID}-footer` : undefined}>
            {footer}
          </AdaptiveRow>
        ) : null}
      </View>
    );
  }

  return (
    <View style={compact ? styles.recCompact : styles.recBlock} testID={testID}>
      <View style={styles.recHeadRow}>
        {invalid ? <Ionicons name="alert-circle-outline" size={15} color={colors.muted} /> : null}
        {acceptChip ?? (
          <Text style={[styles.recHeadline, invalid && styles.recHeadlineInvalid, SHRINK]}>{text.headline}</Text>
        )}
        {gear}
      </View>
      {templateLink}
      {basis || plainKey ? (
        <Text style={styles.recPlain} testID={testID ? `${testID}-plain` : undefined}>{basis ?? (plainKey ? t(plainKey) : '')}</Text>
      ) : null}
      {tail}
    </View>
  );
}
