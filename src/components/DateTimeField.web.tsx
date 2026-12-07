import { createElement, useId } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MIN_TOUCH_TARGET, radius, spacing, typography, useColors } from '@/theme/tokens';
import { type DateTimeFieldProps, fromPickerDate } from './date-time-values';

export { fromPickerDate, toPickerDate } from './date-time-values';

/**
 * Web build (web.md): the browser's native date or time input. Values stay
 * wall-clock strings (YYYY-MM-DD / HH:MM); the venue timezone is applied
 * when the game is created, as on Android/iOS.
 */
export function DateTimeField({
  mode,
  label,
  value,
  onChange,
  minimumDate,
  testID,
}: DateTimeFieldProps) {
  const colors = useColors();
  const id = useId();
  return (
    <View style={styles.field}>
      {createElement(
        'label',
        { htmlFor: id },
        <Text style={[typography.label, { color: colors.text }]}>{label}</Text>,
      )}
      {createElement('input', {
        id,
        type: mode,
        value,
        required: true,
        min: mode === 'date' && minimumDate ? fromPickerDate('date', minimumDate) : undefined,
        'data-testid': testID,
        onChange: (event: { target: { value: string } }) => {
          if (event.target.value) onChange(event.target.value);
        },
        style: {
          minHeight: MIN_TOUCH_TARGET,
          boxSizing: 'border-box',
          width: '100%',
          padding: `0 ${spacing.md}px`,
          borderRadius: radius.md,
          border: `1px solid ${colors.borderStrong}`,
          backgroundColor: colors.surface,
          color: colors.text,
          colorScheme: 'light dark',
          fontFamily: 'inherit',
          fontSize: typography.body.fontSize,
        },
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.sm },
});
