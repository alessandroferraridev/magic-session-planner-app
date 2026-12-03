/**
 * Unit tests: pure logic and isolated components/hooks (test/unit).
 * Integration tests: screens with providers, query cache, i18n and a
 * controlled fetch (test/integration). Device E2E lives in .maestro.
 */
const shared = {
  preset: 'jest-expo',
  setupFilesAfterEnv: ['<rootDir>/test/setup.ts'],
};

/** @type {import('jest').Config} */
module.exports = {
  projects: [
    { ...shared, displayName: 'unit', testMatch: ['<rootDir>/test/unit/**/*.test.{ts,tsx}'] },
    {
      ...shared,
      displayName: 'integration',
      testMatch: ['<rootDir>/test/integration/**/*.test.{ts,tsx}'],
    },
  ],
  collectCoverageFrom: [
    'src/**/*.{ts,tsx}',
    '!src/**/*.d.ts',
    // Thin Expo Router entry files; their content is covered via the screens.
    '!src/app/**',
  ],
  coverageReporters: ['text-summary', 'lcov'],
  coverageThreshold: {
    global: { statements: 80, branches: 75, functions: 80, lines: 80 },
    // Critical authentication logic (testing-strategy.md): 90% branches.
    './src/auth/{auth-client,auth-api,device-secrets,providers,apple-sign-in}.ts': { branches: 90, statements: 90 },
    // Hosting contract and format setup mirror server rules: 90% branches.
    './src/{api/hosting-api,features/hosting/format-setup,features/hosting/hosting-errors}.ts': {
      branches: 90,
      statements: 90,
    },
  },
};
