import { maintenanceStatus, maintenanceView, type MaintenanceStatus, type MaintenanceView, type TdeeResult } from '@macrolog/core';
import type { I18nKey, TFn } from '@/i18n';

/**
 * The words for core's `maintenanceStatus` — the one status Today's hero,
 * Today's note and Trends' badge all print for the same number (S25 TODAY-1).
 * A screen that labels maintenance reads it through this map, never its own
 * test of `source` or `confidence`.
 */
export const MAINTENANCE_STATUS_KEY: Record<MaintenanceStatus, I18nKey> = {
  measured: 'today.maintenanceStatus.measured',
  settling: 'today.maintenanceStatus.settling',
  holding: 'today.maintenanceStatus.holding',
  estimate: 'today.maintenanceStatus.estimate',
};

/**
 * The status line itself, one phrase on every screen (S25 r13 SET-3): a
 * settling estimate with days missing says how many ("Measured · 20 of 28
 * days logged" — Trends' phrase), else the plain status word. Today's hero,
 * Trends' badge and Daily targets all print this, so the three can no longer
 * qualify the same number three ways.
 */
export function maintenanceStatusText(input: TdeeResult | MaintenanceView | null | undefined, t: TFn): string {
  const view = input && 'source' in input ? maintenanceView(input, 0) : input;
  const status = maintenanceStatus(view);
  if (
    status === 'settling' &&
    view?.loggedDays != null &&
    view.spanDays != null &&
    view.loggedDays < view.spanDays
  ) {
    return t('trends.statusSettlingCount', { logged: view.loggedDays, span: view.spanDays });
  }
  return t(MAINTENANCE_STATUS_KEY[status]);
}

const STATUS_SENTENCE_KEY: Record<MaintenanceStatus, I18nKey> = {
  measured: 'targets.statusSentence.measured',
  settling: 'targets.statusSentence.settling',
  holding: 'targets.statusSentence.holding',
  estimate: 'targets.statusSentence.estimate',
};

/**
 * The same status as {@link maintenanceStatusText}, as a sentence (S25 r17
 * DT-1): Daily targets prints it after "Your logs put maintenance at 2,731
 * kcal.", where the tag "Measured · improves as you log." read as a fragment.
 * The status is still core's `maintenanceStatus`, so it cannot disagree with
 * Today's or Trends' tag.
 */
export function maintenanceStatusSentence(input: TdeeResult | MaintenanceView | null | undefined, t: TFn): string {
  const view = input && 'source' in input ? maintenanceView(input, 0) : input;
  const status = maintenanceStatus(view);
  if (status === 'settling' && view?.loggedDays != null && view.spanDays != null && view.loggedDays < view.spanDays) {
    return t('targets.statusSentence.settlingCount', { logged: view.loggedDays, span: view.spanDays });
  }
  return t(STATUS_SENTENCE_KEY[status]);
}
