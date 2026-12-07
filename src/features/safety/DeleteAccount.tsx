import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/auth/AuthProvider';
import { Button } from '@/components/Button';
import { confirmAction } from '@/components/confirm';
import { Body, Card, Notice, SectionTitle } from '@/components/ui';
import { PROVIDER_LABELS, type AuthProviderId } from '@/auth/providers';
import { identityErrorMessage } from '@/features/auth/auth-errors';

/**
 * Profile → Delete account: explains the effects, asks for a fresh proof of
 * a linked provider and deletes. Access ends at once; the app returns to the
 * sign-in screen (on the web after Google's redirect).
 */
export function DeleteAccount({ provider }: { provider: AuthProviderId | undefined }) {
  const { t } = useTranslation();
  const { client } = useAuth();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const remove = useMutation({
    mutationFn: (p: AuthProviderId) => client.deleteAccount(p),
    onMutate: () => setError(null),
    onSuccess: (outcome) => {
      if (outcome === 'deleted') queryClient.clear();
    },
    onError: (e, p) => setError(identityErrorMessage(e, p, t)),
  });
  if (!provider) return null;
  const confirm = () =>
    confirmAction({
      title: t('account.deleteTitle'),
      message: t('account.deleteBody', { provider: PROVIDER_LABELS[provider] }),
      cancel: t('settingsScreen.cancel'),
      confirm: t('account.deleteConfirm'),
      destructive: true,
      onConfirm: () => remove.mutate(provider),
    });
  return (
    <Card>
      <SectionTitle icon="account-remove-outline">{t('account.title')}</SectionTitle>
      <Body muted>{t('account.explain')}</Body>
      <Button
        testID="account-delete"
        variant="danger"
        icon="delete-outline"
        label={t('account.delete')}
        busy={remove.isPending}
        onPress={confirm}
      />
      <Notice message={error} />
    </Card>
  );
}
