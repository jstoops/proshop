import http from 'node:http';
import { randomUUID } from 'node:crypto';

/**
 * A stand-in for the PayPal REST API, just enough for a purchase:
 *
 * - The browser's PayPal button (see paypalSdkStub.js) creates an order
 *   (POST /v2/checkout/orders) and captures it (POST .../:id/capture), as the
 *   real SDK does after the shopper approves the payment.
 * - The backend gets a token (POST /v1/oauth2/token) and looks the order up
 *   (GET /v2/checkout/orders/:id) to check it was paid in full, in USD.
 *
 * Orders are kept in memory. `orders` is exposed so tests can inspect them.
 */
export async function startFakePayPal(port = 0) {
  const orders = new Map();

  const server = http.createServer(async (req, res) => {
    // The browser calls this from the shop's origin
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    if (req.method === 'OPTIONS') {
      res.writeHead(204).end();
      return;
    }

    const send = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };

    let raw = '';
    for await (const chunk of req) raw += chunk;
    const path = new URL(req.url, 'http://localhost').pathname;

    if (req.method === 'POST' && path === '/v1/oauth2/token') {
      return send(200, { access_token: 'fake-access-token', token_type: 'Bearer' });
    }

    if (req.method === 'POST' && path === '/v2/checkout/orders') {
      const { purchase_units } = JSON.parse(raw || '{}');
      const id = `FAKE-${randomUUID()}`;
      orders.set(id, { id, status: 'CREATED', purchase_units });
      return send(201, { id, status: 'CREATED' });
    }

    const match = path.match(/^\/v2\/checkout\/orders\/([^/]+)(\/capture)?$/);
    const order = match && orders.get(match[1]);
    if (match && !order) {
      return send(404, { name: 'RESOURCE_NOT_FOUND' });
    }
    if (order && req.method === 'POST' && match[2]) {
      order.status = 'COMPLETED';
      return send(201, {
        ...order,
        update_time: new Date().toISOString(),
        payer: { email_address: 'buyer@example.com' },
      });
    }
    if (order && req.method === 'GET' && !match[2]) {
      return send(200, order);
    }

    send(404, { name: 'NOT_FOUND' });
  });

  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;

  return {
    url,
    orders,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
