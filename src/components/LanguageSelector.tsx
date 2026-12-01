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
      <Text nativeID="language-label" style={[styles.label, { color: colors.textMuted }]}>
        {t('settings.language')}
      </Text>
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
              accessibilityState={{ selected, checked: selected }}
              accessibilityLanguage={language}
              onPress={() => void changeLanguage(i18n, language)}
              style={[
                styles.option,
                {
                  borderColor: selected ? colors.primary : colors.border,
                  backgroundColor: selected ? colors.surface : 'transparent',
                },
              ]}
            >
              <Text
                style={[
                  styles.optionText,
                  { color: colors.text, fontWeight: selected ? '700' : '400' },
                ]}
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
  label: typography.caption,
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  option: {
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
    borderWidth: 2,
    borderRadius: radius.sm,
  },
  optionText: typography.body,
});
