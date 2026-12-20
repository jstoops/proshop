/**
 * The form an email is stored and looked up in: trimmed and lowercased, so
 * "Jane@Example.com " and "jane@example.com" are the same account.
 *
 * Anything but a string becomes undefined. Request bodies are JSON, so an
 * "email" could be an object such as { "$gt": "" }, which MongoDB would read
 * as a query operator matching any account.
 *
 * @param {unknown} value
 * @returns {string | undefined}
 */
export default function normalizeEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : undefined;
}
