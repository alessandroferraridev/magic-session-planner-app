import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import type { i18n as I18n } from 'i18next';
import { type ReactNode, useEffect, useState } from 'react';
import { I18nextProvider } from 'react-i18next';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { applyStoredLanguage, createI18n } from '@/i18n';
import { createQueryClient } from '@/query/query-client';

export interface ProvidersProps {
  children: ReactNode;
  queryClient?: QueryClient;
  i18n?: I18n;
}

/** Application-wide providers; tests inject their own clients. */
export function Providers({ children, queryClient, i18n }: ProvidersProps) {
  const [client] = useState(() => queryClient ?? createQueryClient());
  const [translations] = useState(() => i18n ?? createI18n());

  useEffect(() => {
    void applyStoredLanguage(translations);
  }, [translations]);

  return (
    <SafeAreaProvider>
      <I18nextProvider i18n={translations}>
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      </I18nextProvider>
    </SafeAreaProvider>
  );
}
