import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { TFunction } from 'i18next';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type ViewStyle,
} from 'react-native';
import type { FormatDefinition, RulesProfile } from '@/api/hosting-api';
import { TextField } from '@/components/FormControls';
import { Body, Card, EmptyState } from '@/components/ui';
import {
  MIN_TOUCH_TARGET,
  gradientFill,
  radius,
  spacing,
  typography,
  useColors,
  type ColorTokens,
} from '@/theme/tokens';
import { FORMAT_ART, type FormatArt } from './format-art.generated';
import { searchProfiles, type ProfileChoice } from './format-setup';

/**
 * Card-art format picker (docs: design.md, "Format picker with card art").
 * Search across the whole catalogue, or browse one family; each format is a
 * tile with its curated, bundled artwork on top, then the name, a short hint
 * and the artist credit. Formats without art use the violet/blue gradient.
 */
export const FAMILIES = [
  'popular',
  'constructed',
  'commander',
  'limited',
  'cube',
  'multiplayer',
  'community',
  'digital',
  'custom',
] as const;
export type Family = (typeof FAMILIES)[number];

/** Shown first under "Popular", in this order. */
const POPULAR = [
  'commander',
  'standard',
  'booster-draft',
  'modern',
  'pauper',
  'cube-draft',
  'pioneer',
  'sealed-deck',
  'legacy',
  'two-headed-giant',
  'oathbreaker',
  'freeform',
];

/** Soft fade from the art into the card surface; text never sits on the art. */
function fadeStyle(colors: ColorTokens): ViewStyle {
  const image = `linear-gradient(180deg, rgba(23,22,42,0) 0%, ${colors.surface} 100%)`;
  return {
    experimental_backgroundImage: image,
    // The web passes the CSS property through.
    ...({ backgroundImage: image } as ViewStyle),
  };
}

/** The artwork strip (or the gradient for formats without art), hidden from screen readers. */
function ArtStrip({ art, height }: { art: FormatArt | undefined; height: number }) {
  const colors = useColors();
  return (
    <View
      style={[styles.strip, { height }, art ? null : gradientFill(colors)]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {art ? (
        <>
          {/* Explicit size: Android does not clip absolutely positioned children. */}
          <Image source={art.image} style={[styles.art, { height }]} resizeMode="cover" />
          <View style={[styles.fade, fadeStyle(colors)]} />
        </>
      ) : (
        <View style={styles.customIcon}>
          <MaterialCommunityIcons name="cards-playing-outline" size={40} color={colors.onPrimary} />
        </View>
      )}
    </View>
  );
}

export function formatArt(code: string): FormatArt | undefined {
  return FORMAT_ART[code];
}

/** "100 cards · multiplayer": deck size and table shape, when the catalogue states them. */
export function formatHint(profile: RulesProfile, t: TFunction): string {
  const g = profile.guidance;
  const parts: string[] = [];
  if (g.deckSizeExact) parts.push(t('hosting.host.art.cards', { count: g.deckSizeExact }));
  else if (g.mainDeckMin) parts.push(t('hosting.host.art.cardsMin', { count: g.mainDeckMin }));
  const shape = profile.layout.structures[0];
  if (shape) parts.push(t(`hosting.host.art.shape.${shape}`));
  return parts.join(' · ');
}

export function choicesFor(
  formats: FormatDefinition[],
  family: Family,
  query: string,
  language: 'en' | 'it',
): ProfileChoice[] {
  const all = searchProfiles(formats, query, language);
  if (query.trim()) return all.slice(0, 12);
  if (family === 'popular') {
    return POPULAR.flatMap((code) => all.filter((c) => c.definition.code === code));
  }
  return all.filter((c) => c.definition.families.includes(family));
}

export function FormatPicker({
  formats,
  query,
  onQuery,
  onSelect,
}: {
  formats: FormatDefinition[];
  query: string;
  onQuery: (q: string) => void;
  onSelect: (choice: ProfileChoice) => void;
}) {
  const { t, i18n } = useTranslation();
  const colors = useColors();
  const language = i18n.language === 'it' ? 'it' : 'en';
  const [family, setFamily] = useState<Family>('popular');
  const { fontScale } = useWindowDimensions();
  // Large text sizes get one tile per row so names stay readable.
  const columns = fontScale >= 1.3 ? 1 : 2;
  const choices = useMemo(
    () => choicesFor(formats, family, query, language),
    [formats, family, query, language],
  );
  const searching = query.trim().length > 0;

  return (
    <>
      <Card>
        <TextField
          testID="format-search"
          label={t('hosting.host.formatSearch')}
          hint={t('hosting.host.formatHint')}
          value={query}
          onChangeText={onQuery}
          autoCapitalize="none"
        />
      </Card>
      {searching ? null : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chips}
          accessibilityRole="radiogroup"
          accessibilityLabel={t('hosting.host.familiesLabel')}
        >
          {FAMILIES.map((f) => {
            const selected = f === family;
            return (
              <Pressable
                key={f}
                testID={`format-family-${f}`}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                onPress={() => setFamily(f)}
                style={({ pressed }) => [
                  styles.chip,
                  {
                    backgroundColor: selected
                      ? colors.primarySolid
                      : pressed
                        ? colors.surfaceMuted
                        : colors.surface,
                    borderColor: selected ? colors.primarySolid : colors.border,
                  },
                ]}
              >
                <Text
                  style={[typography.label, { color: selected ? colors.onPrimary : colors.text }]}
                >
                  {t(`hosting.host.families.${f}`)}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
      {choices.length === 0 ? (
        <EmptyState icon="cards-outline" message={t('hosting.host.art.noResults')} />
      ) : (
        <View
          style={styles.grid}
          accessibilityRole="radiogroup"
          accessibilityLabel={t('hosting.host.format')}
        >
          {choices.map((choice) => (
            <FormatTile
              key={`${choice.definition.code}/${choice.profile.code}`}
              choice={choice}
              columns={columns}
              onPress={() => onSelect(choice)}
            />
          ))}
        </View>
      )}
      <Body muted>{t('hosting.host.unsupported')}</Body>
    </>
  );
}

function FormatTile({
  choice,
  columns,
  onPress,
}: {
  choice: ProfileChoice;
  columns: 1 | 2;
  onPress: () => void;
}) {
  const { t, i18n } = useTranslation();
  const colors = useColors();
  const language = i18n.language === 'it' ? 'it' : 'en';
  const art = formatArt(choice.definition.code);
  const name = choice.definition.label[language];
  const hint = formatHint(choice.profile, t) || choice.profile.label[language];
  return (
    <Pressable
      testID={`format-option-${choice.profile.code}`}
      accessibilityRole="radio"
      accessibilityState={{ selected: false }}
      accessibilityLabel={`${name}, ${hint}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.tile,
        columns === 2 ? styles.half : styles.full,
        {
          backgroundColor: colors.surface,
          opacity: pressed ? 0.85 : 1,
          borderColor: colors.border,
          transform: [{ scale: pressed ? 0.98 : 1 }],
        },
      ]}
    >
      <ArtStrip art={art} height={ART_HEIGHT} />
      <View
        style={[styles.tileText, { backgroundColor: colors.surface }]}
        importantForAccessibility="no-hide-descendants"
      >
        <Text style={[typography.label, { color: colors.text }]} numberOfLines={2}>
          {name}
        </Text>
        <Text style={[typography.caption, { color: colors.textMuted }]} numberOfLines={2}>
          {hint}
        </Text>
        {art ? (
          <Text style={[typography.caption, { color: colors.textMuted }]} numberOfLines={2}>
            {t('hosting.host.art.credit', { artist: art.artist })}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

/** Compact banner for the chosen format: art, name and the full credit. */
export function FormatBanner({ code, title }: { code: string; title: string }) {
  const { t } = useTranslation();
  const colors = useColors();
  const art = formatArt(code);
  return (
    <View
      style={[
        styles.banner,
        { backgroundColor: colors.surface, borderColor: colors.borderHighlight },
      ]}
    >
      <ArtStrip art={art} height={BANNER_ART_HEIGHT} />
      <View style={[styles.tileText, { backgroundColor: colors.surface }]}>
        <View style={styles.selectedRow}>
          <MaterialCommunityIcons name="check-circle" size={20} color={colors.primary} />
          <Text
            testID="format-selected"
            style={[typography.label, styles.flex, { color: colors.text }]}
          >
            {title}
          </Text>
        </View>
        {art ? (
          <Text testID="format-credit" style={[typography.caption, { color: colors.textMuted }]}>
            {t('hosting.host.art.creditFull', { artist: art.artist, card: art.card, set: art.set })}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const ART_HEIGHT = 96;
const BANNER_ART_HEIGHT = 112;

const styles = StyleSheet.create({
  chips: { gap: spacing.sm, paddingVertical: spacing.xs },
  chip: {
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  tile: { borderRadius: radius.lg, borderWidth: 1, overflow: 'hidden' },
  half: { flexBasis: '45%', flexGrow: 1 },
  full: { flexBasis: '100%' },
  customIcon: { position: 'absolute', top: spacing.md, left: spacing.md },
  strip: { overflow: 'hidden' },
  art: { width: '100%' },
  tileText: { padding: spacing.sm + spacing.xs, gap: spacing.xs },
  banner: { borderRadius: radius.lg, borderWidth: 1, overflow: 'hidden' },
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 32 },
  selectedRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1 },
});
