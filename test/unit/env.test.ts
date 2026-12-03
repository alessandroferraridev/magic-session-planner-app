import { displayHost, resolveApiBaseUrl } from '@/config/env';

describe('resolveApiBaseUrl', () => {
  it('uses the configured URL without trailing slashes', () => {
    expect(
      resolveApiBaseUrl({
        value: ' https://api-staging.example.app/ ',
        platform: 'ios',
        isDev: false,
      }),
    ).toBe('https://api-staging.example.app');
  });

  it.each([
    ['android', 'http://10.0.2.2:3000'],
    ['ios', 'http://localhost:3000'],
  ])('falls back to the local API on %s in development', (platform, expected) => {
    expect(resolveApiBaseUrl({ value: undefined, platform, isDev: true })).toBe(expected);
  });

  it('requires explicit configuration in release builds', () => {
    expect(resolveApiBaseUrl({ value: '', platform: 'android', isDev: false })).toBeNull();
  });

  it.each(['not a url', 'ftp://example.com', 'javascript:alert(1)'])(
    'rejects invalid URL %s',
    (value) => {
      expect(resolveApiBaseUrl({ value, platform: 'ios', isDev: true })).toBeNull();
    },
  );

  it('displays only the host', () => {
    expect(displayHost('http://192.168.1.20:3000')).toBe('192.168.1.20:3000');
  });
});
