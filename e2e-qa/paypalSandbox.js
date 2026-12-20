// PayPal's own test card number, accepted only by the sandbox
const TEST_CARD = {
  number: '4111111111111111',
  expiry: '2030-01',
  security_code: '123',
  name: 'QA Test',
};

/**
 * Makes payments in the PayPal sandbox without PayPal's popup, which needs a
 * person to sign in: orders are paid with a test card through the REST API.
 * They are real sandbox orders, so the shop's server verifies them with PayPal
 * just as it does a shopper's.
 *
 * @param {{ url: string, clientId: string, secret: string }} settings
 */
export function paypalSandbox({ url, clientId, secret }) {
  let token;

  async function call(path, { body, ...options } = {}) {
    const response = await fetch(url + path, {
      method: body ? 'POST' : 'GET',
      body,
      signal: AbortSignal.timeout(30_000),
      ...options,
    });
    const data = await response.json();
    if (!response.ok) {
      const reason = data.details?.[0]?.description ?? data.message ?? data.error;
      throw new Error(`PayPal sandbox answered ${response.status} to ${path}: ${reason}`);
    }
    return data;
  }

  async function authorized(path, body) {
    token ??= call('/v1/oauth2/token', {
      body: new URLSearchParams({ grant_type: 'client_credentials' }),
      headers: {
        Authorization: `Basic ${Buffer.from(`${clientId}:${secret}`).toString('base64')}`,
      },
    });
    const { access_token } = await token;
    return call(path, {
      body: body && JSON.stringify(body),
      headers: {
        Authorization: `Bearer ${access_token}`,
        'Content-Type': 'application/json',
        'PayPal-Request-Id': crypto.randomUUID(),
      },
    });
  }

  // For the shop's order `orderId`, as the order page creates them
  const usd = (value, orderId) => [
    { custom_id: orderId, amount: { currency_code: 'USD', value } },
  ];

  return {
    /** Creates an order and pays it in full. */
    async pay(purchase_units) {
      const order = await authorized('/v2/checkout/orders', {
        intent: 'CAPTURE',
        purchase_units,
        payment_source: { card: TEST_CARD },
      });
      if (order.status !== 'COMPLETED') {
        throw new Error(`The PayPal sandbox left the payment ${order.status}`);
      }
      return order;
    },
    payUsd(value, orderId) {
      return this.pay(usd(value, orderId));
    },
    /** Creates an order that nobody has paid. */
    createUnpaid(value, orderId) {
      return authorized('/v2/checkout/orders', {
        intent: 'CAPTURE',
        purchase_units: usd(value, orderId),
      });
    },
    getOrder(id) {
      return authorized(`/v2/checkout/orders/${id}`);
    },
  };
}
