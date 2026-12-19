import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import User from '../models/userModel.js';
import { formatReport, lowercaseEmails, main, run } from '../scripts/lowercaseEmails.js';

// Users as they could be stored before emails were lowercased. Written
// straight to the collection, past the model's lowercasing.
async function insertRaw(...emails) {
  const { insertedIds } = await User.collection.insertMany(
    emails.map((email, i) => ({ name: `User ${i}`, email, password: 'hash', isAdmin: false }))
  );
  return Object.values(insertedIds);
}

async function storedEmails() {
  const users = await User.collection.find({}).sort({ name: 1 }).toArray();
  return users.map((u) => u.email);
}

describe('lowercaseEmails migration', () => {
  let memoryServer;

  before(async () => {
    memoryServer = await MongoMemoryServer.create();
    process.env.MONGO_URI = memoryServer.getUri();
    await mongoose.connect(process.env.MONGO_URI);
    await User.init();
  });

  after(async () => {
    await mongoose.disconnect();
    await memoryServer.stop();
  });

  beforeEach(async () => {
    await User.collection.deleteMany({});
  });

  it('lowercases and trims emails, leaving ones already stored that way', async () => {
    const [jane] = await insertRaw(' Jane.Doe@Example.COM ', 'sam@example.com');

    const result = await lowercaseEmails();

    assert.deepEqual(await storedEmails(), ['jane.doe@example.com', 'sam@example.com']);
    assert.equal(result.checked, 2);
    assert.deepEqual(result.updated, [
      { _id: String(jane), from: ' Jane.Doe@Example.COM ', to: 'jane.doe@example.com' },
    ]);
    assert.deepEqual(result.conflicts, []);
  });

  it('changes nothing in a dry run, but reports what it would do', async () => {
    await insertRaw('Jane@Example.com');

    const result = await lowercaseEmails({ dryRun: true });

    assert.deepEqual(await storedEmails(), ['Jane@Example.com']);
    assert.equal(result.updated.length, 1);
    assert.match(formatReport(result, { dryRun: true }), /Would update 1:/);
  });

  it('reports accounts that differ only by case and leaves them unchanged', async () => {
    const [upper, lower] = await insertRaw('Alex@Example.com', 'alex@example.com', 'Kim@Example.com');

    const result = await lowercaseEmails();

    assert.deepEqual(await storedEmails(), [
      'Alex@Example.com',
      'alex@example.com',
      'kim@example.com',
    ]);
    assert.deepEqual(result.conflicts, [
      {
        email: 'alex@example.com',
        accounts: [
          { _id: String(upper), email: 'Alex@Example.com' },
          { _id: String(lower), email: 'alex@example.com' },
        ],
      },
    ]);
    const report = formatReport(result);
    assert.match(report, /1 email\(s\) used by more than one account, left unchanged:/);
    assert.match(report, /alex@example\.com: .*Alex@Example\.com/);
  });

  it('skips and reports an account with no usable email', async () => {
    const [broken] = await insertRaw(42);

    const result = await lowercaseEmails();

    assert.deepEqual(result.invalid, [{ _id: String(broken), email: 42 }]);
    assert.match(formatReport(result), /1 account\(s\) with no usable email/);
  });

  // Last: run() disconnects when it finishes
  it('runs from the command line, exiting 1 when there are conflicts', async (t) => {
    await insertRaw('Alex@Example.com', 'alex@example.com', 'Jane@Example.com');
    const log = t.mock.method(console, 'log', () => {});

    const code = await run(['--dry-run']);

    assert.equal(code, 1);
    assert.match(log.mock.calls[0].arguments[0], /Checked 3 users\.\nWould update 1:/);
    // A dry run: nothing was changed
    await mongoose.connect(process.env.MONGO_URI);
    assert.ok((await storedEmails()).includes('Jane@Example.com'));
  });

  it('exits 0 when every email could be stored', async (t) => {
    await insertRaw('Jane@Example.com');
    t.mock.method(console, 'log', () => {});

    const code = await run([]);

    assert.equal(code, 0);
    await mongoose.connect(process.env.MONGO_URI);
    assert.deepEqual(await storedEmails(), ['jane@example.com']);
  });

  it('exits with the code the run returns', async (t) => {
    await insertRaw('Jane@Example.com');
    t.mock.method(console, 'log', () => {});
    const exit = t.mock.fn();

    await main([], exit);

    assert.deepEqual(exit.mock.calls[0].arguments, [0]);
    await mongoose.connect(process.env.MONGO_URI);
  });

  it('prints the error and exits 1 when it cannot run', async (t) => {
    const error = t.mock.method(console, 'error', () => {});
    const exit = t.mock.fn();
    const uri = process.env.MONGO_URI;
    await mongoose.disconnect();
    process.env.MONGO_URI = 'not-a-mongodb-uri';

    try {
      await main([], exit);
    } finally {
      process.env.MONGO_URI = uri;
      await mongoose.connect(uri);
    }

    assert.deepEqual(exit.mock.calls[0].arguments, [1]);
    assert.equal(error.mock.calls.length, 1);
  });
});
