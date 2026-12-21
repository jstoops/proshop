import mongoose from 'mongoose';
import { qaSettings } from './settings.js';
import { removeTestData } from './testData.js';

const HOUR = 60 * 60 * 1000;

const count = ({ users, products, orders, images }) =>
  `${users} accounts, ${products} products, ${orders} orders, ${images} images`;

async function withDatabase(mongoUri, work) {
  // Only the shop itself creates collections and indexes
  await mongoose.connect(mongoUri, { autoIndex: false, autoCreate: false });
  try {
    return await work();
  } finally {
    await mongoose.disconnect();
  }
}

export default async function globalSetup() {
  const { mongoUri, target } = qaSettings(process.env);
  const runId = process.env.QA_RUN_ID;
  console.log(`Testing against ${target} (run ${runId})`);

  // A run that was killed couldn't clean up. An hour leaves alone a run that
  // someone else has in progress
  const left = await withDatabase(mongoUri, () =>
    removeTestData({ createdBefore: new Date(Date.now() - HOUR) })
  );
  if (left.users > 0) console.log(`Removed from an earlier run: ${count(left)}`);

  // Playwright runs this at the end, also when tests have failed
  return async () => {
    try {
      const removed = await withDatabase(mongoUri, () => removeTestData({ runId }));
      console.log(`Cleaned up: removed ${count(removed)}`);
    } catch (err) {
      console.error(
        `Could not clean up run ${runId}: its accounts, products, orders and images are still in ${target}. The next run removes them once they are an hour old.`
      );
      throw err;
    }
  };
}
