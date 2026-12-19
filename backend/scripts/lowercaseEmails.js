// One-off migration: stores every user's email trimmed and lowercased, as the
// User model now does for new and updated accounts. Run it once after
// deploying that change, first with --dry-run to see what it would do:
//
//   node backend/scripts/lowercaseEmails.js --dry-run
//   node backend/scripts/lowercaseEmails.js
//
// Accounts whose emails differ only by case or spaces (Jane@x.com and
// jane@x.com) can't both keep the same email. They are reported and left
// unchanged, for someone to decide which to keep; the script then exits with
// code 1. Until they are resolved, signing in finds only the account whose
// email is already lowercase.
import { pathToFileURL } from 'url';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import User from '../models/userModel.js';
import normalizeEmail from '../utils/normalizeEmail.js';

/**
 * @param {{ dryRun?: boolean }} [options]
 * @returns {Promise<{
 *   checked: number,
 *   updated: { _id: string, from: string, to: string }[],
 *   conflicts: { email: string, accounts: { _id: string, email: string }[] }[],
 *   invalid: { _id: string, email: unknown }[],
 * }>}
 */
export async function lowercaseEmails({ dryRun = false } = {}) {
  // Read the stored values as they are, without the model's lowercasing
  const users = await User.collection
    .find({}, { projection: { email: 1 } })
    .toArray();

  const groups = new Map();
  const invalid = [];
  for (const user of users) {
    const email = normalizeEmail(user.email);
    if (!email) {
      invalid.push({ _id: String(user._id), email: user.email });
      continue;
    }
    if (!groups.has(email)) groups.set(email, []);
    groups.get(email).push(user);
  }

  const updated = [];
  const conflicts = [];
  for (const [email, accounts] of groups) {
    if (accounts.length > 1) {
      conflicts.push({
        email,
        accounts: accounts.map((u) => ({ _id: String(u._id), email: u.email })),
      });
      continue;
    }
    const [user] = accounts;
    if (user.email === email) continue;
    if (!dryRun) {
      await User.collection.updateOne({ _id: user._id }, { $set: { email } });
    }
    updated.push({ _id: String(user._id), from: user.email, to: email });
  }

  return { checked: users.length, updated, conflicts, invalid };
}

export function formatReport({ checked, updated, conflicts, invalid }, { dryRun = false } = {}) {
  const lines = [
    `Checked ${checked} users.`,
    `${dryRun ? 'Would update' : 'Updated'} ${updated.length}:`,
    ...updated.map((u) => `  ${u._id}: "${u.from}" -> "${u.to}"`),
  ];
  if (conflicts.length > 0) {
    lines.push(
      `${conflicts.length} email(s) used by more than one account, left unchanged:`
    );
    for (const c of conflicts) {
      lines.push(`  ${c.email}: ${c.accounts.map((a) => `${a._id} ("${a.email}")`).join(', ')}`);
    }
  }
  if (invalid.length > 0) {
    lines.push(`${invalid.length} account(s) with no usable email, left unchanged:`);
    lines.push(...invalid.map((u) => `  ${u._id}: ${JSON.stringify(u.email)}`));
  }
  return lines.join('\n');
}

/** Runs the migration against MONGO_URI; returns the exit code. */
export async function run(argv = process.argv.slice(2)) {
  dotenv.config();
  const dryRun = argv.includes('--dry-run');
  await mongoose.connect(process.env.MONGO_URI);
  try {
    const result = await lowercaseEmails({ dryRun });
    console.log(formatReport(result, { dryRun }));
    return result.conflicts.length > 0 ? 1 : 0;
  } finally {
    await mongoose.disconnect();
  }
}

/** The command-line entry point: runs, then exits with run()'s code. */
export function main(argv = process.argv.slice(2), exit = process.exit) {
  return run(argv).then(
    (code) => exit(code),
    (err) => {
      console.error(err);
      exit(1);
    }
  );
}

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) main();
