import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { createHostingApi, uuidV7, type AddressCandidate, type Session } from '@/api/hosting-api';
import { useAuth } from '@/auth/AuthProvider';
import { Button } from '@/components/Button';
import { Choice, Stepper } from '@/components/Choice';
import { Checkbox, TextField } from '@/components/FormControls';
import { apiBaseUrl } from '@/config/env';
import { MIN_TOUCH_TARGET, radius, spacing, typography, useColors } from '@/theme/tokens';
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

function Screen({ children, testID }: { children: React.ReactNode; testID: string }) {
  const colors = useColors();
  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <ScrollView
        testID={testID}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

function Title({ children }: { children: string }) {
  const colors = useColors();
  return (
    <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
      {children}
    </Text>
  );
}

function Body({ children, muted, testID }: { children: string; muted?: boolean; testID?: string }) {
  const colors = useColors();
  return (
    <Text testID={testID} style={[styles.body, { color: muted ? colors.textMuted : colors.text }]}>
      {children}
    </Text>
  );
}

function ErrorText({ message }: { message: string | null }) {
  const colors = useColors();
  if (!message) return null;
  return (
    <Text accessibilityRole="alert" style={[styles.body, { color: colors.danger }]}>
      {message}
    </Text>
  );
}

function Row({
  label,
  onPress,
  selected,
  testID,
}: {
  label: string;
  onPress: () => void;
  selected?: boolean;
  testID?: string;
}) {
  const colors = useColors();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={[styles.row, { borderColor: selected ? colors.primary : colors.border }]}
    >
      <Text style={[styles.body, { color: colors.text }]}>{label}</Text>
    </Pressable>
  );
}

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

  return (
    <Screen testID="venues-screen">
      <Title>{t('hosting.venues.title')}</Title>
      <Body muted>{t('hosting.venues.intro')}</Body>
      {venues.isPending ? <ActivityIndicator /> : null}
      {venues.data?.length === 0 ? <Body muted>{t('hosting.venues.empty')}</Body> : null}
      {venues.data?.map((venue) => (
        <View key={venue.id} testID="venue-item" style={styles.card}>
          <Body>{venue.name}</Body>
          <Body muted>
            {`${t('hosting.venues.city', { city: venue.city.name })} · ${t(
              venue.category === 'public_space'
                ? 'hosting.venues.publicSpace'
                : 'hosting.venues.privateHome',
            )}`}
          </Body>
        </View>
      ))}

      <Title>{t('hosting.venues.add')}</Title>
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
        label={t('hosting.venues.search')}
        busy={search.isPending}
        disabled={query.trim().length < 3}
        onPress={() => search.mutate()}
      />
      {results?.length === 0 ? <Body muted>{t('hosting.venues.noResults')}</Body> : null}
      {results?.map((candidate, index) => (
        <Row
          key={`${candidate.address}-${index}`}
          testID={`venue-result-${index}`}
          label={candidate.address}
          selected={picked === candidate}
          onPress={() => setPicked(candidate)}
        />
      ))}
      {picked ? (
        <>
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
          <Button
            testID="venue-save"
            label={t('hosting.venues.save')}
            busy={save.isPending}
            disabled={name.trim().length < 2}
            onPress={() => save.mutate(picked)}
          />
        </>
      ) : null}
      <ErrorText message={error} />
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
      router.replace(`/sessions/${session.id}`);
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
        <ActivityIndicator />
      </Screen>
    );
  }

  return (
    <Screen testID="host-screen">
      <Title>{t('hosting.host.title')}</Title>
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
          <Body muted>{t('hosting.host.noVenues')}</Body>
          <Link href="/venues" testID="host-add-venue" style={styles.link}>
            {t('hosting.venues.add')}
          </Link>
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
      <TextField
        testID="host-date"
        label={t('hosting.host.date')}
        hint={t('hosting.host.dateHint')}
        value={date}
        onChangeText={edit(setDate)}
        maxLength={10}
        autoCapitalize="none"
      />
      <TextField
        testID="host-time"
        label={t('hosting.host.time')}
        hint={t('hosting.host.timeHint')}
        value={time}
        onChangeText={edit(setTime)}
        maxLength={5}
        autoCapitalize="none"
      />
      <Stepper
        testID="host-duration"
        label={t('hosting.host.duration', { hours: duration })}
        value={duration}
        min={1}
        max={24}
        onChange={edit(setDuration)}
      />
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

      <Title>{t('hosting.host.format')}</Title>
      {choice ? (
        <>
          <Body testID="format-selected">
            {t('hosting.host.formatSelected', {
              format: choice.definition.label[language],
              profile: choice.profile.label[language],
            })}
          </Body>
          <Button
            testID="format-change"
            variant="secondary"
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
        </>
      ) : (
        <>
          <TextField
            testID="format-search"
            label={t('hosting.host.formatSearch')}
            hint={t('hosting.host.formatHint')}
            value={formatQuery}
            onChangeText={setFormatQuery}
            autoCapitalize="none"
          />
          {matches.map((m) => (
            <Row
              key={`${m.definition.code}/${m.profile.code}`}
              testID={`format-option-${m.profile.code}`}
              label={`${m.definition.label[language]} · ${m.profile.label[language]}`}
              onPress={() => edit(setChoice)(m)}
            />
          ))}
          <Body muted>{t('hosting.host.unsupported')}</Body>
        </>
      )}

      <Body testID="seats-preview" muted>
        {t('hosting.host.seatsPreview', { count: Math.max(0, capacity - (hostPlays ? 1 : 0)) })}
      </Body>
      <Button
        testID="host-create"
        label={t('hosting.host.create')}
        busy={create.isPending}
        disabled={!choice || !selectedVenue || title.trim().length < 3}
        onPress={() => create.mutate()}
      />
      <ErrorText message={error} />
    </Screen>
  );
}

function formatWhen(session: Session, language: string) {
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

/** Session detail: seats, host seat toggle, publication, cancellation, address. */
export function SessionScreen({ id }: { id: string }) {
  const { t } = useTranslation();
  const language = useLanguage();
  const { api, authorized } = useHosting();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [showAddress, setShowAddress] = useState(false);
  const session = useQuery({
    queryKey: hostingKeys.session(id),
    queryFn: () => authorized((token) => api.session(token, id)),
  });
  const location = useQuery({
    queryKey: hostingKeys.location(id),
    queryFn: () => authorized((token) => api.location(token, id)),
    enabled: showAddress,
  });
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
      <Screen testID="session-screen">
        <ActivityIndicator />
      </Screen>
    );
  if (!session.data)
    return (
      <Screen testID="session-screen">
        <ErrorText message={hostingErrorMessage(session.error, t)} />
        <Button label={t('actions.retry')} onPress={() => session.refetch()} />
      </Screen>
    );

  const s = session.data;
  const isHost = s.viewerRole === 'host';
  const open = s.lifecycle === 'draft' || s.lifecycle === 'published';
  const when = formatWhen(s, language);
  const definition = catalogue.data?.formats.find((f) => f.code === s.format.formatCode);
  const formatLabel = s.format.customLabel ?? definition?.label[language] ?? s.format.formatCode;

  return (
    <Screen testID="session-screen">
      <Title>{s.title}</Title>
      <Body testID="session-lifecycle" muted>
        {t(`hosting.session.lifecycle.${s.lifecycle as 'draft'}`)}
      </Body>
      <Body testID="session-seats">
        {t('hosting.session.seats', { available: s.availableSeats, capacity: s.capacity })}
      </Body>
      <Body muted>{t('hosting.session.confirmed', { count: s.confirmedPlayers })}</Body>
      <Body>{t('hosting.session.when', { ...when, timezone: s.timezone })}</Body>
      {s.city ? <Body>{t('hosting.session.city', { city: s.city.name })}</Body> : null}
      {s.venue ? <Body>{t('hosting.session.venue', { venue: s.venue.name })}</Body> : null}
      <Body>
        {t('hosting.session.format', { format: formatLabel }) +
          (s.format.targetBracket
            ? ` · ${t('hosting.session.bracket', { value: s.format.targetBracket })}`
            : '')}
      </Body>
      {s.groups.map((g) => (
        <Body key={g.index} muted>
          {t('hosting.session.groups', { index: g.index, assigned: g.assigned, size: g.size })}
        </Body>
      ))}
      {s.description ? <Body>{s.description}</Body> : null}
      <Body muted>{t('hosting.session.privacy')}</Body>

      {isHost ? (
        <>
          <Body testID="session-host-plays">
            {t(
              s.hostParticipates ? 'hosting.session.hostPlays' : 'hosting.session.hostDoesNotPlay',
            )}
          </Body>
          {open ? (
            <Button
              testID="session-toggle-play"
              variant="secondary"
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
          {s.lifecycle === 'draft' ? (
            <>
              <Body muted>{t('hosting.session.publishNote')}</Body>
              <Button
                testID="session-publish"
                label={t('hosting.session.publish')}
                busy={act.isPending}
                onPress={() =>
                  act.mutate((token, current) => api.publish(token, current.id, current.version))
                }
              />
            </>
          ) : null}
          {open ? (
            <>
              <Button
                testID="session-show-address"
                variant="secondary"
                label={t('hosting.session.showAddress')}
                onPress={() => setShowAddress(true)}
              />
              {location.data ? (
                <Body testID="session-address">
                  {t('hosting.session.address', { address: location.data.address })}
                </Body>
              ) : null}
              <Button
                testID="session-cancel"
                variant="secondary"
                label={t('hosting.session.cancel')}
                busy={act.isPending}
                onPress={() => act.mutate((token, current) => api.cancel(token, current.id))}
              />
            </>
          ) : null}
        </>
      ) : null}
      <ErrorText message={error} />
    </Screen>
  );
}

/** Hosted games list (active). */
export function HostedSessionsScreen() {
  const { t } = useTranslation();
  const { api, authorized } = useHosting();
  const colors = useColors();
  const mine = useQuery({
    queryKey: hostingKeys.mine,
    queryFn: () => authorized((token) => api.mySessions(token)),
  });
  return (
    <Screen testID="hosted-screen">
      <Title>{t('hosting.mine.title')}</Title>
      {mine.isPending ? <ActivityIndicator /> : null}
      {mine.error ? <ErrorText message={hostingErrorMessage(mine.error, t)} /> : null}
      {mine.data?.length === 0 ? <Body muted>{t('hosting.mine.empty')}</Body> : null}
      {mine.data?.map((s, index) => (
        <Link
          key={s.id}
          href={`/sessions/${s.id}`}
          testID={`hosted-session-${index}`}
          style={[styles.row, { borderColor: colors.border, color: colors.text }]}
        >
          {`${s.title} · ${t(`hosting.session.lifecycle.${s.lifecycle as 'draft'}`)} · ${t(
            'hosting.mine.seats',
            { available: s.availableSeats, capacity: s.capacity },
          )}`}
        </Link>
      ))}
      <Link href="/host" testID="hosted-new" style={[styles.link, { color: colors.primary }]}>
        {t('hosting.links.host')}
      </Link>
    </Screen>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: spacing.lg, gap: spacing.md },
  title: typography.title,
  body: typography.body,
  link: { ...typography.body, fontWeight: '600', paddingVertical: spacing.sm },
  card: { gap: spacing.xs },
  row: {
    ...typography.body,
    minHeight: MIN_TOUCH_TARGET,
    borderWidth: 2,
    borderRadius: radius.md,
    padding: spacing.md,
    justifyContent: 'center',
  },
});
