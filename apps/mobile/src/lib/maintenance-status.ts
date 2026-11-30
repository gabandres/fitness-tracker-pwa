import type { MaintenanceStatus } from '@macrolog/core';
import type { I18nKey } from '@/i18n';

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
