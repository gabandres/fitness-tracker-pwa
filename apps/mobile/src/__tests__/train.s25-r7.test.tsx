import React from 'react';
import { renderWithProviders as render } from '@/test-utils';
import { TrainGlossary } from '@/components/TrainGlossary';

/**
 * S25 round 7, Train (R7-FINDINGS "Train"). TRN-1 is in
 * `train.home-fix-h` and core `superset-context.test.ts`; TRN-2 in `toast`;
 * TRN-3/4 in `train.r5` / `train.s25-r4`; TRN-6 in
 * `train.template-editor-ux`; TRN-7 in `train.s25-r6`; SHELL-4 in
 * `train.home-fix-h`.
 */

jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: null }) }));

describe('TRN-5 — the glossary points at the RIR box the rows show', () => {
  it('says to tap the RIR box, with the set number as the other way in', async () => {
    const ui = await render(<TrainGlossary visible onClose={() => {}} />);
    expect(ui.getByLabelText(/RIR box \(or its number\)/)).toBeTruthy();
  });
});
