import { parseYmd } from '@macrolog/core';
import type { Locale } from '@/i18n';
import { formatDate } from '@/lib/date-format';

/** A calendar cell's "Dec 1" / "1 dez": the day and the short month, with no
 *  connecting "de" and no abbreviation dot, kept on one line. pt-BR's own
 *  "1 de dez." truncated to "1 de d…" in the cell (UX r3
 *  ignia-s-history-M-TRUNC-2-1). English leads with the month, the others with
 *  the day, as each locale's own short date does. */
export function cellMonthLabel(dateKey: string, locale: Locale): string {
  const date = parseYmd(dateKey);
  const month = formatDate(date, locale, { month: 'short' }).replace(/\.$/, '');
  const day = String(date.getDate());
  return locale === 'en' ? `${month}\u00a0${day}` : `${day}\u00a0${month}`;
}
