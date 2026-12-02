import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

/**
 * Android "Sign in with Google" via Credential Manager (local Expo module).
 * iOS support is added with iOS distribution; until then it reports
 * ERR_UNSUPPORTED_PLATFORM.
 */
interface NativeGoogleCredentialSignIn {
  signIn(serverClientId: string, nonce: string): Promise<{ idToken: string }>;
  signOut(): Promise<null>;
}

export type GoogleSignInErrorCode =
  | 'ERR_CANCELLED'
  | 'ERR_NO_CREDENTIAL'
  | 'ERR_SIGN_IN_FAILED'
  | 'ERR_UNEXPECTED_CREDENTIAL'
  | 'ERR_NO_ACTIVITY'
  | 'ERR_UNSUPPORTED_PLATFORM';

export class GoogleSignInError extends Error {
  constructor(readonly code: GoogleSignInErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'GoogleSignInError';
  }
}

const native =
  Platform.OS === 'android'
    ? requireOptionalNativeModule<NativeGoogleCredentialSignIn>('GoogleCredentialSignIn')
    : null;

const KNOWN: readonly string[] = [
  'ERR_CANCELLED',
  'ERR_NO_CREDENTIAL',
  'ERR_SIGN_IN_FAILED',
  'ERR_UNEXPECTED_CREDENTIAL',
  'ERR_NO_ACTIVITY',
];

export function isGoogleSignInAvailable(): boolean {
  return native !== null;
}

/** Returns the Google ID token whose `nonce` claim equals `nonce`. */
export async function signInWithGoogle(serverClientId: string, nonce: string): Promise<string> {
  if (!native) throw new GoogleSignInError('ERR_UNSUPPORTED_PLATFORM');
  try {
    const { idToken } = await native.signIn(serverClientId, nonce);
    return idToken;
  } catch (error) {
    const code = (error as { code?: string }).code;
    throw new GoogleSignInError(
      code && KNOWN.includes(code) ? (code as GoogleSignInErrorCode) : 'ERR_SIGN_IN_FAILED',
    );
  }
}

export async function clearGoogleCredentialState(): Promise<void> {
  await native?.signOut();
}
