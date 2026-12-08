import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { changeLanguage, type Language, SUPPORTED_LANGUAGES } from '@/i18n';
import { MIN_TOUCH_TARGET, radius, spacing, typography, useColors } from '@/theme/tokens';

/** Explicit, persisted interface language setting (independent of geography). */
export function LanguageSelector() {
  const { t, i18n } = useTranslation();
  const colors = useColors();
  const current = i18n.resolvedLanguage as Language;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <MaterialCommunityIcons name="translate" size={18} color={colors.textMuted} />
        <Text nativeID="language-label" style={[styles.label, { color: colors.textMuted }]}>
          {t('settings.language')}
        </Text>
      </View>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabelledBy="language-label"
        accessibilityLabel={t('settings.language')}
        style={styles.options}
      >
        {SUPPORTED_LANGUAGES.map((language) => {
          const selected = language === current;
          return (
            <Pressable
              key={language}
              testID={`language-${language}`}
              accessibilityRole="radio"
              accessibilityLabel={t(`languages.${language}`)}
              accessibilityState={{ selected, checked: selected }}
              accessibilityLanguage={language}
              onPress={() => void changeLanguage(i18n, language)}
              style={({ pressed }) => [
                styles.option,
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
              {selected ? (
                <MaterialCommunityIcons name="check" size={18} color={colors.onPrimary} />
              ) : null}
              <Text
                style={[styles.optionText, { color: selected ? colors.onPrimary : colors.text }]}
              >
                {t(`languages.${language}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  label: typography.caption,
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  option: {
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    borderWidth: 1.5,
    borderRadius: radius.pill,
  },
  optionText: typography.label,
});
