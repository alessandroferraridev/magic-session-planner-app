import { getLocales } from 'expo-localization';
import * as SecureStore from 'expo-secure-store';
import { DEFAULT_LANGUAGE, type Language, SUPPORTED_LANGUAGES } from './resources';

const STORAGE_KEY = 'preferred-language';

export function isSupportedLanguage(value: unknown): value is Language {
  return typeof value === 'string' && (SUPPORTED_LANGUAGES as readonly string[]).includes(value);
}

/** First supported device language, otherwise English. */
export function detectDeviceLanguage(
  locales: readonly { languageCode: string | null }[] = getLocales(),
): Language {
  for (const locale of locales) {
    const code = locale.languageCode?.toLowerCase();
    if (isSupportedLanguage(code)) return code;
  }
  return DEFAULT_LANGUAGE;
}

/** Reads the explicit language preference; storage failures fall back to null. */
export async function loadStoredLanguage(): Promise<Language | null> {
  try {
    const value = await SecureStore.getItemAsync(STORAGE_KEY);
    return isSupportedLanguage(value) ? value : null;
  } catch {
    return null;
  }
}

export async function storeLanguage(language: Language): Promise<void> {
  try {
    await SecureStore.setItemAsync(STORAGE_KEY, language);
  } catch {
    // The preference still applies for this session.
  }
}
