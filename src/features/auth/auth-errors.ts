import type { TFunction } from 'i18next';
import { GoogleSignInError } from '../../../modules/google-credential-sign-in';
import { ApiError } from '@/api/http-client';
import { AppleSignInError } from '@/auth/apple-sign-in';
import { PROVIDER_LABELS, type AuthProviderId } from '@/auth/providers';

const cancelled = (error: unknown) =>
  (error instanceof GoogleSignInError || error instanceof AppleSignInError) &&
  error.code === 'ERR_CANCELLED';

/** Maps sign-in failures to localized guidance; null means "say nothing" (user cancelled). */
export function signInErrorMessage(error: unknown, t: TFunction): string | null {
  if (error instanceof GoogleSignInError) {
    switch (error.code) {
      case 'ERR_CANCELLED':
        return null;
      case 'ERR_NO_CREDENTIAL':
        return t('auth.errors.noAccount');
      case 'ERR_UNSUPPORTED_PLATFORM':
        return t('auth.errors.unsupported');
      default:
        return t('auth.errors.failed');
    }
  }
  if (error instanceof AppleSignInError) {
    if (error.code === 'ERR_CANCELLED') return null;
    return error.code === 'ERR_UNAVAILABLE'
      ? t('auth.errors.appleUnavailable')
      : t('auth.errors.failed');
  }
  if (error instanceof ApiError) {
    if (error.kind !== 'http') return t('auth.errors.network');
    switch (error.code) {
      case 'PROVIDER_CREDENTIAL_INVALID':
        return t('auth.errors.rejected');
      case 'AUTH_TRANSACTION_INVALID':
        return t('auth.errors.expired');
      case 'ACCOUNT_UNAVAILABLE':
        return t('auth.errors.unavailable');
      case 'RATE_LIMITED':
        return t('auth.errors.rateLimited', { seconds: error.retryAfterSeconds ?? 60 });
      default:
        return t('auth.errors.failed');
    }
  }
  return t('auth.errors.failed');
}

/** Maps profile save failures to a field or form message. */
export function onboardingErrorMessage(
  error: unknown,
  t: TFunction,
): { field: 'name' | 'form'; message: string } {
  if (error instanceof ApiError && error.kind === 'http') {
    if (error.code === 'CONTENT_NOT_ALLOWED')
      return { field: 'name', message: t('onboarding.errors.nameBlocked') };
    if (error.code === 'POLICY_VERSION_OUTDATED') {
      return { field: 'form', message: t('onboarding.errors.policyOutdated') };
    }
  }
  return { field: 'form', message: t('onboarding.errors.generic') };
}

/** Client-side mirror of the server display-name rules (the server stays authoritative). */
export function localNameError(value: string, t: TFunction): string | null {
  const trimmed = value.normalize('NFC').trim();
  if (/[\p{Cc}\p{Cf}]/u.test(trimmed)) return t('onboarding.errors.nameCharacters');
  const length = Array.from(trimmed).length;
  if (length < 2 || length > 40) return t('onboarding.errors.nameLength');
  return null;
}

/** Maps link/unlink failures; null when the user cancelled a provider step. */
export function identityErrorMessage(
  error: unknown,
  provider: AuthProviderId,
  t: TFunction,
): string | null {
  if (cancelled(error)) return null;
  const label = { provider: PROVIDER_LABELS[provider] };
  if (error instanceof ApiError && error.kind === 'http') {
    switch (error.code) {
      case 'IDENTITY_ALREADY_LINKED':
        return t('settingsScreen.identityErrors.alreadyLinked', label);
      case 'PROVIDER_ALREADY_LINKED':
        return t('settingsScreen.identityErrors.providerLinked', label);
      case 'LAST_IDENTITY':
        return t('settingsScreen.identityErrors.lastIdentity');
      case 'IDENTITY_NOT_LINKED':
        return t('settingsScreen.identityErrors.notLinked', label);
      case 'PROVIDER_CREDENTIAL_INVALID':
      case 'AUTH_TRANSACTION_INVALID':
        return t('settingsScreen.identityErrors.rejected');
      case 'RATE_LIMITED':
        return t('auth.errors.rateLimited', { seconds: error.retryAfterSeconds ?? 60 });
    }
  }
  if (error instanceof ApiError && error.kind !== 'http') return t('auth.errors.network');
  return t('settingsScreen.identityErrors.failed');
}
