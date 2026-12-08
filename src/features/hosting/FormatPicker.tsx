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
} from '@/theme/tokens';
import { FORMAT_ART, type FormatArt } from './format-art.generated';
import { searchProfiles, type ProfileChoice } from './format-setup';

/**
 * Card-art format picker (docs: design.md, "Format picker with card art").
 * Search across the whole catalogue, or browse one family; each format is a
 * tile with its curated, bundled artwork, a scrim, the name, a one-line hint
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

/** Scrim over the art; keep in sync with SCRIM_STOPS in scripts/format-art/build.mjs. */
const SCRIM =
  'linear-gradient(180deg, rgba(11,10,26,0) 0%, rgba(11,10,26,0.5) 30%, rgba(11,10,26,0.88) 50%, rgba(11,10,26,0.94) 100%)';

function scrimStyle(): ViewStyle {
  // Fallback where gradients are not drawn: a uniform dark scrim keeps AA.
  return {
    backgroundColor: 'rgba(11,10,26,0.6)',
    experimental_backgroundImage: SCRIM,
    // The web passes the CSS property through.
    ...({ backgroundImage: SCRIM } as ViewStyle),
  };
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
        { borderColor: colors.border, transform: [{ scale: pressed ? 0.98 : 1 }] },
        art ? { backgroundColor: colors.surface } : gradientFill(colors),
      ]}
    >
      {art ? (
        <Image
          source={art.image}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
          accessible={false}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
      ) : (
        <View style={styles.customIcon} importantForAccessibility="no-hide-descendants">
          <MaterialCommunityIcons name="cards-playing-outline" size={40} color={colors.onPrimary} />
        </View>
      )}
      {art ? <View style={[StyleSheet.absoluteFill, scrimStyle()]} /> : null}
      <View style={styles.tileText} importantForAccessibility="no-hide-descendants">
        <Text style={[typography.label, { color: colors.text }]} numberOfLines={2}>
          {name}
        </Text>
        <Text
          style={[typography.caption, { color: art ? colors.onHeroMuted : colors.text }]}
          numberOfLines={1}
        >
          {hint}
        </Text>
        {art ? (
          <Text style={[typography.caption, { color: colors.onHeroMuted }]} numberOfLines={1}>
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
        { borderColor: colors.borderHighlight },
        art ? { backgroundColor: colors.surface } : gradientFill(colors),
      ]}
    >
      {art ? (
        <>
          <Image
            source={art.image}
            style={StyleSheet.absoluteFill}
            resizeMode="cover"
            accessible={false}
            accessibilityElementsHidden
            importantForAccessibility="no"
          />
          <View style={[StyleSheet.absoluteFill, scrimStyle()]} />
        </>
      ) : null}
      <View style={styles.tileText}>
        <View style={styles.selectedRow}>
          <MaterialCommunityIcons name="check-circle" size={20} color={colors.text} />
          <Text
            testID="format-selected"
            style={[typography.label, styles.flex, { color: colors.text }]}
          >
            {title}
          </Text>
        </View>
        {art ? (
          <Text testID="format-credit" style={[typography.caption, { color: colors.onHeroMuted }]}>
            {t('hosting.host.art.creditFull', { artist: art.artist, card: art.card, set: art.set })}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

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
  tile: {
    height: 176,
    borderRadius: radius.lg,
    borderWidth: 1,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  half: { flexBasis: '45%', flexGrow: 1 },
  full: { flexBasis: '100%' },
  customIcon: { position: 'absolute', top: spacing.md, left: spacing.md },
  tileText: { padding: spacing.sm + spacing.xs, gap: 2 },
  banner: {
    minHeight: 136,
    borderRadius: radius.lg,
    borderWidth: 1,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  selectedRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1 },
});
