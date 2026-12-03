import React from 'react';

// The Settings card writes through the ledger; these tests only read its
// pure draft check, so the Firestore-backed modules are stubbed.
jest.mock('@/lib/ledger', () => ({ setTravelPeriods: jest.fn() }));
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: null, profile: null, isAdmin: false }) }));
import { fireEvent, renderWithProviders as render, waitFor } from '@/test-utils';
import type { MaintenanceView, Recommendation, TravelPeriod } from '@macrolog/core';
import { en } from '@/i18n/en';
import { EyeballMealSheet, eyeballEntry, EYEBALL_SIZES } from '@/components/EyeballMealSheet';
import { TravelCard } from '@/components/TravelCard';
import { HomePlanTodayCard } from '@/components/HomePlanCards';
import { draftToPeriod } from '@/components/TravelSettingsCard';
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
    await fireEvent.press(ui.getByTestId('eyeball-size-L'));
    expect(ui.getByTestId('eyeball-kcal').props.value).toBe('850');
    await fireEvent.changeText(ui.getByTestId('eyeball-protein'), '55');
    await fireEvent.press(ui.getByTestId('eyeball-save'));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({
      calories: 850, protein: 55, mealLabel: 'Pique macho', estimateQuality: 'eyeballed', proteinFirst: true,
    }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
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
    expect(ui.getByTestId('home-plan-estimated')).toHaveTextContent('Lunch can be an estimate today · Eating out');
  });

  it('falls back to "Home plan" with no label', async () => {
    const ui = await render(<HomePlanTodayCard checkIn={null} estimatedMeal={meal} onEstimatedMeal={jest.fn()} />);
    expect(ui.getByTestId('home-plan-label')).toHaveTextContent('Home plan');
  });
});

describe('the Today travel card', () => {
  const card = (todayKey: string, steps: number | null) => (
    <TravelCard period={BOLIVIA} todayKey={todayKey} protein={86} proteinTarget={140} kcal={1240} kcalTarget={1850} steps={steps} onEyeballMeal={jest.fn()} />
  );

  it('leads with protein, calls calories approximate, and compares steps with the usual', async () => {
    const ui = await render(card('2026-10-31', 12_400));
    expect(ui.getByTestId('travel-banner')).toHaveTextContent('Travel · Bolivia · estimate mode');
    expect(ui.getByTestId('travel-protein')).toHaveTextContent('86 / 140 g');
    expect(ui.getByTestId('travel-kcal')).toHaveTextContent('≈ 1,240 / 1,850 kcal (approximate)');
    expect(ui.getByTestId('travel-steps')).toHaveTextContent('Steps 12,400 · usual ~6,200');
    // Santa Cruz: no altitude note yet.
    expect(ui.queryByTestId('travel-altitude')).toBeNull();
    // One name for the thing (S25 r13 VAC-4).
    expect(ui.getByText('Log an estimated meal')).toBeTruthy();
  });

  it('says "no steps yet" rather than a dash (S25 r13 VAC-8)', async () => {
    expect((await render(card('2026-10-31', null))).getByTestId('travel-steps')).toHaveTextContent('No steps yet today · usual ~6,200');
  });

  it('reads the altitude in feet for an imperial profile, and as plain text (S25 r13 VAC-10/14)', async () => {
    const ui = await render(
      <TravelCard period={BOLIVIA} todayKey="2026-11-02" protein={86} proteinTarget={140} kcal={1240} kcalTarget={1850} steps={null} feet onEyeballMeal={jest.fn()} />,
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
