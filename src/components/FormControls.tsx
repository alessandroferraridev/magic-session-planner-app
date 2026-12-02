import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { MIN_TOUCH_TARGET, radius, spacing, typography, useColors } from '@/theme/tokens';

export function Checkbox({
  label,
  checked,
  onChange,
  testID,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  testID?: string;
}) {
  const colors = useColors();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked }}
      onPress={() => onChange(!checked)}
      style={({ pressed }) => [styles.checkRow, { opacity: pressed ? 0.7 : 1 }]}
    >
      <View
        style={[
          styles.box,
          {
            borderColor: checked ? colors.primary : colors.borderStrong,
            backgroundColor: checked ? colors.primary : colors.surface,
          },
        ]}
      >
        {checked ? (
          <MaterialCommunityIcons name="check-bold" size={18} color={colors.onPrimary} />
        ) : null}
      </View>
      <Text style={[styles.checkLabel, { color: colors.text }]}>{label}</Text>
    </Pressable>
  );
}

export function TextField({
  label,
  hint,
  value,
  onChangeText,
  error,
  testID,
  maxLength = 80,
  multiline = false,
  autoCapitalize = 'words',
}: {
  label: string;
  hint?: string;
  value: string;
  onChangeText: (value: string) => void;
  error?: string | null;
  testID?: string;
  maxLength?: number;
  multiline?: boolean;
  autoCapitalize?: 'none' | 'sentences' | 'words';
}) {
  const colors = useColors();
  const [focused, setFocused] = useState(false);
  const borderColor = error ? colors.danger : focused ? colors.primary : colors.borderStrong;
  return (
    <View style={styles.field}>
      <Text nativeID={`${testID}-label`} style={[styles.fieldLabel, { color: colors.text }]}>
        {label}
      </Text>
      <TextInput
        testID={testID}
        accessibilityLabel={label}
        accessibilityHint={hint}
        accessibilityLabelledBy={`${testID}-label`}
        value={value}
        onChangeText={onChangeText}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
        maxLength={maxLength}
        multiline={multiline}
        placeholderTextColor={colors.textMuted}
        selectionColor={colors.primary}
        style={[
          styles.input,
          multiline ? styles.multiline : null,
          { color: colors.text, backgroundColor: colors.surface, borderColor },
        ]}
      />
      {hint ? <Text style={[styles.hint, { color: colors.textMuted }]}>{hint}</Text> : null}
      {error ? (
        <Text accessibilityRole="alert" style={[styles.hint, { color: colors.danger }]}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: MIN_TOUCH_TARGET,
  },
  box: {
    width: 28,
    height: 28,
    borderWidth: 2,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkLabel: { ...typography.body, flexShrink: 1 },
  field: { gap: spacing.xs + spacing.xxs },
  fieldLabel: typography.label,
  input: {
    ...typography.body,
    minHeight: 52,
    borderWidth: 1.5,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  multiline: { minHeight: 96, textAlignVertical: 'top', paddingTop: spacing.sm + spacing.xs },
  hint: typography.caption,
});
