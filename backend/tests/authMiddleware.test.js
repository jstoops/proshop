import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { admin, protect } from '../middleware/authMiddleware.js';
import User from '../models/userModel.js';

process.env.JWT_SECRET = 'auth-middleware-secret';

function mockRes() {
  return {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
  };
}

describe('admin', () => {
  it('continues for an admin user', () => {
    let called = false;
    admin({ user: { isAdmin: true } }, mockRes(), () => {
      called = true;
    });
    assert.equal(called, true);
  });

  it('rejects signed-in users who are not admins', () => {
    const res = mockRes();
    assert.throws(
      () => admin({ user: { isAdmin: false } }, res, () => {}),
      /Not authorized as an admin/
    );
    assert.equal(res.statusCode, 401);
  });

  it('rejects requests with no user', () => {
    const res = mockRes();
    assert.throws(() => admin({}, res, () => {}), /Not authorized as an admin/);
    assert.equal(res.statusCode, 401);
  });
});

describe('protect', () => {
  it('loads the user from a valid jwt cookie and strips the password', async (t) => {
    const user = { _id: '507f1f77bcf86cd799439011', name: 'Jane', isAdmin: false };
    t.mock.method(User, 'findById', (id) => {
      assert.equal(id, user._id);
      return {
        select(projection) {
          assert.equal(projection, '-password');
          return Promise.resolve(user);
        },
      };
    });

    const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET);
    const req = { cookies: { jwt: token } };
    let called = false;

    await protect(req, mockRes(), () => {
      called = true;
    });

    assert.equal(called, true);
    assert.equal(req.user, user);
  });

  it('rejects a missing token', async () => {
    const res = mockRes();
    const calls = [];

    await protect({ cookies: {} }, res, (err) => calls.push(err));

    assert.equal(res.statusCode, 401);
    assert.equal(calls[0].message, 'Not authorized, no token');
  });

  it('rejects a token that cannot be verified', async (t) => {
    t.mock.method(console, 'error', () => {});
    const res = mockRes();
    const calls = [];

    await protect({ cookies: { jwt: 'not-a-token' } }, res, (err) => calls.push(err));

    assert.equal(res.statusCode, 401);
    assert.equal(calls[0].message, 'Not authorized, token failed');
  });

  it('rejects a valid token whose user has been deleted', async (t) => {
    t.mock.method(User, 'findById', () => ({
      select: () => Promise.resolve(null),
    }));

    const token = jwt.sign({ userId: '507f1f77bcf86cd799439011' }, process.env.JWT_SECRET);
    const req = { cookies: { jwt: token } };
    const res = mockRes();
    const calls = [];

    await protect(req, res, (err) => calls.push(err));

    assert.equal(res.statusCode, 401);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].message, 'Not authorized, user not found');
  });

  describe('sessions', () => {
    const userId = '507f1f77bcf86cd799439011';
    async function check(t, user, claims) {
      t.mock.method(User, 'findById', () => ({
        select: () => Promise.resolve({ _id: userId, isAdmin: false, ...user }),
      }));
      const token = jwt.sign({ userId, ...claims }, process.env.JWT_SECRET);
      const res = mockRes();
      const calls = [];
      await protect({ cookies: { jwt: token } }, res, (err) => calls.push(err));
      return { status: res.statusCode, error: calls[0]?.message };
    }

    it('accepts a token from the current session', async (t) => {
      assert.deepEqual(await check(t, { sessionVersion: 2 }, { session: 2 }), {
        status: 200,
        error: undefined,
      });
    });

    it('rejects a token from a session that has ended', async (t) => {
      for (const session of [0, 1, undefined]) {
        assert.deepEqual(await check(t, { sessionVersion: 2 }, { session }), {
          status: 401,
          error: 'Not authorized, session ended',
        });
        t.mock.restoreAll();
      }
    });

    it('accepts a token from before sessions were counted', async (t) => {
      assert.equal((await check(t, {}, {})).status, 200);
      t.mock.restoreAll();
      assert.equal((await check(t, { sessionVersion: 0 }, {})).status, 200);
    });
  });

  it('does not report a downstream failure as a bad token', async (t) => {
    t.mock.method(User, 'findById', () => ({
      select: () => Promise.resolve({ _id: 'user-1', isAdmin: false }),
    }));

    const token = jwt.sign({ userId: '507f1f77bcf86cd799439011' }, process.env.JWT_SECRET);
    const req = { cookies: { jwt: token } };
    const res = mockRes();
    const calls = [];
    let first = true;

    await protect(req, res, (err) => {
      calls.push(err);
      if (first) {
        first = false;
        throw new Error('downstream failure');
      }
    });

    assert.equal(res.statusCode, 200);
    assert.equal(calls[0], undefined);
    assert.equal(calls[1].message, 'downstream failure');
  });
});
