/**
 * Retention lever 7 (2026-12-17): from the 7th logged day, the hero's
 * measure-progress footer adds what the days so far add up to — average intake
 * and the weigh-in direction (core `measurementSoFar`). It must never read as
 * a maintenance estimate before the 14 days (ADR-0024), in any locale.
 */
import React from 'react';
import { renderWithProviders as render } from '@/test-utils';
import type { MeasurementProgress, MeasurementSoFar } from '@macrolog/core';

jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: null }) }));

import { HeroRings } from '@/components/HeroRings';
import { LOCALES, LOCALE_DEFS } from '@/i18n/registry';

const base = { calConsumed: 600, calTarget: 2000, protConsumed: 40, protTarget: 150, carbs: 0, fat: 0, maintenance: null };
const progress: MeasurementProgress = {
  loggedDays: 8, neededDays: 14, daysToGo: 6, weighIns: 3, neededWeighIns: 2, weighInsToGo: 0, fraction: 8 / 14, notEnoughCompleteDays: false,
};
const nb = (s: string) => s.replace(/[\u00a0\u202f\u2009]/g, ' ');

describe('HeroRings soFar (lever 7)', () => {
  it('absent: the footer is as before', async () => {
    const view = await render(<HeroRings {...base} progress={progress} />);
    expect(view.queryByTestId('measure-progress')).toBeTruthy();
    expect(view.queryByTestId('measure-so-far')).toBeNull();
  });

  it('intake so far, then the weight direction; spoken with "calories"', async () => {
    const soFar: MeasurementSoFar = { avgKcal: 1850, days: 7, weight: 'down' };
    const view = await render(<HeroRings {...base} progress={progress} soFar={soFar} />);
    const line = view.getByTestId('measure-so-far');
    expect(nb(String(line.props.children))).toBe('So far: about 1,850 kcal a day on fully logged days · weight trending down');
    expect(line.props.accessibilityLabel).toMatch(/1,850 calories a day/);
  });

  it('no weight direction without a pace', async () => {
    const view = await render(<HeroRings {...base} progress={progress} soFar={{ avgKcal: 2100, days: 4, weight: null }} />);
    expect(nb(String(view.getByTestId('measure-so-far').props.children))).toBe('So far: about 2,100 kcal a day on fully logged days');
  });

  it('never rendered once measured mode is open (the footer belongs to maintenance)', async () => {
    const view = await render(<HeroRings {...base} progress={null} soFar={{ avgKcal: 2100, days: 4, weight: null }} />);
    expect(view.queryByTestId('measure-so-far')).toBeNull();
  });

  it('the copy never claims a burn or a maintenance, in any locale', () => {
    const banned: Record<string, RegExp> = {
      en: /burn|maintenance|tdee|expend/i,
      'es-PR': /quema|mantenimiento|gasto|tdee/i,
      'pt-BR': /queima|manutenção|gasto|tdee/i,
    };
    for (const locale of LOCALES) {
      const dict = LOCALE_DEFS[locale as keyof typeof LOCALE_DEFS].dict as Record<string, string>;
      const keys = Object.keys(dict).filter((k) => k.startsWith('today.soFar'));
      expect(keys.length).toBe(5);
      for (const k of keys) expect(`${locale} ${k}: ${dict[k]}`).not.toMatch(banned[locale]);
    }
  });
});
