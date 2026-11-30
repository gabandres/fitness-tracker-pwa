import type { Locale, TFn } from '@/i18n';
import { formatDate } from '@/lib/date-format';

/**
 * When a template was last done, in the ONE form Train uses for it (S25
 * round 2, Train-11): "done today", "last done yesterday", "last done
 * Tuesday" inside a week, "last done 12 days ago" past it, "never done".
 * The Next up card and the template cards said "last done yesterday" and
 * "last Nov 29" about the same workout.
 *
 * `daysAgo` is counted in the user's days (core `daysAgoIn`); `at` names the
 * weekday. Past a week a weekday stops being useful ("last Tue" three weeks
 * on is a lie a count is not), so it becomes a count.
 */
export function lastDoneText(daysAgo: number | null | undefined, at: Date | null | undefined, t: TFn, locale: Locale): string {
  if (daysAgo == null) return t('train.nextNever');
  if (daysAgo === 0) return t('train.nextToday');
  if (daysAgo === 1) return t('train.nextYesterday');
  if (daysAgo <= 7 && at) return t('train.nextLast', { day: formatDate(at, locale, { weekday: 'long' }) });
  return t('train.nextDaysAgo', { n: daysAgo });
}
