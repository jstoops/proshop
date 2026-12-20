import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import express from 'express';
import request from 'supertest';
import { createLoginLimiter } from '../middleware/loginLimiter.js';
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
