import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Build variants follow the authentication specification:
 * production uses the base identifiers and scheme; staging (default for
 * development, test and E2E builds) appends `.staging` / `-staging` so both
 * can be installed side by side.
 */
type Variant = 'production' | 'staging';

const BASE_ID = 'com.alessandroferraridev.magicsessionplanner';
const BASE_SCHEME = 'magicsessionplanner';

function resolveVariant(value: string | undefined): Variant {
  if (value === undefined || value === '' || value === 'staging') return 'staging';
  if (value === 'production') return 'production';
  throw new Error(`Unsupported APP_VARIANT "${value}" (use staging or production)`);
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const variant = resolveVariant(process.env.APP_VARIANT);
  const production = variant === 'production';
  const id = production ? BASE_ID : `${BASE_ID}.staging`;

  return {
    ...config,
    name: production ? 'Magic Session Planner' : 'MSP Staging',
    slug: 'magic-session-planner',
    scheme: production ? BASE_SCHEME : `${BASE_SCHEME}-staging`,
    ios: { ...config.ios, bundleIdentifier: id },
    android: { ...config.android, package: id },
    plugins: [
      ...(config.plugins ?? []),
      [
        'expo-build-properties',
        {
          // Local and emulator test APIs use plain HTTP; production never does.
          android: { usesCleartextTraffic: !production },
        },
      ],
    ],
    extra: { ...config.extra, appVariant: variant },
  };
};
