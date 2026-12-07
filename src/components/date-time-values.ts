const pad = (n: number) => String(n).padStart(2, '0');

/** Wall-clock parts as a device-local Date (the picker works in local time). */
export function toPickerDate(mode: 'date' | 'time', value: string): Date {
  const now = new Date();
  if (mode === 'date') {
    const [y, m, d] = value.split('-').map(Number);
    return new Date(y ?? now.getFullYear(), (m ?? 1) - 1, d ?? 1, 12, 0);
  }
  const [h, min] = value.split(':').map(Number);
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), h ?? 20, min ?? 0);
}

/** Back to the form's strings: YYYY-MM-DD or HH:MM. */
export function fromPickerDate(mode: 'date' | 'time', date: Date): string {
  return mode === 'date'
    ? `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
    : `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export interface DateTimeFieldProps {
  mode: 'date' | 'time';
  label: string;
  value: string;
  onChange: (value: string) => void;
  minimumDate?: Date;
  testID?: string;
}
