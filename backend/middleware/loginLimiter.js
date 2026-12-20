import { createHash } from 'node:crypto';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import normalizeEmail from '../utils/normalizeEmail.js';

const MINUTE = 60 * 1000;

/**
 * Settings shared by both sign-in limits. Only a wrong email or password
 * counts; once `limit` have been counted, sign-in is refused until `windowMs`
 * after the first, even with the right password. Counts are kept in memory,
 * so each server has its own and they start again when it restarts.
 */
function failedSignInLimiter({ limit, windowMs, keyGenerator, message }) {
  return rateLimit({
    limit,
    windowMs,
    // Only a wrong email or password counts (authUser answers 401)
    skipSuccessfulRequests: true,
    requestWasSuccessful: (req, res) => res.statusCode !== 401,
    // Without an email there is no account to guess at
    skip: (req) => !normalizeEmail(req.body.email),
    keyGenerator,
    standardHeaders: false,
    legacyHeaders: false,
    handler: (req, res, next) => {
      const minutes = Math.ceil(windowMs / MINUTE);
      res.status(429);
      next(new Error(`${message}. Please try again in ${minutes} minutes`));
    },
  });
}

/**
 * Limits guessing at one account's password, however many addresses the
 * guesses come from. It counts emails that have no account too, so the answer
 * doesn't tell which exist.
 *
 * Needs the parsed request body.
 */
export function createLoginLimiter({
  limit = 10,
  windowMs = 15 * MINUTE,
} = {}) {
  return failedSignInLimiter({
    limit,
    windowMs,
    // A hash, so that very long "emails" can't fill up the memory
    keyGenerator: (req) =>
      createHash('sha256').update(normalizeEmail(req.body.email)).digest('hex'),
    message: 'Too many failed sign-ins with this email',
  });
}

/**
 * Limits one visitor trying a password across many emails. Counts by the
 * visitor's address (req.ip, so the app's `trust proxy` setting must match the
 * proxies in front of it), and an IPv6 visitor by their /56 network, since
 * they can easily change addresses within it.
 *
 * Many people can share an address (an office, a phone network), so the
 * limit is higher than for one email.
 *
 * Needs the parsed request body.
 */
export function createVisitorLoginLimiter({
  limit = 50,
  windowMs = 15 * MINUTE,
} = {}) {
  return failedSignInLimiter({
    limit,
    windowMs,
    keyGenerator: (req) => ipKeyGenerator(req.ip),
    message: 'Too many failed sign-ins from your network',
  });
}

/**
 * Limits guessing at a signed-in user's password through the profile page,
 * which asks for it to change the email or password. Counts wrong current
 * passwords per account. Needs `protect` first.
 */
export function createCurrentPasswordLimiter({
  limit = 10,
  windowMs = 15 * MINUTE,
} = {}) {
  return rateLimit({
    limit,
    windowMs,
    // Only a wrong current password counts (updateUserProfile marks it)
    skipSuccessfulRequests: true,
    requestWasSuccessful: (req, res) => !res.locals.wrongPassword,
    keyGenerator: (req) => req.user._id.toString(),
    standardHeaders: false,
    legacyHeaders: false,
    handler: (req, res, next) => {
      const minutes = Math.ceil(windowMs / MINUTE);
      res.status(429);
      next(
        new Error(
          `Too many wrong passwords. Please try again in ${minutes} minutes`
        )
      );
    },
  });
}

export const emailLoginLimiter = createLoginLimiter();
export const visitorLoginLimiter = createVisitorLoginLimiter();
export const currentPasswordLimiter = createCurrentPasswordLimiter();
