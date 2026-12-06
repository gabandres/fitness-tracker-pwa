/**
 * S25 round 18, Train: the re-score's small fixes that have no other home.
 */
import React from 'react';
import { STARTER_TEMPLATES } from '@macrolog/core';
import { renderWithProviders as render, within } from '@/test-utils';
import { SessionDetailSheet } from '@/components/train/SessionDetailSheet';
import { en } from '@/i18n/en';
import type { WorkoutSession } from '@/lib/workout';

jest.mock('@/components/BottomSheet', () => {
  const actual = jest.requireActual('@/components/BottomSheet');
  return { ...actual, NATIVE_SHEETS: false, BottomSheet: (p: object) => actual.BottomSheet({ ...p, native: false }) };
});
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: null }) }));

describe('TRN-9 — the rep range a starter names covers every lift in it', () => {
  it.each([
    ['push-day', 'push'],
    ['pull-day', 'pull'],
    ['leg-day', 'legs'],
    ['full-body', 'fullBody'],
  ])('%s', (key, descKey) => {
    const tpl = STARTER_TEMPLATES.find((x) => x.key === key)!;
    const m = en[`train.starterDesc.${descKey}` as keyof typeof en].match(/(\d+)–(\d+) reps/)!;
    const [lo, hi] = [Number(m[1]), Number(m[2])];
    for (const ex of tpl.exercises) {
      const reps = ex.progression?.targetReps;
      if (reps == null) continue;
      expect(reps).toBeGreaterThanOrEqual(lo);
      expect(reps).toBeLessThanOrEqual(hi);
    }
  });
});

describe('TRN-24 / TRN-20 — Training terms in plain words, clear of the scroll bar', () => {
  it('no jargon, no awkward "as long as", and whose Zone 2 band it is', () => {
    expect(en['train.glossary.prevBody']).toMatch(/When a lift is collapsed, it shows as/);
    // …or the lift's own, set from its ⋯ menu (S25 r22 TRN-44).
    expect(en['train.glossary.restBody']).toBe('A timer that starts when you tick a set and runs for the rest time your template sets, or the lift\'s own (⋯ › Rest timer).');
    expect(en['train.glossary.zone2Body']).toMatch(/A session counts as Zone 2 when its average heart rate is 120–130 bpm/);
  });
  it('the glossary text keeps a gap from the scroll indicator', () => {
    const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'components/Glossary.tsx'), 'utf8');
    expect(src).toMatch(/scrollBody: \{ paddingBottom: space\.md, paddingRight: space\.sm \}/);
  });
});

describe('TRN-26 — a past session keeps Delete apart from Share', () => {
  it('Delete is alone on the last row, not beside Share', async () => {
    const session = { id: 's1', status: 'completed', date: new Date('2026-11-30T12:00:00Z'), templateName: 'Upper A', exercises: [] } as unknown as WorkoutSession;
    const ui = await render(
      <SessionDetailSheet visible session={session} history={[session]} onClose={() => {}} onEdit={() => {}} onShare={() => {}} onDelete={() => {}} />,
    );
    const row = ui.getByTestId('session-detail-delete-row');
    expect(within(row).getByTestId('session-detail-delete')).toBeTruthy();
    expect(within(row).queryByTestId('session-detail-share')).toBeNull();
  });
});

describe('TRN-3b — no half sheet of blank scroll under "Delete template"', () => {
  it('the Sortable slack is added only while a card is open', () => {
    const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'components/train/TemplateEditorModal.tsx'), 'utf8');
    expect(src).toMatch(/paddingBottom: liftOpen \|\| \(openEx == null && moreEx == null && structuresOpen == null\) \? space\.xl : 360/);
  });
});
