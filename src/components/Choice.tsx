import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MIN_TOUCH_TARGET, radius, spacing, typography, useColors } from '@/theme/tokens';

/** Accessible single choice: a labelled radio group of chips. */
export function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
  testID,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  testID?: string;
}) {
  const colors = useColors();
  return (
    <View style={styles.group} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
      <View style={styles.row}>
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <Pressable
              key={option.value}
              testID={testID ? `${testID}-${option.value}` : undefined}
              accessibilityRole="radio"
              accessibilityLabel={option.label}
              accessibilityState={{ selected }}
              onPress={() => onChange(option.value)}
              style={[
                styles.chip,
                {
                  borderColor: colors.primary,
                  backgroundColor: selected ? colors.primary : 'transparent',
                },
              ]}
            >
              <Text
                style={[styles.chipText, { color: selected ? colors.onPrimary : colors.primary }]}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Accessible integer stepper with explicit bounds. */
export function Stepper({
  label,
  value,
  min,
  max,
  onChange,
  testID,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  testID?: string;
}) {
  const colors = useColors();
  const button = (delta: number, symbol: string, id: string) => {
    const next = value + delta;
    const disabled = next < min || next > max;
    return (
      <Pressable
        testID={testID ? `${testID}-${id}` : undefined}
        accessibilityRole="button"
        accessibilityLabel={`${label} ${symbol}`}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={() => onChange(next)}
        style={[styles.step, { borderColor: colors.primary, opacity: disabled ? 0.4 : 1 }]}
      >
        <Text style={[styles.chipText, { color: colors.primary }]}>{symbol}</Text>
      </Pressable>
    );
  };
  return (
    <View
      style={styles.stepRow}
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ min, max, now: value }}
    >
      {button(-1, '−', 'decrease')}
      <Text
        testID={testID ? `${testID}-value` : undefined}
        style={[styles.stepLabel, { color: colors.text }]}
      >
        {label}
      </Text>
      {button(1, '+', 'increase')}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.xs },
  label: typography.body,
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: spacing.md,
    borderWidth: 2,
    borderRadius: radius.md,
    justifyContent: 'center',
  },
  chipText: { ...typography.body, fontWeight: '600' },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  step: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    borderWidth: 2,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepLabel: { ...typography.body, flex: 1 },
});
