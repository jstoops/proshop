// The test data the real-database tests make, and how it's removed again.
//
// One rule keeps the demo data safe: everything belongs to a test account, and
// a test account is one whose email is on the domain below. ".example" is
// reserved, so no real account can have such an email. Cleaning up removes the
// test accounts, with the orders, products and uploaded images that are
// theirs, and nothing else. So tests must only order, review and change
// products of their own.
import { randomUUID } from 'node:crypto';
import User from '../backend/models/userModel.js';
import Product from '../backend/models/productModel.js';
import Order from '../backend/models/orderModel.js';
import Image from '../backend/models/imageModel.js';

const TEST_DOMAIN = 'qa-e2e.example';

/** Names one run of the tests, so that it only cleans up after itself. */
export function newRunId() {
  return `r${Date.now().toString(36)}${randomUUID().slice(0, 4)}`;
}

function checkRunId(runId) {
  // It goes into a regular expression that decides what is deleted
  if (typeof runId !== 'string' || !/^[a-z0-9]+$/.test(runId)) {
    throw new Error(`Invalid run id: ${runId}`);
  }
  return runId;
}

/** A new email for a test account of this run. */
export function testEmail(name, runId = process.env.QA_RUN_ID) {
  const unique = randomUUID().slice(0, 8);
  return `${name.toLowerCase()}-${unique}@${checkRunId(runId)}.${TEST_DOMAIN}`;
}

/** Creates a test account, returned with the password to sign in with. */
export async function createAccount(name, { isAdmin = false } = {}) {
  const account = {
    name: `QA ${name}`,
    email: testEmail(name),
    password: randomUUID(),
  };
  const { _id } = await User.create({ ...account, isAdmin });
  return { ...account, _id };
}

/**
 * Creates a product that belongs to a test account. Its name is unique: the
 * label and a random ending, unless a whole `name` is given.
 */
export async function createProduct(owner, { label = 'product', ...fields } = {}) {
  return Product.create({
    user: owner._id,
    name: `QA ${label} ${randomUUID().slice(0, 8)}`,
    image: '/images/sample.jpg',
    brand: 'QA',
    category: 'QA',
    description: 'Made by the real-database tests, which remove it when they end',
    price: 19.99,
    countInStock: 5,
    ...fields,
  });
}

/**
 * Removes test accounts and their orders, products and uploaded images: those
 * of one run, or those made before a time (left behind by a run that was
 * killed). The shop keeps the images in MongoDB for these tests.
 *
 * @param {{ runId: string } | { createdBefore: Date }} which
 * @returns {Promise<{ users: number, products: number, orders: number, images: number }>}
 */
export async function removeTestData({ runId, createdBefore }) {
  if ((runId === undefined) === (createdBefore === undefined)) {
    throw new Error('Give either a run id or a time');
  }
  const run = runId === undefined ? '[a-z0-9]+' : checkRunId(runId);
  const domain = TEST_DOMAIN.replaceAll('.', '\\.');

  // Read the stored emails as they are, in any case: cleaning up has to work
  // when the shop has stored one wrongly too
  const accounts = await User.collection
    .find(
      {
        email: { $regex: `^[^@\\s]+@${run}\\.${domain}$`, $options: 'i' },
        ...(createdBefore && { createdAt: { $lt: createdBefore } }),
      },
      { projection: { _id: 1 } }
    )
    .toArray();
  const theirs = { user: { $in: accounts.map(({ _id }) => _id) } };

  // The accounts go last: if this is interrupted, the next run can still find
  // what is left
  const orders = await Order.deleteMany(theirs);
  const products = await Product.deleteMany(theirs);
  const images = await Image.deleteMany(theirs);
  const users = await User.deleteMany({ _id: theirs.user });
  return {
    users: users.deletedCount,
    products: products.deletedCount,
    orders: orders.deletedCount,
    images: images.deletedCount,
  };
}
