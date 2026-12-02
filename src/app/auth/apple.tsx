import { Redirect } from 'expo-router';

/**
 * Return route of the Apple browser flow (`<scheme>://auth/apple?code=…`).
 * The pending auth session consumes the URL; this screen only prevents an
 * unmatched-route page if the system delivers the link to the router too.
 */
export default function AppleReturn() {
  return <Redirect href="/" />;
}
