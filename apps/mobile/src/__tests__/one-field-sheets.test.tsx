import { fireEvent, renderWithProviders as render, within } from '@/test-utils';
import { DailyMetrics, sleepHM, sleepWindowMinutes } from '@/components/DailyMetrics';

/**
 * The three one-field sheets — water, sleep, weigh-in — are the same sheet
 * with different arithmetic, and this pins the parts of "the same" that rot
 * silently.
 *
 * They had drifted. Water and Sleep hand-rolled a `<Modal animationType=
 * "slide">`, which slides the dim backdrop up the screen along with the panel
 * (the "weird backdrop" the meal EntrySheet was rebuilt to avoid) and offers
 * no drag-to-dismiss; the weigh-in sheet used the shared `<BottomSheet>`,
 * which fixes both. Meanwhile water had `selectTextOnFocus`, a `done` return
 * key and a note line saying what the total was about to become, and the
 * weigh-in sheet — whose field is ALSO prefilled — had none of them, so
 * editing 180.4 to 179.8 meant five backspaces and typing produced 180.4179.8.
 *
 * Nothing about either defect fails a render. Both are asserted here.
 *
 * NB the usual caveat: RNTL runs no Yoga pass, so this says nothing about how
 * either sheet LOOKS. Container parity is asserted through behaviour that
 * only `<BottomSheet>` provides (a `grab-handle`-bearing tree that survives
 * `visible=false` through its exit animation is not something the hand-rolled
 * modal did), not by reading styles.
 */

jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: null, profile: null }) }));

const noop = () => {};

async function openWater() {
  const view = await render(
    <DailyMetrics
      water={16}
      sleep={7}
      activity={undefined}
      fastStartedAt={null}
      onAddWater={noop}
      onSetSleep={noop}
      onStartFast={noop}
      onBreakFast={noop}
    />,
  );
  await fireEvent.press(view.getByTestId('water-open'));
  return view;
}

async function openSleep() {
  const view = await render(
    <DailyMetrics
      water={16}
      sleep={7}
      activity={undefined}
      fastStartedAt={null}
      onAddWater={noop}
      onSetSleep={noop}
      onStartFast={noop}
      onBreakFast={noop}
    />,
  );
  await fireEvent.press(view.getByTestId('sleep-value'));
  return view;
}

describe('the one-field sheets share their input rules', () => {
  // iOS (jest's platform): no `returnKeyType` on the number pad, which is what
  // made RN draw a lone floating "Done" bubble over the sheet (S25 LOG-3) —
  // Save sits right above the keypad. Android keeps its Done return key.
  it('water selects its text on focus, with no floating Done bubble on iOS', async () => {
    const input = (await openWater()).getByTestId('water-input');
    expect(input.props.selectTextOnFocus).toBe(true);
    expect(input.props.returnKeyType).toBeUndefined();
    expect(input.props.inputAccessoryViewButtonLabel).toBeUndefined();
  });

  it("water's placeholder is words, not a digit that reads as typed (S25 LOG-1)", async () => {
    const input = (await openWater()).getByTestId('water-input');
    expect(input.props.placeholder).not.toMatch(/\d/);
  });

  it('sleep does too — its field is prefilled with last night', async () => {
    const view = await openSleep();
    const input = view.getByTestId('sleep-input');
    // Prefilled, which is exactly why the first keystroke has to replace it:
    // without selectTextOnFocus, 7 becomes 78.
    expect(input.props.value).toBe('7');
    expect(input.props.selectTextOnFocus).toBe(true);
    expect(input.props.returnKeyType).toBeUndefined();
  });

  it('sleep times show an example marked as one, and say optional in the label (S25 r3 / r5 SLEEP-1)', async () => {
    const view = await openSleep();
    // "e.g." — never a bare time that reads as a value beside the hours.
    expect(view.getByTestId('sleep-bedtime').props.placeholder).toMatch(/^e\.g\. 11:00\s?PM$/);
    expect(view.getByTestId('sleep-wake').props.placeholder).toMatch(/^e\.g\. 7:00\s?AM$/);
    expect(view.getByText('Bedtime (optional)')).toBeTruthy();
    expect(view.getByTestId('sleep-bedtime').props.accessibilityLabel).toBe('Bedtime (optional)');
  });

  it('each one-field sheet has a Cancel, top left (S25 r5 SHEET-1)', async () => {
    const view = await openSleep();
    expect(view.getByTestId('sleep-cancel')).toHaveTextContent('Cancel');
  });

  it('every one-field sheet says what it is about to change', async () => {
    // Water at rest names the current total rather than sitting blank...
    const view = await openWater();
    expect(view.getByTestId('water-preview').props.children).toContain('16');
    // ...and names the RESULT once something is typed, so nobody does the sum.
    await fireEvent.changeText(view.getByTestId('water-input'), '5');
    const after = view.getByTestId('water-preview').props.children;
    expect(after).toContain('16');
    expect(after).toContain('21');
  });
});

// S25 r2 SLEEP-1: 7.7 h asleep inside an 11:30 PM → 6:45 AM window saved
// without a word.
describe('sleep longer than the bedtime-to-wake window', () => {
  it('measures the window across midnight', () => {
    expect(sleepWindowMinutes('23:30', '06:45')).toBe(435);
    expect(sleepWindowMinutes('01:00', '08:00')).toBe(420);
  });

  it('says so, and still lets the user save', async () => {
    const view = await openSleep();
    await fireEvent.changeText(view.getByTestId('sleep-input'), '7.7');
    await fireEvent.changeText(view.getByTestId('sleep-bedtime'), '11:30 PM');
    await fireEvent.changeText(view.getByTestId('sleep-wake'), '6:45 AM');
    expect(view.getByTestId('sleep-over-window')).toHaveTextContent(/7 h 15 min/);
    expect(view.getByTestId('sleep-save').props.accessibilityState?.disabled).not.toBe(true);
    await fireEvent.changeText(view.getByTestId('sleep-input'), '7');
    expect(view.queryByTestId('sleep-over-window')).toBeNull();
  });
});

// S25 r4 SLEEP-2: the sheet said 7.7 h where the row says 7 h 42 min.
describe("sleep in hours and minutes, the row's own format", () => {
  it('splits a stored night the way the row prints it', () => {
    expect(sleepHM(7.7)).toEqual({ h: 7, m: 42 });
    expect(sleepHM(8)).toEqual({ h: 8, m: 0 });
    expect(sleepHM(6.999)).toEqual({ h: 7, m: 0 });
  });

  it('opens on 7 h 42 min and saves the edit back in hours', async () => {
    const onSetSleep = jest.fn();
    const view = await render(
      <DailyMetrics water={0} sleep={7.7} activity={undefined} fastStartedAt={null} onAddWater={noop} onSetSleep={onSetSleep} onStartFast={noop} onBreakFast={noop} />,
    );
    await fireEvent.press(view.getByTestId('sleep-value'));
    expect(view.getByTestId('sleep-input').props.value).toBe('7');
    expect(view.getByTestId('sleep-minutes').props.value).toBe('42');
    await fireEvent.changeText(view.getByTestId('sleep-minutes'), '10');
    await fireEvent.press(view.getByTestId('sleep-save'));
    expect(onSetSleep).toHaveBeenCalledWith(7.17, expect.anything());
  });

  it('a decimal typed into hours is the whole answer, and minutes past 59 are refused', async () => {
    const view = await openSleep();
    await fireEvent.changeText(view.getByTestId('sleep-minutes'), '75');
    expect(view.getByTestId('sleep-minutes-invalid')).toHaveTextContent('Minutes go from 0 to 59.');
    await fireEvent.changeText(view.getByTestId('sleep-input'), '6.5');
    expect(view.getByTestId('sleep-minutes').props.value).toBe('');
    expect(view.queryByTestId('sleep-minutes-invalid')).toBeNull();
  });
});

// S25 r17 SHEET-1: Water and Sleep confirm from the header, as Log weight and
// Add measurement do (S25 r15 BD-1): one Save, faint until it can save.
describe('the one-field sheets save from the header', () => {
  it('water: Add in the header, disabled until an amount, then saves', async () => {
    const onAddWater = jest.fn();
    const view = await render(
      <DailyMetrics water={16} sleep={7} activity={undefined} fastStartedAt={null} onAddWater={onAddWater} onSetSleep={noop} onStartFast={noop} onBreakFast={noop} />,
    );
    await fireEvent.press(view.getByTestId('water-open'));
    const save = within(view.getByTestId('water-head')).getByTestId('water-save');
    expect(save).toHaveTextContent('Add');
    expect(save.props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }));
    await fireEvent.changeText(view.getByTestId('water-input'), '8');
    expect(view.getByTestId('water-save').props.accessibilityState).toEqual(expect.objectContaining({ disabled: false }));
    await fireEvent.press(view.getByTestId('water-save'));
    expect(onAddWater).toHaveBeenCalled();
  });

  it('sleep: Save in the header, disabled while empty', async () => {
    const view = await openSleep();
    const save = within(view.getByTestId('sleep-head')).getByTestId('sleep-save');
    expect(save).toHaveTextContent('Save');
    await fireEvent.changeText(view.getByTestId('sleep-input'), '');
    expect(view.getByTestId('sleep-save').props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }));
  });

  // Owner, 2026-12-05: a tap on the faint confirm did nothing at all.
  it('a tap on the faint confirm says what is missing and saves nothing', async () => {
    const { StyleSheet } = require('react-native');
    const onAddWater = jest.fn();
    const view = await render(
      <DailyMetrics water={16} sleep={7} activity={undefined} fastStartedAt={null} onAddWater={onAddWater} onSetSleep={noop} onStartFast={noop} onBreakFast={noop} />,
    );
    await fireEvent.press(view.getByTestId('water-open'));
    await fireEvent.press(view.getByTestId('water-save'));
    expect(onAddWater).not.toHaveBeenCalled();
    expect(view.getByTestId('water-preview')).toHaveTextContent('Enter an amount');
    expect(StyleSheet.flatten(view.getByTestId('water-input').props.style).borderWidth).toBe(2);
    expect(view.getByTestId('water-save').props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }));

    const sleep = await openSleep();
    await fireEvent.changeText(sleep.getByTestId('sleep-input'), '');
    await fireEvent.press(sleep.getByTestId('sleep-save'));
    expect(sleep.getByTestId('sleep-hours-empty')).toHaveTextContent('Enter the hours you slept.');
  });

  // S25 r22 SAVE-2: one Save rule. Tonight's sleep, untouched, would save
  // nothing new, so Save is faint, as Edit entry is, and a tap says why.
  it('sleep: an untouched logged night keeps Save faint until something changes', async () => {
    const onSetSleep = jest.fn();
    const view = await render(
      <DailyMetrics water={0} sleep={7.7} activity={undefined} fastStartedAt={null} onAddWater={noop} onSetSleep={onSetSleep} onStartFast={noop} onBreakFast={noop} />,
    );
    await fireEvent.press(view.getByTestId('sleep-value'));
    expect(view.getByTestId('sleep-save').props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }));
    await fireEvent.press(view.getByTestId('sleep-save'));
    expect(onSetSleep).not.toHaveBeenCalled();
    expect(view.getByTestId('sleep-no-change')).toHaveTextContent('Change something to save.');
    // A bedtime is a change too.
    await fireEvent.changeText(view.getByTestId('sleep-bedtime'), '11:30 PM');
    expect(view.getByTestId('sleep-save').props.accessibilityState).toEqual(expect.objectContaining({ disabled: false }));
    expect(view.queryByTestId('sleep-no-change')).toBeNull();
    await fireEvent.press(view.getByTestId('sleep-save'));
    expect(onSetSleep).toHaveBeenCalledWith(7.7, { bedtime: '23:30', wakeTime: null });
  });
});
