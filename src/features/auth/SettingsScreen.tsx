import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Redirect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '@/components/Button';
import { LanguageSelector } from '@/components/LanguageSelector';
import { useAuth, useAuthState } from '@/auth/AuthProvider';
import { PROVIDER_LABELS } from '@/auth/providers';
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
    <SafeAreaView
      testID="settings-screen"
      style={[styles.safe, { backgroundColor: colors.background }]}
    >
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
            {(identities.data?.identities ?? []).map((i) => PROVIDER_LABELS[i.provider]).join(', ')}
          </Text>
        )}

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
