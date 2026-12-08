import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MIN_TOUCH_TARGET, radius, spacing, typography, useColors } from '@/theme/tokens';

/**
 * Accessible single choice: a labelled radio group of pill chips. `segmented`
 * keeps short options on one row with equal widths (for example a radius).
 */
export function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
  testID,
  segmented = false,
}: {
  label: string;
  segmented?: boolean;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  testID?: string;
}) {
  const colors = useColors();
  return (
    <View style={styles.group} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
      <View style={[styles.row, segmented ? styles.noWrap : null]}>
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
              style={({ pressed }) => [
                styles.chip,
                segmented ? styles.segment : null,
                {
                  borderColor: selected ? colors.primarySolid : colors.borderStrong,
                  backgroundColor: selected
                    ? colors.primarySolid
                    : pressed
                      ? colors.surfaceMuted
                      : colors.surface,
                },
              ]}
            >
              {selected && !segmented ? (
                <MaterialCommunityIcons name="check" size={18} color={colors.onPrimary} />
              ) : null}
              <Text
                // Segments share one row: never wrap, shrink a little on narrow screens.
                numberOfLines={segmented ? 1 : undefined}
                adjustsFontSizeToFit={segmented}
                minimumFontScale={0.8}
                style={[styles.chipText, { color: selected ? colors.onPrimary : colors.text }]}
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
        style={({ pressed }) => [
          styles.step,
          {
            backgroundColor: pressed ? colors.border : colors.primarySoft,
            opacity: disabled ? 0.4 : 1,
          },
        ]}
      >
        <MaterialCommunityIcons
          name={delta < 0 ? 'minus' : 'plus'}
          size={22}
          color={colors.onPrimarySoft}
        />
      </Pressable>
    );
  };
  return (
    <View
      style={[styles.stepRow, { backgroundColor: colors.surface, borderColor: colors.border }]}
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
  group: { gap: spacing.sm },
  label: typography.label,
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: spacing.md,
    borderWidth: 1.5,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  noWrap: { flexWrap: 'nowrap', gap: spacing.xs },
  segment: { flex: 1, justifyContent: 'center', paddingHorizontal: spacing.xs },
  chipText: typography.label,
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.xs,
    borderWidth: 1,
    borderRadius: radius.pill,
  },
  step: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepLabel: { ...typography.label, flex: 1, textAlign: 'center' },
});
