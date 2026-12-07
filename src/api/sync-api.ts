import type { components, paths } from '@/api/generated/openapi';
import { ApiError, requestJson } from '@/api/http-client';

type Schemas = components['schemas'];
export type Snapshot = Schemas['SnapshotDto'];
export type Notification = Schemas['NotificationDto'];
export type InboxPage = Schemas['InboxPageDto'];
export type PushDevice = Schemas['PushDeviceDto'];
export type PushPlatform = Schemas['RegisterPushDeviceDto']['platform'];

// Compile-time checks that these routes exist in the generated contract.
const ROUTES = {
  snapshot: '/v1/me/snapshot',
  notifications: '/v1/me/notifications',
  notification: '/v1/me/notifications/{id}',
  pushDevice: '/v1/me/push-devices/{installationId}',
} as const satisfies Record<string, keyof paths>;

function object<T>(value: unknown, key: string): T {
  if (!value || typeof value !== 'object' || !(key in value)) {
    throw new ApiError('invalid-response');
  }
  return value as T;
}

const withParam = (route: string, name: string, value: string) =>
  route.replace(`{${name}}`, encodeURIComponent(value));

/** Entry snapshot, inbox and push registration (roadmap step 5). */
export function createSyncApi(baseUrl: string | null) {
  return {
    /** One consistent view on entry and re-entry; never on a timer. */
    async snapshot(token: string) {
      return object<Snapshot>(
        await requestJson(baseUrl, ROUTES.snapshot, { accessToken: token }),
        'watermark',
      );
    },
    /** Older inbox entries on explicit scroll. */
    async notifications(token: string, before: string) {
      return object<InboxPage>(
        await requestJson(
          baseUrl,
          `${ROUTES.notifications}?before=${encodeURIComponent(before)}&limit=20`,
          { accessToken: token },
        ),
        'items',
      );
    },
    async markRead(token: string, id: string) {
      return object<Schemas['ReadResultDto']>(
        await requestJson(baseUrl, withParam(ROUTES.notification, 'id', id), {
          method: 'PATCH',
          accessToken: token,
          body: { read: true },
          acceptStatuses: [200],
        }),
        'notification',
      );
    },
    async registerPush(
      token: string,
      installationId: string,
      input: { token: string; platform: PushPlatform; enabled: boolean },
    ) {
      return object<PushDevice>(
        await requestJson(baseUrl, withParam(ROUTES.pushDevice, 'installationId', installationId), {
          method: 'PUT',
          accessToken: token,
          body: input,
          acceptStatuses: [200],
        }),
        'installationId',
      );
    },
    async unregisterPush(token: string, installationId: string) {
      await requestJson(baseUrl, withParam(ROUTES.pushDevice, 'installationId', installationId), {
        method: 'DELETE',
        accessToken: token,
        acceptStatuses: [204],
      });
    },
  };
}

export type SyncApi = ReturnType<typeof createSyncApi>;
