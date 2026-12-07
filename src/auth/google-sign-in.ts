import {
  clearGoogleCredentialState,
  signInWithGoogle,
} from '../../modules/google-credential-sign-in';
import type { GoogleSignInAdapter } from './auth-client';
import type { RedirectOutcome } from './google-redirect';

/** Android Credential Manager (local Expo module); web: google-sign-in.web.ts. */
export const googleSignIn: GoogleSignInAdapter = {
  signIn: signInWithGoogle,
  signOut: clearGoogleCredentialState,
};

/** Native builds never receive a web redirect. */
export function consumeCurrentGoogleRedirect(): RedirectOutcome | null {
  return null;
}
