// The limit on order requests, on an app of its own, so that the other order
// tests don't count towards it.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import request from 'supertest';

const { createOrderLimiter } = await import('../middleware/orderLimiter.js');
const { errorHandler } = await import('../middleware/errorMiddleware.js');

function shop(limiter) {
  const app = express();
  // Each test request names its address, as a proxy would
  app.set('trust proxy', 1);
  app.get('/', limiter, (req, res) => res.sendStatus(204));
  app.use(errorHandler);
  return app;
}
const from = (app, address) =>
  request(app).get('/').set('X-Forwarded-For', address);

describe('order limit', () => {
  it('refuses an address past the limit, but not other addresses', async () => {
    const app = shop(createOrderLimiter({ limit: 2, windowMs: 60 * 1000 }));

    assert.equal((await from(app, '203.0.113.1')).status, 204);
    assert.equal((await from(app, '203.0.113.1')).status, 204);
    const refused = await from(app, '203.0.113.1');

    assert.equal(refused.status, 429);
    assert.equal(refused.body.message, 'Too many requests. Please try again in 1 minute');
    assert.equal((await from(app, '203.0.113.2')).status, 204);
  });

  it('allows 600 requests in 15 minutes by default', async () => {
    const app = shop(createOrderLimiter());

    for (let i = 0; i < 600; i += 1) {
      assert.equal((await from(app, '203.0.113.1')).status, 204);
    }
    const refused = await from(app, '203.0.113.1');
    assert.equal(refused.status, 429);
    assert.match(refused.body.message, /in 15 minutes$/);
  });
});
