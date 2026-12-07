import { ApiError } from '@/api/http-client';
import {
  buildAuthProviders,
  effectiveAuthProviders,
  parseAuthProviders,
  type AuthProvider,
} from '@/auth/providers';

const GOOGLE: AuthProvider = {
  id: 'google',
  flows: { android: 'native', ios: 'native', web: 'web' },
};
const APPLE: AuthProvider = {
  id: 'apple',
  flows: { android: 'browser', ios: 'native', web: 'unavailable' },
};

describe('build-supported providers', () => {
  it('defaults to Google only (Apple capability disabled)', () => {
    expect(buildAuthProviders(undefined)).toEqual(['google']);
    expect(buildAuthProviders({ buildAuthProviders: [] })).toEqual(['google']);
    expect(buildAuthProviders({ buildAuthProviders: ['facebook'] })).toEqual(['google']);
  });

  it('includes Apple when the build enabled it', () => {
    expect(buildAuthProviders({ buildAuthProviders: ['google', 'apple'] })).toEqual([
      'google',
      'apple',
    ]);
  });
});

describe('effective providers', () => {
  it('keeps server order and drops what this build cannot perform', () => {
    expect(effectiveAuthProviders([APPLE, GOOGLE], ['google'])).toEqual([GOOGLE]);
    expect(effectiveAuthProviders([APPLE, GOOGLE], ['google', 'apple'])).toEqual([APPLE, GOOGLE]);
  });

  it('never shows a provider the API disabled, even if the build supports it', () => {
    expect(effectiveAuthProviders([GOOGLE], ['google', 'apple'])).toEqual([GOOGLE]);
  });
});

describe('provider response guard', () => {
  it('accepts the generated contract and drops unknown entries', () => {
    expect(
      parseAuthProviders({
        providers: [GOOGLE, { id: 'facebook', flows: GOOGLE.flows }, { id: 'apple' }],
      }),
    ).toEqual([GOOGLE]);
  });

  it.each([null, {}, { providers: 'google' }])('rejects %p', (body) => {
    expect(() => parseAuthProviders(body)).toThrow(ApiError);
  });
});
