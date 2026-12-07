import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import type { TFunction } from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Notification, Snapshot } from '@/api/sync-api';
import type { IconName } from '@/components/Button';
import { Button } from '@/components/Button';
import { EmptyState, ListRow, Loading, Notice, Screen, ScreenTitle } from '@/components/ui';
import { hostingErrorMessage } from '@/features/hosting/hosting-errors';
import { syncKeys, useSyncApi } from '@/notifications/sync';
import type { Tone } from '@/components/ui';

const LOOK: Record<Notification['type'], { icon: IconName; tone: Tone }> = {
  'request.received': { icon: 'account-plus-outline', tone: 'primary' },
  'request.approved': { icon: 'check-circle-outline', tone: 'success' },
  'request.rejected': { icon: 'close-circle-outline', tone: 'danger' },
  'request.withdrawn': { icon: 'account-minus-outline', tone: 'warning' },
  'session.updated': { icon: 'pencil-outline', tone: 'neutral' },
  'session.cancelled': { icon: 'calendar-remove-outline', tone: 'danger' },
  'membership.ended': { icon: 'account-off-outline', tone: 'warning' },
};

export function notificationText(n: Notification, t: TFunction) {
  const actor = n.actorName ?? t('inbox.someone');
  return {
    title: t(`inbox.types.${n.type}.title`),
    body: t(`inbox.types.${n.type}.body`, { title: n.session.title, actor }),
  };
}

/** In-app inbox: the snapshot's newest entries, older pages on request. */
export function InboxScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { api, authorized } = useSyncApi();
  const [older, setOlder] = useState<Notification[]>([]);
  const [cursor, setCursor] = useState<string | null | undefined>(undefined);
  const snapshot = useQuery({
    queryKey: syncKeys.snapshot,
    queryFn: () => authorized((token) => api.snapshot(token)),
  });
  const more = useMutation({
    mutationFn: (before: string) => authorized((token) => api.notifications(token, before)),
    onSuccess: (page) => {
      setOlder((items) => [...items, ...page.items]);
      setCursor(page.nextCursor);
    },
  });
  const read = useMutation({
    mutationFn: (id: string) => authorized((token) => api.markRead(token, id)),
    onSuccess: ({ notification, unreadCount }) => {
      queryClient.setQueryData<Snapshot>(syncKeys.snapshot, (s) =>
        s
          ? {
              ...s,
              inbox: {
                ...s.inbox,
                unreadCount,
                items: s.inbox.items.map((i) => (i.id === notification.id ? notification : i)),
              },
            }
          : s,
      );
      setOlder((items) => items.map((i) => (i.id === notification.id ? notification : i)));
    },
  });

  const items = [...(snapshot.data?.inbox.items ?? []), ...older];
  const nextCursor = cursor === undefined ? snapshot.data?.inbox.nextCursor : cursor;
  const open = (n: Notification) => {
    if (!n.readAt) read.mutate(n.id);
    router.push(`/sessions/${n.session.id}`);
  };

  return (
    <Screen testID="inbox-screen" back>
      <ScreenTitle
        title={t('inbox.title')}
        subtitle={
          snapshot.data ? t('inbox.unread', { count: snapshot.data.inbox.unreadCount }) : undefined
        }
      />
      {snapshot.isPending ? <Loading /> : null}
      <Notice message={snapshot.error ? hostingErrorMessage(snapshot.error, t) : null} />
      {snapshot.data && items.length === 0 ? (
        <EmptyState icon="bell-outline" message={t('inbox.empty')} />
      ) : null}
      {items.map((n, index) => {
        const text = notificationText(n, t);
        const look = LOOK[n.type] ?? { icon: 'bell-outline', tone: 'neutral' };
        const label = n.readAt ? text.title : `${text.title} · ${t('inbox.new')}`;
        return (
          <ListRow
            key={n.id}
            testID={`inbox-item-${index}`}
            icon={n.readAt ? look.icon : 'bell-badge-outline'}
            tone={n.readAt ? 'neutral' : look.tone}
            title={label}
            subtitle={text.body}
            accessibilityLabel={`${label}. ${text.body}`}
            onPress={() => open(n)}
          />
        );
      })}
      {nextCursor ? (
        <Button
          testID="inbox-older"
          variant="ghost"
          icon="chevron-down"
          label={t('inbox.older')}
          busy={more.isPending}
          onPress={() => more.mutate(nextCursor)}
        />
      ) : null}
      <Button
        testID="inbox-refresh"
        variant="secondary"
        icon="refresh"
        label={t('inbox.refresh')}
        busy={snapshot.isFetching}
        onPress={() => {
          setOlder([]);
          setCursor(undefined);
          void snapshot.refetch();
        }}
      />
      <Notice
        message={more.error || read.error ? hostingErrorMessage(more.error ?? read.error, t) : null}
      />
    </Screen>
  );
}

/** Unread count for the tab badge (from the snapshot). */
export function useUnreadCount() {
  const { api, authorized } = useSyncApi();
  const snapshot = useQuery({
    queryKey: syncKeys.snapshot,
    queryFn: () => authorized((token) => api.snapshot(token)),
  });
  return snapshot.data?.inbox.unreadCount ?? 0;
}
