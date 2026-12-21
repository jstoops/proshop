import { rateLimit } from 'express-rate-limit';

const MINUTE = 60 * 1000;

/**
 * Limits how many order requests one signed-in user can make. Each one reads
 * the database, and most first close the orders that have expired, so a
 * script left running can't keep it busy. A shopper, or an admin working
 * through the order list, makes far fewer. Counts are kept in memory, per
 * account. Needs `protect` first.
 */
export function createOrderLimiter({ limit = 300, windowMs = 15 * MINUTE } = {}) {
  return rateLimit({
    limit,
    windowMs,
    keyGenerator: (req) => req.user._id.toString(),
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
