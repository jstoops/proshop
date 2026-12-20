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

  describe('in production', () => {
    function handle(err, status) {
      process.env.NODE_ENV = 'production';
      const res = mockRes();
      if (status) res.status(status);
      errorHandler(err, {}, res, () => {});
      return res;
    }

    it("logs an unplanned error and doesn't send its message", (t) => {
      const logged = t.mock.method(console, 'error', () => {});
      const err = new Error(
        "Cast to ObjectId failed for value \"x\" (type string) at path \"_id\" for model \"Order\""
      );

      const res = handle(err);

      assert.equal(res.statusCode, 500);
      assert.equal(
        res.body.message,
        'Something went wrong on our side. Please try again'
      );
      assert.equal(res.body.stack, null);
      assert.equal(logged.mock.callCount(), 1);
      assert.equal(logged.mock.calls[0].arguments[0], err);
    });

    it('keeps the message of an error a handler answered on purpose', (t) => {
      const logged = t.mock.method(console, 'error', () => {});

      const payment = handle(new Error('Could not verify payment with PayPal'), 502);
      assert.equal(payment.statusCode, 502);
      assert.equal(payment.body.message, 'Could not verify payment with PayPal');

      const missing = handle(new Error('Order not found'), 404);
      assert.equal(missing.body.message, 'Order not found');
      assert.equal(logged.mock.callCount(), 0);
    });

    it('still explains data the models rejected', (t) => {
      t.mock.method(console, 'error', () => {});
      const err = new Error('User validation failed');
      err.name = 'ValidationError';
      err.errors = { name: { message: 'Name must be at most 50 characters' } };

      const res = handle(err);

      assert.equal(res.statusCode, 400);
      assert.equal(res.body.message, 'Name must be at most 50 characters');
    });
  });

  it("answers with the status Express's own middleware gave an error", () => {
    for (const env of ['development', 'production']) {
      process.env.NODE_ENV = env;
      for (const [status, message] of [
        [400, 'Unexpected token } in JSON at position 9'],
        [413, 'request entity too large'],
      ]) {
        const res = mockRes();
        const err = Object.assign(new Error(message), { status, expose: true });

        errorHandler(err, {}, res, () => {});

        assert.equal(res.statusCode, status);
        assert.equal(res.body.message, message);
      }
    }
  });

  it('ignores a status that is not a client error', (t) => {
    process.env.NODE_ENV = 'production';
    t.mock.method(console, 'error', () => {});
    const res = mockRes();

    errorHandler(Object.assign(new Error('upstream'), { status: 503 }), {}, res, () => {});

    assert.equal(res.statusCode, 500);
    assert.equal(res.body.message, 'Something went wrong on our side. Please try again');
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
