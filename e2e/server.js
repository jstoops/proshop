// Runs the shop for the browser tests: the real backend in production mode,
// serving the built frontend (run `npm run build --prefix frontend` first),
// with an in-memory MongoDB loaded with the seed data and a fake PayPal API.
// Playwright starts this through `webServer` in playwright.config.js.
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { startFakePayPal } from './fakePayPal.js';

const port = Number(process.env.E2E_PORT || 5055);

const mongo = await MongoMemoryServer.create();
const paypal = await startFakePayPal(Number(process.env.E2E_PAYPAL_PORT || 5056));

// Set before the app is imported: backend/utils/paypal.js reads these on load
Object.assign(process.env, {
  NODE_ENV: 'production',
  // Visitors connect directly
  PROXY_HOPS: '0',
  MONGO_URI: mongo.getUri(),
  JWT_SECRET: 'e2e-secret-of-at-least-32-bytes-long',
  PAYPAL_CLIENT_ID: 'e2e-client-id',
  PAYPAL_APP_SECRET: 'e2e-secret',
  PAYPAL_API_URL: paypal.url,
  PAGINATION_LIMIT: '8',
});

const { default: app } = await import('../backend/app.js');
const { default: User } = await import('../backend/models/userModel.js');
const { default: Product } = await import('../backend/models/productModel.js');
const { withRandomPasswords } = await import('../backend/data/users.js');
const { default: products } = await import('../backend/data/products.js');

await mongoose.connect(process.env.MONGO_URI);
await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
// The browser test registers its own shopper, so nobody signs in to these
const [admin] = await User.insertMany(withRandomPasswords().users);
await Product.insertMany(products.map((p) => ({ ...p, user: admin._id })));

const server = app.listen(port, () => {
  console.log(`E2E shop on http://localhost:${port}, fake PayPal on ${paypal.url}`);
});

async function shutdown() {
  server.close();
  await paypal.close();
  await mongoose.disconnect();
  await mongo.stop();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
