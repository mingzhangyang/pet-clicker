import {defineConfig, devices} from '@playwright/test';

const DEV_PORT = 5177;
const PREVIEW_PORT = 4183;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  // Parallel browsers can starve Chromium and the two local Vite/Worker servers
  // on ordinary two-core CI runners. Serial files keep the gate deterministic;
  // individual application behavior remains concurrent where each test asks it
  // to be.
  workers: 1,
  timeout: 30_000,
  expect: {timeout: 7_500},
  reporter: 'list',
  use: {
    baseURL: `http://127.0.0.1:${DEV_PORT}`,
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
    {
      name: 'mobile-webkit',
      testIgnore: /csp\.spec\.ts/,
      use: {
        ...devices['iPhone 13'],
        viewport: {width: 390, height: 844},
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
      command: `npm run dev -- --host 127.0.0.1 --port ${DEV_PORT}`,
      url: `http://127.0.0.1:${DEV_PORT}`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    // Needs `dist/`, which `npm run verify` builds before it gets here.
    {
      command: `npm run preview -- --host 127.0.0.1 --port ${PREVIEW_PORT}`,
      url: `http://127.0.0.1:${PREVIEW_PORT}`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
