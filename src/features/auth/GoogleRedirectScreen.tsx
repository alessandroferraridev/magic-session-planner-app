import { Redirect } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Button } from '@/components/Button';
import { Card, Notice, Screen } from '@/components/ui';
import { useAuth } from '@/auth/AuthProvider';
import type { RedirectOutcome } from '@/auth/google-redirect';
import { useColors } from '@/theme/tokens';
import { signInErrorMessage } from './auth-errors';

/**
 * Web return route of "Sign in with Google" (web.md): finishes the exchange
 * with the ID token from the URL fragment, then goes to the start screen.
 */
export function GoogleRedirectScreen({ consume }: { consume: () => RedirectOutcome | null }) {
  const { t } = useTranslation();
  const colors = useColors();
  const { client } = useAuth();
  // Read once: the fragment and the pending proof are single-use.
  const [outcome] = useState(consume);
  const [exchange, setExchange] = useState<'working' | 'done' | { error: string }>('working');
  const [dismissed, setDismissed] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (outcome?.kind !== 'ok' || started.current) return;
    started.current = true;
    const finish =
      outcome.result.purpose === 'delete'
        ? client.completeDeletionRedirect(outcome.result)
        : client.completeGoogleRedirect(outcome.result);
    finish.then(
      () => setExchange('done'),
      (e: unknown) => setExchange({ error: signInErrorMessage(e, t) ?? t('auth.errors.failed') }),
    );
  }, [client, outcome, t]);

  const state: 'working' | 'done' | { error: string } = dismissed
    ? 'done'
    : !outcome
      ? 'done'
      : outcome.kind === 'error'
        ? (() => {
            const message = signInErrorMessage(outcome.error, t);
            return message ? { error: message } : 'done';
          })()
        : exchange;

  if (state === 'done') return <Redirect href="/" />;
  if (state === 'working') {
    return (
      <View
        testID="google-redirect-working"
        style={[styles.centered, { backgroundColor: colors.background }]}
      >
        <ActivityIndicator color={colors.primary} accessibilityLabel={t('auth.signingIn')} />
      </View>
    );
  }
  return (
    <Screen testID="google-redirect-error">
      <Card>
        <Notice tone="danger" message={state.error} />
        <Button
          icon="arrow-left"
          label={t('auth.backToSignIn')}
          onPress={() => setDismissed(true)}
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
