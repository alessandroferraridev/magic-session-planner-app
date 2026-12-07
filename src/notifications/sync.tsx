import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef } from 'react';
import { AppState } from 'react-native';
import type { Operation, Session, SessionCard } from '@/api/hosting-api';
import { createSyncApi, type Notification, type Snapshot } from '@/api/sync-api';
import { getInstallationId } from '@/auth/device-secrets';
import { useAuth } from '@/auth/AuthProvider';
import { apiBaseUrl } from '@/config/env';
import { secureStorage } from '@/storage/secure-storage';
import {
  configureForegroundPresentation,
  expoPushToken,
  onPushOpened,
  onPushReceived,
  pushPermission,
  pushPlatform,
  pushSupported,
  requestPushPermission,
  type PushData,
  type PushPermission,
} from './push-device';

export const syncKeys = {
  snapshot: ['snapshot'] as const,
  push: ['push-preference'] as const,
};

const PUSH_PREFERENCE_KEY = 'push-preference';

export function useSyncApi() {
  const { client } = useAuth();
  const api = useMemo(() => createSyncApi(apiBaseUrl), []);
  const authorized = useMemo(() => client.authorized.bind(client), [client]);
  return { api, authorized };
}

export type OperationOutcome = Pick<Operation, 'operationId' | 'status' | 'errorCode'>;
const operationListeners = new Set<(outcome: OperationOutcome) => void>();

/** Terminal command outcomes from pushes and snapshots (delivery-and-recovery.md). */
export function onOperationOutcome(listener: (outcome: OperationOutcome) => void) {
  operationListeners.add(listener);
  return () => void operationListeners.delete(listener);
}

function emitOperationOutcome(outcome: OperationOutcome) {
  if (
    outcome.status !== 'succeeded' &&
    outcome.status !== 'rejected' &&
    outcome.status !== 'expired'
  )
    return;
  operationListeners.forEach((listener) => listener(outcome));
}

/** Copies the snapshot into the lists it covers and resolves finished commands. */
export function applySnapshot(queryClient: QueryClient, snapshot: Snapshot) {
  queryClient.setQueryData(['my-sessions'], snapshot.hosted);
  queryClient.setQueryData(['my-sessions', 'requested'], snapshot.requested);
  queryClient.setQueryData(['my-sessions', 'confirmed'], snapshot.confirmed);
  snapshot.operations.forEach(emitOperationOutcome);
}

type Projection = Notification['session'];
const LISTS = [
  ['my-sessions'],
  ['my-sessions', 'requested'],
  ['my-sessions', 'confirmed'],
] as const;
const stale = (queryClient: QueryClient, queryKey: readonly unknown[]) =>
  void queryClient.invalidateQueries({ queryKey, refetchType: 'none' });

/** Fields a push projection carries (the city is only its name there). */
const fields = (p: Projection) => ({
  title: p.title,
  lifecycle: p.lifecycle,
  startsAt: p.startsAt,
  timezone: p.timezone,
  availableSeats: p.availableSeats,
});

/** Own seat after an event about it (the detail keeps its other fields). */
function ownSeat(session: Session, type: unknown): Partial<Session> {
  const own = session.ownParticipation;
  if (!own) return {};
  if (type === 'request.approved')
    return { viewerRole: 'participant', ownParticipation: { ...own, status: 'approved' } };
  if (type === 'request.rejected')
    return { viewerRole: 'visitor', ownParticipation: { ...own, status: 'rejected' } };
  if (type === 'membership.ended')
    return { viewerRole: 'visitor', ownParticipation: { ...own, status: 'withdrawn' } };
  return {};
}

/**
 * Applies a push to the local state without any request (product-scope.md:
 * listeners update the UI from safe versioned payloads; no per-push fetch).
 * Older or repeated payloads change nothing; what a payload cannot carry is
 * marked stale and reloads on the next explicit navigation.
 */
export function applyPush(queryClient: QueryClient, data: PushData) {
  if (data.type === 'operation.completed') {
    const operation = data.operation as OperationOutcome | undefined;
    if (operation) emitOperationOutcome(operation);
    return;
  }
  const revision = typeof data.revision === 'number' ? data.revision : null;
  const snapshot = queryClient.getQueryData<Snapshot>(syncKeys.snapshot);
  if (snapshot && revision !== null && revision <= snapshot.watermark) return;
  const projection = data.session as Projection | undefined;
  const id = sessionIdOf(data);
  if (projection?.id) {
    queryClient.setQueryData<Session>(['session', projection.id], (current) =>
      current && projection.version >= current.version
        ? {
            ...current,
            ...fields(projection),
            confirmedPlayers: current.capacity - projection.availableSeats,
            version: projection.version,
            ...ownSeat(current, data.type),
          }
        : current,
    );
    for (const key of LISTS) {
      queryClient.setQueryData<SessionCard[]>([...key], (list) =>
        list?.map((card) =>
          card.id === projection.id
            ? {
                ...card,
                ...fields(projection),
                confirmedPlayers: card.capacity - projection.availableSeats,
              }
            : card,
        ),
      );
    }
  }
  if (id) {
    stale(queryClient, ['session', id]);
    stale(queryClient, ['session-participants', id]);
    if (data.type === 'session.cancelled' || data.type === 'membership.ended') {
      // Access to the exact place ended: drop it from memory.
      queryClient.removeQueries({ queryKey: ['session-location', id] });
    }
  }
  for (const key of LISTS) stale(queryClient, [...key]);
  const note = data.notification as Partial<Notification> | undefined;
  if (snapshot && note?.id && projection && typeof data.eventId === 'string') {
    if (snapshot.inbox.items.some((item) => item.id === note.id)) return;
    const entry = {
      id: note.id,
      eventId: data.eventId,
      revision: revision ?? 0,
      type: note.type ?? (data.type as Notification['type']),
      session: projection,
      actorName: note.actorName ?? null,
      createdAt: note.createdAt ?? new Date().toISOString(),
      readAt: null,
    } as Notification;
    queryClient.setQueryData<Snapshot>(syncKeys.snapshot, {
      ...snapshot,
      watermark: Math.max(snapshot.watermark, revision ?? snapshot.watermark),
      inbox: {
        ...snapshot.inbox,
        unreadCount: snapshot.inbox.unreadCount + 1,
        items: [entry, ...snapshot.inbox.items],
      },
    });
  } else if (note?.id) {
    stale(queryClient, syncKeys.snapshot);
  }
}

function sessionIdOf(data: PushData): string | null {
  const session = data.session as { id?: unknown } | undefined;
  const invalidate = data.invalidate as { id?: unknown } | undefined;
  const operation = data.operation as { targetId?: unknown } | undefined;
  const id = session?.id ?? invalidate?.id ?? operation?.targetId;
  return typeof id === 'string' ? id : null;
}

/** Push preference of this installation, remembered on the device. */
export async function pushPreference(): Promise<'on' | 'off' | null> {
  const value = await secureStorage.get(PUSH_PREFERENCE_KEY);
  return value === 'on' || value === 'off' ? value : null;
}

/**
 * Registers (on) or keeps without sending (off) this installation's push
 * association. Turning on asks the system permission; a denial leaves the
 * in-app inbox, refreshed on entry and on explicit actions.
 */
export async function setPushPreference(
  api: ReturnType<typeof createSyncApi>,
  authorized: <T>(call: (token: string) => Promise<T>) => Promise<T>,
  enabled: boolean,
): Promise<PushPermission> {
  if (!pushSupported) return 'denied';
  const permission = enabled ? await requestPushPermission() : await pushPermission();
  if (enabled && permission !== 'granted') return permission;
  const installationId = await getInstallationId();
  if (permission === 'granted') {
    const token = await expoPushToken();
    await authorized((access) =>
      api.registerPush(access, installationId, { token, platform: pushPlatform, enabled }),
    );
  }
  await secureStorage.set(PUSH_PREFERENCE_KEY, enabled ? 'on' : 'off');
  return permission;
}

/**
 * Signed-in data flow without polling: the snapshot loads on entry and when
 * the app returns to the foreground; pushes are applied locally without a
 * request, and a tapped notification opens its game.
 */
export function SyncBridge() {
  const { api, authorized } = useSyncApi();
  const queryClient = useQueryClient();
  const router = useRouter();
  const snapshot = useQuery({
    queryKey: syncKeys.snapshot,
    queryFn: () => authorized((token) => api.snapshot(token)),
  });
  const { refetch } = snapshot;

  useEffect(() => {
    if (snapshot.data) applySnapshot(queryClient, snapshot.data);
  }, [snapshot.data, queryClient]);

  const state = useRef(AppState.currentState);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (state.current !== 'active' && next === 'active') void refetch();
      state.current = next;
    });
    return () => sub.remove();
  }, [refetch]);

  // Once per signed-in start: refresh a granted registration (the token may change).
  useEffect(() => {
    if (!pushSupported) return;
    configureForegroundPresentation();
    void (async () => {
      try {
        if ((await pushPreference()) === 'on' && (await pushPermission()) === 'granted') {
          await setPushPreference(api, authorized, true);
        }
      } catch {
        // Registration is retried on the next start; the inbox still works.
      }
    })();
  }, [api, authorized]);

  const navigate = useRef(router);
  useEffect(() => {
    navigate.current = router;
  });
  useEffect(() => {
    if (!pushSupported) return;
    const stopReceived = onPushReceived((data) => applyPush(queryClient, data));
    const stopOpened = onPushOpened((data) => {
      const id = sessionIdOf(data);
      if (id) navigate.current.push(`/sessions/${id}`);
    });
    return () => {
      stopReceived();
      stopOpened();
    };
  }, [queryClient]);

  return null;
}
