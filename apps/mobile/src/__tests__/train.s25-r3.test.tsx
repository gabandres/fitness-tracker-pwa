import React from 'react';
import { fireEvent, renderWithProviders as render } from '@/test-utils';
import { setSheetDetents } from '@/components/train/SetRowSheet';
import { cardMenuRows } from '@/components/train/TemplateEditorModal';
import { TrainGlossary } from '@/components/TrainGlossary';
import { en } from '@/i18n/en';

jest.mock('@/components/BottomSheet', () => {
  const actual = jest.requireActual('@/components/BottomSheet');
  return { ...actual, NATIVE_SHEETS: false, BottomSheet: (p: object) => actual.BottomSheet({ ...p, native: false }) };
});
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: null }) }));
jest.mock('@/lib/haptics', () => ({ tap: jest.fn(), success: jest.fn(), warning: jest.fn() }));

/**
 * S25 round 3, Train — the pieces with no screen of their own to pin them:
 * the set sheet's opening height (TR-10) and the glossary's "mini-set"
 * (TR-14). The editor, Finish, home and starter changes are pinned in their
 * own suites.
 */

describe('the set sheet opens at the height of what it shows (TR-10)', () => {
  it('about a third of a phone at 100 % text, then full height', () => {
    // 393×852 pt, the S25 r3 frames' iPhone: 330 / 852.
    expect(setSheetDetents(false, 852, 1)).toEqual([0.39, 1]);
    // The required-RIR picker has no type row or Remove: shorter still.
    expect(setSheetDetents(true, 852, 1)).toEqual([0.35, 1]);
  });

  it('grows with larger text, and goes straight to full height when that is most of the screen', () => {
    expect(setSheetDetents(false, 852, 1.5)[0]).toBeCloseTo(0.58, 2);
    expect(setSheetDetents(false, 667, 2)).toEqual([1]);
    // Never under 30 %, so a tall window does not open a sliver.
    expect(setSheetDetents(false, 2000, 1)).toEqual([0.3, 1]);
  });

  // S25 r25 TRN-50: the "Last time: 2 left." line (r24 TRN-47) pushed
  // "Type: Working" half under the bottom edge; the opening height counts it.
  it('opens taller by the last-time line when it shows', () => {
    expect(setSheetDetents(false, 852, 1, true)).toEqual([0.42, 1]);
    expect(setSheetDetents(false, 852, 1, true)[0]).toBeGreaterThan(setSheetDetents(false, 852, 1)[0]);
    expect(setSheetDetents(true, 852, 1, true)).toEqual([0.39, 1]);
  });

  it('falls back to the old half detent when the window is unknown', () => {
    expect(setSheetDetents(false, 0, 1)).toEqual([0.5, 1]);
  });

  it('names the term and its meaning (TR-10)', () => {
    expect(en['train.rirTankOptional']).toBe('RIR — reps in reserve (optional)');
  });
});

describe("a template card's ⋯ holds what used to nest inside the card (TR-1, TR-2)", () => {
  const t = ((k: string, p?: Record<string, unknown>) => {
    let s = (en as Record<string, string>)[k];
    for (const [name, v] of Object.entries(p ?? {})) s = s.replace(`{${name}}`, String(v));
    return s;
  }) as never;
  const base = { index: 0, name: 'Bench', structureName: 'Auto', moves: { up: false, down: true }, group: null, nextName: 'Row', inCatalog: true };

  it('moves, a worded superset row, structure with its value, Lift settings, the options, Remove last', () => {
    const rows = cardMenuRows(t, base);
    expect(rows.map((r) => r.key)).toEqual(['up', 'down', 'pair', 'structure', 'lift', 'options', 'remove']);
    expect(rows.find((r) => r.key === 'up')?.disabled).toBe(true);
    expect(rows.find((r) => r.key === 'pair')?.title).toBe('Pair with Row (superset)');
    expect(rows.find((r) => r.key === 'structure')).toMatchObject({ title: 'Set structure', subtitle: 'Auto' });
    expect(rows.at(-1)).toMatchObject({ key: 'remove', destructive: true });
  });

  it('a superset member edits rests, adds the next lift, or leaves; a lone card has no moves; a free-typed lift has no Lift settings', () => {
    const rows = cardMenuRows(t, { ...base, moves: null, group: 'A', inCatalog: false });
    expect(rows.map((r) => r.key)).toEqual(['edit-rests', 'add-next', 'unpair', 'structure', 'options', 'remove']);
    expect(rows.find((r) => r.key === 'unpair')).toMatchObject({ destructive: true });
    expect(cardMenuRows(t, { ...base, nextName: null }).some((r) => r.key === 'pair')).toBe(false);
  });
});

describe('the glossary defines "mini-set" (TR-14)', () => {
  it('lists it beside clusters, in the advanced section', async () => {
    const ui = await render(<TrainGlossary visible onClose={jest.fn()} />);
    expect(ui.queryByLabelText(/^Mini-set\. /)).toBeNull();
    await fireEvent.press(ui.getByTestId('glossary-section-train.glossary.sectionAdvanced'));
    expect(ui.getByLabelText(/^Mini-set\. A short set at the same weight/)).toBeTruthy();
  });
});
