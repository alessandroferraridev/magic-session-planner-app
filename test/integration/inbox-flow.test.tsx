import { act, render, screen, userEvent, waitFor } from '@testing-library/react-native';
import type { AuthApi } from '@/auth/auth-api';
import type { AuthClient } from '@/auth/auth-client';
import { AuthProvider } from '@/auth/AuthProvider';
import { InboxScreen } from '@/features/inbox/InboxScreen';
import { PushSetting } from '@/features/inbox/PushSetting';
import { OperationNotice } from '@/features/participation/ParticipationScreens';
import { createI18n } from '@/i18n';
import { SyncBridge } from '@/notifications/sync';
import { Providers } from '@/providers/AppProviders';
import { createQueryClient } from '@/query/query-client';
import { fakeResponse } from '../support/fetch';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, replace: jest.fn(), back: jest.fn(), canGoBack: () => true }),
}));
jest.mock('@/config/env', () => ({ apiBaseUrl: 'https://api.test' }));

const mockStore = new Map<string, string>();
jest.mock('@/storage/secure-storage', () => ({
  secureStorage: {
    get: async (k: string) => mockStore.get(k) ?? null,
    set: async (k: string, v: string) => void mockStore.set(k, v),
    remove: async (k: string) => void mockStore.delete(k),
  },
}));

const mockDevice = {
  permission: 'undetermined' as 'granted' | 'denied' | 'undetermined',
  answer: 'granted' as 'granted' | 'denied',
  received: null as null | ((data: Record<string, unknown>) => void),
  opened: null as null | ((data: Record<string, unknown>) => void),
};
jest.mock('@/notifications/push-device', () => ({
  pushSupported: true,
  pushPlatform: 'android',
  pushPermission: async () => mockDevice.permission,
  requestPushPermission: async () => {
    mockDevice.permission = mockDevice.answer;
    return mockDevice.answer;
  },
  expoPushToken: async () => 'ExponentPushToken[test]',
  configureForegroundPresentation: () => undefined,
  onPushReceived: (l: (data: Record<string, unknown>) => void) => {
    mockDevice.received = l;
    return () => undefined;
  },
  onPushOpened: (l: (data: Record<string, unknown>) => void) => {
    mockDevice.opened = l;
    return () => undefined;
  },
}));

const projection = { id: 'session-1', title: 'Commander night' };
const note = (id: string, type: string, readAt: string | null = null) => ({
  id,
  eventId: `event-${id}`,
  revision: 1,
  type,
  session: {
    ...projection,
    lifecycle: 'published',
    startsAt: '2026-12-24T19:00:00Z',
    timezone: 'Europe/Rome',
    city: { id: 'city-1', name: 'Milan', countryCode: 'IT' },
    version: 2,
    availableSeats: 2,
  },
  actorName: 'Liliana',
  createdAt: '2026-12-03T10:00:00Z',
  readAt,
});

const card = (id: string, title: string) => ({ id, title });

function snapshot(patch: Record<string, unknown> = {}) {
  return {
    serverTime: '2026-12-03T10:00:00Z',
    userId: 'user-1',
    watermark: 7,
    hosted: [card('h-1', 'Hosted')],
    requested: [card('r-1', 'Requested')],
    confirmed: [],
    inbox: {
      items: [note('n-1', 'request.received'), note('n-2', 'request.approved', '2026-12-03')],
      unreadCount: 1,
      nextCursor: 'cursor-1',
    },
    operations: [],
    ...patch,
  };
}

type Route = (body: unknown) => { status: number; body?: unknown };
let routes: Record<string, Route>;
let calls: { key: string; body: unknown }[];
let fetchMock: jest.SpiedFunction<typeof fetch>;
let queryClient: ReturnType<typeof createQueryClient>;

beforeEach(() => {
  calls = [];
  mockStore.clear();
  mockStore.set('installation-id', 'install-1');
  mockPush.mockReset();
  Object.assign(mockDevice, {
    permission: 'undetermined',
    answer: 'granted',
    received: null,
    opened: null,
  });
  routes = {
    'GET /v1/me/snapshot': () => ({ status: 200, body: snapshot() }),
    'GET /v1/me/notifications': () => ({
      status: 200,
      body: {
        items: [note('n-3', 'session.cancelled', '2026-12-01')],
        unreadCount: 1,
        nextCursor: null,
      },
    }),
    'PATCH /v1/me/notifications/n-1': () => ({
      status: 200,
      body: {
        notification: note('n-1', 'request.received', '2026-12-03T11:00:00Z'),
        unreadCount: 0,
      },
    }),
    'PUT /v1/me/push-devices/install-1': (body) => ({
      status: 200,
      body: {
        installationId: 'install-1',
        platform: 'android',
        enabled: (body as { enabled: boolean }).enabled,
        tokenValid: true,
        lastSeenAt: '2026-12-03T10:00:00Z',
      },
    }),
  };
  fetchMock = jest.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    const key = `${init?.method ?? 'GET'} ${url.pathname}`;
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ key: `${key}${url.search}`, body });
    const route = routes[key];
    if (!route) return fakeResponse({ status: 404, body: { code: 'NOT_FOUND' } });
    return fakeResponse(route(body));
  });
});

afterEach(() => {
  fetchMock.mockRestore();
  queryClient.clear();
});

function renderScreen(ui: React.ReactElement) {
  const client = {
    authorized: <T,>(call: (token: string) => Promise<T>) => call('access-1'),
    getState: () => ({ status: 'signed-in', userId: 'user-1', onboardingComplete: true }),
    subscribe: () => () => undefined,
  } as unknown as AuthClient;
  queryClient = createQueryClient();
  return render(
    <Providers queryClient={queryClient} i18n={createI18n('en')}>
      <AuthProvider value={{ client, api: {} as AuthApi }}>{ui}</AuthProvider>
    </Providers>,
  );
}

describe('inbox and push', () => {
  it('lists notifications, marks one read when opened and loads older ones', async () => {
    await renderScreen(<InboxScreen />);
    expect(await screen.findByText('1 unread')).toBeOnTheScreen();
    expect(
      screen.getByLabelText('New request · new. Liliana asked to join Commander night'),
    ).toBeOnTheScreen();
    expect(
      screen.getByLabelText('Request approved. You are in: Commander night'),
    ).toBeOnTheScreen();
    const user = userEvent.setup();

    await user.press(screen.getByTestId('inbox-item-0'));
    expect(mockPush).toHaveBeenCalledWith('/sessions/session-1');
    expect(await screen.findByText('0 unread')).toBeOnTheScreen();
    expect(calls.find((c) => c.key === 'PATCH /v1/me/notifications/n-1')?.body).toEqual({
      read: true,
    });

    await user.press(screen.getByRole('button', { name: 'Show older' }));
    expect(
      await screen.findByLabelText('Game cancelled. Commander night was cancelled'),
    ).toBeOnTheScreen();
    expect(calls.some((c) => c.key === 'GET /v1/me/notifications?before=cursor-1&limit=20')).toBe(
      true,
    );
    expect(screen.queryByRole('button', { name: 'Show older' })).not.toBeOnTheScreen();
  });

  it('shows an empty inbox', async () => {
    routes['GET /v1/me/snapshot'] = () => ({
      status: 200,
      body: snapshot({ inbox: { items: [], unreadCount: 0, nextCursor: null } }),
    });
    await renderScreen(<InboxScreen />);
    expect(
      await screen.findByText(
        'No notifications yet. Requests, approvals and changes to your games appear here.',
      ),
    ).toBeOnTheScreen();
  });

  it('turns push on and off for this installation', async () => {
    await renderScreen(<PushSetting />);
    const user = userEvent.setup();
    // The button is busy until the device state has loaded.
    expect(
      await screen.findByText('Push notifications are off for this device.'),
    ).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Turn on notifications' }));
    expect(await screen.findByText('Push notifications are on for this device.')).toBeOnTheScreen();
    expect(calls.find((c) => c.key === 'PUT /v1/me/push-devices/install-1')?.body).toEqual({
      token: 'ExponentPushToken[test]',
      platform: 'android',
      enabled: true,
    });

    await user.press(screen.getByRole('button', { name: 'Turn off notifications' }));
    expect(
      await screen.findByText('Push notifications are off for this device.'),
    ).toBeOnTheScreen();
    expect(calls.filter((c) => c.key === 'PUT /v1/me/push-devices/install-1').at(-1)?.body).toEqual(
      { token: 'ExponentPushToken[test]', platform: 'android', enabled: false },
    );
  });

  it('explains a denied permission and registers nothing', async () => {
    mockDevice.answer = 'denied';
    await renderScreen(<PushSetting />);
    const user = userEvent.setup();
    // The button is busy until the device state has loaded.
    expect(
      await screen.findByText('Push notifications are off for this device.'),
    ).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Turn on notifications' }));
    expect(
      await screen.findByText(
        'Notifications are blocked in the system settings. You can still open Notifications in the app.',
      ),
    ).toBeOnTheScreen();
    expect(calls.some((c) => c.key.startsWith('PUT'))).toBe(false);
  });

  it('applies the snapshot, refreshes a granted registration and follows pushes', async () => {
    mockStore.set('push-preference', 'on');
    mockDevice.permission = 'granted';
    await renderScreen(<SyncBridge />);
    await waitFor(() =>
      expect(queryClient.getQueryData(['my-sessions', 'requested'])).toEqual([
        card('r-1', 'Requested'),
      ]),
    );
    expect(queryClient.getQueryData(['my-sessions'])).toEqual([card('h-1', 'Hosted')]);
    await waitFor(() =>
      expect(calls.some((c) => c.key === 'PUT /v1/me/push-devices/install-1')).toBe(true),
    );

    const requests = calls.length;
    const event = (revision: number, id = 'n-9') => ({
      eventId: `event-${id}`,
      scope: 'user',
      revision,
      type: 'request.received',
      notification: {
        id,
        type: 'request.received',
        actorName: 'Chandra',
        createdAt: '2026-12-07T10:00:00Z',
      },
      session: { ...note('x', 'request.received').session, availableSeats: 1, version: 3 },
    });
    // A newer event is applied locally: inbox, unread count, lists.
    queryClient.setQueryData(['session', 'session-1'], {
      id: 'session-1',
      title: 'Old title',
      capacity: 4,
      availableSeats: 2,
      confirmedPlayers: 2,
      version: 2,
      ownParticipation: null,
    });
    await act(async () => mockDevice.received?.(event(8)));
    const snap = queryClient.getQueryData<{
      inbox: { unreadCount: number; items: { id: string }[] };
    }>(['snapshot']);
    expect(snap?.inbox.unreadCount).toBe(2);
    expect(snap?.inbox.items[0]?.id).toBe('n-9');
    expect(queryClient.getQueryData(['session', 'session-1'])).toMatchObject({
      title: 'Commander night',
      availableSeats: 1,
      confirmedPlayers: 3,
      version: 3,
    });
    // Repeated and older events change nothing.
    await act(async () => mockDevice.received?.(event(8)));
    await act(async () => mockDevice.received?.(event(5, 'n-old')));
    expect(
      queryClient.getQueryData<{ inbox: { unreadCount: number } }>(['snapshot'])?.inbox.unreadCount,
    ).toBe(2);
    // No request per push.
    expect(calls.slice(requests).map((c) => c.key)).toEqual([]);

    await act(async () => mockDevice.opened?.({ invalidate: { resource: 'session', id: 's-9' } }));
    expect(mockPush).toHaveBeenCalledWith('/sessions/s-9');
  });

  it('settles an accepted command from a push without a request', async () => {
    const onSettled = jest.fn();
    await renderScreen(
      <>
        <SyncBridge />
        <OperationNotice
          operation={{
            operationId: 'op-1',
            action: 'session.request',
            targetId: 'session-1',
            status: 'queued',
            revision: 1,
            syncRevision: null,
            acceptedAt: '2026-12-03T10:00:00Z',
            executionDeadlineAt: '2026-12-03T10:02:00Z',
            completedAt: null,
            errorCode: null,
            result: null,
            serverTime: '2026-12-03T10:00:10Z',
          }}
          onSettled={onSettled}
        />
      </>,
    );
    expect(await screen.findByText('In progress: the server has your request.')).toBeOnTheScreen();
    await waitFor(() => expect(mockDevice.received).not.toBeNull());
    await act(async () =>
      mockDevice.received?.({
        type: 'operation.completed',
        operation: { operationId: 'op-1', status: 'rejected', errorCode: 'TABLE_FULL' },
      }),
    );
    expect(onSettled).toHaveBeenCalledWith({
      ok: false,
      message: 'There are no seats left for you.',
    });
    expect(calls.some((c) => c.key.startsWith('GET /v1/me/operations'))).toBe(false);
  });
});
