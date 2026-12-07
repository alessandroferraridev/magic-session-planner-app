import * as SecureStore from 'expo-secure-store';

/**
 * Small key-value store for device secrets and preferences. Native builds use
 * the platform keystore (expo-secure-store); the web build has its own
 * implementation in secure-storage.web.ts (web.md "Platform differences").
 */
export const secureStorage = {
  get: (key: string): Promise<string | null> => SecureStore.getItemAsync(key),
  set: (key: string, value: string): Promise<void> => SecureStore.setItemAsync(key, value),
  remove: (key: string): Promise<void> => SecureStore.deleteItemAsync(key),
};
