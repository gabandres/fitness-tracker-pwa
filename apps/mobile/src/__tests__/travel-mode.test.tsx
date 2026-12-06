import React from 'react';

// The Settings card writes through the ledger; these tests only read its
// pure draft check, so the Firestore-backed modules are stubbed.
jest.mock('@/lib/ledger', () => ({ setTravelPeriods: jest.fn() }));
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: null, profile: null, isAdmin: false }) }));
import { fireEvent, renderWithProviders as render, waitFor } from '@/test-utils';
import type { MaintenanceView, Recommendation, TravelPeriod } from '@macrolog/core';
import { en } from '@/i18n/en';
import { EyeballMealSheet, eyeballEntry, eyeballOpenSize, EYEBALL_SIZES } from '@/components/EyeballMealSheet';
import { TravelCard, tripEyeballSlot } from '@/components/TravelCard';
import { HomePlanTodayCard } from '@/components/HomePlanCards';
import { draftToPeriod } from '@/components/TravelSettingsCard';
import { TripTrainNote, startDemoted } from '@/components/train/VacationTrainCards';
import { maintenanceNotes } from '@/components/HeroRings';
import { recommendationText } from '@/components/train/recommendation-text';
import { entryFromLog } from '@/lib/entry-from-log';

/**
 * Travel mode in the app (owner, 2026-10-26: Bolivia 2026-10-31 → 2026-11-18):
 * the Today card leads with protein, the eyeballed meal saves as such, the
 * Settings draft validates, the maintenance hold is said, and the ladder call
 * reads as "make it harder".
 */

const t = ((key: keyof typeof en, params?: Record<string, string | number>) =>
  String(en[key]).replace(/\{(\w+)\}/g, (_, k) => String(params?.[k] ?? `{${k}}`))) as never;

const BOLIVIA: TravelPeriod = {
  start: '2026-10-31',
  end: '2026-11-18',
  label: 'Bolivia',
  usualSteps: 6200,
  altitude: { place: 'Cochabamba', meters: 2577, arrival: '2026-11-01' },
};

describe('the eyeballed meal', () => {
  it('is the owner\'s three sizes', () => {
    expect(EYEBALL_SIZES).toEqual({ S: { kcal: 300, protein: 20 }, M: { kcal: 550, protein: 35 }, L: { kcal: 850, protein: 45 } });
  });

  it('saves as eyeballed, with the protein-first flag only when set', () => {
    expect(eyeballEntry({ name: ' Salteña ', kcal: 550, protein: 35, proteinFirst: true })).toEqual({
      calories: 550, protein: 35, mealLabel: 'Salteña', estimateQuality: 'eyeballed', proteinFirst: true,
    });
    expect(eyeballEntry({ name: '', kcal: 300, protein: 20, proteinFirst: false })).toEqual({
      calories: 300, protein: 20, estimateQuality: 'eyeballed',
    });
  });

  it('stays eyeballed through an Undo', () => {
    const entry = entryFromLog({ date: new Date(), calories: 550, protein: 35, estimateQuality: 'eyeballed', proteinFirst: true });
    expect(entry).toMatchObject({ estimateQuality: 'eyeballed', proteinFirst: true });
  });

  it('the sheet: pick L, edit protein, log it', async () => {
    const onSave = jest.fn(() => Promise.resolve());
    const onClose = jest.fn();
    const ui = await render(<EyeballMealSheet visible onClose={onClose} onSave={onSave} />);
    await fireEvent.changeText(ui.getByTestId('eyeball-name'), 'Pique macho');
    // Each size says its unit (S25 r18 V16-6), one number per centred line
    // (S25 r22 V21-2: the one-line form wrapped against the chip's edge).
    expect(ui.getByTestId('eyeball-size-S')).toHaveTextContent(/S\s*300 kcal\s*20\sg protein/);
    expect(ui.getAllByText('300 kcal')).toHaveLength(1);
    // S25 r21 V20-3: the toggle says what it does.
    expect(ui.getByText('Mark as protein-first')).toBeTruthy();
    await fireEvent.press(ui.getByTestId('eyeball-size-L'));
    expect(ui.getByTestId('eyeball-kcal').props.value).toBe('850');
    await fireEvent.changeText(ui.getByTestId('eyeball-protein'), '55');
    await fireEvent.press(ui.getByTestId('eyeball-save'));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({
      calories: 850, protein: 55, mealLabel: 'Pique macho', estimateQuality: 'eyeballed',
    }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });
});

describe('the home plan\'s estimated meal keeps its slot (S25 r14 F2)', () => {
  it('saves the plan\'s slot on the entry and says where it lands', async () => {
    const onSave = jest.fn(() => Promise.resolve());
    const ui = await render(
      <EyeballMealSheet visible onClose={jest.fn()} onSave={onSave} initialName="Lunch (estimated)" mealType="lunch" slotLabel="Lunch" />,
    );
    expect(ui.getByTestId('eyeball-hint')).toHaveTextContent(/^Logs into Lunch\. Pick a size/);
    // The protein-first switch starts off (S25 r14 F6).
    expect(ui.getByTestId('eyeball-protein-first').props.value).toBe(false);
    await fireEvent.press(ui.getByTestId('eyeball-save'));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({
      calories: 550, protein: 35, mealLabel: 'Lunch (estimated)', mealType: 'lunch', estimateQuality: 'eyeballed',
    }));
  });
  it('a snack opens on S, a meal on M (S25 r24 V23-2)', async () => {
    expect(eyeballOpenSize('snack')).toBe('S');
    expect(eyeballOpenSize('lunch')).toBe('M');
    expect(eyeballOpenSize(null)).toBe('M');
    const onSave = jest.fn(() => Promise.resolve());
    const ui = await render(
      <EyeballMealSheet visible onClose={jest.fn()} onSave={onSave} initialName="Snack (estimated)" mealType="snack" slotLabel="Snack" />,
    );
    expect(ui.getByTestId('eyeball-size-S').props.accessibilityState).toMatchObject({ selected: true });
    expect(ui.getByTestId('eyeball-size-M').props.accessibilityState).toMatchObject({ selected: false });
    expect(ui.getByTestId('eyeball-kcal').props.value).toBe('300');
    await fireEvent.press(ui.getByTestId('eyeball-save'));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ calories: 300, protein: 20, mealType: 'snack' })));
  });
  it('a trip\'s meal carries no slot: the clock files it', () => {
    expect(eyeballEntry({ name: '', kcal: 300, protein: 20, proteinFirst: false, mealType: null })).not.toHaveProperty('mealType');
  });
});

describe('the estimated-meal sheet (S25 r13 VAC-4/7/16)', () => {
  it('is named "Estimated meal", labels its name field, and has a visible Cancel', async () => {
    const onClose = jest.fn();
    const ui = await render(<EyeballMealSheet visible onClose={onClose} onSave={jest.fn(() => Promise.resolve())} />);
    expect(ui.getByText('Estimated meal')).toBeTruthy();
    expect(ui.getByText('What was it?')).toBeTruthy();
    expect(ui.getByTestId('eyeball-name').props.placeholder).toBe('e.g. Rice and chicken');
    expect(ui.getByText(/changes no number/)).toBeTruthy();
    // S25 r17 N8: the export-only switch sits under "Log it", not before it.
    const tree = JSON.stringify(ui.toJSON());
    expect(tree.indexOf('"testID":"eyeball-save"')).toBeLessThan(tree.indexOf('"testID":"eyeball-protein-first"'));
    await fireEvent.press(ui.getByTestId('eyeball-cancel'));
    expect(onClose).toHaveBeenCalled();
  });
});

describe('the home-plan card (S25 r13 VAC-3)', () => {
  const checkIn = { date: '2026-12-03', title: 'Week check-in', baseline: { date: '2026-11-19' } };
  const meal = { from: '2026-12-01', to: '2026-12-07', slot: 'Lunch', note: 'Eating out' };

  it('is headed by the plan\'s name, and puts the meal\'s note on the meal\'s line', async () => {
    const ui = await render(<HomePlanTodayCard label="No-gym week" checkIn={checkIn} estimatedMeal={meal} onEstimatedMeal={jest.fn()} />);
    expect(ui.getByTestId('home-plan-label')).toHaveTextContent('No-gym week');
    // The definition stays, the note goes under it (S25 r19 V17-5).
    expect(ui.getByTestId('home-plan-estimated')).toHaveTextContent('Lunch can be an estimate today: log it by eye, no scale needed.');
    expect(ui.getByTestId('home-plan-estimated-note')).toHaveTextContent('Plan note: Eating out'); // S25 r20 V19-2
  });

  it('says the slot is logged once it has an entry, instead of the button (S25 r14 F2)', async () => {
    const ui = await render(<HomePlanTodayCard checkIn={null} estimatedMeal={meal} estimatedDone onEstimatedMeal={jest.fn()} />);
    expect(ui.getByTestId('home-plan-estimated-done')).toHaveTextContent(/Lunch logged/);
    expect(ui.queryByTestId('home-plan-estimated-log')).toBeNull();
    const open = await render(<HomePlanTodayCard checkIn={null} estimatedMeal={meal} onEstimatedMeal={jest.fn()} />);
    expect(open.getByTestId('home-plan-estimated-log')).toBeTruthy();
  });

  it('the check-in row opens Body, and ticks off today\'s weigh-in (S25 r15 N7)', async () => {
    const checkIn = { date: '2026-12-03', title: 'Tape + photo', baseline: { date: '2026-10-30', weightLb: 151.8 } };
    const onOpenBody = jest.fn();
    const before = await render(<HomePlanTodayCard checkIn={checkIn} estimatedMeal={null} onEstimatedMeal={jest.fn()} onOpenBody={onOpenBody} />);
    const row = before.getByTestId('home-plan-checkin');
    expect(row.props.accessibilityRole).toBe('button');
    expect(row).toHaveTextContent(/Weigh in, tape waist and neck/);
    expect(before.queryByTestId('home-plan-checkin-weighed')).toBeNull();
    await fireEvent.press(row);
    expect(onOpenBody).toHaveBeenCalledTimes(1);
    const after = await render(<HomePlanTodayCard checkIn={checkIn} estimatedMeal={null} onEstimatedMeal={jest.fn()} onOpenBody={onOpenBody} weighedIn="178.5 lb" />);
    expect(after.getByTestId('home-plan-checkin-weighed')).toHaveTextContent(/Weighed in · 178\.5\slb/);
    expect(after.getByTestId('home-plan-checkin')).toHaveTextContent(/Tape waist and neck, take your photos/);
    expect(after.getByTestId('home-plan-checkin')).not.toHaveTextContent(/Weigh in,/);
  });

  it('falls back to "Home plan" with no label', async () => {
    const ui = await render(<HomePlanTodayCard checkIn={null} estimatedMeal={meal} onEstimatedMeal={jest.fn()} />);
    expect(ui.getByTestId('home-plan-label')).toHaveTextContent('Home plan');
  });
});

describe('the Today travel card', () => {
  const card = (todayKey: string, steps: number | null) => (
    <TravelCard period={BOLIVIA} todayKey={todayKey} kcal={1240} kcalTarget={1850} steps={steps} onEyeballMeal={jest.fn()} />
  );

  it('leaves protein to the hero, calls calories approximate, and compares steps with the usual', async () => {
    const ui = await render(card('2026-10-31', 12_400));
    expect(ui.getByTestId('travel-banner')).toHaveTextContent('Trip · Bolivia');
    // The hero is protein-first on a trip day: the card says protein no more (S25 r14 F3).
    expect(ui.queryByTestId('travel-protein')).toBeNull();
    expect(ui.getByTestId('travel-kcal')).toHaveTextContent('≈ 1,240 / 1,850 kcal (approximate)');
    expect(ui.getByTestId('travel-steps')).toHaveTextContent('Steps 12,400 · usual ~6,200');
    // Santa Cruz: no altitude note yet.
    expect(ui.queryByTestId('travel-altitude')).toBeNull();
    // One name for the thing (S25 r13 VAC-4), with the slot the sheet logs
    // into (S25 r19 V18-4), as the home plan's "Log Lunch (estimated)".
    expect(ui.getByText(/^Log (Breakfast|Lunch|Dinner|Snack|Other) \(estimated\)$/)).toBeTruthy();
    expect(ui.queryByText('Log an estimated meal')).toBeNull();
  });

  it('leaves calories to the hero when the hero shows the range (S25 r14 N2)', async () => {
    const ui = await render(
      <TravelCard period={BOLIVIA} todayKey="2026-10-31" kcal={1464} kcalTarget={2329} range={{ kcalMin: 1500, kcalMax: 2329 }} steps={null} onEyeballMeal={jest.fn()} />,
    );
    expect(ui.queryByTestId('travel-kcal')).toBeNull();
  });

  it('says "no steps yet" rather than a dash (S25 r13 VAC-8)', async () => {
    expect((await render(card('2026-10-31', null))).getByTestId('travel-steps')).toHaveTextContent('No steps yet today · usual ~6,200');
  });

  it('reads the altitude in feet for an imperial profile, and as plain text (S25 r13 VAC-10/14)', async () => {
    const ui = await render(
      <TravelCard period={BOLIVIA} todayKey="2026-11-02" kcal={1240} kcalTarget={1850} steps={null} feet onEyeballMeal={jest.fn()} />,
    );
    const note = ui.getByTestId('travel-altitude');
    expect(note).toHaveTextContent(/Altitude 8,455 ft \(Cochabamba, day 2\) — walk only .* heart rate runs higher/);
    expect(note.props.accessibilityRole).toBeUndefined();
  });

  it('shows the altitude note for the first three days in Cochabamba only', async () => {
    expect((await render(card('2026-11-02', null))).getByTestId('travel-altitude')).toHaveTextContent(/Altitude 2,577 m \(Cochabamba, day 2\) — walk only/);
    expect((await render(card('2026-11-04', null))).queryByTestId('travel-altitude')).toBeNull();
  });
});

describe('Train on a trip (S25 r14 F1)', () => {
  it('says to walk on an altitude-rest day, and one quiet line otherwise', async () => {
    const rest = await render(<TripTrainNote trip={BOLIVIA} altitude={{ place: 'Cochabamba', day: 2 }} />);
    expect(rest.getByTestId('train-trip-altitude')).toHaveTextContent(/Altitude day 2 in Cochabamba: walk only for the first 2–3 days/);
    const other = await render(<TripTrainNote trip={BOLIVIA} altitude={null} />);
    expect(other.getByTestId('train-trip-line')).toHaveTextContent('Travelling · lighter weights are fine');
    // S25 r17 R3: the trip's one name, as Today's card prints it.
    expect(other.getByTestId('train-trip-label')).toHaveTextContent('Trip · Bolivia');
  });
  // S25 r17 R2: the trip's sheet opens prefilled "Lunch (estimated)", as the
  // home plan's does — one sheet, one default.
  it("Today's trip card opens the sheet prefilled with the slot, as the home plan does", () => {
    const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'app/(app)/index.tsx'), 'utf8') as string;
    expect(src).toMatch(
      // The card hands over the slot it names (S25 r23 V19-3).
      /onEyeballMeal=\{\(slot\) => \{[\s\S]{0,200}setEyeballName\(t\('homePlan\.estimatedName', \{ slot: capitalizeFirst\(t\(SLOT_LABEL\[slot\]\), locale\) \}\)\);/,
    );
  });
  it('StartView reads the same altitudeNote as Today, and demotes Start on it', () => {
    const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'components/train/StartView.tsx'), 'utf8') as string;
    expect(src).toMatch(/altitudeNote\(today, trip\)/);
    expect(src).toMatch(/demoted=\{startDemoted\(\{ trip, altitude, plan: homePlan, today \}\)\}/);
  });
});

describe('Start during a home-plan week (S25 r15 N4)', () => {
  const plan = { label: 'No-gym week', trainingDays: [1, 3, 5], notes: [{ from: '2026-11-30', to: '2026-12-06', label: 'No-gym week', note: 'Bodyweight sessions at home' }] };
  it('is the secondary button while a week note is active', () => {
    expect(startDemoted({ trip: null, altitude: null, plan, today: '2026-12-04' })).toBe(true);
  });
  it('is the primary outside the note, with no plan, and on a trip\'s normal days', () => {
    expect(startDemoted({ trip: null, altitude: null, plan, today: '2026-12-07' })).toBe(false);
    expect(startDemoted({ trip: null, altitude: null, plan: null, today: '2026-12-04' })).toBe(false);
    expect(startDemoted({ trip: BOLIVIA, altitude: null, plan, today: '2026-12-04' })).toBe(false);
    expect(startDemoted({ trip: BOLIVIA, altitude: { place: 'Cochabamba', day: 2 }, plan: null, today: '2026-11-02' })).toBe(true);
  });
});

describe('the Settings trip draft', () => {
  const base = { label: 'Bolivia', start: '2026-10-31', end: '2026-11-18', usualSteps: '6200', place: '', meters: '', arrival: '' };
  it('becomes a period', () => {
    expect(draftToPeriod(base)).toEqual({ start: '2026-10-31', end: '2026-11-18', label: 'Bolivia', usualSteps: 6200 });
    expect(draftToPeriod({ ...base, place: 'Cochabamba', meters: '2577', arrival: '2026-11-01' })).toMatchObject({
      altitude: { place: 'Cochabamba', meters: 2577, arrival: '2026-11-01' },
    });
  });
  it('takes feet on an imperial profile and stores metres (S25 r13 VAC-14)', () => {
    expect(draftToPeriod({ ...base, place: 'Cochabamba', meters: '8455', arrival: '2026-11-01' }, true)).toMatchObject({
      altitude: { place: 'Cochabamba', meters: 2577, arrival: '2026-11-01' },
    });
  });
  it('refuses reversed dates and a half-filled altitude stop', () => {
    expect(draftToPeriod({ ...base, start: '2026-11-19' })).toBe('dates');
    expect(draftToPeriod({ ...base, place: 'Cochabamba' })).toBe('altitude');
    expect(draftToPeriod({ ...base, place: 'Cochabamba', meters: '2577', arrival: '2026-12-01' })).toBe('altitude');
  });
});

describe('the maintenance hold is said', () => {
  const mv = (over: Partial<MaintenanceView>): MaintenanceView => ({
    maintenance: 2112, consumed: 0, delta: null, reliable: true, loggedDays: 42, intakeDays: 42, spanDays: 42,
    weighInsDropped: 0, confidence: 1, provisional: false, holding: false, ...over,
  });
  it('frozen during the trip', () => {
    const n = maintenanceNotes(mv({ travelHold: { state: 'frozen', start: '2026-10-31', end: '2026-11-18', frozenAsOf: '2026-10-30' } }), t);
    // The short form says the date in place (S25 r13 VAC-13): no tap needed.
    expect(n?.short).toBe('Held at its 2026-10-30 value while you travel');
    expect(n?.full[0]).toMatch(/from 2026-10-30 while you travel/);
  });
  it('rebuilding after it', () => {
    const n = maintenanceNotes(mv({ travelHold: { state: 'rebuilding', start: '2026-10-31', end: '2026-11-18', frozenAsOf: '2026-10-30', valid: 6, needed: 14 } }), t);
    expect(n?.short).toBe('Rebuilding 6/14');
  });
});

describe('the ladder call', () => {
  it('reads as "make it harder", never "hold"', () => {
    const rec: Recommendation = {
      action: 'hold', load: 0, currentLoad: 0, last: [], assisted: false, approximate: false, warnings: [],
      reason: { kind: 'harder-ladder', reps: 21, cap: 20, next: 'tempo', harder: 'feet elevated' },
    };
    const out = recommendationText(rec, 'us', t)!;
    expect(out.headline).toBe('MAKE IT HARDER');
    expect(out.reason).toMatch(/lower for 3 s and pause 1 s.*Add the backpack/);
  });
});

describe('the estimated-meal sheet is there for both doors', () => {
  // Source rule (RNTL cannot mount Today cheaply): the home plan's "Log {slot}
  // (estimated)" opens this sheet with NO trip on. Rendered under `trip ? (`,
  // that button did nothing (owner, 2026-12-03).
  it('Today renders EyeballMealSheet unconditionally', () => {
    const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'app/(app)/index.tsx'), 'utf8') as string;
    const at = src.indexOf('<EyeballMealSheet');
    expect(at).toBeGreaterThan(0);
    const before = src.slice(0, at).trimEnd().split('\n').filter((l) => !/^\s*(\{\/\*|\*|\/\/)|\*\/\}\s*$/.test(l)).pop() ?? '';
    expect(before).not.toMatch(/\?\s*\(\s*$|&&\s*\(?\s*$/);
  });
});

// S25 r23 V19-3: "Log Breakfast (estimated)" beside a logged Breakfast read
// as logging it twice. The button (and the sheet it opens) says Snack then.
describe('tripEyeballSlot', () => {
  it('keeps the clock slot while it is empty, and turns to a snack once it holds a meal', () => {
    expect(tripEyeballSlot('breakfast', [])).toBe('breakfast');
    expect(tripEyeballSlot('breakfast', ['breakfast'])).toBe('snack');
    expect(tripEyeballSlot('lunch', ['breakfast'])).toBe('lunch');
    expect(tripEyeballSlot('dinner', ['dinner', undefined])).toBe('snack');
    expect(tripEyeballSlot('snack', ['snack'])).toBe('snack');
  });

  it('the card names the slot it hands to the sheet', async () => {
    const onEyeballMeal = jest.fn();
    const filled = ['breakfast', 'lunch', 'dinner'] as const;
    const ui = await render(
      <TravelCard period={BOLIVIA} todayKey="2026-10-31" kcal={1240} kcalTarget={1850} steps={null} filledSlots={filled} onEyeballMeal={onEyeballMeal} />,
    );
    expect(ui.getByText('Log Snack (estimated)')).toBeTruthy();
    await fireEvent.press(ui.getByTestId('travel-eyeball'));
    expect(onEyeballMeal).toHaveBeenCalledWith('snack');
  });
});
