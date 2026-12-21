// The CSRF check, on an app of its own: which requests need the token, and
// which tokens it accepts. With the real routes in api.test.js.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';

process.env.JWT_SECRET = 'csrf-test-secret';

const { default: csrfProtection } = await import('../middleware/csrfProtection.js');
const { csrfTokenFor, isValidCsrfToken } = await import('../utils/csrfToken.js');
const { errorHandler } = await import('../middleware/errorMiddleware.js');

const app = express();
app.use(cookieParser());
app.use(csrfProtection);
app.all(/.*/, (req, res) => res.json({ reached: `${req.method} ${req.path}` }));
app.use(errorHandler);

const SESSION = 'header.payload.signature';
const withSession = (req) => req.set('Cookie', `jwt=${SESSION}`);

describe('csrfProtection', () => {
  it('lets a change through with the session and its token', async () => {
    for (const method of ['post', 'put', 'patch', 'delete']) {
      const res = await withSession(request(app)[method]('/api/products/1')).set(
        'X-CSRF-Token',
        csrfTokenFor(SESSION)
      );
      assert.equal(res.status, 200, method);
    }
  });

  it('refuses a change with the session but without its token', async () => {
    for (const token of [undefined, '', 'guess', csrfTokenFor('another.session.cookie')]) {
      const req = withSession(request(app).put('/api/users/profile'));
      const res = await (token === undefined ? req : req.set('X-CSRF-Token', token));
      assert.equal(res.status, 401, String(token));
      assert.equal(res.body.message, 'Not authorized, please sign in again');
    }
  });

  it('checks uploads too', async () => {
    const res = await withSession(request(app).post('/api/upload')).attach(
      'image',
      Buffer.from('png'),
      'a.png'
    );
    assert.equal(res.status, 401);
  });

  it('needs no token to read, or without a session', async () => {
    assert.equal((await withSession(request(app).get('/api/users/profile'))).status, 200);
    assert.equal((await withSession(request(app).head('/api/products'))).status, 200);
    assert.equal((await request(app).post('/api/orders')).status, 200);
  });

  it('needs no token to sign in, register or sign out', async () => {
    for (const path of ['/api/users/auth', '/api/users', '/api/users/', '/api/users/logout']) {
      const res = await withSession(request(app).post(path));
      assert.equal(res.status, 200, path);
    }
    // Only those: other user routes, and other methods on them, need it
    for (const [method, path] of [
      ['post', '/api/users/auth/extra'],
      ['put', '/api/users/auth'],
      ['delete', '/api/users'],
      ['post', '/api/users/123'],
    ]) {
      const res = await withSession(request(app)[method](path));
      assert.equal(res.status, 401, `${method} ${path}`);
    }
  });
});

describe('csrfToken', () => {
  it('is a signature of the session, with the secret', () => {
    const token = csrfTokenFor(SESSION);
    assert.match(token, /^[\w-]{43}$/);
    assert.equal(csrfTokenFor(SESSION), token);
    assert.notEqual(csrfTokenFor(`${SESSION}x`), token);

    const secret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = 'another-secret';
    try {
      assert.notEqual(csrfTokenFor(SESSION), token);
    } finally {
      process.env.JWT_SECRET = secret;
    }
  });

  it('accepts only the right token for that session', () => {
    assert.equal(isValidCsrfToken(csrfTokenFor(SESSION), SESSION), true);
    assert.equal(isValidCsrfToken(csrfTokenFor(SESSION), 'other'), false);
    assert.equal(isValidCsrfToken(csrfTokenFor(SESSION).slice(1), SESSION), false);
    assert.equal(isValidCsrfToken(['a'], SESSION), false);
    assert.equal(isValidCsrfToken(undefined, SESSION), false);
    assert.equal(isValidCsrfToken(csrfTokenFor(SESSION), undefined), false);
  });
});
