/**
 * UX round 2 (2026-12-12), group 1: Trends, plan figures, Settings, History.
 * Pure pieces and the small screens; the hook's plan cap is covered by the
 * Budget copy keys (`trends.budgetCapped*Plan`) and `planInForceToday`.
 */
import React from 'react';
import { recentWeeksGrid, monthGrid, type WeeklyBudget } from '@macrolog/core';
import { fireEvent, renderWithProviders as render } from '@/test-utils';
import { thisWeekLine, trendsAnswer } from '@/components/charts/trend-copy';
import { TrendsAnswerCard } from '@/components/TrendsAnswerCard';
import { glossaryPlanOf } from '@/components/NumbersGlossary';
import { planInForceToday, planRangeText } from '@/lib/plan-in-force';
import { en } from '@/i18n/en';
import { esPR } from '@/i18n/es-PR';
import { ptBR } from '@/i18n/pt-BR';
import type { TFn } from '@/i18n';

const t = ((key: keyof typeof en, vars?: Record<string, string | number>) =>
  String(en[key]).replace(/\{(\w+)\}/g, (_, k) => String(vars?.[k] ?? ''))) as unknown as TFn;
const plain = (s: string | null) => (s ?? '').replace(/[  ]/g, ' ').replace(/⁠/g, '');

let mockProfile: Record<string, unknown> | null = null;
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: mockProfile }) }));
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), replace: jest.fn(), push: jest.fn(), canGoBack: () => true }),
  useLocalSearchParams: () => ({ from: 'settings' }),
  Stack: { Screen: () => null },
}));
jest.mock('@/lib/whatsNew', () => ({
  ...jest.requireActual('@/lib/whatsNew'),
  markWhatsNewSeen: jest.fn(async () => undefined),
}));
import WhatsNew from '@/app/whats-new';

const plan = { homePlan: { nutrition: [{ from: '2020-01-01', to: '2099-02-10', kcalMin: 2050, kcalMax: 2300, proteinTarget: 165, proteinFloor: 150 }] } };

describe('U-WALK-3-1 — "Where you stand" says this week', () => {
  const bar = (dateKey: string, calories: number, extra: Partial<{ elapsed: boolean; assumed: boolean }> = {}) => ({
    dateKey, calories, elapsed: true, assumed: false, ...extra,
  });
  const budget = {
    dailyTarget: 2200,
    daysElapsed: 6,
    bars: [
      bar('2026-12-07', 2000), bar('2026-12-08', 2100), bar('2026-12-09', 0, { assumed: true }),
      bar('2026-12-10', 2150), bar('2026-12-11', 2090), bar('2026-12-12', 900), bar('2026-12-13', 0, { elapsed: false }),
    ],
  } as unknown as WeeklyBudget;

  it('averages the finished, logged days against the guide', () => {
    // (2000 + 2100 + 2150 + 2090) / 4 = 2085; today (900) and the assumed day are out.
    expect(plain(thisWeekLine(budget, 'guide', t, 'en'))).toBe('This week (Dec 7–11): 2,085 kcal a day, under your 2,200 kcal guide.');
  });
  it('says nothing before a finished day', () => {
    expect(thisWeekLine({ ...budget, daysElapsed: 1 } as WeeklyBudget, 'target', t, 'en')).toBeNull();
  });
  it('the card prints it under the answer', async () => {
    const answer = trendsAnswer({ loggedThisWeek: 5, weighIns: 4, hasTarget: true, unitSystem: 'us', t, locale: 'en', insights: { avgUnderTarget: 100, weightSlopeLbPerWeek: -0.5 } });
    const ui = await render(<TrendsAnswerCard answer={answer} onLogFood={jest.fn()} onLogWeight={jest.fn()} weekLine="This week: x" />);
    expect(ui.getByTestId('trends-answer-week')).toHaveTextContent('This week: x');
  });
});

describe('U-WALK-4-1 — the checklist counts today once it has a meal', () => {
  it('"1 of 3" and a line saying today is counted', async () => {
    const answer = trendsAnswer({ loggedThisWeek: 0, todayLogged: true, weighIns: 0, hasTarget: true, unitSystem: 'us', t, locale: 'en', insights: null });
    expect(answer).toMatchObject({ kind: 'checklist', foodDays: 1, todayCounted: true });
    const ui = await render(<TrendsAnswerCard answer={answer} onLogFood={jest.fn()} onLogWeight={jest.fn()} />);
    expect(ui.getByTestId('trends-step-food')).toHaveTextContent(/1 of 3/);
    expect(ui.getByTestId('trends-checklist-today')).toBeTruthy();
  });
  it('without a meal today, unchanged', () => {
    const answer = trendsAnswer({ loggedThisWeek: 0, weighIns: 0, hasTarget: true, unitSystem: 'us', t, locale: 'en', insights: null });
    expect(answer).toMatchObject({ kind: 'checklist', foodDays: 0 });
    expect(answer).not.toHaveProperty('todayCounted');
  });
});

describe('U-WALK-3-2 — History weeks start on Monday', () => {
  it('recent weeks: rows start on Monday', () => {
    const cells = recentWeeksGrid(new Date(2026, 11, 13), 5, 1); // a Sunday
    expect(cells[0].date.getDay()).toBe(1);
    // Sunday Dec 13 closes the last row, as it closes Trends' budget week.
    expect(cells[cells.length - 1].key).toBe('2026-12-13');
  });
  it('month grid: Monday first, the 1st in its column', () => {
    const cells = monthGrid(new Date(2026, 11, 15), 1); // Dec 1 2026 is a Tuesday
    expect(cells[0].date.getDay()).toBe(1);
    expect(cells[1].key).toBe('2026-12-01');
  });
  it('the default stays Sunday', () => {
    expect(recentWeeksGrid(new Date(2026, 11, 13))[0].date.getDay()).toBe(0);
  });
});

describe('plan figures (N-FIGURE-1, U-OTHER-2, W-TERM-1)', () => {
  it('planInForceToday reads the plan covering today', () => {
    const p = planInForceToday(plan, { calorieTarget: 2331, proteinTarget: 145, proteinMinTarget: 130 }, 'en');
    expect(p).toMatchObject({ kcalMin: 2050, kcalMax: 2300, protein: 165, floor: 150 });
    expect(planRangeText(p!, 'en')).toBe('2,050–2,300');
  });
  it('no plan, no figures', () => {
    expect(planInForceToday({}, { calorieTarget: 2331, proteinTarget: 145 }, 'en')).toBeNull();
  });
  it('the glossary names the plan’s own protein target and the usual one', () => {
    const g = glossaryPlanOf({ proteinTarget: 165, ownTarget: true, proteinFloor: 150, weeklyAvgMax: null } as never, 145, 'en');
    expect(g).toEqual({ floor: true, guide: false, ownProtein: { plan: '165', usual: '145' } });
  });
  it('the plan-cap copy names the plan’s ceiling, in every locale', () => {
    for (const dict of [en, esPR, ptBR] as Record<string, string>[]) {
      for (const k of ['trends.budgetCappedPlan', 'trends.budgetCappedLastPlan', 'trends.budgetCappedLastReachedPlan']) {
        expect(dict[k]).toContain('{maintenance}');
      }
    }
  });
});

describe('U-OTHER-1 — What’s new does not offer what is already on', () => {
  it('Protein first on through a plan: says so, no link', async () => {
    mockProfile = plan;
    const ui = await render(<WhatsNew />);
    expect(ui.queryByText('Turn on Protein first')).toBeNull();
    expect(ui.getByText(en['whatsNew.proteinSurfaces.isOn'])).toBeTruthy();
  });
  it('off: the link stays', async () => {
    mockProfile = { proteinFirst: false };
    const ui = await render(<WhatsNew />);
    await fireEvent.press(ui.getByText('Turn on Protein first'));
  });
});
