import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';
import {
  MIN_TOUCH_TARGET,
  glow,
  gradientFill,
  radius,
  spacing,
  typography,
  useColors,
} from '@/theme/tokens';

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

export interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  icon?: IconName;
  busy?: boolean;
  disabled?: boolean;
  testID?: string;
}

/** Accessible shared button: role, state, 48dp target, press and busy feedback. */
export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  busy = false,
  disabled = false,
  testID,
}: ButtonProps) {
  const colors = useColors();
  const inactive = disabled || busy;
  const palette = {
    primary: {
      background: colors.primarySolid,
      pressed: colors.primaryPressed,
      fg: colors.onPrimary,
    },
    secondary: { background: colors.primarySoft, pressed: colors.border, fg: colors.onPrimarySoft },
    ghost: { background: 'transparent', pressed: colors.surfaceMuted, fg: colors.primary },
    danger: { background: colors.dangerSoft, pressed: colors.border, fg: colors.danger },
  }[variant];

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        variant === 'ghost' ? styles.ghost : null,
        // The primary action carries the accent gradient and the one glow.
        variant === 'primary' && !pressed ? gradientFill(colors) : null,
        variant === 'primary' && !inactive ? glow(colors) : null,
        {
          backgroundColor: pressed ? palette.pressed : palette.background,
          opacity: inactive ? 0.55 : 1,
          transform: [{ scale: pressed ? 0.98 : 1 }],
        },
      ]}
    >
      {busy ? (
        <ActivityIndicator color={palette.fg} />
      ) : icon ? (
        <MaterialCommunityIcons name={icon} size={20} color={palette.fg} />
      ) : null}
      <Text style={[styles.label, { color: palette.fg }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 52,
    minWidth: MIN_TOUCH_TARGET,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  ghost: { minHeight: MIN_TOUCH_TARGET, paddingHorizontal: spacing.md },
  label: { ...typography.label, textAlign: 'center', flexShrink: 1 },
});
