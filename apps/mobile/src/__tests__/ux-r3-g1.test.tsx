/**
 * UX round 3 (2026-12-13), group 1: Trends, plan figures, Settings, History,
 * Body. The Trends screen's own changes are in `trends-screen.test.tsx` and
 * Body's in `body-rescore.test.tsx`; these are the pieces that render alone.
 */
import React from 'react';
import { SLEEP_WINDOW_DAYS, sleepWindow } from '@macrolog/core';
import { renderWithProviders as render } from '@/test-utils';
import { GoalPaceFields } from '@/components/GoalPaceFields';
import { SleepTrendsCard } from '@/components/SleepTrendsCard';
import type { SleepTrends } from '@/hooks/useSleepTrends';
import { cellMonthLabel } from '@/lib/calendar-label';
import { tabTailBand, TAB_SCROLL_BAND } from '@/lib/glass';
import { en } from '@/i18n/en';
import { esPR } from '@/i18n/es-PR';
import { ptBR } from '@/i18n/pt-BR';

jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: null }) }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
}));

const DICTS = [en, esPR, ptBR] as Record<string, string>[];

describe('ignia-t-trends-U-HIER-2-2 — the sleep legend keeps its duration on one line', () => {
  it('no breaking space inside "7 h 9 min"', async () => {
    const keys = Array.from({ length: SLEEP_WINDOW_DAYS }, (_, i) => `2026-03-${String(i + 1).padStart(2, '0')}`);
    const byDay = Object.fromEntries(keys.map((k) => [k, { hours: 7.15, source: 'import' as const }]));
    const sleep: SleepTrends = { kind: 'card', window: sleepWindow(byDay, keys), contrast: null };
    const ui = await render(<SleepTrendsCard sleep={sleep} />);
    const legend = ui.getByText(/Line: your typical night/);
    const s = ([] as unknown[]).concat(legend.props.children).join('');
    const dur = s.slice(s.lastIndexOf(', ') + 2);
    expect(dur).toMatch(/\d/);
    expect(dur).not.toMatch(/ /);
  });
});

describe('Daily targets pace stepper (ignia-p-daily-targets-P-IOS-01-1, U-OTHER-1)', () => {
  const fields = (over: Partial<React.ComponentProps<typeof GoalPaceFields>> = {}) => (
    <GoalPaceFields goal="lose" pace={0.8} onGoal={jest.fn()} onPace={jest.fn()} unitSystem="us" tdee={null} profile={null} {...over} />
  );

  it('− and + are fixed-size glyphs, not scaled text', async () => {
    const ui = await render(fields());
    expect(ui.getByTestId('refine-pace-minus')).toBeTruthy();
    expect(ui.getByTestId('refine-pace-plus')).toBeTruthy();
    // A Text "−" scaled with font.h2 and vanished at AX5.
    expect(ui.queryAllByText(/^[−+]$/)).toHaveLength(0);
  });

  it('while a plan runs, the stepper says it is the usual pace and when it applies', async () => {
    const ui = await render(fields({ planKcal: 2200, planUntil: 'Feb 10' }));
    expect(ui.getByTestId('refine-pace-usual')).toHaveTextContent('Your usual pace: it applies again after Feb 10.');
  });

  it('no plan, no line', async () => {
    const ui = await render(fields());
    expect(ui.queryByTestId('refine-pace-usual')).toBeNull();
  });
});

describe('ignia-s-history-M-TRUNC-2-1 — calendar month labels fit the cell', () => {
  it('pt-BR "1 dez", es "1 dic", en "Dec 1": no "de", no dot, one line', () => {
    expect(cellMonthLabel('2026-12-01', 'pt-BR')).toBe('1 dez');
    expect(cellMonthLabel('2026-12-01', 'es-PR')).toBe('1 dic');
    expect(cellMonthLabel('2026-12-01', 'en')).toBe('Dec 1');
  });
});

describe('copy (ignia-t-settings-U-OTHER-3, ignia-t-body-P-MOB-A59-1, ignia-t-trends-W-UNIT-1)', () => {
  it('the toggle is named by its feature, not a quoted prompt', () => {
    for (const d of DICTS) expect(d['settings.trackerDayLogged']).not.toMatch(/["“”?¿]/);
    expect(en['settings.trackerDayLogged']).toBe('Day-complete check');
  });
  it('Body fat says "2 weeks" in numerals, every locale', () => {
    for (const d of DICTS) expect(d['body.bfNext']).toMatch(/ 2 semanas| 2 weeks/);
  });
  it('the plan sentences carry {ref} in every locale', () => {
    for (const d of DICTS) {
      for (const k of ['trends.budgetTakeLastPlan', 'trends.budgetTakeLastEvenPlan', 'trends.budgetTakeLastOverPlan']) {
        expect(d[k]).toContain('{ref}');
        expect(d[k]).toContain('{left}');
      }
    }
  });
});

describe('tab tails (ignia-t-trends/t-body/t-train M-LEN-2-1)', () => {
  it('shorter than the old band, and still clears the raised +', () => {
    // jest has no Liquid Glass: the opaque bar, where only the + overhangs.
    expect(tabTailBand(34)).toBeLessThan(TAB_SCROLL_BAND);
    expect(tabTailBand(34)).toBeGreaterThanOrEqual(26 + 16);
  });
});
