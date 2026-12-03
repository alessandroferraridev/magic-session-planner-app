/**
 * Controlled native adapters shared by unit and integration suites.
 * Secure storage is an in-memory map reset between tests; the device locale
 * defaults to English and can be overridden per test.
 */
const mockSecureStore = new Map<string, string>();

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (key: string) => mockSecureStore.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => {
    mockSecureStore.set(key, value);
  }),
  deleteItemAsync: jest.fn(async (key: string) => {
    mockSecureStore.delete(key);
  }),
}));

jest.mock('expo-localization', () => ({
  getLocales: jest.fn(() => [{ languageCode: 'en', languageTag: 'en-US' }]),
}));

beforeEach(() => {
  mockSecureStore.clear();
});

jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

// expo-crypto backed by Node's crypto (the native module is absent in Jest).
jest.mock('expo-crypto', () => {
  const nodeCrypto = jest.requireActual('node:crypto');
  return {
    CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
    CryptoEncoding: { BASE64: 'base64', HEX: 'hex' },
    getRandomBytes: (n: number) => new Uint8Array(nodeCrypto.randomBytes(n)),
    randomUUID: () => nodeCrypto.randomUUID(),
    digestStringAsync: async (_alg: string, data: string, options?: { encoding?: string }) =>
      nodeCrypto
        .createHash('sha256')
        .update(data)
        .digest(options?.encoding === 'base64' ? 'base64' : 'hex'),
  };
});

// Native date/time picker: the iOS inline picker is a plain host element that
// keeps its props (tests call onChange); the Android dialog is a spy.
jest.mock('@react-native-community/datetimepicker', () => {
  const { View } = jest.requireActual('react-native');
  const React = jest.requireActual('react');
  const Picker = (props: Record<string, unknown>) =>
    React.createElement(View, { testID: 'native-datetime-picker', ...props });
  return { __esModule: true, default: Picker, DateTimePickerAndroid: { open: jest.fn() } };
});
