import { randomUUID } from 'node:crypto';
import 'dotenv/config';
import { defineConfig, devices } from '@playwright/test';
import { qaSettings } from './e2e-qa/settings.js';
import { newRunId } from './e2e-qa/testData.js';

// Tests of the built app against the real QA database and the PayPal sandbox:
//   npm run test:qa
// Run by hand before a release to a production database, and never in CI. See
// "Testing against a real database" in docs/maintenance-plan.md.
const { mongoUri, paypal } = qaSettings(process.env);

// Playwright's workers load this file too, and inherit the run id
process.env.QA_RUN_ID ??= newRunId();

const port = Number(process.env.QA_PORT || 5065);

export default defineConfig({
  testDir: './e2e-qa',
  globalSetup: './e2e-qa/globalSetup.js',
  // Each test has accounts and products of its own, so they can run together
  fullyParallel: true,
  workers: 3,
  retries: 0,
  timeout: 90_000,
  // The database and PayPal are across the internet
  expect: { timeout: 20_000 },
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: `http://localhost:${port}`,
    screenshot: 'only-on-failure',
  },
  webServer: {
    // The shop as it runs in production, with these in place of what .env says
    command: 'node backend/server.js',
    env: {
      NODE_ENV: 'production',
      // Visitors connect directly
      PROXY_HOPS: '0',
      PORT: String(port),
      MONGO_URI: mongoUri,
      JWT_SECRET: randomUUID(),
      PAYPAL_API_URL: paypal.url,
      PAGINATION_LIMIT: '8',
      // Where cleaning up finds the test accounts' images
      IMAGE_STORAGE: 'mongodb',
      // About 11 years, so that the demo orders never expire here, though
      // their age would expire them on the hosted site. The tests make their
      // own orders older than that to see them expire
      UNPAID_ORDER_HOURS: '100000',
    },
    // Answers once the database is connected
    url: `http://localhost:${port}/api/products/top`,
    // Never test a server that was already running, whatever its database
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
