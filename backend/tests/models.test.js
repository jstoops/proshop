import { before, after, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import User from '../models/userModel.js';
import Product from '../models/productModel.js';
import Order from '../models/orderModel.js';
import { clearDb, startDb, stopDb } from './helpers/db.js';

const shippingAddress = {
  address: '1 Main St',
  city: 'Boston',
  postalCode: '02101',
  country: 'USA',
};

describe('mongoose models', () => {
  before(async () => {
    await startDb();
  });

  after(async () => {
    await stopDb();
  });

  beforeEach(async () => {
    await clearDb();
  });

  describe('User', () => {
    it('hashes the password and can match the original value', async () => {
      const user = await User.create({
        name: 'Jane Doe',
        email: 'jane@example.com',
        password: 'password123',
      });

      assert.notEqual(user.password, 'password123');
      assert.equal(user.isAdmin, false);
      assert.equal(await user.matchPassword('password123'), true);
      assert.equal(await user.matchPassword('wrong'), false);
      assert.ok(user.createdAt instanceof Date);
    });

    it('rejects a duplicate email', async () => {
      await User.create({
        name: 'Jane Doe',
        email: 'jane@example.com',
        password: 'password123',
      });

      await assert.rejects(
        User.create({
          name: 'Other Jane',
          email: 'jane@example.com',
          password: 'password123',
        }),
        /duplicate key/i
      );
    });

    it('requires a name, email, and password', async () => {
      await assert.rejects(User.create({ email: 'a@b.com', password: 'x' }), /name/);
      await assert.rejects(User.create({ name: 'A', password: 'x' }), /email/);
      await assert.rejects(User.create({ name: 'A', email: 'a@b.com' }), /password/);
    });

    it('keeps the existing password hash when other fields change', async () => {
      const user = await User.create({
        name: 'Jane Doe',
        email: 'jane@example.com',
        password: 'password123',
      });
      const hashed = user.password;

      user.name = 'Janet Doe';
      await user.save();

      const fresh = await User.findById(user._id);
      assert.equal(fresh.name, 'Janet Doe');
      assert.equal(fresh.password, hashed);
      assert.equal(await fresh.matchPassword('password123'), true);
    });

    it('stores a new hash when the password changes', async () => {
      const user = await User.create({
        name: 'Jane Doe',
        email: 'jane@example.com',
        password: 'password123',
      });
      const hashed = user.password;

      user.password = 'new-password';
      await user.save();

      const fresh = await User.findById(user._id);
      assert.notEqual(fresh.password, hashed);
      assert.equal(await fresh.matchPassword('new-password'), true);
      assert.equal(await fresh.matchPassword('password123'), false);
    });
  });

  describe('Product', () => {
    it('requires catalog fields and defaults review counters', async () => {
      const userId = new mongoose.Types.ObjectId();
      const product = await Product.create({
        user: userId,
        name: 'Phone',
        image: '/images/phone.jpg',
        brand: 'Acme',
        category: 'Electronics',
        description: 'A phone',
      });

      assert.equal(product.rating, 0);
      assert.equal(product.numReviews, 0);
      assert.equal(product.price, 0);
      assert.equal(product.countInStock, 0);
      assert.deepEqual(product.reviews, []);
    });

    it('rejects a product that is missing its name', async () => {
      await assert.rejects(
        Product.create({
          user: new mongoose.Types.ObjectId(),
          image: '/images/phone.jpg',
          brand: 'Acme',
          category: 'Electronics',
          description: 'A phone',
        }),
        /name/
      );
    });

    it('stores a review subdocument', async () => {
      const product = await Product.create({
        user: new mongoose.Types.ObjectId(),
        name: 'Phone',
        image: '/images/phone.jpg',
        brand: 'Acme',
        category: 'Electronics',
        description: 'A phone',
        reviews: [
          {
            name: 'Jane',
            rating: 5,
            comment: 'Great',
            user: new mongoose.Types.ObjectId(),
          },
        ],
      });

      assert.equal(product.reviews.length, 1);
      assert.equal(product.reviews[0].comment, 'Great');
    });
  });

  // The queries the shop runs most, so MongoDB needn't read every document
  it('has the indexes the shop queries by', async () => {
    const keys = async (model) =>
      (await model.listIndexes()).map((index) => JSON.stringify(index.key));

    assert.ok((await keys(Order)).includes('{"user":1}'));
    assert.ok((await keys(Order)).includes('{"paymentResult.id":1}'));
    assert.ok((await keys(Order)).includes('{"isPaid":1,"createdAt":1}'));
    assert.ok((await keys(Product)).includes('{"rating":-1}'));
    assert.ok((await keys(User)).includes('{"email":1}'));
  });

  describe('length limits', () => {
    const userId = () => new mongoose.Types.ObjectId();
    const longer = (max) => 'x'.repeat(max + 1);
    async function refused(doc, message) {
      await assert.rejects(doc.validate(), (err) => {
        assert.equal(err.name, 'ValidationError');
        assert.ok(
          Object.values(err.errors).some((e) => e.message === message),
          Object.values(err.errors).map((e) => e.message).join('; ')
        );
        return true;
      });
    }

    const user = (changes) =>
      new User({
        name: 'Jane',
        email: 'jane@example.com',
        password: 'password123',
        ...changes,
      });
    const product = (changes) =>
      new Product({
        user: userId(),
        name: 'Phone',
        image: '/images/phone.jpg',
        brand: 'Acme',
        category: 'Electronics',
        description: 'A phone',
        ...changes,
      });
    const order = (changes) =>
      new Order({
        user: userId(),
        orderItems: [
          {
            name: 'Phone',
            qty: 1,
            image: '/images/phone.jpg',
            price: 100,
            product: userId(),
          },
        ],
        shippingAddress,
        paymentMethod: 'PayPal',
        ...changes,
      });

    it('accepts text up to each limit', async () => {
      await user({ name: 'x'.repeat(50) }).validate();
      await user({ email: `${'x'.repeat(242)}@example.com` }).validate();
      await product({ description: 'x'.repeat(5000) }).validate();
      await product({
        reviews: [{ name: 'Jane', rating: 5, comment: 'x'.repeat(1000), user: userId() }],
      }).validate();
      await order({
        shippingAddress: { ...shippingAddress, postalCode: 'x'.repeat(20) },
      }).validate();
    });

    it("refuses a user's name or email that is too long", async () => {
      await refused(user({ name: longer(50) }), 'Name must be at most 50 characters');
      await refused(
        user({ email: `${'x'.repeat(243)}@example.com` }),
        'Email must be at most 254 characters'
      );
    });

    it("refuses a product's text, or a review, that is too long", async () => {
      for (const [field, label, max] of [
        ['name', 'Name', 200],
        ['image', 'Image', 500],
        ['brand', 'Brand', 100],
        ['category', 'Category', 100],
        ['description', 'Description', 5000],
      ]) {
        await refused(
          product({ [field]: longer(max) }),
          `${label} must be at most ${max} characters`
        );
      }
      await refused(
        product({
          reviews: [{ name: 'Jane', rating: 5, comment: longer(1000), user: userId() }],
        }),
        'Comment must be at most 1000 characters'
      );
    });

    it("refuses an order's address or payment method that is too long", async () => {
      for (const [field, label, max] of [
        ['address', 'Address', 200],
        ['city', 'City', 100],
        ['postalCode', 'Postal code', 20],
        ['country', 'Country', 100],
      ]) {
        await refused(
          order({ shippingAddress: { ...shippingAddress, [field]: longer(max) } }),
          `${label} must be at most ${max} characters`
        );
      }
      await refused(
        order({ paymentMethod: longer(50) }),
        'Payment method must be at most 50 characters'
      );
    });
  });

  describe('Order', () => {
    it('defaults payment and delivery flags to false', async () => {
      const order = await Order.create({
        user: new mongoose.Types.ObjectId(),
        orderItems: [
          {
            name: 'Phone',
            qty: 1,
            image: '/images/phone.jpg',
            price: 100,
            product: new mongoose.Types.ObjectId(),
          },
        ],
        shippingAddress,
        paymentMethod: 'PayPal',
      });

      assert.equal(order.isPaid, false);
      assert.equal(order.isDelivered, false);
      assert.equal(order.paidAt, undefined);
      assert.equal(order.deliveredAt, undefined);
      assert.equal(order.itemsPrice, 0);
    });

    it('lets each PayPal transaction pay for one order only', async () => {
      const orderWith = (paymentResult) =>
        Order.create({
          user: new mongoose.Types.ObjectId(),
          orderItems: [
            {
              name: 'Phone',
              qty: 1,
              image: '/images/phone.jpg',
              price: 100,
              product: new mongoose.Types.ObjectId(),
            },
          ],
          shippingAddress,
          paymentMethod: 'PayPal',
          ...(paymentResult && { paymentResult }),
        });

      // Unpaid orders have no transaction, however many there are
      await orderWith();
      await orderWith();
      await orderWith({ status: 'PENDING' });

      await orderWith({ id: 'PAY-1' });
      await assert.rejects(orderWith({ id: 'PAY-1' }), { code: 11000 });
      await orderWith({ id: 'PAY-2' });
    });

    it('requires a shipping address and at least the item fields', async () => {
      await assert.rejects(
        Order.create({
          user: new mongoose.Types.ObjectId(),
          orderItems: [],
          paymentMethod: 'PayPal',
        }),
        /shippingAddress/
      );
    });
  });
});
