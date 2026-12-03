import { useQuery } from '@tanstack/react-query';
import { fetchReadiness } from '@/api/health';

export const readinessQueryKey = (baseUrl: string | null) => ['health', 'ready', baseUrl] as const;

/**
 * Reads readiness once on screen entry. Later reads happen only through the
 * explicit refetch the user triggers; nothing refreshes in the background.
 */
export function useReadiness(baseUrl: string | null) {
  return useQuery({
    queryKey: readinessQueryKey(baseUrl),
    queryFn: ({ signal }) => fetchReadiness(baseUrl, signal),
  });
}
