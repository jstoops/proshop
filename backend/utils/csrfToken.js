import { createHmac, timingSafeEqual } from 'crypto';

// The token that proves a request comes from the shop's own pages, against
// cross-site request forgery (CSRF). It is a signature of the session cookie,
// made with JWT_SECRET: another site can't read that cookie (it's httpOnly),
// so it can't work out the token, even from a subdomain. The shop's pages
// get it when the user signs in, and send it back in the X-CSRF-Token header.

/** The CSRF token for a session cookie's value. */
export function csrfTokenFor(sessionToken) {
  return createHmac('sha256', process.env.JWT_SECRET)
    .update(`csrf:${sessionToken}`)
    .digest('base64url');
}

/** Whether `sent` is the CSRF token for that session cookie. */
export function isValidCsrfToken(sent, sessionToken) {
  if (typeof sent !== 'string' || typeof sessionToken !== 'string') {
    return false;
  }
  const expected = Buffer.from(csrfTokenFor(sessionToken));
  const actual = Buffer.from(sent);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
