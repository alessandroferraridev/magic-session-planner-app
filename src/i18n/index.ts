import { createInstance, type i18n as I18n } from 'i18next';
import { initReactI18next } from 'react-i18next';
import { detectDeviceLanguage, loadStoredLanguage, storeLanguage } from './language';
import { DEFAULT_LANGUAGE, type Language, resources, SUPPORTED_LANGUAGES } from './resources';

/** Creates an initialized, synchronous i18next instance. */
export function createI18n(language: Language = detectDeviceLanguage()): I18n {
  const instance = createInstance();
  void instance.use(initReactI18next).init({
    resources,
    lng: language,
    fallbackLng: DEFAULT_LANGUAGE,
    supportedLngs: [...SUPPORTED_LANGUAGES],
    interpolation: { escapeValue: false },
    initAsync: false,
    returnNull: false,
  });
  return instance;
}

/** Applies the persisted explicit preference, if any, after startup. */
export async function applyStoredLanguage(instance: I18n): Promise<void> {
  const stored = await loadStoredLanguage();
  if (stored && stored !== instance.language) await instance.changeLanguage(stored);
}

export async function changeLanguage(instance: I18n, language: Language): Promise<void> {
  await instance.changeLanguage(language);
  await storeLanguage(language);
}

export type { Language } from './resources';
export { SUPPORTED_LANGUAGES } from './resources';
