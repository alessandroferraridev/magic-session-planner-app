import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Redirect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '@/components/Button';
import { LanguageSelector } from '@/components/LanguageSelector';
import { useAuth, useAuthState } from '@/auth/AuthProvider';
import { PROVIDER_LABELS, useAuthProviders, type AuthProviderId } from '@/auth/providers';
import { apiBaseUrl } from '@/config/env';
import { identityErrorMessage } from './auth-errors';
import { radius, spacing, typography, useColors } from '@/theme/tokens';

/** Language, signed-in devices, linked providers and sign-out. */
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
    Alert.alert(
      t('settingsScreen.unlinkTitle', { provider: PROVIDER_LABELS[provider] }),
      t('settingsScreen.unlinkBody', { remaining }),
      [
        { text: t('settingsScreen.cancel'), style: 'cancel' },
        {
          text: t('settingsScreen.confirmUnlink'),
          style: 'destructive',
          onPress: () => unlink.mutate(provider),
        },
      ],
    );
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
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <ScrollView testID="settings-screen" contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
          {t('settingsScreen.title')}
        </Text>
        <LanguageSelector />

        <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>
          {t('settingsScreen.linkedProviders')}
        </Text>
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
        {identityError ? (
          <Text
            testID="identity-error"
            accessibilityRole="alert"
            style={[styles.body, { color: colors.danger }]}
          >
            {identityError}
          </Text>
        ) : null}

        <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>
          {t('settingsScreen.devices')}
        </Text>
        {sessions.isError ? (
          <Text style={[styles.body, { color: colors.danger }]}>
            {t('settingsScreen.loadError')}
          </Text>
        ) : null}
        {(sessions.data?.sessions ?? []).map((s) => (
          <View
            key={s.id}
            testID={`device-${s.id}`}
            style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}
          >
            <Text style={[styles.body, { color: colors.text, fontWeight: '600' }]}>
              {s.current ? t('settingsScreen.thisDevice') : t('settingsScreen.otherDevice')} ·{' '}
              {s.platform === 'ios' ? 'iOS' : 'Android'}
            </Text>
            <Text style={[styles.caption, { color: colors.textMuted }]}>
              {t('settingsScreen.lastUsed', { time: format(s.lastUsedAt) })}
            </Text>
            {!s.current ? (
              <Button
                variant="secondary"
                label={t('settingsScreen.revoke')}
                busy={revoke.isPending && revoke.variables === s.id}
                onPress={() => revoke.mutate(s.id)}
              />
            ) : null}
          </View>
        ))}

        <Button
          testID="logout"
          label={t('settingsScreen.logout')}
          onPress={() => void signOut(false)}
        />
        <Button
          testID="logout-all"
          variant="secondary"
          label={t('settingsScreen.logoutAll')}
          onPress={() => void signOut(true)}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: spacing.lg, gap: spacing.md },
  title: typography.title,
  heading: typography.heading,
  body: typography.body,
  caption: typography.caption,
  card: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
});
