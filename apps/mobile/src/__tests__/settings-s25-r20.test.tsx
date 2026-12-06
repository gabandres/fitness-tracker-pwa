/**
 * S25 round 20, Settings.
 */
import React from 'react';
jest.mock('firebase/firestore', () => require('@/test-support/memory-firestore').firestoreModule);
jest.mock('@/lib/firebase', () => ({ db: {}, auth: {} }));
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: null, profile: null, isAdmin: false }) }));
import { renderWithProviders as render } from '@/test-utils';
import { addDays, calendarDateKey, type Profile } from '@macrolog/core';
import { TravelSettingsCard } from '@/components/TravelSettingsCard';

const dayFromToday = (n: number) => calendarDateKey(addDays(new Date(), n));

describe('CON-1: Connected apps\' privacy note follows the cards', () => {
  it('no spacer pins it to the foot', () => {
    const src = jest.requireActual('fs').readFileSync(jest.requireActual('path').join(__dirname, '..', 'app/connected-apps.tsx'), 'utf8');
    expect(src).not.toMatch(/styles\.spacer/);
  });
});

describe('DA-1: Export and Import draw one icon family', () => {
  it('download-outline and its mirror push-outline', () => {
    const src = jest.requireActual('fs').readFileSync(jest.requireActual('path').join(__dirname, '..', 'app/settings-account.tsx'), 'utf8');
    expect(src).toMatch(/name="download-outline"/);
    expect(src).toMatch(/name="push-outline"/);
    expect(src).not.toMatch(/cloud-upload-outline/);
  });
});

describe('TOUR-2: the tour says its numbers are an example', () => {
  it('the numbers step leads with "An example day"', () => {
    const { en } = jest.requireActual('@/i18n/en');
    expect(en['tour.numbers.example']).toBe('An example day. Your own numbers are on Today.');
    const src = jest.requireActual('fs').readFileSync(jest.requireActual('path').join(__dirname, '..', 'app/tour.tsx'), 'utf8');
    expect(src).toMatch(/titleKey: 'tour\.numbers\.title',[\s\S]{0,200}bodyKey: 'tour\.numbers\.example'/);
  });
});

describe('COPY-1: one medical disclaimer, one wording', () => {
  it('Daily targets, Data & account and Medication all say "not medical advice"; two name the same check', () => {
    const { en } = jest.requireActual('@/i18n/en');
    for (const k of ['targets.doctorNote', 'settings.medicalDisclaimer', 'medication.intro']) expect(en[k]).toMatch(/not medical advice/);
    for (const k of ['targets.doctorNote', 'settings.medicalDisclaimer']) {
      expect(en[k]).toMatch(/Check with a doctor or registered dietitian before a big change/);
    }
  });
});

describe('V17-2: the travel card says when a no-gym week ends', () => {
  it('names an active home-plan week note and its end date, read-only', async () => {
    const profile = {
      homePlan: { notes: [{ from: dayFromToday(-2), to: dayFromToday(3), label: 'No-gym week' }] },
    } as unknown as Profile;
    const ui = await render(<TravelSettingsCard uid="u1" profile={profile} offline={false} />);
    expect(ui.getByTestId('settings-home-plan-note')).toHaveTextContent(/^No-gym week: until .+, then it ends on its own\.$/);
  });
  it('says nothing once the note has ended', async () => {
    const profile = {
      homePlan: { notes: [{ from: dayFromToday(-9), to: dayFromToday(-1), label: 'No-gym week' }] },
    } as unknown as Profile;
    const ui = await render(<TravelSettingsCard uid="u1" profile={profile} offline={false} />);
    expect(ui.queryByTestId('settings-home-plan-note')).toBeNull();
  });
});
