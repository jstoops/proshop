// Checks every page against WCAG 2.2 level AA (NFR-33) with axe, on a computer
// and on a phone. It finds problems such as low contrast and missing labels,
// but not all: using the shop with only a keyboard is checked by hand.
//
// The pages are the built ones, but their data comes from this file, so that
// each state can be shown without making it happen first.
import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'];

const paypalSdkStub = readFileSync(new URL('./paypalSdkStub.js', import.meta.url), 'utf8');

const date = '2024-05-01T10:00:00.000Z';
const jane = { _id: 'u1', name: 'Jane Doe', email: 'jane@example.com', isAdmin: false };
const ada = { _id: 'a1', name: 'Ada Admin', email: 'ada@example.com', isAdmin: true };

const phone = {
  _id: 'p1',
  name: 'iPhone 13 Pro 256GB Memory',
  image: '/images/phone.jpg',
  brand: 'Apple',
  category: 'Electronics',
  description: 'A phone with a triple camera.',
  price: 599.99,
  countInStock: 7,
  rating: 3.5,
  numReviews: 1,
  reviews: [{ _id: 'r1', name: 'Sam', rating: 4, comment: 'Good', createdAt: date }],
};
const soldOut = {
  ...phone,
  _id: 'p2',
  name: 'Logitech Mouse',
  image: '/images/mouse.jpg',
  countInStock: 0,
  numReviews: 0,
  reviews: [],
};

const shippingAddress = {
  address: '1 Main St',
  city: 'Boston',
  postalCode: '02101',
  country: 'USA',
};
const unpaid = {
  _id: 'o1',
  user: jane,
  orderItems: [{ ...phone, product: 'p1', qty: 1 }],
  shippingAddress,
  paymentMethod: 'PayPal',
  itemsPrice: 599.99,
  shippingPrice: 0,
  taxPrice: 90,
  totalPrice: 689.99,
  isPaid: false,
  isDelivered: false,
  createdAt: date,
  expiresAt: date,
};
const paid = {
  ...unpaid,
  _id: 'o2',
  expiresAt: undefined,
  isPaid: true,
  paidAt: date,
  paymentResult: { id: 'PAY-1' },
};
const returned = {
  ...paid,
  _id: 'o3',
  isDelivered: true,
  deliveredAt: date,
  returnedAt: date,
  returnRecordedBy: { by: 'a1', name: 'Ada Admin' },
  refundDue: true,
};
const expired = {
  ...unpaid,
  _id: 'o4',
  expiresAt: undefined,
  closedAt: date,
  closedReason: 'expired',
};
const deliveredUnpaid = {
  ...unpaid,
  _id: 'o5',
  expiresAt: undefined,
  isDelivered: true,
  deliveredAt: date,
  unpaidDelivery: { by: 'a1', name: 'Ada Admin', justification: 'Paid in cash' },
};
const orders = [unpaid, paid, returned, expired, deliveredUnpaid];

const api = {
  '/api/config/paypal': { clientId: 'client-id' },
  '/api/products': { products: [phone, soldOut], page: 1, pages: 3 },
  '/api/products/top': [phone, soldOut],
  '/api/products/p1': phone,
  '/api/products/p2': soldOut,
  '/api/orders': orders,
  '/api/orders/mine': orders,
  '/api/users': [ada, jane],
  '/api/users/u1': jane,
  ...Object.fromEntries(orders.map((order) => [`/api/orders/${order._id}`, order])),
};

// Every route in frontend/src/index.jsx, and the states that look different.
// `shows` is on the page once it has loaded, and `title` is in the browser's tab,
// followed by the shop's name
const pages = [
  { name: 'home', title: 'Welcome To JDSCraft Shop!', path: '/', shows: '1 reviews' },
  { name: 'search results', title: 'Search: phone', path: '/search/phone', shows: 'Go Back' },
  {
    name: 'no search results',
    title: 'Search: nothing',
    path: '/search/nothing',
    shows: 'No products found',
  },
  {
    name: 'product',
    title: 'iPhone 13 Pro 256GB Memory',
    path: '/product/p1',
    shows: 'Add To Cart',
  },
  {
    name: 'product, signed in',
    title: 'iPhone 13 Pro 256GB Memory',
    path: '/product/p1',
    as: jane,
    shows: 'Write a Customer Review',
  },
  {
    name: 'product out of stock',
    title: 'Logitech Mouse',
    path: '/product/p2',
    shows: 'Out Of Stock',
  },
  {
    name: 'page that fails to load',
    title: 'Product',
    path: '/product/none',
    shows: 'Product not found',
  },
  { name: 'cart', title: 'Shopping Cart', path: '/cart', shows: 'Proceed To Checkout' },
  {
    name: 'empty cart',
    title: 'Shopping Cart',
    path: '/cart',
    cart: [],
    shows: 'Your cart is empty',
  },
  { name: 'sign in', title: 'Sign In', path: '/login', shows: 'New Customer?' },
  { name: 'register', title: 'Register', path: '/register', shows: 'Already have an account?' },
  { name: 'shipping', title: 'Shipping', path: '/shipping', as: jane, shows: 'Postal Code' },
  { name: 'payment', title: 'Payment Method', path: '/payment', as: jane, shows: 'Select Method' },
  {
    name: 'place order',
    title: 'Place Order',
    path: '/placeorder',
    as: jane,
    shows: 'Order Summary',
  },
  { name: 'profile', title: 'Profile', path: '/profile', as: jane, shows: 'My Orders' },
  {
    name: 'unpaid order',
    title: 'Order o1',
    path: '/order/o1',
    as: jane,
    shows: 'Pay with PayPal',
  },
  {
    name: 'delivering an unpaid order',
    title: 'Order o1',
    path: '/order/o1',
    as: ada,
    shows: 'Deliver Without Payment',
    open: 'Deliver Without Payment',
  },
  { name: 'paid order', title: 'Order o2', path: '/order/o2', as: ada, shows: 'Mark As Delivered' },
  { name: 'returned order', title: 'Order o3', path: '/order/o3', as: ada, shows: 'Returned on' },
  { name: 'expired order', title: 'Order o4', path: '/order/o4', as: jane, shows: 'Expired on' },
  {
    name: 'order delivered unpaid',
    title: 'Order o5',
    path: '/order/o5',
    as: ada,
    shows: 'Paid in cash',
  },
  {
    name: 'admin: orders',
    title: 'Orders',
    path: '/admin/orderlist',
    as: ada,
    shows: 'Refund due',
  },
  {
    name: 'admin: products',
    title: 'Products',
    path: '/admin/productlist',
    as: ada,
    shows: 'Create Product',
  },
  {
    name: 'admin: edit product',
    title: 'Edit Product',
    path: '/admin/product/p1/edit',
    as: ada,
    shows: 'Count In Stock',
  },
  {
    name: 'admin: users',
    title: 'Users',
    path: '/admin/userlist',
    as: ada,
    shows: 'jane@example.com',
  },
  {
    name: 'admin: edit user',
    title: 'Edit User',
    path: '/admin/user/u1/edit',
    as: ada,
    shows: 'Is Admin',
  },
  {
    name: 'open menu',
    title: 'Shopping Cart',
    path: '/cart',
    as: ada,
    shows: 'Proceed To Checkout',
    menu: true,
  },
];

// What axe found, short enough to read in CI's log
function describe(violations) {
  return violations.flatMap(({ id, help, nodes }) =>
    nodes.map(
      ({ target, failureSummary }) =>
        `${id} (${help}): ${target.join(' ')}\n    ${failureSummary.split('\n').slice(1).join(' ').trim()}`
    )
  );
}

for (const [device, viewport] of [
  ['computer', { width: 1280, height: 800 }],
  ['phone', { width: 375, height: 700 }],
]) {
  test.describe(`WCAG 2.2 AA on a ${device}`, () => {
    // No animations: a page caught fading in has colours of its own
    test.use({ viewport, contextOptions: { reducedMotion: 'reduce' } });

    for (const { name, title, path, as, cart = [{ ...phone, qty: 1 }], shows, open, menu } of pages) {
      test(name, async ({ page, context }) => {
        await context.route(/^https?:\/\/(?!localhost[:/])/, (route) => route.abort());
        await context.route('https://www.paypal.com/sdk/js**', (route) =>
          route.fulfill({ contentType: 'text/javascript', body: paypalSdkStub })
        );
        await context.route('**/api/**', (route) => {
          const url = new URL(route.request().url());
          if (url.searchParams.get('keyword') === 'nothing') {
            return route.fulfill({ json: { products: [], page: 1, pages: 0 } });
          }
          const body = api[url.pathname];
          return body
            ? route.fulfill({ json: body })
            : route.fulfill({ status: 404, json: { message: 'Product not found' } });
        });
        await page.addInitScript(
          ([userInfo, stored]) => {
            if (userInfo) localStorage.setItem('userInfo', userInfo);
            localStorage.setItem('cart', stored);
          },
          [
            as && JSON.stringify({ ...as, csrfToken: 'x' }),
            JSON.stringify({
              cartItems: cart,
              shippingAddress,
              paymentMethod: 'PayPal',
              itemsPrice: '599.99',
              shippingPrice: '0.00',
              taxPrice: '90.00',
              totalPrice: '689.99',
            }),
          ]
        );

        await page.goto(path);
        await expect(page.getByText(shows).first()).toBeVisible();
        await expect(page).toHaveTitle(name === 'home' ? title : `${title} - JDSCraft`);
        if (open) await page.getByRole('button', { name: open }).click();
        if (menu) {
          if (device === 'phone') await page.getByLabel('Toggle navigation').click();
          await page.getByRole('button', { name: 'Admin', exact: true }).click();
          await expect(page.getByRole('link', { name: 'Users' })).toBeVisible();
        }

        const { violations } = await new AxeBuilder({ page })
          .options({
            runOnly: WCAG_22_AA,
            // Off by default in axe, but WCAG 2.2 AA needs it (2.5.8)
            rules: { 'target-size': { enabled: true } },
          })
          .analyze();
        expect(describe(violations)).toEqual([]);
      });
    }
  });
}
