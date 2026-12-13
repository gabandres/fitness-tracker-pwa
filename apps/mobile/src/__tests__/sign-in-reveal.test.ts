import { nextBlockRoom } from '@/lib/sign-in-reveal';

/** UX r3 P-MOB-A39: the iOS reveal keeps the field AFTER the focused one clear of the keyboard. */
const fields = { firstName: {}, lastName: {}, email: {}, password: {} };
const h = { email: 80, password: 82, checklist: 90, submit: 56 };
const gap = 12;

describe('nextBlockRoom', () => {
  it('Email focused → room for the whole Password field', () => {
    expect(nextBlockRoom(fields.email, fields, h, { gap, signup: true })).toBe(82 + 12);
  });
  it('a name field → room for the Email field', () => {
    expect(nextBlockRoom(fields.firstName, fields, h, { gap, signup: true })).toBe(92);
    expect(nextBlockRoom(fields.lastName, fields, h, { gap, signup: true })).toBe(92);
  });
  it('Password → the checklist (sign-up only) and the submit button', () => {
    expect(nextBlockRoom(fields.password, fields, h, { gap, signup: true })).toBe(90 + 12 + 56 + 12);
    expect(nextBlockRoom(fields.password, fields, h, { gap, signup: false })).toBe(56 + 12);
  });
  it('nothing focused, or a field outside the form → no extra room', () => {
    expect(nextBlockRoom(null, fields, h, { gap, signup: true })).toBe(0);
    expect(nextBlockRoom({}, fields, h, { gap, signup: true })).toBe(0);
  });
});
