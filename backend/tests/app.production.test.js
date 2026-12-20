import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import request from 'supertest';

const buildDir = path.resolve('frontend/build');
const indexPath = path.join(buildDir, 'index.html');
const buildExisted = fs.existsSync(buildDir);

process.env.NODE_ENV = 'production';
process.env.PROXY_HOPS = '0';
process.env.JWT_SECRET = 'production-secret-of-at-least-32-bytes';
process.env.PAYPAL_CLIENT_ID = 'live-client';
process.env.PAYPAL_APP_SECRET = 'live-secret';
process.env.PAYPAL_API_URL = 'https://paypal.test';

fs.mkdirSync(buildDir, { recursive: true });
fs.writeFileSync(indexPath, '<html><body>proshop</body></html>');

const { default: app } = await import('../app.js');

describe('production app', () => {
  after(() => {
    if (!buildExisted) {
      fs.rmSync(buildDir, { recursive: true, force: true });
    } else {
      fs.rmSync(indexPath, { force: true });
    }
  });

  it('serves the PayPal client id', async () => {
    const res = await request(app).get('/api/config/paypal');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { clientId: 'live-client' });
  });

  it('answers 400 for a request body that is not valid JSON', async () => {
    const res = await request(app)
      .post('/api/users/auth')
      .set('Content-Type', 'application/json')
      .send('{"email":"a@example.com"}&{"password":"x"}');

    assert.equal(res.status, 400);
    assert.match(res.body.message, /JSON/);
    assert.equal(res.body.stack, null);
  });

  it('serves the built client for page routes', async () => {
    const root = await request(app).get('/');
    const nested = await request(app).get('/product/123');

    assert.equal(root.status, 200);
    assert.match(root.text, /proshop/);
    assert.equal(nested.status, 200);
    assert.match(nested.text, /proshop/);
  });

  it('sends security headers that still let PayPal work', async () => {
    for (const url of ['/', '/api/config/paypal']) {
      const { headers } = await request(app).get(url);
      const policy = Object.fromEntries(
        headers['content-security-policy'].split(';').map((directive) => {
          const [name, ...sources] = directive.trim().split(' ');
          return [name, sources];
        })
      );

      // Other sites can't show the shop in a frame, and injected scripts
      // don't run
      assert.deepEqual(policy['frame-ancestors'], ["'none'"]);
      assert.equal(headers['x-frame-options'], 'DENY');
      assert.ok(!policy['script-src'].includes("'unsafe-inline'"));
      assert.equal(headers['x-content-type-options'], 'nosniff');
      assert.match(headers['strict-transport-security'], /max-age=\d{8}/);
      assert.equal(headers['x-powered-by'], undefined);

      for (const directive of ['script-src', 'connect-src', 'frame-src']) {
        assert.ok(policy[directive].includes('https://*.paypal.com'), directive);
      }
      // Its payment window reports back to the page that opened it
      assert.equal(headers['cross-origin-opener-policy'], 'same-origin-allow-popups');
    }
  });

  it('still returns JSON for unknown non-GET API routes', async () => {
    const res = await request(app).post('/api/does-not-exist');
    assert.equal(res.status, 404);
    assert.match(res.body.message, /Not Found - \/api\/does-not-exist/);
    assert.equal(res.body.stack, null);
  });
});
