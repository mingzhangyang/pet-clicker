import {defineConfig, devices} from '@playwright/test';

const PREVIEW_PORT = 4173;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  timeout: 30_000,
  expect: {timeout: 7_500},
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:5173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'mobile-chromium',
      testIgnore: /csp\.spec\.ts/,
      use: {
        ...devices['Pixel 7'],
        viewport: {width: 390, height: 844},
      },
    },
    {
      name: 'desktop-chromium',
      testIgnore: /csp\.spec\.ts/,
      use: {
        ...devices['Desktop Chrome'],
        viewport: {width: 1440, height: 900},
      },
    },
    // The dev server serves `public/_headers` as a plain file. Only the preview
    // server runs the built worker, and only there does the production
    // Content-Security-Policy actually apply -- so the one spec that checks it
    // gets a project of its own pointed at that server.
    {
      name: 'production-headers',
      testMatch: /csp\.spec\.ts/,
      use: {
        ...devices['Desktop Chrome'],
        viewport: {width: 1440, height: 900},
        baseURL: `http://127.0.0.1:${PREVIEW_PORT}`,
      },
    },
  ],
  webServer: [
    {
      command: 'npm run dev -- --host 127.0.0.1',
      url: 'http://127.0.0.1:5173',
      reuseExistingServer: true,
      timeout: 60_000,
    },
    // Needs `dist/`, which `npm run verify` builds before it gets here.
    {
      command: `npm run preview -- --host 127.0.0.1 --port ${PREVIEW_PORT}`,
      url: `http://127.0.0.1:${PREVIEW_PORT}`,
      reuseExistingServer: true,
      timeout: 60_000,
    },
  ],
});
