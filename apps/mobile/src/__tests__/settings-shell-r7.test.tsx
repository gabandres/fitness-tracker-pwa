import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderWithProviders as render } from '@/test-utils';
import { GoalPaceFields } from '@/components/GoalPaceFields';
import { LOCALE_DEFS } from '@/i18n/registry';
import { WHATS_NEW_ITEMS } from '@/lib/whatsNew';
import { PROTEIN_ICON } from '@/theme';

/**
 * S25 round 7, batch D — Settings and the shell.
 *
 * Rendered where a render can see it (the pace line); a source scan where the
 * thing lives in the root layout or a route jest does not mount whole.
 */
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' } }) }));

const SRC = join(__dirname, '..');
const read = (rel: string) => readFileSync(join(SRC, rel), 'utf8');
const en = LOCALE_DEFS.en.dict as Record<string, string>;

describe('SHELL-5 — no screen lays out before the display fonts', () => {
  // A screen mounted under the splash before Manrope registered kept the
  // system face (Fabric reuses an unchanged text node's layout): Today's
  // "Today" and "Meals" on every cold start, while lazily mounted tabs had it.
  const root = read('app/_layout.tsx');

  it('the root stack renders no route content until fontsReady', () => {
    expect(root).toMatch(/screenLayout=\{\(\{ route, navigation, children \}\) => \(\s*<RelayoutBoundary/);
    expect(root).toMatch(/\{!fontsReady \? null : route\.name === 'sheet' \?/);
  });

  it('the navigator itself is still always mounted, and the splash still waits for the fonts', () => {
    expect(root).not.toMatch(/fontsReady \? <Stack|fontsReady && <Stack/);
    expect(root).toMatch(/const gateSettled = !initializing && fontsReady && decision !== 'wait';/);
  });
});

describe('SET-13 — the pace asked for, beside the pace happening', () => {
  const fields = (actualLbPerWeek?: number | null) => (
    <GoalPaceFields
      goal="lose"
      pace={0.8}
      onGoal={jest.fn()}
      onPace={jest.fn()}
      unitSystem="us"
      tdee={null}
      profile={null}
      actualLbPerWeek={actualLbPerWeek}
    />
  );

  it("says the trend in Body's and Trends' words", async () => {
    const ui = await render(fields(-1.4));
    expect(ui.getByTestId('refine-pace-actual')).toHaveTextContent(
      /^Your weight lately: Losing 1\.4[\s ]lb a week \(last 4 weeks\)$/,
    );
    // Built by trend-copy's `paceText`, the helper Body and Trends print with.
    expect(read('components/GoalPaceFields.tsx')).toMatch(/weightPaceText\(actualLbPerWeek, unitSystem, t, locale\)/);
  });

  // S25 r17 DT-2: losing 1.4 under a chosen 0.8 says what the gap means, on a
  // measured maintenance only (the target is maintenance minus the pace).
  const measuredTdee = {
    trueTdee: 2600, newDailyTarget: 2200, weightChangeTrend: -0.2, source: 'measured', reliable: true, loggingCompletenessPct: 90,
    windowDays: 40, intakeDays: 40, spanDays: 42, outliersDropped: 0, measuredTdee: 2600, confidence: 1, avgDailyIntake: 2000,
    weightSlopeLbsPerDay: -0.2, dailyDeficitAchieved: 600,
  } as never;
  const withTdee = (actual: number, tdee: unknown) => (
    <GoalPaceFields goal="lose" pace={0.8} onGoal={jest.fn()} onPace={jest.fn()} unitSystem="us" tdee={tdee as never} profile={null} actualLbPerWeek={actual} />
  );
  it('a faster actual pace says what the target is built for (S25 r17 DT-2)', async () => {
    const ui = await render(withTdee(-1.4, measuredTdee));
    // ONE sentence for both paces (S25 r19 DT-5; r18 DT-3 named the chosen
    // pace once): no separate "Your weight lately" line above it.
    expect(ui.getByTestId('refine-pace-gap')).toHaveTextContent(
      /^Losing 1\.4[\s ]lb a week \(last 4 weeks\); eating at your target should slow that to about 0\.8[\s ]lb a week\.$/,
    );
    expect(ui.queryByTestId('refine-pace-actual')).toBeNull();
  });
  it('a slower one says so; a near one, or no measured maintenance, says nothing', async () => {
    const slower = await render(withTdee(-0.3, measuredTdee));
    expect(slower.getByTestId('refine-pace-gap')).toHaveTextContent(/; eating at your target should bring that up to about 0\.8/);
    const near = await render(withTdee(-0.9, measuredTdee));
    expect(near.queryByTestId('refine-pace-gap')).toBeNull();
    const formula = await render(withTdee(-1.4, null));
    expect(formula.queryByTestId('refine-pace-gap')).toBeNull();
  });

  it('no line without a pace', async () => {
    const ui = await render(fields(null));
    expect(ui.queryByTestId('refine-pace-actual')).toBeNull();
  });

  it('Daily targets feeds it from useDailyTargets, the one pace', () => {
    expect(read('app/daily-targets.tsx')).toMatch(/actualLbPerWeek=\{view\.loaded \? \(view\.pace\?\.lbPerWeek \?\? null\) : null\}/);
    expect(read('hooks/useDailyTargets.ts')).toMatch(/weightPace\(weights, todayKey\)/);
  });
});

describe('SET-12 — What\'s new from Settings has the back circle', () => {
  it('Settings opens it as a sub-screen, which wears the shared detail header', () => {
    expect(read('app/settings.tsx')).toContain("router.push('/whats-new?from=settings' as Href)");
    const src = read('app/whats-new.tsx');
    expect(src).toMatch(/\{fromSettings \? \(\s*<Stack\.Screen\s+options=\{\{\s*\.\.\.detailHeader,/);
    expect(src).toMatch(/<HeaderBack testID="whats-new-back" onPress=\{leave\} \/>/);
  });
});

describe('SET-14 / SET-17 — copy', () => {
  it('Connected apps: the intro covers both directions', () => {
    expect(en['connected.intro']).toMatch(/^Apps Ignia shares data with\./);
  });

  it('Your data & account: "Email" fits beside its chip, and the subtitles have no closing period', () => {
    for (const dict of Object.values(LOCALE_DEFS).map((d) => d.dict as Record<string, string>)) {
      for (const k of ['settings.exportSub', 'settings.importSub', 'settings.deleteAccountSub']) {
        expect([k, dict[k]]).toEqual([k, expect.not.stringMatching(/\.$/)]);
      }
    }
    expect(en['signInMethods.password']).toBe('Email');
  });
});

describe('SET-15 — Redo setup names its step as the tour does', () => {
  it('"Step n of m" over the question, from the same key and style as the tour', () => {
    const src = read('app/onboarding.tsx');
    expect(src).toMatch(/testID="onboarding-step-label"\s*>\s*\{t\('tour\.progress', \{ n: dotIndex \+ 1, total: dotTotal \}\)\}/);
    const tour = read('app/tour.tsx');
    const style = /counter: \{[^}]*fontSize: font\.tiny, color: colors\.faint, letterSpacing: 0\.6, textTransform: 'uppercase'/;
    expect(tour).toMatch(style);
    expect(src).toMatch(style);
  });
});

describe('SET-16 — one protein glyph, and no third accent on What\'s new', () => {
  it('What\'s new draws protein with the token; the tour with Today\'s dot', () => {
    // r8 SET-19: the tour's numbers card uses Today's legend dot for protein.
    expect(read('app/tour.tsx')).toMatch(/dot: 'protein', labelKey: 'tour\.numbers\.protein'/);
    expect(WHATS_NEW_ITEMS.find((i) => i.titleKey === 'whatsNew.proteinSurfaces.title')?.icon).toBe(PROTEIN_ICON);
    expect(read('app/tour.tsx')).not.toMatch(/egg-outline/);
  });

  it("What's new icons are teal on a teal wash, not coral", () => {
    const src = read('app/whats-new.tsx');
    expect(src).toMatch(/color=\{colors\.teal\}/);
    expect(src).toMatch(/backgroundColor: colors\.tealSoft/);
    expect(src).not.toMatch(/colors\.accent/);
  });
});
