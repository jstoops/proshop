import { readFileSync } from 'node:fs';
import { test as base, expect } from '@playwright/test';
import mongoose from 'mongoose';
import { paypalSandbox } from './paypalSandbox.js';
import { qaSettings } from './settings.js';
import { createAccount } from './testData.js';

const PAYPAL_PATH = '/__paypal-sandbox';
const paypalSdkStub = readFileSync(
  new URL('../e2e/paypalSdkStub.js', import.meta.url),
  'utf8'
).replaceAll('__FAKE_PAYPAL_URL__', PAYPAL_PATH);

/**
 * Replaces PayPal's button, whose popup needs a person, with the stand-in that
 * the CI browser test uses. Here it pays in the real PayPal sandbox.
 */
async function prepareContext(context, paypal) {
  // The browser needs nothing but the shop. Routes added later take precedence
  await context.route(/^https?:\/\/(?!localhost[:/])/, (route) => route.abort());
  await context.route('https://www.paypal.com/sdk/js**', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: paypalSdkStub })
  );
  await context.route(`**${PAYPAL_PATH}/**`, async (route) => {
    const request = route.request();
    const [, orderId] =
      new URL(request.url()).pathname.match(/\/orders\/([^/]+)\/capture$/) ?? [];
    // A card payment is captured as the order is created, so "capture" only
    // has to look it up
    const order = orderId
      ? await paypal.getOrder(orderId)
      : await paypal.pay(request.postDataJSON().purchase_units);
    await route.fulfill({ json: order });
  });
}

export async function signIn(page, { name, email, password }) {
  await page.goto('/login');
  await page.getByLabel('Email Address').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('button', { name })).toBeVisible();
}

/**
 * Requests with the page's session, which send its CSRF token as the page
 * does: the server refuses changes made with the session cookie alone.
 */
async function apiOf(page) {
  const { csrfToken } = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('userInfo'))
  );
  const { request } = page.context();
  const withToken = (options = {}) => ({
    ...options,
    headers: { 'X-CSRF-Token': csrfToken, ...options.headers },
  });
  return Object.fromEntries(
    ['get', 'post', 'put', 'patch', 'delete'].map((method) => [
      method,
      (url, options) => request[method](url, withToken(options)),
    ])
  );
}

export const test = base.extend({
  // The tests' own connection, for making test data and checking what the shop
  // stored. Only the shop itself creates collections and indexes
  database: [
    async ({}, use) => {
      const { mongoUri } = qaSettings(process.env);
      await mongoose.connect(mongoUri, { autoIndex: false, autoCreate: false });
      await use(mongoose.connection);
      await mongoose.disconnect();
    },
    { scope: 'worker', auto: true },
  ],

  paypal: [
    async ({}, use) => use(paypalSandbox(qaSettings(process.env).paypal)),
    { scope: 'worker' },
  ],

  context: async ({ context, paypal }, use) => {
    await prepareContext(context, paypal);
    await use(context);
  },

  // An admin, who owns the test's products
  admin: async ({}, use) => use(await createAccount('Admin', { isAdmin: true })),

  // Signs an account in, in a browser of its own: a new one unless given.
  // `api` sends requests with that browser's session
  openShop: async ({ browser, paypal }, use) => {
    const contexts = [];
    await use(async (nameOrAccount) => {
      const account =
        typeof nameOrAccount === 'string'
          ? await createAccount(nameOrAccount)
          : nameOrAccount;
      const context = await browser.newContext();
      contexts.push(context);
      await prepareContext(context, paypal);
      const page = await context.newPage();
      await signIn(page, account);
      return { account, page, api: await apiOf(page) };
    });
    await Promise.all(contexts.map((context) => context.close()));
  },
});

export { expect };
