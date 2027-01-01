import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const fakePayPalUrl = `http://127.0.0.1:${process.env.E2E_PAYPAL_PORT || 5056}`;
// The page calls the fake PayPal API through the shop's own address, since its
// security headers only let it call itself and PayPal
const PAYPAL_PATH = '/__fake-paypal';
const paypalSdkStub = readFileSync(new URL('./paypalSdkStub.js', import.meta.url), 'utf8')
  .replaceAll('__FAKE_PAYPAL_URL__', PAYPAL_PATH);

// What the browser saw, printed if the test fails (CI keeps only the log)
let browserLog;

test.beforeEach(async ({ page }) => {
  browserLog = [];
  page.on('console', (msg) => browserLog.push(`console.${msg.type()}: ${msg.text()}`));
  page.on('pageerror', (err) => browserLog.push(`page error: ${err.message}`));
  page.on('requestfailed', (req) =>
    browserLog.push(`request failed: ${req.method()} ${req.url()} (${req.failure()?.errorText})`)
  );
  page.on('response', async (res) => {
    if (res.status() >= 400) {
      const body = await res.text().catch(() => '');
      browserLog.push(`${res.status()} ${res.request().method()} ${res.url()} ${body.slice(0, 300)}`);
    }
  });
});

test.afterEach(async ({ page }, testInfo) => {
  if (testInfo.status !== testInfo.expectedStatus) {
    const text = await page.locator('body').innerText().catch(() => '(page closed)');
    console.log(`\n--- Page at ${page.url()} ---\n${text}\n--- Browser log ---\n${browserLog.join('\n')}\n`);
  }
});

test.beforeEach(async ({ context }) => {
  // Keep the test to this machine: refuse anything but the shop and the fake
  // PayPal API...
  await context.route(/^https?:\/\/(?!localhost[:/]|127\.0\.0\.1[:/])/, (route) =>
    route.abort()
  );
  // ...and serve the PayPal SDK stand-in in place of the real script. Routes
  // added later take precedence.
  await context.route('https://www.paypal.com/sdk/js**', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: paypalSdkStub })
  );
  await context.route(`**${PAYPAL_PATH}/**`, async (route) => {
    const path = new URL(route.request().url()).pathname.slice(PAYPAL_PATH.length);
    await route.fulfill({ response: await route.fetch({ url: fakePayPalUrl + path }) });
  });
});

test('a new shopper registers, checks out and pays with PayPal', async ({ page }) => {
  const email = `shopper-${Date.now()}@example.com`;

  // Browse as a guest and add two of a product to the cart
  await page.goto('/');
  // From the product list, by its picture. What's under the mouse there is the
  // link with the product's name, which is what a screen reader says
  const picture = page
    .locator('.card')
    .filter({ hasText: 'Airpods Wireless Bluetooth Headphones' })
    .locator('img');
  await picture.scrollIntoViewIfNeeded();
  const box = await picture.boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  const underMouse = await page.evaluate(
    (point) => document.elementFromPoint(...point).closest('a')?.textContent,
    [x, y]
  );
  expect(underMouse).toBe('Airpods Wireless Bluetooth Headphones');
  await page.mouse.click(x, y);
  await expect(page).toHaveURL(/\/product\/[0-9a-f]{24}$/);
  await expect(page.getByText('Price: $89.99')).toBeVisible();
  await page.getByRole('combobox').selectOption('2');
  await page.getByRole('button', { name: 'Add To Cart' }).click();

  await expect(page).toHaveURL(/\/cart$/);
  await expect(page.getByText('Subtotal (2) items')).toBeVisible();
  await expect(page.getByText('$179.98')).toBeVisible();
  await page.getByRole('button', { name: 'Proceed To Checkout' }).click();

  // Checkout asks a guest to sign in; register instead, keeping the redirect
  await expect(page).toHaveURL(/\/login\?redirect=/);
  await page.getByRole('link', { name: 'Register' }).click();
  await page.getByLabel('Name').fill('Sam Shopper');
  await page.getByLabel('Email Address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('s3cret-pass');
  await page.getByLabel('Confirm Password').fill('s3cret-pass');
  await page.getByRole('button', { name: 'Register' }).click();

  // Shipping
  await expect(page).toHaveURL(/\/shipping$/);
  await expect(page.getByRole('button', { name: 'Sam Shopper' })).toBeVisible();
  await page.getByLabel('Address').fill('1 Main St');
  await page.getByLabel('City').fill('Boston');
  await page.getByLabel('Postal Code').fill('02101');
  await page.getByLabel('Country').fill('USA');
  await page.getByRole('button', { name: 'Continue' }).click();

  // Payment method
  await expect(page).toHaveURL(/\/payment$/);
  await expect(page.getByLabel('PayPal or Credit Card')).toBeChecked();
  await page.getByRole('button', { name: 'Continue' }).click();

  // Review: $179.98 of items is over $100, so shipping is free; 15% tax
  await expect(page).toHaveURL(/\/placeorder$/);
  const summary = page.locator('.list-group').filter({ hasText: 'Order Summary' });
  await expect(summary).toContainText('Items$179.98');
  await expect(summary).toContainText('Shipping$0.00');
  await expect(summary).toContainText('Tax$27.00');
  await expect(summary).toContainText('Total$206.98');
  await page.getByRole('button', { name: 'Place Order' }).click();

  // The order page, not yet paid; the cart has been emptied
  await expect(page).toHaveURL(/\/order\/[0-9a-f]{24}$/);
  const orderId = page.url().split('/').pop();
  await expect(page.getByRole('heading', { name: `Order ${orderId}` })).toBeVisible();
  await expect(page.getByText('Not Paid')).toBeVisible();
  await expect(page.getByText('1 Main St, Boston 02101, USA')).toBeVisible();
  // The same amounts as on the review page, with cents
  const orderSummary = page.locator('.list-group').filter({ hasText: 'Order Summary' });
  await expect(orderSummary).toContainText('Shipping$0.00');
  await expect(orderSummary).toContainText('Tax$27.00');
  await expect(orderSummary).toContainText('Total$206.98');
  await expect(page.getByRole('link', { name: /Cart/ })).not.toContainText('2');

  // Pay through the PayPal stand-in; the server checks the payment with the
  // fake PayPal API before marking the order paid
  await page.getByRole('button', { name: 'Pay with PayPal' }).click();
  await expect(page.getByText('Order is paid')).toBeVisible();
  await expect(page.getByText(/^Paid on /)).toBeVisible();
  await expect(page.getByText('Not Paid')).toHaveCount(0);
  await expect(page.getByText('Not Delivered')).toBeVisible();

  // The server's record agrees
  const response = await page.request.get(`/api/orders/${orderId}`);
  expect(response.ok()).toBe(true);
  const order = await response.json();
  expect(order).toMatchObject({
    isPaid: true,
    isDelivered: false,
    totalPrice: 206.98,
    user: { email },
    paymentResult: { status: 'COMPLETED', email_address: 'buyer@example.com' },
  });
  expect(order.paymentResult.id).toMatch(/^FAKE-/);
  expect(order.orderItems).toEqual([
    expect.objectContaining({ name: 'Airpods Wireless Bluetooth Headphones', qty: 2, price: 89.99 }),
  ]);

  // And the shopper's profile lists it as paid
  await page.getByRole('button', { name: 'Sam Shopper' }).click();
  await page.getByRole('link', { name: 'Profile' }).click();
  const row = page.getByRole('row').filter({ hasText: orderId });
  await expect(row).toContainText('$206.98');
  // The status icons are labelled with an SVG <title>, which getByTitle
  // (title attributes only) doesn't see
  const paid = row.getByRole('cell').nth(3);
  const delivered = row.getByRole('cell').nth(4);
  await expect(paid).toHaveText(/^[A-Z][a-z]{2} \d{1,2}, \d{4}$/); // e.g. "Dec 19, 2026"
  await expect(paid.locator('svg title')).toHaveCount(0);
  await expect(delivered.locator('svg title')).toHaveText('Not delivered');
});

test('a payment still counts when the shop never hears of it from the page', async ({ page }) => {
  // Register and place an order through the API, then sign the page in
  const api = page.request;
  const registered = await api.post('/api/users', {
    data: {
      name: 'Pat Payer',
      email: `payer-${Date.now()}@example.com`,
      password: 's3cret-pass',
    },
  });
  expect(registered.status()).toBe(201);
  const userInfo = await registered.json();
  const { products } = await (await api.get('/api/products')).json();
  const product = products.find((p) => p.countInStock > 0);
  const placed = await api.post('/api/orders', {
    headers: { 'X-CSRF-Token': userInfo.csrfToken },
    data: {
      orderItems: [{ _id: product._id, qty: 1 }],
      shippingAddress: {
        address: '1 Main St',
        city: 'Boston',
        postalCode: '02101',
        country: 'USA',
      },
      paymentMethod: 'PayPal',
    },
  });
  expect(placed.status()).toBe(201);
  const { _id: orderId } = await placed.json();
  await page.addInitScript(
    (info) => localStorage.setItem('userInfo', info),
    JSON.stringify(userInfo)
  );

  // PayPal takes the money, but the page's message to the shop is lost
  await page.route(`**/api/orders/${orderId}/pay`, (route) => route.abort());
  await page.goto(`/order/${orderId}`);
  await page.getByRole('button', { name: 'Pay with PayPal' }).click();
  await expect(page.getByText(/^PayPal took your payment/)).toBeVisible();
  await expect(page.getByText('Not Paid')).toBeVisible();

  await page.reload();
  await expect(page.getByText(/^Paid on /)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pay with PayPal' })).toHaveCount(0);
});
