import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/Button';
import { Body, Card, InfoRow, Loading, Notice } from '@/components/ui';
import { hostingErrorMessage } from '@/features/hosting/hosting-errors';
import { pushPermission, pushSupported } from '@/notifications/push-device';
import { pushPreference, setPushPreference, syncKeys, useSyncApi } from '@/notifications/sync';

type PushState = { preference: 'on' | 'off' | null; permission: string };

/** Profile: turn push notifications on or off for this device. */
export function PushSetting() {
  const { t } = useTranslation();
  const { api, authorized } = useSyncApi();
  const queryClient = useQueryClient();
  const state = useQuery({
    queryKey: syncKeys.push,
    enabled: pushSupported,
    queryFn: async (): Promise<PushState> => ({
      preference: await pushPreference(),
      permission: await pushPermission(),
    }),
  });
  const change = useMutation({
    mutationFn: (enabled: boolean) => setPushPreference(api, authorized, enabled),
    onSettled: () => queryClient.invalidateQueries({ queryKey: syncKeys.push }),
  });

  if (!pushSupported) {
    return (
      <Card>
        <InfoRow icon="bell-off-outline">{t('push.web')}</InfoRow>
      </Card>
    );
  }
  if (!state.data) {
    return (
      <Card>
        <Loading />
      </Card>
    );
  }
  const on = state.data?.preference === 'on' && state.data.permission === 'granted';
  const denied = state.data?.permission === 'denied' || change.data === 'denied';
  return (
    <Card>
      <InfoRow testID="push-state" icon={on ? 'bell-ring-outline' : 'bell-off-outline'}>
        {t(on ? 'push.on' : 'push.off')}
      </InfoRow>
      <Body muted>{t(denied && !on ? 'push.denied' : 'push.explain')}</Body>
      <Button
        testID="push-toggle"
        variant={on ? 'secondary' : 'primary'}
        icon={on ? 'bell-off-outline' : 'bell-ring-outline'}
        label={t(on ? 'push.turnOff' : 'push.turnOn')}
        busy={change.isPending}
        onPress={() => change.mutate(!on)}
      />
      <Notice message={change.error ? hostingErrorMessage(change.error, t) : null} />
    </Card>
  );
}
