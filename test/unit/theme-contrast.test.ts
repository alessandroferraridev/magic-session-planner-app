import { gradient, useColors, type ColorTokens } from '@/theme/tokens';

/** WCAG 2.x relative luminance and contrast ratio for #RRGGBB colours. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

describe('dark theme contrast (design.md)', () => {
  const colors: ColorTokens = useColors();
  const surfaces = [colors.background, colors.surface, colors.surfaceMuted, colors.hero];

  it.each(['text', 'textMuted', 'primary', 'accent', 'success', 'warning', 'danger'] as const)(
    '%s text meets AA on every surface',
    (token) => {
      for (const surface of surfaces)
        expect(contrast(colors[token], surface)).toBeGreaterThanOrEqual(4.5);
    },
  );

  it('keeps labels readable on fills and soft tones', () => {
    for (const fill of [colors.primarySolid, colors.primaryPressed, gradient.from, gradient.to]) {
      expect(contrast(colors.onPrimary, fill)).toBeGreaterThanOrEqual(4.5);
    }
    const pairs: [string, string][] = [
      [colors.onPrimarySoft, colors.primarySoft],
      [colors.accent, colors.accentSoft],
      [colors.success, colors.successSoft],
      [colors.warning, colors.warningSoft],
      [colors.danger, colors.dangerSoft],
      [colors.textMuted, colors.surfaceMuted],
      [colors.onHeroMuted, colors.hero],
    ];
    for (const [fg, bg] of pairs) expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps outlines visible (3:1 for UI components)', () => {
    for (const surface of [colors.background, colors.surface, colors.surfaceMuted]) {
      expect(contrast(colors.borderStrong, surface)).toBeGreaterThanOrEqual(3);
    }
  });
});
