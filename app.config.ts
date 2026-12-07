import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Build variants follow the authentication specification:
 * production uses the base identifiers and scheme; staging (default for
 * development, test and E2E builds) appends `.staging` / `-staging` so both
 * can be installed side by side.
 *
 * Sign in with Apple is prepared but disabled: APP_APPLE_SIGN_IN=true adds the
 * iOS capability (requires the paid Apple Developer Program) and lets the app
 * show Apple when the API also enables it.
 */
type Variant = 'production' | 'staging';

const BASE_ID = 'com.alessandroferraridev.magicsessionplanner';
const BASE_SCHEME = 'magicsessionplanner';
/** Public identifier (authentication.md, provisioned Google OAuth clients). */
const GOOGLE_WEB_CLIENT_ID =
  '634233870593-r93muhptrnrjuolfp2f2emt9g20fstpq.apps.googleusercontent.com';
/** Expo project (push tokens); public identifier. */
const EAS_PROJECT_ID = '79e10f4f-4c6d-4834-a6b6-e7fe9021e660';

function resolveVariant(value: string | undefined): Variant {
  if (value === undefined || value === '' || value === 'staging') return 'staging';
  if (value === 'production') return 'production';
  throw new Error(`Unsupported APP_VARIANT "${value}" (use staging or production)`);
}

function resolveBuildNumber(value: string | undefined): number {
  if (value === undefined || value === '') return 1;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 2_100_000_000) {
    throw new Error(`APP_BUILD_NUMBER must be a positive integer, got "${value}"`);
  }
  return n;
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const variant = resolveVariant(process.env.APP_VARIANT);
  const production = variant === 'production';
  const id = production ? BASE_ID : `${BASE_ID}.staging`;
  const appleSignIn = process.env.APP_APPLE_SIGN_IN === 'true';
  const buildNumber = resolveBuildNumber(process.env.APP_BUILD_NUMBER);
  // Device E2E builds only: Google sign-in is answered by the E2E test API.
  const e2eAuth = process.env.APP_E2E_AUTH === 'true';
  if (e2eAuth && production) throw new Error('APP_E2E_AUTH is only allowed for staging builds');

  const scheme = production ? BASE_SCHEME : `${BASE_SCHEME}-staging`;

  return {
    ...config,
    name: production ? 'Magic Session Planner' : 'MSP Staging',
    slug: 'magic-session-planner',
    scheme,
    ios: {
      ...config.ios,
      bundleIdentifier: id,
      buildNumber: String(buildNumber),
      usesAppleSignIn: appleSignIn,
    },
    android: {
      ...config.android,
      package: id,
      versionCode: buildNumber,
      // Firebase config for FCM push, written by CI from a secret; builds
      // without it work, but cannot receive push notifications.
      ...(process.env.GOOGLE_SERVICES_FILE
        ? { googleServicesFile: process.env.GOOGLE_SERVICES_FILE }
        : {}),
      // Discovery needs only the city: approximate location, never precise or
      // background location (architecture.md "Geographic search").
      permissions: ['ACCESS_COARSE_LOCATION'],
      blockedPermissions: [
        'android.permission.ACCESS_FINE_LOCATION',
        'android.permission.ACCESS_BACKGROUND_LOCATION',
      ],
    },
    plugins: [
      ...(config.plugins ?? []),
      [
        'expo-build-properties',
        {
          // Local and emulator test APIs use plain HTTP; production never does.
          android: { usesCleartextTraffic: !production },
        },
      ],
      [
        'expo-location',
        {
          locationWhenInUsePermission:
            'Magic Session Planner uses your approximate position once, when you search, to find games in your city and nearby. It is not stored.',
          locationAlwaysPermission: false,
          locationAlwaysAndWhenInUsePermission: false,
          isIosBackgroundLocationEnabled: false,
          isAndroidBackgroundLocationEnabled: false,
          isAndroidForegroundServiceEnabled: false,
        },
      ],
      'expo-notifications',
      './plugins/with-release-signing.js',
    ],
    extra: {
      ...config.extra,
      eas: { projectId: EAS_PROJECT_ID },
      appVariant: variant,
      e2eAuth,
      // Providers this binary can perform; the API decides which are enabled.
      buildAuthProviders: appleSignIn ? ['google', 'apple'] : ['google'],
      // Google OAuth Web (server) client ID: public, the ID token audience.
      googleWebClientId: process.env.GOOGLE_WEB_CLIENT_ID ?? GOOGLE_WEB_CLIENT_ID,
      // Apple browser-flow return route; the API's APPLE_APP_RETURN_URL must match.
      appleReturnUrl: `${scheme}://auth/apple`,
    },
  };
};
