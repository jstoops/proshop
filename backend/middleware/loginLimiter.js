import { createHash } from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import normalizeEmail from '../utils/normalizeEmail.js';

const MINUTE = 60 * 1000;

/**
 * Limits guessing at passwords: after `limit` wrong ones for an email, sign-in
 * with it is refused until `windowMs` after the first, even with the right one.
 *
 * Counts per email rather than per visitor, since behind a proxy many visitors
 * can share an address. It counts emails that have no account too, so the
 * answer doesn't tell which exist. Counts are kept in memory, so each server
 * has its own and they start again when it restarts.
 *
 * Needs the parsed request body.
 */
export function createLoginLimiter({ limit = 10, windowMs = 15 * MINUTE } = {}) {
  return rateLimit({
    limit,
    windowMs,
    // Only a wrong email or password counts (authUser answers 401)
    skipSuccessfulRequests: true,
    requestWasSuccessful: (req, res) => res.statusCode !== 401,
    // Without an email there is no account to guess at
    skip: (req) => !normalizeEmail(req.body.email),
    // A hash, so that very long "emails" can't fill up the memory
    keyGenerator: (req) =>
      createHash('sha256').update(normalizeEmail(req.body.email)).digest('hex'),
    standardHeaders: false,
    legacyHeaders: false,
    handler: (req, res, next) => {
      const minutes = Math.ceil(windowMs / MINUTE);
      res.status(429);
      next(
        new Error(
          `Too many failed sign-ins with this email. Please try again in ${minutes} minutes`
        )
      );
    },
  });
}

export default createLoginLimiter();
