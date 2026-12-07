import * as Crypto from 'expo-crypto';
import type { components, paths } from '@/api/generated/openapi';
import { ApiError, requestJson } from '@/api/http-client';

type Schemas = components['schemas'];
export type AddressCandidate = Schemas['AddressCandidateDto'];
export type Venue = Schemas['VenueDto'];
export type CreateVenue = Schemas['CreateVenueRequestDto'];
export type FormatCatalogue = Schemas['FormatCatalogueDto'];
export type FormatDefinition = Schemas['FormatDefinitionDto'];
export type RulesProfile = Schemas['RulesProfileDto'];
export type Session = Schemas['SessionDto'];
export type SessionCard = Schemas['SessionCardDto'];
export type SessionLocation = Schemas['SessionLocationDto'];
export type CreateSession = Schemas['CreateSessionRequestDto'];
export type UpdateSession = Schemas['UpdateSessionRequestDto'];
export type DiscoverySearch = Schemas['DiscoverySearchRequestDto'];
export type DiscoveryResult = Schemas['DiscoverySearchResponseDto'];
export type DiscoveryCard = Schemas['DiscoveryCardDto'];
export type Operation = Schemas['OperationDto'];
export type Participant = Schemas['ParticipantDto'];
export type ParticipantList = Schemas['ParticipantListDto'];
export type ParticipationResult = Schemas['ParticipationResultDto'];
export type Decision = Schemas['DecideRequestDto']['decision'];
export type SeatPreference = Omit<Schemas['RequestSeatDto'], 'expectedVersion'>;
export type SlotAssignment = Schemas['SlotDto'];
export type MySessionsRole = 'hosted' | 'requested' | 'confirmed';

/**
 * A command answered either with its result or, when the outcome is not ready
 * within the server wait, with an accepted operation (HTTP 202). An accepted
 * operation never means the effect happened.
 */
export type CommandReply<T> =
  { kind: 'done'; value: T } | { kind: 'accepted'; operation: Operation };

// Compile-time checks that these routes exist in the generated contract.
const ROUTES = {
  locationSearch: '/v1/locations/search',
  myVenues: '/v1/venues/mine',
  venues: '/v1/venues',
  formats: '/v1/formats',
  sessions: '/v1/sessions',
  session: '/v1/sessions/{id}',
  publish: '/v1/sessions/{id}/publish',
  cancel: '/v1/sessions/{id}/cancel',
  location: '/v1/sessions/{id}/location',
  mySessions: '/v1/me/sessions',
  discovery: '/v1/discovery/search',
  requests: '/v1/sessions/{id}/requests',
  request: '/v1/sessions/{id}/requests/{requestId}',
  participation: '/v1/sessions/{id}/participation',
  participants: '/v1/sessions/{id}/participants',
  operation: '/v1/me/operations/{id}',
} as const satisfies Record<string, keyof paths>;

const withId = (route: string, id: string) => route.replace('{id}', encodeURIComponent(id));

function reply<T>(value: unknown, key: string): CommandReply<T> {
  if (value && typeof value === 'object' && 'operationId' in value) {
    return { kind: 'accepted', operation: value as Operation };
  }
  return { kind: 'done', value: object<T>(value, key) };
}

function object<T>(value: unknown, key: string): T {
  if (!value || typeof value !== 'object' || !(key in value)) {
    throw new ApiError('invalid-response');
  }
  return value as T;
}

/** UUIDv7 (RFC 9562) from the current time and secure random bytes. */
export function uuidV7(now = Date.now(), random: (n: number) => Uint8Array = secureRandom) {
  const bytes = random(16);
  const time = now.toString(16).padStart(12, '0');
  for (let i = 0; i < 6; i++) bytes[i] = Number.parseInt(time.slice(i * 2, i * 2 + 2), 16);
  bytes[6] = ((bytes[6] as number) & 0x0f) | 0x70;
  bytes[8] = ((bytes[8] as number) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

// Hermes has no globalThis.crypto: use the native CSPRNG through expo-crypto.
function secureRandom(n: number): Uint8Array {
  return Crypto.getRandomBytes(n);
}

/** Venues, catalogue and hosted sessions (roadmap step 3). */
export function createHostingApi(baseUrl: string | null) {
  return {
    async searchLocations(token: string, query: string, language: 'en' | 'it') {
      const body = await requestJson(baseUrl, ROUTES.locationSearch, {
        method: 'POST',
        accessToken: token,
        body: { query, language },
      });
      return object<Schemas['LocationSearchResponseDto']>(body, 'results').results;
    },
    async myVenues(token: string) {
      const body = await requestJson(baseUrl, ROUTES.myVenues, { accessToken: token });
      return object<Schemas['VenueListDto']>(body, 'venues').venues;
    },
    async createVenue(token: string, input: CreateVenue) {
      return object<Venue>(
        await requestJson(baseUrl, ROUTES.venues, {
          method: 'POST',
          accessToken: token,
          body: input,
          acceptStatuses: [201],
        }),
        'id',
      );
    },
    async formats(token: string) {
      return object<FormatCatalogue>(
        await requestJson(baseUrl, ROUTES.formats, { accessToken: token }),
        'formats',
      );
    },
    async createSession(token: string, idempotencyKey: string, input: CreateSession) {
      return object<Session>(
        await requestJson(baseUrl, ROUTES.sessions, {
          method: 'POST',
          accessToken: token,
          body: input,
          headers: { 'Idempotency-Key': idempotencyKey },
          acceptStatuses: [201],
        }),
        'id',
      );
    },
    async session(token: string, id: string) {
      return object<Session>(
        await requestJson(baseUrl, withId(ROUTES.session, id), { accessToken: token }),
        'id',
      );
    },
    async updateSession(token: string, id: string, input: UpdateSession) {
      return object<Session>(
        await requestJson(baseUrl, withId(ROUTES.session, id), {
          method: 'PATCH',
          accessToken: token,
          body: input,
          acceptStatuses: [200],
        }),
        'id',
      );
    },
    async publish(token: string, id: string, expectedVersion: number) {
      return object<Session>(
        await requestJson(baseUrl, withId(ROUTES.publish, id), {
          method: 'POST',
          accessToken: token,
          body: { expectedVersion },
          acceptStatuses: [200],
        }),
        'id',
      );
    },
    async cancel(token: string, id: string) {
      return object<Session>(
        await requestJson(baseUrl, withId(ROUTES.cancel, id), {
          method: 'POST',
          accessToken: token,
          body: {},
          acceptStatuses: [200],
        }),
        'id',
      );
    },
    async location(token: string, id: string) {
      return object<SessionLocation>(
        await requestJson(baseUrl, withId(ROUTES.location, id), { accessToken: token }),
        'address',
      );
    },
    /** The position travels only in the POST body, never in the URL. */
    async discover(token: string, input: DiscoverySearch) {
      const body = await requestJson(baseUrl, ROUTES.discovery, {
        method: 'POST',
        accessToken: token,
        body: input,
      });
      return object<DiscoveryResult>(body, 'sessions');
    },
    async mySessions(
      token: string,
      status: 'active' | 'history' = 'active',
      role: MySessionsRole = 'hosted',
    ) {
      const body = await requestJson(
        baseUrl,
        `${ROUTES.mySessions}?role=${role}&status=${status}`,
        { accessToken: token },
      );
      return object<Schemas['SessionListDto']>(body, 'sessions').sessions;
    },
    /** Ask for one seat; a pending request never reserves it. */
    async requestSeat(
      token: string,
      id: string,
      idempotencyKey: string,
      expectedVersion: number,
      preference: SeatPreference = {},
    ) {
      return reply<Session>(
        await requestJson(baseUrl, withId(ROUTES.requests, id), {
          method: 'POST',
          accessToken: token,
          body: { expectedVersion, ...preference },
          headers: { 'Idempotency-Key': idempotencyKey },
          acceptStatuses: [200, 202],
        }),
        'id',
      );
    },
    /** Withdraw the own request or seat; safe to repeat. */
    async withdraw(token: string, id: string) {
      return object<Session>(
        await requestJson(baseUrl, withId(ROUTES.participation, id), {
          method: 'DELETE',
          accessToken: token,
          acceptStatuses: [200],
        }),
        'id',
      );
    },
    async participants(token: string, id: string) {
      return object<ParticipantList>(
        await requestJson(baseUrl, withId(ROUTES.participants, id), { accessToken: token }),
        'participants',
      );
    },
    async decide(
      token: string,
      id: string,
      requestId: string,
      idempotencyKey: string,
      decision: Decision,
      expectedVersion: number,
      assignment?: SlotAssignment,
    ) {
      const route = withId(ROUTES.request, id).replace(
        '{requestId}',
        encodeURIComponent(requestId),
      );
      return reply<ParticipationResult>(
        await requestJson(baseUrl, route, {
          method: 'PATCH',
          accessToken: token,
          body: { decision, expectedVersion, ...(assignment ? { assignment } : {}) },
          headers: { 'Idempotency-Key': idempotencyKey },
          acceptStatuses: [200, 202],
        }),
        'participation',
      );
    },
    /** Explicit check of an accepted command; never called on a timer. */
    async operation(token: string, operationId: string) {
      return object<Operation>(
        await requestJson(baseUrl, withId(ROUTES.operation, operationId), {
          accessToken: token,
        }),
        'operationId',
      );
    },
  };
}

export type HostingApi = ReturnType<typeof createHostingApi>;
