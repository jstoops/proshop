import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import jwt from 'jsonwebtoken';

process.env.NODE_ENV = 'development';
process.env.JWT_SECRET = 'api-test-secret';
process.env.PAGINATION_LIMIT = '2';
process.env.PAYPAL_CLIENT_ID = 'paypal-client';
process.env.PAYPAL_APP_SECRET = 'paypal-secret';
process.env.PAYPAL_API_URL = 'https://paypal.test';

const { default: app } = await import('../app.js');
const { default: User } = await import('../models/userModel.js');
const { default: Product } = await import('../models/productModel.js');
const { default: Order } = await import('../models/orderModel.js');
const { clearDb, startDb, stopDb } = await import('./helpers/db.js');
const { csrfTokenFor } = await import('../utils/csrfToken.js');
const { sweepUnpaidOrders } = await import('../utils/unpaidOrders.js');

const shippingAddress = {
  address: '1 Main St',
  city: 'Boston',
  postalCode: '02101',
  country: 'USA',
};

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

// Stands in for PayPal: the token call succeeds unless tokenStatus says
// otherwise, and the order lookup reports the given capture, made for the
// shop's order `orderId`
function mockPayPal(
  t,
  {
    orderId,
    status = 'COMPLETED',
    value = '56.00',
    currency = 'USD',
    tokenStatus = 200,
  } = {}
) {
  return t.mock.method(globalThis, 'fetch', async (url) => {
    if (String(url).includes('/v1/oauth2/token')) {
      return jsonResponse({ access_token: 'token-123' }, tokenStatus);
    }
    return jsonResponse({
      status,
      purchase_units: [
        { custom_id: orderId, amount: { value, currency_code: currency } },
      ],
    });
  });
}

function paypalBody(id = 'PAY-1') {
  return {
    id,
    status: 'COMPLETED',
    update_time: '2024-01-01T00:00:00Z',
    payer: { email_address: 'buyer@example.com' },
  };
}

async function createUser(overrides = {}) {
  return User.create({
    name: 'Jane Doe',
    email: 'jane@example.com',
    password: 'password123',
    ...overrides,
  });
}

// A browser with the shop's pages: it keeps the session cookie, and sends the
// latest CSRF token the server gave (on signing in, registering or updating the
// profile) with every request
function browser() {
  const agent = request.agent(app);
  return agent.use((req) =>
    req.on('response', (res) => {
      if (res.body?.csrfToken) agent.set('X-CSRF-Token', res.body.csrfToken);
    })
  );
}

async function login(email, password = 'password123') {
  const agent = browser();
  const res = await agent.post('/api/users/auth').send({ email, password });
  assert.equal(res.status, 200);
  return { agent, res };
}

async function createProduct(userId, overrides = {}) {
  return Product.create({
    user: userId,
    name: 'Phone',
    image: '/images/phone.jpg',
    brand: 'Acme',
    category: 'Electronics',
    description: 'A phone',
    price: 100,
    countInStock: 5,
    rating: 0,
    numReviews: 0,
    ...overrides,
  });
}

describe('HTTP API', () => {
  before(async () => {
    await startDb();
  });

  after(async () => {
    await stopDb();
  });

  beforeEach(async () => {
    await clearDb();
  });

  describe('general routes', () => {
    it('reports that the API is running', async () => {
      const res = await request(app).get('/');
      assert.equal(res.status, 200);
      assert.equal(res.text, 'API is running....');
    });

    it('returns the PayPal client id', async () => {
      const res = await request(app).get('/api/config/paypal');
      assert.equal(res.status, 200);
      assert.deepEqual(res.body, { clientId: 'paypal-client' });
    });

    it('returns a JSON 404 for unknown routes', async () => {
      const res = await request(app).get('/api/nope');
      assert.equal(res.status, 404);
      assert.equal(res.body.message, 'Not Found - /api/nope');
      assert.equal(typeof res.body.stack, 'string');
    });
  });

  describe('CSRF protection', () => {
    const sessionOf = (res) =>
      /jwt=([^;]+)/.exec(res.headers['set-cookie'][0])[1];

    it("gives the session's token on signing in and registering", async () => {
      const registered = await request(app).post('/api/users').send({
        name: 'Sam',
        email: 'sam@example.com',
        password: 'password123',
      });
      assert.equal(registered.body.csrfToken, csrfTokenFor(sessionOf(registered)));

      const { res } = await login('sam@example.com');
      assert.equal(res.body.csrfToken, csrfTokenFor(sessionOf(res)));
    });

    it('refuses a change made with the session cookie alone, and changes nothing', async () => {
      await createUser();
      const { res } = await login('jane@example.com');
      const cookie = `jwt=${sessionOf(res)}`;

      for (const token of [undefined, csrfTokenFor('another-session')]) {
        const req = request(app).put('/api/users/profile').set('Cookie', cookie);
        const refused = await (token ? req.set('X-CSRF-Token', token) : req).send({
          name: 'Mallory',
        });
        assert.equal(refused.status, 401);
        assert.equal(refused.body.message, 'Not authorized, please sign in again');
      }
      assert.equal((await User.findOne({ email: 'jane@example.com' })).name, 'Jane Doe');

      const allowed = await request(app)
        .put('/api/users/profile')
        .set('Cookie', cookie)
        .set('X-CSRF-Token', res.body.csrfToken)
        .send({ name: 'Jane Smith' });
      assert.equal(allowed.status, 200);
    });

    it("keeps the profile page's token, and gives a new one with a new password", async () => {
      await createUser();
      const { agent, res } = await login('jane@example.com');

      const renamed = await agent.put('/api/users/profile').send({ name: 'Jane Smith' });
      assert.equal(renamed.body.csrfToken, res.body.csrfToken);

      const changed = await agent.put('/api/users/profile').send({
        currentPassword: 'password123',
        password: 'a-new-password-456',
      });
      assert.equal(changed.status, 200);
      assert.equal(changed.body.csrfToken, csrfTokenFor(sessionOf(changed)));
      assert.notEqual(changed.body.csrfToken, res.body.csrfToken);
    });

    it('signs in, and out, with an old session cookie and no token', async () => {
      await createUser();
      const { res } = await login('jane@example.com');
      const cookie = `jwt=${sessionOf(res)}`;

      const again = await request(app)
        .post('/api/users/auth')
        .set('Cookie', cookie)
        .send({ email: 'jane@example.com', password: 'password123' });
      assert.equal(again.status, 200);

      const out = await request(app).post('/api/users/logout').set('Cookie', cookie);
      assert.equal(out.status, 200);
    });
  });

  describe('users', () => {
    it('registers a shopper and starts a session', async () => {
      const agent = browser();
      const res = await agent.post('/api/users').send({
        name: 'Jane Doe',
        email: 'jane@example.com',
        password: 'password123',
      });

      assert.equal(res.status, 201);
      assert.equal(res.body.name, 'Jane Doe');
      assert.equal(res.body.email, 'jane@example.com');
      assert.equal(res.body.isAdmin, false);
      assert.equal(res.body.password, undefined);
      assert.match(res.headers['set-cookie'][0], /jwt=/);
      assert.match(res.headers['set-cookie'][0], /HttpOnly/i);
      assert.match(res.headers['set-cookie'][0], /SameSite=Strict/i);
      assert.doesNotMatch(res.headers['set-cookie'][0], /Secure/i);

      const profile = await agent.get('/api/users/profile');
      assert.equal(profile.status, 200);
      assert.equal(profile.body.email, 'jane@example.com');
    });

    it('refuses to register with a password that breaks the rules', async () => {
      for (const [password, message] of [
        [undefined, 'Please enter a password'],
        ['short', 'Password must be at least 8 characters'],
        ['x'.repeat(65), 'Password must be at most 64 characters'],
        ['password1', 'This password is too common. Please choose another'],
        ['Jane@Example.com', "Password can't be your email address"],
      ]) {
        const res = await request(app).post('/api/users').send({
          name: 'Jane Doe',
          email: 'jane@example.com',
          password,
        });
        assert.equal(res.status, 400);
        assert.equal(res.body.message, message);
        assert.equal(res.headers['set-cookie'], undefined);
      }
      assert.equal(await User.countDocuments(), 0);
    });

    it('rejects a duplicate registration', async () => {
      await createUser();
      const res = await request(app).post('/api/users').send({
        name: 'Jane Doe',
        email: 'jane@example.com',
        password: 'password123',
      });

      assert.equal(res.status, 400);
      assert.equal(res.body.message, 'User already exists');
    });

    it('rejects registration that fails model validation', async () => {
      const res = await request(app).post('/api/users').send({
        email: 'jane@example.com',
        password: 'password123',
      });

      assert.equal(res.status, 400);
      assert.match(res.body.message, /name/);
    });

    it('refuses to register a name that is too long, saying so', async () => {
      const res = await request(app).post('/api/users').send({
        name: 'x'.repeat(51),
        email: 'jane@example.com',
        password: 'password123',
      });

      assert.equal(res.status, 400);
      assert.equal(res.body.message, 'Name must be at most 50 characters');
      assert.equal(await User.countDocuments(), 0);
    });

    it('refuses a profile name that is too long', async () => {
      await createUser();
      const { agent } = await login('jane@example.com');

      const res = await agent.put('/api/users/profile').send({ name: 'x'.repeat(51) });

      assert.equal(res.status, 400);
      assert.equal(res.body.message, 'Name must be at most 50 characters');
      assert.equal((await User.findOne({ email: 'jane@example.com' })).name, 'Jane Doe');
    });

    it('stores a registered email trimmed and lowercased', async () => {
      const res = await request(app).post('/api/users').send({
        name: 'Jane Doe',
        email: '  Jane@Example.COM ',
        password: 'password123',
      });

      assert.equal(res.status, 201);
      assert.equal(res.body.email, 'jane@example.com');
      assert.equal((await User.findById(res.body._id)).email, 'jane@example.com');
    });

    it('treats an email in another case as the same account', async () => {
      await createUser();

      const again = await request(app).post('/api/users').send({
        name: 'Jane Again',
        email: 'JANE@example.com',
        password: 'password123',
      });
      assert.equal(again.status, 400);
      assert.equal(again.body.message, 'User already exists');
      assert.equal(await User.countDocuments(), 1);

      const login = await request(app)
        .post('/api/users/auth')
        .send({ email: ' Jane@Example.com', password: 'password123' });
      assert.equal(login.status, 200);
      assert.equal(login.body.email, 'jane@example.com');
    });

    it('refuses a login whose email or password is not a string', async () => {
      await createUser();

      // { "$gt": "" } would match any account if it reached the query
      const operator = await request(app)
        .post('/api/users/auth')
        .send({ email: { $gt: '' }, password: 'password123' });
      assert.equal(operator.status, 401);
      assert.equal(operator.headers['set-cookie'], undefined);

      const objectPassword = await request(app)
        .post('/api/users/auth')
        .send({ email: 'jane@example.com', password: { $ne: null } });
      assert.equal(objectPassword.status, 401);
      assert.equal(objectPassword.body.message, 'Invalid email or password');
    });

    it('stops checking passwords for an email after 10 wrong ones', async () => {
      await createUser({ email: 'target@example.com' });
      await createUser({ email: 'other@example.com' });
      const signIn = (email, password) =>
        request(app).post('/api/users/auth').send({ email, password });

      // Signing in correctly in between neither counts nor starts again
      const first = await Promise.all(
        Array.from({ length: 9 }, () => signIn('target@example.com', 'wrong'))
      );
      assert.ok(first.every((res) => res.status === 401));
      assert.equal((await signIn('target@example.com', 'password123')).status, 200);
      assert.equal((await signIn(' TARGET@example.com', 'wrong')).status, 401);

      const blocked = await signIn('target@example.com', 'password123');
      assert.equal(blocked.status, 429);
      assert.match(blocked.body.message, /Too many failed sign-ins.*15 minutes/);
      assert.equal(blocked.headers['set-cookie'], undefined);

      assert.equal((await signIn('other@example.com', 'password123')).status, 200);
    });

    it('refuses a registration whose email is not a string', async () => {
      await createUser();

      const res = await request(app)
        .post('/api/users')
        .send({ name: 'X', email: { $ne: null }, password: 'password123' });

      assert.equal(res.status, 400);
      assert.match(res.body.message, /email/);
      assert.equal(await User.countDocuments(), 1);
    });

    it('logs in with the right password and rejects bad credentials', async () => {
      await createUser();

      const success = await request(app).post('/api/users/auth').send({
        email: 'jane@example.com',
        password: 'password123',
      });
      assert.equal(success.status, 200);
      assert.equal(success.body.email, 'jane@example.com');

      const wrongPassword = await request(app).post('/api/users/auth').send({
        email: 'jane@example.com',
        password: 'nope',
      });
      assert.equal(wrongPassword.status, 401);
      assert.equal(wrongPassword.body.message, 'Invalid email or password');
      assert.equal(wrongPassword.headers['set-cookie'], undefined);

      const unknown = await request(app).post('/api/users/auth').send({
        email: 'missing@example.com',
        password: 'password123',
      });
      assert.equal(unknown.status, 401);
      assert.equal(unknown.body.message, 'Invalid email or password');
    });

    it('marks the session cookie secure when not in development', async () => {
      await createUser();
      process.env.NODE_ENV = 'production';
      try {
        const res = await request(app).post('/api/users/auth').send({
          email: 'jane@example.com',
          password: 'password123',
        });
        assert.equal(res.status, 200);
        assert.match(res.headers['set-cookie'][0], /Secure/i);
      } finally {
        process.env.NODE_ENV = 'development';
      }
    });

    it('logs out and blocks later private requests', async () => {
      await createUser();
      const { agent } = await login('jane@example.com');

      const res = await agent.post('/api/users/logout');
      assert.equal(res.status, 200);
      assert.equal(res.body.message, 'Logged out successfully');

      const profile = await agent.get('/api/users/profile');
      assert.equal(profile.status, 401);
      assert.equal(profile.body.message, 'Not authorized, no token');
    });

    it("signing out ends the user's other sessions, and copies of the cookie", async () => {
      await createUser();
      await createUser({ name: 'Sam', email: 'sam@example.com' });
      const laptop = await login('jane@example.com');
      const phone = await login('jane@example.com');
      const sam = await login('sam@example.com');
      const copied = laptop.res.headers['set-cookie'][0].split(';')[0];

      assert.equal((await laptop.agent.post('/api/users/logout')).status, 200);

      for (const res of [
        await phone.agent.get('/api/users/profile'),
        await request(app).get('/api/users/profile').set('Cookie', copied),
      ]) {
        assert.equal(res.status, 401);
        assert.equal(res.body.message, 'Not authorized, session ended');
      }
      // Other users aren't signed out
      assert.equal((await sam.agent.get('/api/users/profile')).status, 200);

      // Signing in again starts a new session, which signing out ends too
      const again = await login('jane@example.com');
      const other = await login('jane@example.com');
      assert.equal((await again.agent.get('/api/users/profile')).status, 200);
      await again.agent.post('/api/users/logout');
      assert.equal((await other.agent.get('/api/users/profile')).status, 401);
    });

    it("can't be used with an ended session's cookie to sign the user out again", async () => {
      await createUser();
      const old = await login('jane@example.com');
      const copied = old.res.headers['set-cookie'][0].split(';')[0];
      await old.agent.post('/api/users/logout');
      const current = await login('jane@example.com');

      const res = await request(app).post('/api/users/logout').set('Cookie', copied);
      assert.equal(res.status, 200);

      assert.equal((await current.agent.get('/api/users/profile')).status, 200);
    });

    it('signs out without a valid cookie, ending no sessions', async () => {
      await createUser();
      const { agent } = await login('jane@example.com');

      for (const cookie of [undefined, 'jwt=not-a-token']) {
        const req = request(app).post('/api/users/logout');
        const res = await (cookie ? req.set('Cookie', cookie) : req);
        assert.equal(res.status, 200);
        assert.equal(res.body.message, 'Logged out successfully');
      }

      assert.equal((await agent.get('/api/users/profile')).status, 200);
    });

    it('ends sessions for accounts from before sessions were counted', async () => {
      const jane = await createUser();
      await User.collection.updateOne({ _id: jane._id }, { $unset: { sessionVersion: '' } });
      // A cookie made before tokens recorded the session
      const oldToken = jwt.sign({ userId: jane._id }, process.env.JWT_SECRET);
      const cookie = `jwt=${oldToken}`;
      assert.equal(
        (await request(app).get('/api/users/profile').set('Cookie', cookie)).status,
        200
      );

      await request(app).post('/api/users/logout').set('Cookie', cookie);

      const res = await request(app).get('/api/users/profile').set('Cookie', cookie);
      assert.equal(res.status, 401);
      assert.equal(res.body.message, 'Not authorized, session ended');
    });

    it('changing the password ends the other sessions but keeps this one', async () => {
      await createUser();
      const laptop = await login('jane@example.com');
      const phone = await login('jane@example.com');

      const changed = await laptop.agent.put('/api/users/profile').send({
        password: 'new-password',
        currentPassword: 'password123',
      });
      assert.equal(changed.status, 200);

      assert.equal((await laptop.agent.get('/api/users/profile')).status, 200);
      const ended = await phone.agent.get('/api/users/profile');
      assert.equal(ended.status, 401);
      assert.equal(ended.body.message, 'Not authorized, session ended');

      // A name change ends nothing
      const renamed = await laptop.agent.put('/api/users/profile').send({ name: 'Janet' });
      assert.equal(renamed.status, 200);
      assert.equal(renamed.headers['set-cookie'], undefined);
      assert.equal((await laptop.agent.get('/api/users/profile')).status, 200);
    });

    it('rejects a tampered session cookie', async () => {
      const res = await request(app)
        .get('/api/users/profile')
        .set('Cookie', 'jwt=not-a-token');

      assert.equal(res.status, 401);
      assert.equal(res.body.message, 'Not authorized, token failed');
    });

    it('updates the signed-in profile, including the password', async () => {
      await createUser();
      const { agent } = await login('jane@example.com');

      const updated = await agent.put('/api/users/profile').send({
        name: 'Janet Doe',
        email: 'janet@example.com',
        password: 'new-password',
        currentPassword: 'password123',
      });
      assert.equal(updated.status, 200);
      assert.equal(updated.body.name, 'Janet Doe');
      assert.equal(updated.body.email, 'janet@example.com');

      const oldLogin = await request(app).post('/api/users/auth').send({
        email: 'janet@example.com',
        password: 'password123',
      });
      assert.equal(oldLogin.status, 401);

      const newLogin = await request(app).post('/api/users/auth').send({
        email: 'janet@example.com',
        password: 'new-password',
      });
      assert.equal(newLogin.status, 200);
    });

    it('keeps the current password when a profile update omits one', async () => {
      await createUser();
      const { agent } = await login('jane@example.com');

      const updated = await agent.put('/api/users/profile').send({
        name: 'Janet Doe',
      });
      assert.equal(updated.status, 200);
      assert.equal(updated.body.email, 'jane@example.com');

      const relogin = await request(app).post('/api/users/auth').send({
        email: 'jane@example.com',
        password: 'password123',
      });
      assert.equal(relogin.status, 200);
    });

    it('refuses a profile email that another account uses', async () => {
      await createUser();
      await createUser({ name: 'Sam', email: 'sam@example.com' });
      const { agent } = await login('jane@example.com');

      const res = await agent.put('/api/users/profile').send({
        name: 'Janet Doe',
        email: 'sam@example.com',
        password: 'new-password',
        currentPassword: 'password123',
      });
      assert.equal(res.status, 400);
      assert.equal(res.body.message, 'Email already in use');

      // Nothing was changed, including the password
      const jane = await User.findOne({ email: 'jane@example.com' });
      assert.equal(jane.name, 'Jane Doe');
      assert.equal(await jane.matchPassword('password123'), true);
      assert.equal(await User.countDocuments({ email: 'sam@example.com' }), 1);
    });

    it('stores a changed profile email lowercased, and refuses one in use in another case', async () => {
      await createUser();
      await createUser({ name: 'Sam', email: 'sam@example.com' });
      const { agent } = await login('jane@example.com');

      const taken = await agent
        .put('/api/users/profile')
        .send({ email: 'SAM@example.com', currentPassword: 'password123' });
      assert.equal(taken.status, 400);
      assert.equal(taken.body.message, 'Email already in use');

      const changed = await agent
        .put('/api/users/profile')
        .send({ email: ' Janet@Example.com ', currentPassword: 'password123' });
      assert.equal(changed.status, 200);
      assert.equal(changed.body.email, 'janet@example.com');
    });

    it('asks for the current password to change the email or password', async () => {
      await createUser();
      const { agent } = await login('jane@example.com');
      const update = (changes) => agent.put('/api/users/profile').send(changes);

      for (const changes of [
        { email: 'mallory@example.com' },
        { password: 'mallory-password' },
        { email: 'mallory@example.com', currentPassword: '' },
        { password: 'mallory-password', currentPassword: { $ne: null } },
      ]) {
        const res = await update(changes);
        assert.equal(res.status, 400);
        assert.equal(
          res.body.message,
          'Enter your current password to change your email or password'
        );
      }

      for (const changes of [
        { email: 'mallory@example.com', currentPassword: 'guess' },
        { password: 'mallory-password', currentPassword: 'guess' },
      ]) {
        const res = await update(changes);
        assert.equal(res.status, 400);
        assert.equal(res.body.message, 'Current password is incorrect');
      }

      // Nothing changed, and the session still works (400, not 401)
      const jane = await User.findOne({ email: 'jane@example.com' });
      assert.equal(await jane.matchPassword('password123'), true);
      assert.equal(await User.countDocuments({ email: 'mallory@example.com' }), 0);
      assert.equal((await agent.get('/api/users/profile')).status, 200);
    });

    it('refuses a new profile password that breaks the rules', async () => {
      await createUser();
      const { agent } = await login('jane@example.com');

      for (const [changes, message] of [
        [{ password: 'short' }, 'Password must be at least 8 characters'],
        [{ password: '12345678' }, 'This password is too common. Please choose another'],
        [{ password: 'jane@example.com' }, "Password can't be your email address"],
        // The email it's changing to
        [
          { email: 'janet@example.com', password: 'Janet@example.com' },
          "Password can't be your email address",
        ],
      ]) {
        const res = await agent
          .put('/api/users/profile')
          .send({ ...changes, currentPassword: 'password123' });
        assert.equal(res.status, 400);
        assert.equal(res.body.message, message);
      }

      const jane = await User.findOne({ email: 'jane@example.com' });
      assert.equal(await jane.matchPassword('password123'), true);
      // The session wasn't ended
      assert.equal((await agent.get('/api/users/profile')).status, 200);
    });

    it('stops checking the current password after 10 wrong ones', async () => {
      await createUser();
      await createUser({ name: 'Sam', email: 'sam@example.com' });
      const jane = await login('jane@example.com');
      const sam = await login('sam@example.com');
      const guess = (agent, currentPassword) =>
        agent
          .put('/api/users/profile')
          .send({ password: 'mallory-password', currentPassword });

      const wrong = await Promise.all(
        Array.from({ length: 10 }, () => guess(jane.agent, 'guess'))
      );
      assert.ok(wrong.every((res) => res.status === 400));

      const blocked = await guess(jane.agent, 'password123');
      assert.equal(blocked.status, 429);
      assert.match(blocked.body.message, /Too many wrong passwords.*15 minutes/);
      const stored = await User.findOne({ email: 'jane@example.com' });
      assert.equal(await stored.matchPassword('password123'), true);

      // Other accounts aren't affected
      assert.equal((await guess(sam.agent, 'password123')).status, 200);
    });

    it('accepts a profile update that keeps the same email', async () => {
      await createUser();
      const { agent } = await login('jane@example.com');

      const res = await agent.put('/api/users/profile').send({
        name: 'Janet Doe',
        email: 'jane@example.com',
      });
      assert.equal(res.status, 200);
      assert.equal(res.body.name, 'Janet Doe');
    });

    it('requires authentication for the profile', async () => {
      const res = await request(app).get('/api/users/profile');
      assert.equal(res.status, 401);

      const update = await request(app).put('/api/users/profile').send({
        name: 'Nope',
      });
      assert.equal(update.status, 401);
    });

    it('lets an admin list, read, update, and delete shoppers', async () => {
      const admin = await createUser({
        name: 'Admin',
        email: 'admin@example.com',
        isAdmin: true,
      });
      const shopper = await createUser();
      const { agent } = await login('admin@example.com');

      const list = await agent.get('/api/users');
      assert.equal(list.status, 200);
      assert.equal(list.body.length, 2);
      assert.ok(list.body.some((user) => user.email === shopper.email));
      assert.ok(list.body.every((user) => !('password' in user)));
      assert.ok(list.body.every((user) => !('sessionVersion' in user)));

      const details = await agent.get(`/api/users/${shopper._id}`);
      assert.equal(details.status, 200);
      assert.equal(details.body.password, undefined);
      assert.equal(details.body.sessionVersion, undefined);
      assert.equal(details.body.email, shopper.email);

      const updated = await agent.put(`/api/users/${shopper._id}`).send({
        name: 'Updated Jane',
        email: 'updated@example.com',
        isAdmin: true,
      });
      assert.equal(updated.status, 200);
      assert.equal(updated.body.isAdmin, true);
      assert.equal(updated.body.name, 'Updated Jane');

      const demoted = await agent.put(`/api/users/${shopper._id}`).send({
        name: 'Updated Jane',
        email: 'updated@example.com',
        isAdmin: false,
      });
      assert.equal(demoted.status, 200);
      assert.equal(demoted.body.isAdmin, false);

      const removed = await agent.delete(`/api/users/${shopper._id}`);
      assert.equal(removed.status, 200);
      assert.equal(removed.body.message, 'User removed');
      assert.equal(await User.countDocuments({ _id: shopper._id }), 0);
      assert.equal(admin.isAdmin, true);
    });

    it("refuses an admin's change to an email another account uses", async () => {
      await createUser({
        name: 'Admin',
        email: 'admin@example.com',
        isAdmin: true,
      });
      const shopper = await createUser();
      await createUser({ name: 'Sam', email: 'sam@example.com' });
      const { agent } = await login('admin@example.com');

      const res = await agent.put(`/api/users/${shopper._id}`).send({
        name: 'Jane Doe',
        email: 'sam@example.com',
        isAdmin: false,
      });
      assert.equal(res.status, 400);
      assert.equal(res.body.message, 'Email already in use');
      assert.equal((await User.findById(shopper._id)).email, 'jane@example.com');
    });

    it('refuses to delete an admin account', async () => {
      const admin = await createUser({
        name: 'Admin',
        email: 'admin@example.com',
        isAdmin: true,
      });
      const { agent } = await login('admin@example.com');

      const res = await agent.delete(`/api/users/${admin._id}`);
      assert.equal(res.status, 400);
      assert.equal(res.body.message, 'Can not delete admin user');
    });

    it('blocks shoppers from admin user routes', async () => {
      const shopper = await createUser();
      const { agent } = await login('jane@example.com');

      const list = await agent.get('/api/users');
      assert.equal(list.status, 401);
      assert.equal(list.body.message, 'Not authorized as an admin');

      const details = await agent.get(`/api/users/${shopper._id}`);
      assert.equal(details.status, 401);

      const update = await agent.put(`/api/users/${shopper._id}`).send({
        name: 'Hacker',
        email: 'hacker@example.com',
        isAdmin: true,
      });
      assert.equal(update.status, 401);

      const removed = await agent.delete(`/api/users/${shopper._id}`);
      assert.equal(removed.status, 401);
    });

    it('returns 404 when an admin targets a missing user', async () => {
      await createUser({
        name: 'Admin',
        email: 'admin@example.com',
        isAdmin: true,
      });
      const { agent } = await login('admin@example.com');
      const missing = new mongoose.Types.ObjectId().toString();

      const details = await agent.get(`/api/users/${missing}`);
      assert.equal(details.status, 404);
      assert.equal(details.body.message, 'User not found');

      const update = await agent.put(`/api/users/${missing}`).send({
        name: 'Nobody',
        email: 'nobody@example.com',
        isAdmin: false,
      });
      assert.equal(update.status, 404);
      assert.equal(update.body.message, 'User not found');

      const removed = await agent.delete(`/api/users/${missing}`);
      assert.equal(removed.status, 404);
      assert.equal(removed.body.message, 'User not found');
    });

    it('returns 404 when an admin uses a malformed user id', async () => {
      await createUser({
        name: 'Admin',
        email: 'admin@example.com',
        isAdmin: true,
      });
      const { agent } = await login('admin@example.com');

      const details = await agent.get('/api/users/not-an-id');
      const update = await agent.put('/api/users/not-an-id').send({ name: 'X' });
      const removed = await agent.delete('/api/users/not-an-id');

      for (const res of [details, update, removed]) {
        assert.equal(res.status, 404);
        assert.match(res.body.message, /Invalid ObjectId/);
      }
    });

    it('rejects the session of an account that has been deleted', async () => {
      const user = await createUser();
      const { agent } = await login('jane@example.com');

      await User.deleteOne({ _id: user._id });

      const profile = await agent.get('/api/users/profile');
      assert.equal(profile.status, 401);
      assert.equal(profile.body.message, 'Not authorized, user not found');

      const order = await agent.post('/api/orders').send({
        orderItems: [],
        shippingAddress,
        paymentMethod: 'PayPal',
      });
      assert.equal(order.status, 401);
    });

    it('never lets a shopper make themselves an admin', async () => {
      const agent = browser();
      const registered = await agent.post('/api/users').send({
        name: 'Mallory',
        email: 'mallory@example.com',
        password: 'password123',
        isAdmin: true,
      });
      assert.equal(registered.status, 201);
      assert.equal(registered.body.isAdmin, false);

      const updated = await agent
        .put('/api/users/profile')
        .send({ name: 'Mallory', isAdmin: true });
      assert.equal(updated.status, 200);
      assert.equal(updated.body.isAdmin, false);

      const stored = await User.findOne({ email: 'mallory@example.com' });
      assert.equal(stored.isAdmin, false);

      const adminOnly = await agent.get('/api/users');
      assert.equal(adminOnly.status, 401);
    });
  });

  describe('products', () => {
    it('paginates the catalog and searches by name', async () => {
      const admin = await createUser({
        email: 'admin@example.com',
        isAdmin: true,
      });
      await createProduct(admin._id, { name: 'Alpha Phone' });
      await createProduct(admin._id, { name: 'Beta Phone' });
      await createProduct(admin._id, { name: 'Gamma Cable' });
      await createProduct(admin._id, { name: 'Delta Speaker' });
      await createProduct(admin._id, { name: 'Epsilon Mouse' });

      const first = await request(app).get('/api/products');
      assert.equal(first.status, 200);
      assert.equal(first.body.page, 1);
      assert.equal(first.body.pages, 3);
      assert.equal(first.body.products.length, 2);

      const second = await request(app).get('/api/products?pageNumber=2');
      assert.equal(second.body.products.length, 2);
      assert.equal(second.body.page, 2);

      const last = await request(app).get('/api/products?pageNumber=3');
      assert.equal(last.body.products.length, 1);

      const invalidPage = await request(app).get('/api/products?pageNumber=abc');
      assert.equal(invalidPage.body.page, 1);
      assert.equal(invalidPage.body.products.length, 2);

      const search = await request(app).get('/api/products?keyword=phone');
      assert.equal(search.body.products.length, 2);
      assert.ok(search.body.products.every((product) => /phone/i.test(product.name)));

      const upper = await request(app).get('/api/products?keyword=CABLE');
      assert.equal(upper.body.products.length, 1);
      assert.equal(upper.body.products[0].name, 'Gamma Cable');

      const none = await request(app).get('/api/products?keyword=missing');
      assert.deepEqual(none.body.products, []);
      assert.equal(none.body.pages, 0);
    });

    it('returns one product and 404s for a missing or invalid id', async () => {
      const admin = await createUser({ isAdmin: true, email: 'admin@example.com' });
      const product = await createProduct(admin._id);

      const found = await request(app).get(`/api/products/${product._id}`);
      assert.equal(found.status, 200);
      assert.equal(found.body.name, 'Phone');

      const missing = await request(app).get(
        `/api/products/${new mongoose.Types.ObjectId()}`
      );
      assert.equal(missing.status, 404);
      assert.equal(missing.body.message, 'Product not found');

      const invalid = await request(app).get('/api/products/not-an-id');
      assert.equal(invalid.status, 404);
      assert.match(invalid.body.message, /Invalid ObjectId/);
    });

    it('returns the three highest rated products', async () => {
      const admin = await createUser({ isAdmin: true, email: 'admin@example.com' });
      await createProduct(admin._id, { name: 'Low', rating: 1 });
      await createProduct(admin._id, { name: 'Mid', rating: 3 });
      await createProduct(admin._id, { name: 'High', rating: 5 });
      await createProduct(admin._id, { name: 'Higher', rating: 4 });

      const res = await request(app).get('/api/products/top');
      assert.equal(res.status, 200);
      assert.deepEqual(
        res.body.map((product) => product.name),
        ['High', 'Higher', 'Mid']
      );
    });

    it('refuses product text that is too long, keeping the product as it was', async () => {
      const admin = await createUser({ name: 'Admin', email: 'admin@example.com', isAdmin: true });
      const product = await createProduct(admin._id);
      const { agent } = await login('admin@example.com');

      const res = await agent
        .put(`/api/products/${product._id}`)
        .send({ name: 'Phone 2', description: 'x'.repeat(5001) });

      assert.equal(res.status, 400);
      assert.equal(res.body.message, 'Description must be at most 5000 characters');
      const stored = await Product.findById(product._id);
      assert.equal(stored.name, 'Phone');
      assert.equal(stored.description, 'A phone');
    });

    it('refuses a review comment that is too long', async () => {
      const admin = await createUser({ name: 'Admin', email: 'admin@example.com', isAdmin: true });
      await createUser({ name: 'Jane Doe', email: 'jane@example.com' });
      const product = await createProduct(admin._id);
      const { agent } = await login('jane@example.com');

      const res = await agent
        .post(`/api/products/${product._id}/reviews`)
        .send({ rating: 5, comment: 'x'.repeat(1001) });

      assert.equal(res.status, 400);
      assert.equal(res.body.message, 'Comment must be at most 1000 characters');
      assert.equal((await Product.findById(product._id)).reviews.length, 0);

      const fits = await agent
        .post(`/api/products/${product._id}/reviews`)
        .send({ rating: 5, comment: 'x'.repeat(1000) });
      assert.equal(fits.status, 201);
    });

    it('lets an admin create, update, and delete a product', async () => {
      const admin = await createUser({
        name: 'Admin',
        email: 'admin@example.com',
        isAdmin: true,
      });
      const { agent } = await login('admin@example.com');

      const created = await agent.post('/api/products');
      assert.equal(created.status, 201);
      assert.equal(created.body.name, 'Sample name');
      assert.equal(created.body.user, admin._id.toString());

      const updated = await agent.put(`/api/products/${created.body._id}`).send({
        name: 'Edited',
        price: 42,
        description: 'Updated description',
        image: '/images/edited.jpg',
        brand: 'Edited brand',
        category: 'Audio',
        countInStock: 8,
      });
      assert.equal(updated.status, 200);
      assert.equal(updated.body.name, 'Edited');
      assert.equal(updated.body.price, 42);
      assert.equal(updated.body.countInStock, 8);

      const removed = await agent.delete(`/api/products/${created.body._id}`);
      assert.equal(removed.status, 200);
      assert.equal(removed.body.message, 'Product removed');

      const gone = await request(app).get(`/api/products/${created.body._id}`);
      assert.equal(gone.status, 404);
    });

    it('404s when an admin updates or deletes a missing product', async () => {
      await createUser({ email: 'admin@example.com', isAdmin: true });
      const { agent } = await login('admin@example.com');
      const missing = new mongoose.Types.ObjectId().toString();

      const updated = await agent.put(`/api/products/${missing}`).send({
        name: 'Nope',
        price: 1,
        description: 'Nope',
        image: '/images/nope.jpg',
        brand: 'Nope',
        category: 'Nope',
        countInStock: 1,
      });
      assert.equal(updated.status, 404);
      assert.equal(updated.body.message, 'Product not found');

      const removed = await agent.delete(`/api/products/${missing}`);
      assert.equal(removed.status, 404);
      assert.equal(removed.body.message, 'Product not found');

      const invalid = await agent.delete('/api/products/not-an-id');
      assert.equal(invalid.status, 404);
      assert.match(invalid.body.message, /Invalid ObjectId/);
    });

    it('blocks shoppers and anonymous users from product management', async () => {
      const shopper = await createUser();
      const product = await createProduct(shopper._id);
      const { agent } = await login('jane@example.com');

      const created = await agent.post('/api/products');
      assert.equal(created.status, 401);

      const anonymous = await request(app).post('/api/products');
      assert.equal(anonymous.status, 401);
      assert.equal(anonymous.body.message, 'Not authorized, no token');

      const updated = await agent.put(`/api/products/${product._id}`).send({
        name: 'Hacked',
        price: 1,
        description: 'Hacked',
        image: '/images/hacked.jpg',
        brand: 'Hacked',
        category: 'Hacked',
        countInStock: 1,
      });
      assert.equal(updated.status, 401);

      const removed = await agent.delete(`/api/products/${product._id}`);
      assert.equal(removed.status, 401);
    });

    it('records a review and averages the rating', async () => {
      const admin = await createUser({
        name: 'Admin',
        email: 'admin@example.com',
        isAdmin: true,
      });
      await createUser({ name: 'Jane Doe', email: 'jane@example.com' });
      const product = await createProduct(admin._id, { rating: 0, numReviews: 0 });
      const jane = await login('jane@example.com');
      const adminAgent = await login('admin@example.com');

      const first = await jane.agent
        .post(`/api/products/${product._id}/reviews`)
        .send({ rating: 4, comment: 'Solid' });
      assert.equal(first.status, 201);
      assert.equal(first.body.message, 'Review added');

      const duplicate = await jane.agent
        .post(`/api/products/${product._id}/reviews`)
        .send({ rating: 1, comment: 'Again' });
      assert.equal(duplicate.status, 400);
      assert.equal(duplicate.body.message, 'Product already reviewed');

      const second = await adminAgent.agent
        .post(`/api/products/${product._id}/reviews`)
        .send({ rating: 2, comment: 'Okay' });
      assert.equal(second.status, 201);

      const fresh = await Product.findById(product._id);
      assert.equal(fresh.numReviews, 2);
      assert.equal(fresh.rating, 3);
      assert.deepEqual(
        fresh.reviews.map((review) => review.name).sort(),
        ['Admin', 'Jane Doe']
      );
    });

    it('rejects reviews from anonymous users and for missing products', async () => {
      const admin = await createUser({ email: 'admin@example.com', isAdmin: true });
      const product = await createProduct(admin._id);
      const { agent } = await login('admin@example.com');

      const anonymous = await request(app)
        .post(`/api/products/${product._id}/reviews`)
        .send({ rating: 5, comment: 'Hi' });
      assert.equal(anonymous.status, 401);

      const invalid = await agent
        .post('/api/products/not-an-id/reviews')
        .send({ rating: 5, comment: 'Hi' });
      assert.equal(invalid.status, 404);
      assert.match(invalid.body.message, /Invalid ObjectId/);

      const missing = await agent
        .post(`/api/products/${new mongoose.Types.ObjectId()}/reviews`)
        .send({ rating: 5, comment: 'Hi' });
      assert.equal(missing.status, 404);
      assert.equal(missing.body.message, 'Product not found');
    });

    it('matches search text literally, including special characters', async () => {
      const admin = await createUser({ email: 'admin@example.com', isAdmin: true });
      await createProduct(admin._id, { name: 'C++ Cable (2m)' });
      await createProduct(admin._id, { name: 'Phone' });

      const plus = await request(app).get('/api/products?keyword=c%2B%2B');
      assert.equal(plus.status, 200);
      assert.deepEqual(plus.body.products.map((p) => p.name), ['C++ Cable (2m)']);

      const paren = await request(app).get('/api/products?keyword=(2m)');
      assert.equal(paren.status, 200);
      assert.equal(paren.body.products.length, 1);

      // Unbalanced or "match anything" patterns are plain text, not regexes
      for (const keyword of ['(', '.*', '[', '\\']) {
        const res = await request(app).get(
          `/api/products?keyword=${encodeURIComponent(keyword)}`
        );
        assert.equal(res.status, 200, `keyword ${keyword}`);
        assert.equal(res.body.products.length, keyword === '(' ? 1 : 0, `keyword ${keyword}`);
      }
    });

    it('ignores a search keyword that is not a single string', async () => {
      const admin = await createUser({ email: 'admin@example.com', isAdmin: true });
      await createProduct(admin._id, { name: 'Phone' });

      const res = await request(app).get('/api/products?keyword=a&keyword=b');

      assert.equal(res.status, 200);
      assert.equal(res.body.products.length, 1);
    });

    it('treats page numbers below 1 or with fractions as page 1', async () => {
      const admin = await createUser({ email: 'admin@example.com', isAdmin: true });
      for (const name of ['A', 'B', 'C']) {
        await createProduct(admin._id, { name });
      }

      for (const pageNumber of ['0', '-1', '1.5']) {
        const res = await request(app).get(`/api/products?pageNumber=${pageNumber}`);
        assert.equal(res.status, 200, `page ${pageNumber}`);
        assert.equal(res.body.page, 1);
        assert.equal(res.body.products.length, 2);
      }
    });

    it('uses a default page size when none is configured', async (t) => {
      const admin = await createUser({ email: 'admin@example.com', isAdmin: true });
      for (let i = 1; i <= 10; i += 1) {
        await createProduct(admin._id, { name: `Item ${i}` });
      }
      const saved = process.env.PAGINATION_LIMIT;
      delete process.env.PAGINATION_LIMIT;
      t.after(() => {
        process.env.PAGINATION_LIMIT = saved;
      });

      const res = await request(app).get('/api/products');

      assert.equal(res.status, 200);
      assert.equal(res.body.products.length, 8);
      assert.equal(res.body.pages, 2);
    });

    it('updates only the product fields that were sent', async () => {
      const admin = await createUser({ email: 'admin@example.com', isAdmin: true });
      const product = await createProduct(admin._id, { name: 'Phone', price: 100 });
      const { agent } = await login('admin@example.com');

      const res = await agent.put(`/api/products/${product._id}`).send({ price: 80 });

      assert.equal(res.status, 200);
      assert.equal(res.body.price, 80);
      assert.equal(res.body.name, 'Phone');
      assert.equal(res.body.brand, 'Acme');
      assert.equal(res.body.countInStock, 5);
    });

    it('accepts price and stock sent as strings by the edit form', async () => {
      const admin = await createUser({ email: 'admin@example.com', isAdmin: true });
      const product = await createProduct(admin._id);
      const { agent } = await login('admin@example.com');

      const res = await agent
        .put(`/api/products/${product._id}`)
        .send({ price: '19.99', countInStock: '7' });

      assert.equal(res.status, 200);
      assert.equal(res.body.price, 19.99);
      assert.equal(res.body.countInStock, 7);
    });

    it('rejects a negative or non-numeric price and invalid stock counts', async () => {
      const admin = await createUser({ email: 'admin@example.com', isAdmin: true });
      const product = await createProduct(admin._id, { price: 100 });
      const { agent } = await login('admin@example.com');

      for (const price of [-1, 'abc', '', 'Infinity', null]) {
        const res = await agent.put(`/api/products/${product._id}`).send({ price });
        assert.equal(res.status, 400, `price ${JSON.stringify(price)}`);
        assert.equal(res.body.message, 'Price must be a number of at least 0');
      }
      for (const countInStock of [-1, 1.5, 'lots']) {
        const res = await agent
          .put(`/api/products/${product._id}`)
          .send({ countInStock });
        assert.equal(res.status, 400, `countInStock ${JSON.stringify(countInStock)}`);
        assert.equal(
          res.body.message,
          'Count in stock must be a whole number of at least 0'
        );
      }

      const stored = await Product.findById(product._id);
      assert.equal(stored.price, 100);
      assert.equal(stored.countInStock, 5);
    });

    it('answers 400, not 500, when a required product field is blanked', async () => {
      const admin = await createUser({ email: 'admin@example.com', isAdmin: true });
      const product = await createProduct(admin._id);
      const { agent } = await login('admin@example.com');

      const res = await agent.put(`/api/products/${product._id}`).send({ name: '' });

      assert.equal(res.status, 400);
      assert.match(res.body.message, /name/);
    });

    it('only accepts whole-number ratings from 1 to 5 with a comment', async () => {
      const admin = await createUser({ email: 'admin@example.com', isAdmin: true });
      await createUser({ name: 'Jane Doe', email: 'jane@example.com' });
      const product = await createProduct(admin._id);
      const { agent } = await login('jane@example.com');
      const url = `/api/products/${product._id}/reviews`;

      for (const rating of [0, 6, 4.5, -3, 'abc', '', null, 100]) {
        const res = await agent.post(url).send({ rating, comment: 'Hmm' });
        assert.equal(res.status, 400, `rating ${JSON.stringify(rating)}`);
        assert.equal(res.body.message, 'Rating must be a whole number from 1 to 5');
      }
      for (const comment of [undefined, '', '   ']) {
        const res = await agent.post(url).send({ rating: 4, comment });
        assert.equal(res.status, 400);
        assert.equal(res.body.message, 'Please add a comment');
      }

      let stored = await Product.findById(product._id);
      assert.equal(stored.numReviews, 0);
      assert.equal(stored.rating, 0);

      // The review form sends the rating as a string
      const ok = await agent.post(url).send({ rating: '4', comment: 'Good' });
      assert.equal(ok.status, 201);
      stored = await Product.findById(product._id);
      assert.equal(stored.numReviews, 1);
      assert.equal(stored.rating, 4);
    });
  });

  describe('orders', () => {
    async function seedShopperAndProduct(price = 100) {
      const shopper = await createUser();
      const product = await createProduct(shopper._id, { price, name: 'Phone' });
      const { agent } = await login('jane@example.com');
      return { shopper, product, agent };
    }

    function orderPayload(product, qty = 1, price = 1) {
      return {
        orderItems: [
          {
            _id: product._id.toString(),
            name: product.name,
            qty,
            image: product.image,
            price,
          },
        ],
        shippingAddress,
        paymentMethod: 'PayPal',
      };
    }

    it('prices an order from the database and ignores the client price', async () => {
      const { product, agent, shopper } = await seedShopperAndProduct(80);

      const res = await agent.post('/api/orders').send(orderPayload(product, 2, 0.01));

      assert.equal(res.status, 201);
      assert.equal(res.body.user, shopper._id.toString());
      assert.equal(res.body.orderItems.length, 1);
      assert.equal(res.body.orderItems[0].price, 80);
      assert.equal(res.body.orderItems[0].qty, 2);
      assert.equal(res.body.orderItems[0].product, product._id.toString());
      assert.equal(res.body.itemsPrice, 160);
      assert.equal(res.body.shippingPrice, 0);
      assert.equal(res.body.taxPrice, 24);
      assert.equal(res.body.totalPrice, 184);
      assert.equal(res.body.isPaid, false);
      assert.deepEqual(res.body.shippingAddress, shippingAddress);
    });

    it('charges shipping when the database price is 100 or less', async () => {
      const { product, agent } = await seedShopperAndProduct(40);
      const res = await agent.post('/api/orders').send(orderPayload(product, 1, 40));

      assert.equal(res.status, 201);
      assert.equal(res.body.itemsPrice, 40);
      assert.equal(res.body.shippingPrice, 10);
      assert.equal(res.body.taxPrice, 6);
      assert.equal(res.body.totalPrice, 56);
    });

    it('rejects an empty order and an unknown product', async () => {
      const { agent } = await seedShopperAndProduct();

      const empty = await agent.post('/api/orders').send({
        orderItems: [],
        shippingAddress,
        paymentMethod: 'PayPal',
      });
      assert.equal(empty.status, 400);
      assert.equal(empty.body.message, 'No order items');

      const missing = await agent.post('/api/orders').send({
        orderItems: [
          {
            _id: new mongoose.Types.ObjectId().toString(),
            name: 'Ghost',
            qty: 1,
            image: '/images/ghost.jpg',
            price: 10,
          },
        ],
        shippingAddress,
        paymentMethod: 'PayPal',
      });
      assert.equal(missing.status, 404);
      assert.equal(missing.body.message, 'Product not found');
    });

    it('requires a session to create or list orders', async () => {
      const res = await request(app).post('/api/orders').send({
        orderItems: [],
        shippingAddress,
        paymentMethod: 'PayPal',
      });
      assert.equal(res.status, 401);

      const mine = await request(app).get('/api/orders/mine');
      assert.equal(mine.status, 401);

      const all = await request(app).get('/api/orders');
      assert.equal(all.status, 401);
    });

    it('returns the signed-in shopper orders and one order by id', async () => {
      const { product, agent, shopper } = await seedShopperAndProduct(40);
      const created = await agent.post('/api/orders').send(orderPayload(product));

      await createUser({
        name: 'Other',
        email: 'other@example.com',
      });
      const other = await login('other@example.com');
      const otherProduct = await createProduct(shopper._id, {
        name: 'Cable',
        price: 15,
      });
      await other.agent.post('/api/orders').send(orderPayload(otherProduct));

      const mine = await agent.get('/api/orders/mine');
      assert.equal(mine.status, 200);
      assert.equal(mine.body.length, 1);
      assert.equal(mine.body[0]._id, created.body._id);

      const details = await agent.get(`/api/orders/${created.body._id}`);
      assert.equal(details.status, 200);
      assert.equal(details.body.user.name, 'Jane Doe');
      assert.equal(details.body.user.email, 'jane@example.com');

      const missing = await agent.get(
        `/api/orders/${new mongoose.Types.ObjectId()}`
      );
      assert.equal(missing.status, 404);
      assert.equal(missing.body.message, 'Order not found');
    });

    it('marks an order paid only after a new PayPal capture for the right amount', async (t) => {
      const { product, agent } = await seedShopperAndProduct(40);
      const created = await agent.post('/api/orders').send(orderPayload(product));
      const orderId = created.body._id;
      const paypalBody = {
        id: 'PAY-1',
        status: 'COMPLETED',
        update_time: '2024-01-01T00:00:00Z',
        payer: { email_address: 'buyer@example.com' },
      };

      t.mock.method(globalThis, 'fetch', async (url) => {
        if (String(url).includes('/v1/oauth2/token')) {
          return jsonResponse({ access_token: 'token-123' });
        }
        return jsonResponse({
          status: 'COMPLETED',
          purchase_units: [
            { custom_id: orderId, amount: { value: '56.00', currency_code: 'USD' } },
          ],
        });
      });

      const paid = await agent.put(`/api/orders/${orderId}/pay`).send(paypalBody);
      assert.equal(paid.status, 200);
      assert.equal(paid.body.isPaid, true);
      assert.ok(paid.body.paidAt);
      assert.equal(paid.body.paymentResult.id, 'PAY-1');
      assert.equal(paid.body.paymentResult.status, 'COMPLETED');
      assert.equal(
        paid.body.paymentResult.update_time,
        '2024-01-01T00:00:00Z'
      );
      assert.equal(paid.body.paymentResult.email_address, 'buyer@example.com');

      // The same PayPal capture can't pay for a second order of the same total
      const second = await agent.post('/api/orders').send(orderPayload(product));
      const reused = await agent
        .put(`/api/orders/${second.body._id}/pay`)
        .send(paypalBody);
      assert.equal(reused.status, 400);
      assert.equal(reused.body.message, 'Transaction has been used before');
      assert.equal((await Order.findById(second.body._id)).isPaid, false);
    });

    it('rejects unverified payments, the wrong amount, and a missing order', async (t) => {
      const { product, agent } = await seedShopperAndProduct(40);
      const created = await agent.post('/api/orders').send(orderPayload(product));
      const paypal = {
        status: 'CREATED',
        value: '56.00',
      };

      t.mock.method(globalThis, 'fetch', async (url) => {
        if (String(url).includes('/v1/oauth2/token')) {
          return jsonResponse({ access_token: 'token-123' });
        }
        return jsonResponse({
          status: paypal.status,
          purchase_units: [
            {
              custom_id: created.body._id,
              amount: { value: paypal.value, currency_code: 'USD' },
            },
          ],
        });
      });

      const unverified = await agent.put(`/api/orders/${created.body._id}/pay`).send({
        id: 'PAY-NEW',
        status: 'CREATED',
        update_time: '2024-01-01T00:00:00Z',
        payer: { email_address: 'buyer@example.com' },
      });
      assert.equal(unverified.status, 400);
      assert.equal(unverified.body.message, 'Payment not verified');

      paypal.status = 'COMPLETED';
      paypal.value = '1.00';
      const wrongAmount = await agent
        .put(`/api/orders/${created.body._id}/pay`)
        .send({
          id: 'PAY-WRONG',
          status: 'COMPLETED',
          update_time: '2024-01-01T00:00:00Z',
          payer: { email_address: 'buyer@example.com' },
        });
      assert.equal(wrongAmount.status, 400);
      assert.equal(wrongAmount.body.message, 'Incorrect amount paid');

      paypal.value = '56.00';
      const missing = await agent
        .put(`/api/orders/${new mongoose.Types.ObjectId()}/pay`)
        .send({
          id: 'PAY-MISSING',
          status: 'COMPLETED',
          update_time: '2024-01-01T00:00:00Z',
          payer: { email_address: 'buyer@example.com' },
        });
      assert.equal(missing.status, 404);
      assert.equal(missing.body.message, 'Order not found');
    });

    it('lets an admin list orders and mark a paid one delivered', async (t) => {
      const shopper = await createUser();
      await createUser({
        name: 'Admin',
        email: 'admin@example.com',
        isAdmin: true,
      });
      const product = await createProduct(shopper._id, { price: 40 });
      const shopperAgent = await login('jane@example.com');
      const created = await shopperAgent.agent
        .post('/api/orders')
        .send(orderPayload(product));
      const { agent } = await login('admin@example.com');

      const list = await agent.get('/api/orders');
      assert.equal(list.status, 200);
      assert.equal(list.body.length, 1);
      assert.equal(list.body[0].user.name, 'Jane Doe');

      const shopperList = await shopperAgent.agent.get('/api/orders');
      assert.equal(shopperList.status, 401);

      mockPayPal(t, { orderId: created.body._id });
      const paid = await shopperAgent.agent
        .put(`/api/orders/${created.body._id}/pay`)
        .send(paypalBody());
      assert.equal(paid.status, 200);

      const delivered = await agent.put(`/api/orders/${created.body._id}/deliver`);
      assert.equal(delivered.status, 200);
      assert.equal(delivered.body.isDelivered, true);
      assert.ok(delivered.body.deliveredAt);

      // Once only, so the date it was delivered stays
      const again = await agent.put(`/api/orders/${created.body._id}/deliver`);
      assert.equal(again.status, 400);
      assert.equal(again.body.message, 'Order is already delivered');

      const shopperDeliver = await shopperAgent.agent.put(
        `/api/orders/${created.body._id}/deliver`
      );
      assert.equal(shopperDeliver.status, 401);

      const missing = await agent.put(
        `/api/orders/${new mongoose.Types.ObjectId()}/deliver`
      );
      assert.equal(missing.status, 404);
      assert.equal(missing.body.message, 'Order not found');
    });

    it("hides a shopper's order from other shoppers but not from admins", async () => {
      const { product, agent } = await seedShopperAndProduct(40);
      const created = await agent.post('/api/orders').send(orderPayload(product));
      const orderId = created.body._id;

      await createUser({ name: 'Other', email: 'other@example.com' });
      const other = await login('other@example.com');

      const peek = await other.agent.get(`/api/orders/${orderId}`);
      assert.equal(peek.status, 404);
      assert.equal(peek.body.message, 'Order not found');
      assert.equal(peek.body.user, undefined);
      assert.equal(peek.body.shippingAddress, undefined);

      await createUser({
        name: 'Admin',
        email: 'admin@example.com',
        isAdmin: true,
      });
      const admin = await login('admin@example.com');
      const adminView = await admin.agent.get(`/api/orders/${orderId}`);
      assert.equal(adminView.status, 200);
      assert.equal(adminView.body.user.email, 'jane@example.com');
    });

    it('shows an admin the order of an account that has been deleted', async () => {
      const { product, agent } = await seedShopperAndProduct(40);
      const created = await agent.post('/api/orders').send(orderPayload(product));
      const orderId = created.body._id;

      await createUser({
        name: 'Admin',
        email: 'admin@example.com',
        isAdmin: true,
      });
      const admin = await login('admin@example.com');
      const removed = await admin.agent.delete(`/api/users/${created.body.user}`);
      assert.equal(removed.status, 200);

      // The order page relies on the null to say that the account is gone
      const order = await admin.agent.get(`/api/orders/${orderId}`);
      assert.equal(order.status, 200);
      assert.equal(order.body.user, null);
      assert.equal(order.body.totalPrice, created.body.totalPrice);

      // Another shopper still can't see it
      await createUser({ name: 'Other', email: 'other@example.com' });
      const other = await login('other@example.com');
      assert.equal((await other.agent.get(`/api/orders/${orderId}`)).status, 404);
    });

    it("refuses to pay another shopper's order without contacting PayPal", async (t) => {
      const { product, agent } = await seedShopperAndProduct(40);
      const created = await agent.post('/api/orders').send(orderPayload(product));
      const orderId = created.body._id;

      await createUser({ name: 'Other', email: 'other@example.com' });
      const other = await login('other@example.com');

      const fetchMock = t.mock.method(globalThis, 'fetch', async (url) => {
        if (String(url).includes('/v1/oauth2/token')) {
          return jsonResponse({ access_token: 'token-123' });
        }
        return jsonResponse({
          status: 'COMPLETED',
          purchase_units: [
            { custom_id: orderId, amount: { value: '56.00', currency_code: 'USD' } },
          ],
        });
      });

      const res = await other.agent.put(`/api/orders/${orderId}/pay`).send({
        id: 'PAY-OTHER',
        status: 'COMPLETED',
        update_time: '2024-01-01T00:00:00Z',
        payer: { email_address: 'other@example.com' },
      });
      assert.equal(res.status, 404);
      assert.equal(res.body.message, 'Order not found');
      assert.equal(fetchMock.mock.callCount(), 0);

      const stored = await Order.findById(orderId);
      assert.equal(stored.isPaid, false);
      assert.equal(stored.paymentResult?.id, undefined);
    });

    it('returns 404 for a malformed order id', async () => {
      await createUser({
        name: 'Admin',
        email: 'admin@example.com',
        isAdmin: true,
      });
      const { agent } = await login('admin@example.com');

      const details = await agent.get('/api/orders/not-an-id');
      const pay = await agent.put('/api/orders/not-an-id/pay').send({});
      const deliver = await agent.put('/api/orders/not-an-id/deliver');

      for (const res of [details, pay, deliver]) {
        assert.equal(res.status, 404);
        assert.match(res.body.message, /Invalid ObjectId/);
      }
    });

    describe('order creation money checks', () => {
      it('rejects zero, negative, fractional, and non-numeric quantities', async () => {
        const { product, agent } = await seedShopperAndProduct(40);

        for (const qty of [0, -1, 1.5, 'abc', '', null, true]) {
          const res = await agent
            .post('/api/orders')
            .send(orderPayload(product, qty));
          assert.equal(res.status, 400, `qty ${JSON.stringify(qty)}`);
          assert.equal(
            res.body.message,
            'Quantity must be a whole number of at least 1'
          );
        }

        const missingQty = orderPayload(product);
        delete missingQty.orderItems[0].qty;
        const res = await agent.post('/api/orders').send(missingQty);
        assert.equal(res.status, 400);

        assert.equal(await Order.countDocuments(), 0);
      });

      it('blocks using a negative line to discount another', async () => {
        const { shopper, agent } = await seedShopperAndProduct(40);
        const laptop = await createProduct(shopper._id, { name: 'Laptop', price: 500 });
        const tablet = await createProduct(shopper._id, { name: 'Tablet', price: 400 });

        const res = await agent.post('/api/orders').send({
          orderItems: [
            { _id: laptop._id.toString(), name: 'Laptop', qty: 1, image: 'x', price: 500 },
            { _id: tablet._id.toString(), name: 'Tablet', qty: -1, image: 'x', price: 400 },
          ],
          shippingAddress,
          paymentMethod: 'PayPal',
        });

        assert.equal(res.status, 400);
        assert.equal(await Order.countDocuments(), 0);
      });

      it('accepts a whole-number quantity sent as a string', async () => {
        const { product, agent } = await seedShopperAndProduct(40);

        const res = await agent.post('/api/orders').send(orderPayload(product, '2'));

        assert.equal(res.status, 201);
        assert.equal(res.body.orderItems[0].qty, 2);
        assert.equal(res.body.itemsPrice, 80);
      });

      it('rejects more than is in stock', async () => {
        const { product, agent } = await seedShopperAndProduct(40);
        await Product.updateOne({ _id: product._id }, { countInStock: 3 });

        const tooMany = await agent.post('/api/orders').send(orderPayload(product, 4));
        assert.equal(tooMany.status, 400);
        assert.equal(tooMany.body.message, 'Not enough stock for Phone');

        const allOfIt = await agent.post('/api/orders').send(orderPayload(product, 3));
        assert.equal(allOfIt.status, 201);
      });

      it('rejects the same product listed twice', async () => {
        const { product, agent } = await seedShopperAndProduct(40);
        const payload = orderPayload(product, 3);
        payload.orderItems.push({ ...payload.orderItems[0] });

        const res = await agent.post('/api/orders').send(payload);

        assert.equal(res.status, 400);
        assert.equal(res.body.message, 'Each product can only appear once in an order');
        assert.equal(await Order.countDocuments(), 0);
      });

      it('rejects a missing item list and malformed product ids', async () => {
        const { agent } = await seedShopperAndProduct(40);

        const noItems = await agent
          .post('/api/orders')
          .send({ shippingAddress, paymentMethod: 'PayPal' });
        assert.equal(noItems.status, 400);
        assert.equal(noItems.body.message, 'No order items');

        const notAList = await agent
          .post('/api/orders')
          .send({ orderItems: 'everything', shippingAddress, paymentMethod: 'PayPal' });
        assert.equal(notAList.status, 400);
        assert.equal(notAList.body.message, 'No order items');

        const badId = await agent.post('/api/orders').send({
          orderItems: [{ _id: 'not-an-id', qty: 1 }],
          shippingAddress,
          paymentMethod: 'PayPal',
        });
        assert.equal(badId.status, 400);
        assert.equal(badId.body.message, 'Invalid product id');
      });

      it('records the product name and image from the database, not the client', async () => {
        const { product, agent } = await seedShopperAndProduct(40);
        const payload = orderPayload(product);
        payload.orderItems[0].name = 'Gold bar';
        payload.orderItems[0].image = '/images/gold.jpg';
        payload.orderItems[0].isPaid = true;

        const res = await agent.post('/api/orders').send(payload);

        assert.equal(res.status, 201);
        assert.equal(res.body.orderItems[0].name, 'Phone');
        assert.equal(res.body.orderItems[0].image, '/images/phone.jpg');
        assert.equal(res.body.isPaid, false);
      });

      it('answers 400, not 500, when the shipping address is missing', async () => {
        const { product, agent } = await seedShopperAndProduct(40);
        const payload = orderPayload(product);
        delete payload.shippingAddress;

        const res = await agent.post('/api/orders').send(payload);

        assert.equal(res.status, 400);
        assert.match(res.body.message, /shippingAddress/);
      });
    });

    describe('stock', () => {
      async function stockOf(product) {
        return (await Product.findById(product._id)).countInStock;
      }

      it('goes down by the quantity of each line when the order is placed', async () => {
        const { shopper, product, agent } = await seedShopperAndProduct(40);
        const cable = await createProduct(shopper._id, { name: 'Cable', countInStock: 10 });
        const payload = orderPayload(product, 2);
        payload.orderItems.push({ _id: cable._id.toString(), qty: 7 });

        const res = await agent.post('/api/orders').send(payload);

        assert.equal(res.status, 201);
        assert.equal(await stockOf(product), 3);
        assert.equal(await stockOf(cable), 3);
      });

      it('does not go down again when the order is paid', async (t) => {
        const { product, agent } = await seedShopperAndProduct(40);
        const placed = await agent.post('/api/orders').send(orderPayload(product, 2));
        assert.equal(placed.status, 201);
        mockPayPal(t, {
          orderId: placed.body._id,
          value: placed.body.totalPrice.toFixed(2),
        });

        const paid = await agent.put(`/api/orders/${placed.body._id}/pay`).send(paypalBody());

        assert.equal(paid.status, 200);
        assert.equal(await stockOf(product), 3);
      });

      it('puts back what it took when a later line sells out meanwhile', async (t) => {
        const { shopper, product, agent } = await seedShopperAndProduct(40);
        const cable = await createProduct(shopper._id, { name: 'Cable', countInStock: 1 });
        const payload = orderPayload(product, 2);
        payload.orderItems.push({ _id: cable._id.toString(), qty: 1 });
        // Someone else buys the last cable just after this order has read the
        // products, so the early stock check passes and reserving it fails
        const realFind = Product.find.bind(Product);
        t.mock.method(Product, 'find', async (...args) => {
          const products = await realFind(...args);
          await Product.updateOne({ _id: cable._id }, { countInStock: 0 });
          return products;
        });

        const res = await agent.post('/api/orders').send(payload);
        t.mock.restoreAll();

        assert.equal(res.status, 400);
        assert.equal(res.body.message, 'Not enough stock for Cable');
        assert.equal(await stockOf(product), 5);
        assert.equal(await stockOf(cable), 0);
        assert.equal(await Order.countDocuments(), 0);
      });

      it('sells the last item only once when two orders race for it', async () => {
        const { product, agent: jane } = await seedShopperAndProduct(40);
        await Product.updateOne({ _id: product._id }, { countInStock: 1 });
        await createUser({ name: 'Sam', email: 'sam@example.com' });
        const sam = (await login('sam@example.com')).agent;

        const results = await Promise.all([
          jane.post('/api/orders').send(orderPayload(product, 1)),
          sam.post('/api/orders').send(orderPayload(product, 1)),
        ]);

        assert.deepEqual(results.map((r) => r.status).sort(), [201, 400]);
        assert.equal(await stockOf(product), 0);
        assert.equal(await Order.countDocuments(), 1);
      });

      it('puts back what it took when the order fails to save', async (t) => {
        const { product, agent } = await seedShopperAndProduct(40);
        t.mock.method(Order.prototype, 'save', async () => {
          throw new Error('Database unavailable');
        });

        const res = await agent.post('/api/orders').send(orderPayload(product, 2));
        t.mock.restoreAll();

        assert.equal(res.status, 500);
        assert.equal(await stockOf(product), 5);
        assert.equal(await Order.countDocuments(), 0);
      });

      it('takes nothing when the order itself is refused', async () => {
        const { product, agent } = await seedShopperAndProduct(40);
        const payload = orderPayload(product, 2);
        delete payload.shippingAddress;

        const res = await agent.post('/api/orders').send(payload);

        assert.equal(res.status, 400);
        assert.equal(await stockOf(product), 5);
      });
    });

    it('refuses a shipping address that is too long, without taking stock', async () => {
      const { product, agent } = await seedShopperAndProduct(40);
      const payload = orderPayload(product);
      payload.shippingAddress = { ...payload.shippingAddress, city: 'x'.repeat(101) };

      const res = await agent.post('/api/orders').send(payload);

      assert.equal(res.status, 400);
      assert.equal(res.body.message, 'City must be at most 100 characters');
      assert.equal(await Order.countDocuments(), 0);
      assert.equal((await Product.findById(product._id)).countInStock, product.countInStock);
    });

    describe('cancelling and expiring unpaid orders', () => {
      const HOUR = 60 * 60 * 1000;

      async function stockOf(product) {
        return (await Product.findById(product._id)).countInStock;
      }

      // An unpaid order for 2 of a product with 5 in stock, leaving 3
      async function placedOrder() {
        const { shopper, product, agent } = await seedShopperAndProduct(40);
        const placed = await agent.post('/api/orders').send(orderPayload(product, 2));
        assert.equal(placed.status, 201);
        assert.equal(await stockOf(product), 3);
        return { shopper, product, agent, orderId: placed.body._id };
      }

      // As if it had been placed that many hours ago
      async function makeOlder(orderId, hours) {
        await Order.collection.updateOne(
          { _id: new mongoose.Types.ObjectId(orderId) },
          { $set: { createdAt: new Date(Date.now() - hours * HOUR) } }
        );
      }

      it('lets the shopper cancel an unpaid order, which puts its stock back', async () => {
        const { shopper, product, agent, orderId } = await placedOrder();

        const res = await agent.put(`/api/orders/${orderId}/cancel`);

        assert.equal(res.status, 200);
        assert.equal(res.body.closedReason, 'cancelled');
        assert.ok(Date.now() - new Date(res.body.closedAt) < 60 * 1000);
        assert.equal(res.body.closedBy, shopper._id.toString());
        assert.equal(res.body.stockReserved, false);
        assert.equal(await stockOf(product), 5);

        // Both lists and the order page show it
        const page = await agent.get(`/api/orders/${orderId}`);
        assert.equal(page.body.closedReason, 'cancelled');
        assert.equal(page.body.expiresAt, undefined);
        const [mine] = (await agent.get('/api/orders/mine')).body;
        assert.equal(mine.closedReason, 'cancelled');
        await createUser({ name: 'Admin', email: 'admin@example.com', isAdmin: true });
        const admin = await login('admin@example.com');
        const [listed] = (await admin.agent.get('/api/orders')).body;
        assert.equal(listed.closedReason, 'cancelled');
      });

      it('lets an admin cancel any unpaid order, and no other shopper', async () => {
        const { product, orderId } = await placedOrder();
        await createUser({ name: 'Sam', email: 'sam@example.com' });
        const sam = await login('sam@example.com');

        const other = await sam.agent.put(`/api/orders/${orderId}/cancel`);
        assert.equal(other.status, 404);
        const anonymous = await request(app).put(`/api/orders/${orderId}/cancel`);
        assert.equal(anonymous.status, 401);
        assert.equal(await stockOf(product), 3);

        const admin = await createUser({ name: 'Admin', email: 'admin@example.com', isAdmin: true });
        const { agent } = await login('admin@example.com');
        const res = await agent.put(`/api/orders/${orderId}/cancel`);
        assert.equal(res.status, 200);
        assert.equal(res.body.closedBy, admin._id.toString());
        assert.equal(await stockOf(product), 5);
      });

      it('refuses to cancel a paid order, or one already closed', async (t) => {
        const { product, agent, orderId } = await placedOrder();
        mockPayPal(t, { orderId, value: '102.00' });
        assert.equal((await agent.put(`/api/orders/${orderId}/pay`).send(paypalBody())).status, 200);

        const paid = await agent.put(`/api/orders/${orderId}/cancel`);
        assert.equal(paid.status, 400);
        assert.equal(paid.body.message, "A paid order can't be cancelled");
        assert.equal(await stockOf(product), 3);

        const second = await placedOrder2(agent, product);
        await agent.put(`/api/orders/${second}/cancel`);
        const again = await agent.put(`/api/orders/${second}/cancel`);
        assert.equal(again.status, 400);
        assert.equal(again.body.message, 'This order was cancelled');
        assert.equal(await stockOf(product), 3);
      });

      async function placedOrder2(agent, product) {
        const placed = await agent.post('/api/orders').send(orderPayload(product, 1));
        assert.equal(placed.status, 201);
        return placed.body._id;
      }

      it("can't be paid or delivered once closed, and PayPal isn't asked", async (t) => {
        const { agent, orderId } = await placedOrder();
        await agent.put(`/api/orders/${orderId}/cancel`);
        const fetchMock = mockPayPal(t, { orderId, value: '102.00' });

        const pay = await agent.put(`/api/orders/${orderId}/pay`).send(paypalBody());
        assert.equal(pay.status, 400);
        assert.equal(pay.body.message, 'This order was cancelled');
        assert.equal(fetchMock.mock.callCount(), 0);

        await createUser({ name: 'Admin', email: 'admin@example.com', isAdmin: true });
        const admin = await login('admin@example.com');
        const deliver = await admin.agent.put(`/api/orders/${orderId}/deliver`);
        assert.equal(deliver.status, 400);
        assert.equal(deliver.body.message, 'This order was cancelled');
        const stored = await Order.findById(orderId);
        assert.equal(stored.isPaid, false);
        assert.equal(stored.isDelivered, false);
      });

      it('puts no stock back for an order from before orders recorded it', async () => {
        const { product, agent, orderId } = await placedOrder();
        // Placed before #21, when orders took no stock
        await Order.collection.updateOne(
          { _id: new mongoose.Types.ObjectId(orderId) },
          { $unset: { stockReserved: '' } }
        );

        const res = await agent.put(`/api/orders/${orderId}/cancel`);
        assert.equal(res.status, 200);
        assert.equal(await stockOf(product), 3);
      });

      it('expires when opened after 24 hours unpaid, and says when until then', async () => {
        const { product, agent, orderId } = await placedOrder();
        await makeOlder(orderId, 23);

        const open = await agent.get(`/api/orders/${orderId}`);
        assert.equal(open.body.closedAt, undefined);
        const expected = new Date(open.body.createdAt).getTime() + 24 * HOUR;
        assert.equal(new Date(open.body.expiresAt).getTime(), expected);

        await makeOlder(orderId, 25);
        const expired = await agent.get(`/api/orders/${orderId}`);
        assert.equal(expired.body.closedReason, 'expired');
        assert.equal(expired.body.closedBy, undefined);
        assert.equal(expired.body.expiresAt, undefined);
        assert.equal(await stockOf(product), 5);

        const pay = await agent.put(`/api/orders/${orderId}/pay`).send(paypalBody());
        assert.equal(pay.status, 400);
        assert.equal(pay.body.message, 'This order has expired');
      });

      it('takes the time from UNPAID_ORDER_HOURS', async () => {
        const { agent, orderId } = await placedOrder();
        await makeOlder(orderId, 30);
        process.env.UNPAID_ORDER_HOURS = '48';
        try {
          const res = await agent.get(`/api/orders/${orderId}`);
          assert.equal(res.body.closedAt, undefined);
        } finally {
          delete process.env.UNPAID_ORDER_HOURS;
        }
        assert.equal((await agent.get(`/api/orders/${orderId}`)).body.closedReason, 'expired');
      });

      it('expires overdue orders before a new order takes stock, and in the lists', async () => {
        const { product, agent, orderId } = await placedOrder();
        await makeOlder(orderId, 25);

        // All 5 are free again for a new order
        const placed = await agent.post('/api/orders').send(orderPayload(product, 5));
        assert.equal(placed.status, 201);
        assert.equal((await Order.findById(orderId)).closedReason, 'expired');

        await agent.put(`/api/orders/${placed.body._id}/cancel`);
        const third = await placedOrder2(agent, product);
        await makeOlder(third, 25);
        const listed = (await agent.get('/api/orders/mine')).body.find(
          (order) => order._id === third
        );
        assert.equal(listed.closedReason, 'expired');
        assert.equal(await stockOf(product), 5);
      });

      it('puts the stock back once, when cancels and the expiry happen at the same moment', async () => {
        const { product, agent, orderId } = await placedOrder();
        await makeOlder(orderId, 25);

        const results = await Promise.all([
          agent.put(`/api/orders/${orderId}/cancel`),
          agent.put(`/api/orders/${orderId}/cancel`),
          agent.get(`/api/orders/${orderId}`),
          sweepUnpaidOrders(),
        ]);

        assert.equal(await stockOf(product), 5);
        assert.ok(results[0].status === 200 || results[0].status === 400);
        assert.equal(await Order.countDocuments({ closedAt: { $ne: null } }), 1);
      });

      it('either pays or cancels, never both, when they happen at the same moment', async (t) => {
        t.mock.method(console, 'error', () => {});
        const { product, agent, orderId } = await placedOrder();
        mockPayPal(t, { orderId, value: '102.00' });

        const [pay, cancel] = await Promise.all([
          agent.put(`/api/orders/${orderId}/pay`).send(paypalBody()),
          agent.put(`/api/orders/${orderId}/cancel`),
        ]);

        const stored = await Order.findById(orderId);
        if (stored.isPaid) {
          assert.equal(pay.status, 200);
          assert.equal(cancel.status, 400);
          assert.equal(stored.closedAt, undefined);
          assert.equal(await stockOf(product), 3);
        } else {
          assert.equal(cancel.status, 200);
          assert.ok([400, 409].includes(pay.status), String(pay.status));
          assert.equal(await stockOf(product), 5);
        }
      });

      it('keeps a payment that arrives for a closed order, to refund it', async (t) => {
        const logged = t.mock.method(console, 'error', () => {});
        const { product, agent, orderId } = await placedOrder();
        // The order expires while PayPal is being asked about the payment
        t.mock.method(globalThis, 'fetch', async (url) => {
          if (String(url).includes('/v1/oauth2/token')) {
            return jsonResponse({ access_token: 'token-123' });
          }
          await makeOlder(orderId, 25);
          await sweepUnpaidOrders();
          return jsonResponse({
            status: 'COMPLETED',
            purchase_units: [
              { custom_id: orderId, amount: { value: '102.00', currency_code: 'USD' } },
            ],
          });
        });

        const res = await agent.put(`/api/orders/${orderId}/pay`).send(paypalBody('PAY-LATE'));

        assert.equal(res.status, 409);
        assert.equal(
          res.body.message,
          'This order has expired before your payment arrived. Your payment will be refunded'
        );
        const stored = await Order.findById(orderId);
        assert.equal(stored.isPaid, false);
        assert.equal(stored.closedReason, 'expired');
        assert.equal(stored.refundDue, true);
        assert.equal(stored.paymentResult.id, 'PAY-LATE');
        assert.equal(await stockOf(product), 5);
        assert.match(
          logged.mock.calls[0].arguments[0],
          new RegExp(`closed order ${orderId}: refund it in PayPal`)
        );

        // Recorded, so the same payment can't pay another order either
        assert.equal(await Order.countDocuments({ 'paymentResult.id': 'PAY-LATE' }), 1);
      });

      it('gives back the stock of a closed order that still holds it, when swept', async () => {
        const { product, orderId } = await placedOrder();
        // A server stopped between closing the order and giving its stock back
        await Order.collection.updateOne(
          { _id: new mongoose.Types.ObjectId(orderId) },
          { $set: { closedAt: new Date(), closedReason: 'cancelled' } }
        );

        assert.equal(await sweepUnpaidOrders(), 0);
        assert.equal(await stockOf(product), 5);
        assert.equal((await Order.findById(orderId)).stockReserved, false);
        await sweepUnpaidOrders();
        assert.equal(await stockOf(product), 5);
      });
    });

    describe('delivering an order that is not paid', () => {
      const HOUR = 60 * 60 * 1000;
      const REFUSED =
        "This order isn't paid. To mark it delivered anyway, give a justification";

      // An unpaid order for one of 5, an admin, and how they deliver it
      async function unpaidOrder() {
        const { product, agent: shopper } = await seedShopperAndProduct(40);
        const placed = await shopper.post('/api/orders').send(orderPayload(product));
        const orderId = placed.body._id;
        const ada = await createUser({
          name: 'Ada',
          email: 'ada@example.com',
          isAdmin: true,
        });
        const { agent: admin } = await login('ada@example.com');
        const deliver = (justification) =>
          admin.put(`/api/orders/${orderId}/deliver`).send({ justification });
        return { product, shopper, admin, ada, orderId, deliver };
      }

      async function change(orderId, $set) {
        await Order.collection.updateOne(
          { _id: new mongoose.Types.ObjectId(orderId) },
          { $set }
        );
      }

      const justificationOf = async (orderId) =>
        (await Order.findById(orderId).select('+unpaidDelivery')).unpaidDelivery;

      it('refuses without a justification', async () => {
        const { orderId, deliver } = await unpaidOrder();

        for (const [given, message] of [
          [undefined, REFUSED],
          ['   ', REFUSED],
          [{ $ne: '' }, 'Justification must be text'],
          ['x'.repeat(501), 'Justification must be at most 500 characters'],
        ]) {
          const res = await deliver(given);
          assert.equal(res.status, 400);
          assert.equal(res.body.message, message);
        }
        assert.equal((await Order.findById(orderId)).isDelivered, false);
      });

      it('keeps the justification and who gave it, for admins only', async () => {
        const { shopper, admin, ada, orderId, deliver } = await unpaidOrder();

        const res = await deliver('  Paid in cash at the door  ');

        assert.equal(res.status, 200);
        assert.equal(res.body.isDelivered, true);
        assert.equal(res.body.isPaid, false);
        assert.ok(Date.now() - new Date(res.body.deliveredAt) < 60 * 1000);
        const seen = await admin.get(`/api/orders/${orderId}`);
        assert.deepEqual(seen.body.unpaidDelivery, {
          justification: 'Paid in cash at the door',
          by: ada._id.toString(),
          name: 'Ada',
        });

        const own = await shopper.get(`/api/orders/${orderId}`);
        assert.equal(own.body.isDelivered, true);
        assert.equal(own.body.unpaidDelivery, undefined);
        const [mine] = (await shopper.get('/api/orders/mine')).body;
        assert.equal(mine.isDelivered, true);
        assert.equal(mine.unpaidDelivery, undefined);
      });

      it('never expires or cancels it afterwards, since its items are gone', async () => {
        const { product, shopper, orderId, deliver } = await unpaidOrder();
        await deliver('Paid in cash');
        await change(orderId, { createdAt: new Date(Date.now() - 25 * HOUR) });

        assert.equal(await sweepUnpaidOrders(), 0);
        const page = await shopper.get(`/api/orders/${orderId}`);
        assert.equal(page.body.closedAt, undefined);
        assert.equal(page.body.expiresAt, undefined);
        const cancel = await shopper.put(`/api/orders/${orderId}/cancel`);
        assert.equal(cancel.status, 400);
        assert.equal(cancel.body.message, "A delivered order can't be cancelled");
        assert.equal((await Product.findById(product._id)).countInStock, 4);
      });

      it('can still be paid afterwards, without showing the shopper why', async (t) => {
        const { shopper, orderId, deliver } = await unpaidOrder();
        await deliver('Will pay on Friday');
        mockPayPal(t, { orderId });

        const res = await shopper.put(`/api/orders/${orderId}/pay`).send(paypalBody());

        assert.equal(res.status, 200);
        assert.equal(res.body.isPaid, true);
        assert.equal(res.body.isDelivered, true);
        assert.equal(res.body.unpaidDelivery, undefined);
        assert.equal((await justificationOf(orderId)).justification, 'Will pay on Friday');
      });

      it('records no justification for an order that turns out to be paid', async (t) => {
        const { shopper, orderId, deliver } = await unpaidOrder();
        await shopper.put(`/api/orders/${orderId}/paypal-order`).send({ id: 'PP-1' });
        // PayPal has the payment, but the order page never reported it
        mockPayPal(t, { orderId });

        const res = await deliver('They say they paid');

        assert.equal(res.status, 200);
        assert.equal(res.body.isPaid, true);
        assert.equal(res.body.isDelivered, true);
        assert.equal(await justificationOf(orderId), undefined);
      });

      it("can't deliver a closed order, with a justification either", async () => {
        const { product, orderId, deliver } = await unpaidOrder();
        await change(orderId, { createdAt: new Date(Date.now() - 25 * HOUR) });

        const res = await deliver('Paid in cash');

        assert.equal(res.status, 400);
        assert.equal(res.body.message, 'This order has expired');
        assert.equal((await Order.findById(orderId)).isDelivered, false);
        assert.equal((await Product.findById(product._id)).countInStock, 5);
      });

      it('is either delivered or cancelled, never both, at the same moment', async () => {
        const { product, shopper, orderId, deliver } = await unpaidOrder();

        const [delivered, cancelled] = await Promise.all([
          deliver('Paid in cash'),
          shopper.put(`/api/orders/${orderId}/cancel`),
        ]);

        assert.deepEqual([delivered.status, cancelled.status].sort(), [200, 400]);
        const stored = await Order.findById(orderId);
        assert.equal(stored.isDelivered, delivered.status === 200);
        assert.equal(Boolean(stored.closedAt), cancelled.status === 200);
        const { countInStock } = await Product.findById(product._id);
        assert.equal(countInStock, stored.isDelivered ? 4 : 5);
      });
    });

    describe('returning a delivered order', () => {
      // An order for 2 of 5, delivered (paid, unless `paid` is false), and an
      // admin who can record its return
      async function deliveredOrder(t, { paid = true } = {}) {
        const { product, agent: shopper } = await seedShopperAndProduct(40);
        const placed = await shopper.post('/api/orders').send(orderPayload(product, 2));
        const orderId = placed.body._id;
        const ada = await createUser({
          name: 'Ada',
          email: 'ada@example.com',
          isAdmin: true,
        });
        const { agent: admin } = await login('ada@example.com');
        if (paid) {
          mockPayPal(t, { orderId, value: '102.00' });
          const res = await shopper.put(`/api/orders/${orderId}/pay`).send(paypalBody());
          assert.equal(res.status, 200);
        }
        const delivered = await admin
          .put(`/api/orders/${orderId}/deliver`)
          .send({ justification: 'Will pay on Friday' });
        assert.equal(delivered.status, 200);
        const giveBack = () => admin.put(`/api/orders/${orderId}/return`);
        return { product, shopper, admin, ada, orderId, giveBack };
      }

      async function change(orderId, $set) {
        await Order.collection.updateOne(
          { _id: new mongoose.Types.ObjectId(orderId) },
          { $set }
        );
      }

      const stockOf = async (product) =>
        (await Product.findById(product._id)).countInStock;

      it('puts the items back in stock, and marks a paid order as due for a refund', async (t) => {
        const { product, orderId, giveBack } = await deliveredOrder(t);
        assert.equal(await stockOf(product), 3);

        const res = await giveBack();

        assert.equal(res.status, 200);
        assert.ok(Date.now() - new Date(res.body.returnedAt) < 60 * 1000);
        assert.equal(res.body.refundDue, true);
        assert.equal(res.body.isPaid, true);
        assert.equal(res.body.isDelivered, true);
        assert.equal(await stockOf(product), 5);
        const stored = await Order.findById(orderId);
        assert.equal(stored.stockReserved, false);
        assert.equal(stored.paymentResult.id, 'PAY-1');
      });

      it('shows the shopper that it was returned, and only admins who recorded it', async (t) => {
        const { shopper, admin, ada, orderId, giveBack } = await deliveredOrder(t);
        const res = await giveBack();
        assert.equal(res.status, 200);
        assert.equal(res.body.returnRecordedBy, undefined);

        const seen = await admin.get(`/api/orders/${orderId}`);
        assert.deepEqual(seen.body.returnRecordedBy, {
          by: ada._id.toString(),
          name: 'Ada',
        });
        const own = await shopper.get(`/api/orders/${orderId}`);
        const [mine] = (await shopper.get('/api/orders/mine')).body;
        for (const order of [own.body, mine]) {
          assert.equal(order.returnedAt, res.body.returnedAt);
          assert.equal(order.refundDue, true);
          assert.equal(order.returnRecordedBy, undefined);
        }
      });

      it('only returns an order that was delivered, and only for an admin', async () => {
        const { product, agent: shopper } = await seedShopperAndProduct(40);
        const placed = await shopper.post('/api/orders').send(orderPayload(product));
        const path = `/api/orders/${placed.body._id}/return`;
        assert.equal((await shopper.put(path)).status, 401);
        await createUser({ email: 'ada@example.com', isAdmin: true });
        const { agent: admin } = await login('ada@example.com');

        const early = await admin.put(path);
        assert.equal(early.status, 400);
        assert.equal(early.body.message, 'Only a delivered order can be returned');
        await shopper.put(`/api/orders/${placed.body._id}/cancel`);
        const cancelled = await admin.put(path);
        assert.equal(cancelled.status, 400);
        assert.equal(cancelled.body.message, 'This order was cancelled');
        assert.equal((await Order.findById(placed.body._id)).returnedAt, undefined);
        assert.equal(await stockOf(product), 5);

        const missing = await admin.put(`/api/orders/${new mongoose.Types.ObjectId()}/return`);
        assert.equal(missing.status, 404);
        assert.equal((await admin.put('/api/orders/not-an-id/return')).status, 404);
      });

      it('puts the stock back once, however many returns arrive at the same moment', async (t) => {
        const { product, giveBack } = await deliveredOrder(t);

        const results = await Promise.all([giveBack(), giveBack(), giveBack()]);

        assert.deepEqual(results.map((res) => res.status).sort(), [200, 400, 400]);
        const refused = results.find((res) => res.status === 400);
        assert.equal(refused.body.message, 'This order was returned');
        await sweepUnpaidOrders();
        assert.equal(await stockOf(product), 5);
      });

      it("can't be paid, cancelled or delivered afterwards, and isn't due for a refund if it was never paid", async (t) => {
        const { product, shopper, admin, orderId, giveBack } = await deliveredOrder(t, {
          paid: false,
        });

        const res = await giveBack();

        assert.equal(res.status, 200);
        assert.equal(res.body.refundDue, false);
        assert.equal(await stockOf(product), 5);
        const paypal = mockPayPal(t, { orderId, value: '102.00' });
        const path = `/api/orders/${orderId}`;
        for (const refused of [
          await shopper.put(`${path}/paypal-order`).send({ id: 'PP-1' }),
          await shopper.put(`${path}/pay`).send(paypalBody()),
          await shopper.put(`${path}/cancel`),
          await admin.put(`${path}/deliver`).send({ justification: 'Again' }),
        ]) {
          assert.equal(refused.status, 400);
          assert.equal(refused.body.message, 'This order was returned');
        }
        assert.equal(paypal.mock.callCount(), 0);
        const stored = await Order.findById(orderId);
        assert.equal(stored.isPaid, false);
        assert.equal(stored.closedAt, undefined);
        assert.equal(await stockOf(product), 5);
      });

      it('is due for a refund if PayPal has a payment the server was not told about', async (t) => {
        const { shopper, orderId, giveBack } = await deliveredOrder(t, { paid: false });
        await shopper.put(`/api/orders/${orderId}/paypal-order`).send({ id: 'PP-1' });
        mockPayPal(t, { orderId, value: '102.00' });

        const res = await giveBack();

        assert.equal(res.status, 200);
        assert.equal(res.body.isPaid, true);
        assert.equal(res.body.refundDue, true);
        assert.equal(res.body.paymentResult.id, 'PP-1');
      });

      it('is due for a refund when a payment is reported after the return', async (t) => {
        const errors = t.mock.method(console, 'error', () => {});
        const { shopper, orderId, giveBack } = await deliveredOrder(t, { paid: false });
        // It's returned while PayPal is being asked about the payment
        t.mock.method(globalThis, 'fetch', async (url) => {
          if (String(url).includes('/v1/oauth2/token')) {
            return jsonResponse({ access_token: 'token-123' });
          }
          assert.equal((await giveBack()).status, 200);
          return jsonResponse({
            status: 'COMPLETED',
            purchase_units: [
              { custom_id: orderId, amount: { value: '102.00', currency_code: 'USD' } },
            ],
          });
        });

        const res = await shopper.put(`/api/orders/${orderId}/pay`).send(paypalBody());

        assert.equal(res.status, 409);
        assert.equal(
          res.body.message,
          'This order was returned before your payment arrived. Your payment will be refunded'
        );
        const stored = await Order.findById(orderId);
        assert.equal(stored.isPaid, false);
        assert.equal(stored.refundDue, true);
        assert.equal(stored.paymentResult.id, 'PAY-1');
        assert.match(
          errors.mock.calls[0].arguments[0],
          new RegExp(`returned order ${orderId}: refund it in PayPal`)
        );
      });

      it('finds a payment taken as it was returned, in the hourly check', async (t) => {
        t.mock.method(console, 'error', () => {});
        const { shopper, orderId, giveBack } = await deliveredOrder(t, { paid: false });
        await shopper.put(`/api/orders/${orderId}/paypal-order`).send({ id: 'PP-1' });
        // PayPal can't be reached when it's returned
        t.mock.method(globalThis, 'fetch', async () => {
          throw new TypeError('fetch failed');
        });
        const res = await giveBack();
        assert.equal(res.status, 200);
        assert.equal(res.body.refundDue, false);

        await change(orderId, { returnedAt: new Date(Date.now() - 60 * 60 * 1000) });
        mockPayPal(t, { orderId, value: '102.00' });
        await sweepUnpaidOrders();

        const stored = await Order.findById(orderId);
        assert.equal(stored.refundDue, true);
        assert.equal(stored.paymentResult.id, 'PP-1');
        assert.equal(stored.checkPayments, false);
      });

      it('puts the stock back in the hourly check if the server stopped before it did', async (t) => {
        const { product, orderId } = await deliveredOrder(t);
        await change(orderId, { returnedAt: new Date(), refundDue: true });

        await sweepUnpaidOrders();
        await sweepUnpaidOrders();

        assert.equal(await stockOf(product), 5);
      });

      it('puts no stock back for an order from before orders recorded it', async (t) => {
        const { product, orderId, giveBack } = await deliveredOrder(t);
        await change(orderId, { stockReserved: false });

        assert.equal((await giveBack()).status, 200);
        assert.equal(await stockOf(product), 3);
      });
    });

    describe('payments the order page never reported', () => {
      const HOUR = 60 * 60 * 1000;

      // PayPal as the server sees it: its orders by id, and whether it answers
      function payPalWith(t, orders, { down = false } = {}) {
        const paypal = { orders, down, calls: 0 };
        t.mock.method(globalThis, 'fetch', async (url) => {
          paypal.calls += 1;
          if (paypal.down) throw new TypeError('fetch failed');
          if (String(url).includes('/v1/oauth2/token')) {
            return jsonResponse({ access_token: 'token-123' });
          }
          const found = paypal.orders[String(url).split('/').pop()];
          if (typeof found === 'number') return jsonResponse({}, found);
          return found ? jsonResponse(found) : jsonResponse({}, 404);
        });
        return paypal;
      }

      function payPalOrder(orderId, { status = 'COMPLETED', value = '56.00' } = {}) {
        return {
          status,
          update_time: '2024-01-01T00:00:00Z',
          payer: { email_address: 'buyer@example.com' },
          purchase_units: [
            { custom_id: orderId, amount: { value, currency_code: 'USD' } },
          ],
        };
      }

      // An unpaid order for one of 5, whose page has started these payments
      async function startedOrder(...paypalOrderIds) {
        const { product, agent } = await seedShopperAndProduct(40);
        const placed = await agent.post('/api/orders').send(orderPayload(product));
        const orderId = placed.body._id;
        for (const id of paypalOrderIds) {
          const res = await start(agent, orderId, id);
          assert.equal(res.status, 200);
        }
        return { product, agent, orderId };
      }

      function start(agent, orderId, id) {
        return agent.put(`/api/orders/${orderId}/paypal-order`).send({ id });
      }

      async function change(orderId, $set) {
        await Order.collection.updateOne(
          { _id: new mongoose.Types.ObjectId(orderId) },
          { $set }
        );
      }

      const hoursAgo = (hours) => new Date(Date.now() - hours * HOUR);
      const stockOf = async (product) =>
        (await Product.findById(product._id)).countInStock;

      it('marks the order paid when it is opened again', async (t) => {
        const { product, agent, orderId } = await startedOrder('PP-1', 'PP-2');
        // The shopper gave up the first time, and paid the second
        payPalWith(t, { 'PP-2': payPalOrder(orderId) });

        const res = await agent.get(`/api/orders/${orderId}`);

        assert.equal(res.status, 200);
        assert.equal(res.body.isPaid, true);
        assert.ok(res.body.paidAt);
        assert.deepEqual(res.body.paymentResult, {
          id: 'PP-2',
          status: 'COMPLETED',
          update_time: '2024-01-01T00:00:00Z',
          email_address: 'buyer@example.com',
        });
        assert.equal(res.body.user.email, 'jane@example.com');
        assert.equal(await stockOf(product), 4);
      });

      it('marks the order paid in the hourly check, without anyone opening it', async (t) => {
        const { orderId } = await startedOrder('PP-1');
        payPalWith(t, { 'PP-1': payPalOrder(orderId) });

        assert.equal(await sweepUnpaidOrders(), 0);

        const stored = await Order.findById(orderId);
        assert.equal(stored.isPaid, true);
        assert.equal(stored.checkPayments, false);
      });

      it('marks an overdue order paid instead of expiring it', async (t) => {
        const { product, agent, orderId } = await startedOrder('PP-1');
        await change(orderId, { createdAt: hoursAgo(25) });
        payPalWith(t, { 'PP-1': payPalOrder(orderId) });

        // Placing another order expires the overdue ones
        const next = await agent.post('/api/orders').send(orderPayload(product));

        assert.equal(next.status, 201);
        const stored = await Order.findById(orderId);
        assert.equal(stored.isPaid, true);
        assert.equal(stored.closedAt, undefined);
        assert.equal(await stockOf(product), 3);
      });

      it('expires an overdue order whose payments were never completed', async (t) => {
        const { product, orderId } = await startedOrder('PP-1', 'PP-GONE');
        await change(orderId, { createdAt: hoursAgo(25) });
        payPalWith(t, { 'PP-1': payPalOrder(orderId, { status: 'APPROVED' }) });

        assert.equal(await sweepUnpaidOrders(), 1);

        assert.equal((await Order.findById(orderId)).closedReason, 'expired');
        assert.equal(await stockOf(product), 5);
      });

      it('waits to expire an order while PayPal cannot be reached', async (t) => {
        const errors = t.mock.method(console, 'error', () => {});
        const { product, agent, orderId } = await startedOrder('PP-1');
        const second = await agent.post('/api/orders').send(orderPayload(product));
        await start(agent, second.body._id, 'PP-2');
        const plain = await agent.post('/api/orders').send(orderPayload(product));
        await Order.collection.updateMany({}, { $set: { createdAt: hoursAgo(25) } });
        const paypal = payPalWith(t, { 'PP-1': payPalOrder(orderId) }, { down: true });

        // Only the order that can't have been paid expires, and PayPal is asked
        // once, not once for each order
        assert.equal(await sweepUnpaidOrders(), 1);
        assert.equal(paypal.calls, 1);
        assert.equal(errors.mock.callCount(), 1);
        assert.equal((await Order.findById(plain.body._id)).closedReason, 'expired');
        assert.equal((await Order.findById(orderId)).closedAt, undefined);

        // The page still opens
        const page = await agent.get(`/api/orders/${orderId}`);
        assert.equal(page.status, 200);
        assert.equal(page.body.isPaid, false);

        // PayPal answers with an error for one of them: that isn't "not paid"
        paypal.down = false;
        paypal.orders['PP-2'] = 503;
        await agent.get(`/api/orders/${second.body._id}`);
        assert.equal((await Order.findById(second.body._id)).closedAt, undefined);

        delete paypal.orders['PP-2'];
        assert.equal(await sweepUnpaidOrders(), 1);
        assert.equal((await Order.findById(orderId)).isPaid, true);
        assert.equal((await Order.findById(second.body._id)).closedReason, 'expired');
      });

      it("doesn't cancel an order that has been paid", async (t) => {
        const { product, agent, orderId } = await startedOrder('PP-1');
        payPalWith(t, { 'PP-1': payPalOrder(orderId) });

        const res = await agent.put(`/api/orders/${orderId}/cancel`);

        assert.equal(res.status, 400);
        assert.equal(res.body.message, "A paid order can't be cancelled");
        assert.equal((await Order.findById(orderId)).isPaid, true);
        assert.equal(await stockOf(product), 4);
      });

      it('marks a payment taken while the order closed as due for a refund', async (t) => {
        const errors = t.mock.method(console, 'error', () => {});
        const { product, agent, orderId } = await startedOrder('PP-1');
        const paypal = payPalWith(t, {
          'PP-1': payPalOrder(orderId, { status: 'APPROVED' }),
        });
        assert.equal((await agent.put(`/api/orders/${orderId}/cancel`)).status, 200);
        // PayPal was taking the money at that moment
        paypal.orders['PP-1'] = payPalOrder(orderId);

        // Too soon to be sure, and then PayPal is down: it's checked later
        await sweepUnpaidOrders();
        assert.equal((await Order.findById(orderId)).checkPayments, true);
        await change(orderId, { closedAt: hoursAgo(1) });
        paypal.down = true;
        await sweepUnpaidOrders();
        assert.equal((await Order.findById(orderId)).checkPayments, true);
        paypal.down = false;
        await sweepUnpaidOrders();

        const stored = await Order.findById(orderId);
        assert.equal(stored.refundDue, true);
        assert.equal(stored.isPaid, false);
        assert.equal(stored.paymentResult.id, 'PP-1');
        assert.equal(stored.checkPayments, false);
        assert.equal(await stockOf(product), 5);
        assert.match(errors.mock.calls.at(-1).arguments[0], /refund it in PayPal/);

        // Once is enough
        const { calls } = paypal;
        await sweepUnpaidOrders();
        assert.equal(paypal.calls, calls);
      });

      it('accepts the page reporting a payment the server already found', async (t) => {
        const { agent, orderId } = await startedOrder('PP-1');
        payPalWith(t, { 'PP-1': payPalOrder(orderId) });
        await agent.get(`/api/orders/${orderId}`);

        const res = await agent.put(`/api/orders/${orderId}/pay`).send(paypalBody('PP-1'));
        assert.equal(res.status, 200);
        assert.equal(res.body.isPaid, true);

        const other = await agent.put(`/api/orders/${orderId}/pay`).send(paypalBody('PP-9'));
        assert.equal(other.status, 400);
        assert.equal(other.body.message, 'Order is already paid');
      });

      it('records one payment once, however many times it is found at the same moment', async (t) => {
        const { agent, orderId } = await startedOrder('PP-1');
        payPalWith(t, { 'PP-1': payPalOrder(orderId) });

        const [pay, page] = await Promise.all([
          agent.put(`/api/orders/${orderId}/pay`).send(paypalBody('PP-1')),
          agent.get(`/api/orders/${orderId}`),
          sweepUnpaidOrders(),
        ]);

        // The page is told it's paid whichever of them recorded it
        assert.equal(pay.status, 200);
        assert.equal(page.body.isPaid, true);
        const stored = await Order.findById(orderId);
        assert.equal(stored.isPaid, true);
        assert.equal(stored.refundDue, false);
      });

      it("ignores a payment of the wrong amount, or for another order", async (t) => {
        const { agent, orderId } = await startedOrder('PP-CHEAP', 'PP-OTHER');
        payPalWith(t, {
          'PP-CHEAP': payPalOrder(orderId, { value: '1.00' }),
          'PP-OTHER': payPalOrder('65f0c0ffee0000000000abcd'),
        });

        const res = await agent.get(`/api/orders/${orderId}`);

        assert.equal(res.body.isPaid, false);
        assert.equal(res.body.paymentResult, undefined);
      });

      it("only lets the order's shopper start a payment, and asks PayPal only for them", async (t) => {
        const { agent, orderId } = await startedOrder('PP-1');
        const paypal = payPalWith(t, { 'PP-1': payPalOrder(orderId) });
        await createUser({ name: 'Sam', email: 'sam@example.com' });
        const sam = await login('sam@example.com');

        assert.equal((await start(sam.agent, orderId, 'PP-2')).status, 404);
        assert.equal((await sam.agent.get(`/api/orders/${orderId}`)).status, 404);
        assert.equal((await sam.agent.put(`/api/orders/${orderId}/cancel`)).status, 404);
        assert.equal(paypal.calls, 0);
        const missing = await start(agent, '65f0c0ffee0000000000abcd', 'PP-2');
        assert.equal(missing.status, 404);
        assert.deepEqual((await Order.findById(orderId)).paypalOrderIds, ['PP-1']);
      });

      it('refuses to start a payment that could not be found again', async (t) => {
        const { product, agent, orderId } = await startedOrder();
        for (const id of [undefined, '', '../../v1/x', { $ne: 1 }, 'A'.repeat(65)]) {
          const res = await start(agent, orderId, id);
          assert.equal(res.status, 400);
          assert.equal(res.body.message, 'Invalid PayPal order id');
        }

        // At most 20 for each order
        for (let i = 1; i <= 20; i++) {
          assert.equal((await start(agent, orderId, `PP-${i}`)).status, 200);
        }
        const tooMany = await start(agent, orderId, 'PP-21');
        assert.equal(tooMany.status, 400);
        assert.match(tooMany.body.message, /^Too many attempts to pay/);

        payPalWith(t, { 'PP-20': payPalOrder(orderId) });
        await agent.get(`/api/orders/${orderId}`);
        const paid = await start(agent, orderId, 'PP-22');
        assert.equal(paid.status, 400);
        assert.equal(paid.body.message, 'Order is already paid');

        const other = await agent.post('/api/orders').send(orderPayload(product));
        await agent.put(`/api/orders/${other.body._id}/cancel`);
        const closed = await start(agent, other.body._id, 'PP-23');
        assert.equal(closed.status, 400);
        assert.equal(closed.body.message, 'This order was cancelled');
      });
    });

    describe('payment money checks', () => {
      async function unpaidOrder() {
        const { product, agent } = await seedShopperAndProduct(40);
        const created = await agent.post('/api/orders').send(orderPayload(product));
        assert.equal(created.body.totalPrice, 56);
        return { agent, orderId: created.body._id };
      }

      it('rejects paying an order that is already paid, without calling PayPal', async (t) => {
        const { agent, orderId } = await unpaidOrder();
        mockPayPal(t, { orderId });
        const first = await agent.put(`/api/orders/${orderId}/pay`).send(paypalBody('PAY-A'));
        assert.equal(first.status, 200);

        t.mock.restoreAll();
        const fetchMock = mockPayPal(t, { orderId });
        const again = await agent
          .put(`/api/orders/${orderId}/pay`)
          .send(paypalBody('PAY-B'));

        assert.equal(again.status, 400);
        assert.equal(again.body.message, 'Order is already paid');
        assert.equal(fetchMock.mock.callCount(), 0);
        const stored = await Order.findById(orderId);
        assert.equal(stored.paymentResult.id, 'PAY-A');
      });

      it('lets one transaction pay for only one order, even at the same moment', async (t) => {
        const { product, agent } = await seedShopperAndProduct(40);
        const orderIds = [];
        for (let i = 0; i < 2; i++) {
          const created = await agent.post('/api/orders').send(orderPayload(product));
          assert.equal(created.body.totalPrice, 56);
          orderIds.push(created.body._id);
        }
        // Made for the first order
        mockPayPal(t, { orderId: orderIds[0] });

        const results = await Promise.all(
          orderIds.map((id) =>
            agent.put(`/api/orders/${id}/pay`).send(paypalBody('PAY-ONCE'))
          )
        );

        assert.deepEqual(
          results.map((res) => res.status),
          [200, 400]
        );
        // Which check refuses it depends on which request gets there first
        assert.match(
          results[1].body.message,
          /^(Transaction has been used before|Payment is for a different order)$/
        );
        assert.equal(await Order.countDocuments({ isPaid: true }), 1);
        assert.equal((await Order.findById(orderIds[0])).isPaid, true);
      });

      it("refuses a payment made for another of the shopper's orders", async (t) => {
        const { product, agent } = await seedShopperAndProduct(40);
        const cheap = await agent.post('/api/orders').send(orderPayload(product));
        const other = await agent.post('/api/orders').send(orderPayload(product));
        // A payment of the same total, never recorded on its own order
        mockPayPal(t, { orderId: other.body._id });

        const res = await agent
          .put(`/api/orders/${cheap.body._id}/pay`)
          .send(paypalBody());

        assert.equal(res.status, 400);
        assert.equal(res.body.message, 'Payment is for a different order');
        assert.equal((await Order.findById(cheap.body._id)).isPaid, false);
      });

      it('refuses a payment that names no order', async (t) => {
        const { agent, orderId } = await unpaidOrder();
        mockPayPal(t);

        const res = await agent.put(`/api/orders/${orderId}/pay`).send(paypalBody());

        assert.equal(res.status, 400);
        assert.equal(res.body.message, 'Payment is for a different order');
        assert.equal((await Order.findById(orderId)).isPaid, false);
      });

      it('pays an order only once when two payments arrive at the same moment', async (t) => {
        const { agent, orderId } = await unpaidOrder();
        mockPayPal(t, { orderId });

        const results = await Promise.all(
          ['PAY-A', 'PAY-B'].map((id) =>
            agent.put(`/api/orders/${orderId}/pay`).send(paypalBody(id))
          )
        );

        const statuses = results.map((res) => res.status).sort();
        assert.deepEqual(statuses, [200, 400]);
        const accepted = results.find((res) => res.status === 200);
        const refused = results.find((res) => res.status === 400);
        assert.equal(refused.body.message, 'Order is already paid');
        // The order keeps the payment that was accepted
        const stored = await Order.findById(orderId);
        assert.equal(stored.paymentResult.id, accepted.body.paymentResult.id);
      });

      it('stores only text from the browser in the payment result', async (t) => {
        const { agent, orderId } = await unpaidOrder();
        mockPayPal(t, { orderId });

        const res = await agent.put(`/api/orders/${orderId}/pay`).send({
          id: 'PAY-1',
          status: { $set: 'x' },
          update_time: 5,
          payer: { email_address: ['buyer@example.com'] },
        });

        assert.equal(res.status, 200);
        assert.equal(res.body.paymentResult.id, 'PAY-1');
        assert.equal(res.body.paymentResult.status, undefined);
        assert.equal(res.body.paymentResult.update_time, undefined);
        assert.equal(res.body.paymentResult.email_address, undefined);
      });

      it('refuses a transaction that another order recorded while this one was checked', async (t) => {
        const { agent, orderId } = await unpaidOrder();
        mockPayPal(t, { orderId });
        // The unique index on paymentResult.id refuses the save
        t.mock.method(Order, 'findOneAndUpdate', async () => {
          throw Object.assign(new Error('E11000 duplicate key error'), {
            code: 11000,
          });
        });

        const res = await agent.put(`/api/orders/${orderId}/pay`).send(paypalBody());

        assert.equal(res.status, 400);
        assert.equal(res.body.message, 'Transaction has been used before');
      });

      it('reports a database failure while saving the payment', async (t) => {
        const { agent, orderId } = await unpaidOrder();
        mockPayPal(t, { orderId });
        t.mock.method(Order, 'findOneAndUpdate', async () => {
          throw new Error('db down');
        });

        const res = await agent.put(`/api/orders/${orderId}/pay`).send(paypalBody());

        assert.equal(res.status, 500);
        assert.equal(res.body.message, 'db down');
      });

      it('rejects the right amount in the wrong currency', async (t) => {
        const { agent, orderId } = await unpaidOrder();
        mockPayPal(t, { orderId, value: '56.00', currency: 'JPY' });

        const res = await agent.put(`/api/orders/${orderId}/pay`).send(paypalBody());

        assert.equal(res.status, 400);
        assert.equal(res.body.message, 'Incorrect amount paid');
        assert.equal((await Order.findById(orderId)).isPaid, false);
      });

      it('accepts the right amount however PayPal formats it', async (t) => {
        const { agent, orderId } = await unpaidOrder();
        mockPayPal(t, { orderId, value: '56' });

        const res = await agent.put(`/api/orders/${orderId}/pay`).send(paypalBody());

        assert.equal(res.status, 200);
        assert.equal(res.body.isPaid, true);
      });

      it('answers 502 when PayPal cannot be reached', async (t) => {
        const { agent, orderId } = await unpaidOrder();
        t.mock.method(console, 'error', () => {});
        mockPayPal(t, { orderId, tokenStatus: 503 });

        const res = await agent.put(`/api/orders/${orderId}/pay`).send(paypalBody());

        assert.equal(res.status, 502);
        assert.equal(res.body.message, 'Could not verify payment with PayPal');
        assert.equal((await Order.findById(orderId)).isPaid, false);
      });

      it('rejects a missing transaction id without calling PayPal', async (t) => {
        const { agent, orderId } = await unpaidOrder();
        const fetchMock = mockPayPal(t, { orderId });

        const body = paypalBody();
        delete body.id;
        const res = await agent.put(`/api/orders/${orderId}/pay`).send(body);

        assert.equal(res.status, 400);
        assert.equal(res.body.message, 'Missing PayPal transaction id');
        assert.equal(fetchMock.mock.callCount(), 0);
      });

      it("refuses a transaction id that can't be one of PayPal's, without calling PayPal", async (t) => {
        const { agent, orderId } = await unpaidOrder();
        const fetchMock = mockPayPal(t, { orderId });

        for (const id of ['../../../v1/x', 'PAY-1?x=1', 'PAY 1', 'A'.repeat(65)]) {
          const res = await agent.put(`/api/orders/${orderId}/pay`).send(paypalBody(id));
          assert.equal(res.status, 400);
          assert.equal(res.body.message, 'Invalid PayPal transaction id');
        }
        assert.equal(fetchMock.mock.callCount(), 0);
      });

      it('reports a database failure instead of calling the transaction used', async (t) => {
        const { agent, orderId } = await unpaidOrder();
        mockPayPal(t, { orderId });
        t.mock.method(Order, 'find', () => {
          throw new Error('db down');
        });

        const res = await agent.put(`/api/orders/${orderId}/pay`).send(paypalBody());

        assert.equal(res.status, 500);
        assert.equal(res.body.message, 'db down');
        t.mock.restoreAll();
        assert.equal((await Order.findById(orderId)).isPaid, false);
      });

      it('marks the order paid even when PayPal omits the payer email', async (t) => {
        const { agent, orderId } = await unpaidOrder();
        mockPayPal(t, { orderId });

        const body = paypalBody();
        delete body.payer;
        const res = await agent.put(`/api/orders/${orderId}/pay`).send(body);

        assert.equal(res.status, 200);
        assert.equal(res.body.isPaid, true);
      });
    });
  });
});
