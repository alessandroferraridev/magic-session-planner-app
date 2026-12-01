import { Platform } from 'react-native';

/** Development fallbacks: the emulator reaches the host via 10.0.2.2. */
const DEV_DEFAULTS: Partial<Record<string, string>> = {
  android: 'http://10.0.2.2:3000',
  ios: 'http://localhost:3000',
};

export interface ApiBaseUrlInput {
  value: string | undefined;
  platform: string;
  isDev: boolean;
}

/**
 * Resolves the API base URL. Release builds must set
 * EXPO_PUBLIC_API_BASE_URL at build time; development builds fall back to the
 * local API. Returns null when no valid URL is available, so the UI can show
 * a configuration error instead of calling an unintended host.
 */
export function resolveApiBaseUrl({ value, platform, isDev }: ApiBaseUrlInput): string | null {
  const candidate = value?.trim() || (isDev ? DEV_DEFAULTS[platform] : undefined);
  if (!candidate) return null;
  try {
    const url = new URL(candidate);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return candidate.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

/** Host shown to users for troubleshooting; never includes credentials. */
export function displayHost(baseUrl: string): string {
  const url = new URL(baseUrl);
  return url.host;
}

export const apiBaseUrl: string | null = resolveApiBaseUrl({
  // Must be a literal property access so Expo inlines it at build time.
  value: process.env.EXPO_PUBLIC_API_BASE_URL,
  platform: Platform.OS,
  isDev: __DEV__,
});
