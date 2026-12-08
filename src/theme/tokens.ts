import { Platform, type ViewStyle } from 'react-native';

/**
 * Theme tokens (docs: design.md). Dark first: a "night sky" indigo canvas,
 * solid card surfaces (no blur on Android) and an electric violet/blue accent.
 * Text/background pairs meet WCAG AA (4.5:1) on every surface, including the
 * raised and tinted ones; status is always conveyed by text as well as colour.
 * Glow and the solid violet mark state only: the selected item, the primary
 * action and live status.
 */
const dark = {
  /** bg.base: the 60%. */
  background: '#0B0A1A',
  /** surface.card ≈ rgba(255,255,255,0.06) on the base, kept solid. */
  surface: '#17162A',
  /** surface.raised ≈ rgba(255,255,255,0.10): pressed state, nested controls. */
  surfaceMuted: '#211F36',
  border: 'rgba(255,255,255,0.10)',
  /** Top edge of a selected card or tile. */
  borderHighlight: 'rgba(196,181,253,0.35)',
  /** Outlines that must stay visible (3:1 for UI parts). */
  borderStrong: '#6E6893',
  text: '#F4F2FF',
  textMuted: '#A9A4C7',
  /** Accent text, icons and focus (violet-400: 5.8:1 or more on every surface). */
  primary: '#A78BFA',
  /** accent.violet.solid: primary buttons, selected chip/tab fills. */
  primarySolid: '#7C3AED',
  primaryPressed: '#6D28D9',
  primarySoft: '#251A47',
  /** Label on primarySolid (5.7:1). */
  onPrimary: '#FFFFFF',
  onPrimarySoft: '#DDD6FE',
  /** accent.blue, lightened for text use (6:1 or more). */
  accent: '#7C9CFF',
  accentSoft: '#18214A',
  hero: '#1D1446',
  onHero: '#FFFFFF',
  onHeroMuted: '#CFC6F2',
  success: '#34D399',
  successSoft: '#0F2E25',
  danger: '#F87171',
  dangerSoft: '#3A1518',
  warning: '#FBBF24',
  warningSoft: '#33270A',
  shadow: '#000000',
  /** glow.violet: outer glow of the single active element. */
  glow: 'rgba(139,92,246,0.45)',
  /** bg.glow: soft light behind the hero, never behind body text. */
  heroGlow: 'rgba(76,29,149,0.35)',
};

export type ColorTokens = typeof dark;

/**
 * accent.gradient (135°). The blue end is darkened from #4F7BFF so a white
 * label keeps 5.4:1 at both ends.
 */
export const gradient = { from: '#7C3AED', to: '#4A5BE0' } as const;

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
      shadowOpacity: 0.25 * level,
      shadowRadius: 6 * level,
    },
    default: { elevation: level * 2 },
  });
}

/** Soft violet outer glow: only for the one active element of a group. */
export function glow(colors: ColorTokens): ViewStyle {
  return { boxShadow: `0 0 20px 0 ${colors.glow}` };
}

/**
 * Background with the accent gradient, falling back to the solid violet where
 * gradients are not drawn. Native uses React Native's gradient support; the
 * web passes the CSS property through.
 */
export function gradientFill(colors: ColorTokens): ViewStyle {
  const image = `linear-gradient(135deg, ${gradient.from}, ${gradient.to})`;
  return Platform.select<ViewStyle>({
    web: { backgroundColor: colors.primarySolid, backgroundImage: image } as ViewStyle,
    default: { backgroundColor: colors.primarySolid, experimental_backgroundImage: image },
  });
}

/**
 * The app is dark only for now (design.md); the hook keeps screens reading
 * tokens so a light set can be added later without touching them.
 */
export function useColors(): ColorTokens {
  return dark;
}
