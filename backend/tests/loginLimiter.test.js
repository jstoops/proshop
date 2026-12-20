import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import express from 'express';
import request from 'supertest';
import {
  createCurrentPasswordLimiter,
  createLoginLimiter,
  createVisitorLoginLimiter,
} from '../middleware/loginLimiter.js';
import { errorHandler } from '../middleware/errorMiddleware.js';

// Answers with the status asked for, in place of checking a password
function signInApp(options) {
  const app = express();
  app.use(express.json());
  app.post('/auth', createLoginLimiter(options), (req, res) =>
    res.status(req.body.answer).json({})
  );
  app.use(errorHandler);
  return async (email, answer) =>
    (await request(app).post('/auth').send({ email, answer })).status;
}

describe('loginLimiter', () => {
  it('lets the email sign in again after the time is up', async () => {
    const signIn = signInApp({ limit: 2, windowMs: 400 });
    assert.equal(await signIn('jane@example.com', 401), 401);
    assert.equal(await signIn('jane@example.com', 401), 401);
    assert.equal(await signIn('jane@example.com', 200), 429);

    await wait(450);
    assert.equal(await signIn('jane@example.com', 200), 200);
  });

  it('counts guesses made at the same moment', async () => {
    const signIn = signInApp({ limit: 3 });
    const statuses = await Promise.all(
      Array.from({ length: 10 }, () => signIn('jane@example.com', 401))
    );
    assert.equal(statuses.filter((status) => status === 401).length, 3);
    assert.equal(statuses.filter((status) => status === 429).length, 7);
  });

  it('only counts a wrong email or password', async () => {
    const signIn = signInApp({ limit: 1 });
    for (const status of [200, 500, 200, 500]) {
      assert.equal(await signIn('jane@example.com', status), status);
    }
  });

  it('does not count requests without an email, which have no account', async () => {
    const signIn = signInApp({ limit: 1 });
    for (const email of [undefined, '', { $gt: '' }, undefined]) {
      assert.equal(await signIn(email, 401), 401);
    }
  });
});

// Answers like signInApp, behind a limit per visitor. `proxies` is the app's
// trust proxy setting; `forwardedFor` stands in for what proxies add
function visitorSignInApp(options, proxies = 0) {
  const app = express();
  app.set('trust proxy', proxies);
  app.use(express.json());
  app.post('/auth', createVisitorLoginLimiter(options), (req, res) =>
    res.status(req.body.answer).json({})
  );
  app.use(errorHandler);
  return async (email, answer, forwardedFor) => {
    const req = request(app).post('/auth');
    if (forwardedFor) req.set('X-Forwarded-For', forwardedFor);
    const res = await req.send({ email, answer });
    return { status: res.status, message: res.body.message };
  };
}

describe('visitor login limiter', () => {
  it('stops one visitor trying a password across many emails', async () => {
    const signIn = visitorSignInApp({ limit: 3 });
    for (const n of [1, 2, 3]) {
      assert.equal((await signIn(`user${n}@example.com`, 401)).status, 401);
    }

    const blocked = await signIn('user4@example.com', 200);
    assert.equal(blocked.status, 429);
    assert.match(
      blocked.message,
      /Too many failed sign-ins from your network.*15 minutes/
    );
  });

  it('only counts a wrong email or password, and only with an email', async () => {
    const signIn = visitorSignInApp({ limit: 1 });
    for (const status of [200, 500, 200]) {
      assert.equal((await signIn('jane@example.com', status)).status, status);
    }
    for (const email of [undefined, '', { $gt: '' }]) {
      assert.equal((await signIn(email, 401)).status, 401);
    }
    assert.equal((await signIn('jane@example.com', 401)).status, 401);
    assert.equal((await signIn('jane@example.com', 200)).status, 429);
  });

  it('lets the visitor sign in again after the time is up', async () => {
    const signIn = visitorSignInApp({ limit: 1, windowMs: 300 });
    assert.equal((await signIn('a@example.com', 401)).status, 401);
    assert.equal((await signIn('b@example.com', 200)).status, 429);

    await wait(350);
    assert.equal((await signIn('b@example.com', 200)).status, 200);
  });

  // The header as Render passed it on (checked on the hosted QA site,
  // 2026-12-20): the visitor's address twice, then Cloudflare's, then
  // Render's own; the app is reached from a local proxy. Anything the visitor
  // sends in the header is kept, on the left.
  const behindRender = (visitor, forged) =>
    [forged, visitor, visitor, '172.71.147.67', '10.29.116.100']
      .filter(Boolean)
      .join(', ');

  it("counts by the visitor's own address behind Render's 3 proxies", async () => {
    const signIn = visitorSignInApp({ limit: 2 }, 3);
    const visitor = '198.51.100.7';

    // Sending a different address each time doesn't escape the limit
    assert.equal(
      (await signIn('a@example.com', 401, behindRender(visitor, '203.0.113.1')))
        .status,
      401
    );
    assert.equal(
      (await signIn('b@example.com', 401, behindRender(visitor, '203.0.113.2')))
        .status,
      401
    );
    assert.equal(
      (await signIn('c@example.com', 200, behindRender(visitor, '203.0.113.3')))
        .status,
      429
    );
    assert.equal(
      (await signIn('c@example.com', 200, behindRender(visitor))).status,
      429
    );

    // Another visitor, through the same proxies, isn't affected
    assert.equal(
      (await signIn('c@example.com', 200, behindRender('198.51.100.8'))).status,
      200
    );
  });

  it('counts IPv6 visitors by their /56 network', async () => {
    const signIn = visitorSignInApp({ limit: 1 }, 1);
    assert.equal(
      (await signIn('a@example.com', 401, '2001:db8:0:1::1')).status,
      401
    );
    // Same /56, other address
    assert.equal(
      (await signIn('a@example.com', 200, '2001:db8:0:ff::2')).status,
      429
    );
    // Another /56
    assert.equal(
      (await signIn('a@example.com', 200, '2001:db8:0:100::1')).status,
      200
    );
  });
});

// A profile update for the user named in the request, which marks a wrong
// current password as updateUserProfile does
function profileApp(options) {
  const app = express();
  app.use(express.json());
  app.put(
    '/profile',
    (req, res, next) => {
      req.user = { _id: req.body.user };
      next();
    },
    createCurrentPasswordLimiter(options),
    (req, res) => {
      if (req.body.wrong) res.locals.wrongPassword = true;
      res.status(req.body.answer).json({});
    }
  );
  app.use(errorHandler);
  return async (user, { wrong = false, answer = 200 } = {}) => {
    const res = await request(app)
      .put('/profile')
      .send({ user, wrong, answer });
    return { status: res.status, message: res.body.message };
  };
}

describe('current password limiter', () => {
  it("stops checking an account's current password after too many wrong ones", async () => {
    const update = profileApp({ limit: 2 });
    for (let i = 0; i < 2; i++) {
      assert.equal((await update('u1', { wrong: true, answer: 400 })).status, 400);
    }

    const blocked = await update('u1');
    assert.equal(blocked.status, 429);
    assert.match(blocked.message, /Too many wrong passwords.*15 minutes/);
    // Each account has its own count
    assert.equal((await update('u2')).status, 200);
  });

  it('only counts a wrong current password', async () => {
    const update = profileApp({ limit: 1 });
    for (const answer of [200, 400, 401, 500]) {
      assert.equal((await update('u1', { answer })).status, answer);
    }
    assert.equal((await update('u1', { wrong: true, answer: 400 })).status, 400);
    assert.equal((await update('u1')).status, 429);
  });
});
