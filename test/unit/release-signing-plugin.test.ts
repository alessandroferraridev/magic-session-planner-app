// eslint-disable-next-line @typescript-eslint/no-require-imports
const { applyReleaseSigning } = require('../../plugins/with-release-signing.js') as {
  applyReleaseSigning: (gradle: string) => string;
};

const TEMPLATE = `android {
    signingConfigs {
        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }
        release {
            // Caution! In production, you need to generate your own keystore file.
            signingConfig signingConfigs.debug
            minifyEnabled enableMinifyInReleaseBuilds
        }
    }
}`;

describe('release signing config plugin', () => {
  it('adds an environment-driven release key and keeps debug signing as fallback', () => {
    const out = applyReleaseSigning(TEMPLATE);
    expect(out).toContain("storeFile file(System.getenv('MSP_RELEASE_STORE_FILE'))");
    expect(out).toContain(
      "signingConfig System.getenv('MSP_RELEASE_STORE_FILE') ? signingConfigs.release : signingConfigs.debug",
    );
    // Debug builds are untouched.
    expect(out).toMatch(/debug \{\s*signingConfig signingConfigs\.debug/);
    // No secret values are written into the generated project.
    expect(out).not.toMatch(/storePassword '[^']+'\s*\n\s*keyAlias System/);
  });

  it('is idempotent and refuses unknown layouts', () => {
    const once = applyReleaseSigning(TEMPLATE);
    expect(applyReleaseSigning(once)).toBe(once);
    expect(() => applyReleaseSigning('android {}')).toThrow(/unexpected app\/build.gradle layout/);
  });
});
