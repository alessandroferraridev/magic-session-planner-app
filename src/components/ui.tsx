import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { IconName } from '@/components/Button';
import {
  MIN_TOUCH_TARGET,
  elevation,
  radius,
  spacing,
  typography,
  useColors,
  type ColorTokens,
} from '@/theme/tokens';

export type Tone = 'neutral' | 'primary' | 'accent' | 'success' | 'warning' | 'danger';

function toneColors(colors: ColorTokens, tone: Tone) {
  return {
    neutral: { bg: colors.surfaceMuted, fg: colors.textMuted },
    primary: { bg: colors.primarySoft, fg: colors.onPrimarySoft },
    accent: { bg: colors.accentSoft, fg: colors.accent },
    success: { bg: colors.successSoft, fg: colors.success },
    warning: { bg: colors.warningSoft, fg: colors.warning },
    danger: { bg: colors.dangerSoft, fg: colors.danger },
  }[tone];
}

/**
 * Scrollable screen on the tinted canvas. The testID sits on the ScrollView
 * (Maestro cannot see testIDs on SafeAreaView). With `back`, a top bar offers
 * an explicit back button when there is a screen to return to.
 */
export function Screen({
  children,
  testID,
  back = false,
}: {
  children: ReactNode;
  testID: string;
  back?: boolean;
}) {
  const colors = useColors();
  const router = useRouter();
  const { t } = useTranslation();
  // canGoBack() is not reactive on the first render; decide when pressed.
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      {back ? (
        <View style={[styles.topBar, { backgroundColor: colors.background }]}>
          <Pressable
            testID="back-button"
            accessibilityRole="button"
            accessibilityLabel={t('actions.back')}
            onPress={goBack}
            hitSlop={8}
            style={({ pressed }) => [
              styles.backButton,
              { backgroundColor: pressed ? colors.surfaceMuted : colors.surface },
              elevation(colors),
            ]}
          >
            <MaterialCommunityIcons name="arrow-left" size={22} color={colors.text} />
          </Pressable>
        </View>
      ) : null}
      <ScrollView
        testID={testID}
        contentContainerStyle={[styles.content, back ? styles.contentUnderBar : null]}
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

/** Screen heading with optional overline and supporting text. */
export function ScreenTitle({
  title,
  subtitle,
  overline,
  testID,
}: {
  title: string;
  subtitle?: string;
  overline?: string;
  testID?: string;
}) {
  const colors = useColors();
  return (
    <View style={styles.titleBlock}>
      {overline ? (
        <Text style={[typography.overline, { color: colors.primary }]}>{overline}</Text>
      ) : null}
      <Text
        testID={testID}
        accessibilityRole="header"
        style={[typography.title, { color: colors.text }]}
      >
        {title}
      </Text>
      {subtitle ? (
        <Text style={[typography.body, { color: colors.textMuted }]}>{subtitle}</Text>
      ) : null}
    </View>
  );
}

/** Section heading inside a screen, with an optional leading icon. */
export function SectionTitle({ children, icon }: { children: string; icon?: IconName }) {
  const colors = useColors();
  return (
    <View style={styles.sectionTitle}>
      {icon ? <MaterialCommunityIcons name={icon} size={20} color={colors.primary} /> : null}
      <Text accessibilityRole="header" style={[typography.heading, { color: colors.text }]}>
        {children}
      </Text>
    </View>
  );
}

/** Raised surface grouping related content. */
export function Card({
  children,
  testID,
  style,
  tone = 'surface',
}: {
  children: ReactNode;
  testID?: string;
  style?: StyleProp<ViewStyle>;
  tone?: 'surface' | 'primary' | 'hero';
}) {
  const colors = useColors();
  const background = { surface: colors.surface, primary: colors.primarySoft, hero: colors.hero }[
    tone
  ];
  return (
    <View
      testID={testID}
      style={[
        styles.card,
        {
          backgroundColor: background,
          borderColor: tone === 'surface' ? colors.border : background,
        },
        tone === 'surface' ? elevation(colors) : null,
        style,
      ]}
    >
      {children}
    </View>
  );
}

/** Text with the shared type scale. */
export function Body({
  children,
  muted,
  strong,
  testID,
  color,
}: {
  children: ReactNode;
  muted?: boolean;
  strong?: boolean;
  testID?: string;
  color?: string;
}) {
  const colors = useColors();
  return (
    <Text
      testID={testID}
      style={[
        strong ? typography.label : typography.body,
        { color: color ?? (muted ? colors.textMuted : colors.text) },
      ]}
    >
      {children}
    </Text>
  );
}

/** Small pill conveying a status by text and color. */
export function Badge({
  label,
  tone = 'neutral',
  icon,
  testID,
}: {
  label: string;
  tone?: Tone;
  icon?: IconName;
  testID?: string;
}) {
  const colors = useColors();
  const c = toneColors(colors, tone);
  return (
    <View style={[styles.badge, { backgroundColor: c.bg }]}>
      {icon ? <MaterialCommunityIcons name={icon} size={14} color={c.fg} /> : null}
      <Text testID={testID} style={[styles.badgeText, { color: c.fg }]}>
        {label}
      </Text>
    </View>
  );
}

/** Icon in a soft rounded tile. */
export function IconTile({ icon, tone = 'primary' }: { icon: IconName; tone?: Tone }) {
  const colors = useColors();
  const c = toneColors(colors, tone);
  return (
    <View style={[styles.iconTile, { backgroundColor: c.bg }]}>
      <MaterialCommunityIcons name={icon} size={22} color={c.fg} />
    </View>
  );
}

/** Icon + text line for details. */
export function InfoRow({
  icon,
  children,
  testID,
  muted,
}: {
  icon: IconName;
  children: string;
  testID?: string;
  muted?: boolean;
}) {
  const colors = useColors();
  return (
    <View style={styles.infoRow}>
      <MaterialCommunityIcons
        name={icon}
        size={20}
        color={muted ? colors.textMuted : colors.primary}
        style={styles.infoIcon}
      />
      <Text
        testID={testID}
        style={[typography.body, styles.flex, { color: muted ? colors.textMuted : colors.text }]}
      >
        {children}
      </Text>
    </View>
  );
}

/**
 * Tappable row: leading icon, title, optional subtitle and a chevron. With
 * `href` it navigates through expo-router; the label stays the accessible name.
 */
export function ListRow({
  title,
  subtitle,
  icon,
  tone = 'primary',
  href,
  onPress,
  selected,
  trailing,
  testID,
  accessibilityLabel,
}: {
  title: string;
  subtitle?: string;
  icon?: IconName;
  tone?: Tone;
  href?: Href;
  onPress?: () => void;
  selected?: boolean;
  trailing?: ReactNode;
  testID?: string;
  accessibilityLabel?: string;
}) {
  const colors = useColors();
  const router = useRouter();
  return (
    <Pressable
      testID={testID}
      accessibilityRole={href ? 'link' : 'button'}
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={selected === undefined ? undefined : { selected }}
      onPress={href ? () => router.push(href) : onPress}
      style={({ pressed }) => [
        styles.listRow,
        {
          backgroundColor: pressed ? colors.surfaceMuted : colors.surface,
          borderColor: selected ? colors.primary : colors.border,
          borderWidth: selected ? 2 : 1,
        },
        elevation(colors),
      ]}
    >
      {icon ? <IconTile icon={icon} tone={tone} /> : null}
      <View style={styles.flex}>
        <Text style={[typography.label, { color: colors.text }]}>{title}</Text>
        {subtitle ? (
          <Text style={[typography.caption, { color: colors.textMuted }]}>{subtitle}</Text>
        ) : null}
      </View>
      {trailing}
      {selected ? (
        <MaterialCommunityIcons name="check-circle" size={22} color={colors.primary} />
      ) : href || onPress ? (
        <MaterialCommunityIcons name="chevron-right" size={22} color={colors.textMuted} />
      ) : null}
    </Pressable>
  );
}

/** Seat dots plus the seats text; the text alone carries the meaning. */
export function SeatMeter({
  available,
  capacity,
  label,
  testID,
  compact = false,
}: {
  available: number;
  capacity: number;
  label: string;
  testID?: string;
  compact?: boolean;
}) {
  const colors = useColors();
  const taken = Math.max(0, capacity - available);
  const size = compact ? 10 : 14;
  return (
    <View style={styles.meter}>
      <View
        style={styles.dots}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      >
        {Array.from({ length: Math.min(capacity, 16) }, (_, i) => (
          <View
            key={i}
            style={{
              width: size,
              height: size,
              borderRadius: size / 2,
              backgroundColor: i < taken ? colors.primary : 'transparent',
              borderWidth: 2,
              borderColor: i < taken ? colors.primary : colors.borderStrong,
            }}
          />
        ))}
      </View>
      <Text
        testID={testID}
        style={[compact ? typography.caption : typography.label, { color: colors.text }]}
      >
        {label}
      </Text>
    </View>
  );
}

/** Inline message; errors are announced as alerts. */
export function Notice({
  message,
  tone = 'danger',
  testID,
}: {
  message: string | null | undefined;
  tone?: Tone;
  testID?: string;
}) {
  const colors = useColors();
  if (!message) return null;
  const c = toneColors(colors, tone);
  const icon: IconName =
    tone === 'danger'
      ? 'alert-circle-outline'
      : tone === 'success'
        ? 'check-circle-outline'
        : 'information-outline';
  return (
    <View style={[styles.notice, { backgroundColor: c.bg }]}>
      <MaterialCommunityIcons name={icon} size={20} color={c.fg} style={styles.infoIcon} />
      <Text
        testID={testID}
        accessibilityRole={tone === 'danger' ? 'alert' : undefined}
        style={[typography.body, styles.flex, { color: tone === 'danger' ? c.fg : colors.text }]}
      >
        {message}
      </Text>
    </View>
  );
}

/** Friendly empty list placeholder. */
export function EmptyState({ icon, message }: { icon: IconName; message: string }) {
  const colors = useColors();
  return (
    <View style={[styles.empty, { borderColor: colors.border }]}>
      <MaterialCommunityIcons name={icon} size={32} color={colors.textMuted} />
      <Text style={[typography.body, styles.center, { color: colors.textMuted }]}>{message}</Text>
    </View>
  );
}

export function Loading({ testID }: { testID?: string }) {
  const colors = useColors();
  return (
    <View testID={testID} style={styles.loading}>
      <ActivityIndicator color={colors.primary} />
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  // Fixed header above the scroll area, so content never slides under it.
  topBar: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
  },
  backButton: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxl },
  contentUnderBar: { paddingTop: spacing.sm },
  titleBlock: { gap: spacing.xs, marginBottom: spacing.xs },
  sectionTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  card: { borderRadius: radius.lg, borderWidth: 1, padding: spacing.md, gap: spacing.md },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm + spacing.xxs,
    paddingVertical: spacing.xxs + 1,
    borderRadius: radius.pill,
  },
  badgeText: { fontSize: 13, fontWeight: '700' },
  iconTile: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  infoIcon: { marginTop: 2 },
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  listRow: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + spacing.xs,
    borderRadius: radius.lg,
  },
  meter: { gap: spacing.sm },
  dots: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  notice: {
    flexDirection: 'row',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
  },
  empty: {
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  loading: { padding: spacing.xl, alignItems: 'center' },
});
