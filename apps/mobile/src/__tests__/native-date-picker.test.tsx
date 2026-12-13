/**
 * `NativeDateField` — the system date/time control with a JS fallback.
 *
 * Pinned without a device: the clamp that holds time-of-day bounds Android's
 * day-only calendar cannot; the chip label per mode; that a binary WITHOUT the
 * module renders the caller's fallback (an OTA reaching an older binary must
 * keep its steppers); and that the Android chip opens the picker and reports
 * the clamped pick — or nothing, when dismissed.
 */
let mockProfile: Record<string, unknown> | null = null;
jest.mock('@/lib/auth', () => ({
  useAuth: () => ({ user: { uid: 'u1' }, profile: mockProfile }),
}));

const mockShow = jest.fn();
jest.mock('../../modules/native-date-picker', () => {
  // State lives in the factory: the component reads the bridge at import time,
  // before any top-level `const` in this file has initialised.
  const state = { view: null as unknown, canShow: false };
  return {
    __state: state,
    get NativeDatePickerView() {
      return state.view;
    },
    get canShowNativeDatePicker() {
      return state.canShow;
    },
    isNativeDatePickerAvailable: false,
    showNativeDatePicker: (...a: unknown[]) => mockShow(...a),
  };
});

import { Text } from 'react-native';
import { act, fireEvent, renderWithProviders as render } from '@/test-utils';
import { NativeDateField, clampDate, dateFieldLabel, drawsOwnPillLabel, pickerLocaleTag, pillDateLabel } from '@/components/NativeDatePicker';

const bridge = jest.requireMock('../../modules/native-date-picker').__state as { view: unknown; canShow: boolean };

const AT = new Date(2026, 9, 4, 13, 5);

beforeEach(() => {
  jest.clearAllMocks();
  bridge.view = null;
  bridge.canShow = false;
  mockProfile = null;
});

describe('clampDate', () => {
  it('holds a value inside the bounds and returns the same object when inside', () => {
    const min = new Date(2026, 9, 4, 12, 0);
    const max = new Date(2026, 9, 4, 14, 0);
    expect(clampDate(AT, min, max)).toBe(AT);
    expect(clampDate(new Date(2026, 9, 4, 9, 0), min, max).getTime()).toBe(min.getTime());
    expect(clampDate(new Date(2026, 9, 5, 9, 0), min, max).getTime()).toBe(max.getTime());
    expect(clampDate(AT, null, undefined)).toBe(AT);
  });
});

describe('dateFieldLabel', () => {
  it('shows the day, the time, or both', () => {
    expect(dateFieldLabel(AT, 'time', 'en')).toMatch(/1:05/);
    expect(dateFieldLabel(AT, 'date', 'en')).toMatch(/Oct/);
    const both = dateFieldLabel(AT, 'dateAndTime', 'en');
    expect(both).toMatch(/Oct/);
    expect(both).toMatch(/1:05/);
  });
});

describe('pickerLocaleTag (S25 ES-7)', () => {
  it('draws the es-PR pill in es-US, whose medium date is worded, not "11/30/2026"', () => {
    expect(pickerLocaleTag('es-PR')).toBe('es-US');
    expect(pickerLocaleTag('es-PR', 'time')).toBe('es-US');
    expect(pickerLocaleTag('es-PR', 'dateAndTime')).toBe('es-US');
  });

  it('draws a date-only es-PR pill day-first and lowercase, "13 dic 2026" (UX r3 ignia-s-weight-W-STYLE-1)', () => {
    expect(pickerLocaleTag('es-PR', 'date')).toBe('es-ES');
  });

  it('passes every other locale through', () => {
    expect(pickerLocaleTag('en')).not.toBe('es-US');
    expect(pickerLocaleTag('pt-BR')).toMatch(/^pt/);
  });
});

describe('the drawn pt-BR date pill (UX r5 ignia-s-weight-W-STYLE-2)', () => {
  it('only a date-only pt-BR pill is drawn by the app', () => {
    expect(drawsOwnPillLabel('pt-BR', 'date')).toBe(true);
    expect(drawsOwnPillLabel('pt-BR', 'time')).toBe(false);
    expect(drawsOwnPillLabel('pt-BR', 'dateAndTime')).toBe(false);
    expect(drawsOwnPillLabel('en', 'date')).toBe(false);
    expect(drawsOwnPillLabel('es-PR', 'date')).toBe(false);
  });

  it('reads worded, like Today: "13 de dez. de 2026", never "13/12/2026"', () => {
    const label = pillDateLabel(new Date(2026, 11, 13), 'pt-BR');
    expect(label).toMatch(/^13 de dez\.? de 2026$/);
    expect(label).not.toMatch(/\//);
  });

  it('iOS pt-BR: our label under a near-transparent picker stretched over it, still the a11y element', async () => {
    mockProfile = { preferredLocale: 'pt-BR' };
    const { View, StyleSheet } = require('react-native');
    const Fake = jest.fn((props: Record<string, unknown>) => <View testID="native-picker" {...props} />);
    bridge.view = Fake;
    const onChange = jest.fn();
    const ui = await render(
      <NativeDateField mode="date" value={new Date(2026, 11, 13)} onChange={onChange} accessibilityLabel="Data" testID="field" />,
    );
    const label = ui.getByTestId('field-label', { includeHiddenElements: true });
    expect(label).toHaveTextContent(/13 de dez\.? de 2026/);
    expect(label.props.accessibilityElementsHidden).toBe(true);
    expect(label.props.pointerEvents).toBe('none');
    const picker = ui.getByTestId('native-picker');
    // Measured: the picker 100×30, our pill 160×36 → stretched to cover it.
    await act(async () => {
      label.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 160, height: 36 } } });
      picker.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 100, height: 30 } } });
    });
    const style = StyleSheet.flatten(ui.getByTestId('native-picker').props.style);
    expect(style.opacity).toBeGreaterThanOrEqual(0.011);
    expect(style.opacity).toBeLessThan(0.05);
    expect(style.transform).toEqual([{ scaleX: 1.6 }, { scaleY: 1.2 }]);
    const props = Fake.mock.calls[Fake.mock.calls.length - 1][0] as Record<string, any>;
    expect(props.pickerAccessibilityLabel).toBe('Data');
    await act(async () => {
      props.onChange({ nativeEvent: { timestamp: new Date(2026, 11, 1).getTime() } });
    });
    expect((onChange.mock.calls[0][0] as Date).getDate()).toBe(1);
  });

  it('iOS en: the system pill as before, no drawn label', async () => {
    const { View } = require('react-native');
    bridge.view = jest.fn((props: Record<string, unknown>) => <View testID="native-picker" {...props} />);
    const ui = await render(
      <NativeDateField mode="date" value={new Date(2026, 11, 13)} onChange={jest.fn()} accessibilityLabel="Date" testID="field" />,
    );
    expect(ui.queryByTestId('field-label')).toBeNull();
    expect(ui.getByTestId('native-picker')).toBeTruthy();
  });
});

describe('NativeDateField', () => {
  it('renders the fallback when the binary has no native picker', async () => {
    const onChange = jest.fn();
    const view = await render(
      <NativeDateField
        mode="time"
        value={AT}
        onChange={onChange}
        accessibilityLabel="Meal time"
        testID="field"
        fallback={<Text>steppers</Text>}
      />,
    );
    expect(view.getByText('steppers')).toBeTruthy();
    expect(view.queryByTestId('field')).toBeNull();
  });

  it('Android: the chip opens the picker and reports the pick, clamped', async () => {
    bridge.canShow = true;
    const max = new Date(2026, 9, 4, 14, 0);
    mockShow.mockResolvedValue(new Date(2026, 9, 4, 18, 30).getTime());
    const onChange = jest.fn();
    const view = await render(
      <NativeDateField
        mode="time"
        value={AT}
        onChange={onChange}
        maximumDate={max}
        accessibilityLabel="Meal time"
        testID="field"
        fallback={<Text>steppers</Text>}
      />,
    );
    expect(view.queryByText('steppers')).toBeNull();
    await act(async () => {
      fireEvent.press(view.getByTestId('field'));
    });
    expect(mockShow).toHaveBeenCalledWith(
      expect.objectContaining({ mode: 'time', value: AT.getTime(), max: max.getTime(), min: null }),
    );
    expect(onChange).toHaveBeenCalledTimes(1);
    expect((onChange.mock.calls[0][0] as Date).getTime()).toBe(max.getTime());
  });

  it('Android: a dismissed picker changes nothing', async () => {
    bridge.canShow = true;
    mockShow.mockResolvedValue(null);
    const onChange = jest.fn();
    const view = await render(
      <NativeDateField mode="date" value={AT} onChange={onChange} accessibilityLabel="Day" testID="field" />,
    );
    await act(async () => {
      fireEvent.press(view.getByTestId('field'));
    });
    expect(mockShow).toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('iOS: renders the native view with epoch-ms props and reports its changes', async () => {
    const { View } = require('react-native');
    const Fake = jest.fn((props: Record<string, unknown>) => <View testID="native-picker" {...props} />);
    bridge.view = Fake;
    const onChange = jest.fn();
    const min = new Date(2026, 9, 1);
    const view = await render(
      <NativeDateField
        mode="dateAndTime"
        value={AT}
        onChange={onChange}
        minimumDate={min}
        accessibilityLabel="Fast started"
        testID="field"
      />,
    );
    const props = Fake.mock.calls[Fake.mock.calls.length - 1][0] as Record<string, any>;
    expect(props.value).toBe(AT.getTime());
    expect(props.minimumDate).toBe(min.getTime());
    expect(props.maximumDate).toBeNull();
    expect(props.mode).toBe('dateAndTime');
    expect(props.pickerAccessibilityLabel).toBe('Fast started');
    expect(props.pickerTestID).toBe('field');
    expect(typeof props.locale).toBe('string');
    const picked = new Date(2026, 8, 20, 8, 0).getTime();
    await act(async () => {
      props.onChange({ nativeEvent: { timestamp: picked } });
    });
    // Below the minimum → clamped up to it.
    expect((onChange.mock.calls[0][0] as Date).getTime()).toBe(min.getTime());
    expect(view.getByTestId('native-picker')).toBeTruthy();
  });
});
