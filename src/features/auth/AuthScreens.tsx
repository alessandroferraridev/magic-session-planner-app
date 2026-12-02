import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '@/components/Button';
import { Checkbox, TextField } from '@/components/FormControls';
import { LanguageSelector } from '@/components/LanguageSelector';
import { useAuth, useAuthState } from '@/auth/AuthProvider';
import { useAuthProviders } from '@/auth/providers';
import { apiBaseUrl } from '@/config/env';
import { spacing, typography, useColors } from '@/theme/tokens';
import { localNameError, onboardingErrorMessage, signInErrorMessage } from './auth-errors';

export const meQueryKey = (userId: string) => ['me', userId] as const;

/** Chooses the screen for the current session state. */
export function AuthGate() {
  const state = useAuthState();
  if (state.status === 'loading') return <Centered testID="auth-loading" />;
  if (state.status === 'signed-out') return <SignInScreen />;
  if (!state.onboardingComplete) return <OnboardingScreen userId={state.userId} />;
  return <HomeScreen userId={state.userId} />;
}

function Centered({ testID }: { testID: string }) {
  const colors = useColors();
  return (
    <View testID={testID} style={[styles.centered, { backgroundColor: colors.background }]}>
      <ActivityIndicator color={colors.primary} />
    </View>
  );
}

function Screen({ children, testID }: { children: React.ReactNode; testID: string }) {
  const colors = useColors();
  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <ScrollView
        testID={testID}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function SignInScreen() {
  const { t } = useTranslation();
  const colors = useColors();
  const { client } = useAuth();
  const [busy, setBusy] = useState<'google' | 'apple' | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Apple appears only when both the API and this build enable it.
  const providers = useAuthProviders(apiBaseUrl);
  const appleEnabled = providers.data?.some((p) => p.id === 'apple') ?? false;

  const signIn = async (provider: 'google' | 'apple') => {
    setBusy(provider);
    setError(null);
    try {
      await (provider === 'google' ? client.signInWithGoogle() : client.signInWithApple());
    } catch (e) {
      setError(signInErrorMessage(e, t));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen testID="sign-in-screen">
      <Text style={[styles.caption, { color: colors.textMuted }]}>{t('app.title')}</Text>
      <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
        {t('auth.signInTitle')}
      </Text>
      <Text style={[styles.body, { color: colors.textMuted }]}>{t('auth.signInSubtitle')}</Text>
      <Button
        testID="google-sign-in"
        label={busy === 'google' ? t('auth.signingIn') : t('auth.continueWithGoogle')}
        busy={busy === 'google'}
        onPress={() => void signIn('google')}
      />
      {appleEnabled ? (
        <Button
          testID="apple-sign-in"
          variant="secondary"
          label={busy === 'apple' ? t('auth.signingIn') : t('auth.continueWithApple')}
          busy={busy === 'apple'}
          onPress={() => void signIn('apple')}
        />
      ) : null}
      {error ? (
        <Text
          testID="sign-in-error"
          accessibilityRole="alert"
          style={[styles.body, { color: colors.danger }]}
        >
          {error}
        </Text>
      ) : null}
      <Text style={[styles.caption, { color: colors.textMuted }]}>{t('auth.recovery')}</Text>
      <LanguageSelector />
      <Link
        href="/status"
        testID="server-status-link"
        style={[styles.link, { color: colors.primary }]}
      >
        {t('auth.serverStatus')}
      </Link>
    </Screen>
  );
}

export function OnboardingScreen({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const colors = useColors();
  const { client, api } = useAuth();
  const queryClient = useQueryClient();
  const me = useQuery({
    queryKey: meQueryKey(userId),
    queryFn: () => client.authorized((token) => api.me(token)),
  });
  const [name, setName] = useState('');
  const [adult, setAdult] = useState(false);
  const [policy, setPolicy] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: () =>
      client.authorized((token) =>
        api.updateMe(token, {
          displayName: name,
          adultDeclaration: true,
          acceptPolicyVersion: me.data?.currentPolicyVersion,
        }),
      ),
    onSuccess: (updated) => {
      queryClient.setQueryData(meQueryKey(userId), updated);
      if (updated.onboardingComplete) client.markOnboarded();
    },
    onError: (error) => {
      const mapped = onboardingErrorMessage(error, t);
      if (mapped.field === 'name') setNameError(mapped.message);
      else setFormError(mapped.message);
    },
  });

  const submit = () => {
    setFormError(null);
    const localError = localNameError(name, t);
    setNameError(localError);
    if (!localError) save.mutate();
  };

  if (me.isPending) return <Centered testID="onboarding-loading" />;

  return (
    <Screen testID="onboarding-screen">
      <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
        {t('onboarding.title')}
      </Text>
      <Text style={[styles.body, { color: colors.textMuted }]}>{t('onboarding.intro')}</Text>
      <TextField
        testID="display-name"
        label={t('onboarding.nameLabel')}
        hint={t('onboarding.nameHint')}
        value={name}
        onChangeText={setName}
        error={nameError}
      />
      <Checkbox
        testID="adult-declaration"
        label={t('onboarding.adult')}
        checked={adult}
        onChange={setAdult}
      />
      <Text style={[styles.body, { color: colors.text }]}>{t('onboarding.policySummary')}</Text>
      <Checkbox
        testID="policy-acceptance"
        label={t('onboarding.policy', { version: me.data?.currentPolicyVersion ?? '' })}
        checked={policy}
        onChange={setPolicy}
      />
      {formError ? (
        <Text accessibilityRole="alert" style={[styles.body, { color: colors.danger }]}>
          {formError}
        </Text>
      ) : null}
      <Button
        testID="onboarding-submit"
        label={t('onboarding.submit')}
        disabled={!adult || !policy || !me.data}
        busy={save.isPending}
        onPress={submit}
      />
    </Screen>
  );
}

export function HomeScreen({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const colors = useColors();
  const { client, api } = useAuth();
  const me = useQuery({
    queryKey: meQueryKey(userId),
    queryFn: () => client.authorized((token) => api.me(token)),
  });
  return (
    <Screen testID="home-screen">
      <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
        {t('home.title', { name: me.data?.displayName ?? '' })}
      </Text>
      <Text style={[styles.body, { color: colors.textMuted }]}>{t('home.body')}</Text>
      <Link href="/host" testID="host-link" style={[styles.link, { color: colors.primary }]}>
        {t('hosting.links.host')}
      </Link>
      <Link href="/hosted" testID="hosted-link" style={[styles.link, { color: colors.primary }]}>
        {t('hosting.links.mine')}
      </Link>
      <Link href="/venues" testID="venues-link" style={[styles.link, { color: colors.primary }]}>
        {t('hosting.links.venues')}
      </Link>
      <Link
        href="/settings"
        testID="settings-link"
        style={[styles.link, { color: colors.primary }]}
      >
        {t('home.settings')}
      </Link>
      <Link
        href="/status"
        testID="server-status-link"
        style={[styles.link, { color: colors.primary }]}
      >
        {t('auth.serverStatus')}
      </Link>
    </Screen>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { padding: spacing.lg, gap: spacing.lg },
  title: typography.title,
  body: typography.body,
  caption: typography.caption,
  link: { ...typography.body, fontWeight: '600', paddingVertical: spacing.sm },
});
