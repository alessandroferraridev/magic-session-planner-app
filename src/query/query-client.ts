import { QueryClient } from '@tanstack/react-query';

/**
 * Server state never refreshes on its own: no polling, no automatic retries,
 * no refetch on focus or reconnect. Data is read on screen entry and on an
 * explicit user action, per the no-polling delivery contract.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        refetchInterval: false,
        refetchIntervalInBackground: false,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
      },
      mutations: { retry: false },
    },
  });
}
