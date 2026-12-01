/**
 * S25 r5 EDIT-2: a 7:40 AM entry opened at 2:24 AM read "2:24 AM". The system
 * time picker DRAWS a value past its maximum as the maximum, and the maximum
 * was "now" — a clamp on display, not on edit. The cap may never sit below the
 * time shown.
 */
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: null }) }));
const mockFieldProps: { value?: Date; maximumDate?: Date; minimumDate?: Date }[] = [];
jest.mock('@/components/NativeDatePicker', () => ({
  hasNativeDateField: true,
  NativeDateField: (p: { value: Date; maximumDate?: Date; minimumDate?: Date }) => {
    mockFieldProps.push(p);
    return null;
  },
}));

import React from 'react';
import { renderWithProviders as render } from '@/test-utils';
import { TimeOfDayRow } from '@/components/EntryWhen';

const noop = () => {};

afterEach(() => {
  jest.restoreAllMocks();
  mockFieldProps.length = 0;
});

it('a time later than now keeps its own value as the cap', async () => {
  jest.spyOn(Date, 'now').mockReturnValue(new Date(2026, 11, 1, 2, 24).getTime());
  const at = new Date(2026, 11, 1, 7, 40);
  await render(<TimeOfDayRow at={at} draft={null} onDraftChange={noop} onStep={noop} onCommit={noop} onSet={noop} />);
  const p = mockFieldProps[mockFieldProps.length - 1];
  expect(p.value).toEqual(at);
  expect(p.maximumDate!.getTime()).toBeGreaterThanOrEqual(at.getTime());
});

it('a past time is still capped at now for a new pick', async () => {
  const now = new Date(2026, 11, 1, 14, 0);
  jest.spyOn(Date, 'now').mockReturnValue(now.getTime());
  const at = new Date(2026, 11, 1, 9, 15);
  await render(<TimeOfDayRow at={at} draft={null} onDraftChange={noop} onStep={noop} onCommit={noop} onSet={noop} />);
  const p = mockFieldProps[mockFieldProps.length - 1];
  expect(p.maximumDate!.getTime()).toBe(now.getTime());
});
