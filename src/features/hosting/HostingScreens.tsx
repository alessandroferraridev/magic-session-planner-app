import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import type { TFunction } from 'i18next';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Animated, Linking, StyleSheet, Text, View } from 'react-native';
import {
  createHostingApi,
  uuidV7,
  type AddressCandidate,
  type Session,
  type SessionCard,
  type SessionLocation,
} from '@/api/hosting-api';
import { useAuth } from '@/auth/AuthProvider';
import { Button, type IconName } from '@/components/Button';
import {
  Body,
  Card,
  EmptyState,
  IconTile,
  InfoRow,
  ListRow,
  Loading,
  Notice,
  Screen,
  ScreenTitle,
  SeatMeter,
  SectionTitle,
  StatusTimeline,
  type TimelineStep,
  type Tone,
} from '@/components/ui';
import { DateTimeField } from '@/components/DateTimeField';
import { Choice, Stepper } from '@/components/Choice';
import { Checkbox, TextField } from '@/components/FormControls';
import { apiBaseUrl } from '@/config/env';
import { InboxLink } from '@/features/inbox/InboxLink';
import {
  PlayerSessionsSection,
  PlayersCard,
  SeatCard,
} from '@/features/participation/ParticipationScreens';
import { SafetyCard } from '@/features/safety/SafetyScreens';
import { GamesSection } from '@/features/scoreboard/ScoreboardScreens';
import { radius, spacing, typography, useColors } from '@/theme/tokens';
import {
  DEFAULT_SETUP,
  buildSelection,
  gamePlanFor,
  hasBracket,
  hasMaterials,
  hasProxyPolicy,
  searchProfiles,
  textFieldsFor,
  type ProfileChoice,
  type SetupValues,
} from './format-setup';
import { hostingErrorMessage, localDateTime, tomorrow } from './hosting-errors';

export const hostingKeys = {
  venues: ['venues'] as const,
  formats: ['formats'] as const,
  mine: ['my-sessions'] as const,
  session: (id: string) => ['session', id] as const,
  location: (id: string) => ['session-location', id] as const,
};

function useHosting() {
  const { client } = useAuth();
  const api = useMemo(() => createHostingApi(apiBaseUrl), []);
  return { api, authorized: client.authorized.bind(client) };
}

const useLanguage = (): 'en' | 'it' => {
  const { i18n } = useTranslation();
  return i18n.language === 'it' ? 'it' : 'en';
};

function Title({ children, subtitle }: { children: string; subtitle?: string }) {
  return <ScreenTitle title={children} subtitle={subtitle} />;
}

function ErrorText({ message }: { message: string | null }) {
  return <Notice message={message} />;
}

const LIFECYCLE_TONE: Record<string, Tone> = {
  draft: 'warning',
  published: 'success',
  cancelled: 'danger',
  completed: 'neutral',
};
const LIFECYCLE_ICON: Record<string, IconName> = {
  draft: 'pencil-outline',
  published: 'check-circle-outline',
  cancelled: 'close-circle-outline',
  completed: 'flag-checkered',
};

/** Saved venues and the add-venue flow (address lookup → name → save). */
export function VenuesScreen() {
  const { t } = useTranslation();
  const language = useLanguage();
  const { api, authorized } = useHosting();
  const queryClient = useQueryClient();
  const venues = useQuery({
    queryKey: hostingKeys.venues,
    queryFn: () => authorized((token) => api.myVenues(token)),
  });
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<AddressCandidate[] | null>(null);
  const [picked, setPicked] = useState<AddressCandidate | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<'public_space' | 'private_home'>('public_space');
  const [error, setError] = useState<string | null>(null);

  const search = useMutation({
    mutationFn: () => authorized((token) => api.searchLocations(token, query, language)),
    onMutate: () => setError(null),
    onSuccess: (found) => {
      setResults(found);
      setPicked(null);
    },
    onError: (e) => setError(hostingErrorMessage(e, t)),
  });
  const save = useMutation({
    mutationFn: (address: AddressCandidate) =>
      authorized((token) =>
        api.createVenue(token, {
          name,
          category,
          address: address.address,
          latitude: address.latitude,
          longitude: address.longitude,
          language,
        }),
      ),
    onMutate: () => setError(null),
    onSuccess: async () => {
      setQuery('');
      setResults(null);
      setPicked(null);
      setName('');
      await queryClient.invalidateQueries({ queryKey: hostingKeys.venues });
    },
    onError: (e) => setError(hostingErrorMessage(e, t)),
  });

  // Once an address is chosen, saving is the main action: fixed at the bottom.
  const footer =
    picked || error ? (
      <>
        <ErrorText message={error} />
        {picked ? (
          <Button
            testID="venue-save"
            icon="content-save-outline"
            label={t('hosting.venues.save')}
            busy={save.isPending}
            disabled={name.trim().length < 2}
            onPress={() => save.mutate(picked)}
          />
        ) : null}
      </>
    ) : undefined;

  return (
    <Screen testID="venues-screen" back footer={footer}>
      <Title subtitle={t('hosting.venues.intro')}>{t('hosting.venues.title')}</Title>
      {venues.isPending ? <Loading /> : null}
      {venues.data?.length === 0 ? (
        <EmptyState icon="map-marker-off-outline" message={t('hosting.venues.empty')} />
      ) : null}
      {venues.data?.map((venue) => (
        <Card key={venue.id} testID="venue-item" style={styles.venueCard}>
          <IconTile
            icon={venue.category === 'public_space' ? 'storefront-outline' : 'home-outline'}
            tone={venue.category === 'public_space' ? 'primary' : 'accent'}
          />
          <View style={styles.flex}>
            <Body strong>{venue.name}</Body>
            <Body muted>
              {`${t('hosting.venues.city', { city: venue.city.name })} · ${t(
                venue.category === 'public_space'
                  ? 'hosting.venues.publicSpace'
                  : 'hosting.venues.privateHome',
              )}`}
            </Body>
          </View>
        </Card>
      ))}

      <SectionTitle icon="map-marker-plus-outline">{t('hosting.venues.add')}</SectionTitle>
      <Card>
        <TextField
          testID="venue-address"
          label={t('hosting.venues.searchLabel')}
          hint={t('hosting.venues.searchHint')}
          value={query}
          onChangeText={setQuery}
          maxLength={200}
          autoCapitalize="sentences"
        />
        <Button
          testID="venue-search"
          variant="secondary"
          icon="magnify"
          label={t('hosting.venues.search')}
          busy={search.isPending}
          disabled={query.trim().length < 3}
          onPress={() => search.mutate()}
        />
      </Card>
      {results?.length === 0 ? (
        <Notice tone="neutral" message={t('hosting.venues.noResults')} />
      ) : null}
      {results?.map((candidate, index) => (
        <ListRow
          key={`${candidate.address}-${index}`}
          testID={`venue-result-${index}`}
          icon="map-marker-outline"
          title={candidate.address}
          selected={picked === candidate}
          onPress={() => setPicked(candidate)}
        />
      ))}
      {picked ? (
        <Card>
          <TextField
            testID="venue-name"
            label={t('hosting.venues.nameLabel')}
            hint={t('hosting.venues.nameHint')}
            value={name}
            onChangeText={setName}
          />
          <Choice
            testID="venue-category"
            label={t('hosting.venues.category')}
            value={category}
            onChange={setCategory}
            options={[
              { value: 'public_space', label: t('hosting.venues.publicSpace') },
              { value: 'private_home', label: t('hosting.venues.privateHome') },
            ]}
          />
        </Card>
      ) : null}
    </Screen>
  );
}

/** Draft creation: venue, schedule, capacity, host seat and format setup. */
export function HostSessionScreen() {
  const { t } = useTranslation();
  const language = useLanguage();
  const router = useRouter();
  const { api, authorized } = useHosting();
  const queryClient = useQueryClient();
  const venues = useQuery({
    queryKey: hostingKeys.venues,
    queryFn: () => authorized((token) => api.myVenues(token)),
  });
  const catalogue = useQuery({
    queryKey: hostingKeys.formats,
    queryFn: () => authorized((token) => api.formats(token)),
    staleTime: 60 * 60 * 1000,
  });

  const [venueId, setVenueId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [playLanguage, setPlayLanguage] = useState<'it' | 'en'>(language);
  const [date, setDate] = useState(tomorrow());
  const [time, setTime] = useState('20:00');
  const [duration, setDuration] = useState(4);
  const [capacity, setCapacity] = useState(4);
  const [hostPlays, setHostPlays] = useState(true);
  const [formatQuery, setFormatQuery] = useState('');
  const [choice, setChoice] = useState<ProfileChoice | null>(null);
  const [setup, setSetup] = useState<SetupValues>(DEFAULT_SETUP);
  const [error, setError] = useState<string | null>(null);
  // One key per creation attempt: retries after a lost response replay it.
  const attemptKey = useRef<string | null>(null);

  const selectedVenue = venueId ?? venues.data?.[0]?.id ?? null;
  const matches = useMemo(
    () =>
      catalogue.data
        ? searchProfiles(catalogue.data.formats, formatQuery, language).slice(0, 8)
        : [],
    [catalogue.data, formatQuery, language],
  );
  const plan = choice ? gamePlanFor(choice.profile, capacity) : null;

  const create = useMutation({
    mutationFn: async () => {
      const venueZone = venues.data?.find((v) => v.id === selectedVenue)?.timezone;
      const startsAt = localDateTime(date, time, venueZone);
      if (!startsAt || startsAt.getTime() <= Date.now()) throw new Error('date');
      if (!choice || !catalogue.data || !selectedVenue) throw new Error('incomplete');
      const built = buildSelection(catalogue.data, choice, capacity, setup);
      if (!built.ok) throw new Error(built.reason);
      attemptKey.current ??= uuidV7();
      const key = attemptKey.current;
      return authorized((token) =>
        api.createSession(token, key, {
          venueId: selectedVenue,
          title,
          ...(description.trim() ? { description } : {}),
          playLanguage,
          startsAt: startsAt.toISOString(),
          endsAt: new Date(startsAt.getTime() + duration * 3_600_000).toISOString(),
          capacity,
          hostParticipates: hostPlays,
          formatSelection: built.selection,
        }),
      );
    },
    onMutate: () => setError(null),
    onSuccess: async (session) => {
      attemptKey.current = null;
      await queryClient.invalidateQueries({ queryKey: hostingKeys.mine });
      queryClient.setQueryData(hostingKeys.session(session.id), session);
      // Stack the new game above the tabs: back returns to the Host tab.
      router.push(`/sessions/${session.id}`);
    },
    onError: (e) => {
      if (e instanceof Error && e.message === 'date') setError(t('hosting.host.invalidDate'));
      else if (e instanceof Error && ['solo', 'capacity', 'missing'].includes(e.message))
        setError(t(`hosting.host.planError.${e.message as 'solo' | 'capacity' | 'missing'}`));
      else setError(hostingErrorMessage(e, t));
    },
  });
  // Any change to the input is a new attempt with a new key.
  const edit =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      attemptKey.current = null;
      set(value);
    };
  const setText = (field: keyof SetupValues['text']) => (value: string) =>
    edit(setSetup)({ ...setup, text: { ...setup.text, [field]: value } });

  if (venues.isPending || catalogue.isPending) {
    return (
      <Screen testID="host-screen">
        <Loading />
      </Screen>
    );
  }

  const openSeats = Math.max(0, capacity - (hostPlays ? 1 : 0));
  // Fixed bottom bar: live seats summary and the main action stay in reach.
  const footer = (
    <>
      <SeatMeter
        compact
        testID="seats-preview"
        available={openSeats}
        capacity={capacity}
        label={t('hosting.host.seatsPreview', { count: openSeats })}
      />
      <ErrorText message={error} />
      <Button
        testID="host-create"
        icon="check"
        label={t('hosting.host.create')}
        busy={create.isPending}
        disabled={!choice || !selectedVenue || title.trim().length < 3}
        onPress={() => create.mutate()}
      />
    </>
  );

  return (
    <Screen testID="host-screen" footer={footer}>
      <Title>{t('hosting.host.title')}</Title>

      <SectionTitle icon="map-marker-outline">{t('hosting.host.sectionWhen')}</SectionTitle>
      <Card>
        {venues.data?.length ? (
          <Choice
            testID="host-venue"
            label={t('hosting.host.venue')}
            value={selectedVenue ?? ''}
            onChange={edit(setVenueId)}
            options={venues.data.map((v) => ({ value: v.id, label: `${v.name} (${v.city.name})` }))}
          />
        ) : (
          <>
            <Notice tone="warning" message={t('hosting.host.noVenues')} />
            <ListRow
              href="/venues"
              testID="host-add-venue"
              icon="map-marker-plus-outline"
              title={t('hosting.venues.add')}
            />
          </>
        )}
        <TextField
          testID="host-title"
          label={t('hosting.host.gameTitle')}
          hint={t('hosting.host.gameTitleHint')}
          value={title}
          onChangeText={edit(setTitle)}
          autoCapitalize="sentences"
        />
        <TextField
          testID="host-description"
          label={t('hosting.host.description')}
          value={description}
          onChangeText={edit(setDescription)}
          maxLength={2000}
          multiline
          autoCapitalize="sentences"
        />
        <Choice
          testID="host-language"
          label={t('hosting.host.language')}
          value={playLanguage}
          onChange={edit(setPlayLanguage)}
          options={[
            { value: 'it', label: t('languages.it') },
            { value: 'en', label: t('languages.en') },
          ]}
        />
        <View style={styles.pair}>
          <View style={styles.flex}>
            <DateTimeField
              mode="date"
              testID="host-date"
              label={t('hosting.host.date')}
              value={date}
              minimumDate={new Date()}
              onChange={edit(setDate)}
            />
          </View>
          <View style={styles.flex}>
            <DateTimeField
              mode="time"
              testID="host-time"
              label={t('hosting.host.time')}
              value={time}
              onChange={edit(setTime)}
            />
          </View>
        </View>
        <Body muted>{t('hosting.host.timeHint')}</Body>
        <Stepper
          testID="host-duration"
          label={t('hosting.host.duration', { hours: duration })}
          value={duration}
          min={1}
          max={24}
          onChange={edit(setDuration)}
        />
      </Card>

      <SectionTitle icon="account-group-outline">{t('hosting.host.sectionPlayers')}</SectionTitle>
      <Card>
        <Stepper
          testID="host-capacity"
          label={t('hosting.host.capacity', { count: capacity })}
          value={capacity}
          min={1}
          max={16}
          onChange={edit(setCapacity)}
        />
        <Body muted>{t('hosting.host.capacityHint')}</Body>
        <Checkbox
          testID="host-plays"
          label={t('hosting.host.hostPlays')}
          checked={hostPlays}
          onChange={edit(setHostPlays)}
        />
      </Card>

      <SectionTitle icon="cards-outline">{t('hosting.host.format')}</SectionTitle>
      {choice ? (
        <Card>
          <View style={styles.selected}>
            <IconTile icon="cards-playing-outline" tone="accent" />
            <View style={styles.flex}>
              <Body testID="format-selected" strong>
                {t('hosting.host.formatSelected', {
                  format: choice.definition.label[language],
                  profile: choice.profile.label[language],
                })}
              </Body>
            </View>
          </View>
          <Button
            testID="format-change"
            variant="ghost"
            icon="swap-horizontal"
            label={t('hosting.host.formatChange')}
            onPress={() => edit(setChoice)(null)}
          />
          {hasBracket(choice.profile) ? (
            <Stepper
              testID="format-bracket"
              label={t('hosting.host.bracket', { value: setup.targetBracket })}
              value={setup.targetBracket ?? 2}
              min={1}
              max={5}
              onChange={(v) => edit(setSetup)({ ...setup, targetBracket: v })}
            />
          ) : null}
          {hasProxyPolicy(choice.profile) || hasMaterials(choice.profile) ? (
            <Choice
              testID="format-supply"
              label={t('hosting.host.deckSupply')}
              value={setup.deckSupply}
              onChange={(v) => edit(setSetup)({ ...setup, deckSupply: v })}
              options={(['bring-own', 'host-provided', 'mixed'] as const).map((v) => ({
                value: v,
                label: t(`hosting.host.supply.${v}`),
              }))}
            />
          ) : null}
          {hasProxyPolicy(choice.profile) ? (
            <Choice
              testID="format-proxy"
              label={t('hosting.host.proxyPolicy')}
              value={setup.proxyPolicy}
              onChange={(v) => edit(setSetup)({ ...setup, proxyPolicy: v })}
              options={(['none', 'by-agreement', 'allowed'] as const).map((v) => ({
                value: v,
                label: t(`hosting.host.proxy.${v}`),
              }))}
            />
          ) : null}
          {hasMaterials(choice.profile) ? (
            <Stepper
              testID="format-quantity"
              label={t('hosting.host.quantity', { count: setup.quantity })}
              value={setup.quantity}
              min={1}
              max={12}
              onChange={(v) => edit(setSetup)({ ...setup, quantity: v })}
            />
          ) : null}
          {choice.profile.media[0] === 'device-play' ? (
            <Checkbox
              testID="format-devices"
              label={t('hosting.host.devicesProvided')}
              checked={setup.devicesProvided}
              onChange={(v) => edit(setSetup)({ ...setup, devicesProvided: v })}
            />
          ) : null}
          {textFieldsFor(choice.profile).map((field) => (
            <TextField
              key={field}
              testID={`format-text-${field}`}
              label={t(`hosting.host.text.${field}`)}
              value={setup.text[field] ?? ''}
              onChangeText={setText(field)}
              maxLength={field === 'layoutNotes' ? 500 : 200}
              autoCapitalize="sentences"
            />
          ))}
          {plan && !plan.ok ? (
            <ErrorText message={t(`hosting.host.planError.${plan.reason}`)} />
          ) : null}
        </Card>
      ) : (
        <>
          <Card>
            <TextField
              testID="format-search"
              label={t('hosting.host.formatSearch')}
              hint={t('hosting.host.formatHint')}
              value={formatQuery}
              onChangeText={setFormatQuery}
              autoCapitalize="none"
            />
          </Card>
          {matches.map((m) => (
            <ListRow
              key={`${m.definition.code}/${m.profile.code}`}
              testID={`format-option-${m.profile.code}`}
              icon="cards-outline"
              title={`${m.definition.label[language]} · ${m.profile.label[language]}`}
              onPress={() => edit(setChoice)(m)}
            />
          ))}
          <Body muted>{t('hosting.host.unsupported')}</Body>
        </>
      )}
    </Screen>
  );
}

export function formatWhen(session: Session | SessionCard, language: string) {
  const start = new Date(session.startsAt);
  const end = new Date(session.endsAt);
  try {
    const day = new Intl.DateTimeFormat(language, {
      dateStyle: 'medium',
      timeZone: session.timezone,
    });
    const hour = new Intl.DateTimeFormat(language, {
      timeStyle: 'short',
      timeZone: session.timezone,
    });
    return { date: day.format(start), start: hour.format(start), end: hour.format(end) };
  } catch {
    return {
      date: session.startsAt.slice(0, 10),
      start: session.startsAt.slice(11, 16),
      end: session.endsAt.slice(11, 16),
    };
  }
}

/** Draft → Published → Played; a cancelled game ends at "Cancelled". */
function timelineSteps(s: Session, t: TFunction): TimelineStep[] {
  const label = (key: 'draft' | 'published' | 'played' | 'cancelled') =>
    t(`hosting.session.timeline.${key}`);
  if (s.lifecycle === 'cancelled') {
    return [
      { label: label('draft'), state: 'done' },
      ...(s.publishedAt ? [{ label: label('published'), state: 'done' as const }] : []),
      { label: label('cancelled'), state: 'current', tone: 'danger' },
    ];
  }
  const order = ['draft', 'published', 'completed'];
  const at = Math.max(0, order.indexOf(s.lifecycle));
  return (['draft', 'published', 'played'] as const).map((key, index) => ({
    label: label(key),
    state: index < at ? 'done' : index === at ? 'current' : 'next',
    tone: index === at && key === 'published' ? 'success' : undefined,
  }));
}

/** Success state after publishing: a springy check and what happens next. */
function LiveMoment() {
  const { t } = useTranslation();
  const colors = useColors();
  const [scale] = useState(() => new Animated.Value(0.6));
  useEffect(() => {
    Animated.spring(scale, { toValue: 1, friction: 4, useNativeDriver: true }).start();
  }, [scale]);
  return (
    <View
      testID="session-live"
      accessibilityLiveRegion="polite"
      style={[styles.live, { backgroundColor: colors.successSoft }]}
    >
      <Animated.View
        style={[styles.liveIcon, { backgroundColor: colors.success, transform: [{ scale }] }]}
      >
        <MaterialCommunityIcons name="check-bold" size={28} color={colors.successSoft} />
      </Animated.View>
      <View style={styles.flex}>
        <Text accessibilityRole="header" style={[typography.heading, { color: colors.text }]}>
          {t('hosting.session.liveTitle')}
        </Text>
        <Text style={[typography.body, { color: colors.text }]}>
          {t('hosting.session.liveBody')}
        </Text>
      </View>
    </View>
  );
}

/** Session detail: seats, host seat toggle, publication, cancellation, address. */
export function SessionScreen({ id }: { id: string }) {
  const { t } = useTranslation();
  const language = useLanguage();
  const { api, authorized } = useHosting();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [showAddress, setShowAddress] = useState(false);
  // Peak moment: a short celebration right after publishing.
  const [justPublished, setJustPublished] = useState(false);
  const session = useQuery({
    queryKey: hostingKeys.session(id),
    queryFn: () => authorized((token) => api.session(token, id)),
  });
  // The exact place is for the host and approved players of an active game.
  const placeAccess =
    !!session.data &&
    (session.data.viewerRole === 'host' || session.data.viewerRole === 'participant') &&
    (session.data.lifecycle === 'draft' || session.data.lifecycle === 'published');
  const location = useQuery({
    queryKey: hostingKeys.location(id),
    queryFn: () => authorized((token) => api.location(token, id)),
    enabled: showAddress && placeAccess,
  });
  useEffect(() => {
    // Access ended (seat lost, block, cancellation): forget the address.
    if (session.data && !placeAccess)
      queryClient.removeQueries({ queryKey: hostingKeys.location(id) });
  }, [session.data, placeAccess, queryClient, id]);
  const catalogue = useQuery({
    queryKey: hostingKeys.formats,
    queryFn: () => authorized((token) => api.formats(token)),
    staleTime: 60 * 60 * 1000,
  });

  const act = useMutation({
    mutationFn: (action: (token: string, current: Session) => Promise<Session>) =>
      authorized((token) => action(token, session.data as Session)),
    onMutate: () => setError(null),
    onSuccess: async (updated) => {
      queryClient.setQueryData(hostingKeys.session(id), updated);
      await queryClient.invalidateQueries({ queryKey: hostingKeys.mine });
    },
    onError: async (e) => {
      setError(hostingErrorMessage(e, t));
      await queryClient.invalidateQueries({ queryKey: hostingKeys.session(id) });
    },
  });

  if (session.isPending)
    return (
      <Screen testID="session-screen" back>
        <Loading />
      </Screen>
    );
  if (!session.data)
    return (
      <Screen testID="session-screen" back>
        <ErrorText message={hostingErrorMessage(session.error, t)} />
        <Button icon="refresh" label={t('actions.retry')} onPress={() => session.refetch()} />
      </Screen>
    );

  const s = session.data;
  const isHost = s.viewerRole === 'host';
  const open = s.lifecycle === 'draft' || s.lifecycle === 'published';
  const approved = s.viewerRole === 'participant';
  const setSession = async (updated: Session) => {
    queryClient.setQueryData(hostingKeys.session(id), updated);
    await queryClient.invalidateQueries({ queryKey: hostingKeys.mine });
  };
  const refresh = () => session.refetch();
  const when = formatWhen(s, language);
  const definition = catalogue.data?.formats.find((f) => f.code === s.format.formatCode);
  const formatLabel = s.format.customLabel ?? definition?.label[language] ?? s.format.formatCode;
  const publish = () =>
    act.mutate((token, current) => api.publish(token, current.id, current.version), {
      onSuccess: () => setJustPublished(true),
    });
  const footer =
    isHost && s.lifecycle === 'draft' ? (
      <>
        <Body muted>{t('hosting.session.publishNote')}</Body>
        <Button
          testID="session-publish"
          icon="publish"
          label={t('hosting.session.publish')}
          busy={act.isPending}
          onPress={publish}
        />
      </>
    ) : undefined;

  return (
    <Screen testID="session-screen" back footer={footer}>
      <Title>{s.title}</Title>
      {justPublished && s.lifecycle === 'published' ? <LiveMoment /> : null}
      <Card>
        <StatusTimeline
          testID="session-lifecycle"
          label={t('hosting.session.timeline.label')}
          stateLabels={{
            done: t('hosting.session.timeline.done'),
            current: t('hosting.session.timeline.current'),
            next: t('hosting.session.timeline.next'),
          }}
          steps={timelineSteps(s, t)}
        />
      </Card>
      <Card>
        <SeatMeter
          testID="session-seats"
          available={s.availableSeats}
          capacity={s.capacity}
          label={t('hosting.session.seats', { available: s.availableSeats, capacity: s.capacity })}
        />
        <Body muted>{t('hosting.session.confirmed', { count: s.confirmedPlayers })}</Body>
        {s.groups.map((g) => (
          <InfoRow key={g.index} icon="table-furniture" muted>
            {t('hosting.session.groups', { index: g.index, assigned: g.assigned, size: g.size })}
          </InfoRow>
        ))}
      </Card>
      <Card>
        <InfoRow icon="calendar-clock">
          {t('hosting.session.when', { ...when, timezone: s.timezone })}
        </InfoRow>
        {s.city ? (
          <InfoRow icon="city-variant-outline">
            {t('hosting.session.city', { city: s.city.name })}
          </InfoRow>
        ) : null}
        {s.venue ? (
          <InfoRow icon="storefront-outline">
            {t('hosting.session.venue', { venue: s.venue.name })}
          </InfoRow>
        ) : null}
        <InfoRow icon="cards-outline">
          {t('hosting.session.format', { format: formatLabel }) +
            (s.format.targetBracket
              ? ` · ${t('hosting.session.bracket', { value: s.format.targetBracket })}`
              : '')}
        </InfoRow>
        {s.description ? <Body>{s.description}</Body> : null}
      </Card>
      {!isHost ? <SeatCard session={s} onSession={setSession} onRefresh={refresh} /> : null}
      {approved && s.lifecycle === 'published' ? (
        <Card>
          <Button
            testID="session-show-address"
            variant="ghost"
            icon="map-marker-outline"
            label={t('hosting.session.showAddress')}
            onPress={() => setShowAddress(true)}
          />
          {location.data ? <ExactPlace location={location.data} /> : null}
        </Card>
      ) : null}
      {(isHost || approved) && s.lifecycle !== 'draft' ? (
        <PlayersCard session={s} onSession={setSession} onRefresh={refresh} />
      ) : null}
      {(isHost || approved) && s.lifecycle !== 'draft' ? <GamesSection sessionId={s.id} /> : null}
      <Notice tone="primary" message={t('hosting.session.privacy')} />

      {isHost ? (
        <Card>
          <InfoRow icon={s.hostParticipates ? 'account-check-outline' : 'account-outline'}>
            {t(
              s.hostParticipates ? 'hosting.session.hostPlays' : 'hosting.session.hostDoesNotPlay',
            )}
          </InfoRow>
          {open ? (
            <Button
              testID="session-toggle-play"
              variant="secondary"
              icon={s.hostParticipates ? 'account-minus-outline' : 'account-plus-outline'}
              label={t(
                s.hostParticipates ? 'hosting.session.leavePlay' : 'hosting.session.joinPlay',
              )}
              busy={act.isPending}
              onPress={() =>
                act.mutate((token, current) =>
                  api.updateSession(token, current.id, {
                    expectedVersion: current.version,
                    hostParticipates: !current.hostParticipates,
                  }),
                )
              }
            />
          ) : null}
          {open ? (
            <>
              <Button
                testID="session-show-address"
                variant="ghost"
                icon="map-marker-outline"
                label={t('hosting.session.showAddress')}
                onPress={() => setShowAddress(true)}
              />
              {location.data ? <ExactPlace location={location.data} /> : null}
              <Button
                testID="session-cancel"
                variant="danger"
                icon="close-circle-outline"
                label={t('hosting.session.cancel')}
                busy={act.isPending}
                onPress={() => act.mutate((token, current) => api.cancel(token, current.id))}
              />
            </>
          ) : null}
        </Card>
      ) : null}
      {s.lifecycle !== 'draft' ? <SafetyCard session={s} /> : null}
      <ErrorText message={error} />
    </Screen>
  );
}

/**
 * Exact address for the host and approved players, with the map in the
 * device's maps app or browser (no map key, nothing stored).
 */
function ExactPlace({ location }: { location: SessionLocation }) {
  const { t } = useTranslation();
  const url = `https://www.google.com/maps/search/?api=1&query=${location.latitude},${location.longitude}`;
  return (
    <>
      <InfoRow testID="session-address" icon="map-marker">
        {t('hosting.session.address', { address: location.address })}
      </InfoRow>
      <Button
        testID="session-open-map"
        variant="secondary"
        icon="map-outline"
        label={t('hosting.session.openMap')}
        onPress={() => void Linking.openURL(url)}
      />
    </>
  );
}

/** Hosted games list (active). */
export function HostedSessionsScreen() {
  const { t } = useTranslation();
  const { api, authorized } = useHosting();
  const router = useRouter();
  const mine = useQuery({
    queryKey: hostingKeys.mine,
    queryFn: () => authorized((token) => api.mySessions(token)),
  });
  return (
    <Screen testID="hosted-screen">
      <Title>{t('hosting.mine.title')}</Title>
      <InboxLink />
      <SectionTitle icon="crown-outline">{t('hosting.mine.hosting')}</SectionTitle>
      {mine.isPending ? <Loading /> : null}
      {mine.error ? <ErrorText message={hostingErrorMessage(mine.error, t)} /> : null}
      {mine.data?.length === 0 ? (
        <EmptyState icon="calendar-blank-outline" message={t('hosting.mine.empty')} />
      ) : null}
      {mine.data?.map((s, index) => {
        const lifecycle = t(`hosting.session.lifecycle.${s.lifecycle as 'draft'}`);
        const seats = t('hosting.mine.seats', {
          available: s.availableSeats,
          capacity: s.capacity,
        });
        return (
          <ListRow
            key={s.id}
            href={`/sessions/${s.id}`}
            testID={`hosted-session-${index}`}
            icon={LIFECYCLE_ICON[s.lifecycle] ?? 'cards-outline'}
            tone={LIFECYCLE_TONE[s.lifecycle] ?? 'neutral'}
            title={s.title}
            subtitle={`${lifecycle} · ${seats}`}
            accessibilityLabel={`${s.title} · ${lifecycle} · ${seats}`}
          />
        );
      })}
      <Button
        testID="hosted-new"
        icon="plus"
        label={t('hosting.links.host')}
        onPress={() => router.push('/host')}
      />
      <PlayerSessionsSection />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pair: { flexDirection: 'row', gap: spacing.md },
  selected: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  venueCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  live: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
  },
  liveIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
