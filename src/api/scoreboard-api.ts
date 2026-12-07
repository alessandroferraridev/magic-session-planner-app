import type { components, paths } from '@/api/generated/openapi';
import { ApiError, requestJson } from '@/api/http-client';

type Schemas = components['schemas'];
export type Scoreboard = Schemas['ScoreboardDto'];
export type Game = Schemas['GameDto'];
export type GameSide = Schemas['GameSideDto'];
export type GameMember = Schemas['GameMemberDto'];
export type SessionGuest = Schemas['SessionGuestDto'];
export type ScoreboardPlayer = Schemas['ScoreboardPlayerDto'];
export type SummaryRow = Schemas['SummaryRowDto'];
export type CreateGame = Schemas['CreateGameRequestDto'];
export type AdjustmentChange = Schemas['AdjustmentChangeDto'];
export type UpdateGame = Schemas['UpdateGameRequestDto'];

// Compile-time checks that these routes exist in the generated contract.
const ROUTES = {
  games: '/v1/sessions/{id}/games',
  game: '/v1/sessions/{id}/games/{gameId}',
  adjustments: '/v1/sessions/{id}/games/{gameId}/adjustments',
  guests: '/v1/sessions/{id}/guests',
  guest: '/v1/sessions/{id}/guests/{guestId}',
} as const satisfies Record<string, keyof paths>;

const path = (route: string, params: Record<string, string>) =>
  route.replace(/\{(\w+)\}/g, (_, key: string) => encodeURIComponent(params[key] ?? ''));

function object<T>(value: unknown, key: string): T {
  if (!value || typeof value !== 'object' || !(key in value)) {
    throw new ApiError('invalid-response');
  }
  return value as T;
}

/** Session games, scoreboards and guests (roadmap step 5c). */
export function createScoreboardApi(baseUrl: string | null) {
  return {
    async scoreboard(token: string, id: string) {
      return object<Scoreboard>(
        await requestJson(baseUrl, path(ROUTES.games, { id }), { accessToken: token }),
        'games',
      );
    },
    async game(token: string, id: string, gameId: string) {
      return object<Game>(
        await requestJson(baseUrl, path(ROUTES.game, { id, gameId }), { accessToken: token }),
        'sides',
      );
    },
    async createGame(token: string, id: string, idempotencyKey: string, input: CreateGame) {
      return object<Game>(
        await requestJson(baseUrl, path(ROUTES.games, { id }), {
          method: 'POST',
          accessToken: token,
          body: input,
          headers: { 'Idempotency-Key': idempotencyKey },
          acceptStatuses: [201],
        }),
        'sides',
      );
    },
    async adjust(
      token: string,
      id: string,
      gameId: string,
      operationId: string,
      changes: AdjustmentChange[],
    ) {
      return object<Game>(
        await requestJson(baseUrl, path(ROUTES.adjustments, { id, gameId }), {
          method: 'POST',
          accessToken: token,
          body: { operationId, changes },
          acceptStatuses: [200],
        }),
        'sides',
      );
    },
    async updateGame(token: string, id: string, gameId: string, input: UpdateGame) {
      return object<Game>(
        await requestJson(baseUrl, path(ROUTES.game, { id, gameId }), {
          method: 'PATCH',
          accessToken: token,
          body: input,
          acceptStatuses: [200],
        }),
        'sides',
      );
    },
    async addGuest(token: string, id: string, displayName: string) {
      return object<SessionGuest>(
        await requestJson(baseUrl, path(ROUTES.guests, { id }), {
          method: 'POST',
          accessToken: token,
          body: { displayName },
          acceptStatuses: [201],
        }),
        'id',
      );
    },
    async renameGuest(token: string, id: string, guestId: string, displayName: string) {
      return object<SessionGuest>(
        await requestJson(baseUrl, path(ROUTES.guest, { id, guestId }), {
          method: 'PATCH',
          accessToken: token,
          body: { displayName },
          acceptStatuses: [200],
        }),
        'id',
      );
    },
    async deleteGuest(token: string, id: string, guestId: string) {
      await requestJson(baseUrl, path(ROUTES.guest, { id, guestId }), {
        method: 'DELETE',
        accessToken: token,
        acceptStatuses: [204],
      });
    },
  };
}

export type ScoreboardApi = ReturnType<typeof createScoreboardApi>;
