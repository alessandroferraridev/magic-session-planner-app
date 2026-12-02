import { useEffect, useMemo } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import type { Readiness } from '@/api/health';
import { ApiError } from '@/api/http-client';
import { Button } from '@/components/Button';
import { LanguageSelector } from '@/components/LanguageSelector';
import { displayHost } from '@/config/env';
import { radius, spacing, typography, useColors } from '@/theme/tokens';
import { useReadiness } from './use-readiness';
import { PROVIDER_LABELS, useAuthProviders } from '@/auth/providers';

export interface ApiStatusScreenProps {
  apiBaseUrl: string | null;
}

export function ApiStatusScreen({ apiBaseUrl }: ApiStatusScreenProps) {
  const { t, i18n } = useTranslation();
  const colors = useColors();
  const query = useReadiness(apiBaseUrl);
  const { data, error, isFetching, dataUpdatedAt, refetch } = query;
  const providers = useAuthProviders(apiBaseUrl);
  const signInMethods = providers.data
    ? providers.data.map((p) => PROVIDER_LABELS[p.id]).join(', ') || t('status.signInNone')
    : providers.isError
      ? t('status.signInNone')
      : null;

  const view: 'loading' | 'error' | 'success' = isFetching
    ? 'loading'
    : error
      ? 'error'
      : data
        ? 'success'
        : 'loading';

  const errorKind = error instanceof ApiError ? error.kind : 'network';
  const summary = useMemo(() => {
    if (view === 'loading') return t('status.loading');
    if (view === 'error') return `${t('status.errorTitle')}. ${t(`status.errors.${errorKind}`)}`;
    return data?.status === 'ok' ? t('status.ready') : t('status.notReady');
  }, [view, errorKind, data, t]);

  // Android announces the live region; iOS needs an explicit announcement.
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(summary);
  }, [summary]);

  const lastChecked = dataUpdatedAt
    ? new Intl.DateTimeFormat(i18n.resolvedLanguage, { timeStyle: 'medium' }).format(dataUpdatedAt)
    : null;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[styles.appTitle, { color: colors.textMuted }]}>{t('app.title')}</Text>
        <Text
          testID="status-title"
          accessibilityRole="header"
          style={[styles.title, { color: colors.text }]}
        >
          {t('status.title')}
        </Text>
        <Text style={[styles.body, { color: colors.textMuted }]}>{t('status.description')}</Text>

        <View
          testID="status-panel"
          accessibilityLiveRegion="polite"
          style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          {view === 'loading' ? (
            <View
              testID="status-loading"
              style={styles.row}
              accessible
              accessibilityLabel={summary}
            >
              <ActivityIndicator color={colors.primary} />
              <Text style={[styles.body, { color: colors.text }]}>{t('status.loading')}</Text>
            </View>
          ) : null}

          {view === 'error' ? (
            <View testID="status-error" accessible accessibilityRole="alert" style={styles.stack}>
              <Text style={[styles.heading, { color: colors.danger }]}>
                {t('status.errorTitle')}
              </Text>
              <Text style={[styles.body, { color: colors.text }]}>
                {t(`status.errors.${errorKind}`)}
              </Text>
            </View>
          ) : null}

          {view === 'success' && data ? (
            <ReadinessDetails readiness={data} signInMethods={signInMethods} />
          ) : null}

          {lastChecked && view !== 'loading' ? (
            <Text style={[styles.caption, { color: colors.textMuted }]}>
              {t('status.lastChecked', { time: lastChecked })}
            </Text>
          ) : null}
          {apiBaseUrl ? (
            <Text style={[styles.caption, { color: colors.textMuted }]}>
              {t('status.server', { host: displayHost(apiBaseUrl) })}
            </Text>
          ) : null}
        </View>

        <Button
          testID="retry-button"
          label={view === 'error' ? t('actions.retry') : t('actions.checkAgain')}
          variant={view === 'error' ? 'primary' : 'secondary'}
          busy={isFetching}
          onPress={() => {
            void refetch();
            void providers.refetch();
          }}
        />

        <LanguageSelector />
      </ScrollView>
    </SafeAreaView>
  );
}

function ReadinessDetails({
  readiness,
  signInMethods,
}: {
  readiness: Readiness;
  signInMethods: string | null;
}) {
  const { t } = useTranslation();
  const colors = useColors();
  const databaseUp = readiness.checks.database === 'up';
  const ready = readiness.status === 'ok';

  return (
    <View testID="status-success" style={styles.stack}>
      <Text
        testID="readiness-summary"
        style={[styles.heading, { color: ready ? colors.success : colors.warning }]}
      >
        {ready ? t('status.ready') : t('status.notReady')}
      </Text>
      <StatusRow
        label={t('status.apiLabel')}
        value={t('status.apiReachable')}
        color={colors.success}
      />
      <StatusRow
        testID="database-status"
        label={t('status.databaseLabel')}
        value={databaseUp ? t('status.databaseUp') : t('status.databaseDown')}
        color={databaseUp ? colors.success : colors.danger}
      />
      {signInMethods ? (
        <StatusRow
          testID="sign-in-methods"
          label={t('status.signInLabel')}
          value={signInMethods}
          color={colors.text}
        />
      ) : null}
      {readiness.checks.schema === 'pending' ? (
        <Text style={[styles.body, { color: colors.warning }]}>{t('status.schemaPending')}</Text>
      ) : null}
    </View>
  );
}

function StatusRow({
  label,
  value,
  color,
  testID,
}: {
  label: string;
  value: string;
  color: string;
  testID?: string;
}) {
  const colors = useColors();
  return (
    <View
      testID={testID}
      style={styles.statusRow}
      accessible
      accessibilityLabel={`${label}: ${value}`}
    >
      <Text style={[styles.body, { color: colors.text }]}>{label}</Text>
      <Text style={[styles.body, styles.value, { color }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: spacing.lg, gap: spacing.lg },
  appTitle: typography.caption,
  title: typography.title,
  heading: typography.heading,
  body: typography.body,
  caption: typography.caption,
  panel: { padding: spacing.md, borderRadius: radius.md, borderWidth: 1, gap: spacing.md },
  stack: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  statusRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  value: { fontWeight: '600' },
});
