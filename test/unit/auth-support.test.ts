/// <reference types="node" />
import * as SecureStore from 'expo-secure-store';
import { createHash } from 'node:crypto';
import { ApiError } from '@/api/http-client';
import { createCodeVerifier, getInstallationId, refreshTokenStore } from '@/auth/device-secrets';
import { googleWebClientId } from '@/auth/AuthProvider';
import {
  localNameError,
  onboardingErrorMessage,
  signInErrorMessage,
} from '@/features/auth/auth-errors';
import { createI18n } from '@/i18n';
import {
  GoogleSignInError,
  isGoogleSignInAvailable,
  signInWithGoogle,
} from '../../modules/google-credential-sign-in';

const t = createI18n('en').t;

describe('device secrets', () => {
  it('creates a 43-character verifier and its S256 challenge', async () => {
    const { verifier, challenge } = await createCodeVerifier();
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(challenge).toBe(createHash('sha256').update(verifier).digest('base64url'));
  });

  it('keeps one installation ID per install', async () => {
    const first = await getInstallationId();
    expect(first).toMatch(/^[0-9a-f-]{36}$/);
    expect(await getInstallationId()).toBe(first);
  });

  it('stores the refresh token in secure storage only', async () => {
    await refreshTokenStore.set('secret');
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith('refresh-token', 'secret');
    expect(await refreshTokenStore.get()).toBe('secret');
    await refreshTokenStore.clear();
    expect(await refreshTokenStore.get()).toBeNull();
  });

  it('reads the public Google client ID from the app config', () => {
    expect(googleWebClientId({ googleWebClientId: 'abc.apps.googleusercontent.com' })).toBe(
      'abc.apps.googleusercontent.com',
    );
    expect(googleWebClientId(undefined)).toBe('');
  });
});

describe('sign-in error messages', () => {
  const cases: [unknown, RegExp | null][] = [
    [new GoogleSignInError('ERR_CANCELLED'), null],
    [new GoogleSignInError('ERR_NO_CREDENTIAL'), /No Google account/],
    [new GoogleSignInError('ERR_UNSUPPORTED_PLATFORM'), /not available on this device/],
    [new GoogleSignInError('ERR_SIGN_IN_FAILED'), /did not complete/],
    [new ApiError('network'), /internet connection/],
    [new ApiError('http', 401, 'PROVIDER_CREDENTIAL_INVALID'), /could not be verified/],
    [new ApiError('http', 400, 'AUTH_TRANSACTION_INVALID'), /expired/],
    [new ApiError('http', 403, 'ACCOUNT_UNAVAILABLE'), /not available/],
    [new ApiError('http', 429, 'RATE_LIMITED', 42), /42 seconds/],
    [new ApiError('http', 500, 'INTERNAL_ERROR'), /did not complete/],
    [new Error('boom'), /did not complete/],
  ];

  it.each(cases)('maps %p', (error, expected) => {
    const message = signInErrorMessage(error, t);
    if (expected === null) expect(message).toBeNull();
    else expect(message).toMatch(expected);
  });

  it('maps profile errors to the right field', () => {
    expect(onboardingErrorMessage(new ApiError('http', 422, 'CONTENT_NOT_ALLOWED'), t).field).toBe(
      'name',
    );
    expect(
      onboardingErrorMessage(new ApiError('http', 409, 'POLICY_VERSION_OUTDATED'), t).message,
    ).toMatch(/terms were updated/);
    expect(onboardingErrorMessage(new ApiError('network'), t).field).toBe('form');
  });

  it('mirrors the display-name rules locally', () => {
    expect(localNameError(' Jace ', t)).toBeNull();
    expect(localNameError('J', t)).toMatch(/2 to 40/);
    expect(localNameError('Ja​ce', t)).toMatch(/invisible/);
  });
});

describe('Google sign-in module outside Android', () => {
  it('reports an unsupported platform instead of crashing', async () => {
    expect(isGoogleSignInAvailable()).toBe(false);
    await expect(signInWithGoogle('id', 'nonce')).rejects.toMatchObject({
      code: 'ERR_UNSUPPORTED_PLATFORM',
    });
  });
});
