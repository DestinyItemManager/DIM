import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests that drive DIM in a real browser against a mocked
 * Bungie.net and DIM API. See e2e/fixtures.ts.
 *
 * If you already have `pnpm start` running, the tests reuse that dev server.
 */
export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [['list'], ['github'], ['html', { open: 'never' }]] : 'list',
  // Loading the full manifest into a fresh browser profile takes a while
  timeout: 90_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: 'https://localhost:8080',
    ignoreHTTPSErrors: true,
    locale: 'en-US',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'pnpm exec rspack serve --config ./config/webpack.ts --env=dev',
    url: 'https://localhost:8080',
    ignoreHTTPSErrors: true,
    reuseExistingServer: !process.env.CI,
    timeout: 300_000,
  },
});
