import { useColorScheme } from 'react-native';

/**
 * Theme tokens. Text/background pairs meet WCAG AA contrast (4.5:1) in both
 * schemes; status is always conveyed by text as well as color.
 */
const light = {
  background: '#FFFFFF',
  surface: '#F2F3F5',
  border: '#C4C7CE',
  text: '#16181D',
  textMuted: '#4A4F59',
  primary: '#1652B8',
  onPrimary: '#FFFFFF',
  success: '#1B6B2F',
  danger: '#A8221A',
  warning: '#7A4A00',
};

export type ColorTokens = typeof light;

const dark: ColorTokens = {
  background: '#101215',
  surface: '#1C1F24',
  border: '#4A4F59',
  text: '#F1F2F4',
  textMuted: '#B9BDC6',
  primary: '#8AB4FF',
  onPrimary: '#0B1F44',
  success: '#7DD892',
  danger: '#FF9C94',
  warning: '#F5C46B',
};

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 } as const;
export const radius = { sm: 6, md: 12 } as const;
export const typography = {
  title: { fontSize: 28, fontWeight: '700' as const },
  heading: { fontSize: 20, fontWeight: '600' as const },
  body: { fontSize: 16, fontWeight: '400' as const },
  caption: { fontSize: 14, fontWeight: '400' as const },
};
/** Minimum touch target (Android 48dp, above iOS 44pt). */
export const MIN_TOUCH_TARGET = 48;

export function useColors(): ColorTokens {
  return useColorScheme() === 'dark' ? dark : light;
}
