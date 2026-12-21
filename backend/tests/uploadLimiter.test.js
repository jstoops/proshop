// The limit on uploads, on an app of its own, so that the other upload tests
// don't count towards it.
import { after, before, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { images } from './helpers/images.js';

process.env.JWT_SECRET = 'upload-limiter-secret';

const { default: uploadRoutes, createUploadLimiter } = await import(
  '../routes/uploadRoutes.js'
);
const { errorHandler } = await import('../middleware/errorMiddleware.js');
const { default: User } = await import('../models/userModel.js');

const ADMIN_ID = '507f1f77bcf86cd799439011';
const cookie = `jwt=${jwt.sign({ userId: ADMIN_ID }, process.env.JWT_SECRET)}`;

function shop(limit) {
  const saved = [];
  const app = express();
  // What cookie-parser would give protect(), without serving a real site
  app.use((req, res, next) => {
    const [, token] = /(?:^|; )jwt=([^;]+)/.exec(req.get('cookie') ?? '') ?? [];
    req.cookies = token ? { jwt: token } : {};
    next();
  });
  app.use(
    '/api/upload',
    uploadRoutes(
      { save: async (image) => saved.push(image.name) },
      { limiter: createUploadLimiter({ limit, windowMs: 60 * 1000 }) }
    )
  );
  app.use(errorHandler);
  return { app, saved };
}

describe('upload limit', () => {
  before(() => {
    mock.method(User, 'findById', () => ({
      select: () => Promise.resolve({ _id: ADMIN_ID, isAdmin: true }),
    }));
  });
  after(() => mock.restoreAll());

  it('refuses uploads from an address past the limit, before reading them', async () => {
    const { app, saved } = shop(2);
    const send = () =>
      request(app).post('/api/upload').set('Cookie', cookie).attach('image', images.png, 'a.png');

    assert.equal((await send()).status, 200);
    assert.equal((await send()).status, 200);
    const refused = await send();

    assert.equal(refused.status, 429);
    assert.equal(refused.body.message, 'Too many uploads. Please try again in 1 minute');
    assert.equal(saved.length, 2);
  });

  it('counts requests that are not signed in too', async () => {
    const { app } = shop(1);

    assert.equal((await request(app).post('/api/upload')).status, 401);
    assert.equal((await request(app).post('/api/upload')).status, 429);
  });

  it('allows 30 uploads in 15 minutes by default', async () => {
    const app = express();
    app.post('/', createUploadLimiter(), (req, res) => res.sendStatus(204));
    app.use(errorHandler);

    for (let i = 0; i < 30; i += 1) {
      assert.equal((await request(app).post('/')).status, 204);
    }
    const refused = await request(app).post('/');
    assert.equal(refused.status, 429);
    assert.match(refused.body.message, /in 15 minutes$/);
  });
});
