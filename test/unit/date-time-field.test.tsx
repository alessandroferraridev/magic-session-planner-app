import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { act, render, screen, userEvent } from '@testing-library/react-native';
import { useState } from 'react';
import { Platform } from 'react-native';
import { DateTimeField, fromPickerDate, toPickerDate } from '@/components/DateTimeField';
import { createI18n } from '@/i18n';
import { Providers } from '@/providers/AppProviders';
import { createQueryClient } from '@/query/query-client';

function Harness({ mode, initial }: { mode: 'date' | 'time'; initial: string }) {
  const [value, setValue] = useState(initial);
  return (
    <DateTimeField
      mode={mode}
      label={mode === 'date' ? 'Date' : 'Start time'}
      value={value}
      onChange={setValue}
    />
  );
}

function renderField(mode: 'date' | 'time', initial: string) {
  return render(
    <Providers queryClient={createQueryClient()} i18n={createI18n('en')}>
      <Harness mode={mode} initial={initial} />
    </Providers>,
  );
}

/** The inline picker mock keeps its props: call its onChange like iOS would. */
async function pick(type: 'set' | 'dismissed', date: Date) {
  const picker = screen.getByTestId('native-datetime-picker');
  await act(async () => picker.props.onChange({ type }, date));
}

describe('picker conversions', () => {
  it('round-trips wall-clock dates and times', () => {
    expect(fromPickerDate('date', toPickerDate('date', '2026-12-24'))).toBe('2026-12-24');
    expect(fromPickerDate('time', toPickerDate('time', '07:05'))).toBe('07:05');
    expect(toPickerDate('date', '2026-12-24').getHours()).toBe(12);
  });
});

describe('DateTimeField', () => {
  it('shows the localized value and the inline picker on iOS until Done', async () => {
    await renderField('time', '20:00');
    const user = userEvent.setup();
    const field = screen.getByRole('button', { name: 'Start time: 20:00' });
    await user.press(field);
    await pick('dismissed', new Date(2026, 0, 1, 9, 30));
    expect(screen.getByRole('button', { name: 'Start time: 20:00' })).toBeOnTheScreen();
    await pick('set', new Date(2026, 0, 1, 9, 30));
    expect(screen.getByRole('button', { name: 'Start time: 09:30' })).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByTestId('native-datetime-picker')).toBeNull();
  });

  it('opens the system dialog on Android', async () => {
    const os = jest.replaceProperty(Platform, 'OS', 'android');
    const open = DateTimePickerAndroid.open as jest.Mock;
    open.mockClear();
    await renderField('date', '2026-12-24');
    await userEvent.setup().press(screen.getByRole('button', { name: /^Date: / }));
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ mode: 'date', is24Hour: true }));
    const { onChange } = open.mock.calls[0][0] as {
      onChange: (e: { type: string }, d?: Date) => void;
    };
    expect(screen.queryByTestId('native-datetime-picker')).toBeNull();
    await act(async () => onChange({ type: 'set' }, new Date(2027, 0, 2, 12)));
    expect(screen.getByRole('button', { name: /^Date: .*2027/ })).toBeOnTheScreen();
    os.restore();
  });
});
