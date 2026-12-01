import { measureUnit, type UnitSystem } from '@macrolog/core';
import type { TFn } from '@/i18n';

/**
 * The tape unit as the reader's language abbreviates it: "cm", or inches as
 * "in" / "pulg" / "pol". Core's `measureUnit` is language-free and printed
 * "in" in the middle of Spanish, beside Refine's "pulg" (S25 ES-2). Display
 * only — compare against core's value, never this.
 */
export function measureUnitLabel(unitSystem: UnitSystem | undefined, t: TFn): string {
  return measureUnit(unitSystem) === 'cm' ? 'cm' : t('refine.inches');
}
