import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

process.env.PAYPAL_CLIENT_ID = 'client-id';
process.env.PAYPAL_APP_SECRET = 'app-secret';
process.env.PAYPAL_API_URL = 'https://paypal.example';

const { checkIfNewTransaction, findPayPalPayments, verifyPayPalPayment } =
  await import('../utils/paypal.js');

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('verifyPayPalPayment', () => {
  it('exchanges client credentials and reports a completed capture', async (t) => {
    const calls = [];
    t.mock.method(globalThis, 'fetch', async (url, options) => {
      calls.push({ url: String(url), options });
      if (String(url).includes('/v1/oauth2/token')) {
        return jsonResponse({ access_token: 'token-123' });
      }
      return jsonResponse({
        status: 'COMPLETED',
        purchase_units: [
          {
            custom_id: '65f0c0ffee0000000000abcd',
            amount: { value: '67.50', currency_code: 'USD' },
          },
        ],
      });
    });

    const result = await verifyPayPalPayment('TX1');

    assert.deepEqual(result, {
      verified: true,
      value: '67.50',
      currency: 'USD',
      orderId: '65f0c0ffee0000000000abcd',
    });
    assert.equal(calls[0].url, 'https://paypal.example/v1/oauth2/token');
    assert.equal(calls[0].options.method, 'POST');
    assert.equal(calls[0].options.body, 'grant_type=client_credentials');
    assert.equal(
      calls[0].options.headers.Authorization,
      `Basic ${Buffer.from('client-id:app-secret').toString('base64')}`
    );
    assert.equal(
      calls[1].url,
      'https://paypal.example/v2/checkout/orders/TX1'
    );
    assert.equal(calls[1].options.headers.Authorization, 'Bearer token-123');
  });

  it('reports unverified when the PayPal order is not completed', async (t) => {
    t.mock.method(globalThis, 'fetch', async (url) => {
      if (String(url).includes('/v1/oauth2/token')) {
        return jsonResponse({ access_token: 'token-123' });
      }
      return jsonResponse({
        status: 'CREATED',
        purchase_units: [{ amount: { value: '10.00', currency_code: 'USD' } }],
      });
    });

    const result = await verifyPayPalPayment('TX2');
    assert.deepEqual(result, {
      verified: false,
      value: '10.00',
      currency: 'USD',
      orderId: undefined,
    });
  });

  it('reports the currency so the caller can reject non-USD payments', async (t) => {
    t.mock.method(globalThis, 'fetch', async (url) => {
      if (String(url).includes('/v1/oauth2/token')) {
        return jsonResponse({ access_token: 'token-123' });
      }
      return jsonResponse({
        status: 'COMPLETED',
        purchase_units: [{ amount: { value: '56.00', currency_code: 'JPY' } }],
      });
    });

    const result = await verifyPayPalPayment('TX-JPY');
    assert.deepEqual(result, {
      verified: true,
      value: '56.00',
      currency: 'JPY',
      orderId: undefined,
    });
  });

  it('does not crash when PayPal returns no purchase units', async (t) => {
    t.mock.method(globalThis, 'fetch', async (url) => {
      if (String(url).includes('/v1/oauth2/token')) {
        return jsonResponse({ access_token: 'token-123' });
      }
      return jsonResponse({ status: 'COMPLETED' });
    });

    const result = await verifyPayPalPayment('TX-EMPTY');
    assert.equal(result.verified, true);
    assert.equal(result.value, undefined);
    assert.equal(result.currency, undefined);
  });

  it('throws when the access token request fails', async (t) => {
    t.mock.method(globalThis, 'fetch', async () => jsonResponse({}, 401));

    await assert.rejects(
      verifyPayPalPayment('TX3'),
      /Failed to get access token/
    );
  });

  it('throws when the order lookup fails', async (t) => {
    t.mock.method(globalThis, 'fetch', async (url) => {
      if (String(url).includes('/v1/oauth2/token')) {
        return jsonResponse({ access_token: 'token-123' });
      }
      return jsonResponse({}, 404);
    });

    await assert.rejects(verifyPayPalPayment('TX4'), /Failed to verify payment/);
  });
});

describe('findPayPalPayments', () => {
  it('looks up each PayPal order with one token, leaving out those unknown to PayPal', async (t) => {
    const urls = [];
    t.mock.method(globalThis, 'fetch', async (url, { signal }) => {
      urls.push(String(url));
      assert.ok(signal instanceof AbortSignal);
      if (String(url).includes('/v1/oauth2/token')) {
        return jsonResponse({ access_token: 'token-123' });
      }
      if (String(url).endsWith('/GONE')) return jsonResponse({}, 404);
      return jsonResponse({
        status: 'COMPLETED',
        update_time: '2024-01-01T00:00:00Z',
        payer: { email_address: 'buyer@example.com' },
        purchase_units: [
          { custom_id: 'order-1', amount: { value: '10.00', currency_code: 'USD' } },
        ],
      });
    });

    assert.deepEqual(await findPayPalPayments(['GONE', 'TX1']), [
      {
        id: 'TX1',
        verified: true,
        value: '10.00',
        currency: 'USD',
        orderId: 'order-1',
        updateTime: '2024-01-01T00:00:00Z',
        email: 'buyer@example.com',
      },
    ]);
    assert.equal(urls.length, 3);
  });

  it("throws when PayPal can't say, rather than report no payment", async (t) => {
    for (const status of [401, 429, 500]) {
      t.mock.restoreAll();
      t.mock.method(globalThis, 'fetch', async (url) =>
        String(url).includes('/v1/oauth2/token')
          ? jsonResponse({ access_token: 'token-123' })
          : jsonResponse({}, status)
      );
      await assert.rejects(findPayPalPayments(['TX1']), /Failed to look up payment/);
    }
  });
});

describe('checkIfNewTransaction', () => {
  it('is new when no order has used the transaction id', async () => {
    const seen = [];
    const orderModel = {
      async find(query) {
        seen.push(query);
        return [];
      },
    };

    assert.equal(await checkIfNewTransaction(orderModel, 'tx-new'), true);
    assert.deepEqual(seen, [{ 'paymentResult.id': 'tx-new' }]);
  });

  it('is not new when an order already stored the transaction id', async () => {
    const orderModel = {
      async find() {
        return [{ _id: 'order-1' }];
      },
    };

    assert.equal(await checkIfNewTransaction(orderModel, 'tx-old'), false);
  });

  it('lets a failed query surface instead of reporting the id as used', async () => {
    const orderModel = {
      async find() {
        throw new Error('db down');
      },
    };

    await assert.rejects(checkIfNewTransaction(orderModel, 'tx'), /db down/);
  });
});
