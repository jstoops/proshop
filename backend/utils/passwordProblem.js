import { readFileSync } from 'node:fs';

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 64;
// bcrypt ignores anything after this many bytes
const MAX_PASSWORD_BYTES = 72;

// Common passwords long enough to pass the length rule (see
// data/commonPasswords.LICENSE for where they're from), lowercased
const commonPasswords = new Set(
  readFileSync(new URL('../data/commonPasswords.txt', import.meta.url), 'utf8')
    .split(/\r?\n/)
    .filter(Boolean)
);

/**
 * Checks a new password against the shop's rules, which follow NIST SP
 * 800-63B: 8 to 64 characters, any characters at all (no rules about mixing
 * kinds), and not a common password or the account's email.
 *
 * Only for passwords being set. Signing in doesn't check them, so accounts
 * from before the rules keep working.
 *
 * @param {unknown} password
 * @param {{ email?: string }} [account]
 * @returns {string | null} What's wrong with it, or null if it's fine
 */
export default function passwordProblem(password, { email } = {}) {
  if (typeof password !== 'string' || password === '') {
    return 'Please enter a password';
  }
  // Characters as people count them, so an emoji is one
  const length = [...password].length;
  if (length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters`;
  }
  if (length > MAX_PASSWORD_LENGTH) {
    return `Password must be at most ${MAX_PASSWORD_LENGTH} characters`;
  }
  if (Buffer.byteLength(password) > MAX_PASSWORD_BYTES) {
    return 'Password is too long: use fewer accented letters or symbols';
  }
  const lower = password.toLowerCase();
  if (commonPasswords.has(lower)) {
    return 'This password is too common. Please choose another';
  }
  if (email && lower === email.toLowerCase()) {
    return "Password can't be your email address";
  }
  return null;
}
