import React from 'react';
import { fireEvent, renderWithProviders as render, waitFor } from '@/test-utils';

/**
 * Manual food entry must be reachable without scrolling and without losing
 * typed text.
 *
 * Both routes here used to be dead ends. "Create custom food" was the last
 * element of the browse list, under Recent + My Foods + Quick add — and the
 * latter two are uncapped, so it sank as the user saved foods. Typing removed
 * it altogether, because the browse list only renders in the search's idle
 * phase, and a miss offered nothing but "try a simpler term". See
 * docs/research/mobile-manual-food-entry.md.
 */

const mockSearchFoods = jest.fn();

// iOS presents this sheet natively, through a route this test does not mount.
jest.mock('@/components/BottomSheet', () => require('./js-sheet').jsSheetModule());
jest.mock('@/lib/foodSearch', () => ({
  searchFoods: (...a: unknown[]) => mockSearchFoods(...a),
  getFoodDetail: jest.fn(),
  sortServings: (s: unknown) => s,
  // FoodSearch warms the bundled on-device index on mount (Tier D). A partial
  // module mock leaves this undefined, which throws inside the effect.
  warmFoodIndex: jest.fn(),
}));

jest.mock('@/lib/haptics', () => ({ tap: jest.fn(), success: jest.fn(), warn: jest.fn(), warning: jest.fn(), selection: jest.fn(), tapThenOutcome: jest.fn(), removed: jest.fn() }));

// I18nProvider reads the profile through auth, which boots the Firebase SDK.
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: null }) }));

jest.mock('@/components/BarcodeScanner', () => ({ BarcodeScanner: () => null }));

import { EntrySheet } from '@/components/EntrySheet';

function setup() {
  return render(
    <EntrySheet visible editing={null} onSave={jest.fn()} onClose={jest.fn()} unitSystem="us" />,
  );
}

beforeEach(() => {
  mockSearchFoods.mockReset().mockResolvedValue([]);
});

it('opens the manual form from the header, with no scrolling and no search', async () => {
  const screen = await setup();

  await fireEvent.press(screen.getByTestId('open-manual'));

  // The manual form's name field is the proof we switched surfaces.
  expect(screen.getByTestId('entry-label')).toBeTruthy();
});

it('offers to create the food when a search finds nothing, keeping what was typed', async () => {
  const screen = await setup();

  await fireEvent.changeText(screen.getByTestId('food-search-input'), "abuela's arroz");

  const create = await waitFor(() => screen.getByTestId('create-from-query'));
  await fireEvent.press(create);

  // The typed query becomes the food's name — retyping it would be pure loss.
  expect(screen.getByTestId('entry-label').props.value).toBe("abuela's arroz");
});

it('keeps Name and Calories IN the scroll, only Save fixed, and brings them back when focused (S25 r7 TL-1)', async () => {
  // Pinned above the scroll from r3 ADD-1 to r6, the fields scrolling under
  // them read as clipped captions three rounds running. They are the form's
  // first row now; a focus scrolled past them brings the whole row back.
  const screen = await setup();
  await fireEvent.press(screen.getByTestId('open-manual'));

  type El = ReturnType<typeof screen.getByTestId>;
  const scrollOf = (el: El) => {
    let p = el.parent;
    while (p && !p.props.onScroll) p = p.parent;
    return p;
  };
  const scroll = screen.getByTestId('entry-form-scroll');
  for (const id of ['entry-label', 'entry-calories', 'entry-protein']) {
    expect(scrollOf(screen.getByTestId(id))).not.toBeNull();
  }

  const { ScrollView } = require('react-native');
  const scrollTo = jest.fn();
  ScrollView.prototype.scrollTo = scrollTo;
  await fireEvent(scroll, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 360, height: 300 } } });
  // Opened from Add food, the blank form holds its top through layout passes
  // (S25 r11 LOG-1: it came up scrolled to the note row).
  expect(scrollTo).toHaveBeenLastCalledWith({ y: 0, animated: false });
  scrollTo.mockClear();
  await fireEvent(screen.getByTestId('entry-fixed-head'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 360, height: 80 } },
  });
  // The first row goes to the top whatever the cached offset says (S25 r12
  // LOG-1: iOS's keyboard scroll can be the event the throttle dropped, so a
  // cached 0 is not proof). At the top already, that is a no-op.
  await fireEvent(screen.getByTestId('entry-label'), 'focus');
  expect(scrollTo.mock.calls.every(([o]) => o.y === 0)).toBe(true);
  // Scrolled past (the system can carry it there as the keyboard comes and
  // goes): focusing Calories puts the row back at the top.
  await fireEvent.scroll(scroll, { nativeEvent: { contentOffset: { y: 120 } } });
  await fireEvent(screen.getByTestId('entry-calories'), 'focus');
  expect(scrollTo).toHaveBeenLastCalledWith({ y: 0, animated: true });
  // A drag hands the scroll back to the user: layout no longer pins the top.
  await fireEvent(scroll, 'scrollBeginDrag');
  await fireEvent(screen.getByTestId('entry-calories'), 'blur');
  scrollTo.mockClear();
  await fireEvent(scroll, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 360, height: 280 } } });
  expect(scrollTo).not.toHaveBeenCalled();
  delete ScrollView.prototype.scrollTo;
});

it('opened from Add food, a scroll nobody dragged goes back to the top (S25 r19 WRITE-2)', async () => {
  // The search keyboard is already up, so no keyboardDidShow re-pins the top;
  // the system's scroll to the newly focused Calories left Name and Calories
  // under the header, only the hint showing.
  const screen = await setup();
  await fireEvent.changeText(screen.getByTestId('food-search-input'), 'soup');
  await fireEvent.press(await waitFor(() => screen.getByTestId('create-from-query')));
  const { ScrollView } = require('react-native');
  const scrollTo = jest.fn();
  ScrollView.prototype.scrollTo = scrollTo;
  const scroll = screen.getByTestId('entry-form-scroll');
  await fireEvent.scroll(scroll, { nativeEvent: { contentOffset: { y: 45 } } });
  expect(scrollTo).toHaveBeenLastCalledWith({ y: 0, animated: false });
  // A drag is the user's: it is left where they put it.
  await fireEvent(scroll, 'scrollBeginDrag');
  scrollTo.mockClear();
  await fireEvent.scroll(scroll, { nativeEvent: { contentOffset: { y: 45 } } });
  expect(scrollTo).not.toHaveBeenCalled();
  delete ScrollView.prototype.scrollTo;
});

it('says "Enter calories to add." in the Calories column, not under Name (S25 r19 WRITE-3)', async () => {
  const screen = await setup();
  await fireEvent.press(screen.getByTestId('open-manual'));
  // Only after a tap on the faint Add (S25 r24 FORM-3).
  expect(screen.queryByTestId('entry-save-hint')).toBeNull();
  await fireEvent.press(screen.getByTestId('entry-save'));
  const hint = screen.getByTestId('entry-save-hint');
  expect(hint).toHaveTextContent('Enter calories to add.');
  // Inside the Calories field's own column: the head row's child that holds
  // the Calories input also holds the hint, and the Name column does not.
  const head = screen.getByTestId('entry-fixed-head');
  const columnOf = (el: ReturnType<typeof screen.getByTestId>) => {
    let p = el;
    while (p.parent && p.parent !== head) p = p.parent;
    return p.parent === head ? p : null;
  };
  expect(columnOf(hint)).not.toBeNull();
  expect(columnOf(hint)).toBe(columnOf(screen.getByTestId('entry-calories')));
  expect(columnOf(hint)).not.toBe(columnOf(screen.getByTestId('entry-label')));
  // A reason about the form, not the field, keeps the full row.
  await fireEvent.changeText(screen.getByTestId('entry-calories'), '0');
  expect(columnOf(screen.getByTestId('entry-save-hint'))).toBeNull();
});

it('calls the name optional only on the blank form (S25 r3 FD-1)', async () => {
  const screen = await setup();
  await fireEvent.press(screen.getByTestId('open-manual'));
  expect(screen.getByText('Name (optional)', { includeHiddenElements: true })).toBeTruthy();
});

// S25 r21 WRITE-5: "Done" on the keyboard bar sat beside the faint header
// "Add"; a first-timer tapped Done and nothing was logged.
it('once the form can log, the keyboard bar says Add and logs (S25 r21 WRITE-5)', async () => {
  const onSave = jest.fn();
  const screen = await render(<EntrySheet visible editing={null} onSave={onSave} onClose={jest.fn()} unitSystem="us" />);
  await fireEvent.press(screen.getByTestId('open-manual'));
  expect(screen.queryByTestId('entry-kb-add-calories')).toBeNull();
  await fireEvent.changeText(screen.getByTestId('entry-calories'), '250');
  const add = screen.getByTestId('entry-kb-add-calories');
  expect(add).toHaveTextContent('Add');
  await fireEvent.press(add);
  expect(onSave).toHaveBeenCalledTimes(1);
});
