import { rateLimit, ipKeyGenerator } from 'express-rate-limit';

const MINUTE = 60 * 1000;

/**
 * Limits how many order requests one address can make, signed in or not. Each
 * one reads the database, and most first close the orders that have expired,
 * so a script left running can't keep it busy. It runs before the sign-in
 * check, which reads the database too, so it counts by the visitor's address
 * (see createVisitorLoginLimiter), not by account. Many people can share an
 * address, and a shopper or an admin working through the order list makes far
 * fewer requests than the limit. Counts are kept in memory.
 */
export function createOrderLimiter({ limit = 600, windowMs = 15 * MINUTE } = {}) {
  return rateLimit({
    limit,
    windowMs,
    keyGenerator: (req) => ipKeyGenerator(req.ip),
    standardHeaders: false,
    legacyHeaders: false,
    handler: (req, res, next) => {
      const minutes = Math.ceil(windowMs / MINUTE);
      res.status(429);
      next(
        new Error(
          `Too many requests. Please try again in ${minutes} minute${minutes === 1 ? '' : 's'}`
        )
      );
    },
  });
}

export const orderLimiter = createOrderLimiter();
