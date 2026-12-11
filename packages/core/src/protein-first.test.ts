import { describe, expect, it } from 'vitest';
import { homePlanOf, nutritionWindowToday } from './home-plan';
import { calorieRangeState, displayKcalRange, planNoteText, proteinFirstForDay, proteinFirstView, proteinState, trailingKcalAverage } from './protein-first';

// 2026-11-20: protein-first mode. Two triggers (a dated plan window, the
// profile's setting), one view; presentation only.

const base = { window: null, enabled: false, calorieTarget: 1850, proteinTarget: 140, calorieFloor: 1500, proteinMin: 110 };

describe('proteinFirstView', () => {
  it('is off without the setting and without a window', () => {
    expect(proteinFirstView(base)).toBeNull();
  });

  it('with the setting: calories run from the safety minimum to the target, protein floor is the 1.6 g/kg minimum', () => {
    expect(proteinFirstView({ ...base, enabled: true })).toEqual({
      source: 'setting', proteinTarget: 140, proteinFloor: 110, kcalMin: 1500, kcalMax: 1850,
    });
  });

  it('collapses the range to one number when the minimum has reached the target', () => {
    const v = proteinFirstView({ ...base, enabled: true, calorieFloor: 1850 })!;
    expect([v.kcalMin, v.kcalMax]).toEqual([1850, 1850]);
    expect(proteinFirstView({ ...base, enabled: true, calorieFloor: 2000 })!.kcalMin).toBe(1850);
  });

  it('shows no protein floor that is not below the target', () => {
    expect(proteinFirstView({ ...base, enabled: true, proteinMin: 140 })!.proteinFloor).toBeNull();
    expect(proteinFirstView({ ...base, enabled: true, proteinMin: null })!.proteinFloor).toBeNull();
  });

  it('is null until the targets are known', () => {
    expect(proteinFirstView({ ...base, enabled: true, proteinTarget: 0 })).toBeNull();
    expect(proteinFirstView({ ...base, enabled: true, calorieTarget: 0 })).toBeNull();
  });

  it('a plan window wins over the setting and brings its own numbers', () => {
    const window = { from: '2026-11-28', to: '2026-12-06', proteinTarget: 140, proteinFloor: 120, kcalMin: 1850, kcalMax: 2150, note: 'away' };
    expect(proteinFirstView({ ...base, enabled: true, window })).toEqual({
      source: 'plan', proteinTarget: 140, proteinFloor: 120, kcalMin: 1850, kcalMax: 2150, note: 'away', ownTarget: true,
    });
  });

  it('a window with no protein target takes the profile one', () => {
    const v = proteinFirstView({ ...base, window: { from: '2026-11-28', to: '2026-11-28', kcalMin: 1800, kcalMax: 2000 } })!;
    expect(v.proteinTarget).toBe(140);
    expect(v.proteinFloor).toBeNull();
    // The usual target, so Trends does not call it the plan's own (S25 r19 V18-2).
    expect(v.ownTarget).toBeUndefined();
  });
});

describe('calorieRangeState and proteinState', () => {
  const view = { kcalMin: 1850, kcalMax: 2150, proteinTarget: 140, proteinFloor: 120 };

  it('places calories below, inside (both ends included) or above the range', () => {
    expect(calorieRangeState(1849, view)).toBe('below');
    expect(calorieRangeState(1850, view)).toBe('in');
    expect(calorieRangeState(2150, view)).toBe('in');
    expect(calorieRangeState(2151, view)).toBe('above');
  });

  it('places protein under the floor, past it, or at the target', () => {
    expect(proteinState(119, view)).toBe('under-floor');
    expect(proteinState(120, view)).toBe('floor');
    expect(proteinState(140, view)).toBe('target');
    expect(proteinState(100, { proteinTarget: 140, proteinFloor: null })).toBe('under-floor');
  });
});

describe('homePlan.nutrition', () => {
  const plan = homePlanOf({
    homePlan: {
      nutrition: [
        { from: '2026-11-28', to: '2026-12-06', proteinTarget: 140, proteinFloor: 120, kcalMin: 1850, kcalMax: 2150, note: 'Protein first while away.' },
        { from: '2026-12-10', to: '2026-12-09', kcalMin: 1800, kcalMax: 2000 }, // ends before it starts
        { from: '2026-12-20', to: '2026-12-21', kcalMin: 2200, kcalMax: 2000 }, // range upside down
        { from: '2026-12-22', to: '2026-12-23', kcalMin: 1800, kcalMax: 2000, proteinTarget: 100, proteinFloor: 130 }, // floor over target
      ],
    },
  });

  it('keeps well-formed windows and drops malformed ones', () => {
    expect(plan?.nutrition).toHaveLength(2);
    expect(plan!.nutrition![0]).toEqual({ from: '2026-11-28', to: '2026-12-06', proteinTarget: 140, proteinFloor: 120, kcalMin: 1850, kcalMax: 2150, note: 'Protein first while away.' });
    // A floor above the target is dropped, the window kept.
    expect(plan!.nutrition![1]).toEqual({ from: '2026-12-22', to: '2026-12-23', kcalMin: 1800, kcalMax: 2000, proteinTarget: 100 });
  });

  it('finds the window covering a day, both ends included', () => {
    expect(nutritionWindowToday(plan, '2026-11-27')).toBeNull();
    expect(nutritionWindowToday(plan, '2026-11-28')?.kcalMax).toBe(2150);
    expect(nutritionWindowToday(plan, '2026-12-06')?.kcalMin).toBe(1850);
    expect(nutritionWindowToday(plan, '2026-12-07')).toBeNull();
    expect(nutritionWindowToday(null, '2026-11-28')).toBeNull();
  });
});

describe('proteinFirstForDay', () => {
  const targets = { calorieTarget: 1850, proteinTarget: 140, proteinMin: 110 };
  const plan = { homePlan: { nutrition: [{ from: '2026-11-28', to: '2026-12-06', proteinTarget: 150, proteinFloor: 120, kcalMin: 1850, kcalMax: 2150 }] } };

  it('is off for a profile with neither trigger, and for no profile at all', () => {
    expect(proteinFirstForDay({}, '2026-11-20', targets)).toBeNull();
    expect(proteinFirstForDay(null, '2026-11-20', targets)).toBeNull();
    expect(proteinFirstForDay(undefined, '2026-11-20', targets)).toBeNull();
  });

  it('reads a trip covering the day like the switch (S25 r13 VAC-1), and only inside the trip', () => {
    const trip = { calorieFloor: 1500, travelPeriods: [{ start: '2026-12-01', end: '2026-12-10', label: 'Away' }] };
    expect(proteinFirstForDay(trip, '2026-12-03', targets)).toEqual({
      source: 'trip', proteinTarget: 140, proteinFloor: 110, kcalMin: 1500, kcalMax: 1850,
    });
    expect(proteinFirstForDay(trip, '2026-12-11', targets)).toBeNull();
    // A plan window still wins over the trip.
    expect(proteinFirstForDay({ ...trip, ...plan }, '2026-12-03', targets)?.source).toBe('plan');
  });

  it('reads the Settings switch: the range runs from the safety minimum to the target', () => {
    expect(proteinFirstForDay({ proteinFirst: true, calorieFloor: 1500 }, '2026-11-20', targets)).toEqual({
      source: 'setting',
      proteinTarget: 140,
      proteinFloor: 110,
      kcalMin: 1500,
      kcalMax: 1850,
    });
  });

  it('reads a dated plan window on its days only, and it wins over the switch', () => {
    expect(proteinFirstForDay(plan, '2026-11-27', targets)).toBeNull();
    expect(proteinFirstForDay({ ...plan, proteinFirst: true }, '2026-11-28', targets)).toMatchObject({
      source: 'plan',
      proteinTarget: 150,
      proteinFloor: 120,
      kcalMin: 1850,
      kcalMax: 2150,
    });
    expect(proteinFirstForDay({ ...plan, proteinFirst: true }, '2026-12-07', targets)?.source).toBe('setting');
  });

  it('needs targets to say anything', () => {
    expect(proteinFirstForDay({ proteinFirst: true }, '2026-11-20', { calorieTarget: 0, proteinTarget: 0 })).toBeNull();
  });
});

describe('displayKcalRange (S25 r15 N6)', () => {
  it('rounds the low end to 50 and the high end down to 50', () => {
    expect(displayKcalRange({ kcalMin: 1500, kcalMax: 2329 })).toEqual({ min: 1500, max: 2300 });
    expect(displayKcalRange({ kcalMin: 1526, kcalMax: 2399 })).toEqual({ min: 1550, max: 2350 });
    expect(displayKcalRange({ kcalMin: 1524, kcalMax: 2400 })).toEqual({ min: 1500, max: 2400 });
  });
  it('a range narrower than 50 rounds to 10, then to whole calories, never collapsing (S25 r16)', () => {
    expect(displayKcalRange({ kcalMin: 2290, kcalMax: 2310 })).toEqual({ min: 2290, max: 2310 });
    expect(displayKcalRange({ kcalMin: 2280, kcalMax: 2299 })).toEqual({ min: 2280, max: 2290 });
    expect(displayKcalRange({ kcalMin: 2301, kcalMax: 2308 })).toEqual({ min: 2301, max: 2308 });
  });
  it('a range that really is one number prints as one', () => {
    expect(displayKcalRange({ kcalMin: 2300, kcalMax: 2300 })).toEqual({ min: 2300, max: 2300 });
  });
});

describe('planNoteText', () => {
  it('puts the live maintenance where the note says, every time it appears', () => {
    expect(planNoteText('measured {maintenance} ({maintenance})', '2,199 kcal')).toBe('measured 2,199 kcal (2,199 kcal)');
  });
  it('a dash before there is a measured number; a note without the token is untouched', () => {
    expect(planNoteText('measured {maintenance}.', null)).toBe('measured —.');
    expect(planNoteText('Protein first while away.', '2,199 kcal')).toBe('Protein first while away.');
  });
});

// 2026-12-11: a 1,850–2,000 range judged on a 1,950 weekly average.
describe('weekly average guide', () => {
  const plan = (weeklyAvgMax: unknown) =>
    homePlanOf({ homePlan: { nutrition: [{ from: '2026-12-11', to: '2027-03-05', kcalMin: 1850, kcalMax: 2000, proteinTarget: 135, proteinFloor: 122, weeklyAvgMax }] } });

  it('is kept inside the range and carried to the view', () => {
    const w = nutritionWindowToday(plan(1950), '2026-12-11')!;
    expect(w.weeklyAvgMax).toBe(1950);
    expect(proteinFirstView({ ...base, window: w })?.weeklyAvgMax).toBe(1950);
  });

  it('is dropped outside the range, and the window still stands', () => {
    expect(nutritionWindowToday(plan(2100), '2026-12-11')).not.toHaveProperty('weeklyAvgMax');
    expect(nutritionWindowToday(plan('1950'), '2026-12-11')?.kcalMax).toBe(2000);
  });

  it('2,001 is over the ceiling: no slack past the top', () => {
    expect(calorieRangeState(2000, { kcalMin: 1850, kcalMax: 2000 })).toBe('in');
    expect(calorieRangeState(2001, { kcalMin: 1850, kcalMax: 2000 })).toBe('above');
    expect(calorieRangeState(1849, { kcalMin: 1850, kcalMax: 2000 })).toBe('below');
  });
});

describe('trailingKcalAverage', () => {
  const key = (d: Date) => d.toISOString().slice(0, 10);
  const at = (day: string, calories: number) => ({ date: new Date(`${day}T15:00:00Z`), calories });

  it('averages the logged days of the 7 before today, today and older days left out', () => {
    const logs = [
      at('2026-12-03', 5000), // 8 days back: out
      at('2026-12-04', 1900), at('2026-12-04', 100), // 2,000
      at('2026-12-07', 1800),
      at('2026-12-10', 2216),
      at('2026-12-11', 900), // today: out
    ];
    expect(trailingKcalAverage(logs, key, '2026-12-11')).toEqual({ avg: Math.round((2000 + 1800 + 2216) / 3), days: 3 });
  });

  it('skips zero-calorie rows and is null with nothing logged', () => {
    expect(trailingKcalAverage([at('2026-12-10', 0)], key, '2026-12-11')).toBeNull();
    expect(trailingKcalAverage([], key, '2026-12-11')).toBeNull();
  });
});
