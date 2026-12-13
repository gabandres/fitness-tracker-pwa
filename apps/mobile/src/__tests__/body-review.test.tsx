/**
 * Body review (2026-10-04, scored 71/100) — the screen-level fixes.
 *
 * The data half lives in `pending-body.test.ts` (offline durability),
 * `health-import-overrides.test.ts` (deleted weigh-ins stay deleted) and
 * `packages/core/src/weight-trend.test.ts` (the trend math). These pin what
 * the person holding the phone sees: the right day named, an unchanged value
 * left unchanged, a typo questioned, a save that closes even when the server
 * never answers, and the receipts that say what happened.
 */
import React from 'react';
import { act, fireEvent, renderWithProviders as render, waitFor, within } from '@/test-utils';

// Body calls `useScrollToTop`, which needs a navigator's route — there is
// none in a screen test. The rest mirrors `jest.setup.js`'s expo-router mock.
jest.mock('expo-router', () => {
  const actual = jest.requireActual('expo-router');
  return {
    ...actual,
    useFocusEffect: (cb: () => void | (() => void)) => {
      const React = require('react');
      React.useEffect(() => {
        const cleanup = cb();
        return typeof cleanup === 'function' ? cleanup : undefined;
      }, [cb]);
    },
    useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
    useScrollToTop: jest.fn(),
  };
});

jest.mock('@/lib/ledger', () => ({
  recordMilestone: jest.fn(),
  switchToMaintenance: jest.fn(),
  subscribeMilestones: () => () => {},
}));
jest.mock('@/components/BottomSheet', () => require('./js-sheet').jsSheetModule());
const mockShowToast = jest.fn();
jest.mock('@/components/Toast', () => ({
  showToast: (...a: unknown[]) => mockShowToast(...a),
  ToastSheetHost: () => null,
}));
jest.mock('@/lib/analytics', () => ({ track: jest.fn() }));
jest.mock('@/hooks/useDailyTargets', () => ({ useDailyTargets: () => ({ loaded: false, error: null }) }));

let mockProfile: Record<string, unknown> = { sex: 'male', heightIn: 70 };
jest.mock('@/lib/auth', () => ({
  useAuth: () => ({ user: { uid: 'u1', email: 'a@b.co' }, profile: mockProfile }),
}));

const mockSetWeight = jest.fn();
let mockState: Record<string, unknown> = {};
jest.mock('@/hooks/useBody', () => ({ useBody: () => mockState }));

import BodyScreen from '@/app/(app)/body';

const TODAY = '2026-09-28';

function body(over: Record<string, unknown> = {}) {
  const weights = (over.weights as Record<string, number>) ?? { [TODAY]: 180, '2026-09-20': 181.5 };
  const keys = Object.keys(weights).sort().reverse();
  return {
    loading: false,
    error: null,
    currentWeight: keys.length ? weights[keys[0]] : null,
    currentWeightDateKey: keys[0] ?? null,
    todayWeight: weights[TODAY] ?? null,
    todayKey: TODAY,
    trendWeight: null,
    weighIns: keys.map((dateKey) => ({ dateKey, weight: weights[dateKey] })),
    weights,
    weightPoints: [],
    trendPoints: [],
    consistency: null,
    hasOlderHistory: false,
    loadAllHistory: jest.fn(),
    setWeight: mockSetWeight,
    deleteWeighIn: jest.fn(),
    measurements: [],
    bodyFat: null,
    bodyFatGap: 'measurement',
    bodyFatMissing: ['waist', 'neck'],
    bodyFatShown: null,
    addMeasurement: jest.fn(),
    updateMeasurement: jest.fn(),
    deleteMeasurement: jest.fn(),
    restoreMeasurement: jest.fn(),
    projection: null,
    goalCrossed: false,
    weightSeries: [],
    projectedSeries: [],
    goalProgress: null,
    goalWeight: null,
    ...over,
  };
}

beforeEach(() => {
  mockProfile = { sex: 'male', heightIn: 70 };
  mockState = body();
  mockShowToast.mockClear();
  mockSetWeight.mockReset();
  mockSetWeight.mockResolvedValue({
    landed: Promise.resolve('saved'),
    trend: { beforeLb: 180.4, afterLb: 180.2 },
  });
});

type Screen = Awaited<ReturnType<typeof render>>;
const noteOf = (s: Screen) => String(s.getByTestId('weight-note').props.children);
// The sheet's title is the header inside its `SheetHeader` row (beside Cancel).
const titleOf = (s: Screen) => String(within(s.getByTestId('weight-title')).getByRole('header').props.children);

describe('the weigh-in sheet names the day it writes (bug 4, C3, U2)', () => {
  it('a past row is "Edit weigh-in · Sep 20", and its note never says Today', async () => {
    // The past day alone: Body lists one weigh-in inline (UX r5).
    mockState = body({ weights: { '2026-09-20': 181.5 } });
    const s = await render(<BodyScreen />);
    await fireEvent.press(s.getByTestId('weighin-2026-09-20'));
    await waitFor(() => expect(titleOf(s)).toBe('Edit weigh-in · Sep 20'));
    // The field shows the day's weight; the note never repeats it, and
    // never says Today (S25 r2 TB-16).
    expect(noteOf(s)).not.toMatch(/Today|181\.5/);
  });

  it('a missed day is reachable with the day stepper, and saves to THAT day', async () => {
    mockState = body({ weights: { '2026-09-20': 181.5 } });
    const s = await render(<BodyScreen />);
    await fireEvent.press(s.getByTestId('log-weight'));
    await waitFor(() => expect(titleOf(s)).toBe('Log weight'));
    // Today is the ceiling — nobody weighed themselves tomorrow.
    expect(s.getByTestId('weight-day-next').props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }));
    await fireEvent.press(s.getByTestId('weight-day-prev'));
    await waitFor(() => expect(titleOf(s)).toBe('Log weigh-in · Sep 27'));
    await fireEvent.changeText(s.getByTestId('weight-input'), '181');
    await fireEvent.press(s.getByTestId('weight-save'));
    await waitFor(() => expect(mockSetWeight).toHaveBeenCalledWith(181, '2026-09-27'));
  });
});

describe('display precision (bug 3)', () => {
  it('an untouched kilogram prefill is not a change — no preview, no write', async () => {
    mockProfile = { sex: 'male', heightIn: 70, unitSystem: 'metric' };
    const s = await render(<BodyScreen />);
    await fireEvent.press(s.getByTestId('log-weight'));
    await waitFor(() => expect(s.getByTestId('weight-input').props.value).toBe('81.6'));
    expect(noteOf(s)).not.toContain('→');
    // Saving 81.6 used to rewrite 180 lb as 179.897. Now Save is faint until
    // something changes, and a tap says so (S25 r22 SAVE-2).
    expect(s.getByTestId('weight-save').props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }));
    await fireEvent.press(s.getByTestId('weight-save'));
    expect(s.getByTestId('weight-no-change')).toHaveTextContent('Change something to save.');
    expect(mockSetWeight).not.toHaveBeenCalled();
  });
});

describe('the outlier check (U7)', () => {
  // Re-score bug 2: the note told people to "tap Save anyway" on a button that
  // said "Save", and the first tap only relabelled it. The button now says
  // what the note says the moment the value is typed, and one tap saves.
  it('names the gap and saves on ONE tap of "Save anyway"', async () => {
    mockState = body({ weights: { '2026-09-20': 181.5 } });
    const s = await render(<BodyScreen />);
    await fireEvent.press(s.getByTestId('log-weight'));
    await fireEvent.changeText(s.getByTestId('weight-input'), '193.5');
    expect(noteOf(s)).toBe("That's 12\u00a0lb from your Sep 20 weigh-in. If it's right, tap Save anyway.");
    expect(s.getByText('Save anyway')).toBeTruthy();
    await fireEvent.press(s.getByTestId('weight-save'));
    await waitFor(() => expect(mockSetWeight).toHaveBeenCalledWith(193.5, TODAY));
    expect(mockSetWeight).toHaveBeenCalledTimes(1);
  });

  it('an ordinary weight keeps the plain Save label', async () => {
    mockState = body({ weights: { '2026-09-20': 181.5 } });
    const s = await render(<BodyScreen />);
    await fireEvent.press(s.getByTestId('log-weight'));
    await fireEvent.changeText(s.getByTestId('weight-input'), '181');
    expect(s.queryByText('Save anyway')).toBeNull();
    expect(s.getByText('Save')).toBeTruthy();
  });

  it('an existing day: "Save", faint until the weight changes (S25 r22 SAVE-2)', async () => {
    mockState = body({ weights: { '2026-09-20': 181.5, [TODAY]: 181 } });
    const s = await render(<BodyScreen />);
    await fireEvent.press(s.getByTestId('log-weight'));
    expect(s.getByText('Save')).toBeTruthy();
    expect(s.getByTestId('weight-save').props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }));
    await fireEvent.changeText(s.getByTestId('weight-input'), '180.5');
    expect(s.getByTestId('weight-save').props.accessibilityState).toEqual(expect.objectContaining({ disabled: false }));
  });

  // S25 r24 BW-2: the sheet says the number a weigh-in feeds.
  it('names the trend now under the note, and no line without one', async () => {
    mockState = body({ weights: { '2026-09-20': 181.5, [TODAY]: 181 }, trendWeight: 181.2 });
    const s = await render(<BodyScreen />);
    await fireEvent.press(s.getByTestId('log-weight'));
    expect(s.getByTestId('weight-trend-line')).toHaveTextContent('Your trend now: 181.2 lb. Saving updates it.');
    await fireEvent.press(s.getByTestId('weight-cancel'));
    mockState = body({ weights: { '2026-09-20': 181.5, [TODAY]: 181 } });
    const s2 = await render(<BodyScreen />);
    await fireEvent.press(s2.getByTestId('log-weight'));
    expect(s2.queryByTestId('weight-trend-line')).toBeNull();
  });
});

describe('saving closes on the local write (bug 2) and says how the trend moved (D3)', () => {
  it('closes even while the server has not answered', async () => {
    mockSetWeight.mockResolvedValueOnce({ landed: new Promise(() => {}), trend: { beforeLb: null, afterLb: null } });
    const s = await render(<BodyScreen />);
    await fireEvent.press(s.getByTestId('log-weight'));
    await fireEvent.changeText(s.getByTestId('weight-input'), '179.6');
    await fireEvent.press(s.getByTestId('weight-save'));
    await waitFor(() => expect(s.queryByTestId('weight-input')).toBeNull());
  });

  it('the receipt names the trend move', async () => {
    const s = await render(<BodyScreen />);
    await fireEvent.press(s.getByTestId('log-weight'));
    await fireEvent.changeText(s.getByTestId('weight-input'), '179.6');
    await fireEvent.press(s.getByTestId('weight-save'));
    await waitFor(() => expect(mockShowToast).toHaveBeenCalledWith('Saved · trend −0.2\u00a0lb', expect.anything()));
  });

  it('a queued save says it will sync', async () => {
    mockSetWeight.mockResolvedValueOnce({ landed: Promise.resolve('queued'), trend: { beforeLb: 180, afterLb: 180 } });
    const s = await render(<BodyScreen />);
    await fireEvent.press(s.getByTestId('log-weight'));
    await fireEvent.changeText(s.getByTestId('weight-input'), '179.6');
    await fireEvent.press(s.getByTestId('weight-save'));
    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith('Saved offline — syncs when you reconnect.', expect.anything()),
    );
  });
});

describe('the hero says what it is showing (bug 5, U3, D1, A10)', () => {
  it('no weight: an empty state, not "Most recent weight" over a dash', async () => {
    mockState = body({ weights: {}, currentWeight: null });
    const s = await render(<BodyScreen />);
    expect(s.getByTestId('hero-caption').props.children).toBe('No weigh-ins yet — log one to start your trend.');
  });

  it('latest not today: names its date', async () => {
    mockState = body({ weights: { '2026-09-20': 181.5 } });
    const s = await render(<BodyScreen />);
    expect(s.getByTestId('hero-caption').props.children).toBe('Most recent · Sep 20');
  });

  it('shows the trend weight beside the scale weight; the weigh-in count is in the glossary (S25 TB-4)', async () => {
    mockState = body({
      trendWeight: 180.64,
      weightPoints: [
        { dateKey: '2026-09-20', weightLb: 181.5 },
        { dateKey: TODAY, weightLb: 180 },
      ],
      trendPoints: [
        { dateKey: '2026-09-20', weightLb: 181.5 },
        { dateKey: TODAY, weightLb: 180.64 },
      ],
      consistency: { logged: 12, days: 14 },
    });
    const s = await render(<BodyScreen />);
    expect(s.getByTestId('trend-weight').props.accessibilityLabel).toBe('Trend weight 180.6\u00a0lb');
    // Out of the hero, into the "?" sheet, with the user's own count.
    expect(s.queryByTestId('weigh-in-consistency')).toBeNull();
    await fireEvent.press(s.getByTestId('body-glossary-open'));
    expect(s.getByText(/You weighed in on 12 of the last 14 days/)).toBeTruthy();
  });

  it('the goal bar is a progress bar to assistive tech', async () => {
    mockState = body({ goalProgress: { startWeight: 190, currentWeight: 180, goalWeight: 170, pct: 50, remaining: 10 } });
    const s = await render(<BodyScreen />);
    const bar = s.getByTestId('goal-progress');
    expect(bar.props.accessibilityRole).toBe('progressbar');
    expect(bar.props.accessibilityValue).toEqual(expect.objectContaining({ min: 0, max: 100, now: 50 }));
    // The range alone: TalkBack spoke a `text` AND the range (S25 r17 TB-6).
    expect(bar.props.accessibilityValue.text).toBeUndefined();
  });

  it('"to go" names the trend it counts from when the weigh-in differs (S25 r4 BD-1)', async () => {
    const points = [
      { dateKey: '2026-09-20', weightLb: 181.5 },
      { dateKey: TODAY, weightLb: 178.5 },
    ];
    mockState = body({
      currentWeight: 178.5,
      trendWeight: 179.2,
      weightPoints: points,
      trendPoints: points,
      goalProgress: { startWeight: 184, currentWeight: 179.2, goalWeight: 172, pct: 40, remaining: 7.2 },
    });
    const s = await render(<BodyScreen />);
    expect(s.getByTestId('goal-line')).toHaveTextContent('40% there · 7.2 lb to go from your trend');
    // TB-6: directly under the "Trend" line, above the button and the chart,
    // so a running workout's pill no longer cuts it off at rest.
    const ids: string[] = [];
    const walk = (n: unknown) => {
      if (n == null || typeof n !== 'object') return;
      if (Array.isArray(n)) return n.forEach(walk);
      const node = n as { props?: { testID?: unknown }; children?: unknown[] | null };
      if (typeof node.props?.testID === 'string') ids.push(node.props.testID);
      (node.children ?? []).forEach(walk);
    };
    walk(s.toJSON());
    const order = (id: string) => ids.indexOf(id);
    expect(order('goal-card')).toBeGreaterThan(-1);
    expect(order('trend-weight')).toBeLessThan(order('goal-card'));
    expect(order('goal-card')).toBeLessThan(order('log-weight'));
    expect(order('goal-card')).toBeLessThan(order('weight-chart'));
    // Trend and weigh-in the same: nothing to tell apart, the short line.
    mockState = body({
      currentWeight: 179.2,
      trendWeight: 179.2,
      weightPoints: points,
      trendPoints: points,
      goalProgress: { startWeight: 184, currentWeight: 179.2, goalWeight: 172, pct: 40, remaining: 7.2 },
    });
    const same = await render(<BodyScreen />);
    expect(same.getByTestId('goal-line')).toHaveTextContent(/^40% there · 7\.2 lb to go$/);
  });
});

describe('copy', () => {
  it('the empty measurements line names THIS user\'s missing inputs and unit (bug 8)', async () => {
    mockProfile = { sex: 'female', heightIn: 64, unitSystem: 'metric' };
    mockState = body({ bodyFatMissing: ['waist', 'neck', 'hip'] });
    const s = await render(<BodyScreen />);
    // UX_AUDIT S24-11: with nothing measured, the whole section is one
    // optional row, and the section behind it is unchanged.
    expect(s.queryByTestId('no-measurements')).toBeNull();
    expect(s.queryByTestId('add-measurement')).toBeNull();
    await fireEvent.press(s.getByTestId('measurements-optional'));
    expect(s.getByTestId('add-measurement')).toBeTruthy();
    expect(s.getByTestId('no-measurements').props.children).toBe(
      'No measurements yet. Tape your waist, neck and hip (centimeters) to estimate body fat.',
    );
  });

  it('every row carries its change from the previous weigh-in (U6)', async () => {
    mockState = body({
      weighIns: [
        { dateKey: TODAY, weight: 180, deltaLb: -1.5 },
        { dateKey: '2026-09-20', weight: 181.5, deltaLb: null },
      ],
    });
    const s = await render(<BodyScreen />);
    // One fixed decimal, like the hero (re-score: "181 lb" over "180.4 lb").
    expect(s.getByTestId(`weighin-${TODAY}`).props.accessibilityValue).toEqual({ text: '180.0\u00a0lb, down 1.5\u00a0lb' });
  });

  it('the Save buttons are buttons (A2)', async () => {
    const s = await render(<BodyScreen />);
    expect(s.getByTestId('log-weight').props.accessibilityRole).toBe('button');
    await fireEvent.press(s.getByTestId('log-weight'));
    expect(s.getByTestId('weight-save').props.accessibilityRole).toBe('button');
    // In the header, as Add measurement has it: ONE Save pattern on Body's
    // two logging sheets (S25 r15 BD-1; was the bottom button, r11 LOG-3).
    expect(within(s.getByTestId('weight-title')).getByTestId('weight-save')).toBeTruthy();
  });

  it('weight and measurement save the same way: header Save, grey until it can save (S25 r15 BD-1)', async () => {
    const s = await render(<BodyScreen />);
    await fireEvent.press(s.getByTestId('log-weight'));
    await fireEvent.changeText(s.getByTestId('weight-input'), '');
    expect(s.getByTestId('weight-save').props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }));
    await fireEvent.changeText(s.getByTestId('weight-input'), '181.2');
    expect(s.getByTestId('weight-save').props.accessibilityState).toEqual(expect.objectContaining({ disabled: false }));
    const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'components/body/MeasurementSheet.tsx'), 'utf8') as string;
    expect(src).toMatch(/trailing=\{\{\s+label: t\('common\.save'\)/);
  });
});

describe('S25 Body (TB-4, TB-8, TB-9)', () => {
  // 28 days of trend from 184.0 down 0.2 lb a day, ending today (Sep 28).
  const trend = Array.from({ length: 28 }, (_, i) => ({
    dateKey: `2026-09-${String(1 + i).padStart(2, '0')}`,
    weightLb: 184 - i * 0.2,
  }));

  it('leads the hero with one sentence, and the weigh-in button is inside the hero', async () => {
    mockState = body({
      trendPoints: trend,
      weightPoints: trend,
      // 179.2 on the trend, 7.2 lb above the goal: at 1.4 lb a week that is 36
      // days after the last weigh-in (Dec 1), Jan 6. The fit's own date (Jan 3,
      // from its lower current value) is not what the hero names: the date
      // counts from the trend the "to go" line counts from (S25 r7 BD-5).
      trendWeight: 179.2,
      goalWeight: 172,
      projection: { slopeLbPerWeek: -1.4, goalDateKey: '2027-01-03' },
      pace: {
        lbPerWeek: -1.4,
        direction: 'down',
        windowDays: 28,
        readings: 28,
        projection: { slopeLbPerWeek: -1.4, currentFittedLb: 178.6, lastDateKey: '2026-12-01', goalDateKey: '2027-01-03' },
      },
    });
    const s = await render(<BodyScreen />);
    // THE pace, in the words Trends uses too (S25 r2 TB-1), and a goal date that
    // agrees with "7.2 lb to go" at that pace.
    expect(s.getByTestId('body-takeaway')).toHaveTextContent(/^Losing 1\.4.lb a week \(last 4 weeks\)\. At this pace: 172 lb around Jan 6\.$/);
    expect(within(s.getByTestId('body-hero')).getByTestId('log-weight')).toBeTruthy();
    // The pace / goal-date chips are gone: the sentence says both.
    expect(s.queryByTestId('trend-card')).toBeNull();
  });

  it('collapses saved tapes to one summary line that opens on tap (S25 r2 structural, TB-20)', async () => {
    mockState = body({
      measurements: [
        { id: 'b', date: new Date(2026, 8, 20, 12), waist: 33.3, neck: 15.5 },
        { id: 'a', date: new Date(2026, 8, 3, 12), waist: 34.5, neck: 15.5 },
      ],
    });
    const s = await render(<BodyScreen />);
    const toggle = s.getByTestId('measurements-toggle');
    expect(toggle.props.accessibilityState).toEqual({ expanded: false });
    // S25 r12 BD-5: no "Last taped Sep 20 ·" in front to wrap the date.
    expect(s.getByTestId('measurements-summary')).toHaveTextContent(/^Waist 33\.3 in \(−1\.2 in since Sep.3\)$/);
    // The visible text is in the button's name (WCAG 2.5.3).
    expect(toggle.props.accessibilityLabel).toMatch(/^Measurements, Waist 33/);
    expect(s.queryByTestId('measure-trends')).toBeNull();
    expect(s.queryByTestId('measure-how-toggle')).toBeNull();
    // Add stays one tap away, collapsed or not.
    expect(s.getByTestId('add-measurement')).toBeTruthy();
    await fireEvent.press(toggle);
    expect(s.getByTestId('measure-trends')).toBeTruthy();
    expect(s.getByTestId('measurement-b')).toBeTruthy();
    // The "what a tape is for" paragraph is behind How to measure now.
    expect(s.queryByText(/A tape measure is how the app estimates/)).toBeNull();
    await fireEvent.press(s.getByTestId('measure-how-toggle'));
    expect(within(s.getByTestId('measure-how')).getByText(/A tape measure is how the app estimates/)).toBeTruthy();
  });

  it('the body-fat card names its tape day, the change, and when to tape next (TB-7)', async () => {
    mockState = body({
      measurements: [{ id: 'a', date: new Date(2026, 8, 20, 12), waist: 33, neck: 15 }],
      bodyFat: 15.1,
      bodyFatShown: { source: 'navy', pct: 15.1, dateKey: '2026-09-20', since: { dateKey: '2026-09-03', pct: 15.7 } },
    });
    const s = await render(<BodyScreen />);
    // Neither "points" nor a percent of a percent (S25 r12 BD-5): the old value.
    expect(s.getByTestId('bodyfat-since')).toHaveTextContent(/^From your Sep.20 measurements · down from 15\.7% on Sep.3$/);
    // Today is Sep 28 in this harness: due Oct 4.
    expect(s.getByTestId('bodyfat-next')).toHaveTextContent(/^Measure again around Oct.4/);
  });

  it('the body-fat sheet says its own thing, once, with Done in the header', async () => {
    mockState = body({ measurements: [{ id: 'a', date: new Date(2026, 8, 20, 12), waist: 33, neck: 15 }] });
    const s = await render(<BodyScreen />);
    await fireEvent.press(s.getByTestId('bodyfat-info'));
    const sheet = within(s.getByTestId('bodyfat-info-sheet'));
    expect(sheet.getByText(/U\.S\. Navy formula/)).toBeTruthy();
    // Not the Body screen's tape paragraph again, and DXA spelled one way.
    expect(sheet.queryByText(/A tape measure is how the app estimates/)).toBeNull();
    expect(sheet.queryByText(/DEXA/)).toBeNull();
    expect(sheet.getByTestId('bodyfat-info-done')).toBeTruthy();
  });

  it('Add measurement: Save in the header, empty fields, the unit in each field, why Save waits (S25 r3 BD-5, TB-20, r5 BD-2)', async () => {
    mockState = body({ measurements: [{ id: 'a', date: new Date(2026, 8, 20, 12), waist: 33, neck: 15 }] });
    const s = await render(<BodyScreen />);
    await fireEvent.press(s.getByTestId('add-measurement'));
    expect(within(s.getByTestId('measure-title')).getByTestId('measure-save')).toBeTruthy();
    // S25 r5 BD-2: no "Optional" four times over; the hint above says it once.
    expect(s.getByTestId('measure-chest').props.placeholder).toBeUndefined();
    // S25 r4 BD-2: the last value is a line under the label, not a
    // placeholder that a keystroke erases; the field's name carries it too.
    expect(s.getByTestId('measure-waist').props.placeholder).toBeUndefined();
    // Everything under the header scrolls, so the number pad never hides a
    // field for good.
    expect(within(s.getByTestId('measure-scroll')).getByTestId('measure-chest')).toBeTruthy();
    expect(s.getByTestId('measure-waist-last', { includeHiddenElements: true })).toHaveTextContent('Last 33 in');
    expect(s.getByTestId('measure-chest-last', { includeHiddenElements: true })).toHaveTextContent('No reading yet');
    expect(s.getByTestId('measure-waist').props.accessibilityLabel).toMatch(/^Waist, inches, Last 33\sin$/);
    expect(s.getByTestId('measure-bf-sites')).toHaveTextContent(/^Waist and neck .*body-fat estimate\.$/);
    expect(s.getByTestId('measure-waist-unit', { includeHiddenElements: true })).toHaveTextContent('in');
    // Save is grey; tapped, it says why (S25 r12 BD-3: no resting line).
    expect(s.queryByTestId('measure-hint')).toBeNull();
    expect(s.getByTestId('measure-save').props.accessibilityLabel).toBe('Save. Enter at least one measurement to save.');
    await fireEvent.press(s.getByTestId('measure-save'));
    expect(s.getByTestId('measure-hint')).toHaveTextContent('Enter at least one measurement to save.');
    expect(s.queryByText(/^Measure in inches, to one decimal\./)).toBeNull();
    await fireEvent.press(s.getByTestId('measure-sheet-how'));
    expect(within(s.getByTestId('measure-sheet-how-body')).getByText(/^Measure in inches, to one decimal\./)).toBeTruthy();
    await fireEvent.changeText(s.getByTestId('measure-waist'), '32.5');
    expect(s.queryByTestId('measure-hint')).toBeNull();
    expect(s.getByTestId('measure-waist-last', { includeHiddenElements: true })).toHaveTextContent('Last 33 in');
  });

  it('Add measurement: one column from the first accessibility size, "Last …" whole (UX r4 ignia-s-measure-P-IOS-01-1)', async () => {
    const RN = require('react-native');
    const { StyleSheet } = RN;
    const at = (fontScale: number) => {
      const window = { width: 390, height: 844, scale: 3, fontScale };
      return act(async () => RN.Dimensions.set({ window, screen: window }));
    };
    mockState = body({ measurements: [{ id: 'a', date: new Date(2026, 8, 20, 12), waist: 34.2, neck: 15 }] });
    try {
      // jest's window: fontScale 2, an accessibility size.
      const s = await render(<BodyScreen />);
      await fireEvent.press(s.getByTestId('add-measurement'));
      expect(StyleSheet.flatten(s.getByTestId('measure-waist-field').props.style).width).toBe('100%');
      expect(s.getByTestId('measure-waist-last', { includeHiddenElements: true }).props.numberOfLines).toBeUndefined();
      await at(1);
      expect(StyleSheet.flatten(s.getByTestId('measure-waist-field').props.style).width).toBe('47%');
      expect(s.getByTestId('measure-waist-last', { includeHiddenElements: true }).props.numberOfLines).toBe(1);
    } finally {
      await at(2);
    }
  });

  it('Add measurement on a day that already has a tape says so (S25 r11 TB-7)', async () => {
    mockState = body({ measurements: [{ id: 'a', date: new Date(2026, 8, 28, 7), waist: 33, neck: 15 }] });
    const s = await render(<BodyScreen />);
    await fireEvent.press(s.getByTestId('add-measurement'));
    // One line with the sites (S25 r12 BD-3).
    expect(s.getByTestId('measure-bf-sites')).toHaveTextContent("Adds to today's measurements. Waist and neck give your body fat.");
  });

  it('Add measurement on a day with no tape says nothing extra', async () => {
    mockState = body({ measurements: [{ id: 'a', date: new Date(2026, 8, 20, 12), waist: 33, neck: 15 }] });
    const s = await render(<BodyScreen />);
    await fireEvent.press(s.getByTestId('add-measurement'));
    expect(s.getByTestId('measure-bf-sites')).toHaveTextContent('Waist and neck give your body-fat estimate.');
  });

  it('Add measurement: the keypad bar has Done to put the pad away (S25 r11 TB-7); the last field submits as Save', async () => {
    mockState = body({ measurements: [{ id: 'a', date: new Date(2026, 8, 20, 12), waist: 33, neck: 15 }] });
    const s = await render(<BodyScreen />);
    await fireEvent.press(s.getByTestId('add-measurement'));
    // ‹ › move between fields; Done dismisses (it was missing, and nothing
    // put the decimal pad away).
    expect(s.getByTestId('measure-waist-bar-next', { includeHiddenElements: true })).toBeTruthy();
    expect(s.getByTestId('measure-waist-bar-done', { includeHiddenElements: true })).toBeTruthy();
    expect(s.getByTestId('measure-chest').props.returnKeyType).toBe('done');
    expect(typeof s.getByTestId('measure-chest').props.onSubmitEditing).toBe('function');
  });

  // S25 r21 MS-1: with the keypad up nothing marked the field being typed in.
  it('Add measurement: the field with the cursor has a teal border, and loses it on blur (S25 r21 MS-1)', async () => {
    mockState = body({ measurements: [{ id: 'a', date: new Date(2026, 8, 20, 12), waist: 33, neck: 15 }] });
    const s = await render(<BodyScreen />);
    await fireEvent.press(s.getByTestId('add-measurement'));
    const { StyleSheet } = require('react-native');
    const { palettes } = require('@/theme');
    const teals = [palettes.light.colors.teal, palettes.dark.colors.teal];
    const style = () => StyleSheet.flatten(s.getByTestId('measure-neck').props.style);
    expect(teals).not.toContain(style().borderColor);
    await fireEvent(s.getByTestId('measure-neck'), 'focus');
    expect(teals).toContain(style().borderColor);
    expect(style().borderWidth).toBe(2);
    await fireEvent(s.getByTestId('measure-neck'), 'blur');
    expect(teals).not.toContain(style().borderColor);
  });

  it('Add measurement: the sites the estimate reads in sight, the rest behind "More: hip, bicep" (S25 r7 BD-6)', async () => {
    mockState = body({ measurements: [{ id: 'a', date: new Date(2026, 8, 20, 12), waist: 33, neck: 15 }] });
    const s = await render(<BodyScreen />);
    await fireEvent.press(s.getByTestId('add-measurement'));
    // A man's estimate never reads hip: no "Hip · No reading yet", and no
    // fifth field under the keypad with nothing saying it is there.
    expect(s.queryByTestId('measure-hip')).toBeNull();
    expect(s.queryByTestId('measure-bicep')).toBeNull();
    expect(s.getByTestId('measure-bf-sites')).toHaveTextContent('Waist and neck give your body-fat estimate.');
    expect(s.getByTestId('measure-more')).toHaveTextContent('+ Hip, bicep');
    // Not in the last row, where the decimal pad and its toolbar hid it
    // (S25 r8 BD-6, again r19 BD-10 after r18 put it in Chest's half-row):
    // beside "How to measure", above the fields.
    const row = s.getByTestId('measure-sheet-how').parent!;
    expect(within(row).getByTestId('measure-more')).toBeTruthy();
    expect(within(row).queryByTestId('measure-chest')).toBeNull();
    const ids: string[] = [];
    const walk = (n: { props?: { testID?: string }; children?: unknown[] } | string) => {
      if (typeof n === 'string') return;
      if (n.props?.testID) ids.push(n.props.testID);
      (n.children ?? []).forEach((c) => walk(c as never));
    };
    walk(s.toJSON() as never);
    expect(ids.indexOf('measure-more')).toBeLessThan(ids.indexOf('measure-waist'));
    await fireEvent.press(s.getByTestId('measure-more'));
    expect(s.queryByTestId('measure-more')).toBeNull();
    expect(s.getByTestId('measure-hip')).toBeTruthy();
    // The chain now runs to bicep, which saves.
    expect(s.getByTestId('measure-chest').props.returnKeyType).toBe('next');
    expect(s.getByTestId('measure-bicep').props.returnKeyType).toBe('done');
  });

  it('Add measurement: a woman sees hip in sight (S25 r7 BD-6)', async () => {
    mockProfile = { sex: 'female', heightIn: 64 };
    mockState = body({ measurements: [{ id: 'a', date: new Date(2026, 8, 20, 12), waist: 30, neck: 13, hip: 38 }] });
    const s = await render(<BodyScreen />);
    await fireEvent.press(s.getByTestId('add-measurement'));
    expect(s.getByTestId('measure-hip')).toBeTruthy();
    expect(s.getByTestId('measure-bf-sites')).toHaveTextContent('Waist, neck and hip give your body-fat estimate.');
    expect(s.getByTestId('measure-more')).toHaveTextContent('+ Bicep');
  });

  it('Add measurement: a site already taped keeps "More" open by itself (S25 r7 BD-6)', async () => {
    mockState = body({ measurements: [{ id: 'a', date: new Date(2026, 8, 20, 12), waist: 33, neck: 15, bicep: 14 }] });
    const s = await render(<BodyScreen />);
    await fireEvent.press(s.getByTestId('add-measurement'));
    expect(s.queryByTestId('measure-more')).toBeNull();
    expect(s.getByTestId('measure-bicep')).toBeTruthy();
  });
});
