import { defineConfig, devices } from '@playwright/test';

/**
 * Web E2E (web.md): Chromium against the static export and the API E2E
 * server. Build first with `APP_E2E_AUTH=true EXPO_PUBLIC_API_BASE_URL=…
 * npm run build:web`; the API must allow this origin (WEB_ALLOWED_ORIGINS).
 */
const PORT = 4173;

export default defineConfig({
  testDir: 'test/web-e2e',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  retries: 0,
  workers: 1,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: `node scripts/serve-web.mjs dist ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
  },
});
