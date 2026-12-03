import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/Button';
import { Checkbox, TextField } from '@/components/FormControls';
import { LanguageSelector } from '@/components/LanguageSelector';
import { Card, ListRow, Notice, Screen, ScreenTitle, SectionTitle } from '@/components/ui';
import { useAuth, useAuthState } from '@/auth/AuthProvider';
import { useAuthProviders } from '@/auth/providers';
import { apiBaseUrl } from '@/config/env';
import { radius, spacing, typography, useColors } from '@/theme/tokens';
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
      <Card tone="hero" style={styles.hero}>
        <View style={[styles.brandMark, { backgroundColor: colors.accentSoft }]}>
          <MaterialCommunityIcons name="cards-playing-outline" size={34} color={colors.accent} />
        </View>
        <Text style={[typography.overline, { color: colors.onHeroMuted }]}>{t('app.title')}</Text>
        <Text accessibilityRole="header" style={[typography.display, { color: colors.onHero }]}>
          {t('auth.signInTitle')}
        </Text>
        <Text style={[typography.body, { color: colors.onHeroMuted }]}>
          {t('auth.signInSubtitle')}
        </Text>
      </Card>
      <Button
        icon="google"
        testID="google-sign-in"
        label={busy === 'google' ? t('auth.signingIn') : t('auth.continueWithGoogle')}
        busy={busy === 'google'}
        onPress={() => void signIn('google')}
      />
      {appleEnabled ? (
        <Button
          icon="apple"
          testID="apple-sign-in"
          variant="secondary"
          label={busy === 'apple' ? t('auth.signingIn') : t('auth.continueWithApple')}
          busy={busy === 'apple'}
          onPress={() => void signIn('apple')}
        />
      ) : null}
      <Notice testID="sign-in-error" message={error} />
      <Text style={[styles.caption, { color: colors.textMuted }]}>{t('auth.recovery')}</Text>
      <Card>
        <LanguageSelector />
      </Card>
      <ListRow
        href="/status"
        testID="server-status-link"
        icon="lan-connect"
        tone="neutral"
        title={t('auth.serverStatus')}
      />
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
      <ScreenTitle
        overline={t('app.title')}
        title={t('onboarding.title')}
        subtitle={t('onboarding.intro')}
      />
      <Card>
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
      </Card>
      <Card>
        <Text style={[styles.body, { color: colors.text }]}>{t('onboarding.policySummary')}</Text>
        <Checkbox
          testID="policy-acceptance"
          label={t('onboarding.policy', { version: me.data?.currentPolicyVersion ?? '' })}
          checked={policy}
          onChange={setPolicy}
        />
      </Card>
      <Notice message={formError} />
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
      <Card tone="hero" style={styles.hero}>
        <Text style={[typography.overline, { color: colors.onHeroMuted }]}>{t('app.title')}</Text>
        <Text accessibilityRole="header" style={[typography.display, { color: colors.onHero }]}>
          {t('home.title', { name: me.data?.displayName ?? '' })}
        </Text>
        <Text style={[typography.body, { color: colors.onHeroMuted }]}>{t('home.body')}</Text>
      </Card>
      <SectionTitle icon="cards-outline">{t('home.hosting')}</SectionTitle>
      <ListRow
        href="/host"
        testID="host-link"
        icon="plus-circle-outline"
        tone="accent"
        title={t('hosting.links.host')}
        subtitle={t('home.hostHint')}
      />
      <ListRow
        href="/hosted"
        testID="hosted-link"
        icon="calendar-star"
        title={t('hosting.links.mine')}
        subtitle={t('home.mineHint')}
      />
      <ListRow
        href="/venues"
        testID="venues-link"
        icon="map-marker-radius-outline"
        title={t('hosting.links.venues')}
        subtitle={t('home.venuesHint')}
      />
      <SectionTitle icon="account-circle-outline">{t('home.account')}</SectionTitle>
      <ListRow
        href="/settings"
        testID="settings-link"
        icon="cog-outline"
        tone="neutral"
        title={t('home.settings')}
        subtitle={t('home.settingsHint')}
      />
      <ListRow
        href="/status"
        testID="server-status-link"
        icon="lan-connect"
        tone="neutral"
        title={t('auth.serverStatus')}
        subtitle={t('home.statusHint')}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  hero: { gap: spacing.sm, padding: spacing.lg },
  brandMark: {
    width: 60,
    height: 60,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  body: typography.body,
  caption: typography.caption,
});
