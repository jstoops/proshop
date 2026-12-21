// The limit on order requests, on an app of its own, so that the other order
// tests don't count towards it.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import request from 'supertest';

const { createOrderLimiter } = await import('../middleware/orderLimiter.js');
const { errorHandler } = await import('../middleware/errorMiddleware.js');

// What protect() would give the limiter: the user from the request
function shop(limiter) {
  const app = express();
  app.use((req, res, next) => {
    req.user = { _id: req.get('x-user') };
    next();
  });
  app.get('/', limiter, (req, res) => res.sendStatus(204));
  app.use(errorHandler);
  return app;
}
const as = (app, user) => request(app).get('/').set('x-user', user);

describe('order limit', () => {
  it('refuses a user past the limit, but not other users', async () => {
    const app = shop(createOrderLimiter({ limit: 2, windowMs: 60 * 1000 }));

    assert.equal((await as(app, 'a')).status, 204);
    assert.equal((await as(app, 'a')).status, 204);
    const refused = await as(app, 'a');

    assert.equal(refused.status, 429);
    assert.equal(refused.body.message, 'Too many requests. Please try again in 1 minute');
    assert.equal((await as(app, 'b')).status, 204);
  });

  it('allows 300 requests in 15 minutes by default', async () => {
    const app = shop(createOrderLimiter());

    for (let i = 0; i < 300; i += 1) {
      assert.equal((await as(app, 'a')).status, 204);
    }
    const refused = await as(app, 'a');
    assert.equal(refused.status, 429);
    assert.match(refused.body.message, /in 15 minutes$/);
  });
});
