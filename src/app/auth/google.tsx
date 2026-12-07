import { consumeCurrentGoogleRedirect } from '@/auth/google-sign-in';
import { GoogleRedirectScreen } from '@/features/auth/GoogleRedirectScreen';

/** Web return route of "Sign in with Google"; native builds redirect home. */
export default function GoogleReturn() {
  return <GoogleRedirectScreen consume={consumeCurrentGoogleRedirect} />;
}
