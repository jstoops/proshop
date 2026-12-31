import mongoose from 'mongoose';
import Order from '../backend/models/orderModel.js';
import Product from '../backend/models/productModel.js';
import { expect, test } from './fixtures.js';
import { createProduct, testEmail } from './testData.js';

const stockOf = async (product) => (await Product.findById(product._id)).countInStock;

const shippingAddress = {
  address: '1 Main St',
  city: 'Boston',
  postalCode: '02101',
  country: 'USA',
};

const postOrder = (api, product, qty) =>
  api.post('/api/orders', {
    data: {
      orderItems: [{ _id: product._id, qty }],
      shippingAddress,
      paymentMethod: 'PayPal',
    },
  });

async function placeOrder(api, product, qty) {
  const response = await postOrder(api, product, qty);
  expect(response.status(), await response.text()).toBe(201);
  return response.json();
}

async function fillShippingAndPayment(page) {
  await expect(page).toHaveURL(/\/shipping$/);
  await page.getByLabel('Address').fill(shippingAddress.address);
  await page.getByLabel('City').fill(shippingAddress.city);
  await page.getByLabel('Postal Code').fill(shippingAddress.postalCode);
  await page.getByLabel('Country').fill(shippingAddress.country);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page).toHaveURL(/\/payment$/);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page).toHaveURL(/\/placeorder$/);
}

test('a new shopper finds a product, registers, orders two, pays, and gets them', async ({
  page,
  admin,
  openShop,
}) => {
  const product = await createProduct(admin, { label: 'usb c/hdmi cable' });
  const email = testEmail('Sam');

  await test.step('search for the product and add two to the cart', async () => {
    await page.goto('/');
    await page.getByPlaceholder('Search Products...').fill(product.name);
    await page.getByRole('button', { name: 'Search' }).click();
    await page.getByRole('link', { name: product.name }).click();
    await expect(page.getByText('Price: $19.99')).toBeVisible();
    await page.getByRole('combobox').selectOption('2');
    await page.getByRole('button', { name: 'Add To Cart' }).click();
    await expect(page.getByText('Subtotal (2) items')).toBeVisible();
    await page.getByRole('button', { name: 'Proceed To Checkout' }).click();
  });

  await test.step('register on the way to the checkout', async () => {
    await page.getByRole('link', { name: 'Register' }).click();
    await page.getByLabel('Name').fill('QA Sam');
    await page.getByLabel('Email Address').fill(email.toUpperCase());
    await page.getByLabel('Password', { exact: true }).fill('s3cret-pass');
    await page.getByLabel('Confirm Password').fill('s3cret-pass');
    await page.getByRole('button', { name: 'Register' }).click();
    await fillShippingAndPayment(page);
  });

  await test.step('place the order, which takes the stock', async () => {
    expect(await stockOf(product)).toBe(5);
    await page.getByRole('button', { name: 'Place Order' }).click();
    await expect(page.getByRole('heading', { name: /^Order [0-9a-f]{24}$/ })).toBeVisible();
    await expect(page.getByText('Not Paid')).toBeVisible();
    // 2 x $19.99, $10 shipping (under $100) and 15% tax
    await expect(page.locator('.list-group').filter({ hasText: 'Order Summary' })).toContainText(
      'Total$55.98'
    );
    expect(await stockOf(product)).toBe(3);
  });
  const orderId = page.url().split('/').pop();

  await test.step('pay in the PayPal sandbox, which does not take it again', async () => {
    await page.getByRole('button', { name: 'Pay with PayPal' }).click();
    await expect(page.getByText(/^Paid on /)).toBeVisible();
    expect(await stockOf(product)).toBe(3);
  });

  await test.step('an admin marks it delivered', async () => {
    const shop = await openShop(admin);
    await shop.page.goto(`/order/${orderId}`);
    await shop.page.getByRole('button', { name: 'Mark As Delivered' }).click();
    await expect(shop.page.getByText(/^Delivered on /)).toBeVisible();
  });

  await test.step('the shopper sees it, and the database agrees', async () => {
    await page.reload();
    await expect(page.getByText(/^Delivered on /)).toBeVisible();
    await page.goto('/profile');
    await expect(page.getByRole('row').filter({ hasText: orderId })).toContainText('$55.98');

    const order = await Order.findById(orderId).populate('user');
    expect(order).toMatchObject({ isPaid: true, isDelivered: true, totalPrice: 55.98 });
    expect(order.user.email).toBe(email);
    expect(order.paymentResult.status).toBe('COMPLETED');
    expect(order.orderItems).toHaveLength(1);
    expect(order.orderItems[0]).toMatchObject({ name: product.name, qty: 2, price: 19.99 });
  });
});

test('an admin records a returned order, which puts its items back and is due for a refund', async ({
  admin,
  openShop,
  paypal,
}) => {
  const product = await createProduct(admin, { countInStock: 5 });
  const [ann, staff] = await Promise.all([openShop('Ann'), openShop(admin)]);
  const order = await placeOrder(ann.api, product, 2);
  const payment = await paypal.payUsd(order.totalPrice.toFixed(2), order._id);
  const paid = await ann.api.put(`/api/orders/${order._id}/pay`, {
    data: { id: payment.id, status: payment.status },
  });
  expect(paid.status(), await paid.text()).toBe(200);

  const { page } = staff;
  await page.goto(`/order/${order._id}`);
  await page.getByRole('button', { name: 'Mark As Delivered' }).click();
  await expect(page.getByText(/^Delivered on /)).toBeVisible();
  expect(await stockOf(product)).toBe(3);
  page.on('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Mark As Returned' }).click();

  await expect(page.getByText(/^Returned on .*, recorded by /)).toBeVisible();
  await expect(page.getByText(/its payment will be refunded/)).toBeVisible();
  expect(await stockOf(product)).toBe(5);
  expect(await Order.findById(order._id)).toMatchObject({
    isPaid: true,
    refundDue: true,
    stockReserved: false,
  });

  await ann.page.goto('/profile');
  const row = ann.page.getByRole('row').filter({ hasText: order._id });
  await expect(row).toContainText('Refund due');
  await expect(row).toContainText('Returned');
  // Once only
  expect((await staff.api.put(`/api/orders/${order._id}/return`)).status()).toBe(400);
  expect(await stockOf(product)).toBe(5);
});

test('sells the last item to only one of two shoppers', async ({ admin, openShop }) => {
  const product = await createProduct(admin, { label: 'last item', countInStock: 1 });
  const pages = await Promise.all(
    ['Ann', 'Bob'].map(async (name) => {
      const { page } = await openShop(name);
      await page.goto(`/product/${product._id}`);
      await page.getByRole('button', { name: 'Add To Cart' }).click();
      await page.getByRole('button', { name: 'Proceed To Checkout' }).click();
      await fillShippingAndPayment(page);
      return page;
    })
  );

  await Promise.all(
    pages.map((page) => page.getByRole('button', { name: 'Place Order' }).click())
  );

  const outcomes = await Promise.all(
    pages.map(async (page) => {
      const placed = page.getByRole('heading', { name: /^Order [0-9a-f]{24}$/ });
      const soldOut = page.getByText(`Not enough stock for ${product.name}`).first();
      await expect(placed.or(soldOut)).toBeVisible();
      return (await placed.isVisible()) ? 'placed' : 'sold out';
    })
  );
  expect(outcomes.sort()).toEqual(['placed', 'sold out']);
  expect(await stockOf(product)).toBe(0);
  expect(await Order.countDocuments({ 'orderItems.product': product._id })).toBe(1);
});

test('never sells more than there is when many orders arrive at once', async ({
  admin,
  openShop,
}) => {
  const product = await createProduct(admin, { label: 'popular item', countInStock: 3 });
  const { api } = await openShop('Ann');

  const responses = await Promise.all(
    Array.from({ length: 8 }, () => postOrder(api, product, 1))
  );

  const statuses = responses.map((response) => response.status());
  expect(statuses.filter((status) => status === 201)).toHaveLength(3);
  expect(statuses.filter((status) => status === 400)).toHaveLength(5);
  expect(await stockOf(product)).toBe(0);
  expect(await Order.countDocuments({ 'orderItems.product': product._id })).toBe(3);
});

test('accepts only a completed PayPal payment of the full amount for the order, once', async ({
  admin,
  openShop,
  paypal,
}) => {
  const product = await createProduct(admin);
  const { api } = await openShop('Ann');
  const order = await placeOrder(api, product, 1);
  const total = order.totalPrice.toFixed(2);
  const pay = async (orderId, payment) => {
    const response = await api.put(`/api/orders/${orderId}/pay`, {
      data: { id: payment.id, status: payment.status },
    });
    return [response.status(), (await response.json()).message];
  };

  expect(await pay(order._id, await paypal.createUnpaid(total, order._id))).toEqual([
    400,
    'Payment not verified',
  ]);
  expect(await pay(order._id, await paypal.payUsd('1.00', order._id))).toEqual([
    400,
    'Incorrect amount paid',
  ]);
  // A payment for the full amount, but made for no order or another one
  const another = await placeOrder(api, product, 1);
  for (const forOrder of [undefined, another._id]) {
    expect(await pay(order._id, await paypal.payUsd(total, forOrder))).toEqual([
      400,
      'Payment is for a different order',
    ]);
  }
  expect((await Order.findById(order._id)).isPaid).toBe(false);

  const payment = await paypal.payUsd(total, order._id);
  expect(await pay(order._id, payment)).toEqual([200, undefined]);
  // Told again of the same payment, the shop still says it's paid
  expect(await pay(order._id, payment)).toEqual([200, undefined]);
  const second = await paypal.payUsd(total, order._id);
  expect(await pay(order._id, second)).toEqual([400, 'Order is already paid']);

  expect(await pay(another._id, payment)).toEqual([400, 'Transaction has been used before']);
  expect((await Order.findById(another._id)).isPaid).toBe(false);
});

test('finds a PayPal payment that the order page never reported', async ({
  admin,
  openShop,
  paypal,
}) => {
  const product = await createProduct(admin);
  const { page, api } = await openShop('Ann');
  const order = await placeOrder(api, product, 1);
  const total = order.totalPrice.toFixed(2);
  const start = async (payment) => {
    const response = await api.put(`/api/orders/${order._id}/paypal-order`, {
      data: { id: payment.id },
    });
    expect(response.status(), await response.text()).toBe(200);
  };

  await start(await paypal.createUnpaid(total, order._id));
  await page.goto(`/order/${order._id}`);
  await expect(page.getByText(/^Not Paid/)).toBeVisible();

  await start(await paypal.payUsd(total, order._id));
  await page.reload();
  await expect(page.getByText(/^Paid on /)).toBeVisible();
});

test("keeps a shopper's order from other shoppers", async ({ admin, openShop, request }) => {
  const product = await createProduct(admin);
  const [ann, bob, staff] = await Promise.all([
    openShop('Ann'),
    openShop('Bob'),
    openShop(admin),
  ]);
  const { _id } = await placeOrder(ann.api, product, 1);
  const status = async (api, path) => (await api.get(path)).status();

  expect(await status(ann.api, `/api/orders/${_id}`)).toBe(200);
  expect(await status(staff.api, `/api/orders/${_id}`)).toBe(200);
  expect(await status(bob.api, `/api/orders/${_id}`)).toBe(404);
  expect(await status(request, `/api/orders/${_id}`)).toBe(401);
  expect(await status(bob.api, '/api/orders')).toBe(401);
  const payment = await bob.api.put(`/api/orders/${_id}/pay`, { data: { id: 'ANY' } });
  expect(payment.status()).toBe(404);
});

test('a shopper cancels an unpaid order, and its items go back on sale', async ({
  admin,
  openShop,
}) => {
  const product = await createProduct(admin, { countInStock: 5 });
  const { page, api } = await openShop('Ann');
  const { _id } = await placeOrder(api, product, 2);
  expect(await stockOf(product)).toBe(3);

  await page.goto(`/order/${_id}`);
  await expect(page.getByText(/^Not Paid\. Pay by /)).toBeVisible();
  page.on('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Cancel Order' }).click();

  await expect(page.getByText('Order cancelled')).toBeVisible();
  await expect(page.getByText(/^Cancelled on /)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pay with PayPal' })).toHaveCount(0);
  expect(await stockOf(product)).toBe(5);

  // Once only, and it can't be paid now
  expect((await api.put(`/api/orders/${_id}/cancel`)).status()).toBe(400);
  const payment = await api.put(`/api/orders/${_id}/pay`, { data: { id: 'ANY' } });
  expect(payment.status()).toBe(400);
  expect(await stockOf(product)).toBe(5);
});

// The tests' server lets orders stay unpaid for about 11 years (see
// playwright.qa.config.js), so that the demo orders never expire. This one is
// made older than that
test('an order left unpaid too long expires, and its items go back on sale', async ({
  admin,
  openShop,
}) => {
  const product = await createProduct(admin, { countInStock: 5 });
  const { page, api } = await openShop('Bea');
  const { _id } = await placeOrder(api, product, 2);
  // Through the collection: the model doesn't let createdAt change
  await Order.collection.updateOne(
    { _id: new mongoose.Types.ObjectId(_id) },
    { $set: { createdAt: new Date('2000-01-01T00:00:00Z') } }
  );

  await page.goto(`/order/${_id}`);

  await expect(page.getByText(/^Expired on /)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cancel Order' })).toHaveCount(0);
  expect(await stockOf(product)).toBe(5);
  expect(await Order.findById(_id)).toMatchObject({
    closedReason: 'expired',
    stockReserved: false,
  });
});
