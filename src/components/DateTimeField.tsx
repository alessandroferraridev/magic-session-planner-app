import { MaterialCommunityIcons } from '@expo/vector-icons';
import DateTimePicker, {
  DateTimePickerAndroid,
  type DateTimePickerEvent,
} from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/Button';
import { MIN_TOUCH_TARGET, radius, spacing, typography, useColors } from '@/theme/tokens';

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

/**
 * Native date or time selection instead of typed text. The field shows the
 * localized value; Android opens the system dialog, iOS shows the inline
 * picker until "Done". Values are wall-clock strings: the venue timezone is
 * applied when the game is created.
 */
export function DateTimeField({
  mode,
  label,
  value,
  onChange,
  minimumDate,
  testID,
}: {
  mode: 'date' | 'time';
  label: string;
  value: string;
  onChange: (value: string) => void;
  minimumDate?: Date;
  testID?: string;
}) {
  const { t, i18n } = useTranslation();
  const colors = useColors();
  const [open, setOpen] = useState(false);
  const current = toPickerDate(mode, value);
  const shown = new Intl.DateTimeFormat(i18n.resolvedLanguage ?? 'en', {
    ...(mode === 'date'
      ? { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }
      : { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
  }).format(current);
  const picked = (event: DateTimePickerEvent, date?: Date) => {
    if (event.type === 'set' && date) onChange(fromPickerDate(mode, date));
  };
  const press = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: current,
        mode,
        is24Hour: true,
        minimumDate,
        onChange: picked,
      });
    } else {
      setOpen((o) => !o);
    }
  };
  return (
    <View style={styles.field}>
      <Text style={[typography.label, { color: colors.text }]}>{label}</Text>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${shown}`}
        accessibilityHint={t('picker.hint')}
        accessibilityState={{ expanded: Platform.OS === 'android' ? undefined : open }}
        onPress={press}
        style={({ pressed }) => [
          styles.box,
          {
            backgroundColor: pressed ? colors.surfaceMuted : colors.surface,
            borderColor: open ? colors.primary : colors.borderStrong,
          },
        ]}
      >
        <MaterialCommunityIcons
          name={mode === 'date' ? 'calendar-month-outline' : 'clock-outline'}
          size={20}
          color={colors.primary}
        />
        <Text style={[typography.body, styles.flex, { color: colors.text }]}>{shown}</Text>
        <MaterialCommunityIcons name="chevron-down" size={20} color={colors.textMuted} />
      </Pressable>
      {open ? (
        <View testID={testID ? `${testID}-picker` : undefined} style={styles.inline}>
          <DateTimePicker
            value={current}
            mode={mode}
            display={mode === 'date' ? 'inline' : 'spinner'}
            is24Hour
            minimumDate={minimumDate}
            onChange={picked}
          />
          <Button
            variant="secondary"
            icon="check"
            label={t('picker.done')}
            onPress={() => setOpen(false)}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.sm },
  flex: { flex: 1 },
  box: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderRadius: radius.md,
  },
  inline: { gap: spacing.sm },
});
