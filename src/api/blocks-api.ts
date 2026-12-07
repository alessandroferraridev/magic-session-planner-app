import type { components, paths } from '@/api/generated/openapi';
import { ApiError, requestJson } from '@/api/http-client';

type Schemas = components['schemas'];
export type Block = Schemas['BlockDto'];
export type BlockPage = Schemas['BlockPageDto'];

// Compile-time checks that these routes exist in the generated contract.
const ROUTES = {
  blocks: '/v1/me/blocks',
  block: '/v1/me/blocks/{userId}',
} as const satisfies Record<string, keyof paths>;

const withUser = (userId: string) => ROUTES.block.replace('{userId}', encodeURIComponent(userId));

/** Directed user blocks (product-scope.md "Blocking"). */
export function createBlocksApi(baseUrl: string | null) {
  return {
    async list(token: string, before?: string) {
      const query = before ? `?before=${encodeURIComponent(before)}` : '';
      const body = await requestJson(baseUrl, `${ROUTES.blocks}${query}`, { accessToken: token });
      if (!body || typeof body !== 'object' || !('items' in body)) {
        throw new ApiError('invalid-response');
      }
      return body as BlockPage;
    },
    /** Blocks and applies the safety effects at once; idempotent. */
    async block(token: string, userId: string) {
      return (await requestJson(baseUrl, withUser(userId), {
        method: 'PUT',
        accessToken: token,
        acceptStatuses: [200],
      })) as Block;
    },
    /** Removes the block; seats and address access are not restored. */
    async unblock(token: string, userId: string) {
      await requestJson(baseUrl, withUser(userId), {
        method: 'DELETE',
        accessToken: token,
        acceptStatuses: [204],
      });
    },
  };
}
