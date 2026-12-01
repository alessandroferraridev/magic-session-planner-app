import * as SecureStore from 'expo-secure-store';
import { applyStoredLanguage, changeLanguage, createI18n } from '@/i18n';
import { detectDeviceLanguage, loadStoredLanguage } from '@/i18n/language';
import { resources } from '@/i18n/resources';

function keyPaths(value: unknown, prefix = ''): string[] {
  if (typeof value !== 'object' || value === null) return [prefix];
  return Object.entries(value).flatMap(([key, child]) =>
    keyPaths(child, prefix ? `${prefix}.${key}` : key),
  );
}

describe('translation catalogs', () => {
  it('have identical keys in English and Italian', () => {
    expect(keyPaths(resources.it.translation).sort()).toEqual(
      keyPaths(resources.en.translation).sort(),
    );
  });

  it('have no empty strings', () => {
    for (const lang of ['en', 'it'] as const) {
      const instance = createI18n(lang);
      for (const key of keyPaths(resources[lang].translation)) {
        expect(instance.t(key as never)).not.toBe('');
      }
    }
  });

  it('keep the same interpolation placeholders in both languages', () => {
    const en = createI18n('en');
    const it = createI18n('it');
    expect(en.t('status.lastChecked', { time: 'T' })).toContain('T');
    expect(it.t('status.lastChecked', { time: 'T' })).toContain('T');
    expect(it.t('status.server', { host: 'h:1' })).toBe('Server: h:1');
  });
});

describe('language selection', () => {
  it.each([
    [[{ languageCode: 'it' }], 'it'],
    [[{ languageCode: 'IT' }], 'it'],
    [[{ languageCode: 'fr' }, { languageCode: 'it' }], 'it'],
    [[{ languageCode: 'de' }], 'en'],
    [[{ languageCode: null }], 'en'],
    [[], 'en'],
  ])('detects %j as %s', (locales, expected) => {
    expect(detectDeviceLanguage(locales)).toBe(expected);
  });

  it('persists an explicit choice and restores it on the next start', async () => {
    const first = createI18n('en');
    await changeLanguage(first, 'it');
    expect(first.language).toBe('it');

    const next = createI18n('en');
    await applyStoredLanguage(next);
    expect(next.language).toBe('it');
  });

  it('ignores unreadable or unsupported stored values', async () => {
    await SecureStore.setItemAsync('preferred-language', 'klingon');
    expect(await loadStoredLanguage()).toBeNull();

    jest.mocked(SecureStore.getItemAsync).mockRejectedValueOnce(new Error('keystore'));
    expect(await loadStoredLanguage()).toBeNull();
  });

  it('keeps the selected language when storage fails', async () => {
    jest.mocked(SecureStore.setItemAsync).mockRejectedValueOnce(new Error('keystore'));
    const instance = createI18n('en');
    await changeLanguage(instance, 'it');
    expect(instance.language).toBe('it');
  });
});
