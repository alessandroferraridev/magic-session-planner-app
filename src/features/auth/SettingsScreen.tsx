import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Redirect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/Button';
import { confirmAction } from '@/components/confirm';
import {
  Card,
  IconTile,
  ListRow,
  Notice,
  Screen,
  ScreenTitle,
  SectionTitle,
} from '@/components/ui';
import { LanguageSelector } from '@/components/LanguageSelector';
import { useAuth, useAuthState } from '@/auth/AuthProvider';
import { PROVIDER_LABELS, useAuthProviders, type AuthProviderId } from '@/auth/providers';
import { apiBaseUrl } from '@/config/env';
import { identityErrorMessage } from './auth-errors';
import { spacing, typography, useColors } from '@/theme/tokens';
import { PushSetting } from '@/features/inbox/PushSetting';
import { DeleteAccount } from '@/features/safety/DeleteAccount';

/** Language, signed-in devices, linked providers and sign-out. */
const PLATFORM_ICONS = { android: 'android', ios: 'apple', web: 'web' } as const;

export function SettingsScreen() {
  const state = useAuthState();
  if (state.status !== 'signed-in') return <Redirect href="/" />;
  return <SignedInSettings userId={state.userId} />;
}

function SignedInSettings({ userId }: { userId: string }) {
  const { t, i18n } = useTranslation();
  const colors = useColors();
  const { client, api } = useAuth();
  const queryClient = useQueryClient();
  const sessionsKey = ['me', userId, 'auth-sessions'] as const;
  const sessions = useQuery({
    queryKey: sessionsKey,
    queryFn: () => client.authorized((token) => api.sessions(token)),
  });
  const identities = useQuery({
    queryKey: ['me', userId, 'identities'],
    queryFn: () => client.authorized((token) => api.identities(token)),
  });
  const providers = useAuthProviders(apiBaseUrl);
  const [identityError, setIdentityError] = useState<string | null>(null);
  const identitiesKey = ['me', userId, 'identities'] as const;
  const link = useMutation({
    mutationFn: (provider: AuthProviderId) => client.linkProvider(provider),
    onMutate: () => setIdentityError(null),
    onSuccess: (list) => queryClient.setQueryData(identitiesKey, list),
    onError: (e, provider) => setIdentityError(identityErrorMessage(e, provider, t)),
  });
  const unlink = useMutation({
    mutationFn: (provider: AuthProviderId) => client.unlinkProvider(provider),
    onMutate: () => setIdentityError(null),
    // Every session ends: the auth gate returns to sign-in.
    onSuccess: () => queryClient.clear(),
    onError: (e, provider) => setIdentityError(identityErrorMessage(e, provider, t)),
  });
  const linked = (identities.data?.identities ?? []).map((i) => i.provider);
  const linkable = (providers.data ?? []).filter((p) => !linked.includes(p.id)).map((p) => p.id);
  const confirmUnlink = (provider: AuthProviderId) => {
    const remaining = PROVIDER_LABELS[provider === 'google' ? 'apple' : 'google'];
    confirmAction({
      title: t('settingsScreen.unlinkTitle', { provider: PROVIDER_LABELS[provider] }),
      message: t('settingsScreen.unlinkBody', { remaining }),
      cancel: t('settingsScreen.cancel'),
      confirm: t('settingsScreen.confirmUnlink'),
      destructive: true,
      onConfirm: () => unlink.mutate(provider),
    });
  };
  const revoke = useMutation({
    mutationFn: (id: string) => client.authorized((token) => api.revokeSession(token, id)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: sessionsKey }),
  });
  const format = (iso: string) =>
    new Intl.DateTimeFormat(i18n.resolvedLanguage, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  const signOut = async (everywhere: boolean) => {
    await client.logout(everywhere);
    queryClient.clear();
  };

  return (
    <Screen testID="settings-screen">
      <ScreenTitle title={t('tabs.profile')} />
      <ListRow
        href="/venues"
        testID="venues-link"
        icon="map-marker-radius-outline"
        title={t('hosting.links.venues')}
        subtitle={t('home.venuesHint')}
      />
      <ListRow
        href="/blocks"
        testID="blocks-link"
        icon="account-cancel-outline"
        tone="neutral"
        title={t('safety.listTitle')}
        subtitle={t('safety.linkHint')}
      />
      <SectionTitle icon="cog-outline">{t('settingsScreen.title')}</SectionTitle>
      <Card>
        <LanguageSelector />
      </Card>

      <SectionTitle icon="bell-outline">{t('push.title')}</SectionTitle>
      <PushSetting />

      <SectionTitle icon="shield-account-outline">
        {t('settingsScreen.linkedProviders')}
      </SectionTitle>
      <Card>
        {identities.isError ? (
          <Text style={[styles.body, { color: colors.danger }]}>
            {t('settingsScreen.loadError')}
          </Text>
        ) : (
          <Text testID="linked-providers" style={[styles.body, { color: colors.text }]}>
            {linked.map((p) => PROVIDER_LABELS[p]).join(', ')}
          </Text>
        )}
        {linked.length === 1 && linked[0] ? (
          <Text testID="only-method" style={[styles.caption, { color: colors.textMuted }]}>
            {t('settingsScreen.onlyMethod', { provider: PROVIDER_LABELS[linked[0]] })}
            {linkable.length > 0 ? ` ${t('settingsScreen.onlyMethodLink')}` : ''}
          </Text>
        ) : null}
        {identities.isSuccess
          ? linkable.map((provider) => (
              <Button
                key={`link-${provider}`}
                testID={`link-${provider}`}
                variant="secondary"
                label={t('settingsScreen.link', { provider: PROVIDER_LABELS[provider] })}
                busy={link.isPending && link.variables === provider}
                onPress={() => link.mutate(provider)}
              />
            ))
          : null}
        {linked.length > 1
          ? linked.map((provider) => (
              <Button
                key={`unlink-${provider}`}
                testID={`unlink-${provider}`}
                variant="secondary"
                label={t('settingsScreen.unlink', { provider: PROVIDER_LABELS[provider] })}
                busy={unlink.isPending && unlink.variables === provider}
                onPress={() => confirmUnlink(provider)}
              />
            ))
          : null}
        <Notice testID="identity-error" message={identityError} />
      </Card>

      <SectionTitle icon="cellphone-link">{t('settingsScreen.devices')}</SectionTitle>
      {sessions.isError ? (
        <Text style={[styles.body, { color: colors.danger }]}>{t('settingsScreen.loadError')}</Text>
      ) : null}
      {(sessions.data?.sessions ?? []).map((s) => (
        <Card key={s.id} testID={`device-${s.id}`}>
          <View style={styles.deviceRow}>
            <IconTile icon={PLATFORM_ICONS[s.platform]} tone={s.current ? 'primary' : 'neutral'} />
            <View style={styles.flex}>
              <Text style={[styles.body, { color: colors.text, fontWeight: '700' }]}>
                {s.current ? t('settingsScreen.thisDevice') : t('settingsScreen.otherDevice')} ·{' '}
                {t(`settingsScreen.platform.${s.platform}`)}
              </Text>
              <Text style={[styles.caption, { color: colors.textMuted }]}>
                {t('settingsScreen.lastUsed', { time: format(s.lastUsedAt) })}
              </Text>
            </View>
          </View>
          {!s.current ? (
            <Button
              variant="danger"
              icon="logout-variant"
              label={t('settingsScreen.revoke')}
              busy={revoke.isPending && revoke.variables === s.id}
              onPress={() => revoke.mutate(s.id)}
            />
          ) : null}
        </Card>
      ))}

      <Button
        testID="logout"
        icon="logout"
        label={t('settingsScreen.logout')}
        onPress={() => void signOut(false)}
      />
      <Button
        testID="logout-all"
        variant="danger"
        icon="logout-variant"
        label={t('settingsScreen.logoutAll')}
        onPress={() => void signOut(true)}
      />
      <ListRow
        href="/status"
        testID="server-status-link"
        icon="lan-connect"
        tone="neutral"
        title={t('auth.serverStatus')}
        subtitle={t('home.statusHint')}
      />
      <DeleteAccount provider={linked[0]} />

      <SectionTitle icon="information-outline">{t('settingsScreen.about')}</SectionTitle>
      <Card testID="about">
        <Text testID="fan-content" style={[styles.body, { color: colors.text }]}>
          {t('settingsScreen.fanContent')}
        </Text>
        <Text style={[styles.caption, { color: colors.textMuted }]}>
          {t('settingsScreen.artCredits')}
        </Text>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: typography.body,
  caption: typography.caption,
  flex: { flex: 1 },
  deviceRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
});
