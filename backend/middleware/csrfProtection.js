import { isValidCsrfToken } from '../utils/csrfToken.js';

// Reading never changes anything, so needs no token
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

// These don't act with the session the browser sends. Signing in and
// registering start a new one, and a browser can still hold an old cookie
// when the page has signed out. Signing out only ends sessions, and accounts
// signed in before tokens existed have none to send
const WITHOUT_SESSION = new Set([
  'POST /api/users',
  'POST /api/users/auth',
  'POST /api/users/logout',
]);

/**
 * Refuses a request that changes something with the session cookie unless it
 * also sends that session's CSRF token in the X-CSRF-Token header, which only
 * the shop's own pages have (see utils/csrfToken.js). The cookie is also
 * SameSite=Strict, so browsers don't send it from other sites; this covers
 * the cases that doesn't, such as another site on the same domain.
 *
 * Answers 401, so that the page signs out and the user signs in again, which
 * gives it a token. Needs cookie-parser first.
 */
export default function csrfProtection(req, res, next) {
  const session = req.cookies?.jwt;
  if (
    !session ||
    SAFE_METHODS.has(req.method) ||
    WITHOUT_SESSION.has(`${req.method} ${req.path.replace(/\/+$/, '')}`)
  ) {
    return next();
  }

  if (isValidCsrfToken(req.headers['x-csrf-token'], session)) {
    return next();
  }

  res.status(401);
  next(new Error('Not authorized, please sign in again'));
}
