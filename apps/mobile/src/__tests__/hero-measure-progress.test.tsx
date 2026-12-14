jest.mock('@/lib/auth', () => ({
  useAuth: () => ({ user: { uid: 'u1' }, profile: null }),
}));

import { renderWithProviders as render } from '@/test-utils';
import { HeroRings } from '@/components/HeroRings';
import type { MaintenanceView, MeasurementProgress } from '@macrolog/core';

/**
 * The hero footer before measured mode opens (2026-09-10, retention: the
 * daily habit). What is pinned is the slot discipline, which no core test can
 * see: the progress readout renders when there is progress to show, hands the
 * footer to the maintenance line the moment there is one, and never draws an
 * empty frame when there is neither.
 */

const base = { calConsumed: 900, calTarget: 2000, protConsumed: 60, protTarget: 150, carbs: 80, fat: 30 };

const progress = (over: Partial<MeasurementProgress> = {}): MeasurementProgress => ({
  loggedDays: 5,
  neededDays: 14,
  daysToGo: 9,
  weighIns: 1,
  neededWeighIns: 2,
  weighInsToGo: 1,
  fraction: 5 / 14,
  notEnoughCompleteDays: false,
  ...over,
});

const maintenance: MaintenanceView = {
  maintenance: 2358,
  consumed: 900,
  delta: -1458,
  reliable: true,
  loggedDays: 28,
  intakeDays: 28,
  spanDays: 30,
  weighInsDropped: 0,
  confidence: 1,
  provisional: false,
  holding: false,
};

describe('HeroRings measured-burn progress', () => {
  it('counts the days toward the measured burn and says how many are left', async () => {
    const { getByTestId, getByText } = await render(
      <HeroRings {...base} maintenance={null} progress={progress()} />,
    );
    expect(getByTestId('measure-progress')).toBeTruthy();
    expect(getByText('5 of 14 logged days toward your measured maintenance')).toBeTruthy();
    expect(getByText('Log food on 9 more days and Ignia measures what you actually burn — no formula')).toBeTruthy();
  });

  it('names the weigh-ins once the days are all there', async () => {
    const { getByText } = await render(
      <HeroRings
        {...base}
        maintenance={null}
        progress={progress({ loggedDays: 14, daysToGo: 0, weighIns: 0, weighInsToGo: 2, fraction: 1 })}
      />,
    );
    expect(getByText('14 of 14 logged days toward your measured maintenance')).toBeTruthy();
    // A real plural now (`i18n/grammar.ts`), not "weigh-in(s)".
    expect(getByText('2 more weigh-ins and it unlocks — the trend needs two')).toBeTruthy();
  });

  it('says "weigh-in", singular, when one is left', async () => {
    const { getByText } = await render(
      <HeroRings
        {...base}
        maintenance={null}
        progress={progress({ loggedDays: 14, daysToGo: 0, weighIns: 1, weighInsToGo: 1, fraction: 1 })}
      />,
    );
    expect(getByText('1 more weigh-in and it unlocks — the trend needs two')).toBeTruthy();
  });

  it('says "not enough complete days" instead of a number when the complete-day rule left days out', async () => {
    // 2026-10-24: the account logged 42 days but only 9 were complete.
    const { getByTestId, queryByTestId, queryByText } = await render(
      <HeroRings
        {...base}
        maintenance={null}
        progress={progress({ loggedDays: 9, daysToGo: 5, fraction: 9 / 14, notEnoughCompleteDays: true })}
      />,
    );
    expect(getByTestId('maintenance-incomplete')).toHaveTextContent('Maintenance: not enough complete days (9 of 14)');
    expect(getByTestId('measure-progress-next')).toHaveTextContent(
      'Days under 1,000 kcal count only when you mark them complete.',
    );
    expect(queryByText(/logged days toward your measured maintenance/)).toBeNull();
    expect(queryByTestId('maintenance-line')).toBeNull();
  });

  it('yields the slot to the maintenance line — never both', async () => {
    const { queryByTestId } = await render(
      <HeroRings {...base} maintenance={maintenance} progress={progress()} />,
    );
    expect(queryByTestId('maintenance-line')).toBeTruthy();
    expect(queryByTestId('measure-progress')).toBeNull();
  });

  it('draws no footer at all with nothing to say', async () => {
    const { queryByTestId } = await render(<HeroRings {...base} maintenance={null} progress={null} />);
    expect(queryByTestId('measure-progress')).toBeNull();
    expect(queryByTestId('maintenance-line')).toBeNull();
  });
});

describe('HeroRings legend at accessibility sizes', () => {
  // S21 simulator QA, AX5: "0 / 145 g" and "protein" split over two lines with
  // the dot floating. Each entry is one capped, single-line unit now.
  it('keeps each entry on one capped line', async () => {
    const { getByText } = await render(<HeroRings {...base} maintenance={null} progress={null} />);
    const hidden = { includeHiddenElements: true };
    const texts = [getByText(/^900 of 2,000 kcal target$/, hidden), getByText(/^60 of 150 g protein( · 90 g left)?$/, hidden)];
    for (const node of texts) {
      expect(node.props.numberOfLines).toBe(1);
      expect(node.props.adjustsFontSizeToFit).toBe(true);
      // 2× since UX r4 (ignia-t-today-01-P-MOB-A14-1); shrink-to-fit keeps the line.
      expect(node.props.maxFontSizeMultiplier).toBe(2);
    }
  });
});

describe('HeroRings at accessibility sizes (UX r4 ignia-t-today-01-P-MOB-A14-1)', () => {
  it('the caption grows to the number\'s cap and the two legend lines to 2×', async () => {
    const { CAPTION_MAX_FONT_SCALE, LEGEND_LINE_MAX_FONT_SCALE, LEGEND_MAX_FONT_SCALE } = require('@/components/HeroRings');
    const { getByTestId } = await render(<HeroRings {...base} maintenance={null} progress={null} />);
    expect(getByTestId('hero-center-caption', { includeHiddenElements: true }).props.maxFontSizeMultiplier).toBe(CAPTION_MAX_FONT_SCALE);
    expect(CAPTION_MAX_FONT_SCALE).toBe(1.3);
    for (const id of ['hero-legend-kcal', 'hero-legend-protein']) {
      expect(getByTestId(id, { includeHiddenElements: true }).props.maxFontSizeMultiplier).toBe(LEGEND_LINE_MAX_FONT_SCALE);
    }
    expect(LEGEND_LINE_MAX_FONT_SCALE).toBeGreaterThan(LEGEND_MAX_FONT_SCALE);
  });
});
