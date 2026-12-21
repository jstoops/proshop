// The safety of the real-database tests (e2e-qa/), checked on an in-memory
// database: when they refuse to start, and that cleaning up after them can't
// remove anything else.
import { after, afterEach, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { clearDb, startDb, stopDb } from './helpers/db.js';
import User from '../models/userModel.js';
import Product from '../models/productModel.js';
import Order from '../models/orderModel.js';
import Image from '../models/imageModel.js';
import { qaSettings } from '../../e2e-qa/settings.js';
import {
  createAccount,
  createProduct,
  newRunId,
  removeTestData,
  testEmail,
} from '../../e2e-qa/testData.js';

describe('qaSettings', () => {
  const env = {
    QA_MONGO_URI: 'mongodb+srv://someone:s3cret@cluster.example.net/shop?w=majority',
    PAYPAL_API_URL: 'https://api-m.sandbox.paypal.com',
    PAYPAL_CLIENT_ID: 'client',
    PAYPAL_APP_SECRET: 'app-secret',
  };

  it('names the target without its credentials', () => {
    const settings = qaSettings(env);
    assert.equal(settings.mongoUri, env.QA_MONGO_URI);
    assert.equal(settings.target, 'database "shop" on cluster.example.net');
  });

  it('refuses to run in CI', () => {
    assert.throws(() => qaSettings({ ...env, CI: 'true' }), /must not run in CI/);
  });

  it('needs its own database address, and does not fall back to MONGO_URI', () => {
    assert.throws(
      () => qaSettings({ ...env, QA_MONGO_URI: undefined, MONGO_URI: env.QA_MONGO_URI }),
      /Set QA_MONGO_URI/
    );
  });

  it('refuses an address without a database name, or that is not MongoDB', () => {
    for (const uri of [
      'mongodb+srv://someone:s3cret@cluster.example.net',
      'mongodb+srv://someone:s3cret@cluster.example.net/?w=majority',
      'https://cluster.example.net/shop',
    ]) {
      assert.throws(() => qaSettings({ ...env, QA_MONGO_URI: uri }), (err) => {
        assert.match(err.message, /includes the database name/);
        assert.doesNotMatch(err.message, /s3cret/);
        return true;
      });
    }
  });

  it('refuses any PayPal but the sandbox', () => {
    for (const url of ['https://api-m.paypal.com', undefined]) {
      assert.throws(() => qaSettings({ ...env, PAYPAL_API_URL: url }), /sandbox/);
    }
    assert.throws(() => qaSettings({ ...env, PAYPAL_APP_SECRET: '' }), /PAYPAL_APP_SECRET/);
  });
});

describe('removeTestData', () => {
  before(startDb);
  after(stopDb);
  afterEach(clearDb);

  // As a shopper or the demo data would have
  const realAccount = (email) =>
    User.create({ name: 'Real', email, password: 'secret-password' });

  const order = (user, product) =>
    Order.create({
      user: user._id,
      orderItems: [
        { name: product.name, qty: 1, image: product.image, price: 1, product: product._id },
      ],
      shippingAddress: { address: '1 Main St', city: 'Boston', postalCode: '02101', country: 'USA' },
      paymentMethod: 'PayPal',
    });

  // As uploading it would have
  const image = (user) =>
    Image.create({
      name: `image-${new mongoose.Types.ObjectId()}.png`,
      contentType: 'image/png',
      data: Buffer.from('png'),
      user: user._id,
    });

  async function testRun() {
    const runId = newRunId();
    process.env.QA_RUN_ID = runId;
    const admin = await createAccount('Admin', { isAdmin: true });
    const shopper = await createAccount('Shopper');
    const product = await createProduct(admin);
    await order(shopper, product);
    await image(admin);
    return { runId, admin, shopper, product };
  }

  const counts = async () => ({
    users: await User.countDocuments(),
    products: await Product.countDocuments(),
    orders: await Order.countDocuments(),
    images: await Image.countDocuments(),
  });

  it("removes a run's accounts, products, orders and images, and nothing else", async () => {
    const lookalikes = await Promise.all(
      [
        'admin@email.com',
        'qa-e2e.example@email.com',
        'someone@qa-e2e.example',
        'someone@run.qa-e2e.example.com',
        'someone@run.qa-e2eXexample',
      ].map(realAccount)
    );
    const realProduct = await createProduct(lookalikes[0], { name: 'QA product' });
    await order(lookalikes[1], realProduct);
    await image(lookalikes[2]);
    const before = await counts();
    const { runId } = await testRun();

    assert.deepEqual(await removeTestData({ runId }), {
      users: 2,
      products: 1,
      orders: 1,
      images: 1,
    });
    assert.deepEqual(await counts(), before);
    assert.equal((await Product.findOne()).name, 'QA product');
  });

  it("leaves another run's data", async () => {
    const first = await testRun();
    const second = await testRun();

    await removeTestData({ runId: first.runId });
    assert.deepEqual(await counts(), { users: 2, products: 1, orders: 1, images: 1 });
    assert.ok(await User.findById(second.shopper._id));
  });

  it('finds an account whose email was stored in the wrong case', async () => {
    const { runId, shopper } = await testRun();
    await User.collection.updateOne(
      { _id: shopper._id },
      { $set: { email: shopper.email.toUpperCase() } }
    );

    assert.equal((await removeTestData({ runId })).users, 2);
  });

  it('removes what older runs left, and not a newer one', async () => {
    const old = await testRun();
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    await User.collection.updateMany({}, { $set: { createdAt: yesterday } });
    const current = await testRun();
    const real = await realAccount('old@email.com');
    await User.collection.updateOne({ _id: real._id }, { $set: { createdAt: yesterday } });

    const createdBefore = new Date(Date.now() - 60 * 60 * 1000);
    assert.deepEqual(await removeTestData({ createdBefore }), {
      users: 2,
      products: 1,
      orders: 1,
      images: 1,
    });
    assert.equal(await User.findById(old.admin._id), null);
    assert.ok(await User.findById(current.admin._id));
    assert.ok(await User.findById(real._id));
  });

  it('refuses a run id that could match more than one run', async () => {
    for (const runId of ['', '.*', 'a|b', null]) {
      await assert.rejects(removeTestData({ runId }), /Invalid run id/);
      assert.throws(() => testEmail('Jane', runId), /Invalid run id/);
    }
    await assert.rejects(removeTestData({}), /either a run id or a time/);
  });
});
