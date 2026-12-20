// TEMPORARY: remove with backend/middleware/logClientAddress.js
import { describe, it, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import request from 'supertest';
import logClientAddress from '../middleware/logClientAddress.js';

function app() {
  const a = express();
  a.post('/auth', logClientAddress, (req, res) => res.sendStatus(204));
  return a;
}

describe('logClientAddress', () => {
  let env;
  beforeEach(() => {
    env = process.env.NODE_ENV;
    mock.method(console, 'log', () => {});
  });
  afterEach(() => {
    process.env.NODE_ENV = env;
    mock.restoreAll();
  });

  it('logs the address headers on one line in production', async () => {
    process.env.NODE_ENV = 'production';
    const res = await request(app())
      .post('/auth')
      .set('X-Forwarded-For', '203.0.113.7, "} fake')
      .set('True-Client-IP', '198.51.100.1');
    assert.equal(res.status, 204);
    assert.equal(console.log.mock.callCount(), 1);
    const line = console.log.mock.calls[0].arguments[0];
    assert.ok(!line.includes('\n'));
    const seen = JSON.parse(line.replace('[client-address] ', ''));
    assert.equal(seen['x-forwarded-for'], '203.0.113.7, "} fake');
    assert.equal(seen['true-client-ip'], '198.51.100.1');
    assert.ok(seen.socket);
    assert.ok(!('x-real-ip' in seen));
  });

  it('limits the length of a header', async () => {
    process.env.NODE_ENV = 'production';
    await request(app()).post('/auth').set('X-Real-IP', 'a'.repeat(2000));
    const line = console.log.mock.calls[0].arguments[0];
    assert.equal(JSON.parse(line.slice(17))['x-real-ip'].length, 500);
  });

  it('logs nothing outside production', async () => {
    process.env.NODE_ENV = 'development';
    const res = await request(app()).post('/auth').set('X-Forwarded-For', '1.2.3.4');
    assert.equal(res.status, 204);
    assert.equal(console.log.mock.callCount(), 0);
  });
});
