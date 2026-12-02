/**
 * Expo config plugin: sign Android release builds with the project's release
 * key when MSP_RELEASE_STORE_FILE is set (CI APK workflow), otherwise keep the
 * template's debug signing (local and E2E builds). Secrets never enter the
 * repository or the generated project: Gradle reads them from the environment.
 */
const { withAppBuildGradle } = require('expo/config-plugins');

const MARKER = '// msp-release-signing';

const RELEASE_SIGNING = `
        release { ${MARKER}
            if (System.getenv('MSP_RELEASE_STORE_FILE')) {
                storeFile file(System.getenv('MSP_RELEASE_STORE_FILE'))
                storePassword System.getenv('MSP_RELEASE_STORE_PASSWORD')
                keyAlias System.getenv('MSP_RELEASE_KEY_ALIAS')
                keyPassword System.getenv('MSP_RELEASE_STORE_PASSWORD')
            }
        }`;

function applyReleaseSigning(gradle) {
  if (gradle.includes(MARKER)) return gradle;
  const withConfig = gradle.replace(/signingConfigs\s*\{/, (m) => `${m}${RELEASE_SIGNING}`);
  const withBuildType = withConfig.replace(
    /(release\s*\{[^}]*?)signingConfig\s+signingConfigs\.debug/,
    "$1signingConfig System.getenv('MSP_RELEASE_STORE_FILE') ? signingConfigs.release : signingConfigs.debug",
  );
  if (withConfig === gradle || withBuildType === withConfig) {
    throw new Error('with-release-signing: unexpected app/build.gradle layout');
  }
  return withBuildType;
}

const withReleaseSigning = (config) =>
  withAppBuildGradle(config, (mod) => {
    mod.modResults.contents = applyReleaseSigning(mod.modResults.contents);
    return mod;
  });

module.exports = withReleaseSigning;
module.exports.applyReleaseSigning = applyReleaseSigning;
