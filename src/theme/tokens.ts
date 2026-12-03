import { Platform, useColorScheme, type ViewStyle } from 'react-native';

/**
 * Theme tokens. Text/background pairs meet WCAG AA contrast (4.5:1) in both
 * schemes; status is always conveyed by text as well as color. The palette
 * pairs a deep "arcane" violet with a warm gold accent on a softly tinted
 * canvas, so cards read as raised surfaces.
 */
const light = {
  background: '#F5F4FA',
  surface: '#FFFFFF',
  surfaceMuted: '#ECEAF4',
  border: '#D9D6E5',
  borderStrong: '#857E9B',
  text: '#17141F',
  textMuted: '#4F4A5E',
  primary: '#4B2BB3',
  primaryPressed: '#3B2091',
  primarySoft: '#E9E4FB',
  onPrimary: '#FFFFFF',
  onPrimarySoft: '#2F1A7A',
  accent: '#8A5A00',
  accentSoft: '#FBEFD5',
  hero: '#2A1868',
  onHero: '#FFFFFF',
  onHeroMuted: '#D9D2F7',
  success: '#1B6B2F',
  successSoft: '#DDF2E2',
  danger: '#A8221A',
  dangerSoft: '#FBE3E1',
  warning: '#7A4A00',
  warningSoft: '#FBEFD5',
  shadow: '#1B1033',
};

export type ColorTokens = typeof light;

const dark: ColorTokens = {
  background: '#0F0D16',
  surface: '#1A1724',
  surfaceMuted: '#24202F',
  border: '#332E42',
  borderStrong: '#7D7596',
  text: '#F2F0F8',
  textMuted: '#BBB5CC',
  primary: '#B7A4FF',
  primaryPressed: '#9F88FF',
  primarySoft: '#2C2447',
  onPrimary: '#1A0F45',
  onPrimarySoft: '#DCD3FF',
  accent: '#F2C46B',
  accentSoft: '#3A2E14',
  hero: '#2A1E52',
  onHero: '#FFFFFF',
  onHeroMuted: '#CFC6F2',
  success: '#7DD892',
  successSoft: '#173523',
  danger: '#FF9C94',
  dangerSoft: '#3D1A18',
  warning: '#F5C46B',
  warningSoft: '#3A2E14',
  shadow: '#000000',
};

/** 4/8-point grid: related items sit closer than unrelated groups. */
export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32, xxl: 48 } as const;
export const radius = { sm: 8, md: 16, lg: 24, pill: 999 } as const;
/**
 * Type scale: four sizes (28, 20, 16, 13) and two weights (400, 700), the
 * system font. Hierarchy comes from size, weight and the muted text color.
 */
export const typography = {
  display: { fontSize: 28, fontWeight: '700' as const, letterSpacing: -0.4, lineHeight: 34 },
  title: { fontSize: 28, fontWeight: '700' as const, letterSpacing: -0.4, lineHeight: 34 },
  heading: { fontSize: 20, fontWeight: '700' as const, lineHeight: 26 },
  body: { fontSize: 16, fontWeight: '400' as const, lineHeight: 24 },
  label: { fontSize: 16, fontWeight: '700' as const, lineHeight: 22 },
  caption: { fontSize: 13, fontWeight: '400' as const, lineHeight: 18 },
  overline: {
    fontSize: 13,
    fontWeight: '700' as const,
    letterSpacing: 1,
    textTransform: 'uppercase' as const,
  },
};
/** Minimum touch target (Android 48dp, above iOS 44pt). */
export const MIN_TOUCH_TARGET = 48;

/** Soft raised-surface shadow (iOS shadow, Android elevation). */
export function elevation(colors: ColorTokens, level: 1 | 2 = 1): ViewStyle {
  return Platform.select<ViewStyle>({
    ios: {
      shadowColor: colors.shadow,
      shadowOffset: { width: 0, height: level * 2 },
      shadowOpacity: 0.08 * level,
      shadowRadius: 6 * level,
    },
    default: { elevation: level * 2 },
  });
}

export function useColors(): ColorTokens {
  return useColorScheme() === 'dark' ? dark : light;
}
