import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.E2E_PORT || 5055);

// Browser tests of the built app. Build the frontend first:
//   npm run build --prefix frontend && npm run test:e2e
export default defineConfig({
  testDir: './e2e',
  // One purchase at a time: the tests share one database
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 60_000,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    baseURL: `http://localhost:${port}`,
    trace: 'off',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // Lets a machine with its own Chromium use it (e.g. CHROMIUM_PATH=/opt/pw-browsers/chromium)
        launchOptions: process.env.CHROMIUM_PATH
          ? { executablePath: process.env.CHROMIUM_PATH }
          : {},
      },
    },
  ],
  webServer: {
    command: 'node e2e/server.js',
    url: `http://localhost:${port}/api/config/paypal`,
    // Starting MongoDB can take a while the first time (binary download)
    timeout: 180_000,
    reuseExistingServer: !process.env.CI,
    stdout: 'pipe',
    stderr: 'pipe',
  },
});
