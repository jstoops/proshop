import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { errorHandler, notFound } from '../middleware/errorMiddleware.js';

const originalEnv = process.env.NODE_ENV;

function mockRes() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
    },
  };
}

describe('error middleware', () => {
  afterEach(() => {
    process.env.NODE_ENV = originalEnv;
  });

  it('turns an unknown url into a 404 error', () => {
    const res = mockRes();
    let forwarded;

    notFound({ originalUrl: '/missing' }, res, (error) => {
      forwarded = error;
    });

    assert.equal(res.statusCode, 404);
    assert.equal(forwarded.message, 'Not Found - /missing');
  });

  it('uses 500 when a handler left the status at the default 200', () => {
    process.env.NODE_ENV = 'development';
    const res = mockRes();
    const error = new Error('explode');

    errorHandler(error, {}, res, () => {});

    assert.equal(res.statusCode, 500);
    assert.equal(res.body.message, 'explode');
    assert.equal(res.body.stack, error.stack);
  });

  it('keeps an explicit error status', () => {
    process.env.NODE_ENV = 'development';
    const res = mockRes();
    res.status(400);

    errorHandler(new Error('bad input'), {}, res, () => {});

    assert.equal(res.statusCode, 400);
    assert.equal(res.body.message, 'bad input');
  });

  it('hides the stack trace in production', () => {
    process.env.NODE_ENV = 'production';
    const res = mockRes();
    res.status(404);

    errorHandler(new Error('missing'), {}, res, () => {});

    assert.equal(res.statusCode, 404);
    assert.equal(res.body.stack, null);
  });
  it('answers 400 when a model rejects the data', () => {
    const res = mockRes();
    const err = new Error('Order validation failed: shippingAddress.city: Path `city` is required.');
    err.name = 'ValidationError';

    errorHandler(err, {}, res, () => {});

    assert.equal(res.statusCode, 400);
    assert.match(res.body.message, /city/);
  });

  it("gives each field's own message for a validation error", () => {
    const res = mockRes();
    const err = new Error(
      `User validation failed: name: Name must be at most 50 characters, email: ${'x'.repeat(300)}`
    );
    err.name = 'ValidationError';
    err.errors = {
      name: { message: 'Name must be at most 50 characters' },
      email: { message: 'Email must be at most 254 characters' },
    };

    errorHandler(err, {}, res, () => {});

    assert.equal(res.statusCode, 400);
    assert.equal(
      res.body.message,
      'Name must be at most 50 characters. Email must be at most 254 characters'
    );
  });

  // Shaped like the MongoServerError mongoose passes through from save()
  function duplicateKeyError(keyPattern, keyValue) {
    const err = new Error(
      `E11000 duplicate key error collection: proshop.users index: email_1 dup key: ${JSON.stringify(keyValue)}`
    );
    err.name = 'MongoServerError';
    err.code = 11000;
    err.keyPattern = keyPattern;
    err.keyValue = keyValue;
    return err;
  }

  it('answers 400 "Email already in use" for a duplicate email', () => {
    const res = mockRes();

    errorHandler(
      duplicateKeyError({ email: 1 }, { email: 'taken@example.com' }),
      {},
      res,
      () => {}
    );

    assert.equal(res.statusCode, 400);
    assert.equal(res.body.message, 'Email already in use');
  });

  it('answers 400 for other duplicate values without the raw database message', () => {
    const res = mockRes();

    errorHandler(duplicateKeyError({ sku: 1 }, { sku: 'ABC' }), {}, res, () => {});

    assert.equal(res.statusCode, 400);
    assert.equal(res.body.message, 'A record with that value already exists');
    assert.doesNotMatch(res.body.message, /E11000|ABC/);
  });

  it('handles a duplicate key error without keyPattern', () => {
    const res = mockRes();
    const err = duplicateKeyError(undefined, undefined);

    errorHandler(err, {}, res, () => {});

    assert.equal(res.statusCode, 400);
    assert.equal(res.body.message, 'A record with that value already exists');
  });

  it('keeps an explicit status even for a validation error', () => {
    const res = mockRes();
    res.statusCode = 404;
    const err = new Error('not found');
    err.name = 'ValidationError';

    errorHandler(err, {}, res, () => {});

    assert.equal(res.statusCode, 404);
  });
});
