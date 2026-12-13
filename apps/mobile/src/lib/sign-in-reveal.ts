/**
 * The sign-in form's "next block" room for the iOS reveal (UX round 3,
 * P-MOB-A39): the focused field AND what follows it must sit above the
 * keyboard. With only the focused field revealed, Email's lower edge met the
 * keyboard and Password was wholly under it.
 *
 * Name fields → the Email field; Email → the Password field; Password → the
 * sign-up checklist (sign-up only) and the submit button. Heights are the
 * blocks' laid-out heights; `gap` is the form's spacing between blocks.
 */
export type SignInBlocks = { email: number; password: number; checklist: number; submit: number };
export type SignInFields = { firstName: unknown; lastName: unknown; email: unknown; password: unknown };

export function nextBlockRoom(
  focused: unknown,
  fields: SignInFields,
  h: SignInBlocks,
  o: { gap: number; signup: boolean },
): number {
  if (focused == null) return 0;
  if (focused === fields.firstName || focused === fields.lastName) return h.email + o.gap;
  if (focused === fields.email) return h.password + o.gap;
  if (focused === fields.password) {
    return (o.signup && h.checklist > 0 ? h.checklist + o.gap : 0) + h.submit + o.gap;
  }
  return 0;
}
