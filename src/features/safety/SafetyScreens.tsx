import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { createBlocksApi } from '@/api/blocks-api';
import { createHostingApi, type Session } from '@/api/hosting-api';
import { useAuth } from '@/auth/AuthProvider';
import { Button } from '@/components/Button';
import { confirmAction } from '@/components/confirm';
import {
  Body,
  Card,
  EmptyState,
  InfoRow,
  Loading,
  Notice,
  Screen,
  ScreenTitle,
  SectionTitle,
} from '@/components/ui';
import { apiBaseUrl } from '@/config/env';
import { hostingErrorMessage } from '@/features/hosting/hosting-errors';
import { participationKeys } from '@/features/participation/ParticipationScreens';

export const blockKeys = { list: ['blocks'] as const };

function useBlocksApi() {
  const { client } = useAuth();
  const api = useMemo(() => createBlocksApi(apiBaseUrl), []);
  const hosting = useMemo(() => createHostingApi(apiBaseUrl), []);
  const authorized = useMemo(() => client.authorized.bind(client), [client]);
  return { api, hosting, authorized, client };
}

/**
 * People in this game the viewer can block: the host and, for the host and
 * approved players, the other approved players. The effects are explained
 * before confirming, without naming who blocked whom to the other party.
 */
export function SafetyCard({ session }: { session: Session }) {
  const { t } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { api, hosting, authorized, client } = useBlocksApi();
  // The screen is signed-in only; the id just filters the viewer out.
  const auth = client.getState();
  const me = auth.status === 'signed-in' ? auth.userId : null;
  const [error, setError] = useState<string | null>(null);
  const member = session.viewerRole === 'host' || session.viewerRole === 'participant';
  const participants = useQuery({
    queryKey: participationKeys.participants(session.id),
    queryFn: () => authorized((token) => hosting.participants(token, session.id)),
    enabled: member && session.lifecycle !== 'draft',
  });
  const block = useMutation({
    mutationFn: (userId: string) => authorized((token) => api.block(token, userId)),
    onMutate: () => setError(null),
    onSuccess: async (_block, userId) => {
      await queryClient.invalidateQueries({ queryKey: blockKeys.list });
      await queryClient.invalidateQueries({ queryKey: ['my-sessions'] });
      if (userId === session.host.id) {
        // The host's games are hidden now: leave the page.
        queryClient.removeQueries({ queryKey: ['session', session.id] });
        router.back();
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ['session', session.id] });
      await queryClient.invalidateQueries({
        queryKey: participationKeys.participants(session.id),
      });
    },
    onError: (e) => setError(hostingErrorMessage(e, t)),
  });

  const people = new Map<string, string>();
  if (session.viewerRole !== 'host') {
    people.set(session.host.id, session.host.displayName ?? t('participation.players.unavailable'));
  }
  for (const p of participants.data?.participants ?? []) {
    if (p.status === 'approved' && p.userId !== me && p.userId !== session.host.id && p.displayName)
      people.set(p.userId, p.displayName);
  }
  if (people.size === 0) return null;

  const confirm = (userId: string, name: string) =>
    confirmAction({
      title: t('safety.blockTitle', { name }),
      message: t(
        session.viewerRole === 'host'
          ? 'safety.blockBodyHost'
          : userId === session.host.id
            ? 'safety.blockBodyOfHost'
            : 'safety.blockBodyPlayer',
      ),
      cancel: t('settingsScreen.cancel'),
      confirm: t('safety.block'),
      destructive: true,
      onConfirm: () => block.mutate(userId),
    });

  return (
    <Card>
      <SectionTitle icon="shield-alert-outline">{t('safety.title')}</SectionTitle>
      <Body muted>{t('safety.explain')}</Body>
      {[...people].map(([userId, name], index) => (
        <Button
          key={userId}
          testID={`block-${index}`}
          variant="ghost"
          icon="account-cancel-outline"
          label={t('safety.blockName', { name })}
          busy={block.isPending && block.variables === userId}
          onPress={() => confirm(userId, name)}
        />
      ))}
      <Notice message={error} />
    </Card>
  );
}

/** Profile → Blocked users: the own list, newest first, with Unblock. */
export function BlocksScreen() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { api, authorized } = useBlocksApi();
  const [error, setError] = useState<string | null>(null);
  const blocks = useInfiniteQuery({
    queryKey: blockKeys.list,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => authorized((token) => api.list(token, pageParam)),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
  const unblock = useMutation({
    mutationFn: (userId: string) => authorized((token) => api.unblock(token, userId)),
    onMutate: () => setError(null),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: blockKeys.list }),
    onError: (e) => setError(hostingErrorMessage(e, t)),
  });
  const items = blocks.data?.pages.flatMap((p) => p.items) ?? [];
  const confirm = (userId: string, name: string) =>
    confirmAction({
      title: t('safety.unblockTitle', { name }),
      message: t('safety.unblockBody'),
      cancel: t('settingsScreen.cancel'),
      confirm: t('safety.unblock'),
      onConfirm: () => unblock.mutate(userId),
    });

  return (
    <Screen testID="blocks-screen" back>
      <ScreenTitle title={t('safety.listTitle')} subtitle={t('safety.listSubtitle')} />
      {blocks.isPending ? <Loading /> : null}
      <Notice message={blocks.error ? hostingErrorMessage(blocks.error, t) : error} />
      {blocks.data && items.length === 0 ? (
        <EmptyState icon="shield-check-outline" message={t('safety.empty')} />
      ) : null}
      {items.map((b, index) => {
        const name = b.displayName ?? t('participation.players.unavailable');
        return (
          <Card key={b.userId}>
            <InfoRow testID={`blocked-${index}`} icon="account-cancel-outline">
              {name}
            </InfoRow>
            <Button
              testID={`unblock-${index}`}
              variant="secondary"
              icon="account-lock-open-outline"
              label={t('safety.unblock')}
              busy={unblock.isPending && unblock.variables === b.userId}
              onPress={() => confirm(b.userId, name)}
            />
          </Card>
        );
      })}
      {blocks.hasNextPage ? (
        <Button
          testID="blocks-more"
          variant="ghost"
          icon="chevron-down"
          label={t('inbox.older')}
          busy={blocks.isFetchingNextPage}
          onPress={() => blocks.fetchNextPage()}
        />
      ) : null}
    </Screen>
  );
}
