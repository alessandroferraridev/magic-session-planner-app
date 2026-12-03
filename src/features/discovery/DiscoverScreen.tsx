import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { createHostingApi, type DiscoveryCard } from '@/api/hosting-api';
import { useAuth, useAuthState } from '@/auth/AuthProvider';
import { meQueryKey } from '@/features/auth/AuthScreens';
import { Button } from '@/components/Button';
import { Choice } from '@/components/Choice';
import {
  Card,
  EmptyState,
  InfoRow,
  ListRow,
  Loading,
  Notice,
  Screen,
  SeatMeter,
  SectionTitle,
} from '@/components/ui';
import { apiBaseUrl } from '@/config/env';
import { formatWhen, hostingKeys } from '@/features/hosting/HostingScreens';
import { hostingErrorMessage } from '@/features/hosting/hosting-errors';
import { elevation, radius, spacing, typography, useColors } from '@/theme/tokens';
import {
  currentPosition,
  openLocationSettings,
  type LocationOutcome,
  type Position,
} from './device-location';

const RADII = ['10', '25', '50', '100'] as const;
type Radius = (typeof RADII)[number];
const PAGE = 20;

type LocationState =
  { status: 'idle' } | { status: 'locating' } | Exclude<LocationOutcome, { status: 'ok' }>;

/** Signed-in start screen: games near the current position (roadmap step 4). */
export function DiscoverScreen({
  locate = currentPosition,
}: {
  /** Injected in tests; production asks the device once per explicit action. */
  locate?: () => Promise<LocationOutcome>;
}) {
  const { t, i18n } = useTranslation();
  const colors = useColors();
  const router = useRouter();
  const { client, api: authApi } = useAuth();
  const auth = useAuthState();
  const api = useMemo(() => createHostingApi(apiBaseUrl), []);
  const language: 'en' | 'it' = i18n.language === 'it' ? 'it' : 'en';
  const userId = auth.status === 'signed-in' ? auth.userId : '';
  const me = useQuery({
    queryKey: meQueryKey(userId),
    queryFn: () => client.authorized((token) => authApi.me(token)),
    enabled: userId !== '',
  });
  const catalogue = useQuery({
    queryKey: hostingKeys.formats,
    queryFn: () => client.authorized((token) => api.formats(token)),
  });
  const [position, setPosition] = useState<Position | null>(null);
  const [location, setLocation] = useState<LocationState>({ status: 'idle' });
  const [radiusKm, setRadiusKm] = useState<Radius>('25');
  const [openedAt] = useState(() => Date.now());

  const results = useInfiniteQuery({
    // Position stays in memory only (no query persistence in this app).
    queryKey: ['discovery', radiusKm, position?.latitude, position?.longitude, language],
    enabled: position !== null,
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      client.authorized((token) =>
        api.discover(token, {
          latitude: (position as Position).latitude,
          longitude: (position as Position).longitude,
          radiusKm: Number(radiusKm),
          minAvailableSeats: 1,
          limit: PAGE,
          offset: pageParam,
          language,
        }),
      ),
    getNextPageParam: (last) => last.nextOffset ?? undefined,
  });

  /** Explicit action: asks for one position, then searches. */
  const findGames = async () => {
    setLocation({ status: 'locating' });
    const outcome = await locate();
    if (outcome.status === 'ok') {
      setLocation({ status: 'idle' });
      setPosition(outcome.position);
    } else {
      setLocation(outcome);
    }
  };

  // Never a blank start: the next games the player hosts, before any search.
  const mine = useQuery({
    queryKey: hostingKeys.mine,
    queryFn: () => client.authorized((token) => api.mySessions(token)),
  });
  const upcoming = (mine.data ?? [])
    .filter((s) => s.lifecycle === 'published' && Date.parse(s.startsAt) > openedAt)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    .slice(0, 3);

  const sessions = results.data?.pages.flatMap((p) => p.sessions) ?? [];
  const origin = results.data?.pages[0]?.origin;
  const label = (card: DiscoveryCard) => {
    const definition = catalogue.data?.formats.find((f) => f.code === card.format.formatCode);
    const name = card.format.customLabel ?? definition?.label[language] ?? card.format.formatCode;
    return card.format.targetBracket
      ? `${name} · ${t('hosting.session.bracket', { value: card.format.targetBracket })}`
      : name;
  };

  // Main action in the thumb zone: always reachable above the tab bar.
  const action = (
    <Button
      testID="discover-use-location"
      icon={position ? 'refresh' : 'crosshairs-gps'}
      label={t(
        position
          ? 'discover.refresh'
          : location.status === 'idle' || location.status === 'locating'
            ? 'discover.useLocation'
            : 'discover.retry',
      )}
      busy={location.status === 'locating' || results.isFetching}
      onPress={() => void findGames()}
    />
  );

  return (
    <Screen testID="discover-screen" footer={action}>
      <Card tone="hero" style={styles.hero}>
        <Text accessibilityRole="header" style={[typography.title, { color: colors.onHero }]}>
          {t('home.title', { name: me.data?.displayName ?? '' })}
        </Text>
        <Text style={[typography.body, { color: colors.onHeroMuted }]}>
          {origin
            ? t('discover.near', { city: origin.name, radius: radiusKm })
            : t('discover.intro')}
        </Text>
      </Card>

      <Choice
        testID="discover-radius"
        segmented
        label={t('discover.radius')}
        options={RADII.map((value) => ({ value, label: t('discover.km', { value }) }))}
        value={radiusKm}
        onChange={setRadiusKm}
      />

      {location.status === 'denied' ? (
        <Card testID="discover-location-denied">
          <Notice tone="warning" message={t('discover.denied')} />
          <Button
            testID="discover-open-settings"
            variant="secondary"
            icon="cog-outline"
            label={t('discover.openSettings')}
            onPress={() => void openLocationSettings()}
          />
        </Card>
      ) : null}
      {location.status === 'unavailable' ? (
        <Notice testID="discover-location-unavailable" message={t('discover.unavailable')} />
      ) : null}

      {position === null && upcoming.length > 0 ? (
        <>
          <SectionTitle icon="calendar-star">{t('discover.upcoming')}</SectionTitle>
          {upcoming.map((s, index) => {
            const w = formatWhen(s, language);
            return (
              <ListRow
                key={s.id}
                href={`/sessions/${s.id}`}
                testID={`discover-upcoming-${index}`}
                icon="calendar-clock"
                title={s.title}
                subtitle={`${w.date}, ${w.start} · ${s.city?.name ?? ''}`}
              />
            );
          })}
        </>
      ) : null}

      {position === null ? (
        <Card testID="discover-explain">
          <InfoRow icon="map-marker-radius-outline">{t('discover.explain')}</InfoRow>
          <InfoRow icon="shield-lock-outline" muted>
            {t('discover.privacy')}
          </InfoRow>
        </Card>
      ) : null}

      {results.isPending && position ? <Loading /> : null}
      {results.error ? (
        <Notice testID="discover-error" message={hostingErrorMessage(results.error, t)} />
      ) : null}

      {results.isSuccess && sessions.length === 0 ? (
        <View testID="discover-empty" style={styles.gap}>
          <EmptyState
            icon="map-search-outline"
            message={t('discover.empty', { radius: radiusKm })}
          />
          <Button
            testID="discover-host"
            variant="secondary"
            icon="plus-circle-outline"
            label={t('hosting.links.host')}
            onPress={() => router.push('/host')}
          />
        </View>
      ) : null}

      {sessions.length > 0 ? (
        <SectionTitle icon="cards-playing-outline">
          {t('discover.results', { count: sessions.length })}
        </SectionTitle>
      ) : null}
      {sessions.map((card, index) => {
        const when = formatWhen(card, language);
        const seats = t('hosting.session.seats', {
          available: card.availableSeats,
          capacity: card.capacity,
        });
        const city = card.city?.name ?? '';
        return (
          <Pressable
            key={card.id}
            testID={`discover-session-${index}`}
            accessibilityRole="button"
            accessibilityLabel={`${card.title}, ${label(card)}, ${when.date} ${when.start}, ${city}, ${seats}`}
            onPress={() => router.push(`/sessions/${card.id}`)}
            style={({ pressed }) => [
              styles.card,
              {
                backgroundColor: pressed ? colors.surfaceMuted : colors.surface,
                borderColor: colors.border,
              },
              elevation(colors),
            ]}
          >
            <View style={styles.cardHead}>
              <Text style={[typography.heading, styles.flex, { color: colors.text }]}>
                {card.title}
              </Text>
              <MaterialCommunityIcons name="chevron-right" size={22} color={colors.textMuted} />
            </View>
            <Text style={[typography.label, { color: colors.primary }]}>{label(card)}</Text>
            <InfoRow icon="calendar-clock">{`${when.date}, ${when.start}–${when.end}`}</InfoRow>
            <InfoRow icon="city-variant-outline">{t('hosting.session.city', { city })}</InfoRow>
            <InfoRow icon="account-outline" muted>
              {t('discover.host', { name: card.host.displayName ?? '' })}
            </InfoRow>
            <SeatMeter
              compact
              available={card.availableSeats}
              capacity={card.capacity}
              label={seats}
            />
          </Pressable>
        );
      })}
      {results.hasNextPage ? (
        <Button
          testID="discover-more"
          variant="ghost"
          icon="chevron-down"
          label={t('discover.more')}
          busy={results.isFetchingNextPage}
          onPress={() => void results.fetchNextPage()}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { gap: spacing.sm },
  gap: { gap: spacing.md },
  flex: { flex: 1 },
  card: { borderWidth: 1, borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
