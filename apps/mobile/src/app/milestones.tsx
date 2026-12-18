import Ionicons from '@/components/Icon';
import { StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DERIVED_MILESTONES, type MilestoneKey, STREAK_MILESTONES, sortMilestones } from '@macrolog/core';
import { DetailScrollView } from '@/components/DetailHeader';
import { SettingsSection } from '@/components/settings/SettingsParts';
import { type I18nKey, useLocale, useT } from '@/i18n';
import { useMilestoneRecord } from '@/hooks/useMilestones';
import { useMilestoneEvidenceDates } from '@/hooks/useMilestoneEvidenceDates';
import { DATED_MILESTONES, realEarnedDate, withDerivedMilestones } from '@/lib/milestone-dates';
import { useFirstMeasuredDay } from '@/hooks/useFirstMeasuredDay';
import { useAuth } from '@/lib/auth';
import { knownStreak } from '@/lib/known-streak';
import { formatDate, formatNumber } from '@/lib/date-format';
import { enterUp } from '@/lib/motion';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { contentColumn, font, radius, space, type } from '@/theme';

/**
 * One glyph per EARNED milestone (S25 r7 SET-8): four identical "Earned" cards
 * read as one row repeated. An icon says what kind of thing was done — the
 * scale, the barbell, the streak's flame — and nothing about what is not done
 * yet: only earned rows are ever drawn (the module note below).
 */
const MILESTONE_ICON: Record<MilestoneKey, keyof typeof Ionicons.glyphMap> = {
  'first-weigh-in': 'scale-outline',
  'first-scan': 'scan-outline',
  'first-workout': 'barbell-outline',
  'first-fast': 'timer-outline',
  'streak-7': 'flame-outline',
  'streak-14': 'flame-outline',
  'streak-30': 'flame-outline',
  'streak-60': 'flame-outline',
  'streak-100': 'flame-outline',
  'meals-100': 'restaurant-outline',
  'goal-reached': 'flag-outline',
  'first-measured': 'analytics-outline',
};

/** The icon well beside each row. */
const WELL = 40;

/**
 * The milestone archive — everything this account has on record.
 *
 * ## It renders ONLY what was earned, and that is the design, not a shortcut
 *
 * The obvious version of this screen lists all eleven milestones and greys out
 * the ones you have not reached. That version is a progress meter in the shape
 * of a list, and it is the exact mechanism the 2026-08-29 review banned when it
 * permitted this feature at all: `UX_AUDIT.md` §S12 rejects shame-based
 * gamification, and milestones were allowed through as a NARROWING of that — a
 * record of what happened is fine, a ladder to climb is not.
 *
 * It also fixes the worst screen this feature could otherwise ship. A new
 * install opening a list of eleven locked rows reads as *"you have achieved
 * nothing"* — the single most off-brand thing a product positioned on **calm**
 * could show someone on day one. The empty state says one plain sentence
 * instead.
 *
 * `sortMilestones` is what enforces this: it filters `MILESTONE_ORDER` down to
 * what is on file and cannot return an unearned key.
 *
 * ## "Recorded", not "Achieved on"
 *
 * A streak length is not an event — nothing writes when it ticks over — so
 * derived milestones are evaluated when the app next opens Today, and the date
 * is when Ignia noticed rather than when the act happened. The copy says
 * `Recorded {date}` and claims no more than that. See `useMilestones.ts`.
 *
 * ## It is a ROOT route, not a tab
 *
 * Pushed over the tabs on the native stack (UX_AUDIT S18-14,
 * `lib/root-stack.ts`): no tab bar, no raised + over the last row, swipe-back
 * on iOS and hardware back on Android. It was `(app)/milestones.tsx` until
 * 2026-09-28. Its header is the shared native one from the root layout
 * (S21-9), which also gives a cold `ignia://milestones` its way back.
 *
 * (S21-7 asked for an "Up next" section — the next unearned milestones with
 * progress. Declined for the reason above: it is the ladder this screen was
 * permitted on condition of not being.)
 *
 * **Relaxed by the owner (S25 r17):** ONE "Next milestone" line under the
 * streak, naming the next streak milestone and nothing more — no count of days
 * to go, no progress bar, no locked rows. The list below still renders earned
 * milestones only.
 *
 * **Relaxed once more (S25 r24 MIL-1, the round-24 brief):** under that line,
 * the streak against that milestone's length — "21 of 30 days" and a thin
 * teal bar. Days already logged over the milestone's length: no "to go", no
 * nudge, no locked rows (`milestones-copy.test.ts` holds its shape).
 */
/**
 * Month + day + year, no weekday and no time.
 *
 * The precision is the point: a derived milestone's timestamp is when the app
 * evaluated, so showing `2:14 PM` would dress an approximation up as an
 * observation. A date is as much as this record can honestly claim.
 */
const MILESTONE_DATE: Intl.DateTimeFormatOptions = {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
};

export default function MilestonesScreen() {
  const { user } = useAuth();
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();

  const record = useMilestoneRecord(user?.uid);
  const ready = record.ready;
  // Plus the derived `first-measured` (the target history's first measured
  // day): it has a real date of its own and is never part of the backfill.
  const firstMeasured = useFirstMeasuredDay(user?.uid);
  const earned = withDerivedMilestones(record.earned, firstMeasured);
  const rows = sortMilestones(Object.keys(earned));
  const stored = rows.filter((k) => !DERIVED_MILESTONES.includes(k));
  // The streak Today's chip shows, handed over by the chip (S25 LOG-4: "21"
  // in a flame was never explained anywhere). Absent or 0: no header.
  const { streak: streakParam } = useLocalSearchParams<{ streak?: string }>();
  // From Settings there is no param: the streak Today last computed, so the
  // screen is the same from either door (S25 r6 TL-11).
  const streak = Math.max(0, Math.floor(Number(streakParam) || 0)) || knownStreak();
  // The one streak milestone after the current streak, by NAME only (S25 r17,
  // the owner relaxed the copy rule): no count of days to go, no locked rows.
  const nextStreak = STREAK_MILESTONES.find((n) => n > streak && !(`streak-${n}` in earned)) ?? null;
  // The first run BACKFILLS: everything earned before milestones existed was
  // recorded the day they arrived, so several rows share that first date
  // (S25 LOG-4, "all dated today"). The date cannot be rewritten — the record
  // is write-once — so the screen says why they match instead.
  // The first-run backfill: several milestones stamped the day Ignia began
  // keeping the record. Those rows say "Earned" and no date (S25 r4 MS-2):
  // "Earned on or before Nov 30, 2026" on every row read like a bug, and the
  // date was never the day it happened. A milestone earned since keeps its
  // real date.
  const firstDay = stored.length > 1 ? Math.min(...stored.map((k) => earned[k].getTime())) : null;
  const firstLabel = firstDay != null ? formatDate(new Date(firstDay), locale, MILESTONE_DATE) : null;
  const backfilled =
    firstLabel != null && stored.filter((k) => formatDate(earned[k], locale, MILESTONE_DATE) === firstLabel).length > 1;
  const isBackfilled = (k: MilestoneKey) =>
    backfilled && !DERIVED_MILESTONES.includes(k) && formatDate(earned[k], locale, MILESTONE_DATE) === firstLabel;
  // Where the account's own data holds the day it happened (S25 r5), a
  // backfilled row shows that day — "Earned Oct 2, 2026" — instead of no date.
  // Read only for those rows; streaks have no such date and stay "Earned".
  const wantDates = DATED_MILESTONES.filter((k) => k in earned && isBackfilled(k));
  const evidence = useMilestoneEvidenceDates(user?.uid, wantDates);
  const created = user?.metadata?.creationTime ? new Date(user.metadata.creationTime) : null;

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <DetailScrollView contentContainerStyle={styles.body}>
        {streak > 0 ? (
          <View style={styles.streakCard} accessible testID="milestones-streak">
            <Text style={styles.streakValue}>{t('milestones.streakValue', { n: formatNumber(streak, locale) })}</Text>
            <Text style={styles.streakBody}>{t('milestones.streakBody')}</Text>
            {nextStreak ? (
              <>
                <Text style={styles.streakNext} testID="milestones-next">
                  {t('milestones.nextStreak', { title: t(`milestones.streak-${nextStreak}` as I18nKey) })}
                </Text>
                {/* How far along, as days logged of its length (S25 r24 MIL-1). */}
                <View style={styles.progressRow} testID="milestones-progress">
                  <View style={styles.progressTrack} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                    <View
                      style={[styles.progressFill, { width: `${Math.min(100, Math.round((streak / nextStreak) * 100))}%` }]}
                      testID="milestones-progress-fill"
                    />
                  </View>
                  <Text style={styles.progressText}>
                    {t('milestones.nextProgress', { n: formatNumber(streak, locale), total: formatNumber(nextStreak, locale) })}
                  </Text>
                </View>
              </>
            ) : null}
          </View>
        ) : null}
        {/* A section heading in Settings' own style (S25 r18 MIL-1): as grey
            body text it read as a caption of the streak card above. */}
        <SettingsSection>{t('milestones.settingsSub')}</SettingsSection>

        {/* `ready` gates the empty state, not the list. Showing "nothing here
            yet" for the half-second before the listener answers would tell a
            user with fifty milestones that they have none. */}
        {rows.length === 0 ? (
          ready ? (
            <Text style={styles.empty} testID="milestones-empty">
              {t('milestones.empty')}
            </Text>
          ) : null
        ) : (
          rows.map((key, i) => {
            const name = t(`milestones.${key}` as I18nKey);
            const date = formatDate(earned[key], locale, MILESTONE_DATE);
            const real = isBackfilled(key) ? realEarnedDate(key, earned[key], evidence, created) : null;
            // An undated streak row says what it took (S25 r25 MIL-2): four
            // bare "Earned" rows read as a receipt. No date is known for a
            // streak, so none is guessed.
            const streakDays = /^streak-(\d+)$/.exec(key)?.[1];
            const recorded = real
              ? t('milestones.earnedOn', { date: formatDate(real, locale, MILESTONE_DATE) })
              : isBackfilled(key)
                ? streakDays
                  ? t('milestones.earnedStreak', { n: formatNumber(Number(streakDays), locale) })
                  : // And a first-* row with no date on file says what it began
                    // (S25 r26 MIL-3, r27), not a bare "Earned" or "first" twice.
                    key.startsWith('first-')
                    ? t('milestones.earnedFirst')
                    : t('milestones.earnedUndated')
                : t('milestones.recorded', { date });
            return (
            // One element per row for a screen reader — "A week of logging,
            // Recorded Oct 2, 2026" — rather than a title and a date as two
            // stops with nothing tying them together. The icon is decoration
            // and has nothing to say.
            <Animated.View
              key={key}
              entering={enterUp(i)}
              style={styles.row}
              accessible
              accessibilityLabel={t('milestones.rowA11y', { name, recorded })}
              testID={`milestone-${key}`}
            >
              <View style={styles.well} testID={`milestone-${key}-icon`}>
                <Ionicons
                  name={MILESTONE_ICON[key]}
                  size={20}
                  color={colors.teal}
                  accessibilityElementsHidden
                  importantForAccessibility="no"
                />
              </View>
              <View style={styles.rowCol}>
                <Text style={styles.rowTitle}>{name}</Text>
                <Text style={styles.rowMeta}>{recorded}</Text>
              </View>
            </Animated.View>
            );
          })
        )}
        {/* What adds a row, under the list (S25 r24 MIL-1): the lower page
            was empty, and nothing said how this record grows. */}
        {rows.length > 0 ? (
          <Text style={styles.footer} testID="milestones-footer">
            {t('milestones.footer')}
          </Text>
        ) : null}
      </DetailScrollView>
    </SafeAreaView>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.paper },
    // `space.xl` is enough here: nothing floats over this screen since it left
    // the tab group (S18-14). The `FAB_BAND` rule still applies to every tab —
    // `fab-band-clearance.test.ts` — this simply is not one any more.
    body: { ...contentColumn, paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: space.xl, gap: space.md },
    empty: { fontSize: font.body, color: colors.muted, lineHeight: 24 },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.md,
      backgroundColor: colors.card,
      borderRadius: radius.lg,
      paddingVertical: space.md,
      paddingHorizontal: space.lg,
    },
    // Teal, not the brand red (S25 TODAY-5): red is for errors and destructive
    // actions; a record of something done is neither. The well replaces the
    // r6 accent rule (r7 SET-8).
    well: {
      width: WELL,
      height: WELL,
      borderRadius: WELL / 2,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.tealSoft,
    },
    rowCol: { flex: 1, gap: 2 },
    // Manrope — never paired with `fontWeight` (ADR-0014).
    rowTitle: { fontSize: font.body, fontFamily: type.heading, color: colors.ink },
    rowMeta: { fontSize: font.small, color: colors.muted },
    streakCard: { backgroundColor: colors.card, borderRadius: radius.lg, padding: space.lg, gap: space.xs },
    // Manrope — never paired with `fontWeight` (ADR-0014).
    streakValue: { fontSize: font.h3, fontFamily: type.heading, color: colors.ink },
    streakBody: { fontSize: font.small, color: colors.muted, lineHeight: 20 },
    streakNext: { fontSize: font.small, color: colors.ink, lineHeight: 20, marginTop: space.xs },
    progressRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.xs },
    progressTrack: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.tealSoft, overflow: 'hidden' },
    progressFill: { height: 6, borderRadius: 3, backgroundColor: colors.teal },
    progressText: { fontSize: font.small, color: colors.muted },
    footer: { fontSize: font.small, color: colors.muted, lineHeight: 20, marginTop: space.md, textAlign: 'center' },
  });
